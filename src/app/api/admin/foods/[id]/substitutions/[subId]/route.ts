import { NextResponse } from "next/server";

import { db } from "@/db";
import { admin } from "@/server/dal";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const DELETE = withAdmin(
  "admin.foods.substitution.remove",
  { params: z.object({ id: uuidSchema, subId: uuidSchema }) },
  async ({ params }) => {
    const { id, subId } = params;

    const removed = await admin.removeBaseSubstitution(db, id, subId);
    if (!removed) return notFound("Substituição não encontrada.");
    logger.info("admin.food.base_substitution_removed", {
      foodId: id,
      substitutionId: subId,
    });
    return NextResponse.json({ ok: true });
  },
);
