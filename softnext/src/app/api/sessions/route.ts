import { NextRequest, NextResponse } from "next/server";
import { getDb, insertSession, Session } from "@/lib/db";

export function GET(request: NextRequest) {
  const includeArchived = request.nextUrl.searchParams.get("archived") === "1";
  const db = getDb();
  const sessions = includeArchived
    ? (db.prepare("SELECT * FROM sessions ORDER BY created_at").all() as Session[])
    : (db.prepare("SELECT * FROM sessions WHERE archived = 0 ORDER BY created_at").all() as Session[]);
  return NextResponse.json(sessions);
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  if (!body.name) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }
  const session = insertSession(String(body.name));
  return NextResponse.json(session, { status: 201 });
}
