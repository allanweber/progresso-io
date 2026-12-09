import { NextResponse } from "next/server";

import { exerciseFormSchema } from "@/lib/exercises";
import { exercises } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "exercises.detail",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const exercise = await exercises.getExercise(ctx, id);
    if (!exercise) return notFound("Exercício não encontrado.");

    return NextResponse.json(exercises.exerciseDetailDto(exercise));
  },
);

export const PUT = withCoach(
  "exercises.update",
  { params: idParams, body: exerciseFormSchema },
  async ({ ctx, params, body }) => {
    const { id } = params;

    const exercise = await exercises.updateExercise(ctx, id, body);
    if (!exercise) {
      return notFound("Exercício não encontrado ou não editável.");
    }
    logger.info("exercise.updated", { exerciseId: id });
    return NextResponse.json({ exercise });
  },
);

export const DELETE = withCoach(
  "exercises.archive",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const exercise = await exercises.archiveExercise(ctx, id);
    if (!exercise) {
      return notFound("Exercício não encontrado ou não editável.");
    }
    logger.info("exercise.archived", { exerciseId: id });
    return NextResponse.json({ exercise });
  },
);
