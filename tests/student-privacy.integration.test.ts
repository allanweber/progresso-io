// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "@/db";
import * as schema from "@/db/schema";
import { admin, studentCheckins, studentPrivacy, students } from "@/server/dal";
import type { TenantContext } from "@/server/tenant";

import { createTestDb, type TestDb } from "./pglite";

let db: TestDb;
let alunoA: TenantContext;
let alunoB: TenantContext;
let coachA: TenantContext;
let stranger: TenantContext;
let clinicA: string;
let studentA: string;

const fourPhotos = (tag: string) =>
  schema.CHECKIN_POSES.map((pose) => ({
    pose,
    storageKey: `checkins/${tag}/${pose}.webp`,
  }));

beforeAll(async () => {
  db = await createTestDb();
  const h = db as unknown as DB;

  await db.insert(schema.user).values([
    { id: "coach-a", name: "Coach A", email: "coach-a@example.com" },
    { id: "coach-b", name: "Coach B", email: "coach-b@example.com" },
    { id: "aluno-a", name: "Ana Silva", email: "ana@example.com" },
    { id: "aluno-b", name: "Bruno Costa", email: "bruno@example.com" },
    { id: "stranger", name: "Sem Aluno", email: "stranger@example.com" },
  ]);
  const [a] = await db
    .insert(schema.clinic)
    .values({ name: "Studio Forja", ownerUserId: "coach-a" })
    .returning();
  const [b] = await db
    .insert(schema.clinic)
    .values({ name: "Clinic B", ownerUserId: "coach-b" })
    .returning();
  clinicA = a.id;

  alunoA = { db: h, clinicId: a.id, userId: "aluno-a", role: "aluno" };
  alunoB = { db: h, clinicId: b.id, userId: "aluno-b", role: "aluno" };
  coachA = { db: h, clinicId: a.id, userId: "coach-a", role: "coach" };
  stranger = { db: h, clinicId: a.id, userId: "stranger", role: "aluno" };

  const [sa] = await db
    .insert(schema.student)
    .values({
      clinicId: a.id,
      coachId: "coach-a",
      userId: "aluno-a",
      firstName: "Ana",
      lastName: "Silva",
    })
    .returning({ id: schema.student.id });
  studentA = sa.id;
  await db.insert(schema.student).values({
    clinicId: b.id,
    coachId: "coach-b",
    userId: "aluno-b",
    firstName: "Bruno",
    lastName: "Costa",
  });
});

describe("student privacy", () => {
  it("starts without a photo consent or a deletion request", async () => {
    expect(await studentPrivacy.getMyPrivacy(alunoA)).toEqual({
      photoConsentAt: null,
      deletionRequestedAt: null,
    });
    expect(await studentPrivacy.getMyPrivacy(stranger)).toBeNull();
  });

  it("records and revokes the photo consent for the own student only", async () => {
    const given = await studentPrivacy.setMyPhotoConsent(alunoA, true);
    expect(given?.photoConsentAt).not.toBeNull();
    expect((await studentPrivacy.getMyPrivacy(alunoB))?.photoConsentAt).toBeNull();

    const revoked = await studentPrivacy.setMyPhotoConsent(alunoA, false);
    expect(revoked?.photoConsentAt).toBeNull();

    expect(await studentPrivacy.setMyPhotoConsent(stranger, true)).toBeNull();
  });

  it("records a deletion request once and tells the clinic once", async () => {
    const first = await studentPrivacy.requestMyDeletion(alunoA);
    expect(first?.deletionRequestedAt).not.toBeNull();
    const again = await studentPrivacy.requestMyDeletion(alunoA);
    expect(again?.deletionRequestedAt).toBe(first?.deletionRequestedAt);

    const notes = await db
      .select()
      .from(schema.notification)
      .where(eq(schema.notification.clinicId, clinicA));
    const requests = notes.filter((n) => n.type === "data_deletion_requested");
    expect(requests).toHaveLength(1);
    expect(requests[0].data).toEqual({ studentId: studentA, studentName: "Ana Silva" });

    expect((await studentPrivacy.getMyPrivacy(alunoB))?.deletionRequestedAt).toBeNull();
  });

  it("returns the photo keys of a student when the coach deletes it", async () => {
    await studentCheckins.createStudentCheckin(alunoA, {
      weightKg: 70,
      note: null,
      photos: fourPhotos("a1"),
    });
    await studentCheckins.createStudentCheckin(alunoA, {
      weightKg: 69.5,
      note: null,
      photos: fourPhotos("a2"),
    });

    const keys = await students.hardDeleteStudent(coachA, studentA);
    expect(keys?.sort()).toEqual(
      [...fourPhotos("a1"), ...fourPhotos("a2")].map((p) => p.storageKey).sort(),
    );
    expect(
      await db
        .select()
        .from(schema.studentCheckinPhoto)
        .where(eq(schema.studentCheckinPhoto.clinicId, clinicA)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(schema.notification)
        .where(eq(schema.notification.clinicId, clinicA)),
    ).toHaveLength(0);
  });

  it("returns the photo keys of every student when an admin deletes a clinic", async () => {
    await studentCheckins.createStudentCheckin(alunoB, {
      weightKg: 80,
      note: null,
      photos: fourPhotos("b1"),
    });

    const result = await admin.hardDeleteClinic(db as unknown as DB, alunoB.clinicId);
    expect(result.deleted).toBe(true);
    expect(result.photoKeys.sort()).toEqual(
      fourPhotos("b1").map((p) => p.storageKey).sort(),
    );
  });
});
