import { NextResponse } from "next/server";

import { workoutFormSchema, workoutListQuerySchema } from "@/lib/workouts";
import { workouts } from "@/server/dal";
import { apiError, validationError } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach("workouts.list", async ({ request, ctx }) => {
  const p = new URL(request.url).searchParams;
  const parsed = workoutListQuerySchema.safeParse({
    search: p.get("search") || undefined,
    includeArchived: p.get("includeArchived") === "true" ? true : undefined,
    page: p.get("page") || undefined,
    pageSize: p.get("pageSize") || undefined,
  });
  if (!parsed.success) return validationError(parsed.error);
  const q = parsed.data;

  const result = await workouts.listWorkouts(ctx, {
    search: q.search,
    includeArchived: q.includeArchived,
    page: q.page,
    pageSize: q.pageSize,
  });
  return NextResponse.json(result);
});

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
