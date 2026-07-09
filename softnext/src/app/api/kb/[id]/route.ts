import { NextRequest, NextResponse } from "next/server";
import { getDb, nowIso, KbEntry } from "@/lib/db";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const entry = db.prepare("SELECT * FROM kb_entries WHERE id = ?").get(id) as KbEntry | undefined;
  if (!entry) {
    return NextResponse.json({ error: "KB entry not found" }, { status: 404 });
  }
  const body = await request.json();

  const updates: string[] = [];
  const values: unknown[] = [];
  if (body.title !== undefined) { updates.push("title = ?"); values.push(String(body.title)); }
  if (body.content !== undefined) { updates.push("content = ?"); values.push(String(body.content)); }
  if (updates.length === 0) {
    return NextResponse.json({ error: "No fields to update" }, { status: 400 });
  }
  updates.push("updated_at = ?");
  values.push(nowIso());
  values.push(id);
  db.prepare(`UPDATE kb_entries SET ${updates.join(", ")} WHERE id = ?`).run(...values);

  return NextResponse.json(db.prepare("SELECT * FROM kb_entries WHERE id = ?").get(id));
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const result = db.prepare("DELETE FROM kb_entries WHERE id = ?").run(id);
  if (result.changes === 0) {
    return NextResponse.json({ error: "KB entry not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: id });
}
