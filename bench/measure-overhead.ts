/**
 * Measure the actual token count of memory-safe's tool definitions.
 * This gives the real MCP overhead — what Claude "pays" just to have these tools available.
 */
import { getEncoding } from "js-tiktoken";
import initSqlJs from "sql.js";
import { runMigrations } from "../src/db/schema.js";
import { createServer } from "../src/server.js";
import { zodToJsonSchema } from "./zod-to-schema.js";

async function measureOverhead(): Promise<void> {
  const encoder = getEncoding("cl100k_base");

  // Create an in-memory DB for tool registration
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  runMigrations(db);

  const server = createServer(db);

  // Access internal tool registry
  const toolDefs = (server as unknown as { _registeredTools: Record<string, { description: string; inputSchema: unknown }> })._registeredTools;

  const tools: Array<{ name: string; description: string; inputSchema: unknown }> = [];

  for (const [name, def] of Object.entries(toolDefs)) {
    let schema: unknown = {};
    try {
      schema = zodToJsonSchema(def.inputSchema);
    } catch {
      schema = { type: "object", properties: {} };
    }
    tools.push({ name, description: def.description, inputSchema: schema });
  }

  const toolsJson = JSON.stringify({ tools }, null, 2);
  const totalTokens = encoder.encode(toolsJson).length;

  console.error(`\n=== memory-safe Tool Overhead ===`);
  console.error(`Tools: ${tools.length}`);
  console.error(`JSON size: ${toolsJson.length} chars`);
  console.error(`Tokens (cl100k_base, approximate): ${totalTokens}`);

  console.error(`\nPer-tool breakdown:`);
  for (const tool of tools) {
    const json = JSON.stringify(tool);
    const tokens = encoder.encode(json).length;
    console.error(`  ${tool.name}: ${tokens} tokens`);
  }

  console.error(`\nFor comparison (typical MCP memory servers):`);
  console.error(`  @modelcontextprotocol/server-memory: ~7K tokens`);
  console.error(`  mem0/OpenMemory MCP: ~15K tokens`);
  console.error(`  Feature-heavy servers: 50-150K+ tokens`);

  db.close();
}

measureOverhead().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
