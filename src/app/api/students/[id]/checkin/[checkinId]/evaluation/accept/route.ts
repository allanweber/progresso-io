import { NextResponse } from "next/server";

import { evaluationAcceptSchema, defaultNoteBody } from "@/lib/ai-evaluation";
import type { StudentNoteDto } from "@/lib/student-notes";
import { checkinEvaluations, coachCheckins, studentNotes } from "@/server/dal";
import { z } from "@/lib/validation";
import { apiError, notFound, uuidSchema } from "@/server/api";
import { withCoach } from "@/server/guard";

export const POST = withCoach(
  "coach.checkin.evaluation.accept",
  {
    params: z.object({ id: uuidSchema, checkinId: uuidSchema }),
    body: evaluationAcceptSchema,
  },
  async ({ ctx, params, body }) => {
    const { id, checkinId } = params;

    const evaluation = await checkinEvaluations.getEvaluation(ctx, checkinId);
    if (!evaluation) return notFound("Avaliação não encontrada.");
    if (evaluation.status !== "pending") {
      return apiError("Esta avaliação já foi decidida.", 409);
    }

    if (body.bodyFatPct !== null) {
      const saved = await coachCheckins.setAssessmentBodyFat(ctx, id, checkinId, {
        bodyFatPct: body.bodyFatPct,
        bodyFatSource: evaluation.bodyFatSource ?? "estimate",
      });
      if (!saved) return notFound("Check-in não encontrado.");
    }

    await checkinEvaluations.settleEvaluation(
      ctx,
      checkinId,
      "accepted",
      body.bodyFatPct,
    );

    const acceptance =
      body.body.trim() === defaultNoteBody(evaluation.payload).trim()
        ? "accepted"
        : "accepted_edited";

    const note = await studentNotes.createNote(ctx, {
      studentId: id,
      checkinId,
      source: "ai_evaluation",
      body: body.body,
      payload: evaluation.payload,
      acceptance,
      bodyFatPct: body.bodyFatPct,
    });
    if (!note) return notFound("Aluno não encontrado.");
    return NextResponse.json({ note } satisfies { note: StudentNoteDto });
  },
);
