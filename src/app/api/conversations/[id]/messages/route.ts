import { NextRequest, NextResponse } from "next/server";
import { prisma, withBusinessId, runWithBusiness } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { scheduleHumanQuietNudge } from "@/lib/ai/price-reminder";
import { requireAuth, isAuthenticated } from "@/lib/route-auth";
import { emitNewMessage } from "@/lib/realtime";
import { deliverOwnerReply } from "@/lib/channels/deliver";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, "messages:read");
  if (!isAuthenticated(auth)) return auth;

  return runWithBusiness(auth.businessId, async () => {

    try {
      const { id } = await params;

      const conversation = await prisma.conversation.findUnique({
        where: { id },
      });

      if (!conversation) {
        return NextResponse.json(
          { error: "Conversation not found" },
          { status: 404 }
        );
      }

      const messages = await prisma.message.findMany({
        where: { conversationId: id },
        orderBy: { createdAt: "asc" },
      });

      return NextResponse.json(messages);
    } catch (error) {
      logger.error("Failed to fetch messages:", error);
      return NextResponse.json(
        { error: "Failed to fetch messages" },
        { status: 500 }
      );
    }

  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request, "messages:create");
  if (!isAuthenticated(auth)) return auth;

  return runWithBusiness(auth.businessId, async () => {

    try {
      const { id } = await params;
      const body = await request.json();
      const { content, role } = body;

      if (!content || typeof content !== "string" || content.trim().length === 0) {
        return NextResponse.json(
          { error: "Message content is required" },
          { status: 400 }
        );
      }

      const conversation = await prisma.conversation.findUnique({
        where: { id },
      });

      if (!conversation) {
        return NextResponse.json(
          { error: "Conversation not found" },
          { status: 404 }
        );
      }

      const validRoles = ["customer", "assistant", "system"];
      const messageRole = validRoles.includes(role) ? role : "assistant";

      // Phase 5 (user decision 17): live-chat view — the owner's reply is
      // ALWAYS stored first. Delivery back through the channel's send API
      // is attempted only when that channel is connected (env-gated);
      // otherwise the reply is stored honestly as a dashboard-only reply.
      const isOwnerReply = messageRole === "assistant";
      let deliveryNote: string | null = null;
      let delivered = false;
      if (isOwnerReply) {
        const attempt = await deliverOwnerReply(
          {
            channel: conversation.channel,
            customerContact: conversation.customerContact,
            metadata: conversation.metadata,
          },
          content.trim()
        );
        delivered = attempt.delivered;
        deliveryNote = attempt.deliveryNote;
      }

      const message = await prisma.message.create({
        data: withBusinessId({
          conversationId: id,
          role: messageRole,
          content: content.trim(),
          ...(deliveryNote ? { deliveryNote } : {}),
        }),
      });

      // A human (owner / team) is now talking to this customer: record it so
      // the AI stays silent while the human is active (engine guard), and
      // queue ONE gentle AI nudge for when the customer later goes quiet.
      let humanMeta: Record<string, unknown> | undefined;
      if (isOwnerReply) {
        const prev =
          conversation.metadata &&
          typeof conversation.metadata === "object" &&
          !Array.isArray(conversation.metadata)
            ? (conversation.metadata as Record<string, unknown>)
            : {};
        humanMeta = { ...prev, humanReplyAt: new Date().toISOString() };
      }
      await prisma.conversation.update({
        where: { id },
        data: { updatedAt: new Date(), ...(humanMeta ? { metadata: humanMeta } : {}) },
      });
      if (isOwnerReply) {
        await scheduleHumanQuietNudge({ conversationId: id, replyText: content.trim() });
      }

      emitNewMessage(id, { id: message.id, role: messageRole, content: content.trim() });

      return NextResponse.json(
        { ...message, delivered, deliveryNote },
        { status: 201 }
      );
    } catch (error) {
      logger.error("Failed to create message:", error);
      return NextResponse.json(
        { error: "Failed to create message" },
        { status: 500 }
      );
    }

  });
}
