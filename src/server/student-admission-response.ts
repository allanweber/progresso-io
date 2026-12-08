import "server-only";

import type { NextResponse } from "next/server";

import { IMPORT_FIELD_LABELS } from "@/lib/student-import";
import { apiError, fieldConflict, notFound, validationError } from "@/server/api";
import { logger } from "@/server/observability";
import type { AdmissionFailure } from "@/server/student-admission";

export type AdmissionAction = "admit" | "update" | "setStatus" | "importMany";

export function admissionFailure(failure: AdmissionFailure, action: AdmissionAction): NextResponse {
  switch (failure.reason) {
    case "invalid":
      return validationError(failure.error);
    case "duplicate-contact": {
      const message =
        failure.field === "email"
          ? "Já existe um aluno com este e-mail."
          : "Já existe um aluno com este WhatsApp.";
      return fieldConflict(message, { [failure.field]: message });
    }
    case "not-found":
      return notFound("Aluno não encontrado.");
    case "anamnesis-not-found":
      return apiError("Anamnese selecionada não encontrada.", 422);
    case "archive-not-allowed":
      return apiError(
        "Arquivar alunos está disponível nos planos pagos. Exclua o aluno para liberar a vaga.",
        403,
      );
    case "invalid-row":
      return apiError(
        `Linha ${failure.line}, ${IMPORT_FIELD_LABELS[failure.field]}: ${failure.message} Corrija a linha e tente novamente.`,
        422,
      );
    case "at-cap":
      logger.info("student.cap_blocked", {
        action,
        limit: failure.limit,
        adding: failure.adding,
        remaining: failure.remaining,
      });
      return apiError(
        action === "importMany"
          ? `O arquivo tem ${failure.adding} alunos novos, mas o seu plano tem espaço para ${failure.remaining} (limite de ${failure.limit} alunos ativos). Nenhum aluno foi importado.`
          : `Seu plano permite até ${failure.limit} alunos ativos. Faça upgrade para adicionar mais.`,
        403,
      );
  }
}
