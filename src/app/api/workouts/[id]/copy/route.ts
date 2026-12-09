import { NextResponse } from "next/server";

import { workouts } from "@/server/dal";
import { apiError, idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const POST = withCoach(
  "workouts.copy",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const result = await workouts.copyWorkout(ctx, id);
    if (!result.ok) {
      if (result.reason === "invalid_exercise") {
        return apiError("Um dos exercícios do treino é inválido.", 422);
      }
      return notFound("Treino não encontrado.");
    }
    logger.info("workout.copied", { sourceWorkoutId: id, workoutId: result.id });
    return NextResponse.json({ workout: { id: result.id } }, { status: 201 });
  },
);
