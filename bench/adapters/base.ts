/**
 * Base MCP adapter — handles Client + StdioClientTransport lifecycle.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createWriteStream, mkdirSync } from "node:fs";
import type { WriteStream } from "node:fs";
import type { MCPAdapter, MCPAdapterConfig, CorpusMemory, RecallResult } from "./types.js";
import { countTokens } from "../../src/tokenizer/counter.js";

export abstract class BaseMCPAdapter implements MCPAdapter {
  readonly name: string;
  readonly supportsBudget: boolean;

  protected config: MCPAdapterConfig;
  protected client: Client | null = null;
  protected transport: StdioClientTransport | null = null;
  private logStream: WriteStream | null = null;

  constructor(config: MCPAdapterConfig) {
    this.config = config;
    this.name = config.name;
    this.supportsBudget = config.supportsBudget;
  }

  async connect(): Promise<void> {
    // Ensure logs directory exists
    const logsDir = new URL("../logs", import.meta.url).pathname;
    mkdirSync(logsDir, { recursive: true });

    const ts = Date.now();
    const logPath = `${logsDir}/${this.name}-${ts}.log`;
    this.logStream = createWriteStream(logPath, { flags: "a" });

    this.transport = new StdioClientTransport({
      command: this.config.command,
      args: this.config.args,
      env: { ...process.env, ...this.config.env } as Record<string, string>,
      stderr: "pipe",
    });

    // Pipe stderr to log file
    this.transport.stderr?.on("data", (chunk: Buffer) => {
      this.logStream?.write(chunk);
    });

    this.client = new Client(
      { name: "bench-comparison", version: "1.0.0" },
      { capabilities: {} },
    );

    await this.client.connect(this.transport);
  }

  async getToolDefinitions(): Promise<string> {
    if (!this.client) throw new Error("Not connected");
    const result = await this.client.listTools();
    return JSON.stringify(result);
  }

  protected async callTool(name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
    if (!this.client) throw new Error("Not connected");
    const result = await this.client.callTool({ name, arguments: args });
    const isError = result.isError === true;
    const textParts = (result.content as Array<{ type: string; text?: string }>)
      .filter((c) => c.type === "text" && c.text)
      .map((c) => c.text!);
    return { text: textParts.join("\n"), isError };
  }

  measureTokens(text: string): number {
    return countTokens(text);
  }

  async disconnect(): Promise<void> {
    try {
      await this.transport?.close();
    } catch {
      // Transport may already be closed
    }
    this.client = null;
    this.transport = null;
    this.logStream?.end();
    this.logStream = null;
  }

  abstract storeMemory(memory: CorpusMemory): Promise<void>;
  abstract recallMemories(query: string, tokenBudget?: number): Promise<RecallResult>;
  abstract reset(): Promise<void>;
}
