/**
 * Adapter for @modelcontextprotocol/server-memory.
 * Uses create_entities / search_nodes tools.
 */
import { unlinkSync } from "node:fs";
import { BaseMCPAdapter } from "./base.js";
import type { CorpusMemory, RecallResult } from "./types.js";

export class MCPServerMemoryAdapter extends BaseMCPAdapter {
  private filePath: string;

  constructor() {
    const filePath = `/tmp/mcp-server-memory-bench-${Date.now()}.json`;
    super({
      name: "mcp-server-memory",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-memory"],
      env: { MEMORY_FILE_PATH: filePath },
      supportsBudget: false,
    });
    this.filePath = filePath;
  }

  async storeMemory(memory: CorpusMemory): Promise<void> {
    const entityType = memory.tags[0] || "memory";
    const observations = [memory.content, ...memory.tags.map((t) => `tag:${t}`)];
    if (memory.entities) {
      for (const e of memory.entities) {
        observations.push(`related:${e.name} (${e.type})`);
      }
    }

    const result = await this.callTool("create_entities", {
      entities: [
        {
          name: memory.id,
          entityType,
          observations,
        },
      ],
    });
    if (result.isError) {
      throw new Error(`create_entities failed: ${result.text}`);
    }
  }

  async recallMemories(query: string, _tokenBudget?: number): Promise<RecallResult> {
    const start = performance.now();
    const result = await this.callTool("search_nodes", { query });
    const latencyMs = performance.now() - start;

    if (result.isError) {
      throw new Error(`search_nodes failed: ${result.text}`);
    }

    const tokens = this.measureTokens(result.text);

    return {
      rawText: result.text,
      tokens,
      latencyMs,
      // No budget support
    };
  }

  async reset(): Promise<void> {
    await this.disconnect();
    try {
      unlinkSync(this.filePath);
    } catch {
      // File may not exist
    }
    this.filePath = `/tmp/mcp-server-memory-bench-${Date.now()}.json`;
    this.config.env = { MEMORY_FILE_PATH: this.filePath };
    await this.connect();
  }

  async disconnect(): Promise<void> {
    await super.disconnect();
    try {
      unlinkSync(this.filePath);
    } catch {
      // File may not exist
    }
  }
}
