/**
 * 50 diverse test memories for benchmarking.
 * Categories: code patterns, preferences, project facts, debugging insights, architecture.
 *
 * Each memory has a unique `id` prefixed in content as `[mem-xxx]` for unambiguous
 * recall evaluation via regex matching.
 */
import type { CorpusMemory, ComparisonQuery } from "./adapters/types.js";

export const CORPUS: CorpusMemory[] = [
  // Code patterns (1-10)
  {
    id: "mem-async-await",
    content: "[mem-async-await] Always use async/await instead of .then() chains for better readability and error handling in TypeScript projects.",
    tags: ["code-style", "typescript"],
    entities: [{ name: "TypeScript", type: "technology" }],
  },
  {
    id: "mem-react-hooks",
    content: "[mem-react-hooks] For React components, prefer functional components with hooks over class components. Use useMemo for expensive computations and useCallback for stable references.",
    tags: ["react", "patterns"],
    entities: [{ name: "React", type: "technology" }],
  },
  {
    id: "mem-sqljs-persist",
    content: "[mem-sqljs-persist] When using sql.js, always call db.run() inside a try/catch and persist after writes. The database is in-memory until explicitly exported.",
    tags: ["database", "sql.js"],
    entities: [{ name: "sql.js", type: "technology" }],
  },
  {
    id: "mem-zod-validation",
    content: "[mem-zod-validation] Use zod for input validation at API boundaries. Define schemas once and derive TypeScript types with z.infer<typeof schema>.",
    tags: ["validation", "typescript"],
    entities: [{ name: "Zod", type: "technology" }],
  },
  {
    id: "mem-mcp-logging",
    content: "[mem-mcp-logging] For MCP servers, always log to stderr (not stdout). stdout is the JSON-RPC transport channel.",
    tags: ["mcp", "logging"],
    entities: [{ name: "MCP", type: "protocol" }],
  },
  {
    id: "mem-esm-imports",
    content: "[mem-esm-imports] Prefer ESM imports over CommonJS require(). Use type: module in package.json and .js extensions in import paths for Node.js ESM.",
    tags: ["node", "esm"],
    entities: [{ name: "Node.js", type: "technology" }],
  },
  {
    id: "mem-cli-args",
    content: "[mem-cli-args] When writing CLI tools, use process.argv.slice(2) for arg parsing. For complex CLIs, consider commander or yargs but for simple tools, manual parsing is fine.",
    tags: ["cli", "node"],
  },
  {
    id: "mem-vector-normalize",
    content: "[mem-vector-normalize] For vector similarity search, pre-normalize vectors at insert time so cosine similarity reduces to a simple dot product — 2x faster.",
    tags: ["performance", "embeddings"],
    entities: [{ name: "Vector Search", type: "concept" }],
  },
  {
    id: "mem-vitest-esm",
    content: "[mem-vitest-esm] Use vitest for testing ESM projects. It handles ESM natively without additional configuration unlike Jest which requires transforms.",
    tags: ["testing", "esm"],
    entities: [{ name: "Vitest", type: "technology" }],
  },
  {
    id: "mem-branded-types",
    content: "[mem-branded-types] In TypeScript, use branded types for IDs to prevent mixing different entity IDs: type UserId = number & { readonly brand: unique symbol }.",
    tags: ["typescript", "patterns"],
    entities: [{ name: "TypeScript", type: "technology" }],
  },

  // User preferences (11-20)
  {
    id: "mem-dark-mode",
    content: "[mem-dark-mode] User prefers dark mode in all applications. Use a dark color scheme when generating UI code.",
    tags: ["preference", "ui"],
  },
  {
    id: "mem-bun-package",
    content: "[mem-bun-package] User uses bun as the primary package manager instead of npm. Always suggest bun commands.",
    tags: ["preference", "tooling"],
    entities: [{ name: "Bun", type: "technology" }],
  },
  {
    id: "mem-commit-messages",
    content: "[mem-commit-messages] User prefers concise commit messages in imperative mood. Example: 'Add user authentication' not 'Added user authentication'.",
    tags: ["preference", "git"],
  },
  {
    id: "mem-mit-license",
    content: "[mem-mit-license] User's projects are typically MIT licensed. Default to MIT when creating new projects.",
    tags: ["preference", "licensing"],
  },
  {
    id: "mem-tailwind-css",
    content: "[mem-tailwind-css] User prefers to use Tailwind CSS for styling. Avoid inline styles or CSS modules unless specifically requested.",
    tags: ["preference", "css"],
    entities: [{ name: "Tailwind CSS", type: "technology" }],
  },
  {
    id: "mem-error-messages",
    content: "[mem-error-messages] User wants error messages to be descriptive but not verbose. Include the error code and a one-line fix suggestion.",
    tags: ["preference", "error-handling"],
  },
  {
    id: "mem-vercel-railway",
    content: "[mem-vercel-railway] User deploys to Vercel for frontend and Railway for backend services. Use these platforms for deployment suggestions.",
    tags: ["preference", "deployment"],
    entities: [{ name: "Vercel", type: "platform" }, { name: "Railway", type: "platform" }],
  },
  {
    id: "mem-postgresql-prod",
    content: "[mem-postgresql-prod] User uses PostgreSQL as the primary production database. SQLite is only for local development and embedded tools.",
    tags: ["preference", "database"],
    entities: [{ name: "PostgreSQL", type: "technology" }, { name: "SQLite", type: "technology" }],
  },
  {
    id: "mem-functional-patterns",
    content: "[mem-functional-patterns] User prefers functional programming patterns: map/filter/reduce over for loops, immutable data, pure functions.",
    tags: ["preference", "patterns"],
  },
  {
    id: "mem-vscode-claude",
    content: "[mem-vscode-claude] User uses VS Code with the Claude Code extension. Optimize suggestions for this environment.",
    tags: ["preference", "tooling"],
    entities: [{ name: "VS Code", type: "technology" }, { name: "Claude Code", type: "technology" }],
  },

  // Project facts (21-30)
  {
    id: "mem-sqljs-wasm",
    content: "[mem-sqljs-wasm] The memory-safe project uses sql.js (WASM) instead of better-sqlite3 to avoid native compilation dependencies. Trade-off: ~2-3x slower but works everywhere.",
    tags: ["architecture", "memory-safe"],
    entities: [{ name: "sql.js", type: "technology" }, { name: "memory-safe", type: "project" }],
  },
  {
    id: "mem-token-counting",
    content: "[mem-token-counting] Token counting uses cl100k_base from js-tiktoken with a 0.85 safety multiplier. Counts are approximate (~10-15% variance vs Claude's actual tokenizer).",
    tags: ["architecture", "tokens"],
    entities: [{ name: "js-tiktoken", type: "technology" }],
  },
  {
    id: "mem-embedding-model",
    content: "[mem-embedding-model] The embedding model is Xenova/all-MiniLM-L6-v2 — 384 dimensions, loaded via @huggingface/transformers. Runs locally via ONNX, no API calls needed.",
    tags: ["architecture", "embeddings"],
    entities: [{ name: "all-MiniLM-L6-v2", type: "model" }, { name: "ONNX", type: "technology" }],
  },
  {
    id: "mem-bfs-graph",
    content: "[mem-bfs-graph] The knowledge graph uses BFS traversal capped at max_depth=2 and max_results=30 to prevent explosion on densely connected graphs.",
    tags: ["architecture", "graph"],
    entities: [{ name: "BFS", type: "algorithm" }],
  },
  {
    id: "mem-decay-engine",
    content: "[mem-decay-engine] Decay engine uses extractive summarization (no LLM calls). Level 0→1 keeps top 30% of sentences. Level 1→2 keeps first sentence + entity names. Level 2→3 archives.",
    tags: ["architecture", "decay"],
  },
  {
    id: "mem-mcp-protocol",
    content: "[mem-mcp-protocol] The API uses the MCP protocol over stdio transport. All tool descriptions are kept concise to minimize token overhead in Claude's context window.",
    tags: ["architecture", "mcp"],
    entities: [{ name: "MCP", type: "protocol" }],
  },
  {
    id: "mem-db-path",
    content: "[mem-db-path] Database is stored at ~/.memory-safe/memory.db by default. Can be overridden with --db=/path/to/db.db CLI argument.",
    tags: ["configuration", "database"],
  },
  {
    id: "mem-recall-scoring",
    content: "[mem-recall-scoring] Recall scoring formula: 0.60*similarity + 0.20*recency + 0.10*frequency + 0.10*graph_connectivity - decay_penalty. Weights sum to 1.0.",
    tags: ["architecture", "retrieval"],
  },
  {
    id: "mem-node-target",
    content: "[mem-node-target] The project targets Node.js 20+ with ES2022 and NodeNext module resolution. All source files use .ts extension, compiled to .js in dist/.",
    tags: ["configuration", "build"],
    entities: [{ name: "Node.js", type: "technology" }, { name: "TypeScript", type: "technology" }],
  },
  {
    id: "mem-telemetry",
    content: "[mem-telemetry] Telemetry is opt-in via --telemetry flag. Logs go to ~/.memory-safe/telemetry.log. Never uploads data — 100% local.",
    tags: ["configuration", "telemetry"],
  },

  // Debugging insights (31-40)
  {
    id: "mem-sqljs-wasm-init",
    content: "[mem-sqljs-wasm-init] sql.js WASM initialization can fail silently if the WASM binary path is wrong. Always check the error in the catch block when calling initSqlJs().",
    tags: ["debugging", "sql.js"],
    entities: [{ name: "sql.js", type: "technology" }],
  },
  {
    id: "mem-hf-model-error",
    content: "[mem-hf-model-error] When @huggingface/transformers fails to load a model, it often throws a generic error. Check if the model name is correct and if there's enough memory for ONNX runtime.",
    tags: ["debugging", "embeddings"],
    entities: [{ name: "Hugging Face", type: "technology" }],
  },
  {
    id: "mem-mcp-stdout",
    content: "[mem-mcp-stdout] MCP stdio transport breaks if anything is written to stdout besides JSON-RPC messages. Even a stray console.log() will corrupt the transport.",
    tags: ["debugging", "mcp"],
    entities: [{ name: "MCP", type: "protocol" }],
  },
  {
    id: "mem-tiktoken-lazy",
    content: "[mem-tiktoken-lazy] js-tiktoken's cl100k_base encoder allocates ~4MB on first use. Lazy-initialize it to avoid startup latency for tools that don't need token counting.",
    tags: ["debugging", "performance"],
    entities: [{ name: "js-tiktoken", type: "technology" }],
  },
  {
    id: "mem-float32-buffer",
    content: "[mem-float32-buffer] Float32Array to Buffer conversion must use Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength) — not Buffer.from(arr) which copies wrong.",
    tags: ["debugging", "buffers"],
  },
  {
    id: "mem-sqljs-no-fts5",
    content: "[mem-sqljs-no-fts5] sql.js doesn't support FTS5. Use LIKE queries with indexed columns for keyword search, or build a simple inverted index table.",
    tags: ["debugging", "sql.js"],
    entities: [{ name: "sql.js", type: "technology" }],
  },
  {
    id: "mem-json-patch",
    content: "[mem-json-patch] When using json_patch() in SQLite, ensure both arguments are valid JSON strings. Passing NULL will cause the query to fail silently.",
    tags: ["debugging", "sqlite"],
    entities: [{ name: "SQLite", type: "technology" }],
  },
  {
    id: "mem-esm-extensions",
    content: "[mem-esm-extensions] Node.js ESM requires file extensions in import statements (.js, not .ts). The TypeScript compiler doesn't rewrite extensions.",
    tags: ["debugging", "esm"],
    entities: [{ name: "Node.js", type: "technology" }, { name: "TypeScript", type: "technology" }],
  },
  {
    id: "mem-sigint-handler",
    content: "[mem-sigint-handler] SIGINT handler in Node.js should call process.exit() explicitly, otherwise the process may hang if there are active handles (like timers or connections).",
    tags: ["debugging", "node"],
    entities: [{ name: "Node.js", type: "technology" }],
  },
  {
    id: "mem-vitest-resolve",
    content: "[mem-vitest-resolve] Vitest with ESM sometimes fails to resolve .js imports. Use vitest.config.ts with resolve.alias to map .js to .ts during testing.",
    tags: ["debugging", "testing"],
    entities: [{ name: "Vitest", type: "technology" }],
  },

  // Architecture decisions (41-50)
  {
    id: "mem-onnx-privacy",
    content: "[mem-onnx-privacy] Chose ONNX local embeddings over OpenAI API embeddings for privacy: all data stays on the user's machine, zero network calls, zero API keys.",
    tags: ["decision", "privacy"],
    entities: [{ name: "ONNX", type: "technology" }],
  },
  {
    id: "mem-graph-enrichment",
    content: "[mem-graph-enrichment] Graph enrichment in recall reserves 15% of the token budget for entity context. This provides relationship information without overwhelming the response.",
    tags: ["decision", "retrieval"],
  },
  {
    id: "mem-entity-normalize",
    content: "[mem-entity-normalize] Entity names are normalized to lowercase before storage to prevent duplicates like 'React' and 'react' creating separate entities.",
    tags: ["decision", "graph"],
  },
  {
    id: "mem-compact-recall",
    content: "[mem-compact-recall] Compact recall output by default (content only, no metadata). Use detailed: true for debugging. This minimizes token waste in normal usage.",
    tags: ["decision", "output"],
  },
  {
    id: "mem-keyword-prefilter",
    content: "[mem-keyword-prefilter] Pre-filter candidates with keyword matching only when DB has 5000+ memories. Below that threshold, full vector scan is fast enough.",
    tags: ["decision", "performance"],
  },
  {
    id: "mem-safety-multiplier",
    content: "[mem-safety-multiplier] Safety multiplier of 0.85 ensures we consistently undershoot the token budget. A 2000 token budget targets ~1700 actual tokens.",
    tags: ["decision", "tokens"],
  },
  {
    id: "mem-entity-upsert",
    content: "[mem-entity-upsert] Using UNIQUE(name, type) constraint on entities enables auto-merge: inserting an existing entity updates its metadata instead of creating a duplicate.",
    tags: ["decision", "schema"],
  },
  {
    id: "mem-lazy-pipeline",
    content: "[mem-lazy-pipeline] Embedding pipeline is lazily initialized. Tools like status, configure, and healthcheck work instantly without waiting for model download.",
    tags: ["decision", "performance"],
  },
  {
    id: "mem-decay-thresholds",
    content: "[mem-decay-thresholds] Decay thresholds use additive comparison (pressure > importance + N) rather than multiplicative to give a clear, predictable escalation path.",
    tags: ["decision", "decay"],
  },
  {
    id: "mem-json-export",
    content: "[mem-json-export] Export/import uses JSON for maximum compatibility. Binary formats would be smaller but harder to inspect, debug, and transfer between systems.",
    tags: ["decision", "export"],
  },
];

