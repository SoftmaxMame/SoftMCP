import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb, nowIso, resolveSession, KbEntry } from "@/lib/db";

export function GET(request: NextRequest) {
  const session = resolveSession(request.nextUrl.searchParams.get("session"));
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  const db = getDb();
  const entries = db
    .prepare("SELECT * FROM kb_entries WHERE session_id = ? ORDER BY created_at DESC")
    .all(session.id) as KbEntry[];
  return NextResponse.json(entries);
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { title = "", content, session: sessionParam } = body;

  if (!content) {
    return NextResponse.json({ error: "Content is required" }, { status: 400 });
  }
  const session = resolveSession(sessionParam);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const db = getDb();
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(
    "INSERT INTO kb_entries (id, session_id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, session.id, title, content, ts, ts);

  const entry = db.prepare("SELECT * FROM kb_entries WHERE id = ?").get(id) as KbEntry;
  return NextResponse.json(entry, { status: 201 });
}
