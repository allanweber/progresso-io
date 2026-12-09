import { NextResponse } from "next/server";

import { measureFormSchema } from "@/lib/foods";
import { foods } from "@/server/dal";
import { apiError, idParams } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const POST = withCoach(
  "foods.measure.add",
  { params: idParams, body: measureFormSchema },
  async ({ ctx, params, body }) => {
    const { id } = params;

    const measure = await foods.addMeasure(ctx, id, body);
    if (!measure) return apiError("Alimento não encontrado.", 404);
    logger.info("food.measure_added", { foodId: id, measureId: measure.id });
    return NextResponse.json({ measure }, { status: 201 });
  },
);
