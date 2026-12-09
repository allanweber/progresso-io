import "server-only";

import { db, type DB } from "@/db";
import type { FeedbackFrequency } from "@/db/schema";
import { clinics, plans } from "@/server/dal";
import type { AutomationClinicFilter } from "@/server/dal/clinics";
import type { SendToStudentResult } from "@/server/dal/whatsapp";
import { logger } from "@/server/observability";
import type { TenantContext } from "@/server/tenant";

export type WhatsappClinic = {
  ctx: TenantContext;
  frequency: FeedbackFrequency;
};

export async function runForWhatsappClinics(
  job: string,
  options: { database?: DB; filter?: AutomationClinicFilter },
  run: (clinic: WhatsappClinic) => Promise<void>,
): Promise<number> {
  const database = options.database ?? db;
  const rows = await clinics.listAutomationClinics(database, options.filter);

  for (const row of rows) {
    const ctx: TenantContext = {
      db: database,
      clinicId: row.id,
      userId: row.ownerUserId,
      role: "coach",
    };
    try {
      if (!(await plans.getEntitlements(ctx)).whatsapp) continue;
      await run({ ctx, frequency: row.frequency });
    } catch (error) {
      logger.error(`${job}.clinic_failed`, { err: error, clinicId: row.id });
    }
  }
  return rows.length;
}

export async function eachStudent<S extends { id: string }>(
  job: string,
  roster: S[],
  run: (student: S) => Promise<void>,
): Promise<void> {
  for (const student of roster) {
    try {
      await run(student);
    } catch (error) {
      logger.error(`${job}.failed`, { err: error, studentId: student.id });
    }
  }
}

export function delivered(
  job: string,
  studentId: string,
  result: SendToStudentResult,
): boolean {
  if (!result.ok) {
    logger.info(`${job}.skipped`, { studentId, reason: result.reason });
  }
  return result.ok;
}
