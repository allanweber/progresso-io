import { NextResponse } from "next/server";

import { photoConsentSchema, type StudentPrivacyDto } from "@/lib/student-portal";
import { studentPrivacy } from "@/server/dal";
import { notFound } from "@/server/api";
import { withStudent } from "@/server/guard";

export const PUT = withStudent(
  "student.privacy.photoConsent",
  { body: photoConsentSchema },
  async ({ ctx, body }) => {
    const privacy = await studentPrivacy.setMyPhotoConsent(ctx, body.photoConsent);
    if (!privacy) return notFound("Aluno não encontrado.");
    return NextResponse.json(privacy satisfies StudentPrivacyDto);
  },
);
