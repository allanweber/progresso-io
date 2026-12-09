import { NextResponse } from "next/server";

import {
  EVALUATION_REFUSAL_MESSAGES,
  evaluationRequestSchema,
  type AiEvaluationRunDto,
  type EvaluationRefusalCode,
} from "@/lib/ai-evaluation";
import { checkinEvaluations } from "@/server/dal";
import { evaluateCheckin } from "@/server/ai/evaluate";
import { z } from "@/lib/validation";
import { apiError, notFound, uuidSchema } from "@/server/api";
import { withCoach } from "@/server/guard";

const REFUSAL_STATUS: Record<EvaluationRefusalCode, number> = {
  not_configured: 503,
  no_anamnesis: 409,
  quota_exceeded: 402,
  already_running: 409,
  no_checkin_data: 409,
};

export const POST = withCoach(
  "coach.checkin.evaluate",
  {
    params: z.object({ id: uuidSchema, checkinId: uuidSchema }),
    body: evaluationRequestSchema,
  },
  async ({ ctx, params, body }) => {
    const { checkinId } = params;

    const result = await evaluateCheckin(ctx, checkinId, body.instructions);

    if (!result.ok) {
      switch (result.reason) {
        case "not_found":
          return notFound("Check-in não encontrado.");
        case "failed":
          return apiError(result.message, 502);
        case "not_configured":
        case "no_anamnesis":
        case "quota_exceeded":
        case "already_running":
        case "no_checkin_data":
          return apiError(
            EVALUATION_REFUSAL_MESSAGES[result.reason],
            REFUSAL_STATUS[result.reason],
          );
      }
    }

    return NextResponse.json({
      evaluation: result.evaluation,
      used: result.used,
      limit: result.limit,
    } satisfies AiEvaluationRunDto);
  },
);

export const GET = withCoach(
  "coach.checkin.evaluation.get",
  { params: z.object({ id: uuidSchema, checkinId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { checkinId } = params;
    const evaluation = await checkinEvaluations.getEvaluation(ctx, checkinId);
    return NextResponse.json({ evaluation });
  },
);

export const DELETE = withCoach(
  "coach.checkin.evaluation.discard",
  { params: z.object({ id: uuidSchema, checkinId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { checkinId } = params;
    const ok = await checkinEvaluations.settleEvaluation(
      ctx,
      checkinId,
      "discarded",
    );
    if (!ok) return notFound("Avaliação não encontrada.");
    return NextResponse.json({ ok: true });
  },
);
