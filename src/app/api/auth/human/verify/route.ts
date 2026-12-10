import { NextRequest, NextResponse } from "next/server";
import { humanCheckFailure, verifyChallenge } from "@/lib/human-check";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** POST /api/auth/human/verify — check the drag, return a single-use humanToken. */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      challenge?: unknown;
      finalX?: unknown;
      samples?: unknown;
    };
    const out = await verifyChallenge(body);
    const res = NextResponse.json(out);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err) {
    const f = humanCheckFailure(err);
    return NextResponse.json({ error: f?.error ?? "human-check-unavailable" }, { status: f?.status ?? 500 });
  }
}
