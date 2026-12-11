// @vitest-environment node
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "@/db";
import * as schema from "@/db/schema";
import { createAuth, withSignUpPlan } from "@/lib/auth";
import { CLINIC_BLOCKED_MESSAGES } from "@/lib/clinic-block";
import type { NewClinicNotice } from "@/lib/email";
import { admin } from "@/server/dal";

import { createTestDb, type TestDb } from "./pglite";

process.env.BETTER_AUTH_SECRET ||= "integration-test-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "boss@example.com";

let auth: ReturnType<typeof createAuth>;
let db: TestDb;
let h: DB;
const notices: NewClinicNotice[] = [];

const password = "supersegura123";

async function verifiedUser(email: string, name: string) {
  await auth.api.signUpEmail({ body: { name, email, password } });
  await db
    .update(schema.user)
    .set({ emailVerified: true })
    .where(eq(schema.user.email, email));
  const [user] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, email));
  return user;
}

async function sessionsOf(userId: string) {
  return db
    .select()
    .from(schema.session)
    .where(eq(schema.session.userId, userId));
}

async function signInError(email: string): Promise<APIError> {
  try {
    await auth.api.signInEmail({ body: { email, password } });
  } catch (error) {
    if (error instanceof APIError) return error;
    throw error;
  }
  throw new Error("sign-in did not fail");
}

beforeAll(async () => {
  db = await createTestDb();
  h = db as unknown as DB;
  auth = createAuth({
    db,
    nextCookiesPlugin: false,
    sendOtp: async () => {},
    notifyNewClinic: async (notice) => {
      notices.push(notice);
    },
  });
});

describe("new clinic notice", () => {
  it("tells the platform about each coach sign-up with its clinic", async () => {
    await withSignUpPlan("clinica", () =>
      auth.api.signUpEmail({
        body: { name: "Rita Lopes", email: "rita@example.com", password },
      }),
    );

    const notice = notices.find((n) => n.coachEmail === "rita@example.com");
    expect(notice).toMatchObject({
      clinicName: "Clínica de Rita",
      coachName: "Rita Lopes",
      intendedPlanName: "Clínica",
    });
    expect(notice?.trialEndsAt).toBeInstanceOf(Date);
  });

  it("sends no notice for the bootstrap admin", async () => {
    await auth.api.signUpEmail({
      body: { name: "Boss", email: "boss@example.com", password },
    });
    expect(notices.some((n) => n.coachEmail === "boss@example.com")).toBe(false);
  });
});

describe("clinic block", () => {
  it("ends every session of the clinic and refuses new sign-ins", async () => {
    const coach = await verifiedUser("late@example.com", "Late Payer");
    const aluno = await verifiedUser("aluno-late@example.com", "Aluno Late");
    await db
      .update(schema.user)
      .set({ role: "aluno", clinicId: coach.clinicId })
      .where(eq(schema.user.id, aluno.id));
    const other = await verifiedUser("ontime@example.com", "On Time");

    await auth.api.signInEmail({ body: { email: coach.email, password } });
    await auth.api.signInEmail({ body: { email: aluno.email, password } });
    await auth.api.signInEmail({ body: { email: other.email, password } });

    const result = await admin.setClinicBlocked(h, coach.clinicId!, true);
    expect(result).toEqual({ found: true, endedSessions: 2 });

    expect(await sessionsOf(coach.id)).toHaveLength(0);
    expect(await sessionsOf(aluno.id)).toHaveLength(0);
    expect(await sessionsOf(other.id)).toHaveLength(1);

    const coachError = await signInError(coach.email);
    expect(coachError.body?.code).toBe("CLINIC_BLOCKED");
    expect(coachError.body?.message).toBe(CLINIC_BLOCKED_MESSAGES.CLINIC_BLOCKED);

    const alunoError = await signInError(aluno.email);
    expect(alunoError.body?.code).toBe("CLINIC_BLOCKED_STUDENT");

    const row = await admin.getClinicAdminRow(h, coach.clinicId!);
    expect(row?.blockedAt).toBeInstanceOf(Date);
  });

  it("lets the clinic sign in again after an unblock", async () => {
    const [coach] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, "late@example.com"));

    const result = await admin.setClinicBlocked(h, coach.clinicId!, false);
    expect(result).toEqual({ found: true, endedSessions: 0 });

    const signedIn = await auth.api.signInEmail({
      body: { email: coach.email, password },
    });
    expect(signedIn.user.id).toBe(coach.id);
    expect((await admin.getClinicAdminRow(h, coach.clinicId!))?.blockedAt).toBeNull();
  });

  it("returns found:false for an unknown clinic", async () => {
    expect(
      await admin.setClinicBlocked(h, "00000000-0000-0000-0000-000000000000", true),
    ).toEqual({ found: false, endedSessions: 0 });
  });
});
