import { NextResponse } from "next/server";

import type { StudentPrivacyDto } from "@/lib/student-portal";
import { studentPrivacy } from "@/server/dal";
import { notFound } from "@/server/api";
import { withStudent } from "@/server/guard";

export const GET = withStudent("student.privacy", async (_request, ctx) => {
  const privacy = await studentPrivacy.getMyPrivacy(ctx);
  if (!privacy) return notFound("Aluno não encontrado.");
  return NextResponse.json(privacy satisfies StudentPrivacyDto);
});
