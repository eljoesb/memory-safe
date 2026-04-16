/**
 * Types for multi-server MCP benchmark comparison.
 */

export interface CorpusMemory {
  id: string;
  content: string;
  tags: string[];
  entities?: Array<{ name: string; type: string }>;
}

export interface RecallResult {
  rawText: string;
  tokens: number;
  latencyMs: number;
  budgetRequested?: number;
  budgetRespected?: boolean;
}

export interface ComparisonQuery {
  query: string;
  expectedIds: string[];
}

export interface QueryMetrics {
  query: string;
  expectedIds: string[];
  result: RecallResult | null;
  hitAt1: boolean;
  hitAt3: boolean;
  failed: boolean;
  error?: string;
}

export interface ServerMetrics {
  name: string;
  version?: string;
  toolOverhead: number;
  coldStartMs: number;
  loadCorpusMs: number;
  corpusLoaded: number;
  // Semantic queries (natural language)
  queries: QueryMetrics[];
  tokensP50: number;
  tokensMax: number;
  recallAt1: number;
  recallAt3: number;
  budgetAdherence: number | null; // null = N/A
  latencyP50: number;
  failedQueries: number;
  // Keyword queries (substring match)
  keywordQueries: QueryMetrics[];
  kwRecallAt1: number;
  kwRecallAt3: number;
  kwFailedQueries: number;
}

export interface MCPAdapterConfig {
  name: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
  supportsBudget: boolean;
}

export interface MCPAdapter {
  readonly name: string;
  readonly supportsBudget: boolean;
  connect(): Promise<void>;
  getToolDefinitions(): Promise<string>;
  storeMemory(memory: CorpusMemory): Promise<void>;
  recallMemories(query: string, tokenBudget?: number): Promise<RecallResult>;
  measureTokens(text: string): number;
  reset(): Promise<void>;
  disconnect(): Promise<void>;
}

export interface ComparisonResult {
  timestamp: string;
  nodeVersion: string;
  os: string;
  corpusHash: string;
  corpusSize: number;
  queryCount: number;
  runs: number;
  servers: ServerMetrics[];
}
