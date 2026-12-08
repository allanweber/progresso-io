import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, max, ne, or, sql } from "drizzle-orm";

import { type Database, schema } from "@/db";
import type { Modality, Sex, Student, StudentStatus } from "@/db/schema";
import type { TenantContext } from "@/server/tenant";
import { PORTAL_INVITE_MESSAGE_KEYS } from "@/lib/whatsapp-inbox";
import { withdrawQueued } from "./whatsapp";

/**
 * Reference DAL module. Every function is scoped to `ctx.clinicId`: there is no
 * way to read or write another clinic's students. New feature tables MUST
 * follow this shape (see the DAL rule in AGENTS.md).
 */

/** Values accepted when creating/updating a student (never includes clinicId). */
export type StudentInput = {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  goal?: string | null;
  sex?: Sex | null;
  birthDate?: string | null;
  modality?: Modality;
  usesOpenGym?: boolean;
  status?: StudentStatus;
  coachId?: string | null;
};

/**
 * A student enriched with derived access flags for the roster:
 * - `hasAccount`   — the aluno has activated a login (portal access).
 * - `pendingInvite` — an unaccepted, unexpired invite is outstanding.
 */
export type StudentRoster = Student & {
  hasAccount: boolean;
  pendingInvite: boolean;
};

/**
 * Lists every student in the clinic (newest first), each enriched with access
 * flags. Archived students are included; the UI filters them — keeping them
 * here means "arquivados" stays a reachable filter.
 */
export async function listStudents(ctx: TenantContext): Promise<StudentRoster[]> {
  const rows = await ctx.db
    .select()
    .from(schema.student)
    .where(eq(schema.student.clinicId, ctx.clinicId))
    .orderBy(desc(schema.student.createdAt));

  // Student ids with a still-valid, unaccepted invite (one round-trip).
  const pending = await ctx.db
    .select({ studentId: schema.invitation.studentId })
    .from(schema.invitation)
    .where(
      and(
        eq(schema.invitation.clinicId, ctx.clinicId),
        isNull(schema.invitation.acceptedAt),
        gt(schema.invitation.expiresAt, new Date()),
      ),
    );
  const pendingIds = new Set(pending.map((p) => p.studentId));

  return rows.map((s) => ({
    ...s,
    hasAccount: s.userId !== null,
    pendingInvite: pendingIds.has(s.id),
  }));
}

export async function getStudent(
  ctx: TenantContext,
  id: string,
): Promise<Student | null> {
  const [student] = await ctx.db
    .select()
    .from(schema.student)
    .where(
      and(
        eq(schema.student.clinicId, ctx.clinicId),
        eq(schema.student.id, id),
      ),
    );
  return student ?? null;
}

/** A single student enriched with the same access flags as the roster. */
export async function getStudentRoster(
  ctx: TenantContext,
  id: string,
): Promise<StudentRoster | null> {
  const student = await getStudent(ctx, id);
  if (!student) return null;

  const [pending] = await ctx.db
    .select({ id: schema.invitation.id })
    .from(schema.invitation)
    .where(
      and(
        eq(schema.invitation.clinicId, ctx.clinicId),
        eq(schema.invitation.studentId, id),
        isNull(schema.invitation.acceptedAt),
        gt(schema.invitation.expiresAt, new Date()),
      ),
    );

  return {
    ...student,
    hasAccount: student.userId !== null,
    pendingInvite: Boolean(pending),
  };
}

export async function findStudentByEmail(
  ctx: TenantContext,
  email: string,
): Promise<Student | null> {
  const [student] = await ctx.db
    .select()
    .from(schema.student)
    .where(
      and(
        eq(schema.student.clinicId, ctx.clinicId),
        eq(schema.student.email, email),
      ),
    );
  return student ?? null;
}

/**
 * Finds a student in this clinic by their normalized WhatsApp number — the new
 * primary identifier. Used to enforce the per-clinic phone uniqueness on
 * create/edit before the DB index would reject it.
 */
export async function findStudentByPhone(
  ctx: TenantContext,
  phone: string,
): Promise<Student | null> {
  const [student] = await ctx.db
    .select()
    .from(schema.student)
    .where(
      and(
        eq(schema.student.clinicId, ctx.clinicId),
        eq(schema.student.phone, phone),
      ),
    );
  return student ?? null;
}

/**
 * Number of student "seats" used by the clinic. Archived students don't count —
 * archiving frees a slot — so this is what the plan limit is measured against.
 */
