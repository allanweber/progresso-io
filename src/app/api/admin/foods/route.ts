import { NextResponse } from "next/server";

import { db } from "@/db";
import { adminFoodListQuerySchema } from "@/lib/admin";
import { foodFormSchema } from "@/lib/foods";
import { admin } from "@/server/dal";
import { apiError } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin(
  "admin.foods.list",
  { query: adminFoodListQuerySchema },
  async ({ query }) => {
    return NextResponse.json(await admin.listAllFoods(db, query));
  },
);

export const POST = withAdmin(
  "admin.foods.createBase",
  { body: foodFormSchema },
  async ({ body }) => {
    const food = await admin.createBaseFood(db, body);
    if (!food) return apiError("Grupo de alimento inválido.", 422);
    logger.info("admin.food.base_created", { foodId: food.id });
    return NextResponse.json({ food }, { status: 201 });
  },
);
