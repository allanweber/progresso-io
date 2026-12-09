import { NextResponse } from "next/server";

import { workoutFormSchema, workoutListQuerySchema } from "@/lib/workouts";
import { workouts } from "@/server/dal";
import { apiError } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "workouts.list",
  { query: workoutListQuerySchema },
  async ({ ctx, query }) => {
    return NextResponse.json(await workouts.listWorkouts(ctx, query));
  },
);

export const POST = withCoach(
  "workouts.create",
  { body: workoutFormSchema },
  async ({ ctx, body }) => {
    const result = await workouts.createWorkout(ctx, body);
    if (!result.ok) {
      return apiError("Um dos exercícios selecionados é inválido.", 422);
    }
    logger.info("workout.created", { workoutId: result.id });
    return NextResponse.json({ workout: { id: result.id } }, { status: 201 });
  },
);
