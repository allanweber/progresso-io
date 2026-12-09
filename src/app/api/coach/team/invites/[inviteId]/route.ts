import { NextResponse } from "next/server";

import { coachInvitations, coaches } from "@/server/dal";
import { z } from "@/lib/validation";
import { forbidden, notFound, uuidSchema } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const DELETE = withCoach(
  "coach.team.cancelInvite",
  { params: z.object({ inviteId: uuidSchema }) },
  async ({ ctx, params }) => {
    if (!(await coaches.isClinicOwner(ctx))) {
      return forbidden("Apenas o responsável pela clínica pode cancelar convites.");
    }

    const { inviteId } = params;

    const removed = await coachInvitations.revokeInvite(ctx, inviteId);
    if (!removed) return notFound("Convite não encontrado.");

    logger.info("coach.invite_canceled", { clinicId: ctx.clinicId });
    return NextResponse.json({ ok: true });
  },
);
