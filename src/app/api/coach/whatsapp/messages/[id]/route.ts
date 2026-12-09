import { NextResponse } from "next/server";

import { whatsappQueueActionSchema } from "@/lib/whatsapp-inbox";
import { plans, whatsapp } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { withCoach } from "@/server/guard";
import { whatsappLocked } from "../../route";

export const POST = withCoach(
  "coach.whatsapp.queueAction",
  { params: idParams, body: whatsappQueueActionSchema },
  async ({ ctx, params, body }) => {
    if (!(await plans.getEntitlements(ctx)).whatsapp) return whatsappLocked();

    const { id } = params;

    const message =
      body.action === "handoff"
        ? await whatsapp.markHandedOff(ctx, id)
        : await whatsapp.dismissQueued(ctx, id);
    if (!message) return notFound("Mensagem não encontrada.");

    return NextResponse.json({ message });
  },
);
