import { NextRequest, NextResponse } from "next/server";
import { getDb, nowIso, resolveSession, uniqueSessionName } from "@/lib/db";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = resolveSession(id);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  const body = await request.json();
  const db = getDb();

  if (body.name && body.name !== session.name) {
    db.prepare("UPDATE sessions SET name = ?, updated_at = ? WHERE id = ?").run(
      uniqueSessionName(String(body.name)),
      nowIso(),
      session.id
    );
  }
  if (body.archived !== undefined) {
    if (body.archived && session.is_default) {
      return NextResponse.json(
        { error: "Cannot archive the default session. Set another session as default first." },
        { status: 400 }
      );
    }
    db.prepare("UPDATE sessions SET archived = ?, updated_at = ? WHERE id = ?").run(
      body.archived ? 1 : 0,
      nowIso(),
      session.id
    );
  }
  if (body.is_default) {
    if (session.archived && body.archived === undefined) {
      return NextResponse.json({ error: "Cannot set an archived session as default." }, { status: 400 });
    }
    db.prepare("UPDATE sessions SET is_default = 0").run();
    db.prepare("UPDATE sessions SET is_default = 1, updated_at = ? WHERE id = ?").run(nowIso(), session.id);
  }

  return NextResponse.json(resolveSession(session.id));
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = resolveSession(id);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  if (session.is_default) {
    return NextResponse.json(
      { error: "Cannot delete the default session. Set another session as default first." },
      { status: 400 }
    );
  }
  const db = getDb();
  db.prepare("DELETE FROM tasks WHERE session_id = ?").run(session.id);
  db.prepare("DELETE FROM outputs WHERE session_id = ?").run(session.id);
  db.prepare("DELETE FROM kb_entries WHERE session_id = ?").run(session.id);
  db.prepare("DELETE FROM sessions WHERE id = ?").run(session.id);
  return NextResponse.json({ deleted: session.id, name: session.name });
}
