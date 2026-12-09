import { NextResponse } from "next/server";

import { db } from "@/db";
import { substitutionFormSchema } from "@/lib/foods";
import { admin } from "@/server/dal";
import { apiError, idParams } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

const REASONS: Record<string, { message: string; status: number }> = {
  same_food: { message: "Um alimento não pode substituir a si mesmo.", status: 422 },
  food_not_found: { message: "Alimento não encontrado.", status: 404 },
  substitute_not_found: { message: "Alimento substituto não encontrado.", status: 422 },
  duplicate: { message: "Este substituto já está cadastrado.", status: 409 },
};

export const POST = withAdmin(
  "admin.foods.substitution.add",
  { params: idParams, body: substitutionFormSchema },
  async ({ params, body }) => {
    const { id } = params;

    const result = await admin.addBaseSubstitution(
      db,
      id,
      body.substituteFoodId,
      body.grams,
    );
    if (!result.ok) {
      const r = REASONS[result.reason];
      return apiError(r.message, r.status);
    }
    logger.info("admin.food.base_substitution_added", {
      foodId: id,
      substituteFoodId: body.substituteFoodId,
    });
    return NextResponse.json({ substitute: result.substitute }, { status: 201 });
  },
);
