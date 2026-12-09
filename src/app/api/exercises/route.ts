import { NextResponse } from "next/server";

import { exerciseFormSchema, exerciseListQuerySchema } from "@/lib/exercises";
import { exercises } from "@/server/dal";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "exercises.list",
  { query: exerciseListQuerySchema },
  async ({ ctx, query }) => {
    return NextResponse.json(await exercises.listExercises(ctx, query));
  },
);

export const POST = withCoach(
  "exercises.create",
  { body: exerciseFormSchema },
  async ({ ctx, body }) => {
    const exercise = await exercises.createExercise(ctx, body);
    logger.info("exercise.created", { exerciseId: exercise.id });
    return NextResponse.json({ exercise }, { status: 201 });
  },
);
