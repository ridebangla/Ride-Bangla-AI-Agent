/**
 * price-reminder.ts — "asked the price, then went quiet" reminder.
 *
 * A customer who asks the price of something and never comes back is the
 * most common lost sale. After a turn where the customer showed buying
 * interest (price / product / delivery / quantity / payment signals), this
 * schedules EXACTLY ONE gentle reminder (kind "warm_followup") per
 * conversation. Delivery reuses the existing follow-up processor and its
 * gates (24h window, human takeover, already ordered, blocked customer,
 * channel switches, closed/escalated threads). Additionally the processor
 * cancels the reminder if the customer replied after it was scheduled.
 *
 * The reminder text never contains a price or any figure — the agent
 * quotes prices only from the catalog, in live chat.
 * Fail-soft: a scheduling failure never touches the customer's reply.
 */
import { prisma, withBusinessId } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import {
  classifyIntent,
  extractIntentSignals,
  planClassifiedFollowUps,
} from "@/lib/followup-discipline";

/** Delay before the single reminder (within the 24h platform window). */
export const PRICE_REMINDER_DELAY_MS = 3 * 60 * 60 * 1000;

export function priceReminderText(
  lang: "bn" | "en",
  businessName: string,
  customerName: string | null
): string {
  const name =
    customerName && customerName !== "Unknown" ? ` ${customerName}` : "";
  return lang === "bn"
    ? `হ্যালো${name}, আমি ${businessName} থেকে বলছি। একটু আগে আপনি আমাদের একটি প্রোডাক্ট নিয়ে জানতে চেয়েছিলেন — আর কিছু জানার থাকলে বা অর্ডার করতে চাইলে এখানেই লিখুন, আমি সাথে সাথে সাহায্য করব।`
    : `Hello${name}, this is ${businessName}. You asked about one of our products a little while ago — if you have any more questions or would like to order, just reply here and I'll help right away.`;
}

export async function maybeSchedulePriceReminder(args: {
  conversationId: string;
  customerMessage: string;
  customerName: string | null;
  businessName: string;
  lang: "bn" | "en";
  followUpsEnabled: boolean;
  orderTaken: boolean;
  productNames?: string[];
}): Promise<{ scheduled: boolean; reason?: string }> {
  if (!args.followUpsEnabled) return { scheduled: false, reason: "disabled" };
  if (args.orderTaken) return { scheduled: false, reason: "ordered" };
  try {
    const { signals } = extractIntentSignals(
      args.customerMessage,
      args.productNames ?? []
    );
    const { intent } = classifyIntent(signals);
    if (intent === "none") return { scheduled: false, reason: "no_buying_signal" };

    const existing = (await prisma.followUp.findMany({
      where: { conversationId: args.conversationId },
    })) as unknown as Array<{ kind?: string | null }>;
    const existingKinds = existing
      .map((f) => f.kind)
      .filter((k): k is string => typeof k === "string");
    // One reminder ever per conversation, whatever the intent strength.
    const plan = planClassifiedFollowUps({
      intent: "warm",
      existingKinds,
      hotMaxReminders: null,
    });
    if (plan.blockedReason || plan.schedule.length === 0) {
      return { scheduled: false, reason: plan.blockedReason ?? "already_scheduled" };
    }
    await prisma.followUp.create({
      data: withBusinessId({
        conversationId: args.conversationId,
        message: priceReminderText(args.lang, args.businessName, args.customerName),
        dueAt: new Date(Date.now() + PRICE_REMINDER_DELAY_MS),
        status: "pending",
        kind: plan.schedule[0].kind,
      }),
    });
    return { scheduled: true };
  } catch (err) {
    logger.warn("[price-reminder] scheduling failed (reply unaffected)", {
      conversationId: args.conversationId,
      reason: err instanceof Error ? err.message : String(err),
    });
    return { scheduled: false, reason: "error" };
  }
}

/**
 * "Human is mid-conversation" window. The AI never talks over a person who
 * is actively answering: while the human's last reply is younger than this,
 * a new customer message is held and the AI waits for the remainder of the
 * window; if the human has not written again by then, the AI answers. A
 * customer message that arrives AFTER the window is answered at once.
 * Kept short on purpose (the owner/team are not sitting for hours) and so a
 * serverless turn can safely wait it out.
 */
export const HUMAN_ACTIVE_MS = 25 * 1000;

/** The AI's own check-in after the human went quiet (needs the scheduler). */
export const HUMAN_NUDGE_DELAY_MS = 15 * 60 * 1000;

/** Milliseconds of the human-active window still left (0 = none). */
export function humanActiveRemainingMs(
  metadata: unknown,
  nowMs: number = Date.now()
): number {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return 0;
  const raw = (metadata as { humanReplyAt?: unknown }).humanReplyAt;
  const t = typeof raw === "string" || typeof raw === "number" ? new Date(raw).getTime() : NaN;
  if (!Number.isFinite(t) || nowMs < t - 60_000) return 0;
  return Math.max(0, HUMAN_ACTIVE_MS - (nowMs - t));
}

/** Back-compat helper. */
export function humanRecentlyReplied(metadata: unknown, nowMs: number = Date.now()): boolean {
  return humanActiveRemainingMs(metadata, nowMs) > 0;
}

export function humanQuietNudgeText(lang: "bn" | "en"): string {
  return lang === "bn"
    ? "হ্যালো, আমাদের টিম একটু আগে আপনার সাথে কথা বলছিল। আপনি যে বিষয়টা নিয়ে জানতে চেয়েছিলেন সেটা নিয়ে আর কিছু জানার থাকলে বা এগোতে চাইলে এখানেই লিখুন — আমি সাথে সাথে সাহায্য করব।"
    : "Hello, our team was chatting with you a little while ago. If you have any more questions about what you were looking at, or you'd like to go ahead, just reply here and I'll help right away.";
}

/**
 * A human replied: the AI stays silent while the human is active. If the
 * customer then goes quiet, ONE gentle AI nudge follows (kind
 * "warm_followup" => same gates, one per conversation, cancelled if anyone
 * writes in the thread after it was scheduled).
 */
export async function scheduleHumanQuietNudge(args: {
  conversationId: string;
  replyText: string;
  followUpsEnabled?: boolean;
}): Promise<void> {
  if (args.followUpsEnabled === false) return;
  try {
    const existing = (await prisma.followUp.findMany({
      where: { conversationId: args.conversationId },
    })) as unknown as Array<{ kind?: string | null; status?: string | null }>;
    const kinds = existing
      .filter((f) => f.status === "pending" || f.status === "sent")
      .map((f) => f.kind)
      .filter((k): k is string => typeof k === "string");
    const plan = planClassifiedFollowUps({
      intent: "warm",
      existingKinds: kinds,
      hotMaxReminders: null,
    });
    if (plan.blockedReason || plan.schedule.length === 0) return;
    await prisma.followUp.create({
      data: withBusinessId({
        conversationId: args.conversationId,
        message: humanQuietNudgeText(/[\u0980-\u09FF]/.test(args.replyText) ? "bn" : "en"),
        dueAt: new Date(Date.now() + HUMAN_NUDGE_DELAY_MS),
        status: "pending",
        kind: plan.schedule[0].kind,
      }),
    });
  } catch (err) {
    logger.warn("[human-quiet-nudge] scheduling failed", {
      conversationId: args.conversationId,
      reason: err instanceof Error ? err.message : String(err),
    });
  }
}
