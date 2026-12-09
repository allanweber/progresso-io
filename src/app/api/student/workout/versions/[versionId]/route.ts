import { NextResponse } from "next/server";

import { studentPortal } from "@/server/dal";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { withStudent } from "@/server/guard";

export const GET = withStudent(
  "student-portal.workout.version",
  { params: z.object({ versionId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { versionId } = params;

    const version = await studentPortal.getMyWorkoutVersion(ctx, versionId);
    if (!version) return notFound("Versão não encontrada.");
    return NextResponse.json(version);
  },
);
