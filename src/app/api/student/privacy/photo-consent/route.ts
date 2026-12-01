import { NextResponse } from "next/server";

import { photoConsentSchema, type StudentPrivacyDto } from "@/lib/student-portal";
import { studentPrivacy } from "@/server/dal";
import { notFound, readJson, validationError } from "@/server/api";
import { withStudent } from "@/server/guard";

export const PUT = withStudent(
  "student.privacy.photoConsent",
  async (request, ctx) => {
    const body = await readJson(request);
    if (!body.ok) return body.response;
    const parsed = photoConsentSchema.safeParse(body.data);
    if (!parsed.success) return validationError(parsed.error);

    const privacy = await studentPrivacy.setMyPhotoConsent(
      ctx,
      parsed.data.photoConsent,
    );
    if (!privacy) return notFound("Aluno não encontrado.");
    return NextResponse.json(privacy satisfies StudentPrivacyDto);
  },
);
