import type { Student } from "@/db/schema";
import type { ImportRowValues, SkippedImportRow } from "@/lib/student-import";
import { plans, students } from "@/server/dal";
import type { TenantContext } from "@/server/tenant";

export type StudentImportOutcome =
  | { ok: true; imported: Student[]; skipped: SkippedImportRow[] }
  | { ok: false; reason: "plan_limit"; toImport: number; remaining: number; limit: number };

export async function importStudents(
  ctx: TenantContext,
  rows: ImportRowValues[],
): Promise<StudentImportOutcome> {
  const existing = await students.findExistingContacts(ctx, {
    emails: rows.flatMap((r) => (r.email ? [r.email] : [])),
    phones: rows.flatMap((r) => (r.phone ? [r.phone] : [])),
  });

  const skipped: SkippedImportRow[] = [];
  const fresh: ImportRowValues[] = [];
  for (const row of rows) {
    const name = `${row.firstName} ${row.lastName}`;
    if (row.email && existing.emails.has(row.email)) {
      skipped.push({ line: row.line, name, reason: "email" });
    } else if (row.phone && existing.phones.has(row.phone)) {
      skipped.push({ line: row.line, name, reason: "phone" });
    } else {
      fresh.push(row);
    }
  }

  const [count, limit] = await Promise.all([
    students.countStudents(ctx),
    plans.getStudentLimit(ctx),
  ]);
  if (limit !== null && count + fresh.length > limit) {
    return {
      ok: false,
      reason: "plan_limit",
      toImport: fresh.length,
      remaining: Math.max(0, limit - count),
      limit,
    };
  }

  const imported = await students.createStudents(
    ctx,
    fresh.map((row) => ({
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      phone: row.phone,
      sex: row.sex,
      birthDate: row.birthDate,
      modality: row.modality,
      coachId: ctx.role === "coach" ? ctx.userId : null,
    })),
  );
  return { ok: true, imported, skipped };
}
