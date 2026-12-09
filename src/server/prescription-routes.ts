import "server-only";

import { NextResponse } from "next/server";

import {
  makePrescriptionCreateActionSchema,
  prescriptionSaveAsTemplateSchema,
} from "@/lib/prescriptions";
import { dietFormSchema } from "@/lib/diets";
import { studentDietCreateActionSchema } from "@/lib/student-diets";
import { studentWorkoutCreateActionSchema } from "@/lib/student-workouts";
import type { z } from "@/lib/validation";
import { workoutFormSchema } from "@/lib/workouts";
import {
  apiError,
  appOrigin,
  idParams,
  notFound,
  versionParams,
} from "@/server/api";
import { studentDiets, studentWorkouts } from "@/server/dal";
import type {
  PrescriptionFailureReason,
  PrescriptionLifecycle,
} from "@/server/dal/prescription-lifecycle";
import { withCoach } from "@/server/guard";
import { logger } from "@/server/observability";
import { sendPortalInviteOnFirstPrescription } from "@/server/onboarding";
import {
  notifyDietPublished,
  notifyWorkoutPublished,
} from "@/server/whatsapp-automations";
import type { TenantContext } from "@/server/tenant";

type Messages = {
  studentOrTemplateNotFound: string;
  invalidItem: string;
  noActive: string;
  empty: string;
  current: string;
};

type PrescriptionRouteConfig<Input extends { name: string }> = {
  kind: "workout" | "diet";
  lifecycle: PrescriptionLifecycle<Input, object>;
  formSchema: z.ZodType<Input>;
  createActionSchema: ReturnType<typeof makePrescriptionCreateActionSchema>;
  notifyPublished(ctx: TenantContext, studentId: string): Promise<void>;
  messages: Messages;
};

function failure(
  messages: Messages,
  reason: PrescriptionFailureReason,
  notFoundMessage: string,
): NextResponse {
  switch (reason) {
    case "not_found":
      return notFound(notFoundMessage);
    case "has_draft":
      return apiError("Já existe um rascunho em aberto.", 409);
    case "invalid_item":
      return apiError(messages.invalidItem, 422);
    case "empty":
      return apiError(messages.empty, 422);
    case "no_active":
      return apiError(messages.noActive, 409);
    case "current":
      return apiError(messages.current, 409);
  }
}

const NO_DRAFT = "Nenhum rascunho em aberto.";
const VERSION_NOT_FOUND = "Versão não encontrada.";
const STUDENT_NOT_FOUND = "Aluno não encontrado.";

