import { NextResponse } from "next/server";

import { foodFormSchema, foodListQuerySchema } from "@/lib/foods";
import { foods } from "@/server/dal";
import { apiError, validationError } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach("foods.list", async ({ request, ctx }) => {
  const p = new URL(request.url).searchParams;
  const parsed = foodListQuerySchema.safeParse({
    search: p.get("search") || undefined,
    group: p.get("group") || undefined,
    type: p.get("type") || undefined,
    favorite: p.get("favorite") === "true" ? true : undefined,
    page: p.get("page") || undefined,
    pageSize: p.get("pageSize") || undefined,
    sort: p.get("sort") || undefined,
    dir: p.get("dir") || undefined,
  });
  if (!parsed.success) return validationError(parsed.error);
  const q = parsed.data;

  const result = await foods.listFoods(ctx, {
    search: q.search,
    groupSlug: q.group,
    type: q.type,
    favoritesOnly: q.favorite,
    page: q.page,
    pageSize: q.pageSize,
    sort: q.sort,
    dir: q.dir,
  });
  return NextResponse.json(result);
});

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
