// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "@/db";
import * as schema from "@/db/schema";
import type { Plan } from "@/db/schema";
import { createAuth } from "@/lib/auth";
import type { TenantContext } from "@/server/tenant";
import { students as studentsDal } from "@/server/dal";
import {
  admit,
  importMany,
  setStatus,
  update,
} from "@/server/student-admission";

import { clearTrial, createTestDb, type TestDb } from "./pglite";

process.env.BETTER_AUTH_SECRET ||= "integration-test-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "boss@example.com";

let auth: ReturnType<typeof createAuth>;
let db: TestDb;

async function clinicOn(plan: Plan, email: string): Promise<TenantContext> {
  await auth.api.signUpEmail({
    body: { name: "Coach Admissão", email, password: "supersegura123" },
  });
  const [user] = await db.select().from(schema.user).where(eq(schema.user.email, email));
  await clearTrial(db, user.clinicId!);
  await db.update(schema.clinic).set({ plan }).where(eq(schema.clinic.id, user.clinicId!));
  return { db: db as unknown as DB, clinicId: user.clinicId!, userId: user.id, role: "coach" };
}

const reach = (n: number) => ({
  email: `aluno${n}@x.com`,
  phone: `119999${String(n).padStart(5, "0")}`,
});

const aluno = (n: number, over: Record<string, unknown> = {}) => ({
  firstName: `Aluno${n}`,
  lastName: "Teste",
  email: "",
  phone: "",
  goal: "",
  sex: "",
  birthDate: "",
  modality: "online",
  anamnesisId: "",
  ...over,
});

async function rowsOf(ctx: TenantContext) {
  return db.select().from(schema.student).where(eq(schema.student.clinicId, ctx.clinicId));
}

beforeAll(async () => {
  db = await createTestDb();
  auth = createAuth({ db, nextCookiesPlugin: false, sendOtp: async () => {} });
  await db.delete(schema.planLimit);
  await db.insert(schema.planLimit).values([
    { plan: "free", maxStudents: 2, whatsapp: false, archive: false },
    { plan: "solo", maxStudents: 2, whatsapp: true, archive: true },
    { plan: "clinica", maxStudents: null, whatsapp: true, archive: true },
  ]);
});

