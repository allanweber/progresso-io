import { NextResponse } from "next/server";

import { foods } from "@/server/dal";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const DELETE = withCoach(
  "foods.measure.remove",
  { params: z.object({ id: uuidSchema, measureId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { id, measureId } = params;

    const ok = await foods.removeMeasure(ctx, id, measureId);
    if (!ok) return notFound("Medida não encontrada ou não editável.");
    logger.info("food.measure_removed", { foodId: id, measureId });
    return NextResponse.json({ ok: true });
  },
);
