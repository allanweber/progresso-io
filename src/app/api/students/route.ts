import { NextResponse } from "next/server";

import { studentAdmitBodySchema, toStudentDto } from "@/lib/students";
import { students } from "@/server/dal";
import { appOrigin } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { sendAnamnesisInvite, sendPortalInvite } from "@/server/onboarding";
import { admit } from "@/server/student-admission";
import { admissionFailure } from "@/server/student-admission-response";

export const GET = withCoach("students.list", async ({ ctx }) => {
  const roster = await students.listStudents(ctx);
  return NextResponse.json({ students: roster.map(toStudentDto) });
});

export const POST = withCoach(
  "students.register",
  { body: studentAdmitBodySchema },
  async ({ request, ctx, body }) => {
    const result = await admit(ctx, body);
    if (!result.ok) return admissionFailure(result);
    const created = result.student;

    let sent = false;
    if (created.modality === "online") {
      const base = appOrigin(request);
      const invite = result.anamnesisId
        ? await sendAnamnesisInvite(ctx, created.id, base)
        : await sendPortalInvite(ctx, created.id, base);
      sent = invite.ok;
    }

    logger.info("student.registered", {
      studentId: created.id,
      modality: created.modality,
      sent,
    });
    return NextResponse.json(
      { student: toStudentDto(created), access: created.modality, sent },
      { status: 201 },
    );
  },
);