export async function countStudents(ctx: TenantContext): Promise<number> {
  const rows = await ctx.db
    .select({ id: schema.student.id })
    .from(schema.student)
    .where(
      and(
        eq(schema.student.clinicId, ctx.clinicId),
        ne(schema.student.status, "archived"),
      ),
    );
  return rows.length;
}

/** A student on the coach dashboard's "sem treino ou dieta" list. */
export type MissingPlanStudent = {
  id: string;
  firstName: string;
  lastName: string;
  goal: string | null;
  missingDiet: boolean;
  missingWorkout: boolean;
  /** Join day — how long this aluno has been waiting for a plan. */
  createdAt: Date;
};

/** A student check-in awaiting the coach's feedback (dashboard triage). */
export type PendingCheckin = {
  id: string;
  studentId: string;
  firstName: string;
  lastName: string;
  date: string;
  weightKg: number | null;
};

/**
 * A plan version still sitting in `draft` — written but never published, so the
 * aluno cannot see it. Principle 2: nothing reaches the student until the coach
 * publishes, which makes a forgotten draft real, invisible work.
 */
export type PendingDraft = {
  id: string;
  studentId: string;
  firstName: string;
  lastName: string;
  kind: "diet" | "workout";
  /** Last edit — how long this draft has sat unpublished. */
  updatedAt: Date;
};

/**
 * How big each pile actually is, independent of how much of it was fetched.
 *
 * The lists below are capped at `DASHBOARD_LIST_LIMIT`, so `list.length` is the
 * size of the *page*, not the size of the backlog. Reporting one as the other is
 * how a clinic with 63 pending check-ins gets told it has 50 — so the counts
 * travel separately and the screen never derives a total from an array it knows
 * was truncated.
 */
export type CoachDashboardTotals = {
  missingPlans: number;
  pendingCheckins: number;
  pendingDrafts: number;
};

/** The real (data-backed) part of the coach dashboard. */
export type CoachDashboard = {
  activeCount: number;
  missingPlans: MissingPlanStudent[];
  /** Aluno-submitted check-ins with no coach response yet (newest first). */
  pendingCheckins: PendingCheckin[];
  /** Never-published diet/workout drafts, longest-untouched first. */
  pendingDrafts: PendingDraft[];
  /** True sizes of the three capped lists above. */
  totals: CoachDashboardTotals;
};

/**
 * Hard ceiling on each unbounded dashboard list. The active-student query needs
 * no cap — a clinic's roster is already bounded by its plan (100 on Clínica) and
 * the full set is needed for the count and the has-a-plan set difference. These
 * three can grow without limit, so they are capped at the source: the dashboard
 * shows a queue, not an archive.
 */
const DASHBOARD_LIST_LIMIT = 50;

/**
 * Powers the coach dashboard's two real cards: the active-student count and the
 * "sem treino ou dieta" list. A student "has a plan" once their `student_diet` /
 * `student_workout` reaches `active` (i.e. has ≥ 1 published version); until then
 * it's missing. Only `active` students count — inactive/archived aren't the
 * coach's live queue. Tenant-scoped like every DAL read.
 */
