import "server-only";

import { db, type DB } from "@/db";
import type { FeedbackFrequency, Weekday } from "@/db/schema";
import { clinics, plans } from "@/server/dal";
import type { SendToStudentResult } from "@/server/dal/whatsapp";
import { logger } from "@/server/observability";
import type { TenantContext } from "@/server/tenant";

export type EligibleClinic = { ctx: TenantContext; frequency: FeedbackFrequency };

export async function runForEligibleClinics(
  job: string,
  options: { database?: DB; checkinReminderOn?: Weekday },
  run: (clinic: EligibleClinic) => Promise<void>,
): Promise<number> {
  const database = options.database ?? db;
  const rows = await clinics.listAutomationClinics(database, {
    checkinReminderOn: options.checkinReminderOn,
  });

  for (const row of rows) {
    const ctx: TenantContext = {
      db: database,
      clinicId: row.id,
      userId: row.ownerUserId,
      role: "coach",
    };
    try {
      if (!(await plans.canUseWhatsapp(ctx))) continue;
      await run({ ctx, frequency: row.frequency });
    } catch (error) {
      logger.error(`${job}.clinic_failed`, { err: error, clinicId: row.id });
    }
  }
  return rows.length;
}

export function delivered(
  job: string,
  studentId: string,
  result: SendToStudentResult,
): boolean {
  if (!result.ok) logger.info(`${job}.skipped`, { studentId, reason: result.reason });
  return result.ok;
}
