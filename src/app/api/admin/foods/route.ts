import { NextResponse } from "next/server";

import { db } from "@/db";
import { adminFoodListQuerySchema } from "@/lib/admin";
import { foodFormSchema } from "@/lib/foods";
import { admin } from "@/server/dal";
import { apiError, validationError } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin("admin.foods.list", async ({ request }) => {
  const p = new URL(request.url).searchParams;
  const parsed = adminFoodListQuerySchema.safeParse({
    search: p.get("search") || undefined,
    group: p.get("group") || undefined,
    type: p.get("type") || undefined,
    origin: p.get("origin") || undefined,
    clinic: p.get("clinic") || undefined,
    archived: p.get("archived") === "true" ? true : undefined,
    page: p.get("page") || undefined,
    pageSize: p.get("pageSize") || undefined,
    sort: p.get("sort") || undefined,
    dir: p.get("dir") || undefined,
  });
  if (!parsed.success) return validationError(parsed.error);
  const q = parsed.data;

  const result = await admin.listAllFoods(db, {
    search: q.search,
    groupSlug: q.group,
    type: q.type,
    origin: q.origin,
    clinicId: q.clinic,
    includeArchived: q.archived,
    page: q.page,
    pageSize: q.pageSize,
    sort: q.sort,
    dir: q.dir,
  });
  return NextResponse.json(result);
});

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
