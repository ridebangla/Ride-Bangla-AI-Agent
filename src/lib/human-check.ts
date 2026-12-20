// Ride Bangla "I'm not a robot" slider puzzle — SERVER side for Node web apps
// (Next.js route handlers). Same protocol as the Cloud Functions callables
// (functions/src/humanChallenge.ts in the customer repo) but self-contained:
// this app issues AND verifies its own tokens.
//
// Stateless HMAC tokens: base64url(JSON) + "." + base64url(HMAC-SHA256).
// Secret: env HUMAN_CHALLENGE_SECRET (>= 16 chars), else derived from
// JWT_SECRET; neither present => 503 (fails closed). Single use: Firestore doc captcha_used/{id} created via
// Admin SDK (create() fails if it already exists). Add a TTL policy on the
// `expiresAt` field of the captcha_used collection to auto-clean.
// Escape hatch while rolling out: HUMAN_CHECK_ENFORCE=false.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { getAdminDb } from "@/lib/admin-db";

const CHALLENGE_TTL_MS = 120_000;
const TOKEN_TTL_MS = 5 * 60_000;
const MIN_DRAG_MS = 150; // a quick confident swipe is still human
const MAX_DRAG_MS = 60_000;
const TOLERANCE = 0.045; // fraction of the slide range
const MIN_SAMPLES = 4; // touch screens coalesce pointer events
const MAX_SAMPLES = 400;

type ChallengePayload = { k: "c"; id: string; tx: number; seed: number; iat: number; exp: number };
type TokenPayload = { k: "h"; id: string; iat: number; exp: number };

export class HumanCheckError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

export function humanCheckEnforced(): boolean {
  return String(process.env.HUMAN_CHECK_ENFORCE || "true").toLowerCase() !== "false";
}

// Signing key. HUMAN_CHALLENGE_SECRET wins when set. Otherwise the key is
// DERIVED from JWT_SECRET (always present — the app cannot start without
// it) with a fixed domain-separation label, so the puzzle works on a fresh
// deployment instead of failing with HTTP 503 ("Could not load the check")
// until an operator remembers to add a second secret. The derived key is a
// different value from the session key, so a challenge token can never be
// used as a session token or vice versa.
function secret(): string {
  const explicit = process.env.HUMAN_CHALLENGE_SECRET || "";
  if (explicit.length >= 16) return explicit;
  const base = process.env.JWT_SECRET || "";
  if (base.length < 16) throw new HumanCheckError("human-check-not-configured", 503);
  return createHmac("sha256", base).update("ride-bangla-ai-agent:human-challenge:v1").digest("hex");
}

const b64u = (buf: Buffer) => buf.toString("base64url");

function sign(payload: object): string {
  const body = b64u(Buffer.from(JSON.stringify(payload), "utf8"));
  return `${body}.${b64u(createHmac("sha256", secret()).update(body).digest())}`;
}

function open<T extends { k: string; exp: number; id: string }>(token: unknown, kind: T["k"]): T {
  if (typeof token !== "string" || token.length > 1024 || token.split(".").length !== 2) {
    throw new HumanCheckError("human-check-invalid", 400);
  }
  const [body, mac] = token.split(".");
  const expected = createHmac("sha256", secret()).update(body).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new HumanCheckError("human-check-invalid", 400);
  }
  let payload: T;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    throw new HumanCheckError("human-check-invalid", 400);
  }
  if (payload.k !== kind || typeof payload.id !== "string") throw new HumanCheckError("human-check-invalid", 400);
  if (!Number.isFinite(payload.exp) || Date.now() > payload.exp) throw new HumanCheckError("human-check-expired", 410);
  return payload;
}

/** Atomically mark an id as used; throws if it was already used. */
async function burn(id: string, expiresAt: number): Promise<void> {
  try {
    await getAdminDb().collection("captcha_used").doc(id).create({ expiresAt: new Date(expiresAt + 60_000), at: new Date() });
  } catch (err) {
    const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "";
    if (code === "6" || code === "already-exists") throw new HumanCheckError("human-check-used", 409);
    throw new HumanCheckError("human-check-unavailable", 503);
  }
}

/** Human drags are not instant and not constant-speed. */
export function trajectoryLooksHuman(samples: { x: number; t: number }[], finalX: number): boolean {
  if (samples.length < MIN_SAMPLES || samples.length > MAX_SAMPLES) return false;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!Number.isFinite(s.x) || !Number.isFinite(s.t) || s.x < -0.01 || s.x > 1.01) return false;
    if (i > 0 && s.t < samples[i - 1].t) return false;
  }
  const duration = samples[samples.length - 1].t - samples[0].t;
  if (duration < MIN_DRAG_MS || duration > MAX_DRAG_MS) return false;
  if (Math.abs(samples[samples.length - 1].x - finalX) > 0.02) return false;
  const speeds: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i].t - samples[i - 1].t;
    if (dt > 0) speeds.push(Math.abs(samples[i].x - samples[i - 1].x) / dt);
  }
  if (speeds.length < 2) return false;
  const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  if (mean <= 0) return false;
  const variance = speeds.reduce((a, b) => a + (b - mean) ** 2, 0) / speeds.length;
  return Math.sqrt(variance) / mean > 0.02;
}

export function issueChallenge() {
  const now = Date.now();
  const tx = Math.round((0.4 + randomInt(0, 4501) / 10000) * 10000) / 10000; // 0.40 .. 0.85
  const payload: ChallengePayload = { k: "c", id: randomBytes(12).toString("hex"), tx, seed: randomInt(1, 1_000_000), iat: now, exp: now + CHALLENGE_TTL_MS };
  return { challenge: sign(payload), target: tx, seed: payload.seed, expiresAt: payload.exp };
}

export async function verifyChallenge(body: { challenge?: unknown; finalX?: unknown; samples?: unknown }) {
  const c = open<ChallengePayload>(body.challenge, "c");
  await burn(c.id, c.exp); // one attempt per challenge
  const finalX = Number(body.finalX);
  const samples = Array.isArray(body.samples)
    ? (body.samples as { x?: unknown; t?: unknown }[]).slice(0, MAX_SAMPLES + 1).map((s) => ({ x: Number(s?.x), t: Number(s?.t) }))
    : [];
  const ok =
    Number.isFinite(finalX) &&
    Math.abs(finalX - c.tx) <= TOLERANCE &&
    Date.now() - c.iat >= MIN_DRAG_MS &&
    trajectoryLooksHuman(samples, finalX);
  if (!ok) throw new HumanCheckError("human-check-failed", 422);
  const now = Date.now();
  const token: TokenPayload = { k: "h", id: randomBytes(12).toString("hex"), iat: now, exp: now + TOKEN_TTL_MS };
  return { humanToken: sign(token), expiresAt: token.exp };
}

/** Validate AND consume a humanToken (call from every endpoint that enforces it). */
export async function assertHumanToken(token: unknown): Promise<void> {
  if (!humanCheckEnforced()) return;
  const t = open<TokenPayload>(token, "h");
  await burn(t.id, t.exp);
}

/** Helper for route handlers: turn a HumanCheckError into a JSON-able shape. */
export function humanCheckFailure(err: unknown): { error: string; status: number } | null {
  if (err instanceof HumanCheckError) return { error: err.code, status: err.status };
  return null;
}
