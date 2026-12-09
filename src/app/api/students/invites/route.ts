import { NextResponse } from "next/server";

import {
  bulkInviteRequestSchema,
  type BulkInviteResponse,
  type InviteFailure,
} from "@/lib/student-import";
import { appOrigin } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { sendPortalInvite, type OnboardingResult } from "@/server/onboarding";

const FAILURE_MESSAGES: Record<string, string> = {
  no_phone: "O aluno não tem WhatsApp.",
  already_active: "O aluno já ativou o acesso.",
  archived: "O aluno está arquivado.",
};

export const POST = withCoach(
  "students.invites",
  { body: bulkInviteRequestSchema },
  async ({ request, ctx, body }) => {
    const base = appOrigin(request);
    const sent: string[] = [];
    const failed: InviteFailure[] = [];
    for (const id of new Set(body.studentIds)) {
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
  },
);
