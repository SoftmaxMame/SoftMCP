import { NextRequest, NextResponse } from "next/server";
import { resolveSession } from "@/lib/db";
import { buildExport } from "@/lib/features";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = resolveSession(id);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  const data = buildExport(session);
  const filename = `session-${session.name.replace(/[^a-zA-Z0-9-_]/g, "_")}.json`;
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
