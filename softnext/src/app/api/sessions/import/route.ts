import { NextRequest, NextResponse } from "next/server";
import { importSession, SessionExport } from "@/lib/features";

export async function POST(request: NextRequest) {
  let payload: SessionExport;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!payload || typeof payload !== "object" || !payload.features) {
    return NextResponse.json({ error: "Not a valid session export (missing features)" }, { status: 400 });
  }
  const nameOverride = request.nextUrl.searchParams.get("name") || undefined;
  const session = importSession(payload, nameOverride);
  return NextResponse.json(session, { status: 201 });
}
