import type { Database } from "sql.js";
import { persistDb } from "../db/connection.js";
import { now as timestamp } from "../db/schema.js";
import { getConfigNumber } from "../utils/config.js";
import { countTokens } from "../tokenizer/counter.js";
import { log } from "../utils/telemetry.js";

export interface DecayStats {
  processed: number;
  level_0_to_1: number;
  level_1_to_2: number;
  level_2_to_3: number;
  tokens_saved: number;
}

/**
 * Run decay/compression cycle on memories.
 *
 * Decay pressure = days since last access / threshold
 * Importance = access intensity + entity links + recency
 *
 * Level 0→1: Extractive summarization (keep top sentences, ~30% of tokens)
 * Level 1→2: Aggressive compress (first sentence + entity names only)
 * Level 2→3: Archive (metadata only, excluded from recall)
 */
export function runDecay(db: Database): DecayStats {
  const thresholdDays = getConfigNumber(db, "decay_threshold_days") ?? 7;
  const now = Date.now();
  const stats: DecayStats = {
    processed: 0,
    level_0_to_1: 0,
    level_1_to_2: 0,
    level_2_to_3: 0,
    tokens_saved: 0,
  };

  // Get all non-archived memories
  const result = db.exec(
    `SELECT m.id, m.content, m.original_content, m.decay_level, m.access_count, m.last_accessed,
            (SELECT COUNT(*) FROM memory_entities WHERE memory_id = m.id) as entity_count
     FROM memories m
     WHERE m.decay_level < 3
     ORDER BY m.last_accessed ASC`,
  );

  if (result.length === 0 || result[0].values.length === 0) return stats;

  for (const row of result[0].values) {
    const id = row[0] as number;
    const content = row[1] as string;
    const originalContent = row[2] as string | null;
    const decayLevel = row[3] as number;
    const accessCount = row[4] as number;
    const lastAccessed = row[5] as string;
    const entityCount = row[6] as number;

    const daysSinceAccess = (now - new Date(lastAccessed).getTime()) / (1000 * 60 * 60 * 24);
    const decayPressure = daysSinceAccess / thresholdDays;

    // Importance resists decay
    const importance = Math.min(1, accessCount / 10) * 0.5
      + Math.min(1, entityCount / 3) * 0.3
      + Math.max(0, 1 - daysSinceAccess / 30) * 0.2;

    // Only decay if pressure exceeds importance
    if (decayPressure <= importance + 1.0) continue;

    const tokensBefore = countTokens(content);

    const ts = timestamp();

    if (decayLevel === 0 && decayPressure > importance + 1.0) {
      // Level 0→1: Extractive summarization
      const summarized = extractiveSummarize(content);
      db.run(
        `UPDATE memories SET content = ?, decay_level = 1, updated_at = ? WHERE id = ?`,
        [summarized, ts, id],
      );
      stats.level_0_to_1++;
      stats.tokens_saved += tokensBefore - countTokens(summarized);
    } else if (decayLevel === 1 && decayPressure > importance + 2.0) {
      // Level 1→2: Aggressive compress
      const compressed = aggressiveCompress(db, id, content);
      db.run(
        `UPDATE memories SET content = ?, decay_level = 2, updated_at = ? WHERE id = ?`,
        [compressed, ts, id],
      );
      stats.level_1_to_2++;
      stats.tokens_saved += tokensBefore - countTokens(compressed);
    } else if (decayLevel === 2 && decayPressure > importance + 3.0) {
      // Level 2→3: Archive
      db.run(
        `UPDATE memories SET decay_level = 3, updated_at = ? WHERE id = ?`,
        [ts, id],
      );
      stats.level_2_to_3++;
      stats.tokens_saved += tokensBefore;
    }

    stats.processed++;
  }

  if (stats.processed > 0) {
    persistDb();
  }

  log("decay", `Processed ${stats.processed} memories, saved ${stats.tokens_saved} tokens`);
  return stats;
}

/**
 * Extractive summarization: keep top sentences by importance.
 * Target: ~30% of original tokens.
 */
function extractiveSummarize(text: string): string {
  const sentences = splitSentences(text);
  if (sentences.length <= 2) return text;

  // Score sentences: position + length + keyword density
  const scored = sentences.map((s, i) => {
    const posScore = i === 0 ? 1.0 : i === sentences.length - 1 ? 0.5 : 0.3;
    const lenScore = Math.min(1, s.split(/\s+/).length / 20);
    // Technical terms boost
    const techTerms = (s.match(/[A-Z][a-zA-Z]+|`[^`]+`|"[^"]+"/g) || []).length;
    const techScore = Math.min(1, techTerms / 3);
    return { sentence: s, score: posScore + lenScore + techScore };
  });

  scored.sort((a, b) => b.score - a.score);

  // Keep ~30% of sentences (at least 1)
  const keepCount = Math.max(1, Math.ceil(sentences.length * 0.3));
  const kept = scored.slice(0, keepCount);

  // Restore original order
  kept.sort((a, b) => sentences.indexOf(a.sentence) - sentences.indexOf(b.sentence));

  return kept.map((k) => k.sentence).join(" ");
}

/**
 * Aggressive compress: first sentence + entity names.
 */
function aggressiveCompress(db: Database, memoryId: number, content: string): string {
  const sentences = splitSentences(content);
  const first = sentences[0] || content.slice(0, 100);

  // Get entity names linked to this memory
  const entityResult = db.exec(
    `SELECT e.name FROM entities e
     JOIN memory_entities me ON me.entity_id = e.id
     WHERE me.memory_id = ?`,
    [memoryId],
  );

  const entityNames = entityResult.length > 0
    ? entityResult[0].values.map((r: unknown[]) => r[0] as string)
    : [];

  if (entityNames.length > 0) {
    return `${first} [entities: ${entityNames.join(", ")}]`;
  }
  return first;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
