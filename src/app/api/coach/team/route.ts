import { NextResponse } from "next/server";

import { sendCoachInviteEmail } from "@/lib/email";
import {
  buildTeamDto,
  canInviteCoach,
  type CoachTeamResponse,
  coachInviteSchema,
  planSupportsTeam,
} from "@/lib/coaches";
import { clinics, coachInvitations, coaches, plans } from "@/server/dal";
import { COACH_INVITE_TTL_DAYS } from "@/server/dal/coach-invitations";
import {
  apiError,
  appOrigin,
  fieldConflict,
  forbidden,
  unauthorized,
} from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach("coach.team.read", async ({ ctx }) => {
  const [owner, limits] = await Promise.all([
    coaches.isClinicOwner(ctx),
    plans.getEntitlements(ctx),
  ]);
  if (!owner || !planSupportsTeam(limits.maxCoaches)) {
    return NextResponse.json({ enabled: false } satisfies CoachTeamResponse);
  }

  const [coachRows, pending, clinic] = await Promise.all([
    coaches.listClinicCoaches(ctx),
    coachInvitations.listPendingInvites(ctx),
    clinics.getClinic(ctx),
  ]);
  if (!clinic) return unauthorized();

  const team = buildTeamDto({
    plan: clinic.plan,
    maxCoaches: limits.maxCoaches,
    coaches: coachRows,
    pendingInvites: pending.map((p) => ({
      id: p.id,
      name: p.name,
      email: p.email,
    })),
  });

  return NextResponse.json({ enabled: true, team } satisfies CoachTeamResponse);
});

export const POST = withCoach(
  "coach.team.invite",
  { body: coachInviteSchema },
  async ({ request, ctx, body }) => {
    if (!(await coaches.isClinicOwner(ctx))) {
      return forbidden("Apenas o responsável pela clínica pode convidar coaches.");
    }

    const { name, email } = body;

    const limits = await plans.getEntitlements(ctx);
    if (!planSupportsTeam(limits.maxCoaches)) {
      return apiError("Seu plano não inclui equipe de coaches.", 403);
    }

    if (await coaches.isEmailRegistered(ctx, email)) {
      const m = "Já existe uma conta com este e-mail.";
      return fieldConflict(m, { email: m });
    }

    const alreadyPending = await coachInvitations.hasPendingInvite(ctx, email);
    if (!alreadyPending) {
      const [activeCoaches, pendingCount] = await Promise.all([
        coaches.countActiveCoaches(ctx),
        coachInvitations.countPendingInvites(ctx),
      ]);
      if (!canInviteCoach(activeCoaches + pendingCount, limits.maxCoaches)) {
        return apiError(
          `Seu plano permite até ${limits.maxCoaches} coaches. Remova um coach ou um convite pendente para adicionar outro.`,
          403,
        );
      }
    }

    const { rawToken } = await coachInvitations.createCoachInvitation(ctx, {
      email,
      name,
    });

    const clinic = await clinics.getClinic(ctx);
    const base = appOrigin(request);
    await sendCoachInviteEmail({
      email,
      firstName: name.split(" ")[0] || name,
      clinicName: clinic?.name ?? "sua clínica",
      acceptUrl: `${base}/coach-invite/accept?token=${rawToken}`,
      expiresInDays: COACH_INVITE_TTL_DAYS,
    });

    logger.info("coach.invite_sent", { clinicId: ctx.clinicId });
    return NextResponse.json({ ok: true }, { status: 201 });
  },
);
