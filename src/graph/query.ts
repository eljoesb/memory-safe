import type { Database } from "sql.js";
import { getEntity, type Entity } from "./entities.js";
import { getRelationsForEntity, type Relation } from "./relations.js";

export interface GraphNode {
  entity: Entity;
  depth: number;
  relations: Relation[];
}

export interface GraphQueryResult {
  nodes: GraphNode[];
  totalRelations: number;
}

/**
 * BFS traversal from a starting entity.
 * Capped at max_depth=2 and max_results=30 to prevent graph explosion.
 */
export function queryGraph(
  db: Database,
  startEntityId: number,
  maxDepth = 2,
  maxResults = 30,
): GraphQueryResult {
  const visited = new Set<number>();
  const queue: Array<{ entityId: number; depth: number }> = [
    { entityId: startEntityId, depth: 0 },
  ];
  const nodes: GraphNode[] = [];
  let totalRelations = 0;

  while (queue.length > 0 && nodes.length < maxResults) {
    const current = queue.shift()!;

    if (visited.has(current.entityId)) continue;
    visited.add(current.entityId);

    const entity = getEntity(db, current.entityId);
    if (!entity) continue;

    const relations = getRelationsForEntity(db, current.entityId);
    totalRelations += relations.length;

    nodes.push({
      entity,
      depth: current.depth,
      relations,
    });

    if (current.depth < maxDepth) {
      for (const rel of relations) {
        const neighborId = rel.source_id === current.entityId ? rel.target_id : rel.source_id;
        if (!visited.has(neighborId)) {
          queue.push({ entityId: neighborId, depth: current.depth + 1 });
        }
      }
    }
  }

  return { nodes, totalRelations };
}

/**
 * Format graph query result as a concise string for recall enrichment.
 */
export function formatGraphContext(result: GraphQueryResult): string {
  if (result.nodes.length === 0) return "";

  const lines: string[] = ["[Graph Context]"];
  for (const node of result.nodes) {
    const relStrs = node.relations.map((r) => {
      const other = r.source_id === node.entity.id ? r.target_name : r.source_name;
      return `${r.relation_type} → ${other}`;
    });
    const relPart = relStrs.length > 0 ? ` (${relStrs.join(", ")})` : "";
    lines.push(`- ${node.entity.name} [${node.entity.type}]${relPart}`);
  }
  return lines.join("\n");
}
