/**
 * Multi-server MCP benchmark comparison runner.
 *
 * Usage:
 *   node dist/bench/comparison.js [options]
 *
 * Options:
 *   --servers=name1,name2   Servers to benchmark (default: all)
 *   --all                   Benchmark all available servers
 *   --format=table|markdown|json  Output format (default: table)
 *   --runs=N                Queries per run (default: 5)
 *   --quiet                 Suppress progress output
 */
import { createHash } from "node:crypto";
import { platform, release } from "node:os";
import { CORPUS, COMPARISON_QUERIES, KEYWORD_QUERIES } from "./corpus.js";
import { MemorySafeAdapter } from "./adapters/memory-safe.js";
import { MCPServerMemoryAdapter } from "./adapters/mcp-server-memory.js";
import { formatTable, formatMarkdown, toJSON, percentile } from "./results.js";
import type { MCPAdapter, ServerMetrics, QueryMetrics, ComparisonResult, ComparisonQuery } from "./adapters/types.js";

// --- CLI args ---

const args = process.argv.slice(2);

function getArg(name: string): string | undefined {
  const arg = args.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.split("=").slice(1).join("=") : undefined;
}

function hasFlag(name: string): boolean {
  return args.includes(`--${name}`);
}

const format = (getArg("format") || "table") as "table" | "markdown" | "json";
const runs = parseInt(getArg("runs") || "5", 10);
const quiet = hasFlag("quiet");

// --- Available adapters ---

const ADAPTERS: Record<string, () => MCPAdapter> = {
  "memory-safe": () => new MemorySafeAdapter(),
  "mcp-server-memory": () => new MCPServerMemoryAdapter(),
};

function resolveServers(): string[] {
  if (hasFlag("all")) return Object.keys(ADAPTERS);
  const serversArg = getArg("servers");
  if (serversArg) {
    const names = serversArg.split(",").map((s) => s.trim());
    for (const name of names) {
      if (!ADAPTERS[name]) {
        console.error(`Unknown server: ${name}. Available: ${Object.keys(ADAPTERS).join(", ")}`);
        process.exit(1);
      }
    }
    return names;
  }
  return Object.keys(ADAPTERS);
}

// --- Helpers ---

function log(msg: string): void {
  if (!quiet) console.error(msg);
}

function corpusHash(): string {
  const ids = CORPUS.map((m) => m.id).sort().join(",");
  return createHash("sha256").update(ids).digest("hex");
}

function extractMemIds(text: string): string[] {
  const matches = text.match(/\[mem-[a-z0-9-]+\]/g);
  if (!matches) return [];
  return matches.map((m) => m.slice(1, -1)); // Remove brackets
}

function runQuerySet(
  querySet: ComparisonQuery[],
  results: QueryMetrics[],
): { recallAt1: number; recallAt3: number; failed: number } {
  const successful = results.filter((q) => !q.failed);
  const failed = results.filter((q) => q.failed).length;
  const recallAt1 = successful.length > 0
    ? successful.filter((q) => q.hitAt1).length / successful.length
    : 0;
  const recallAt3 = successful.length > 0
    ? successful.filter((q) => q.hitAt3).length / successful.length
    : 0;
  return { recallAt1, recallAt3, failed };
}

async function executeQueries(
  adapter: MCPAdapter,
  queries: ComparisonQuery[],
  tokenBudget: number | undefined,
): Promise<QueryMetrics[]> {
  const allMetrics: QueryMetrics[] = [];

  for (const q of queries) {
    for (let r = 0; r < runs; r++) {
      try {
        const result = await adapter.recallMemories(q.query, tokenBudget);
        const foundIds = extractMemIds(result.rawText);
        const hitAt1 = q.expectedIds.some((id) => foundIds.length > 0 && foundIds[0] === id);
        const hitAt3 = q.expectedIds.some((id) => foundIds.slice(0, 3).includes(id));

        allMetrics.push({
          query: q.query,
          expectedIds: q.expectedIds,
          result,
          hitAt1,
          hitAt3,
          failed: false,
        });
      } catch (err) {
        allMetrics.push({
          query: q.query,
          expectedIds: q.expectedIds,
          result: null,
          hitAt1: false,
          hitAt3: false,
          failed: true,
          error: String(err),
        });
      }
    }
  }

  return allMetrics;
}

// --- Benchmark a single server ---

