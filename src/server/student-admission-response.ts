import "server-only";

import type { NextResponse } from "next/server";

import { IMPORT_FIELD_LABELS } from "@/lib/student-import";
import {
  apiError,
  fieldConflict,
  notFound,
  fieldInvalid,
} from "@/server/api";
import type { AdmissionFailure } from "@/server/student-admission";

export function admissionFailure(failure: AdmissionFailure): NextResponse {
  switch (failure.reason) {
    case "contact_required":
      return fieldInvalid(failure.fields);
    case "duplicate_contact": {
      const message =
        failure.field === "email"
          ? "Já existe um aluno com este e-mail."
          : "Já existe um aluno com este WhatsApp.";
      return fieldConflict(message, { [failure.field]: message });
    }
    case "not_found":
      return notFound("Aluno não encontrado.");
    case "anamnesis_not_found":
      return apiError("Anamnese selecionada não encontrada.", 422);
    case "archive_not_allowed":
      return apiError(
        "Arquivar alunos está disponível nos planos pagos. Exclua o aluno para liberar a vaga.",
        403,
      );
    case "invalid_row":
      return apiError(
        `Linha ${failure.line}, ${IMPORT_FIELD_LABELS[failure.field]}: ${failure.message} Corrija a linha e tente novamente.`,
        422,
      );
    case "at_cap":
      return apiError(
        failure.action === "importMany"
          ? `O arquivo tem ${failure.adding} alunos novos, mas o seu plano tem espaço para ${failure.remaining} (limite de ${failure.limit} alunos ativos). Nenhum aluno foi importado.`
          : `Seu plano permite até ${failure.limit} alunos ativos. Faça upgrade para adicionar mais.`,
        403,
      );
  }
}
