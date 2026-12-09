import { NextResponse } from "next/server";

import { workoutFormSchema } from "@/lib/workouts";
import { workouts } from "@/server/dal";
import { apiError, idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "workouts.detail",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const workout = await workouts.getWorkout(ctx, id);
    if (!workout) return notFound("Treino não encontrado.");
    return NextResponse.json(workout);
  },
);

export const PUT = withCoach(
  "workouts.update",
  { params: idParams, body: workoutFormSchema },
  async ({ ctx, params, body }) => {
    const { id } = params;

    const result = await workouts.updateWorkout(ctx, id, body);
    if (!result.ok) {
      if (result.reason === "invalid_exercise") {
        return apiError("Um dos exercícios selecionados é inválido.", 422);
      }
      return notFound("Treino não encontrado ou não editável.");
    }
    logger.info("workout.updated", { workoutId: id });
    return NextResponse.json({ workout: { id } });
  },
);

export const DELETE = withCoach(
  "workouts.archive",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const ok = await workouts.archiveWorkout(ctx, id);
    if (!ok) return notFound("Treino não encontrado ou não editável.");
    logger.info("workout.archived", { workoutId: id });
    return NextResponse.json({ workout: { id } });
  },
);

export const PATCH = withCoach(
  "workouts.unarchive",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const ok = await workouts.unarchiveWorkout(ctx, id);
    if (!ok) return notFound("Treino não encontrado ou não editável.");
    logger.info("workout.unarchived", { workoutId: id });
    return NextResponse.json({ workout: { id } });
  },
);
