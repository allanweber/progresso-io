import { NextResponse } from "next/server";

import { studentPortal } from "@/server/dal";
import { notFound } from "@/server/api";
import { withStudent } from "@/server/guard";

export const GET = withStudent(
  "student-portal.profile",
  async ({ ctx }) => {
    const profile = await studentPortal.getMyProfile(ctx);
    if (!profile) return notFound("Aluno não encontrado.");
    return NextResponse.json(profile);
  },
);
