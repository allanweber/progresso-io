import { NextResponse } from "next/server";

import { apiError, appOrigin, idParams } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { sendPortalInvite } from "@/server/onboarding";

export const POST = withCoach(
  "invite.send",
  { params: idParams },
  async ({ request, ctx, params }) => {
    const result = await sendPortalInvite(ctx, params.id, appOrigin(request));
    if (!result.ok) {
      switch (result.reason) {
        case "no_phone":
          return apiError("Adicione um WhatsApp ao aluno para enviar o acesso.", 422);
        case "already_active":
          return apiError("Este aluno já ativou o acesso.", 409);
        case "archived":
          return apiError("Reative o aluno antes de convidá-lo.", 409);
        case "no_anamnesis":
          return apiError("Não foi possível enviar o convite.", 400);
      }
    }

    logger.info("invite.sent", { studentId: params.id });
    return NextResponse.json({ ok: true });
  },
);
