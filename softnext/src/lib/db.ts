import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { randomUUID } from "crypto";

const DB_PATH = path.join(process.cwd(), "..", "data", "mcpbridge.db");

let db: Database.Database | null = null;

export interface Session {
  id: string;
  name: string;
  is_default: number;
  archived: number;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: number;
  session_id: string;
  title: string;
  description: string;
  status: "pending" | "in_progress" | "done";
  created_at: string;
  updated_at: string;
}

export interface OutputItem {
  comment: string;
  command: string;
}

export interface KbEntry {
  id: string;
  session_id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface Output {
  id: number;
  session_id: string;
  kind: "commands" | "message";
  title: string;
  content: string;
  items: string; // JSON-encoded OutputItem[]
  created_at: string;
  updated_at: string;
}

export function nowIso(): string {
  return new Date().toISOString();
}

function ensureSchema(d: Database.Database) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      status TEXT DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS outputs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT DEFAULT '',
      content TEXT DEFAULT '',
      items TEXT DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS kb_entries (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      title TEXT DEFAULT '',
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  let def = d.prepare("SELECT * FROM sessions WHERE is_default = 1").get() as Session | undefined;
  if (!def) {
    const ts = nowIso();
    const id = randomUUID();
    d.prepare(
      "INSERT INTO sessions (id, name, is_default, archived, created_at, updated_at) VALUES (?, 'default', 1, 0, ?, ?)"
    ).run(id, ts, ts);
    def = d.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as Session;
  }
  // Migration: tasks created before sessions existed lack session_id.
  const cols = d.prepare("PRAGMA table_info(tasks)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "session_id")) {
    d.exec("ALTER TABLE tasks ADD COLUMN session_id TEXT");
  }
  d.prepare("UPDATE tasks SET session_id = ? WHERE session_id IS NULL").run(def.id);
}

export function getDb(): Database.Database {
  if (!db) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    ensureSchema(db);
  }
  return db;
}

/** Find a session by UUID or name; empty/absent means the default session. */
export function resolveSession(session?: string | null): Session | undefined {
  const d = getDb();
  if (session) {
    return d.prepare("SELECT * FROM sessions WHERE id = ? OR name = ?").get(session, session) as
      | Session
      | undefined;
  }
  return d.prepare("SELECT * FROM sessions WHERE is_default = 1").get() as Session | undefined;
}

export function uniqueSessionName(base: string): string {
  const d = getDb();
  let name = base;
  let n = 2;
  while (d.prepare("SELECT 1 FROM sessions WHERE name = ?").get(name)) {
    name = `${base} (${n})`;
    n += 1;
  }
  return name;
}

export function insertSession(name: string): Session {
  const d = getDb();
  const id = randomUUID();
  const ts = nowIso();
  const unique = uniqueSessionName(name);
  d.prepare(
    "INSERT INTO sessions (id, name, is_default, archived, created_at, updated_at) VALUES (?, ?, 0, 0, ?, ?)"
  ).run(id, unique, ts, ts);
  return d.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as Session;
}
