import "server-only";

import type { Student, StudentStatus } from "@/db/schema";
import {
  validateImportRows,
  type ImportField,
  type ImportRequest,
  type SkippedImportRow,
} from "@/lib/student-import";
import {
  missingOnlineContact,
  type OnlineContact,
  type StudentAdmitBody,
  type StudentUpdateBody,
} from "@/lib/students";
import type { FieldErrors } from "@/lib/validation";
import { clinics, plans, studentAnamneses, students } from "@/server/dal";
import type { Entitlements } from "@/server/dal/plans";
import { withTransaction } from "@/server/dal/transaction";
import { logger } from "@/server/observability";
import type { TenantContext } from "@/server/tenant";

type ContactRequired = {
  ok: false;
  reason: "contact_required";
  fields: FieldErrors;
};
type DuplicateContact = {
  ok: false;
  reason: "duplicate_contact";
  field: "email" | "phone";
};
type AtCap = {
  ok: false;
  reason: "at_cap";
  action: "admit" | "setStatus" | "importMany";
  limit: number;
  adding: number;
  remaining: number;
};
type NotFound = { ok: false; reason: "not_found" };
type AnamnesisMissing = { ok: false; reason: "anamnesis_not_found" };
type ArchiveNotAllowed = { ok: false; reason: "archive_not_allowed" };
type InvalidRow = {
  ok: false;
  reason: "invalid_row";
  line: number;
  field: ImportField;
  message: string;
};

export type AdmissionFailure =
  | ContactRequired
  | DuplicateContact
  | AtCap
  | NotFound
  | AnamnesisMissing
  | ArchiveNotAllowed
  | InvalidRow;

export type AdmitResult =
  | { ok: true; student: Student; anamnesisId: string | null }
  | ContactRequired
  | DuplicateContact
  | AtCap
  | AnamnesisMissing;

export type UpdateResult =
  | { ok: true; student: Student }
  | ContactRequired
  | DuplicateContact
  | NotFound;

export type SetStatusResult =
  | { ok: true; student: Student }
  | AtCap
  | NotFound
  | ArchiveNotAllowed;

export type ImportManyResult =
  | { ok: true; imported: Student[]; skipped: SkippedImportRow[] }
  | InvalidRow
  | AtCap;

class AnamnesisNotFound extends Error {}

function underCapLock<R>(
  ctx: TenantContext,
  run: (txCtx: TenantContext) => Promise<R>,
): Promise<R> {
  return withTransaction(ctx, async (txCtx) => {
    await clinics.lockClinic(txCtx);
    return run(txCtx);
  });
}

function ownerCoachId(ctx: TenantContext): string | null {
  return ctx.role === "coach" ? ctx.userId : null;
}

async function capFor(
  ctx: TenantContext,
  limits: Entitlements,
  adding: number,
  action: AtCap["action"],
): Promise<AtCap | null> {
  const limit = limits.maxStudents;
  if (limit === null) return null;
  const count = await students.countStudents(ctx);
  if (count + adding <= limit) return null;
  return {
    ok: false,
    reason: "at_cap",
    action,
    limit,
    adding,
    remaining: Math.max(0, limit - count),
  };
}

function capBlocked(atCap: AtCap): AtCap {
  logger.info("student.cap_blocked", {
    action: atCap.action,
    limit: atCap.limit,
    adding: atCap.adding,
    remaining: atCap.remaining,
  });
  return atCap;
}

function contactRequired(
  limits: Entitlements,
  contact: OnlineContact,
): ContactRequired | null {
  if (!limits.whatsapp) return null;
  const fields = missingOnlineContact(contact);
  if (Object.keys(fields).length === 0) return null;
  return { ok: false, reason: "contact_required", fields };
}

async function contactClash(
  ctx: TenantContext,
  contact: { email?: string | null; phone?: string | null },
  self?: string,
): Promise<DuplicateContact | null> {
  if (contact.email) {
    const clash = await students.findStudentByEmail(ctx, contact.email);
    if (clash && clash.id !== self) {
      return { ok: false, reason: "duplicate_contact", field: "email" };
    }
  }
  if (contact.phone) {
    const clash = await students.findStudentByPhone(ctx, contact.phone);
    if (clash && clash.id !== self) {
      return { ok: false, reason: "duplicate_contact", field: "phone" };
    }
  }
  return null;
}

