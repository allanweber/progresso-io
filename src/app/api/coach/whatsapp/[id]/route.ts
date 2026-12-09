import { NextResponse } from "next/server";

import { whatsappSendSchema } from "@/lib/whatsapp-inbox";
import { plans, whatsapp } from "@/server/dal";
import { WhatsAppSendError } from "@/server/dal/whatsapp";
import { apiError, idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { whatsappLocked } from "../route";

export const GET = withCoach(
  "coach.whatsapp.thread",
  { params: idParams },
  async ({ ctx, params }) => {
    if (!(await plans.getEntitlements(ctx)).whatsapp) return whatsappLocked();

    const { id } = params;

    const thread = await whatsapp.getThread(ctx, id);
    if (!thread) return notFound("Conversa não encontrada.");

    await whatsapp.markRead(ctx, id);
    return NextResponse.json(thread);
  },
);

export const POST = withCoach(
  "coach.whatsapp.send",
  { params: idParams, body: whatsappSendSchema },
  async ({ ctx, params, body }) => {
    if (!(await plans.getEntitlements(ctx)).whatsapp) return whatsappLocked();

    const { id } = params;

    try {
      const message = await whatsapp.sendMessage(ctx, id, body);
      if (!message) return notFound("Conversa não encontrada.");
      logger.info("whatsapp.message_sent", {
        conversationId: id,
        messageId: message.id,
        type: message.type,
      });
      return NextResponse.json({ message }, { status: 201 });
    } catch (error) {
      if (error instanceof WhatsAppSendError) {
        if (error.code === "window_closed") {
          return apiError(
            "A janela de 24h está fechada. Envie um template aprovado.",
            422,
          );
        }
        return apiError("Template inválido ou não aprovado.", 422);
      }
      throw error;
    }
  },
);
