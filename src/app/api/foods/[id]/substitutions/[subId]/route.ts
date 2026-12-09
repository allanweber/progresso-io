import { NextResponse } from "next/server";

import { foods } from "@/server/dal";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const DELETE = withCoach(
  "foods.substitution.remove",
  { params: z.object({ id: uuidSchema, subId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { id, subId } = params;

    const removed = await foods.removeSubstitution(ctx, id, subId);
    if (!removed) return notFound("Substituição não encontrada.");
    logger.info("food.substitution_removed", { foodId: id, substitutionId: subId });
    return NextResponse.json({ ok: true });
  },
);
