import { NextResponse } from "next/server";

import { validateAnswers } from "@/lib/anamneses";
import { editAnswersSchema } from "@/lib/student-anamneses";
import { students, studentAnamneses } from "@/server/dal";
import { toStudentAnamnesisDto } from "@/server/dal/student-anamneses";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "studentAnamnesis.get",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const student = await students.getStudent(ctx, id);
    if (!student) return notFound("Aluno não encontrado.");

    const row = await studentAnamneses.getStudentAnamnesis(ctx, id);
    return NextResponse.json({
      anamnesis: row ? toStudentAnamnesisDto(row) : null,
    });
  },
);

export const PUT = withCoach(
  "studentAnamnesis.saveAnswers",
  { params: idParams, body: editAnswersSchema },
  async ({ ctx, params, body }) => {
    const { id } = params;

    const current = await studentAnamneses.getStudentAnamnesis(ctx, id);
    if (!current) return notFound("Este aluno não tem uma anamnese.");
    const invalid = validateAnswers(current.sections, body.answers);
    if (Object.keys(invalid).length > 0) {
      return NextResponse.json(
        { error: "Verifique os campos informados.", fieldErrors: invalid },
        { status: 422 },
      );
    }

    const row = await studentAnamneses.saveAnswers(ctx, id, body.answers, "coach");
    if (!row) return notFound("Este aluno não tem uma anamnese.");
    logger.info("studentAnamnesis.answers_saved", { studentId: id });
    return NextResponse.json({ anamnesis: toStudentAnamnesisDto(row) });
  },
);
