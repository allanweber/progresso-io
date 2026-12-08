import { NextResponse } from "next/server";

import { toStudentDto } from "@/lib/students";
import { students } from "@/server/dal";
import { readJson } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { sendAnamnesisInvite, sendPortalInvite } from "@/server/onboarding";
import { admit } from "@/server/student-admission";
import { admissionFailure } from "@/server/student-admission-response";

/**
 * Students collection. The roster reads this via TanStack Query; the merged
 * registration screen posts to it. Registration is one action: it creates the
 * student, assigns (snapshots) the chosen anamnese, and — for ONLINE students —
 * sends the WhatsApp anamnese fill link. Portal access is NOT sent here: the
 * student is only being invited to fill their anamnese; the account-activation
 * link goes out later, on the first diet/workout published (see onboarding.ts).
 * OFFLINE students are just created + assigned (the coach fills the anamnese
 * next). The student admission module owns validation, the student cap, and
 * contact uniqueness.
 */

export const GET = withCoach("students.list", async (_request, ctx) => {
  const roster = await students.listStudents(ctx);
  return NextResponse.json({ students: roster.map(toStudentDto) });
});

export const POST = withCoach("students.register", async (request, ctx) => {
  const body = await readJson(request);
  if (!body.ok) return body.response;

  const result = await admit(ctx, body.data);
  if (!result.ok) return admissionFailure(result, "admit");
  const created = result.student;

  // Registering an online student always starts a conversation, on BOTH channels
  // (e-mail + WhatsApp): with an anamnese, the questionnaire goes first and
  // portal access follows when they submit it; without one, there is nothing to
  // wait for, so the access link goes out now. Holding it back was what left an
  // online aluno registered and never contacted. Offline students get neither —
  // they don't log in.
  let sent = false;
  if (created.modality === "online") {
    const base = process.env.BETTER_AUTH_URL ?? new URL(request.url).origin;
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
});
