import { NextResponse } from "next/server";

import { workouts } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "workouts.export.opengym",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const result = await workouts.exportOpenGymPlan(ctx, id);
    if (!result) return notFound("Treino não encontrado.");
    logger.info("workout.exported.opengym", { workoutId: id });
    return NextResponse.json(result);
  },
);
