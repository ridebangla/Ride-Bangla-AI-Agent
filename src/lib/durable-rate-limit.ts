/**
 * durable-rate-limit.ts — Firestore-backed (shared across serverless
 * instances) limiter for auth-ish and guest-spam endpoints.
 *
 * Why: the in-memory limiter in rate-limit.ts is per server instance, so on
 * serverless an attacker who lands on N instances gets N x the budget. This
 * module keeps ONE counter doc per key in `auth_rate_limits`, updated inside
 * a Firestore transaction (no lost updates under concurrency).
 *
 * Keys are hashed (sha256) before use as a doc id, so raw IPs / uids /
 * identifiers never appear in document paths. Responses built from these
 * results must be identical for existing and non-existing accounts.
 *
 * Failure policy: if the store is unreachable (e.g. quota), log and ALLOW —
 * the in-memory limiter that already sits in front of these routes keeps
 * applying, and a datastore outage must not lock every user out.
 *
 * SERVER-ONLY (node runtime). Never import from middleware or client code.
 * Collection `auth_rate_limits` must be deny-all in firestore.rules
 * (Admin SDK bypasses rules). Optional: Firestore TTL policy on `expireAt`.
 */
import { createHash } from "crypto";
import { getAdminDb } from "@/lib/admin-db";
import { logger } from "@/lib/logger";

const COLLECTION = "auth_rate_limits";

export interface DurableLimit {
  /** Max counted events per window before the key locks. */
  max: number;
  windowMs: number;
  /** Lock duration once exceeded (default: the rest of the window). */
  lockoutMs?: number;
}

export interface DurableResult {
  allowed: boolean;
  retryAfterSec: number;
}

const OPEN: DurableResult = { allowed: true, retryAfterSec: 0 };

function refFor(key: string) {
  const id = createHash("sha256").update(key).digest("hex");
  return getAdminDb().collection(COLLECTION).doc(id);
}

function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/**
 * Count one event against `key`. Denies (and locks) once more than
 * `cfg.max` events land inside the window. Use for request-style limits
 * (send OTP, create ticket, sign in with token).
 */
export async function consumeDurableLimit(
  key: string,
  cfg: DurableLimit
): Promise<DurableResult> {
  try {
    const ref = refFor(key);
    return await getAdminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const now = Date.now();
      const d = snap.exists ? snap.data() || {} : {};
      const lockedUntil = num(d.lockedUntil);
      if (lockedUntil > now) {
        return { allowed: false, retryAfterSec: Math.ceil((lockedUntil - now) / 1000) };
      }
      let windowStart = num(d.windowStart);
      let count = num(d.count);
      if (!windowStart || now - windowStart >= cfg.windowMs) {
        windowStart = now;
        count = 0;
      }
      count += 1;
      let locked = 0;
      if (count > cfg.max) {
        locked = cfg.lockoutMs ? now + cfg.lockoutMs : windowStart + cfg.windowMs;
      }
      tx.set(ref, {
        count,
        windowStart,
        lockedUntil: locked,
        expireAt: new Date(Math.max(locked, windowStart + cfg.windowMs) + 60 * 60 * 1000),
      });
      return locked
        ? { allowed: false, retryAfterSec: Math.max(1, Math.ceil((locked - now) / 1000)) }
        : OPEN;
    });
  } catch (err) {
    logger.warn("[DurableRateLimit] store failed, allowing", {
      error: err instanceof Error ? err.message : String(err),
    });
    return OPEN;
  }
}

/** Read-only: is `key` currently locked? (failure-counter pattern, step 1) */
export async function checkDurableLockout(key: string): Promise<DurableResult> {
  try {
    const snap = await refFor(key).get();
    const lockedUntil = snap.exists ? num(snap.get("lockedUntil")) : 0;
    const now = Date.now();
    if (lockedUntil > now) {
      return { allowed: false, retryAfterSec: Math.ceil((lockedUntil - now) / 1000) };
    }
    return OPEN;
  } catch (err) {
    logger.warn("[DurableRateLimit] lockout read failed, allowing", {
      error: err instanceof Error ? err.message : String(err),
    });
    return OPEN;
  }
}

/**
 * Record one FAILED attempt (wrong code/PIN). Same counter as
 * consumeDurableLimit; call only on failure. Pair with checkDurableLockout
 * before verifying and clearDurableLimit on success.
 */
export async function recordDurableFailure(
  key: string,
  cfg: DurableLimit
): Promise<DurableResult> {
  return consumeDurableLimit(key, cfg);
}

export async function clearDurableLimit(key: string): Promise<void> {
  try {
    await refFor(key).delete();
  } catch {
    /* best effort */
  }
}

/** Standard 429 body helper values. */
export function clientIpOf(request: { headers: { get(name: string): string | null } }): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}
