import { NextResponse } from "next/server";

import { exercises } from "@/server/dal";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const DELETE = withCoach(
  "exercises.substitution.remove",
  { params: z.object({ id: uuidSchema, subId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { id, subId } = params;

    const removed = await exercises.removeExerciseSubstitution(ctx, id, subId);
    if (!removed) return notFound("Substituição não encontrada.");
    logger.info("exercise.substitution_removed", {
      exerciseId: id,
      substitutionId: subId,
    });
    return NextResponse.json({ ok: true });
  },
);
