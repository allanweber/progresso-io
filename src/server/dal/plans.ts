import { cache } from "react";
import { eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { Plan } from "@/db/schema";
import { schema } from "@/db";
import {
  PLAN_DEFAULT_ARCHIVE,
  PLAN_DEFAULT_CALENDAR,
  TRIAL_PLAN,
  canUseBrandedPortal,
  effectivePlanOf,
  isTrialActive,
  resolveAiGenerations,
} from "@/lib/plans";
import type { TenantContext } from "@/server/tenant";

/**
 * Plan-limit lookups. `plan_limit` is reference data (not tenant-scoped) keyed
 * by the lowercase plan name, so caps + capabilities live in the database rather
 * than in code. The clinic's plan is read for the current tenant, so everything
 * returned is still derived from the session, never from client input.
 *
 * **Trial.** A clinic on `free` with `trial_ends_at` in the future resolves to
 * the limits of the plan it picked at sign-up (`trialPlanFor(intended_plan)`:
 * Clínica for a Clínica pick, Solo for everyone else) — the student cap goes to
 * at least 50 so a coach can move a real roster in during the trial. The stored `plan` is never mutated, so
 * expiry is a pure date comparison that stays correct even if no cron ever
 * runs, and `clinic_plan_change` keeps auditing only real plan changes.
 * Expiry is **non-destructive**: the cap drops back to 5 but the student cap is
 * only checked when *creating* a student, so alunos added during the trial stay
 * active and their portals keep working.
 */

/** The plan capabilities for the current clinic's plan. */
export type Entitlements = {
  /** Max active students. `null` = unlimited. */
  maxStudents: number | null;
  /** Max coaches (incl. the owner). `null` = unlimited. */
  maxCoaches: number | null;
  /** Whether the plan may deliver over WhatsApp. */
  whatsapp: boolean;
  /** Whether the plan may archive (soft-remove) students. */
  archive: boolean;
  /** Whether the plan may use the coach Calendar/Agenda (Free excluded). */
  calendar: boolean;
  brandedPortal: boolean;
  /** AI program generations per calendar month. `null` = unlimited. */
  aiGenerations: number | null;
  /** The clinic's stored plan — what it actually pays for. */
  plan: Plan;
  /** The plan these limits came from: the trial's while a trial is running. */
  effectivePlan: Plan;
  /** Whether a trial is running right now (free plan + future `trialEndsAt`). */
  trialActive: boolean;
  /** End of the trial window, whether or not it has already passed. */
  trialEndsAt: Date | null;
};

/**
 * The trial plan's row, joined alongside the clinic's own so a single query can
 * serve either — which one applies is decided below, in plain TypeScript.
 */
const trialLimit = alias(schema.planLimit, "trial_limit");

/**
 * The current clinic's effective plan capabilities: the plan defaults
 * (`plan_limit`) with any per-clinic override applied on top. A `null` override
 * column means "inherit the plan"; a set value wins for this clinic only. A
 * missing `plan_limit` row must never block — caps fall back to unlimited and
 * WhatsApp stays enabled (paid default). Left join, so an override still resolves
 * even if the plan row is absent.
 *
 * Memoized per request with React's `cache`. Several callers want these limits
 * in the same render — the coach layout reads them directly and again through
 * `getPlanUsage` — and they all
 * pass the one `TenantContext` built for that request, which is the identity
 * `cache` keys on. The identical joins collapse to one. Reads only, so a
 * request-lifetime cache cannot serve anything stale.
 */
export const getEntitlements = cache(async function getEntitlements(
  ctx: TenantContext,
): Promise<Entitlements> {
  const [row] = await ctx.db
    .select({
      clinic: {
        plan: schema.clinic.plan,
        trialEndsAt: schema.clinic.trialEndsAt,
        intendedPlan: schema.clinic.intendedPlan,
        maxStudents: schema.clinic.maxStudentsOverride,
        maxCoaches: schema.clinic.maxCoachesOverride,
        whatsapp: schema.clinic.whatsappOverride,
        archive: schema.clinic.archiveOverride,
        calendar: schema.clinic.calendarOverride,
        aiGenerations: schema.clinic.aiGenerationsOverride,
      },
      planRow: schema.planLimit,
      trialRow: trialLimit,
    })
    .from(schema.clinic)
    .leftJoin(schema.planLimit, eq(schema.planLimit.plan, schema.clinic.plan))
    // The trial plan's limits ride along on every lookup so the branch below is
    // a plain choice between two already-loaded rows — one query either way.
    // Which trial plan that is depends on the clinic's sign-up pick, so the join
    // condition mirrors `trialPlanFor` in SQL rather than joining a constant.
    .leftJoin(
      trialLimit,
      eq(
        trialLimit.plan,
        sql`case when ${schema.clinic.intendedPlan} = 'clinica' then 'clinica' else ${TRIAL_PLAN} end`,
      ),
    )
    .where(eq(schema.clinic.id, ctx.clinicId));

  const now = new Date();
  const over = row?.clinic;
  const plan = over?.plan ?? "free";
  const trialEndsAt = over?.trialEndsAt ?? null;
  const trialActive = isTrialActive(plan, trialEndsAt, now);
  const effectivePlan = effectivePlanOf(
    { plan, intendedPlan: over?.intendedPlan ?? null, trialEndsAt },
    now,
  );

  // The plan_limit row the caps come from: the trial plan's while a trial runs,
  // the clinic's own otherwise. Per-clinic overrides still win over both — an
  // admin who capped a clinic meant it, trial or not.
  const limit = (trialActive ? row?.trialRow : row?.planRow) ?? null;

  // A missing plan_limit row falls back to the default of the EFFECTIVE plan,
  // to match the row picked above.
  const archiveFallback = row ? PLAN_DEFAULT_ARCHIVE[effectivePlan] : true;
  const calendarFallback = row ? PLAN_DEFAULT_CALENDAR[effectivePlan] : true;

  return {
    maxStudents: over?.maxStudents ?? limit?.maxStudents ?? null,
    maxCoaches: over?.maxCoaches ?? limit?.maxCoaches ?? null,
    whatsapp: over?.whatsapp ?? limit?.whatsapp ?? true,
    archive: over?.archive ?? limit?.archive ?? archiveFallback,
    calendar: over?.calendar ?? limit?.calendar ?? calendarFallback,
    brandedPortal: canUseBrandedPortal(effectivePlan),
    // Shared with the cross-tenant admin sweep — see `resolveAiGenerations`.
    aiGenerations: resolveAiGenerations({
      override: over?.aiGenerations ?? null,
      rowPresent: limit !== null,
      rowValue: limit?.aiGenerations ?? null,
      effectivePlan,
    }),
    plan,
    effectivePlan,
    trialActive,
    trialEndsAt,
  };
});
