import { NextResponse } from "next/server";

import { db } from "@/db";
import { admin } from "@/server/dal";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const DELETE = withAdmin(
  "admin.foods.measure.remove",
  { params: z.object({ id: uuidSchema, measureId: uuidSchema }) },
  async ({ params }) => {
    const { id, measureId } = params;

    const ok = await admin.removeBaseMeasure(db, id, measureId);
    if (!ok) return notFound("Medida não encontrada.");
    logger.info("admin.food.base_measure_removed", { foodId: id, measureId });
    return NextResponse.json({ ok: true });
  },
);
