import { NextResponse } from "next/server";

import { studentPortal } from "@/server/dal";
import { notFound } from "@/server/api";
import { withStudent } from "@/server/guard";

export const GET = withStudent(
  "student-portal.diet.state",
  async ({ ctx }) => {
    const state = await studentPortal.getMyDietState(ctx);
    if (!state) return notFound("Aluno não encontrado.");
    return NextResponse.json(state);
  },
);
