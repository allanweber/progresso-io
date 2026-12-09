import { NextResponse } from "next/server";

import { foodFormSchema, foodListQuerySchema } from "@/lib/foods";
import { foods } from "@/server/dal";
import { apiError } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "foods.list",
  { query: foodListQuerySchema },
  async ({ ctx, query }) => {
    return NextResponse.json(await foods.listFoods(ctx, query));
  },
);

export const POST = withCoach(
  "foods.create",
  { body: foodFormSchema },
  async ({ ctx, body }) => {
    const food = await foods.createFood(ctx, body);
    if (!food) return apiError("Grupo de alimento inválido.", 422);
    logger.info("food.created", { foodId: food.id });
    return NextResponse.json({ food }, { status: 201 });
  },
);