export async function getCoachDashboard(
  ctx: TenantContext,
): Promise<CoachDashboard> {
  const [
    active,
    dietRows,
    workoutRows,
    pendingRows,
    dietDrafts,
    workoutDrafts,
    pendingCheckinCount,
    dietDraftCount,
    workoutDraftCount,
  ] = await Promise.all([
    ctx.db
      .select({
        id: schema.student.id,
        firstName: schema.student.firstName,
        lastName: schema.student.lastName,
        goal: schema.student.goal,
        createdAt: schema.student.createdAt,
      })
      .from(schema.student)
      .where(
        and(
          eq(schema.student.clinicId, ctx.clinicId),
          eq(schema.student.status, "active"),
        ),
      )
      .orderBy(desc(schema.student.createdAt)),
    ctx.db
      .select({ studentId: schema.studentDiet.studentId })
      .from(schema.studentDiet)
      .where(
        and(
          eq(schema.studentDiet.clinicId, ctx.clinicId),
          eq(schema.studentDiet.status, "active"),
        ),
      ),
    ctx.db
      .select({ studentId: schema.studentWorkout.studentId })
      .from(schema.studentWorkout)
      .where(
        and(
          eq(schema.studentWorkout.clinicId, ctx.clinicId),
          eq(schema.studentWorkout.status, "active"),
        ),
      ),
    // Aluno-submitted check-ins the coach hasn't answered yet (feedback pending).
    ctx.db
      .select({
        id: schema.studentCheckin.id,
        studentId: schema.studentCheckin.studentId,
        date: schema.studentCheckin.date,
        weightKg: schema.studentCheckin.weightKg,
        firstName: schema.student.firstName,
        lastName: schema.student.lastName,
      })
      .from(schema.studentCheckin)
      .innerJoin(
        schema.student,
        eq(schema.student.id, schema.studentCheckin.studentId),
      )
      .where(
        and(
          eq(schema.studentCheckin.clinicId, ctx.clinicId),
          eq(schema.studentCheckin.author, "student"),
          isNull(schema.studentCheckin.feedbackAt),
        ),
      )
      .orderBy(desc(schema.studentCheckin.date))
      .limit(DASHBOARD_LIST_LIMIT),
    // Diet drafts that were never published — oldest edit first, so the queue
    // surfaces the ones the coach has genuinely forgotten.
    ctx.db
      .select({
        id: schema.studentDietVersion.id,
        studentId: schema.studentDiet.studentId,
        updatedAt: schema.studentDietVersion.updatedAt,
        firstName: schema.student.firstName,
        lastName: schema.student.lastName,
      })
      .from(schema.studentDietVersion)
      .innerJoin(
        schema.studentDiet,
        eq(schema.studentDiet.id, schema.studentDietVersion.studentDietId),
      )
      .innerJoin(
        schema.student,
        eq(schema.student.id, schema.studentDiet.studentId),
      )
      .where(
        and(
          eq(schema.studentDiet.clinicId, ctx.clinicId),
          eq(schema.studentDietVersion.status, "draft"),
          eq(schema.student.status, "active"),
        ),
      )
      .orderBy(asc(schema.studentDietVersion.updatedAt))
      .limit(DASHBOARD_LIST_LIMIT),
    // Same, for workout drafts.
    ctx.db
      .select({
        id: schema.studentWorkoutVersion.id,
        studentId: schema.studentWorkout.studentId,
        updatedAt: schema.studentWorkoutVersion.updatedAt,
        firstName: schema.student.firstName,
        lastName: schema.student.lastName,
      })
      .from(schema.studentWorkoutVersion)
      .innerJoin(
        schema.studentWorkout,
        eq(
          schema.studentWorkout.id,
          schema.studentWorkoutVersion.studentWorkoutId,
        ),
      )
      .innerJoin(
        schema.student,
        eq(schema.student.id, schema.studentWorkout.studentId),
      )
      .where(
        and(
          eq(schema.studentWorkout.clinicId, ctx.clinicId),
          eq(schema.studentWorkoutVersion.status, "draft"),
          eq(schema.student.status, "active"),
        ),
      )
      .orderBy(asc(schema.studentWorkoutVersion.updatedAt))
      .limit(DASHBOARD_LIST_LIMIT),
    // The true sizes of the three capped lists. These run beside the selects
    // rather than after them, so the extra rows cost latency only, not a round
    // trip — and `missingPlans` needs no query at all, since its source set is
    // the uncapped active roster and the cap is applied in JS below.
    ctx.db
      .select({ n: count() })
      .from(schema.studentCheckin)
      .where(
        and(
          eq(schema.studentCheckin.clinicId, ctx.clinicId),
          eq(schema.studentCheckin.author, "student"),
          isNull(schema.studentCheckin.feedbackAt),
        ),
      ),
    ctx.db
      .select({ n: count() })
      .from(schema.studentDietVersion)
      .innerJoin(
        schema.studentDiet,
        eq(schema.studentDiet.id, schema.studentDietVersion.studentDietId),
      )
      .innerJoin(
        schema.student,
        eq(schema.student.id, schema.studentDiet.studentId),
      )
      .where(
        and(
          eq(schema.studentDiet.clinicId, ctx.clinicId),
          eq(schema.studentDietVersion.status, "draft"),
          eq(schema.student.status, "active"),
        ),
      ),
    ctx.db
      .select({ n: count() })
      .from(schema.studentWorkoutVersion)
      .innerJoin(
        schema.studentWorkout,
        eq(
          schema.studentWorkout.id,
          schema.studentWorkoutVersion.studentWorkoutId,
        ),
      )
      .innerJoin(
        schema.student,
        eq(schema.student.id, schema.studentWorkout.studentId),
      )
      .where(
        and(
          eq(schema.studentWorkout.clinicId, ctx.clinicId),
          eq(schema.studentWorkoutVersion.status, "draft"),
          eq(schema.student.status, "active"),
        ),
      ),
  ]);

  const hasDiet = new Set(dietRows.map((r) => r.studentId));
  const hasWorkout = new Set(workoutRows.map((r) => r.studentId));

  const missingPlansAll = active
    .map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
      goal: s.goal,
      createdAt: s.createdAt,
      missingDiet: !hasDiet.has(s.id),
      missingWorkout: !hasWorkout.has(s.id),
    }))
    .filter((s) => s.missingDiet || s.missingWorkout);
  const missingPlans = missingPlansAll.slice(0, DASHBOARD_LIST_LIMIT);

  const pendingCheckins: PendingCheckin[] = pendingRows.map((r) => ({
    id: r.id,
    studentId: r.studentId,
    firstName: r.firstName,
    lastName: r.lastName,
    date: r.date,
    weightKg: r.weightKg,
  }));

  const pendingDrafts: PendingDraft[] = [
    ...dietDrafts.map((r) => ({ ...r, kind: "diet" as const })),
    ...workoutDrafts.map((r) => ({ ...r, kind: "workout" as const })),
  ]
    .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
    .slice(0, DASHBOARD_LIST_LIMIT);

  return {
    activeCount: active.length,
    missingPlans,
    pendingCheckins,
    pendingDrafts,
    totals: {
      missingPlans: missingPlansAll.length,
      pendingCheckins: pendingCheckinCount[0]?.n ?? 0,
      pendingDrafts:
        (dietDraftCount[0]?.n ?? 0) + (workoutDraftCount[0]?.n ?? 0),
    },
  };
}

