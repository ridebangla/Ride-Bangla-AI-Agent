/**
 * Unified support queue bridge (owner rule 2026-12-07).
 *
 * A ticket opened from the AI chat widget on a Ride Bangla site is created in
 * Prisma (the AI dashboard queue). For Ride Bangla's own business it is ALSO
 * mirrored into Firestore `support_tickets` so the Admin Console / customer
 * care sees it, and admin replies written there are read back into the widget
 * thread (see /api/chat/thread). Best-effort: never throws into the chat.
 */
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firestore";
import { logger } from "@/lib/logger";

export const COMPANY_SLUG = "ride-bangla";

export async function mirrorTicketToSupportQueue(input: {
  prismaTicketId: string;
  conversationId?: string | null;
  reference?: string | null;
  title: string;
  description: string;
  priority?: string | null;
  sourceSite?: string | null;
  visitorContact?: string | null;
}): Promise<string | null> {
  try {
    const db = getAdminDb();
    const contact = (input.visitorContact || "").trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
    const doc = await db.collection("support_tickets").add({
      subject: input.title.slice(0, 140),
      description: input.description,
      audience: "website_visitor",
      requesterId: "",
      priority: input.priority === "high" || input.priority === "urgent" ? "high" : "normal",
      status: "open",
      category: "ai_chat",
      requesterName: "AI chat visitor",
      requesterEmail: isEmail ? contact : "",
      requesterPhone: !isEmail && /^[+\d][\d\s-]{6,}$/.test(contact) ? contact : "",
      source: "ai_widget",
      sourceUrl: input.sourceSite || "",
      conversationId: input.conversationId || "",
      prismaTicketId: input.prismaTicketId,
      reference: input.reference || "",
      attachments: [],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return doc.id;
  } catch (error) {
    logger.warn("[support-mirror] mirror failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/** Staff replies on the mirrored ticket(s) of a widget conversation. */
export async function readStaffRepliesForConversation(
  conversationId: string,
  since: Date | null
): Promise<Array<{ id: string; content: string; createdAt: Date }>> {
  try {
    const db = getAdminDb();
    const tickets = await db
      .collection("support_tickets")
      .where("conversationId", "==", conversationId)
      .limit(5)
      .get();
    const out: Array<{ id: string; content: string; createdAt: Date }> = [];
    for (const t of tickets.docs) {
      const msgs = await t.ref.collection("messages").limit(100).get();
      for (const m of msgs.docs) {
        const d = m.data();
        const role = String(d.senderRole ?? d.sender_role ?? "").toLowerCase();
        const staff = d.senderType === "staff" || d.isStaff === true || (role !== "" && role !== "customer" && role !== "user" && role !== "visitor");
        if (!staff || d.isInternal === true || d.internal === true) continue;
        const text = String(d.text ?? d.message ?? d.body ?? "").trim();
        if (!text) continue;
        const ts = d.createdAt?.toDate?.() ?? new Date();
        if (since && ts <= since) continue;
        out.push({ id: `fs-${m.id}`, content: text, createdAt: ts });
      }
    }
    return out.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  } catch {
    return [];
  }
}
