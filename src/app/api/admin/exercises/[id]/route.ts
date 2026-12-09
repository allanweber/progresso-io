import { NextResponse } from "next/server";

import { db } from "@/db";
import type { AdminExerciseDetailDto } from "@/lib/admin";
import { exerciseFormSchema } from "@/lib/exercises";
import { admin, exercises } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin(
  "admin.exercises.detail",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const exercise = await admin.getAnyExercise(db, id);
    if (!exercise) return notFound("Exercício não encontrado.");

    const dto: AdminExerciseDetailDto = {
      ...exercises.exerciseDetailDto(exercise),
      clinicName: exercise.clinicName,
    };
    return NextResponse.json(dto);
  },
);

export const PUT = withAdmin(
  "admin.exercises.update",
  { params: idParams, body: exerciseFormSchema },
  async ({ params, body }) => {
    const { id } = params;

    const exercise = await admin.updateBaseExercise(db, id, body);
    if (!exercise) {
      return notFound("Exercício não encontrado ou não editável.");
    }
    logger.info("admin.exercise.updated", { exerciseId: id });
    return NextResponse.json({ exercise });
  },
);

export const DELETE = withAdmin(
  "admin.exercises.archive",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const exercise = await admin.archiveAnyExercise(db, id);
    if (!exercise) return notFound("Exercício não encontrado.");
    logger.info("admin.exercise.archived", { exerciseId: id });
    return NextResponse.json({ exercise });
  },
);

export const PATCH = withAdmin(
  "admin.exercises.unarchive",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const exercise = await admin.unarchiveAnyExercise(db, id);
    if (!exercise) return notFound("Exercício não encontrado.");
    logger.info("admin.exercise.unarchived", { exerciseId: id });
    return NextResponse.json({ exercise });
  },
);
