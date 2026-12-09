import { NextResponse } from "next/server";

import { apiError, appOrigin, idParams } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { sendAnamnesisInvite } from "@/server/onboarding";

export const POST = withCoach(
  "anamnesis.invite",
  { params: idParams },
  async ({ request, ctx, params }) => {
    const { id } = params;

    const base = appOrigin(request);
    const result = await sendAnamnesisInvite(ctx, id, base);
    if (!result.ok) {
      if (result.reason === "no_phone") {
        return apiError("Adicione um WhatsApp ao aluno para enviar a anamnese.", 422);
      }
      if (result.reason === "archived") {
        return apiError("Reative o aluno antes de enviar a anamnese.", 409);
      }
      if (result.reason === "no_anamnesis") {
        return apiError("Esta anamnese não está pendente de preenchimento.", 409);
      }
      return apiError("Não foi possível enviar a anamnese.", 400);
    }

    logger.info("anamnesis.invite_sent", { studentId: id });
    return NextResponse.json({ ok: true });
  },
);
