import { NextResponse } from "next/server";

import { foodFormSchema, type FoodDetailDto } from "@/lib/foods";
import { foods } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "foods.detail",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const food = await foods.getFood(ctx, id);
    if (!food) return notFound("Alimento não encontrado.");

    const dto: FoodDetailDto = {
      id: food.id,
      code: food.code,
      description: food.description,
      type: food.type,
      groupName: food.groupName,
      groupSlug: food.groupSlug,
      origin: food.origin,
      isFavorite: food.isFavorite,
      archived: food.archived,
      energyKcal: food.energyKcal,
      protein: food.protein,
      carbohydrate: food.carbohydrate,
      fat: food.fat,
      fiber: food.fiber,
      sodium: food.sodium,
      nutrients: food.nutrients.map((n) => ({
        id: n.id,
        label: n.label,
        unit: n.unit,
        kind: n.kind,
        value: n.value,
        isTrace: n.isTrace,
      })),
      substitutes: food.substitutes.map((s) => ({
        id: s.id,
        foodId: s.foodId,
        description: s.description,
        code: s.code,
        grams: s.grams,
        origin: s.origin,
        removable: s.removable,
      })),
      measures: food.measures.map((m) => ({
        id: m.id,
        label: m.label,
        grams: m.grams,
        isDefault: m.isDefault,
        origin: m.origin,
        removable: m.removable,
      })),
    };
    return NextResponse.json(dto);
  },
);

export const PUT = withCoach(
  "foods.update",
  { params: idParams, body: foodFormSchema },
  async ({ ctx, params, body }) => {
    const { id } = params;

    const food = await foods.updateFood(ctx, id, body);
    if (!food) return notFound("Alimento não encontrado ou não editável.");
    logger.info("food.updated", { foodId: id });
    return NextResponse.json({ food });
  },
);

export const DELETE = withCoach(
  "foods.archive",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const food = await foods.archiveFood(ctx, id);
    if (!food) return notFound("Alimento não encontrado ou não editável.");
    logger.info("food.archived", { foodId: id });
    return NextResponse.json({ food });
  },
);
