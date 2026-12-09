import { NextResponse } from "next/server";

import { planSupportsTeam } from "@/lib/coaches";
import type { OnboardingStateDto } from "@/lib/onboarding";
import { clinics, coachInvitations, coaches, plans, starters } from "@/server/dal";
import { notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { STARTER_CATALOG } from "@/server/starters/catalog";

export const GET = withCoach("coach.onboarding.read", async ({ ctx }) => {
  const clinic = await clinics.getClinic(ctx);
  if (!clinic) return notFound("Clínica não encontrada.");

  const [owner, limits, owned] = await Promise.all([
    coaches.isClinicOwner(ctx),
    plans.getEntitlements(ctx),
    starters.listClinicStarterKeys(ctx.db, ctx.clinicId),
  ]);

  const teamCapable = owner && planSupportsTeam(limits.maxCoaches);

  let seatsAvailable = 0;
  if (teamCapable) {
    const [active, pending] = await Promise.all([
      coaches.countActiveCoaches(ctx),
      coachInvitations.countPendingInvites(ctx),
    ]);
    seatsAvailable =
      limits.maxCoaches === null
        ? 2
        : Math.max(0, limits.maxCoaches - active - pending);
  }

  const portalAllowed =
    teamCapable && limits.brandedPortal;

  return NextResponse.json({
    completedAt: clinic.onboardingCompletedAt?.toISOString() ?? null,
    startersSeeded: clinic.startersSeededAt !== null,
    catalog: STARTER_CATALOG,
    owned,
    team: { enabled: teamCapable, seatsAvailable },
    portal: { enabled: portalAllowed },
    upsellClinica: !teamCapable,
  } satisfies OnboardingStateDto);
});

export const POST = withCoach("coach.onboarding.complete", async ({ ctx }) => {
  const completedAt = await clinics.completeOnboarding(ctx);
  logger.info("coach.onboarding_completed", { clinicId: ctx.clinicId });
  return NextResponse.json({ completedAt: completedAt.toISOString() });
});