async function benchmarkServer(adapter: MCPAdapter): Promise<ServerMetrics> {
  log(`\n--- ${adapter.name} ---`);

  // 1. Connect + cold start (first callTool)
  log("  Connecting...");
  const coldStart = performance.now();
  await adapter.connect();

  // First tool call captures lazy loads
  const toolDefs = await adapter.getToolDefinitions();
  const coldStartMs = performance.now() - coldStart;
  log(`  Cold start: ${coldStartMs.toFixed(0)}ms`);

  // 2. Tool overhead
  const toolOverhead = adapter.measureTokens(toolDefs);
  log(`  Tool overhead: ${toolOverhead} tokens`);

  // 3. Warmup: 1 store + 1 recall (discarded)
  log("  Warmup...");
  await adapter.storeMemory({
    id: "warmup-test",
    content: "[warmup-test] This is a warmup memory for benchmarking.",
    tags: ["warmup"],
  });
  await adapter.recallMemories("warmup query");

  // 4. Reset for clean state
  await adapter.reset();

  // 5. Load corpus
  log(`  Loading ${CORPUS.length} memories...`);
  const loadStart = performance.now();
  let corpusLoaded = 0;
  for (const mem of CORPUS) {
    try {
      await adapter.storeMemory(mem);
      corpusLoaded++;
    } catch (err) {
      log(`  WARNING: Failed to store ${mem.id}: ${err}`);
    }
  }
  const loadCorpusMs = performance.now() - loadStart;
  log(`  Loaded ${corpusLoaded}/${CORPUS.length} in ${loadCorpusMs.toFixed(0)}ms`);

  if (corpusLoaded !== CORPUS.length) {
    log(`  WARNING: Corpus integrity issue — expected ${CORPUS.length}, loaded ${corpusLoaded}`);
  }

  const tokenBudget = adapter.supportsBudget ? 2000 : undefined;

  // 6a. Semantic queries (natural language)
  log(`  Semantic queries: ${COMPARISON_QUERIES.length} x ${runs} runs...`);
  const semanticMetrics = await executeQueries(adapter, COMPARISON_QUERIES, tokenBudget);
  const semantic = runQuerySet(COMPARISON_QUERIES, semanticMetrics);
  log(`    Recall@1: ${(semantic.recallAt1 * 100).toFixed(0)}% | Recall@3: ${(semantic.recallAt3 * 100).toFixed(0)}% | Failures: ${semantic.failed}`);

  // 6b. Keyword queries (substring-friendly)
  log(`  Keyword queries: ${KEYWORD_QUERIES.length} x ${runs} runs...`);
  const keywordMetrics = await executeQueries(adapter, KEYWORD_QUERIES, tokenBudget);
  const keyword = runQuerySet(KEYWORD_QUERIES, keywordMetrics);
  log(`    Recall@1: ${(keyword.recallAt1 * 100).toFixed(0)}% | Recall@3: ${(keyword.recallAt3 * 100).toFixed(0)}% | Failures: ${keyword.failed}`);

  // 7. Compute aggregates from semantic queries
  const successfulSemantic = semanticMetrics.filter((q) => !q.failed);
  const latencies = successfulSemantic.map((q) => q.result!.latencyMs);
  const tokens = successfulSemantic.map((q) => q.result!.tokens);

  let budgetAdherence: number | null = null;
  if (adapter.supportsBudget) {
    const budgetQueries = successfulSemantic.filter((q) => q.result!.budgetRespected !== undefined);
    if (budgetQueries.length > 0) {
      budgetAdherence = budgetQueries.filter((q) => q.result!.budgetRespected).length / budgetQueries.length;
    }
  }

  const metrics: ServerMetrics = {
    name: adapter.name,
    toolOverhead,
    coldStartMs,
    loadCorpusMs,
    corpusLoaded,
    queries: semanticMetrics,
    tokensP50: percentile(tokens, 50),
    tokensMax: tokens.length > 0 ? Math.max(...tokens) : 0,
    recallAt1: semantic.recallAt1,
    recallAt3: semantic.recallAt3,
    budgetAdherence,
    latencyP50: percentile(latencies, 50),
    failedQueries: semantic.failed,
    keywordQueries: keywordMetrics,
    kwRecallAt1: keyword.recallAt1,
    kwRecallAt3: keyword.recallAt3,
    kwFailedQueries: keyword.failed,
  };

  // 8. Disconnect + cleanup
  await adapter.disconnect();

  return metrics;
}

// --- Main ---

async function main(): Promise<void> {
  const serverNames = resolveServers();
  log("=== MCP Server Benchmark Comparison ===\n");
  log(`Servers: ${serverNames.join(", ")}`);
  log(`Queries: ${COMPARISON_QUERIES.length} semantic + ${KEYWORD_QUERIES.length} keyword x ${runs} runs`);
  log(`Corpus: ${CORPUS.length} memories`);
  log(`Corpus hash: ${corpusHash().slice(0, 12)}`);

  const serverMetrics: ServerMetrics[] = [];

  for (const name of serverNames) {
    const adapter = ADAPTERS[name]();
    try {
      const metrics = await benchmarkServer(adapter);
      serverMetrics.push(metrics);
    } catch (err) {
      log(`\nFATAL: ${name} failed: ${err}`);
      try { await adapter.disconnect(); } catch {}
    }
  }

  const result: ComparisonResult = {
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    os: `${platform()} ${release()}`,
    corpusHash: corpusHash(),
    corpusSize: CORPUS.length,
    queryCount: COMPARISON_QUERIES.length,
    runs,
    servers: serverMetrics,
  };

  // Output
  let output: string;
  switch (format) {
    case "markdown":
      output = formatMarkdown(result);
      break;
    case "json":
      output = toJSON(result);
      break;
    default:
      output = formatTable(result);
      break;
  }

  // TTY detection: table/markdown to stdout if interactive, stderr otherwise
  if (format !== "json" && !process.stdout.isTTY) {
    console.error(output);
  } else {
    console.log(output);
  }
}

main().catch((err) => {
  console.error("Benchmark error:", err);
  process.exit(1);
});
