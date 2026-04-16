import type { Database } from "sql.js";
import { persistDb } from "../db/connection.js";
import { now } from "../db/schema.js";

export interface Entity {
  id: number;
  name: string;
  type: string;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

/**
 * Create or merge an entity. Returns the entity ID.
 * On conflict (same name+type), updates metadata and updated_at.
 */
export function upsertEntity(
  db: Database,
  name: string,
  type = "concept",
  metadata: Record<string, unknown> = {},
): number {
  const ts = now();
  const normalizedName = name.toLowerCase().trim();
  const normalizedType = type.toLowerCase().trim();
  const metaJson = JSON.stringify(metadata);

  // Check if entity exists
  const existing = db.exec(
    "SELECT id, metadata FROM entities WHERE name = ? AND type = ?",
    [normalizedName, normalizedType],
  );

  if (existing.length > 0 && existing[0].values.length > 0) {
    // Merge metadata
    const existingMeta = JSON.parse(existing[0].values[0][1] as string);
    const merged = { ...existingMeta, ...metadata };
    db.run(
      "UPDATE entities SET metadata = ?, updated_at = ? WHERE name = ? AND type = ?",
      [JSON.stringify(merged), ts, normalizedName, normalizedType],
    );
    return existing[0].values[0][0] as number;
  }

  db.run(
    `INSERT INTO entities (name, type, metadata, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)`,
    [normalizedName, normalizedType, metaJson, ts, ts],
  );

  const result = db.exec(
    "SELECT id FROM entities WHERE name = ? AND type = ?",
    [normalizedName, normalizedType],
  );
  return result[0].values[0][0] as number;
}

export function getEntity(db: Database, id: number): Entity | null {
  const result = db.exec(
    "SELECT id, name, type, metadata, created_at, updated_at FROM entities WHERE id = ?",
    [id],
  );
  if (result.length === 0 || result[0].values.length === 0) return null;
  const row = result[0].values[0];
  return {
    id: row[0] as number,
    name: row[1] as string,
    type: row[2] as string,
    metadata: JSON.parse(row[3] as string),
    created_at: row[4] as string,
    updated_at: row[5] as string,
  };
}

export function findEntityByName(db: Database, name: string, type?: string): Entity | null {
  const normalizedName = name.toLowerCase().trim();
  let query = "SELECT id, name, type, metadata, created_at, updated_at FROM entities WHERE name = ?";
  const params: (string | number)[] = [normalizedName];

  if (type) {
    query += " AND type = ?";
    params.push(type.toLowerCase().trim());
  }

  const result = db.exec(query, params);
  if (result.length === 0 || result[0].values.length === 0) return null;
  const row = result[0].values[0];
  return {
    id: row[0] as number,
    name: row[1] as string,
    type: row[2] as string,
    metadata: JSON.parse(row[3] as string),
    created_at: row[4] as string,
    updated_at: row[5] as string,
  };
}

export function searchEntities(db: Database, query: string, limit = 20): Entity[] {
  const result = db.exec(
    `SELECT id, name, type, metadata, created_at, updated_at FROM entities
     WHERE name LIKE ? ORDER BY updated_at DESC LIMIT ?`,
    [`%${query.toLowerCase().trim()}%`, limit],
  );
  if (result.length === 0) return [];
  return result[0].values.map((row: unknown[]) => ({
    id: row[0] as number,
    name: row[1] as string,
    type: row[2] as string,
    metadata: JSON.parse(row[3] as string),
    created_at: row[4] as string,
    updated_at: row[5] as string,
  }));
}

export function deleteEntity(db: Database, id: number): void {
  db.run("DELETE FROM entities WHERE id = ?", [id]);
  persistDb();
}

export function getEntityCount(db: Database): number {
  const result = db.exec("SELECT COUNT(*) FROM entities");
  return result[0].values[0][0] as number;
}

/**
 * Get entities linked to a memory.
 */
export function getEntitiesForMemory(db: Database, memoryId: number): Entity[] {
  const result = db.exec(
    `SELECT e.id, e.name, e.type, e.metadata, e.created_at, e.updated_at
     FROM entities e
     JOIN memory_entities me ON me.entity_id = e.id
     WHERE me.memory_id = ?`,
    [memoryId],
  );
  if (result.length === 0) return [];
  return result[0].values.map((row: unknown[]) => ({
    id: row[0] as number,
    name: row[1] as string,
    type: row[2] as string,
    metadata: JSON.parse(row[3] as string),
    created_at: row[4] as string,
    updated_at: row[5] as string,
  }));
}
