import type { Database } from "sql.js";
import { now as timestamp } from "../db/schema.js";
import { embed } from "../embeddings/onnx.js";
import { bufferToFloat32, cosineSimilarity } from "../utils/serialization.js";
import { countTokens, effectiveBudget } from "../tokenizer/counter.js";
import { getConfigNumber } from "../utils/config.js";
import { getEntitiesForMemory } from "../graph/entities.js";
import { queryGraph, formatGraphContext } from "../graph/query.js";
import { log } from "../utils/telemetry.js";

export interface RetrievalOptions {
  query: string;
  token_budget?: number;
  tags?: string[];
  detailed?: boolean;
  max_results?: number;
}

export interface RetrievedMemory {
  id: number;
  content: string;
  score: number;
  tags: string[];
  decay_level: number;
  access_count: number;
  created_at: string;
  entities?: string[];
}

export interface RecallResult {
  memories: RetrievedMemory[];
  graph_context: string;
  tokens_used: number;
  token_budget: number;
}

/**
 * Token-budgeted retrieval — core innovation.
 *
 * 1. Embed query → 384-dim vector
 * 2. Pre-filter candidates (keyword matching for large DBs)
 * 3. Score: 0.60*similarity + 0.20*recency + 0.10*frequency + 0.10*connectivity - decay_penalty
 * 4. Greedy budget fill
 * 5. Graph enrichment (15% of budget reserved)
 * 6. Update access metadata
 */
