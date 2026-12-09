import { NextResponse } from "next/server";

import { db } from "@/db";
import { admin } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const DELETE = withAdmin(
  "admin.workouts.delete",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const ok = await admin.hardDeleteWorkout(db, id);
    if (!ok) return notFound("Treino não encontrado.");
    logger.info("admin.workout_deleted", { workoutId: id });
    return NextResponse.json({ ok: true });
  },
);
