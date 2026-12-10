import { NextRequest, NextResponse } from "next/server";
import { assertHumanToken, humanCheckFailure } from "@/lib/human-check";
import * as admin from "firebase-admin";
import { getUnscopedPrisma } from "@/lib/prisma";
import {
  generateRefreshToken,
  generateToken,
  generateTwoFactorPendingToken,
  isDatastoreQuotaError,
  setSessionCookies,
  setTwoFactorPendingCookie,
} from "@/lib/auth";
import { resolveSignInAdmin } from "@/lib/admin-resolution";
import { logger } from "@/lib/logger";
import { consumeDurableLimit, clientIpOf } from "@/lib/durable-rate-limit";

function getFirebaseAdminAuth(): admin.auth.Auth {
  if (!admin.apps.length) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    let privateKey = process.env.FIREBASE_PRIVATE_KEY;
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error("Firebase Admin is not configured");
    }
    privateKey = privateKey.replace(/\\n/g, "\n");
    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
      projectId,
    });
  }
  return admin.auth();
}

// POST /api/auth/firebase — sign in with a Firebase ID token.
//
// The AI Agent shares the Admin Console's Firebase project: the same
// email + password signs into both, and passwords are managed entirely in
// the Firebase console (this app never sees them). The login page's
// Google button exchanges here too. There is deliberately NO
// email-verification wall on this route: the password path proves
// control of the account's own credential, and account resolution
// (pickSignInAdmin — uid binding → INTERNAL owner business → earliest)
// lands a verified token on the ONE right record even when several
// admin records share the email, as the holder account's do.
//
// Bootstrap: the first-ever Firebase sign-in becomes Super Admin.
// Afterwards the email must match an existing agent admin (fail-closed).
export async function POST(request: NextRequest) {
  // Durable per-IP cap (cross-instance): 30 exchanges / 15 min. A real
  // sign-in is one call; this only bites token-stuffing / replay floods.
  const durable = await consumeDurableLimit(`fb-auth:${clientIpOf(request)}`, {
    max: 30,
    windowMs: 15 * 60 * 1000,
  });
  if (!durable.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(durable.retryAfterSec) } }
    );
  }
  try {
    const body = await request.json();
    const { idToken } = body;
    if (!idToken || typeof idToken !== "string") {
      return NextResponse.json(
        { error: "Sign-in token is required" },
        { status: 400 }
      );
    }
    // "I'm not a robot" slider puzzle: server-enforced, single-use token.
    try {
      await assertHumanToken(body.humanToken);
    } catch (err) {
      const f = humanCheckFailure(err);
      return NextResponse.json(
        { error: "Please complete the robot check and try again.", code: f?.error ?? "human-check-invalid" },
        { status: f?.status === 503 ? 503 : 403 }
      );
    }

    let decoded: admin.auth.DecodedIdToken;
    try {
      decoded = await getFirebaseAdminAuth().verifyIdToken(idToken, true);
    } catch {
      return NextResponse.json(
        { error: "Invalid or expired sign-in. Please sign in again." },
        { status: 401 }
      );
    }

    const email = (decoded.email || "").toLowerCase().trim();
    if (!email) {
      return NextResponse.json(
        { error: "This sign-in has no email address." },
        { status: 403 }
      );
    }

    const db = getUnscopedPrisma();
    // Q-SIGNIN (2026-10-23): this resolution is the ONE indispensable
    // Firestore read on the sign-in path — the session JWT carries the
    // admin doc's id + role, which exist nowhere else, so they can
    // never be fabricated from the Firebase token alone. Inside
    // resolveSignInAdmin, a quota failure falls back to this instance's
    // remembered PROVEN resolution for the same (email, uid) when one
    // exists (degraded sign-in, privileges exactly as last proven); a
    // quota failure with nothing remembered propagates to the honest
    // 503 in the catch below.
    const resolved = await resolveSignInAdmin(db, email, decoded.uid);
    let agentAdmin = resolved.admin;
    if (resolved.degraded) {
      logger.warn(
        `[Auth] Firebase sign-in completed in degraded mode for ${email} (data store quota-exhausted; proven resolution reused)`
      );
    }

    if (!agentAdmin) {
      // Bootstrap: no agent admin carries an email yet (e.g. fresh install
      // or migration from the old username/password seed) -> the first
      // Firebase sign-in becomes Super Admin.
      // Q-SIGNIN note: this full-population check is the second named
      // gating read, and it gates ONLY this no-match path (an unknown
      // email, or a true first install) — distinguishing "first-ever
      // sign-in" (create the Super Admin) from "unknown email on a
      // populated install" (403, fail-closed) inherently requires
      // knowing whether ANY admin carries an email. It never runs for a
      // recognised account.
      const allAdmins = await db.admin.findMany({});
      const hasEmailAdmin = allAdmins.some(
        (a) => typeof a.email === "string" && a.email
      );
      if (hasEmailAdmin) {
        logger.warn(`[Auth] Firebase sign-in denied (unknown email=${email})`);
        return NextResponse.json(
          { error: "This email is not authorized for the AI Agent." },
          { status: 403 }
        );
      }
      const displayName =
        (decoded.name as string | undefined) || email.split("@")[0];
      agentAdmin = await db.admin.create({
        data: {
          username: email,
          email,
          // Password login is retired; this marker is not a valid bcrypt hash.
          password: "FIREBASE_AUTH",
          name: displayName,
          role: "super_admin",
          businessId: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
        } as Record<string, unknown>,
      });
      logger.warn(
        `[Auth] Firebase bootstrap: ${email} became Super Admin of the AI Agent`
      );
    }

    // TEAM 2FA (2026-11-03) — second-factor challenge, delimited addition:
    // a 2FA-enabled account gets NO session cookies here. Instead it gets
    // a short-lived pending token (its own cookie) and the client shows
    // the code-entry form; POST /api/auth/two-factor/verify exchanges
    // pending token + valid code for the session pair below. A pending
    // token is not an access token (verifySessionToken rejects its type),
    // so it opens no dashboard or API route on its own.
    if (
      (agentAdmin as { twoFactorEnabled?: unknown }).twoFactorEnabled === true
    ) {
      const pendingToken = generateTwoFactorPendingToken(
        agentAdmin.id,
        agentAdmin.role
      );
      const pendingResponse = NextResponse.json({
        success: true,
        twoFactorRequired: true,
        user: {
          id: agentAdmin.id,
          email,
          name: agentAdmin.name,
          role: agentAdmin.role,
        },
      });
      pendingResponse.cookies.set(setTwoFactorPendingCookie(pendingToken));
      return pendingResponse;
    }

    const token = generateToken(agentAdmin.id, agentAdmin.role);
    const refreshToken = generateRefreshToken(agentAdmin.id, agentAdmin.role);

    const response = NextResponse.json({
      success: true,
      // Present only on a quota-degraded sign-in (see above) so the
      // client/session state can label it honestly; absent normally.
      ...(resolved.degraded ? { degraded: true } : {}),
      user: {
        id: agentAdmin.id,
        email,
        name: agentAdmin.name,
        role: agentAdmin.role,
      },
    });
    setSessionCookies(response, token, refreshToken);
    return response;
  } catch (err) {
    logger.warn(
      `[Auth] Firebase sign-in failed: ${err instanceof Error ? err.message : "unknown"}`
    );
    // A quota-exhausted account store (Firestore RESOURCE_EXHAUSTED) is
    // not a credential failure, and retrying immediately cannot succeed
    // while it lasts - answer honestly instead of implying the visitor's
    // sign-in itself was wrong. Q-SIGNIN: this 503 now fires ONLY when
    // the one indispensable read (identity resolution, above) failed
    // with quota AND no proven resolution was remembered — every other
    // read on this path is fail-soft or deferred.
    if (isDatastoreQuotaError(err)) {
      return NextResponse.json(
        {
          error:
            "Sign-in is temporarily unavailable. Please try again later.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Sign-in failed. Please try again." },
      { status: 500 }
    );
  }
}
