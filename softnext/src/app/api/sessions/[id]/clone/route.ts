import { NextRequest, NextResponse } from "next/server";
import { resolveSession } from "@/lib/db";
import { cloneSession } from "@/lib/features";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = resolveSession(id);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  const body = await request.json().catch(() => ({}));
  const clone = cloneSession(session, body.name ? String(body.name) : undefined);
  return NextResponse.json(clone, { status: 201 });
}
