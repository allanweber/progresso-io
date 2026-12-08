import "server-only";

import type { NextResponse } from "next/server";

import { apiError, notFound } from "@/server/api";

export type PrescriptionKind = "workout" | "diet";

export type PrescriptionFailureReason =
  | "not_found"
  | "has_draft"
  | "invalid_item"
  | "no_active"
  | "empty"
  | "current";

const MESSAGES: Record<PrescriptionKind, Record<"invalid_item" | "no_active" | "empty" | "current", string>> = {
  workout: {
    invalid_item: "Um dos exercícios do treino é inválido.",
    no_active: "Não há treino ativo para editar.",
    empty: "Adicione ao menos um exercício antes de publicar.",
    current:
      "A versão atual do treino do aluno não pode ser excluída. Publique outra versão ou arquive este treino antes.",
  },
  diet: {
    invalid_item: "Um dos alimentos da dieta é inválido.",
    no_active: "Não há dieta ativa para editar.",
    empty: "Adicione ao menos um alimento antes de publicar.",
    current:
      "A versão atual da dieta do aluno não pode ser excluída. Publique outra versão ou arquive esta dieta antes.",
  },
};

export function prescriptionFailure(
  kind: PrescriptionKind,
  reason: PrescriptionFailureReason,
  notFoundMessage: string,
): NextResponse {
  switch (reason) {
    case "not_found":
      return notFound(notFoundMessage);
    case "has_draft":
      return apiError("Já existe um rascunho em aberto.", 409);
    case "invalid_item":
    case "empty":
      return apiError(MESSAGES[kind][reason], 422);
    case "no_active":
    case "current":
      return apiError(MESSAGES[kind][reason], 409);
  }
}
