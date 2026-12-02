// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "@/db";
import * as schema from "@/db/schema";
import { createAuth } from "@/lib/auth";
import type { ImportRow, ImportResponse, BulkInviteResponse } from "@/lib/student-import";
import type { TenantContext } from "@/server/tenant";

import { clearTrial, createTestDb, type TestDb } from "./pglite";

const getTenantContext = vi.fn<() => Promise<TenantContext | null>>();
vi.mock("@/server/tenant", () => ({ getTenantContext: () => getTenantContext() }));

import { POST as importRoute } from "@/app/api/students/import/route";
import { POST as invitesRoute } from "@/app/api/students/invites/route";

process.env.BETTER_AUTH_SECRET ||= "integration-test-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "boss@example.com";

let db: TestDb;
let ctx: TenantContext;

const row = (n: number, over: Partial<ImportRow> = {}): ImportRow => ({
  line: n + 1,
  firstName: `Aluno${n}`,
  lastName: "Importado",
  email: `aluno${n}@example.com`,
  phone: `1198000${String(n).padStart(4, "0")}`,
  modality: "online",
  sex: "",
  birthDate: "",
  ...over,
});

const post = (handler: typeof importRoute, path: string, body: unknown) =>
  handler(
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    undefined as never,
  );

async function clinicRows() {
  return db.select().from(schema.student).where(eq(schema.student.clinicId, ctx.clinicId));
}

async function invitationCount() {
  const rows = await db
    .select({ id: schema.invitation.id })
    .from(schema.invitation)
    .where(eq(schema.invitation.clinicId, ctx.clinicId));
  return rows.length;
}

beforeAll(async () => {
  db = await createTestDb();
  const auth = createAuth({ db, nextCookiesPlugin: false, sendOtp: async () => {} });
  await db.delete(schema.planLimit);
  await db.insert(schema.planLimit).values([
    { plan: "free", maxStudents: 3, whatsapp: false },
    { plan: "solo", maxStudents: 15 },
  ]);
  await auth.api.signUpEmail({
    body: { name: "Coach Import", email: "coach-import@example.com", password: "supersegura123" },
  });
  const [user] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, "coach-import@example.com"));
  await clearTrial(db, user.clinicId!);
  await db.update(schema.clinic).set({ plan: "solo" }).where(eq(schema.clinic.id, user.clinicId!));
  ctx = { db: db as unknown as DB, clinicId: user.clinicId!, userId: user.id, role: "coach" };
});

beforeEach(() => {
  getTenantContext.mockReset();
  getTenantContext.mockResolvedValue(ctx);
});

describe("student import", () => {
  it("adds 10 new alunos and sends no invite", async () => {
    const res = await post(importRoute, "/api/students/import", {
      rows: Array.from({ length: 10 }, (_, i) => row(i + 1)),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as ImportResponse;
    expect(body.imported).toHaveLength(10);
    expect(body.skipped).toEqual([]);
    expect(await clinicRows()).toHaveLength(10);
    expect(await invitationCount()).toBe(0);
  });

  it("skips a row with an e-mail or WhatsApp already in the clinic and does not change the aluno", async () => {
    const [before] = await db
      .select()
      .from(schema.student)
      .where(eq(schema.student.email, "aluno1@example.com"));

    const res = await post(importRoute, "/api/students/import", {
      rows: [
        row(1, { firstName: "Outro", phone: "11 97777-0000" }),
        row(50, { email: "novo50@example.com", phone: "11980000002" }),
        row(51),
      ],
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as ImportResponse;
    expect(body.imported.map((s) => s.firstName)).toEqual(["Aluno51"]);
    expect(body.skipped).toEqual([
      { line: 2, name: "Outro Importado", reason: "email" },
      { line: 51, name: "Aluno50 Importado", reason: "phone" },
    ]);

    const [after] = await db
      .select()
      .from(schema.student)
      .where(eq(schema.student.email, "aluno1@example.com"));
    expect(after).toEqual(before);
  });

  it("adds no alunos when the new rows are more than the space left in the cap", async () => {
    const count = (await clinicRows()).length;
    const res = await post(importRoute, "/api/students/import", {
      rows: Array.from({ length: 5 }, (_, i) => row(100 + i)),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("5 alunos novos");
    expect(body.error).toContain(`espaço para ${15 - count}`);
    expect(await clinicRows()).toHaveLength(count);
  });

  it("does not count skipped rows against the cap", async () => {
    const count = (await clinicRows()).length;
    const space = 15 - count;
    const res = await post(importRoute, "/api/students/import", {
      rows: [
        ...Array.from({ length: 5 }, (_, i) => row(i + 1)),
        ...Array.from({ length: space }, (_, i) => row(200 + i)),
      ],
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as ImportResponse;
    expect(body.imported).toHaveLength(space);
    expect(body.skipped).toHaveLength(5);
  });

  it("rejects a bad row and adds nothing", async () => {
    const count = (await clinicRows()).length;
    const res = await post(importRoute, "/api/students/import", {
      rows: [row(300, { email: "não-é-email" })],
    });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: string }).error).toContain("Linha 301");
    expect(await clinicRows()).toHaveLength(count);
  });

  it("rejects an aluno session", async () => {
    getTenantContext.mockResolvedValue({ ...ctx, role: "aluno" });
    const res = await post(importRoute, "/api/students/import", { rows: [row(400)] });
    expect(res.status).toBe(403);
  });
});

describe("portal invites after an import", () => {
  it("sends invites to the selected alunos only", async () => {
    const all = await clinicRows();
    const [a, b, c] = all;
    const res = await post(invitesRoute, "/api/students/invites", {
      studentIds: [a.id, b.id],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as BulkInviteResponse;
    expect(body.sent.sort()).toEqual([a.id, b.id].sort());
    expect(body.failed).toEqual([]);

    const invited = await db
      .select({ studentId: schema.invitation.studentId })
      .from(schema.invitation)
      .where(eq(schema.invitation.clinicId, ctx.clinicId));
    const ids = new Set(invited.map((i) => i.studentId));
    expect(ids.has(a.id)).toBe(true);
    expect(ids.has(b.id)).toBe(true);
    expect(ids.has(c.id)).toBe(false);
  });

  it("validates the selection", async () => {
    const res = await post(invitesRoute, "/api/students/invites", { studentIds: ["x"] });
    expect(res.status).toBe(422);
  });
});
