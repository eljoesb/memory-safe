import initSqlJs, { type Database } from "sql.js";
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { log } from "../utils/telemetry.js";

let db: Database | null = null;
let dbPath: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

const PERSIST_DEBOUNCE_MS = 1000;

export async function getDb(path?: string): Promise<Database> {
  if (db) return db;

  const resolvedPath =
    path ?? `${process.env.HOME ?? process.env.USERPROFILE}/.memory-safe/memory.db`;
  dbPath = resolvedPath;

  const dir = dirname(resolvedPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const SQL = await initSqlJs();

  if (existsSync(resolvedPath)) {
    const buffer = readFileSync(resolvedPath);
    db = new SQL.Database(buffer);
    log("db", `Opened existing database at ${resolvedPath}`);
  } else {
    db = new SQL.Database();
    log("db", `Created new database at ${resolvedPath}`);
  }

  db.run("PRAGMA journal_mode = WAL;");
  db.run("PRAGMA foreign_keys = ON;");

  return db;
}

export function persistDb(): void {
  if (!db || !dbPath) return;

  if (persistTimer) {
    clearTimeout(persistTimer);
  }

  persistTimer = setTimeout(() => {
    if (!db || !dbPath) return;
    try {
      const data = db.export();
      const buffer = Buffer.from(data);
      const dir = dirname(dbPath);
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
      }
      writeFileSync(dbPath, buffer);
      log("db", `Persisted database (${buffer.length} bytes)`);
    } catch (err) {
      log("db", `Failed to persist: ${err}`);
    }
  }, PERSIST_DEBOUNCE_MS);
}

export function persistDbSync(): void {
  if (!db || !dbPath) return;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    const data = db.export();
    const buffer = Buffer.from(data);
    const dir = dirname(dbPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(dbPath, buffer);
  } catch (err) {
    log("db", `Failed to persist sync: ${err}`);
  }
}

export function getDbPath(): string | null {
  return dbPath;
}

export function getDbSizeBytes(): number {
  if (!dbPath || !existsSync(dbPath)) return 0;
  return statSync(dbPath).size;
}

export function closeDb(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  persistDbSync();
  if (db) {
    db.close();
    db = null;
  }
}
