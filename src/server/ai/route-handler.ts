import { NextResponse } from "next/server";

import {
  AI_REFUSAL_MESSAGES,
  type AiGenerateResultDto,
  type AiRefusalCode,
} from "@/lib/ai-programs";
import { apiError, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import type { GenerateResult } from "./generate";

const REFUSAL_STATUS: Record<AiRefusalCode, number> = {
  not_configured: 503,
  no_anamnesis: 409,
  quota_exceeded: 402,
  already_running: 409,
};

export function generateResponse(
  studentId: string,
  result: GenerateResult,
): Response {
  if (!result.ok) {
    switch (result.reason) {
      case "not_found":
        return notFound("Aluno não encontrado.");
      case "failed":
        return apiError(`${result.message} Tente de novo.`, 502);
      case "not_configured":
      case "no_anamnesis":
      case "quota_exceeded":
      case "already_running":
        return NextResponse.json(
          { error: AI_REFUSAL_MESSAGES[result.reason], code: result.reason },
          { status: REFUSAL_STATUS[result.reason] },
        );
    }
  }

  logger.info("ai.generated", { studentId, repaired: result.repaired });
  return NextResponse.json({
    used: result.used,
    limit: result.limit,
    repaired: result.repaired,
  } satisfies AiGenerateResultDto);
}
