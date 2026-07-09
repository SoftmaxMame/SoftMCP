import { NextRequest, NextResponse } from "next/server";
import { getDb, resolveSession, Output } from "@/lib/db";

export function GET(request: NextRequest) {
  const session = resolveSession(request.nextUrl.searchParams.get("session"));
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  const db = getDb();
  const outputs = db
    .prepare("SELECT * FROM outputs WHERE session_id = ? ORDER BY created_at DESC")
    .all(session.id) as Output[];
  return NextResponse.json(outputs);
}
