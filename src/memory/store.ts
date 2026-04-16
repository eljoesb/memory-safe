import type { Database } from "sql.js";
import { persistDb } from "../db/connection.js";
import { now } from "../db/schema.js";
import { embed } from "../embeddings/onnx.js";
import { float32ToBuffer } from "../utils/serialization.js";
import { upsertEntity } from "../graph/entities.js";
import { log } from "../utils/telemetry.js";

export interface StoreMemoryOptions {
  content: string;
  tags?: string[];
  entities?: Array<{ name: string; type?: string }>;
}

export interface StoredMemory {
  id: number;
  content: string;
  original_content: string | null;
  tags: string[];
  decay_level: number;
  access_count: number;
  last_accessed: string;
  created_at: string;
  updated_at: string;
  embedding: Uint8Array | null;
}

/**
 * Store a new memory with optional entity links and tags.
 * Automatically embeds the content and extracts/links entities.
 */
export async function storeMemory(
  db: Database,
  options: StoreMemoryOptions,
): Promise<number> {
  const { content, tags = [], entities = [] } = options;

  // Embed content
  const vector = await embed(content);
  const embeddingBlob = vector ? float32ToBuffer(vector) : null;

  // Insert memory
  const ts = now();
  db.run(
    `INSERT INTO memories (content, original_content, embedding, tags, last_accessed, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [content, content, embeddingBlob, JSON.stringify(tags), ts, ts, ts],
  );

  const idResult = db.exec("SELECT last_insert_rowid()");
  const memoryId = idResult[0].values[0][0] as number;

  // Auto-extract entities from content if none provided
  const allEntities = [...entities];
  if (allEntities.length === 0) {
    const extracted = extractEntities(content);
    allEntities.push(...extracted);
  }

  // Link entities
  for (const ent of allEntities) {
    const entityId = upsertEntity(db, ent.name, ent.type ?? "concept");
    db.run(
      "INSERT OR IGNORE INTO memory_entities (memory_id, entity_id) VALUES (?, ?)",
      [memoryId, entityId],
    );
  }

  persistDb();
  log("store", `Stored memory #${memoryId} (${content.length} chars, ${allEntities.length} entities)`);
  return memoryId;
}

/**
 * Simple entity extraction from text.
 * Extracts capitalized phrases and quoted terms.
 */
function extractEntities(text: string): Array<{ name: string; type: string }> {
  const entities: Array<{ name: string; type: string }> = [];
  const seen = new Set<string>();

  // Extract quoted terms
  const quoted = text.match(/"([^"]+)"|'([^']+)'|`([^`]+)`/g);
  if (quoted) {
    for (const q of quoted) {
      const clean = q.replace(/['"` ]/g, "").trim();
      if (clean.length > 1 && clean.length < 50 && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        entities.push({ name: clean, type: "concept" });
      }
    }
  }

  // Extract capitalized multi-word phrases (likely proper nouns/tools/frameworks)
  const capitalizedPhrases = text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g);
  if (capitalizedPhrases) {
    for (const phrase of capitalizedPhrases) {
      const clean = phrase.trim();
      if (clean.length > 2 && clean.length < 50 && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        entities.push({ name: clean, type: "concept" });
      }
    }
  }

  // Extract technical terms (PascalCase, camelCase identifiers)
  const techTerms = text.match(/\b[A-Z][a-zA-Z]{2,}(?:\.[A-Z][a-zA-Z]+)*\b/g);
  if (techTerms) {
    for (const term of techTerms) {
      if (term.length > 2 && term.length < 50 && !seen.has(term.toLowerCase())) {
        // Skip common English words
        if (!COMMON_WORDS.has(term.toLowerCase())) {
          seen.add(term.toLowerCase());
          entities.push({ name: term, type: "technology" });
        }
      }
    }
  }

  return entities.slice(0, 10); // Cap at 10 entities per memory
}

const COMMON_WORDS = new Set([
  "the", "this", "that", "with", "from", "have", "been", "will", "when",
  "where", "which", "their", "there", "these", "those", "than", "then",
  "into", "also", "each", "more", "some", "such", "only", "other",
  "after", "before", "between", "under", "above", "below", "should",
  "could", "would", "might", "must", "about", "every", "never", "always",
  "often", "very", "just", "because", "however", "although", "while",
  "since", "until", "unless", "during", "without", "within", "against",
  "through", "around", "among", "along", "across", "behind", "beyond",
  "note", "important", "remember", "avoid", "prefer", "use", "make",
  "sure", "keep", "instead",
]);

export function getMemory(db: Database, id: number): StoredMemory | null {
  const result = db.exec(
    `SELECT id, content, original_content, tags, decay_level, access_count,
            last_accessed, created_at, updated_at, embedding
     FROM memories WHERE id = ?`,
    [id],
  );
  if (result.length === 0 || result[0].values.length === 0) return null;
  const row = result[0].values[0];
  return {
    id: row[0] as number,
    content: row[1] as string,
    original_content: row[2] as string | null,
    tags: JSON.parse(row[3] as string),
    decay_level: row[4] as number,
    access_count: row[5] as number,
    last_accessed: row[6] as string,
    created_at: row[7] as string,
    updated_at: row[8] as string,
    embedding: row[9] as Uint8Array | null,
  };
}

export function deleteMemory(db: Database, id: number): boolean {
  const mem = getMemory(db, id);
  if (!mem) return false;
  db.run("DELETE FROM memories WHERE id = ?", [id]);
  persistDb();
  return true;
}

export function archiveMemory(db: Database, id: number): boolean {
  const mem = getMemory(db, id);
  if (!mem) return false;
  db.run(
    "UPDATE memories SET decay_level = 3, updated_at = ? WHERE id = ?",
    [now(), id],
  );
  persistDb();
  return true;
}

export function getMemoryCount(db: Database): { total: number; byDecay: Record<number, number> } {
  const totalResult = db.exec("SELECT COUNT(*) FROM memories");
  const total = totalResult[0].values[0][0] as number;

  const byDecayResult = db.exec(
    "SELECT decay_level, COUNT(*) FROM memories GROUP BY decay_level ORDER BY decay_level",
  );
  const byDecay: Record<number, number> = {};
  if (byDecayResult.length > 0) {
    for (const row of byDecayResult[0].values) {
      byDecay[row[0] as number] = row[1] as number;
    }
  }

  return { total, byDecay };
}
