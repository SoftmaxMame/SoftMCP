import { NextRequest, NextResponse } from "next/server";
import { getDb, nowIso, resolveSession, Task } from "@/lib/db";

export function GET(request: NextRequest) {
  const status = request.nextUrl.searchParams.get("status");
  const session = resolveSession(request.nextUrl.searchParams.get("session"));
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  const db = getDb();

  let tasks: Task[];
  if (status) {
    tasks = db
      .prepare("SELECT * FROM tasks WHERE session_id = ? AND status = ? ORDER BY created_at DESC")
      .all(session.id, status) as Task[];
  } else {
    tasks = db
      .prepare("SELECT * FROM tasks WHERE session_id = ? ORDER BY created_at DESC")
      .all(session.id) as Task[];
  }

  return NextResponse.json(tasks);
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { title, description = "", session: sessionParam } = body;

  if (!title) {
    return NextResponse.json({ error: "Title is required" }, { status: 400 });
  }
  const session = resolveSession(sessionParam);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const db = getDb();
  const ts = nowIso();
  const result = db
    .prepare(
      "INSERT INTO tasks (session_id, title, description, status, created_at, updated_at) VALUES (?, ?, ?, 'pending', ?, ?)"
    )
    .run(session.id, title, description, ts, ts);

  return NextResponse.json(
    { id: result.lastInsertRowid, title, status: "pending", session: session.name },
    { status: 201 }
  );
}
