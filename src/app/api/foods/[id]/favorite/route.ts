import { NextResponse } from "next/server";

import { foods } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const PUT = withCoach(
  "foods.favorite.add",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const ok = await foods.setFavorite(ctx, id, true);
    if (!ok) return notFound("Alimento não encontrado.");
    logger.info("food.favorited", { foodId: id });
    return NextResponse.json({ isFavorite: true });
  },
);

export const DELETE = withCoach(
  "foods.favorite.remove",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const ok = await foods.setFavorite(ctx, id, false);
    if (!ok) return notFound("Alimento não encontrado.");
    logger.info("food.unfavorited", { foodId: id });
    return NextResponse.json({ isFavorite: false });
  },
);
