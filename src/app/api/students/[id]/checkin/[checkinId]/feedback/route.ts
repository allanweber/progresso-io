import { NextResponse } from "next/server";

import { assessmentHasValues } from "@/lib/checkin-assessment";
import {
  coachFeedbackSchema,
  type CheckinDetailDto,
} from "@/lib/student-checkins";
import { coachCheckins } from "@/server/dal";
import { notifyCheckinFeedback } from "@/server/whatsapp-automations";
import type { AssessmentWriteInput } from "@/server/dal/coach-checkins";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { withCoach } from "@/server/guard";

export const POST = withCoach(
  "coach.checkin.feedback",
  {
    params: z.object({ id: uuidSchema, checkinId: uuidSchema }),
    body: coachFeedbackSchema,
  },
  async ({ request, ctx, params, body }) => {
    const { id, checkinId } = params;

    const assessment: AssessmentWriteInput =
      body.assessment && assessmentHasValues(body.assessment)
        ? {
            circumferences: body.assessment.circumferences,
            skinfolds: body.assessment.skinfolds,
            bodyFatPct: body.assessment.bodyFatPct,
            protocol: body.assessment.protocol,
          }
        : null;

    const detail = await coachCheckins.submitFeedback(ctx, id, checkinId, {
      feedback: body.feedback,
      assessment,
    });
    if (!detail) return notFound("Check-in não encontrado.");

    const origin = new URL(request.url).origin;
    await notifyCheckinFeedback(ctx, id, `${origin}/student`);

    return NextResponse.json(detail satisfies CheckinDetailDto);
  },
);
