import type { Database } from "sql.js";
import { now } from "../db/schema.js";

export function getConfig(db: Database, key: string): string | null {
  const results = db.exec("SELECT value FROM config WHERE key = ?", [key]);
  if (results.length === 0 || results[0].values.length === 0) return null;
  return results[0].values[0][0] as string;
}

export function getConfigNumber(db: Database, key: string): number | null {
  const val = getConfig(db, key);
  if (val === null) return null;
  const n = parseFloat(val);
  return isNaN(n) ? null : n;
}

export function setConfig(db: Database, key: string, value: string): void {
  const ts = now();
  const existing = db.exec("SELECT key FROM config WHERE key = ?", [key]);
  if (existing.length > 0 && existing[0].values.length > 0) {
    db.run("UPDATE config SET value = ?, updated_at = ? WHERE key = ?", [value, ts, key]);
  } else {
    db.run("INSERT INTO config (key, value, updated_at) VALUES (?, ?, ?)", [key, value, ts]);
  }
}

export function getAllConfig(db: Database): Record<string, string> {
  const results = db.exec("SELECT key, value FROM config ORDER BY key");
  const config: Record<string, string> = {};
  if (results.length > 0) {
    for (const row of results[0].values) {
      config[row[0] as string] = row[1] as string;
    }
  }
  return config;
}