export async function createStudent(
  ctx: TenantContext,
  input: StudentInput,
): Promise<Student> {
  const [student] = await ctx.db
    .insert(schema.student)
    .values({
      // clinicId always comes from the tenant context, never from the caller.
      clinicId: ctx.clinicId,
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email ?? null,
      phone: input.phone ?? null,
      goal: input.goal ?? null,
      sex: input.sex ?? null,
      birthDate: input.birthDate ?? null,
      modality: input.modality ?? "online",
      usesOpenGym: input.usesOpenGym ?? false,
      status: input.status ?? "active",
      coachId: input.coachId ?? null,
    })
    .returning();
  return student;
}

export async function createStudents(
  ctx: TenantContext,
  inputs: StudentInput[],
): Promise<Student[]> {
  if (inputs.length === 0) return [];
  return ctx.db
    .insert(schema.student)
    .values(
      inputs.map((input) => ({
        clinicId: ctx.clinicId,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email ?? null,
        phone: input.phone ?? null,
        goal: input.goal ?? null,
        sex: input.sex ?? null,
        birthDate: input.birthDate ?? null,
        modality: input.modality ?? "online",
        usesOpenGym: input.usesOpenGym ?? false,
        status: input.status ?? "active",
        coachId: input.coachId ?? null,
      })),
    )
    .returning();
}

export async function findExistingContacts(
  ctx: TenantContext,
  contacts: { emails: string[]; phones: string[] },
): Promise<{ emails: Set<string>; phones: Set<string> }> {
  const matches = [
    ...(contacts.emails.length ? [inArray(schema.student.email, contacts.emails)] : []),
    ...(contacts.phones.length ? [inArray(schema.student.phone, contacts.phones)] : []),
  ];
  if (matches.length === 0) return { emails: new Set(), phones: new Set() };
  const rows = await ctx.db
    .select({ email: schema.student.email, phone: schema.student.phone })
    .from(schema.student)
    .where(and(eq(schema.student.clinicId, ctx.clinicId), or(...matches)));
  return {
    emails: new Set(rows.flatMap((r) => (r.email ? [r.email] : []))),
    phones: new Set(rows.flatMap((r) => (r.phone ? [r.phone] : []))),
  };
}

/**
 * Updates a student's editable fields. Scoped to the clinic; returns the
 * updated row, or null when the id isn't in this clinic.
 */
export async function updateStudent(
  ctx: TenantContext,
  id: string,
  input: Partial<StudentInput>,
): Promise<Student | null> {
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (input.firstName !== undefined) patch.firstName = input.firstName;
  if (input.lastName !== undefined) patch.lastName = input.lastName;
  if (input.email !== undefined) patch.email = input.email;
  if (input.phone !== undefined) patch.phone = input.phone;
  if (input.goal !== undefined) patch.goal = input.goal;
  if (input.sex !== undefined) patch.sex = input.sex;
  if (input.birthDate !== undefined) patch.birthDate = input.birthDate;
  if (input.modality !== undefined) patch.modality = input.modality;
  if (input.usesOpenGym !== undefined) patch.usesOpenGym = input.usesOpenGym;
  if (input.status !== undefined) patch.status = input.status;
  if (input.coachId !== undefined) patch.coachId = input.coachId;

  const [previous] =
    input.phone !== undefined
      ? await ctx.db
          .select({ phone: schema.student.phone })
          .from(schema.student)
          .where(
            and(
              eq(schema.student.clinicId, ctx.clinicId),
              eq(schema.student.id, id),
            ),
          )
      : [];

  const [student] = await ctx.db
    .update(schema.student)
    .set(patch)
    .where(
      and(
        eq(schema.student.clinicId, ctx.clinicId),
        eq(schema.student.id, id),
      ),
    )
    .returning();
  if (!student) return null;

  if (
    student.status !== "active" ||
    student.modality !== "online" ||
    (previous && previous.phone !== student.phone)
  ) {
    await withdrawQueued(ctx, id);
  }
  return student;
}

