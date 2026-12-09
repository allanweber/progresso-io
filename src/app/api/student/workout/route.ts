import { NextResponse } from "next/server";

import { studentPortal } from "@/server/dal";
import { notFound } from "@/server/api";
import { withStudent } from "@/server/guard";

export const GET = withStudent(
  "student-portal.workout.state",
  async ({ ctx }) => {
    const state = await studentPortal.getMyWorkoutState(ctx);
    if (!state) return notFound("Aluno não encontrado.");
    return NextResponse.json(state);
  },
);
