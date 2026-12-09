import { NextResponse } from "next/server";

import { coaches } from "@/server/dal";
import { z } from "@/lib/validation";
import { apiError, authIdSchema, forbidden, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const DELETE = withCoach(
  "coach.team.remove",
  { params: z.object({ coachId: authIdSchema }) },
  async ({ ctx, params }) => {
    if (!(await coaches.isClinicOwner(ctx))) {
      return forbidden("Apenas o responsável pela clínica pode remover coaches.");
    }

    const { coachId } = params;

    const result = await coaches.removeCoach(ctx, coachId);
    if (!result.ok) {
      if (result.reason === "not_found") return notFound("Coach não encontrado.");
      if (result.reason === "is_owner") {
        return apiError("O responsável pela clínica não pode ser removido.", 422);
      }
      return apiError("Você não pode remover a si mesmo.", 422);
    }

    logger.info("coach.removed", { clinicId: ctx.clinicId });
    return NextResponse.json({ ok: true });
  },
);