/** Sets a student's lifecycle status (active / inactive / archived). */
export async function setStudentStatus(
  ctx: TenantContext,
  id: string,
  status: StudentStatus,
): Promise<Student | null> {
  return updateStudent(ctx, id, { status });
}

/**
 * Hard-deletes a student and everything tied to it — the destructive path for
 * plans that can't archive (Free/Solo). Tenant-scoped: only a student in this
 * clinic can be removed. In one transaction: the `students` row (its invitations
 * cascade away with it), then the aluno's login if activated (sessions/accounts
 * cascade). Returns false when the id isn't in this clinic.
 */
export async function hardDeleteStudent(
  ctx: TenantContext,
  id: string,
): Promise<string[] | null> {
  return ctx.db.transaction(async (tx) => {
    const [student] = await tx
      .select({ id: schema.student.id, userId: schema.student.userId })
      .from(schema.student)
      .where(
        and(
          eq(schema.student.clinicId, ctx.clinicId),
          eq(schema.student.id, id),
        ),
      );
    if (!student) return null;

    const photos = await tx
      .select({ storageKey: schema.studentCheckinPhoto.storageKey })
      .from(schema.studentCheckinPhoto)
      .innerJoin(
        schema.studentCheckin,
        eq(schema.studentCheckin.id, schema.studentCheckinPhoto.checkinId),
      )
      .where(
        and(
          eq(schema.studentCheckin.clinicId, ctx.clinicId),
          eq(schema.studentCheckin.studentId, id),
        ),
      );

    await tx
      .delete(schema.notification)
      .where(
        and(
          eq(schema.notification.clinicId, ctx.clinicId),
          sql`${schema.notification.data}->>'studentId' = ${id}`,
        ),
      );
    await tx.delete(schema.student).where(eq(schema.student.id, id));
    if (student.userId) {
      await tx.delete(schema.user).where(eq(schema.user.id, student.userId));
    }
    return photos.map((p) => p.storageKey);
  });
}

/**
 * Links a student row to the aluno's newly-created login and marks them active.
 * Part of the invite-accept bootstrap (no session exists yet), so it takes a
 * raw db handle and an explicit `clinicId` — which comes from the invitation,
 * never from client input — and still scopes the write by it.
 */
export async function linkStudentAccount(
  db: Database,
  args: { clinicId: string; studentId: string; userId: string },
): Promise<void> {
  await db
    .update(schema.student)
    .set({ userId: args.userId, status: "active", updatedAt: new Date() })
    .where(
      and(
        eq(schema.student.clinicId, args.clinicId),
        eq(schema.student.id, args.studentId),
      ),
    );
  await withdrawQueued(
    { db, clinicId: args.clinicId },
    args.studentId,
    PORTAL_INVITE_MESSAGE_KEYS,
  );
}

export type CheckinRosterEntry = {
  id: string;
  firstName: string;
  lastName: string;
  createdAt: Date;
  lastCheckinDate: string | null;
};

export async function listCheckinRoster(ctx: TenantContext): Promise<CheckinRosterEntry[]> {
  return ctx.db
    .select({
      id: schema.student.id,
      firstName: schema.student.firstName,
      lastName: schema.student.lastName,
      createdAt: schema.student.createdAt,
      lastCheckinDate: max(schema.studentCheckin.date),
    })
    .from(schema.student)
    .leftJoin(
      schema.studentCheckin,
      and(
        eq(schema.studentCheckin.studentId, schema.student.id),
        eq(schema.studentCheckin.clinicId, ctx.clinicId),
      ),
    )
    .where(
      and(
        eq(schema.student.clinicId, ctx.clinicId),
        eq(schema.student.status, "active"),
        isNotNull(schema.student.phone),
      ),
    )
    .groupBy(schema.student.id);
}
