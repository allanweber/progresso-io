import { NextResponse } from "next/server";

import { dietFormSchema, dietListQuerySchema } from "@/lib/diets";
import { diets } from "@/server/dal";
import { apiError } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "diets.list",
  { query: dietListQuerySchema },
  async ({ ctx, query }) => {
    return NextResponse.json(await diets.listDiets(ctx, query));
  },
);

export const POST = withCoach(
  "diets.create",
  { body: dietFormSchema },
  async ({ ctx, body }) => {
    const result = await diets.createDiet(ctx, body);
    if (!result.ok) {
      return apiError("Um dos alimentos selecionados é inválido.", 422);
    }
    logger.info("diet.created", { dietId: result.id });
    return NextResponse.json({ diet: { id: result.id } }, { status: 201 });
  },
);
