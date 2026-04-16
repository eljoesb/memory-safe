import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Database } from "sql.js";
import { storeMemory, deleteMemory, archiveMemory, getMemoryCount } from "./memory/store.js";
import { recall } from "./memory/retrieve.js";
import { runDecay } from "./memory/decay.js";
import { upsertEntity, findEntityByName, getEntityCount } from "./graph/entities.js";
import { upsertRelation, getRelationCount } from "./graph/relations.js";
import { queryGraph, formatGraphContext } from "./graph/query.js";
import { getConfig, setConfig, getAllConfig, getConfigNumber } from "./utils/config.js";
import { isEmbeddingReady, getEmbeddingError } from "./embeddings/onnx.js";
import { getDbPath, getDbSizeBytes, persistDbSync } from "./db/connection.js";
import { countTokens } from "./tokenizer/counter.js";

const VERSION = "0.1.0";

export function createServer(db: Database): McpServer {
  const server = new McpServer({
    name: "memory-safe",
    version: VERSION,
  });

  // 1. remember — Store a memory
  server.tool(
    "remember",
    "Store a memory with optional entity links and tags",
    {
      content: z.string().describe("Memory content to store"),
      tags: z.array(z.string()).optional().describe("Tags for categorization"),
      entities: z.array(z.object({
        name: z.string(),
        type: z.string().optional(),
      })).optional().describe("Entity links [{name, type?}]"),
    },
    async (params) => {
      const id = await storeMemory(db, {
        content: params.content,
        tags: params.tags,
        entities: params.entities,
      });
      return { content: [{ type: "text", text: `Stored memory #${id}` }] };
    },
  );

  // 2. recall — Semantic search within token budget
  server.tool(
    "recall",
    "Retrieve memories by semantic search within token budget",
    {
      query: z.string().describe("Search query"),
      token_budget: z.number().optional().describe("Max tokens for response"),
      tags: z.array(z.string()).optional().describe("Filter by tags"),
      detailed: z.boolean().optional().describe("Include scores/metadata"),
      max_results: z.number().optional().describe("Max memories to return"),
    },
    async (params) => {
      const result = await recall(db, {
        query: params.query,
        token_budget: params.token_budget,
        tags: params.tags,
        detailed: params.detailed,
        max_results: params.max_results,
      });

      if (result.memories.length === 0) {
        return { content: [{ type: "text", text: "No memories found." }] };
      }

      let output: string;
      if (params.detailed) {
        const lines = result.memories.map((m) =>
          `[#${m.id}] (score: ${m.score.toFixed(2)}, tags: ${m.tags.join(",") || "none"}, entities: ${m.entities?.join(",") || "none"}) ${m.content}`
        );
        output = lines.join("\n\n");
        if (result.graph_context) {
          output += "\n\n" + result.graph_context;
        }
        output += `\n\n---\n${result.memories.length} memories, ${result.tokens_used}/${result.token_budget} tokens`;
      } else {
        output = result.memories.map((m) => m.content).join("\n\n");
        if (result.graph_context) {
          output += "\n\n" + result.graph_context;
        }
      }

      return { content: [{ type: "text", text: output }] };
    },
  );

  // 3. forget — Remove or archive memories
  server.tool(
    "forget",
    "Remove or archive a memory by ID",
    {
      id: z.number().describe("Memory ID"),
      archive: z.boolean().optional().describe("Archive instead of delete"),
    },
    async (params) => {
      const success = params.archive
        ? archiveMemory(db, params.id)
        : deleteMemory(db, params.id);
      const action = params.archive ? "Archived" : "Deleted";
      return {
        content: [{ type: "text", text: success ? `${action} memory #${params.id}` : `Memory #${params.id} not found` }],
      };
    },
  );

  // 4. status — Memory stats
  server.tool(
    "status",
    "Show memory stats: counts, DB size, token budget",
    {},
    async () => {
      const memStats = getMemoryCount(db);
      const entityCount = getEntityCount(db);
      const relationCount = getRelationCount(db);
      const budget = getConfigNumber(db, "token_budget") ?? 2000;
      const dbSize = getDbSizeBytes();

      const output = [
        `Memories: ${memStats.total} (decay: ${JSON.stringify(memStats.byDecay)})`,
        `Entities: ${entityCount}`,
        `Relations: ${relationCount}`,
        `Token budget: ${budget}`,
        `DB size: ${(dbSize / 1024).toFixed(1)} KB`,
        `Embeddings: ${isEmbeddingReady() ? "ready" : "not loaded"}`,
      ].join("\n");

      return { content: [{ type: "text", text: output }] };
    },
  );

  // 5. relate_entities — Create/update entity relationships
  server.tool(
    "relate_entities",
    "Create a relationship between two entities",
    {
      source: z.string().describe("Source entity name"),
      target: z.string().describe("Target entity name"),
      relation_type: z.string().describe("Relationship type (e.g., 'uses', 'depends_on')"),
      source_type: z.string().optional().describe("Source entity type"),
      target_type: z.string().optional().describe("Target entity type"),
      weight: z.number().optional().describe("Relationship weight (0-1)"),
    },
    async (params) => {
      const sourceId = upsertEntity(db, params.source, params.source_type ?? "concept");
      const targetId = upsertEntity(db, params.target, params.target_type ?? "concept");
      const relId = upsertRelation(db, sourceId, targetId, params.relation_type, params.weight ?? 1.0);
      return {
        content: [{ type: "text", text: `Created relation #${relId}: ${params.source} --[${params.relation_type}]--> ${params.target}` }],
      };
    },
  );

  // 6. query_graph — Query knowledge graph
  server.tool(
    "query_graph",
    "Query knowledge graph by entity name (BFS, depth<=2, max 30 results)",
    {
      entity_name: z.string().describe("Entity name to start from"),
      entity_type: z.string().optional().describe("Entity type filter"),
      max_depth: z.number().optional().describe("Max traversal depth (default 2, max 2)"),
      max_results: z.number().optional().describe("Max results (default 30, max 30)"),
    },
    async (params) => {
      const entity = findEntityByName(db, params.entity_name, params.entity_type);
      if (!entity) {
        return { content: [{ type: "text", text: `Entity "${params.entity_name}" not found` }] };
      }

      const maxDepth = Math.min(params.max_depth ?? 2, 2);
      const maxResults = Math.min(params.max_results ?? 30, 30);
      const result = queryGraph(db, entity.id, maxDepth, maxResults);
      const output = formatGraphContext(result);

      return {
        content: [{ type: "text", text: output || "No graph connections found." }],
      };
    },
  );

  // 7. configure — Get/set configuration
  server.tool(
    "configure",
    "Get or set config (token_budget, decay_threshold_days, safety_multiplier)",
    {
      key: z.string().optional().describe("Config key to get/set"),
      value: z.string().optional().describe("Value to set (omit to get)"),
    },
    async (params) => {
      if (!params.key) {
        const all = getAllConfig(db);
        const lines = Object.entries(all).map(([k, v]) => `${k}: ${v}`);
        return { content: [{ type: "text", text: lines.join("\n") }] };
      }

      if (params.value !== undefined) {
        setConfig(db, params.key, params.value);
        return { content: [{ type: "text", text: `Set ${params.key} = ${params.value}` }] };
      }

      const val = getConfig(db, params.key);
      return { content: [{ type: "text", text: val ? `${params.key}: ${val}` : `${params.key} not set` }] };
    },
  );

  // 8. decay_now — Trigger decay/compression cycle
  server.tool(
    "decay_now",
    "Trigger memory decay/compression cycle",
    {},
    async () => {
      const stats = runDecay(db);
      const output = [
        `Processed: ${stats.processed} memories`,
        `Level 0→1 (summarized): ${stats.level_0_to_1}`,
        `Level 1→2 (compressed): ${stats.level_1_to_2}`,
        `Level 2→3 (archived): ${stats.level_2_to_3}`,
        `Tokens saved: ${stats.tokens_saved}`,
      ].join("\n");

      return { content: [{ type: "text", text: output }] };
    },
  );

  // 9. export_memories — Export as JSON
  server.tool(
    "export_memories",
    "Export all memories and entities as JSON",
    {},
    async () => {
      const memories = db.exec(
        `SELECT id, content, original_content, tags, decay_level, access_count,
                last_accessed, created_at FROM memories ORDER BY id`,
      );
      const entities = db.exec(
        "SELECT id, name, type, metadata, created_at FROM entities ORDER BY id",
      );
      const relations = db.exec(
        "SELECT id, source_id, target_id, relation_type, weight, metadata FROM relations ORDER BY id",
      );
      const memoryEntities = db.exec(
        "SELECT memory_id, entity_id FROM memory_entities ORDER BY memory_id",
      );

      const exportData = {
        version: VERSION,
        exported_at: new Date().toISOString(),
        memories: memories.length > 0 ? memories[0].values.map((r: unknown[]) => ({
          id: r[0], content: r[1], original_content: r[2],
          tags: JSON.parse(r[3] as string), decay_level: r[4],
          access_count: r[5], last_accessed: r[6], created_at: r[7],
        })) : [],
        entities: entities.length > 0 ? entities[0].values.map((r: unknown[]) => ({
          id: r[0], name: r[1], type: r[2],
          metadata: JSON.parse(r[3] as string), created_at: r[4],
        })) : [],
        relations: relations.length > 0 ? relations[0].values.map((r: unknown[]) => ({
          id: r[0], source_id: r[1], target_id: r[2],
          relation_type: r[3], weight: r[4],
          metadata: JSON.parse(r[5] as string),
        })) : [],
        memory_entities: memoryEntities.length > 0 ? memoryEntities[0].values.map((r: unknown[]) => ({
          memory_id: r[0], entity_id: r[1],
        })) : [],
      };

      return { content: [{ type: "text", text: JSON.stringify(exportData, null, 2) }] };
    },
  );

  // 10. import_memories — Import from JSON
  server.tool(
    "import_memories",
    "Import memories and entities from JSON export",
    {
      data: z.string().describe("JSON export string from export_memories"),
    },
    async (params) => {
      let importData: {
        memories: Array<{ content: string; tags: string[]; decay_level: number; access_count: number }>;
        entities: Array<{ name: string; type: string; metadata: Record<string, unknown> }>;
        relations: Array<{ source_id: number; target_id: number; relation_type: string; weight: number }>;
        memory_entities: Array<{ memory_id: number; entity_id: number }>;
      };

      try {
        importData = JSON.parse(params.data);
      } catch {
        return { content: [{ type: "text", text: "Invalid JSON" }] };
      }

      let memoriesImported = 0;
      let entitiesImported = 0;
      let relationsImported = 0;

      // Import entities first (need ID mapping)
      const entityIdMap = new Map<number, number>();
      if (importData.entities) {
        for (const ent of importData.entities) {
          const newId = upsertEntity(db, ent.name, ent.type, ent.metadata || {});
          entityIdMap.set(ent.name as unknown as number, newId); // original IDs lost, map by name
          entitiesImported++;
        }
      }

      // Import memories
      const memoryIdMap = new Map<number, number>();
      if (importData.memories) {
        for (const mem of importData.memories) {
          const id = await storeMemory(db, { content: mem.content, tags: mem.tags || [] });
          if (mem.decay_level > 0) {
            db.run("UPDATE memories SET decay_level = ? WHERE id = ?", [mem.decay_level, id]);
          }
          if (mem.access_count > 1) {
            db.run("UPDATE memories SET access_count = ? WHERE id = ?", [mem.access_count, id]);
          }
          memoryIdMap.set(mem as unknown as number, id);
          memoriesImported++;
        }
      }

      // Import relations (using entity name lookups since IDs are new)
      if (importData.relations && importData.entities) {
        for (const rel of importData.relations) {
          const sourceEnt = importData.entities.find((e: { name: string }) => (e as unknown as { id: number }).id === rel.source_id);
          const targetEnt = importData.entities.find((e: { name: string }) => (e as unknown as { id: number }).id === rel.target_id);
          if (sourceEnt && targetEnt) {
            const sourceEntity = findEntityByName(db, sourceEnt.name, sourceEnt.type);
            const targetEntity = findEntityByName(db, targetEnt.name, targetEnt.type);
            if (sourceEntity && targetEntity) {
              upsertRelation(db, sourceEntity.id, targetEntity.id, rel.relation_type, rel.weight);
              relationsImported++;
            }
          }
        }
      }

      persistDbSync();

      return {
        content: [{
          type: "text",
          text: `Imported ${memoriesImported} memories, ${entitiesImported} entities, ${relationsImported} relations`,
        }],
      };
    },
  );

  // 11. healthcheck — Debug info
  server.tool(
    "healthcheck",
    "Version, DB path/size, model state, last error",
    {},
    async () => {
      const dbPath = getDbPath();
      const dbSize = getDbSizeBytes();
      const embeddingError = getEmbeddingError();

      const output = [
        `version: ${VERSION}`,
        `db_path: ${dbPath ?? "not initialized"}`,
        `db_size: ${(dbSize / 1024).toFixed(1)} KB`,
        `embedding_model: Xenova/all-MiniLM-L6-v2 (384 dims)`,
        `embedding_ready: ${isEmbeddingReady()}`,
        `last_error: ${embeddingError ?? "none"}`,
        `tokenizer: cl100k_base (approximate, ~10-15% variance vs Claude)`,
        `platform: ${process.platform}`,
        `node: ${process.version}`,
      ].join("\n");

      return { content: [{ type: "text", text: output }] };
    },
  );

  return server;
}
