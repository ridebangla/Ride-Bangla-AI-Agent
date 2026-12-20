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
