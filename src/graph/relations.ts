import type { Database } from "sql.js";
import { persistDb } from "../db/connection.js";
import { now } from "../db/schema.js";

export interface Relation {
  id: number;
  source_id: number;
  target_id: number;
  relation_type: string;
  weight: number;
  metadata: Record<string, unknown>;
  created_at: string;
  // Joined fields (optional)
  source_name?: string;
  target_name?: string;
  source_type?: string;
  target_type?: string;
}

/**
 * Create or update a relation between two entities.
 */
export function upsertRelation(
  db: Database,
  sourceId: number,
  targetId: number,
  relationType: string,
  weight = 1.0,
  metadata: Record<string, unknown> = {},
): number {
  const ts = now();
  const normalizedType = relationType.toLowerCase().trim();
  const metaJson = JSON.stringify(metadata);

  const existing = db.exec(
    "SELECT id, metadata FROM relations WHERE source_id = ? AND target_id = ? AND relation_type = ?",
    [sourceId, targetId, normalizedType],
  );

  if (existing.length > 0 && existing[0].values.length > 0) {
    const existingMeta = JSON.parse(existing[0].values[0][1] as string);
    const merged = { ...existingMeta, ...metadata };
    db.run(
      "UPDATE relations SET weight = ?, metadata = ? WHERE source_id = ? AND target_id = ? AND relation_type = ?",
      [weight, JSON.stringify(merged), sourceId, targetId, normalizedType],
    );
    persistDb();
    return existing[0].values[0][0] as number;
  }

  db.run(
    `INSERT INTO relations (source_id, target_id, relation_type, weight, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sourceId, targetId, normalizedType, weight, metaJson, ts],
  );
  persistDb();

  const result = db.exec(
    "SELECT id FROM relations WHERE source_id = ? AND target_id = ? AND relation_type = ?",
    [sourceId, targetId, normalizedType],
  );
  return result[0].values[0][0] as number;
}

/**
 * Get all relations for an entity (both directions).
 */
export function getRelationsForEntity(db: Database, entityId: number): Relation[] {
  const result = db.exec(
    `SELECT r.id, r.source_id, r.target_id, r.relation_type, r.weight, r.metadata, r.created_at,
            s.name as source_name, t.name as target_name, s.type as source_type, t.type as target_type
     FROM relations r
     JOIN entities s ON s.id = r.source_id
     JOIN entities t ON t.id = r.target_id
     WHERE r.source_id = ? OR r.target_id = ?
     ORDER BY r.weight DESC`,
    [entityId, entityId],
  );
  if (result.length === 0) return [];
  return result[0].values.map((row: unknown[]) => ({
    id: row[0] as number,
    source_id: row[1] as number,
    target_id: row[2] as number,
    relation_type: row[3] as string,
    weight: row[4] as number,
    metadata: JSON.parse(row[5] as string),
    created_at: row[6] as string,
    source_name: row[7] as string,
    target_name: row[8] as string,
    source_type: row[9] as string,
    target_type: row[10] as string,
  }));
}

export function deleteRelation(db: Database, id: number): void {
  db.run("DELETE FROM relations WHERE id = ?", [id]);
  persistDb();
}

export function getRelationCount(db: Database): number {
  const result = db.exec("SELECT COUNT(*) FROM relations");
  return result[0].values[0][0] as number;
}

/**
 * Get connectivity score for an entity (number of relations).
 */
export function getConnectivity(db: Database, entityId: number): number {
  const result = db.exec(
    "SELECT COUNT(*) FROM relations WHERE source_id = ? OR target_id = ?",
    [entityId, entityId],
  );
  return result[0].values[0][0] as number;
}