/**
 * Original recall queries for suite.ts backward compatibility.
 */
export const RECALL_QUERIES = [
  { query: "How does token counting work?", expectedTags: ["tokens", "architecture"] },
  { query: "What database does the project use?", expectedTags: ["database", "architecture"] },
  { query: "How to handle MCP logging?", expectedTags: ["mcp", "logging"] },
  { query: "What embedding model is used?", expectedTags: ["embeddings", "architecture"] },
  { query: "User's preferred package manager", expectedTags: ["preference", "tooling"] },
  { query: "How does memory decay work?", expectedTags: ["decay", "architecture"] },
  { query: "React component patterns", expectedTags: ["react", "patterns"] },
  { query: "sql.js debugging tips", expectedTags: ["debugging", "sql.js"] },
  { query: "deployment platforms", expectedTags: ["preference", "deployment"] },
  { query: "knowledge graph traversal", expectedTags: ["architecture", "graph"] },
];

/**
 * 20 comparison queries with expected memory IDs for cross-server evaluation.
 * Evaluation: regex /\[mem-[a-z0-9-]+\]/g on rawText → match against expectedIds.
 */
export const COMPARISON_QUERIES: ComparisonQuery[] = [
  { query: "How does token counting work?", expectedIds: ["mem-token-counting"] },
  { query: "What embedding model is used?", expectedIds: ["mem-embedding-model"] },
  { query: "MCP server logging best practices", expectedIds: ["mem-mcp-logging"] },
  { query: "How to handle sql.js in-memory database persistence", expectedIds: ["mem-sqljs-persist"] },
  { query: "User's preferred package manager", expectedIds: ["mem-bun-package"] },
  { query: "React component best practices with hooks", expectedIds: ["mem-react-hooks"] },
  { query: "How does memory decay work?", expectedIds: ["mem-decay-engine"] },
  { query: "Knowledge graph traversal strategy", expectedIds: ["mem-bfs-graph"] },
  { query: "Deployment platform preferences", expectedIds: ["mem-vercel-railway"] },
  { query: "Error handling patterns and messages", expectedIds: ["mem-error-messages"] },
  { query: "Database configuration and file path", expectedIds: ["mem-db-path"] },
  { query: "Recall scoring formula and weights", expectedIds: ["mem-recall-scoring"] },
  { query: "Why ONNX instead of OpenAI embeddings", expectedIds: ["mem-onnx-privacy"] },
  { query: "Token budget safety multiplier value", expectedIds: ["mem-safety-multiplier"] },
  { query: "Input validation with zod schemas", expectedIds: ["mem-zod-validation"] },
  { query: "ESM import file extensions in Node.js", expectedIds: ["mem-esm-extensions"] },
  { query: "Vector similarity search optimization", expectedIds: ["mem-vector-normalize"] },
  { query: "User's preferred CSS framework", expectedIds: ["mem-tailwind-css"] },
  { query: "Entity name deduplication strategy", expectedIds: ["mem-entity-normalize"] },
  { query: "Export format decision JSON vs binary", expectedIds: ["mem-json-export"] },
];

