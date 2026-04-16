/**
 * Adapter for memory-safe MCP server.
 */
import { unlinkSync } from "node:fs";
import { BaseMCPAdapter } from "./base.js";
import type { CorpusMemory, RecallResult } from "./types.js";

export class MemorySafeAdapter extends BaseMCPAdapter {
  private dbPath: string;

  constructor() {
    const dbPath = `/tmp/memory-safe-bench-${Date.now()}.db`;
    super({
      name: "memory-safe",
      command: "node",
      args: ["dist/src/index.js", `--db=${dbPath}`],
      supportsBudget: true,
    });
    this.dbPath = dbPath;
  }

  async storeMemory(memory: CorpusMemory): Promise<void> {
    const args: Record<string, unknown> = {
      content: memory.content,
    };
    if (memory.tags.length > 0) args.tags = memory.tags;
    if (memory.entities && memory.entities.length > 0) {
      args.entities = memory.entities;
    }
    const result = await this.callTool("remember", args);
    if (result.isError) {
      throw new Error(`remember failed: ${result.text}`);
    }
  }

  async recallMemories(query: string, tokenBudget?: number): Promise<RecallResult> {
    const args: Record<string, unknown> = {
      query,
      detailed: true,
    };
    if (tokenBudget !== undefined) args.token_budget = tokenBudget;

    const start = performance.now();
    const result = await this.callTool("recall", args);
    const latencyMs = performance.now() - start;

    if (result.isError) {
      throw new Error(`recall failed: ${result.text}`);
    }

    const tokens = this.measureTokens(result.text);

    // Check if budget was respected by parsing the response
    let budgetRespected: boolean | undefined;
    if (tokenBudget !== undefined) {
      budgetRespected = tokens <= tokenBudget;
    }

    return {
      rawText: result.text,
      tokens,
      latencyMs,
      budgetRequested: tokenBudget,
      budgetRespected,
    };
  }

  async reset(): Promise<void> {
    await this.disconnect();
    try {
      unlinkSync(this.dbPath);
    } catch {
      // File may not exist
    }
    // New db path for fresh start
    this.dbPath = `/tmp/memory-safe-bench-${Date.now()}.db`;
    this.config.args = ["dist/src/index.js", `--db=${this.dbPath}`];
    await this.connect();
  }

  async disconnect(): Promise<void> {
    await super.disconnect();
    try {
      unlinkSync(this.dbPath);
    } catch {
      // File may not exist
    }
  }
}
