import { NextResponse } from "next/server";

import {
  bulkInviteRequestSchema,
  type BulkInviteResponse,
  type InviteFailure,
} from "@/lib/student-import";
import { readJson, validationError } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { sendPortalInvite, type OnboardingResult } from "@/server/onboarding";

const FAILURE_MESSAGES: Record<string, string> = {
  no_phone: "O aluno não tem WhatsApp.",
  already_active: "O aluno já ativou o acesso.",
  archived: "O aluno está arquivado.",
};

export const POST = withCoach("students.invites", async (request, ctx) => {
  const body = await readJson(request);
  if (!body.ok) return body.response;

  const parsed = bulkInviteRequestSchema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error);

  const base = process.env.BETTER_AUTH_URL ?? new URL(request.url).origin;
  const sent: string[] = [];
  const failed: InviteFailure[] = [];
  for (const id of new Set(parsed.data.studentIds)) {
    const result: OnboardingResult = await sendPortalInvite(ctx, id, base);
    if (result.ok) {
      sent.push(id);
    } else {
      failed.push({
        id,
        reason: FAILURE_MESSAGES[result.reason] ?? "Não foi possível enviar o convite.",
      });
    }
  }

  logger.info("invite.bulk_sent", { sent: sent.length, failed: failed.length });
  const response: BulkInviteResponse = { sent, failed };
  return NextResponse.json(response);
});
