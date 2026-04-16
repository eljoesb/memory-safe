import type { Database } from "sql.js";
import { log } from "../utils/telemetry.js";

/**
 * Helper to get current ISO timestamp.
 * sql.js WASM doesn't support DEFAULT (datetime('now')), so we set timestamps in code.
 */
export function now(): string {
  return new Date().toISOString().replace("T", " ").replace(/\.\d+Z$/, "");
}

const MIGRATIONS: Array<{ version: number; sql: string[] }> = [
  {
    version: 1,
    sql: [
      `CREATE TABLE IF NOT EXISTS _migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS entities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'concept',
        metadata TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(name, type)
      )`,

      `CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)`,
      `CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)`,

      `CREATE TABLE IF NOT EXISTS relations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_id INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        target_id INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        relation_type TEXT NOT NULL,
        weight REAL NOT NULL DEFAULT 1.0,
        metadata TEXT DEFAULT '{}',
        created_at TEXT NOT NULL,
        UNIQUE(source_id, target_id, relation_type)
      )`,

      `CREATE INDEX IF NOT EXISTS idx_relations_source ON relations(source_id)`,
      `CREATE INDEX IF NOT EXISTS idx_relations_target ON relations(target_id)`,

      `CREATE TABLE IF NOT EXISTS memories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        content TEXT NOT NULL,
        original_content TEXT,
        embedding BLOB,
        tags TEXT DEFAULT '[]',
        decay_level INTEGER NOT NULL DEFAULT 0,
        access_count INTEGER NOT NULL DEFAULT 0,
        last_accessed TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,

      `CREATE INDEX IF NOT EXISTS idx_memories_decay ON memories(decay_level)`,
      `CREATE INDEX IF NOT EXISTS idx_memories_last_accessed ON memories(last_accessed)`,
      `CREATE INDEX IF NOT EXISTS idx_memories_created ON memories(created_at)`,

      `CREATE TABLE IF NOT EXISTS memory_entities (
        memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
        entity_id INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        PRIMARY KEY(memory_id, entity_id)
      )`,

      `CREATE INDEX IF NOT EXISTS idx_me_memory ON memory_entities(memory_id)`,
      `CREATE INDEX IF NOT EXISTS idx_me_entity ON memory_entities(entity_id)`,

      `CREATE TABLE IF NOT EXISTS config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ],
  },
];

export function runMigrations(db: Database): void {
  db.run(`CREATE TABLE IF NOT EXISTS _migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);

  const applied = new Set<number>();
  const results = db.exec("SELECT version FROM _migrations");
  if (results.length > 0) {
    for (const row of results[0].values) {
      applied.add(row[0] as number);
    }
  }

  const ts = now();

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;

    log("schema", `Applying migration v${migration.version}`);
    db.run("BEGIN TRANSACTION");
    try {
      for (const sql of migration.sql) {
        db.run(sql);
      }
      db.run("INSERT INTO _migrations (version, applied_at) VALUES (?, ?)", [migration.version, ts]);

      // Insert default config values
      if (migration.version === 1) {
        db.run("INSERT OR IGNORE INTO config (key, value, updated_at) VALUES (?, ?, ?)", ["token_budget", "2000", ts]);
        db.run("INSERT OR IGNORE INTO config (key, value, updated_at) VALUES (?, ?, ?)", ["decay_threshold_days", "7", ts]);
        db.run("INSERT OR IGNORE INTO config (key, value, updated_at) VALUES (?, ?, ?)", ["safety_multiplier", "0.85", ts]);
      }

      db.run("COMMIT");
    } catch (err) {
      db.run("ROLLBACK");
      throw new Error(`Migration v${migration.version} failed: ${err}`);
    }
  }
}
