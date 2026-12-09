import { NextResponse } from "next/server";

import { db } from "@/db";
import type { Plan } from "@/db/schema";
import type { AdminClinicLimitsDto } from "@/lib/admin";
import {
  PLAN_DEFAULT_AI_GENERATIONS,
  PLAN_DEFAULT_ARCHIVE,
  PLAN_DEFAULT_CALENDAR,
  PLAN_META,
} from "@/lib/plans";
import { admin, billing } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";
import { deleteCheckinPhotos } from "@/server/r2";

function toLimitsDto(
  plan: Plan,
  row: Awaited<ReturnType<typeof admin.getClinicLimits>>,
): AdminClinicLimitsDto {
  return {
    plan,
    planName: PLAN_META[plan]?.name ?? plan,
    planMaxStudents: row?.planMaxStudents ?? null,
    planMaxCoaches: row?.planMaxCoaches ?? null,
    planWhatsapp: row?.planWhatsapp ?? true,
    planArchive: row?.planArchive ?? PLAN_DEFAULT_ARCHIVE[plan],
    planCalendar: row?.planCalendar ?? PLAN_DEFAULT_CALENDAR[plan],
    planAiGenerations:
      row?.planAiGenerations ?? PLAN_DEFAULT_AI_GENERATIONS[plan],
    maxStudentsOverride: row?.maxStudentsOverride ?? null,
    maxCoachesOverride: row?.maxCoachesOverride ?? null,
    whatsappOverride: row?.whatsappOverride ?? null,
    archiveOverride: row?.archiveOverride ?? null,
    calendarOverride: row?.calendarOverride ?? null,
    aiGenerationsOverride: row?.aiGenerationsOverride ?? null,
  };
}

export const GET = withAdmin(
  "admin.clinics.detail",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const clinic = await admin.getClinicAdminRow(db, id);
    if (!clinic) return notFound("Clínica não encontrada.");

    const [planChanges, invoices, limitsRow] = await Promise.all([
      billing.listPlanChanges(db, id),
      billing.listInvoicesForClinic(db, id),
      admin.getClinicLimits(db, id),
    ]);
    const limits = toLimitsDto(clinic.plan, limitsRow);
    return NextResponse.json({ clinic, planChanges, invoices, limits });
  },
);

export const DELETE = withAdmin(
  "admin.clinics.hardDelete",
  { params: idParams },
  async ({ session, params }) => {
    const { id } = params;

    const result = await admin.hardDeleteClinic(db, id);
    if (!result.deleted) return notFound("Clínica não encontrada.");

    logger.warn("clinic.hard_deleted", {
      clinicId: id,
      deletedUsers: result.deletedUsers,
      by: session.user.id,
      photos: result.photoKeys.length,
    });
    const missed = await deleteCheckinPhotos(result.photoKeys);
    if (missed.length > 0) {
      logger.warn("clinic.photo_delete_missed", { clinicId: id, missed: missed.length });
    }
    return NextResponse.json({ ok: true, deletedUsers: result.deletedUsers });
  },
);
