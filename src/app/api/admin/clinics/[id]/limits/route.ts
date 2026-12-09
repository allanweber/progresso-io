import { NextResponse } from "next/server";

import { db } from "@/db";
import {
  type AdminClinicLimitsDto,
  clinicLimitsUpdateSchema,
} from "@/lib/admin";
import {
  PLAN_DEFAULT_AI_GENERATIONS,
  PLAN_DEFAULT_ARCHIVE,
  PLAN_DEFAULT_CALENDAR,
  PLAN_META,
} from "@/lib/plans";
import { admin } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const PUT = withAdmin(
  "admin.clinics.limits",
  { params: idParams, body: clinicLimitsUpdateSchema },
  async ({ session, params, body }) => {
    const { id } = params;

    const row = await admin.updateClinicLimits(db, id, body);
    if (!row) return notFound("Clínica não encontrada.");

    logger.info("admin.clinic.limits_updated", { clinicId: id, by: session.user.id });

    const limits: AdminClinicLimitsDto = {
      plan: row.plan,
      planName: PLAN_META[row.plan]?.name ?? row.plan,
      planMaxStudents: row.planMaxStudents,
      planMaxCoaches: row.planMaxCoaches,
      planWhatsapp: row.planWhatsapp ?? true,
      planArchive: row.planArchive ?? PLAN_DEFAULT_ARCHIVE[row.plan],
      planCalendar: row.planCalendar ?? PLAN_DEFAULT_CALENDAR[row.plan],
      planAiGenerations:
        row.planAiGenerations ?? PLAN_DEFAULT_AI_GENERATIONS[row.plan],
      maxStudentsOverride: row.maxStudentsOverride,
      maxCoachesOverride: row.maxCoachesOverride,
      whatsappOverride: row.whatsappOverride,
      archiveOverride: row.archiveOverride,
      calendarOverride: row.calendarOverride,
      aiGenerationsOverride: row.aiGenerationsOverride,
    };
    return NextResponse.json({ limits });
  },
);
