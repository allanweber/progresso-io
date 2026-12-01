import { NextResponse } from "next/server";

import type { StudentPrivacyDto } from "@/lib/student-portal";
import { studentPrivacy } from "@/server/dal";
import { notFound } from "@/server/api";
import { withStudent } from "@/server/guard";

export const POST = withStudent(
  "student.privacy.deletionRequest",
  async (_request, ctx) => {
    const privacy = await studentPrivacy.requestMyDeletion(ctx);
    if (!privacy) return notFound("Aluno não encontrado.");
    return NextResponse.json(privacy satisfies StudentPrivacyDto);
  },
);
