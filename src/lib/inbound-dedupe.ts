/**
 * inbound-dedupe.ts — exactly-once guard for provider webhook messages.
 *
 * Meta (Messenger/Instagram) and WhatsApp Cloud redeliver a webhook when
 * the 200 is slow (and the AI turn can take many seconds), so the same
 * customer message could be answered twice — a duplicate reply, and for
 * an order message a duplicate order. The provider message id
 * (Messenger `mid`, WhatsApp `wamid`) is claimed with an atomic
 * Firestore `create()` (fails if the doc exists); only the first
 * delivery processes.
 *
 * Fail-open: if the claim itself errors (data layer down) the message is
 * processed rather than dropped — a missed customer message is worse
 * than a rare duplicate. Messages with no id are always processed.
 * Documents carry `expireAt` for a Firestore TTL policy on that field.
 */

import { createHash } from "node:crypto";
import { getAdminDb } from "./firestore";
import { logger } from "./logger";

export const INBOUND_DEDUPE_COLLECTION = "inbound_message_dedupe";
const TTL_MS = 3 * 24 * 60 * 60 * 1000;

export function inboundDedupeDocId(
  businessId: string,
  provider: string,
  messageId: string
): string {
  return createHash("sha256")
    .update(`${businessId}\u0000${provider}\u0000${messageId}`)
    .digest("hex")
    .slice(0, 40);
}

/** true = first time seen (process it); false = duplicate (skip). */
export async function claimInboundMessage(
  businessId: string,
  provider: string,
  messageId: string | null | undefined
): Promise<boolean> {
  const id = (messageId ?? "").trim();
  if (!id || !businessId) return true;
  try {
    await getAdminDb()
      .collection(INBOUND_DEDUPE_COLLECTION)
      .doc(inboundDedupeDocId(businessId, provider, id))
      .create({
        businessId,
        provider,
        createdAt: new Date(),
        expireAt: new Date(Date.now() + TTL_MS),
      });
    return true;
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    if (code === 6 || code === "already-exists" || code === "ALREADY_EXISTS") {
      return false;
    }
    logger.warn("[inbound-dedupe] claim failed; processing anyway", {
      error: err instanceof Error ? err.message : String(err),
    });
    return true;
  }
}
