import { NextResponse } from "next/server";

import { assignAnamnesisSchema } from "@/lib/student-anamneses";
import { students, studentAnamneses } from "@/server/dal";
import { toStudentAnamnesisDto } from "@/server/dal/student-anamneses";
import { apiError, appOrigin, idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { sendAnamnesisInvite } from "@/server/onboarding";

export const PUT = withCoach(
  "studentAnamnesis.replaceTemplate",
  { params: idParams, body: assignAnamnesisSchema },
  async ({ request, ctx, params, body }) => {
    const { id } = params;

    const student = await students.getStudent(ctx, id);
    if (!student) return notFound("Aluno não encontrado.");

    const result = await studentAnamneses.assignAnamnesis(
      ctx,
      id,
      body.anamnesisId,
    );
    if (!result.ok) return apiError("Anamnese selecionada não encontrada.", 422);
    logger.info("studentAnamnesis.template_replaced", { studentId: id });

    let inviteSent = false;
    if (student.modality === "online") {
      try {
        const base = appOrigin(request);
        inviteSent = (await sendAnamnesisInvite(ctx, id, base)).ok;
      } catch (error) {
        logger.error("studentAnamnesis.invite_failed", {
          err: error,
          studentId: id,
        });
      }
    }

    return NextResponse.json({
      anamnesis: toStudentAnamnesisDto(result.studentAnamnesis),
      inviteSent,
    });
  },
);
