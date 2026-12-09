import { NextResponse } from "next/server";

import { db } from "@/db";
import { measureFormSchema } from "@/lib/foods";
import { admin } from "@/server/dal";
import { apiError, idParams } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const POST = withAdmin(
  "admin.foods.measure.add",
  { params: idParams, body: measureFormSchema },
  async ({ params, body }) => {
    const { id } = params;

    const measure = await admin.addBaseMeasure(db, id, body);
    if (!measure) return apiError("Alimento não encontrado.", 404);
    logger.info("admin.food.base_measure_added", { foodId: id, measureId: measure.id });
    return NextResponse.json({ measure }, { status: 201 });
  },
);
