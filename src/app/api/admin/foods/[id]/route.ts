import { NextResponse } from "next/server";

import { db } from "@/db";
import type { AdminFoodDetailDto } from "@/lib/admin";
import { foodFormSchema } from "@/lib/foods";
import { admin } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin(
  "admin.foods.detail",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const food = await admin.getAnyFood(db, id);
    if (!food) return notFound("Alimento não encontrado.");

    const dto: AdminFoodDetailDto = {
      id: food.id,
      code: food.code,
      description: food.description,
      type: food.type,
      groupName: food.groupName,
      groupSlug: food.groupSlug,
      origin: food.origin,
      clinicName: food.clinicName,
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

export const PUT = withAdmin(
  "admin.foods.updateBase",
  { params: idParams, body: foodFormSchema },
  async ({ params, body }) => {
    const { id } = params;

    const food = await admin.updateBaseFood(db, id, body);
    if (!food) return notFound("Alimento base não encontrado ou não editável.");
    logger.info("admin.food.base_updated", { foodId: id });
    return NextResponse.json({ food });
  },
);

export const DELETE = withAdmin(
  "admin.foods.archiveBase",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const food = await admin.archiveBaseFood(db, id);
    if (!food) return notFound("Alimento base não encontrado ou não editável.");
    logger.info("admin.food.base_archived", { foodId: id });
    return NextResponse.json({ food });
  },
);

export const PATCH = withAdmin(
  "admin.foods.unarchiveBase",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const food = await admin.unarchiveBaseFood(db, id);
    if (!food) return notFound("Alimento base não encontrado ou não editável.");
    logger.info("admin.food.base_unarchived", { foodId: id });
    return NextResponse.json({ food });
  },
);
