import { NextRequest, NextResponse } from "next/server";
import { requireAuth, isAuthenticated } from "@/lib/route-auth";
import { runWithBusiness, prisma } from "@/lib/prisma";
import { resolveSiteKeys, hasAnyProviderKey } from "@/lib/ai/providers";
import { transcribeAudio } from "@/lib/ai/media";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

/**
 * Dictation for the dashboard: the business owner (or staff) speaks, the
 * audio is transcribed to text and returned for the caller to place in a
 * text field (agent training / knowledge, business description, rules,
 * product details). Nothing is stored here and the audio is never
 * persisted — the text only becomes knowledge when the owner saves it.
 *
 * POST { audio: { mimeType, base64 }, language?: "bn" | "en" }
 *   -> { text }
 */
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, "knowledge:create");
  if (!isAuthenticated(auth)) return auth;
  const businessId = auth.businessId;
  if (!businessId) {
    return NextResponse.json(
      { error: "Voice input belongs to a business account." },
      { status: 400 }
    );
  }

  const rl = checkRateLimit(`dash-voice:${businessId}:${auth.userId}`, {
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many recordings. Please wait a moment." }, { status: 429 });
  }

  let body: { audio?: { mimeType?: string; base64?: string }; language?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const mimeType = body.audio?.mimeType || "audio/webm";
  if (!mimeType.startsWith("audio/") || !body.audio?.base64) {
    return NextResponse.json({ error: "An audio recording is required" }, { status: 400 });
  }
  const bytes = Buffer.from(body.audio.base64, "base64");
  if (bytes.length === 0 || bytes.length > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "Recording too large (max 10 MB)" }, { status: 400 });
  }
  const language = body.language === "en" ? "en" : body.language === "bn" ? "bn" : undefined;

  return runWithBusiness(businessId, async () => {
    try {
      const keys = await resolveSiteKeys(businessId);
      if (!hasAnyProviderKey(keys)) {
        return NextResponse.json(
          { error: "no_ai_key", message: "Add an AI provider key in Settings to use voice input." },
          { status: 503 }
        );
      }
      // Spell the business's own name correctly.
      let vocabulary = "";
      try {
        const s = (await prisma.settings.findFirst()) as { businessName?: string } | null;
        vocabulary = s?.businessName ?? "";
      } catch {
        /* hint only */
      }
      const text = (await transcribeAudio(keys, bytes, mimeType, { language, vocabulary })).trim();
      if (!text) {
        return NextResponse.json({ error: "unintelligible" }, { status: 422 });
      }
      return NextResponse.json({ text });
    } catch (err) {
      logger.warn("[dash-voice] transcription failed", {
        error: err instanceof Error ? err.message : String(err),
      });
      return NextResponse.json({ error: "transcription_failed" }, { status: 502 });
    }
  });
}
