import { randomUUID } from "crypto";
import { getDb, insertSession, nowIso, Session } from "./db";

type DB = ReturnType<typeof getDb>;

export const EXPORT_VERSION = 1;

/**
 * Every feature registers a serializer so sessions can be exported, imported,
 * and cloned uniformly. New features must add themselves to FEATURES.
 * Data that can't be feasibly serialized is handled case by case.
 */
export interface FeatureSerializer {
  exportData(db: DB, sessionId: string): unknown;
  importData(db: DB, sessionId: string, data: unknown): void;
}

export const FEATURES: Record<string, FeatureSerializer> = {
  tasks: {
    exportData(db, sessionId) {
      return db
        .prepare(
          "SELECT title, description, status, created_at, updated_at FROM tasks WHERE session_id = ? ORDER BY id"
        )
        .all(sessionId);
    },
    importData(db, sessionId, data) {
      if (!Array.isArray(data)) return;
      const stmt = db.prepare(
        "INSERT INTO tasks (session_id, title, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
      );
      for (const row of data as Record<string, unknown>[]) {
        stmt.run(
          sessionId,
          String(row.title ?? ""),
          String(row.description ?? ""),
          String(row.status ?? "pending"),
          String(row.created_at ?? nowIso()),
          String(row.updated_at ?? nowIso())
        );
      }
    },
  },
  outputs: {
    exportData(db, sessionId) {
      return db
        .prepare(
          "SELECT kind, title, content, items, created_at, updated_at FROM outputs WHERE session_id = ? ORDER BY id"
        )
        .all(sessionId);
    },
    importData(db, sessionId, data) {
      if (!Array.isArray(data)) return;
      const stmt = db.prepare(
        "INSERT INTO outputs (session_id, kind, title, content, items, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      );
      for (const row of data as Record<string, unknown>[]) {
        stmt.run(
          sessionId,
          String(row.kind ?? "message"),
          String(row.title ?? ""),
          String(row.content ?? ""),
          String(row.items ?? "[]"),
          String(row.created_at ?? nowIso()),
          String(row.updated_at ?? nowIso())
        );
      }
    },
  },
  kb: {
    exportData(db, sessionId) {
      // KB ids are kept in the export: prompt refs point at these UUIDs.
      return db
        .prepare(
          "SELECT id, title, content, created_at, updated_at FROM kb_entries WHERE session_id = ? ORDER BY created_at"
        )
        .all(sessionId);
    },
    importData(db, sessionId, data) {
      if (!Array.isArray(data)) return;
      const exists = db.prepare("SELECT 1 FROM kb_entries WHERE id = ?");
      const stmt = db.prepare(
        "INSERT INTO kb_entries (id, session_id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
      );
      for (const row of data as Record<string, unknown>[]) {
        let kbId = row.id ? String(row.id) : randomUUID();
        if (exists.get(kbId)) kbId = randomUUID();
        stmt.run(
          kbId,
          sessionId,
          String(row.title ?? ""),
          String(row.content ?? ""),
          String(row.created_at ?? nowIso()),
          String(row.updated_at ?? nowIso())
        );
      }
    },
  },
};

export interface SessionExport {
  version: number;
  exported_at: string;
  session: { id: string; name: string; created_at: string };
  features: Record<string, unknown>;
}

export function buildExport(session: Session): SessionExport {
  const db = getDb();
  const features: Record<string, unknown> = {};
  for (const [name, serializer] of Object.entries(FEATURES)) {
    features[name] = serializer.exportData(db, session.id);
  }
  return {
    version: EXPORT_VERSION,
    exported_at: nowIso(),
    session: { id: session.id, name: session.name, created_at: session.created_at },
    features,
  };
}

export function applyImport(sessionId: string, features: Record<string, unknown>): Record<string, number> {
  const db = getDb();
  const counts: Record<string, number> = {};
  for (const [name, serializer] of Object.entries(FEATURES)) {
    const data = features[name];
    if (data) {
      serializer.importData(db, sessionId, data);
      counts[name] = Array.isArray(data) ? data.length : 1;
    }
  }
  return counts;
}

export function cloneSession(src: Session, newName?: string): Session & { copied: Record<string, number> } {
  const clone = insertSession(newName || `${src.name} (copy)`);
  const exported = buildExport(src);
  const copied = applyImport(clone.id, exported.features);
  return { ...clone, copied };
}

export function importSession(payload: SessionExport, nameOverride?: string): Session & { imported: Record<string, number> } {
  const baseName = nameOverride || payload.session?.name || "imported";
  const session = insertSession(baseName);
  const imported = applyImport(session.id, payload.features ?? {});
  return { ...session, imported };
}
