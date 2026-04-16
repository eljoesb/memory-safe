/**
 * Benchmark suite: recall precision, token usage, latency.
 */
import initSqlJs from "sql.js";
import { runMigrations } from "../src/db/schema.js";
import { storeMemory } from "../src/memory/store.js";
import { recall } from "../src/memory/retrieve.js";
import { countTokens } from "../src/tokenizer/counter.js";
import { CORPUS, RECALL_QUERIES } from "./corpus.js";

// We need to set up a db accessible by the modules
import { getDb, closeDb } from "../src/db/connection.js";

interface BenchResult {
  query: string;
  memoriesReturned: number;
  tokensUsed: number;
  tokenBudget: number;
  budgetUtilization: number;
  latencyMs: number;
  topResultRelevant: boolean;
}

async function runBenchmark(): Promise<void> {
  console.error("\n=== memory-safe Benchmark Suite ===\n");

  // Use in-memory DB via temp path
  const tmpPath = `/tmp/memory-safe-bench-${Date.now()}.db`;
  const db = await getDb(tmpPath);
  runMigrations(db);

  // Load corpus
  console.error(`Loading ${CORPUS.length} memories...`);
  const loadStart = performance.now();
  for (const mem of CORPUS) {
    await storeMemory(db, {
      content: mem.content,
      tags: mem.tags,
      entities: mem.entities,
    });
  }
  const loadMs = performance.now() - loadStart;
  console.error(`Loaded in ${loadMs.toFixed(0)}ms (${(loadMs / CORPUS.length).toFixed(1)}ms/memory)\n`);

  // Run recall queries
  const results: BenchResult[] = [];
  const tokenBudget = 2000;

  for (const q of RECALL_QUERIES) {
    const start = performance.now();
    const result = await recall(db, {
      query: q.query,
      token_budget: tokenBudget,
    });
    const latencyMs = performance.now() - start;

    // Check if top result is relevant (any expected tag present)
    const topResultRelevant = result.memories.length > 0 &&
      q.expectedTags.some((tag) => {
        const memContent = result.memories[0].content.toLowerCase();
        return memContent.includes(tag.replace("-", " ")) ||
               result.memories[0].tags.some((t) => q.expectedTags.includes(t));
      });

    results.push({
      query: q.query,
      memoriesReturned: result.memories.length,
      tokensUsed: result.tokens_used,
      tokenBudget: result.token_budget,
      budgetUtilization: result.tokens_used / tokenBudget,
      latencyMs,
      topResultRelevant,
    });
  }

  // Print results
  console.error("--- Recall Results ---\n");
  for (const r of results) {
    console.error(`Query: "${r.query}"`);
    console.error(`  Memories: ${r.memoriesReturned}, Tokens: ${r.tokensUsed}/${r.tokenBudget} (${(r.budgetUtilization * 100).toFixed(0)}%), Latency: ${r.latencyMs.toFixed(0)}ms, Relevant: ${r.topResultRelevant ? "YES" : "NO"}`);
  }

  // Summary
  const avgLatency = results.reduce((sum, r) => sum + r.latencyMs, 0) / results.length;
  const avgUtilization = results.reduce((sum, r) => sum + r.budgetUtilization, 0) / results.length;
  const relevantCount = results.filter((r) => r.topResultRelevant).length;
  const budgetRespected = results.every((r) => r.tokensUsed <= r.tokenBudget);

  console.error(`\n--- Summary ---`);
  console.error(`Queries: ${results.length}`);
  console.error(`Avg latency: ${avgLatency.toFixed(0)}ms`);
  console.error(`Avg budget utilization: ${(avgUtilization * 100).toFixed(0)}%`);
  console.error(`Top-1 relevance: ${relevantCount}/${results.length} (${((relevantCount / results.length) * 100).toFixed(0)}%)`);
  console.error(`Budget respected: ${budgetRespected ? "YES" : "NO"}`);

  // Corpus token stats
  const totalCorpusTokens = CORPUS.reduce((sum, m) => sum + countTokens(m.content), 0);
  console.error(`\n--- Corpus Stats ---`);
  console.error(`Total memories: ${CORPUS.length}`);
  console.error(`Total corpus tokens: ${totalCorpusTokens}`);
  console.error(`Avg tokens/memory: ${(totalCorpusTokens / CORPUS.length).toFixed(0)}`);

  closeDb();

  // Clean up temp file
  try {
    const { unlinkSync } = await import("node:fs");
    unlinkSync(tmpPath);
  } catch {}
}

runBenchmark().catch((err) => {
  console.error("Benchmark error:", err);
  process.exit(1);
});
