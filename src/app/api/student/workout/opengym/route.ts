import { NextResponse } from "next/server";

import { studentPortal } from "@/server/dal";
import { notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withStudent } from "@/server/guard";

export const GET = withStudent(
  "student-portal.workout.export.opengym",
  async (_request, ctx) => {
    const result = await studentPortal.exportMyOpenGymPlan(ctx);
    if (!result) return notFound("Treino não encontrado.");
    logger.info("student-portal.workout.exported.opengym", { userId: ctx.userId });
    return NextResponse.json(result);
  },
);