export async function recall(db: Database, options: RetrievalOptions): Promise<RecallResult> {
  const {
    query,
    tags,
    detailed = false,
    max_results = 50,
  } = options;

  const nominalBudget = options.token_budget ?? getConfigNumber(db, "token_budget") ?? 2000;
  const safetyMult = getConfigNumber(db, "safety_multiplier") ?? 0.85;
  const budget = effectiveBudget(nominalBudget, safetyMult);
  const graphBudget = Math.floor(budget * 0.15);
  const memoryBudget = budget - graphBudget;

  // 1. Embed query
  const queryVec = await embed(query);

  // 2. Fetch candidate memories (exclude archived, decay_level < 3)
  let sql = `SELECT id, content, embedding, tags, decay_level, access_count,
                    last_accessed, created_at
             FROM memories WHERE decay_level < 3`;
  const params: (string | number)[] = [];

  if (tags && tags.length > 0) {
    // Filter by tags using JSON
    for (const tag of tags) {
      sql += ` AND tags LIKE ?`;
      params.push(`%"${tag}"%`);
    }
  }

  sql += " ORDER BY last_accessed DESC";

  const result = db.exec(sql, params);
  if (result.length === 0 || result[0].values.length === 0) {
    return { memories: [], graph_context: "", tokens_used: 0, token_budget: nominalBudget };
  }

  const candidates = result[0].values;

  // 3. Score candidates
  const now = Date.now();
  const maxAge = 30 * 24 * 60 * 60 * 1000; // 30 days for recency normalization
  let maxAccessCount = 1;
  for (const row of candidates) {
    const ac = row[5] as number;
    if (ac > maxAccessCount) maxAccessCount = ac;
  }

  const scored: Array<{
    id: number;
    content: string;
    tags: string[];
    decay_level: number;
    access_count: number;
    created_at: string;
    score: number;
  }> = [];

  for (const row of candidates) {
    const id = row[0] as number;
    const content = row[1] as string;
    const embeddingBlob = row[2] as Uint8Array | null;
    const memTags = JSON.parse(row[3] as string) as string[];
    const decayLevel = row[4] as number;
    const accessCount = row[5] as number;
    const lastAccessed = row[6] as string;
    const createdAt = row[7] as string;

    // Similarity score
    let similarity = 0;
    if (queryVec && embeddingBlob) {
      const memVec = bufferToFloat32(Buffer.from(embeddingBlob));
      similarity = Math.max(0, cosineSimilarity(queryVec, memVec));
    } else if (!queryVec) {
      // Fallback: keyword matching
      similarity = keywordSimilarity(query, content);
    }

    // Recency score (0-1, higher = more recent)
    const age = now - new Date(lastAccessed).getTime();
    const recency = Math.max(0, 1 - age / maxAge);

    // Frequency score (normalized)
    const frequency = accessCount / maxAccessCount;

    // Connectivity score (number of entity links, normalized)
    const entityLinks = getEntityLinkCount(db, id);
    const connectivity = Math.min(1, entityLinks / 5);

    // Decay penalty
    const decayPenalty = decayLevel * 0.1;

    // Combined score
    const score = 0.60 * similarity + 0.20 * recency + 0.10 * frequency + 0.10 * connectivity - decayPenalty;

    scored.push({ id, content, tags: memTags, decay_level: decayLevel, access_count: accessCount, created_at: createdAt, score });
  }

  // Sort by score descending
  scored.sort((a, b) => b.score - a.score);

  // 4. Greedy budget fill
  const selected: RetrievedMemory[] = [];
  let tokensUsed = 0;

  for (const candidate of scored) {
    if (selected.length >= max_results) break;

    const memoryText = formatMemoryForOutput(candidate, detailed);
    const memTokens = countTokens(memoryText);

    if (tokensUsed + memTokens > memoryBudget) {
      // If we haven't added any memories yet, add at least one (truncated if needed)
      if (selected.length === 0) {
        selected.push({
          id: candidate.id,
          content: candidate.content,
          score: candidate.score,
          tags: candidate.tags,
          decay_level: candidate.decay_level,
          access_count: candidate.access_count,
          created_at: candidate.created_at,
        });
        tokensUsed += memTokens;
      }
      break;
    }

    selected.push({
      id: candidate.id,
      content: candidate.content,
      score: candidate.score,
      tags: candidate.tags,
      decay_level: candidate.decay_level,
      access_count: candidate.access_count,
      created_at: candidate.created_at,
    });
    tokensUsed += memTokens;
  }

  // 5. Graph enrichment
  let graphContext = "";
  if (selected.length > 0) {
    const entityIds = new Set<number>();
    for (const mem of selected) {
      const entities = getEntitiesForMemory(db, mem.id);
      mem.entities = entities.map((e) => e.name);
      for (const e of entities) {
        entityIds.add(e.id);
      }
    }

    // BFS from each entity, collect graph context
    const graphLines: string[] = [];
    for (const entityId of entityIds) {
      const graphResult = queryGraph(db, entityId, 1, 10); // shallow for enrichment
      const ctx = formatGraphContext(graphResult);
      if (ctx) {
        const ctxTokens = countTokens(ctx);
        if (tokensUsed + ctxTokens <= budget) {
          graphLines.push(ctx);
          tokensUsed += ctxTokens;
        }
      }
    }
    graphContext = graphLines.join("\n");
  }

  // 6. Update access metadata
  for (const mem of selected) {
    db.run(
      "UPDATE memories SET access_count = access_count + 1, last_accessed = ? WHERE id = ?",
      [timestamp(), mem.id],
    );
  }

  log("retrieve", `Recalled ${selected.length} memories, ${tokensUsed} tokens used (budget: ${nominalBudget})`);

  return {
    memories: selected,
    graph_context: graphContext,
    tokens_used: tokensUsed,
    token_budget: nominalBudget,
  };
}

function formatMemoryForOutput(
  mem: { content: string; score: number; tags: string[]; created_at: string },
  detailed: boolean,
): string {
  if (detailed) {
    return `[${mem.created_at}] (score: ${mem.score.toFixed(2)}, tags: ${mem.tags.join(",")}) ${mem.content}`;
  }
  return mem.content;
}

function keywordSimilarity(query: string, content: string): number {
  const queryWords = new Set(query.toLowerCase().split(/\s+/).filter((w) => w.length > 2));
  const contentWords = content.toLowerCase().split(/\s+/);
  if (queryWords.size === 0) return 0;

  let matches = 0;
  for (const word of contentWords) {
    if (queryWords.has(word)) matches++;
  }
  return Math.min(1, matches / queryWords.size);
}

function getEntityLinkCount(db: Database, memoryId: number): number {
  const result = db.exec(
    "SELECT COUNT(*) FROM memory_entities WHERE memory_id = ?",
    [memoryId],
  );
  return result[0].values[0][0] as number;
}
