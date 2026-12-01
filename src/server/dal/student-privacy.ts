import { and, eq, isNull } from "drizzle-orm";

import { schema } from "@/db";
import type { StudentPrivacyDto } from "@/lib/student-portal";
import type { TenantContext } from "@/server/tenant";

import { createNotification } from "./notifications";

function ownStudentWhere(ctx: TenantContext) {
  return and(
    eq(schema.student.userId, ctx.userId),
    eq(schema.student.clinicId, ctx.clinicId),
  );
}

function toDto(row: {
  photoConsentAt: Date | null;
  deletionRequestedAt: Date | null;
}): StudentPrivacyDto {
  return {
    photoConsentAt: row.photoConsentAt?.toISOString() ?? null,
    deletionRequestedAt: row.deletionRequestedAt?.toISOString() ?? null,
  };
}

export async function getMyPrivacy(
  ctx: TenantContext,
): Promise<StudentPrivacyDto | null> {
  const [row] = await ctx.db
    .select({
      photoConsentAt: schema.student.photoConsentAt,
      deletionRequestedAt: schema.student.deletionRequestedAt,
    })
    .from(schema.student)
    .where(ownStudentWhere(ctx));
  return row ? toDto(row) : null;
}

export async function setMyPhotoConsent(
  ctx: TenantContext,
  consent: boolean,
): Promise<StudentPrivacyDto | null> {
  const [row] = await ctx.db
    .update(schema.student)
    .set({ photoConsentAt: consent ? new Date() : null, updatedAt: new Date() })
    .where(ownStudentWhere(ctx))
    .returning({
      photoConsentAt: schema.student.photoConsentAt,
      deletionRequestedAt: schema.student.deletionRequestedAt,
    });
  return row ? toDto(row) : null;
}

export async function requestMyDeletion(
  ctx: TenantContext,
): Promise<StudentPrivacyDto | null> {
  const [updated] = await ctx.db
    .update(schema.student)
    .set({ deletionRequestedAt: new Date(), updatedAt: new Date() })
    .where(and(ownStudentWhere(ctx), isNull(schema.student.deletionRequestedAt)))
    .returning({
      id: schema.student.id,
      firstName: schema.student.firstName,
      lastName: schema.student.lastName,
      photoConsentAt: schema.student.photoConsentAt,
      deletionRequestedAt: schema.student.deletionRequestedAt,
    });
  if (!updated) return getMyPrivacy(ctx);

  await createNotification(ctx.db, {
    clinicId: ctx.clinicId,
    type: "data_deletion_requested",
    data: {
      studentId: updated.id,
      studentName: `${updated.firstName} ${updated.lastName}`.trim(),
    },
  });
  return toDto(updated);
}