/**
 * 20 keyword-based queries for servers without semantic search.
 * Uses substrings that exist in the stored content so basic substring matching can find them.
 * Both semantic and keyword recall are reported side by side.
 */
export const KEYWORD_QUERIES: ComparisonQuery[] = [
  { query: "cl100k_base", expectedIds: ["mem-token-counting"] },
  { query: "all-MiniLM-L6-v2", expectedIds: ["mem-embedding-model"] },
  { query: "stderr", expectedIds: ["mem-mcp-logging"] },
  { query: "db.run", expectedIds: ["mem-sqljs-persist"] },
  { query: "bun", expectedIds: ["mem-bun-package"] },
  { query: "useMemo", expectedIds: ["mem-react-hooks"] },
  { query: "extractive summarization", expectedIds: ["mem-decay-engine"] },
  { query: "BFS traversal", expectedIds: ["mem-bfs-graph"] },
  { query: "Vercel", expectedIds: ["mem-vercel-railway"] },
  { query: "error code", expectedIds: ["mem-error-messages"] },
  { query: "memory.db", expectedIds: ["mem-db-path"] },
  { query: "0.60*similarity", expectedIds: ["mem-recall-scoring"] },
  { query: "ONNX local embeddings", expectedIds: ["mem-onnx-privacy"] },
  { query: "0.85", expectedIds: ["mem-safety-multiplier"] },
  { query: "z.infer", expectedIds: ["mem-zod-validation"] },
  { query: "file extensions", expectedIds: ["mem-esm-extensions"] },
  { query: "dot product", expectedIds: ["mem-vector-normalize"] },
  { query: "Tailwind", expectedIds: ["mem-tailwind-css"] },
  { query: "lowercase", expectedIds: ["mem-entity-normalize"] },
  { query: "JSON for maximum compatibility", expectedIds: ["mem-json-export"] },
];