function prescriptionRoutes<Input extends { name: string }>(
  config: PrescriptionRouteConfig<Input>,
) {
  const { kind, lifecycle, messages } = config;
  const event = `student-${kind}`;

  const state = withCoach(
    `${event}.state`,
    { params: idParams },
    async ({ ctx, params }) => {
      const result = await lifecycle.getState(ctx, params.id);
      if (!result) return notFound(STUDENT_NOT_FOUND);
      return NextResponse.json(result);
    },
  );

  const create = withCoach(
    `${event}.create`,
    { params: idParams, body: config.createActionSchema },
    async ({ ctx, params: { id }, body: action }) => {
      const result =
        action.kind === "blank"
          ? await lifecycle.createBlankDraft(ctx, id, action.name)
          : action.kind === "template"
            ? await lifecycle.createFromTemplate(
                ctx,
                id,
                action.templateId,
                action.name,
              )
            : await lifecycle.editActive(ctx, id);
      if (!result.ok) {
        return failure(
          messages,
          result.reason,
          messages.studentOrTemplateNotFound,
        );
      }
      logger.info(`${event}.draft.created`, {
        studentId: id,
        prescriptionId: result.prescriptionId,
        kind: action.kind,
      });
      return NextResponse.json(
        { prescriptionId: result.prescriptionId, versionId: result.versionId },
        { status: 201 },
      );
    },
  );

  const saveDraft = withCoach(
    `${event}.draft.save`,
    { params: idParams, body: config.formSchema },
    async ({ ctx, params: { id }, body }) => {
      const result = await lifecycle.saveDraft(ctx, id, body);
      if (!result.ok) return failure(messages, result.reason, NO_DRAFT);
      logger.info(`${event}.draft.saved`, {
        studentId: id,
        prescriptionId: result.prescriptionId,
      });
      return NextResponse.json({
        prescriptionId: result.prescriptionId,
        versionId: result.versionId,
      });
    },
  );

  const discardDraft = withCoach(
    `${event}.draft.discard`,
    { params: idParams },
    async ({ ctx, params: { id } }) => {
      const result = await lifecycle.discardDraft(ctx, id);
      if (!result.ok) return failure(messages, result.reason, NO_DRAFT);
      logger.info(`${event}.draft.discarded`, { studentId: id });
      return NextResponse.json({ ok: true });
    },
  );

  const publish = withCoach(
    `${event}.publish`,
    { params: idParams, body: config.formSchema },
    async ({ request, ctx, params: { id }, body }) => {
      const result = await lifecycle.publishDraft(ctx, id, body);
      if (!result.ok) return failure(messages, result.reason, NO_DRAFT);
      const response = {
        prescriptionId: result.prescriptionId,
        version: result.version,
        unchanged: result.unchanged,
      };
      if (result.unchanged) {
        logger.info(`${event}.publish-unchanged`, {
          studentId: id,
          ...response,
        });
        return NextResponse.json(response);
      }

      logger.info(`${event}.published`, { studentId: id, ...response });
      await sendPortalInviteOnFirstPrescription(ctx, id, appOrigin(request));
      await config.notifyPublished(ctx, id);
      return NextResponse.json(response);
    },
  );

  const saveAsTemplate = withCoach(
    `${event}.save-as-template`,
    { params: idParams, body: prescriptionSaveAsTemplateSchema },
    async ({ ctx, params: { id }, body }) => {
      const result = await lifecycle.saveAsTemplate(ctx, id, body.versionId);
      if (!result.ok) {
        return failure(
          messages,
          result.reason,
          "Nenhuma versão para salvar como modelo.",
        );
      }
      logger.info(`${event}.saved-as-template`, {
        studentId: id,
        templateId: result.id,
      });
      return NextResponse.json({ templateId: result.id }, { status: 201 });
    },
  );

  const version = withCoach(
    `${event}.version`,
    { params: versionParams },
    async ({ ctx, params }) => {
      const result = await lifecycle.getVersion(
        ctx,
        params.id,
        params.versionId,
      );
      if (!result) return notFound(VERSION_NOT_FOUND);
      return NextResponse.json(result);
    },
  );

  const deleteVersion = withCoach(
    `${event}.version.delete`,
    { params: versionParams },
    async ({ ctx, params }) => {
      const result = await lifecycle.deleteVersion(
        ctx,
        params.id,
        params.versionId,
      );
      if (!result.ok) {
        return failure(messages, result.reason, VERSION_NOT_FOUND);
      }
      return NextResponse.json({
        ok: true,
        deletedPrescription: result.deletedPrescription,
      });
    },
  );

  return {
    state,
    create,
    saveDraft,
    discardDraft,
    publish,
    saveAsTemplate,
    version,
    deleteVersion,
  };
}

export const workoutRoutes = prescriptionRoutes({
  kind: "workout",
  lifecycle: studentWorkouts.lifecycle,
  formSchema: workoutFormSchema,
  createActionSchema: studentWorkoutCreateActionSchema,
  notifyPublished: notifyWorkoutPublished,
  messages: {
    studentOrTemplateNotFound: "Aluno ou treino não encontrado.",
    invalidItem: "Um dos exercícios do treino é inválido.",
    noActive: "Não há treino ativo para editar.",
    empty: "Adicione ao menos um exercício antes de publicar.",
    current:
      "A versão atual do treino do aluno não pode ser excluída. Publique outra versão ou arquive este treino antes.",
  },
});

export const dietRoutes = prescriptionRoutes({
  kind: "diet",
  lifecycle: studentDiets.lifecycle,
  formSchema: dietFormSchema,
  createActionSchema: studentDietCreateActionSchema,
  notifyPublished: notifyDietPublished,
  messages: {
    studentOrTemplateNotFound: "Aluno ou dieta não encontrado.",
    invalidItem: "Um dos alimentos da dieta é inválido.",
    noActive: "Não há dieta ativa para editar.",
    empty: "Adicione ao menos um alimento antes de publicar.",
    current:
      "A versão atual da dieta do aluno não pode ser excluída. Publique outra versão ou arquive esta dieta antes.",
  },
});
