import { NextResponse } from "next/server";
import { humanCheckFailure, issueChallenge } from "@/lib/human-check";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/auth/human/challenge — issue a signed slider-puzzle challenge. */
export async function GET() {
  try {
    const res = NextResponse.json(issueChallenge());
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err) {
    const f = humanCheckFailure(err);
    return NextResponse.json({ error: f?.error ?? "human-check-unavailable" }, { status: f?.status ?? 500 });
  }
}
