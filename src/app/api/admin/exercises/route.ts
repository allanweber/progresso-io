import { NextResponse } from "next/server";

import { db } from "@/db";
import { adminExerciseListQuerySchema } from "@/lib/admin";
import { exerciseFormSchema } from "@/lib/exercises";
import { admin } from "@/server/dal";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin(
  "admin.exercises.list",
  { query: adminExerciseListQuerySchema },
  async ({ query }) => {
    return NextResponse.json(await admin.listAllExercises(db, query));
  },
);

export const POST = withAdmin(
  "admin.exercises.create",
  { body: exerciseFormSchema },
  async ({ body }) => {
    const exercise = await admin.createBaseExercise(db, body);
    logger.info("admin.exercise.created", { exerciseId: exercise.id });
    return NextResponse.json({ exercise }, { status: 201 });
  },
);
