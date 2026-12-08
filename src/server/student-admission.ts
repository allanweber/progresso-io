import "server-only";

import type { Student } from "@/db/schema";
import {
  importRequestSchema,
  validateImportRows,
  type ImportField,
  type SkippedImportRow,
} from "@/lib/student-import";
import {
  acceptsAbsentProfile,
  makeStudentFormSchema,
  makeStudentRegistrationSchema,
  studentStatusSchema,
} from "@/lib/students";
import type { z } from "@/lib/validation";
import { plans, studentAnamneses, students } from "@/server/dal";
import type { PlanLimits } from "@/server/dal/plans";
import type { TenantContext } from "@/server/tenant";

type Invalid = { ok: false; reason: "invalid"; error: z.ZodError };
type DuplicateContact = { ok: false; reason: "duplicate-contact"; field: "email" | "phone" };
type AtCap = { ok: false; reason: "at-cap"; limit: number; adding: number; remaining: number };
type NotFound = { ok: false; reason: "not-found" };
type AnamnesisMissing = { ok: false; reason: "anamnesis-not-found" };
type ArchiveNotAllowed = { ok: false; reason: "archive-not-allowed" };
type InvalidRow = { ok: false; reason: "invalid-row"; line: number; field: ImportField; message: string };

export type AdmissionFailure =
  | Invalid
  | DuplicateContact
  | AtCap
  | NotFound
  | AnamnesisMissing
  | ArchiveNotAllowed
  | InvalidRow;

export type AdmitResult =
  | { ok: true; student: Student; anamnesisId: string | null }
  | Invalid
  | DuplicateContact
  | AtCap
  | AnamnesisMissing;

export type UpdateResult = { ok: true; student: Student } | Invalid | DuplicateContact | NotFound;

export type SetStatusResult =
  | { ok: true; student: Student }
  | Invalid
  | AtCap
  | NotFound
  | ArchiveNotAllowed;

export type ImportManyResult =
  | { ok: true; imported: Student[]; skipped: SkippedImportRow[] }
  | Invalid
  | InvalidRow
  | AtCap;

class AnamnesisNotFound extends Error {}

function ownerCoachId(ctx: TenantContext): string | null {
  return ctx.role === "coach" ? ctx.userId : null;
}

async function capFor(ctx: TenantContext, limits: PlanLimits, adding: number): Promise<AtCap | null> {
  const limit = limits.maxStudents;
  if (limit === null) return null;
  const count = await students.countStudents(ctx);
  if (count + adding <= limit) return null;
  return { ok: false, reason: "at-cap", limit, adding, remaining: Math.max(0, limit - count) };
}

async function contactClash(
  ctx: TenantContext,
  contact: { email?: string | null; phone?: string | null },
  self?: string,
): Promise<DuplicateContact | null> {
  if (contact.email) {
    const clash = await students.findStudentByEmail(ctx, contact.email);
    if (clash && clash.id !== self) return { ok: false, reason: "duplicate-contact", field: "email" };
  }
  if (contact.phone) {
    const clash = await students.findStudentByPhone(ctx, contact.phone);
    if (clash && clash.id !== self) return { ok: false, reason: "duplicate-contact", field: "phone" };
  }
  return null;
}

export async function admit(ctx: TenantContext, body: unknown): Promise<AdmitResult> {
  const limits = await plans.getPlanLimits(ctx);
  const parsed = acceptsAbsentProfile(makeStudentRegistrationSchema(limits.whatsapp)).safeParse(body);
  if (!parsed.success) return { ok: false, reason: "invalid", error: parsed.error };
  const data = parsed.data;

  const clash = await contactClash(ctx, data);
  if (clash) return clash;

  const atCap = await capFor(ctx, limits, 1);
  if (atCap) return atCap;

  try {
    const student = await ctx.db.transaction(async (tx) => {
      const txCtx: TenantContext = { ...ctx, db: tx as unknown as typeof ctx.db };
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
        const assigned = await studentAnamneses.assignAnamnesis(txCtx, created.id, data.anamnesisId);
        if (!assigned.ok) throw new AnamnesisNotFound();
      }
      return created;
    });
    return { ok: true, student, anamnesisId: data.anamnesisId };
  } catch (error) {
    if (error instanceof AnamnesisNotFound) return { ok: false, reason: "anamnesis-not-found" };
    throw error;
  }
}

export async function update(ctx: TenantContext, id: string, body: unknown): Promise<UpdateResult> {
  const { whatsapp } = await plans.getPlanLimits(ctx);
  const parsed = acceptsAbsentProfile(makeStudentFormSchema(whatsapp)).safeParse(body);
  if (!parsed.success) return { ok: false, reason: "invalid", error: parsed.error };

  const clash = await contactClash(ctx, parsed.data, id);
  if (clash) return clash;

  const student = await students.updateStudent(ctx, id, parsed.data);
  if (!student) return { ok: false, reason: "not-found" };
  return { ok: true, student };
}

export async function setStatus(ctx: TenantContext, id: string, body: unknown): Promise<SetStatusResult> {
  const parsed = studentStatusSchema.safeParse(body);
  if (!parsed.success) return { ok: false, reason: "invalid", error: parsed.error };
  const { status } = parsed.data;

  const current = await students.getStudent(ctx, id);
  if (!current) return { ok: false, reason: "not-found" };

  const limits = await plans.getPlanLimits(ctx);
  const archiving = status === "archived" && current.status !== "archived";
  const reactivating = current.status === "archived" && status !== "archived";
  if (archiving && !limits.archive) return { ok: false, reason: "archive-not-allowed" };
  if (reactivating) {
    const atCap = await capFor(ctx, limits, 1);
    if (atCap) return atCap;
  }

  const student = await students.setStudentStatus(ctx, id, status);
  if (!student) return { ok: false, reason: "not-found" };
  return { ok: true, student };
}

export async function importMany(ctx: TenantContext, body: unknown): Promise<ImportManyResult> {
  const parsed = importRequestSchema.safeParse(body);
  if (!parsed.success) return { ok: false, reason: "invalid", error: parsed.error };

  const limits = await plans.getPlanLimits(ctx);
  const checked = validateImportRows(parsed.data.rows, limits.whatsapp);
  if (!checked.ok) {
    const { index, field, message } = checked.first;
    return { ok: false, reason: "invalid-row", line: parsed.data.rows[index].line, field, message };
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

  const atCap = await capFor(ctx, limits, fresh.length);
  if (atCap) return atCap;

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
      coachId: ownerCoachId(ctx),
    })),
  );
  return { ok: true, imported, skipped };
}
