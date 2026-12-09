import { NextResponse } from "next/server";

import { studentWorkouts } from "@/server/dal";
import { notFound, versionParams } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "student-workout.export.opengym",
  { params: versionParams },
  async ({ ctx, params }) => {
    const { id, versionId } = params;

    const result = await studentWorkouts.exportOpenGymPlan(ctx, id, versionId);
    if (!result) return notFound("Versão não encontrada.");
    logger.info("student-workout.exported.opengym", { studentId: id, versionId });
    return NextResponse.json(result);
  },
);