describe("admit", () => {
  it("admits an online aluno with no contact when the plan has no WhatsApp", async () => {
    const ctx = await clinicOn("free", "admit-free@example.com");
    const result = await admit(ctx, aluno(1));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.student.coachId).toBe(ctx.userId);
  });

  it("refuses an online aluno with no contact when the plan has WhatsApp", async () => {
    const ctx = await clinicOn("clinica", "admit-paid@example.com");
    const result = await admit(ctx, aluno(1));
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("refuses a duplicate e-mail and a duplicate WhatsApp", async () => {
    const ctx = await clinicOn("clinica", "admit-dup@example.com");
    expect((await admit(ctx, aluno(1, reach(1)))).ok).toBe(true);
    expect(await admit(ctx, aluno(2, { ...reach(2), email: reach(1).email }))).toMatchObject({
      ok: false,
      reason: "duplicate-contact",
      field: "email",
    });
    expect(await admit(ctx, aluno(3, { ...reach(3), phone: reach(1).phone }))).toMatchObject({
      ok: false,
      reason: "duplicate-contact",
      field: "phone",
    });
  });

  it("refuses an aluno over the student cap", async () => {
    const ctx = await clinicOn("free", "admit-cap@example.com");
    await admit(ctx, aluno(1));
    await admit(ctx, aluno(2));
    expect(await admit(ctx, aluno(3))).toMatchObject({ ok: false, reason: "at-cap", limit: 2 });
    expect(await rowsOf(ctx)).toHaveLength(2);
  });

  it("saves no aluno when the anamnese does not exist", async () => {
    const ctx = await clinicOn("free", "admit-anamnesis@example.com");
    const result = await admit(
      ctx,
      aluno(1, { anamnesisId: "00000000-0000-4000-8000-000000000000" }),
    );
    expect(result).toMatchObject({ ok: false, reason: "anamnesis-not-found" });
    expect(await rowsOf(ctx)).toHaveLength(0);
  });
});

describe("update", () => {
  it("saves an online aluno with no contact when the plan has no WhatsApp", async () => {
    const ctx = await clinicOn("free", "update-free@example.com");
    const created = await admit(ctx, aluno(1));
    if (!created.ok) throw new Error("setup");
    const result = await update(ctx, created.student.id, { ...aluno(1, { goal: "Força" }), usesOpenGym: false });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.student.goal).toBe("Força");
  });

  it("asks for a contact on an edit after the clinic gets WhatsApp", async () => {
    const ctx = await clinicOn("free", "update-upgrade@example.com");
    const created = await admit(ctx, aluno(1));
    if (!created.ok) throw new Error("setup");
    await db.update(schema.clinic).set({ plan: "clinica" }).where(eq(schema.clinic.id, ctx.clinicId));
    const result = await update(ctx, created.student.id, { ...aluno(1), usesOpenGym: false });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("lets an aluno keep its own contact and refuses the contact of another aluno", async () => {
    const ctx = await clinicOn("clinica", "update-dup@example.com");
    const first = await admit(ctx, aluno(1, reach(1)));
    const second = await admit(ctx, aluno(2, reach(2)));
    if (!first.ok || !second.ok) throw new Error("setup");
    expect(
      (await update(ctx, first.student.id, { ...aluno(1, reach(1)), usesOpenGym: false })).ok,
    ).toBe(true);
    expect(
      await update(ctx, second.student.id, { ...aluno(2, { ...reach(2), email: reach(1).email }), usesOpenGym: false }),
    ).toMatchObject({ ok: false, reason: "duplicate-contact", field: "email" });
  });

  it("returns not-found for an aluno of another clinic", async () => {
    const ctx = await clinicOn("free", "update-own@example.com");
    const other = await clinicOn("free", "update-other@example.com");
    const created = await admit(other, aluno(1));
    if (!created.ok) throw new Error("setup");
    expect(
      await update(ctx, created.student.id, { ...aluno(1), usesOpenGym: false }),
    ).toMatchObject({ ok: false, reason: "not-found" });
  });
});

describe("setStatus", () => {
  it("refuses a reactivation over the student cap", async () => {
    const ctx = await clinicOn("solo", "status-cap@example.com");
    const archived = await admit(ctx, aluno(1, reach(1)));
    if (!archived.ok) throw new Error("setup");
    expect((await setStatus(ctx, archived.student.id, { status: "archived" })).ok).toBe(true);
    await admit(ctx, aluno(2, reach(2)));
    await admit(ctx, aluno(3, reach(3)));

    expect(await setStatus(ctx, archived.student.id, { status: "active" })).toMatchObject({
      ok: false,
      reason: "at-cap",
      limit: 2,
    });
    const [row] = await db.select().from(schema.student).where(eq(schema.student.id, archived.student.id));
    expect(row.status).toBe("archived");
  });

  it("reactivates an archived aluno when the clinic has room", async () => {
    const ctx = await clinicOn("solo", "status-room@example.com");
    const created = await admit(ctx, aluno(1, reach(1)));
    if (!created.ok) throw new Error("setup");
    await setStatus(ctx, created.student.id, { status: "archived" });
    const result = await setStatus(ctx, created.student.id, { status: "active" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.student.status).toBe("active");
  });

  it("changes an active aluno to inactive at the cap", async () => {
    const ctx = await clinicOn("solo", "status-inactive@example.com");
    const first = await admit(ctx, aluno(1, reach(1)));
    await admit(ctx, aluno(2, reach(2)));
    if (!first.ok) throw new Error("setup");
    expect((await setStatus(ctx, first.student.id, { status: "inactive" })).ok).toBe(true);
  });

  it("refuses to archive when the plan cannot archive", async () => {
    const ctx = await clinicOn("free", "status-archive@example.com");
    const created = await admit(ctx, aluno(1));
    if (!created.ok) throw new Error("setup");
    expect(await setStatus(ctx, created.student.id, { status: "archived" })).toMatchObject({
      ok: false,
      reason: "archive-not-allowed",
    });
    expect((await studentsDal.getStudent(ctx, created.student.id))?.status).toBe("active");
  });

  it("refuses an unknown status", async () => {
    const ctx = await clinicOn("free", "status-invalid@example.com");
    const created = await admit(ctx, aluno(1));
    if (!created.ok) throw new Error("setup");
    expect(await setStatus(ctx, created.student.id, { status: "gone" })).toMatchObject({
      ok: false,
      reason: "invalid",
    });
  });
});

describe("importMany", () => {
  const row = (n: number, over: Record<string, unknown> = {}) => ({
    line: n + 1,
    firstName: `Linha${n}`,
    lastName: "Importada",
    email: `linha${n}@x.com`,
    phone: `118888${String(n).padStart(5, "0")}`,
    modality: "online",
    sex: "",
    birthDate: "",
    ...over,
  });

  it("imports no row when the file goes over the student cap", async () => {
    const ctx = await clinicOn("solo", "import-cap@example.com");
    const result = await importMany(ctx, { rows: [row(1), row(2), row(3)] });
    expect(result).toMatchObject({ ok: false, reason: "at-cap", adding: 3, remaining: 2, limit: 2 });
    expect(await rowsOf(ctx)).toHaveLength(0);
  });

  it("skips rows with a contact that the clinic already has", async () => {
    const ctx = await clinicOn("solo", "import-dup@example.com");
    await admit(ctx, aluno(1, { ...reach(1), email: "linha1@x.com" }));
    const result = await importMany(ctx, { rows: [row(1), row(2)] });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.imported.map((s) => s.firstName)).toEqual(["Linha2"]);
      expect(result.skipped).toEqual([{ line: 2, name: "Linha1 Importada", reason: "email" }]);
    }
  });

  it("returns the first bad row with its line and field", async () => {
    const ctx = await clinicOn("solo", "import-bad@example.com");
    const result = await importMany(ctx, { rows: [row(1), row(2, { email: "", phone: "" })] });
    expect(result).toMatchObject({ ok: false, reason: "invalid-row", line: 3, field: "email" });
  });
});
