import { NextResponse } from "next/server";

import { dietFormSchema } from "@/lib/diets";
import { diets } from "@/server/dal";
import { apiError, idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "diets.detail",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const diet = await diets.getDiet(ctx, id);
    if (!diet) return notFound("Dieta não encontrada.");
    return NextResponse.json(diet);
  },
);

export const PUT = withCoach(
  "diets.update",
  { params: idParams, body: dietFormSchema },
  async ({ ctx, params, body }) => {
    const { id } = params;

    const result = await diets.updateDiet(ctx, id, body);
    if (!result.ok) {
      if (result.reason === "invalid_food") {
        return apiError("Um dos alimentos selecionados é inválido.", 422);
      }
      return notFound("Dieta não encontrada ou não editável.");
    }
    logger.info("diet.updated", { dietId: id });
    return NextResponse.json({ diet: { id } });
  },
);

export const DELETE = withCoach(
  "diets.archive",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const ok = await diets.archiveDiet(ctx, id);
    if (!ok) return notFound("Dieta não encontrada ou não editável.");
    logger.info("diet.archived", { dietId: id });
    return NextResponse.json({ diet: { id } });
  },
);

export const PATCH = withCoach(
  "diets.unarchive",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const ok = await diets.unarchiveDiet(ctx, id);
    if (!ok) return notFound("Dieta não encontrada ou não editável.");
    logger.info("diet.unarchived", { dietId: id });
    return NextResponse.json({ diet: { id } });
  },
);