export async function admit(
  ctx: TenantContext,
  data: StudentAdmitBody,
): Promise<AdmitResult> {
  const limits = await plans.getEntitlements(ctx);
  const missing = contactRequired(limits, data);
  if (missing) return missing;

  const clash = await contactClash(ctx, data);
  if (clash) return clash;

  try {
    return await underCapLock(ctx, async (txCtx): Promise<AdmitResult> => {
      const atCap = await capFor(txCtx, limits, 1, "admit");
      if (atCap) return capBlocked(atCap);
      const created = await students.createStudent(txCtx, {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        goal: data.goal,
        sex: data.sex,
        birthDate: data.birthDate,
        modality: data.modality,
        coachId: ownerCoachId(ctx),
      });
      if (data.anamnesisId) {
        const assigned = await studentAnamneses.assignAnamnesis(
          txCtx,
          created.id,
          data.anamnesisId,
        );
        if (!assigned.ok) throw new AnamnesisNotFound();
      }
      return { ok: true, student: created, anamnesisId: data.anamnesisId };
    });
  } catch (error) {
    if (error instanceof AnamnesisNotFound) {
      return { ok: false, reason: "anamnesis_not_found" };
    }
    throw error;
  }
}

export async function update(
  ctx: TenantContext,
  id: string,
  data: StudentUpdateBody,
): Promise<UpdateResult> {
  const missing = contactRequired(await plans.getEntitlements(ctx), data);
  if (missing) return missing;

  const clash = await contactClash(ctx, data, id);
  if (clash) return clash;

  const student = await students.updateStudent(ctx, id, data);
  if (!student) return { ok: false, reason: "not_found" };
  return { ok: true, student };
}

export async function setStatus(
  ctx: TenantContext,
  id: string,
  status: StudentStatus,
): Promise<SetStatusResult> {
  const current = await students.getStudent(ctx, id);
  if (!current) return { ok: false, reason: "not_found" };

  const limits = await plans.getEntitlements(ctx);
  const archiving = status === "archived" && current.status !== "archived";
  const reactivating = current.status === "archived" && status !== "archived";
  if (archiving && !limits.archive) {
    return { ok: false, reason: "archive_not_allowed" };
  }
  const change = async (txCtx: TenantContext): Promise<SetStatusResult> => {
    const student = await students.setStudentStatus(txCtx, id, status);
    return student ? { ok: true, student } : { ok: false, reason: "not_found" };
  };
  if (!reactivating) return change(ctx);
  return underCapLock(ctx, async (txCtx) => {
    const atCap = await capFor(txCtx, limits, 1, "setStatus");
    return atCap ? capBlocked(atCap) : change(txCtx);
  });
}

export async function importMany(
  ctx: TenantContext,
  request: ImportRequest,
): Promise<ImportManyResult> {
  const limits = await plans.getEntitlements(ctx);
  const checked = validateImportRows(request.rows, limits.whatsapp);
  if (!checked.ok) {
    const { index, field, message } = checked.first;
    return {
      ok: false,
      reason: "invalid_row",
      line: request.rows[index].line,
      field,
      message,
    };
  }
  const rows = checked.rows;

  const existing = await students.findExistingContacts(ctx, {
    emails: rows.flatMap((r) => (r.email ? [r.email] : [])),
    phones: rows.flatMap((r) => (r.phone ? [r.phone] : [])),
  });

  const skipped: SkippedImportRow[] = [];
  const fresh = rows.filter((row) => {
    const name = `${row.firstName} ${row.lastName}`;
    if (row.email && existing.emails.has(row.email)) {
      skipped.push({ line: row.line, name, reason: "email" });
      return false;
    }
    if (row.phone && existing.phones.has(row.phone)) {
      skipped.push({ line: row.line, name, reason: "phone" });
      return false;
    }
    return true;
  });

  return underCapLock(ctx, async (txCtx): Promise<ImportManyResult> => {
    const atCap = await capFor(txCtx, limits, fresh.length, "importMany");
    if (atCap) return capBlocked(atCap);
    const imported = await students.createStudents(
      txCtx,
      fresh.map((row) => ({
        firstName: row.firstName,
        lastName: row.lastName,
        email: row.email,
        phone: row.phone,
        sex: row.sex,
        birthDate: row.birthDate,
        modality: row.modality,
        coachId: ownerCoachId(ctx),
      })),
    );
    return { ok: true, imported, skipped };
  });
}
