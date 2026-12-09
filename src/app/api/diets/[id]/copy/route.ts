import { NextResponse } from "next/server";

import { diets } from "@/server/dal";
import { apiError, idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const POST = withCoach(
  "diets.copy",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const result = await diets.copyDiet(ctx, id);
    if (!result.ok) {
      if (result.reason === "invalid_food") {
        return apiError("Um dos alimentos da dieta é inválido.", 422);
      }
      return notFound("Dieta não encontrada.");
    }
    logger.info("diet.copied", { sourceDietId: id, dietId: result.id });
    return NextResponse.json({ diet: { id: result.id } }, { status: 201 });
  },
);
