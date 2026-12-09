// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "@/db";
import * as schema from "@/db/schema";
import { acceptsAbsentProfile, studentFormSchema } from "@/lib/students";
import { studentPortal, studentWorkouts, students } from "@/server/dal";
import type { WorkoutWriteInput } from "@/server/dal/workouts";
import { BASE_WHATSAPP_TEMPLATES } from "@/server/whatsapp/base-templates";
import { notifyWorkoutPublished } from "@/server/whatsapp-automations";
import type { TenantContext } from "@/server/tenant";

import { exerciseRow } from "./exercise-fixture";
import { createTestDb, type TestDb } from "./pglite";

let db: TestDb;
let coach: TenantContext;
let otherCoach: TenantContext;
let supino: string;
let sequence = 0;

function ctxOf(clinicId: string, userId: string, role: "coach" | "aluno"): TenantContext {
  return { db: db as unknown as DB, clinicId, userId, role };
}

function workout(name: string): WorkoutWriteInput {
  return {
    name,
    notes: null,
    cardio: null,
    sessions: [
      {
        name: "Ficha A",
        exercises: [
          {
            exerciseId: supino,
            sets: 4,
            reps: { kind: "range", values: [8, 10] },
            load: "40 kg",
            rest: 90,
            technique: null,
            note: null,
            groupId: null,
            customSubstitutes: [],
          },
        ],
      },
    ],
  };
}

async function student(ctx: TenantContext, usesOpenGym: boolean) {
  sequence += 1;
  const userId = `aluno-${sequence}`;
  await db
    .insert(schema.user)
    .values({ id: userId, name: userId, email: `${userId}@example.com` });
  const [row] = await db
    .insert(schema.student)
    .values({
      clinicId: ctx.clinicId,
      userId,
      firstName: "Bia",
      lastName: "Souza",
      email: `${userId}@example.com`,
      phone: `55119${String(10000000 + sequence)}`,
      usesOpenGym,
    })
    .returning({ id: schema.student.id });
  return { id: row.id, aluno: ctxOf(ctx.clinicId, userId, "aluno") };
}

async function publish(ctx: TenantContext, studentId: string, name: string) {
  await studentWorkouts.lifecycle.createBlankDraft(ctx, studentId, name);
  await studentWorkouts.lifecycle.publishDraft(ctx, studentId, workout(name));
}

async function templateKeys(ctx: TenantContext) {
  const rows = await db
    .select({ key: schema.whatsappMessage.templateKey })
    .from(schema.whatsappMessage)
    .where(eq(schema.whatsappMessage.clinicId, ctx.clinicId));
  return rows.map((r) => r.key);
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(schema.whatsappTemplate).values(
    BASE_WHATSAPP_TEMPLATES.map((t) => ({ ...t, clinicId: null, status: "approved" as const })),
  );
  await db.insert(schema.user).values([
    { id: "coach-a", name: "Coach A", email: "coach-a@example.com" },
    { id: "coach-b", name: "Coach B", email: "coach-b@example.com" },
  ]);
  const [a] = await db
    .insert(schema.clinic)
    .values({ name: "Clinic A", ownerUserId: "coach-a", plan: "clinica" })
    .returning();
  const [b] = await db
    .insert(schema.clinic)
    .values({ name: "Clinic B", ownerUserId: "coach-b", plan: "clinica" })
    .returning();
  coach = ctxOf(a.id, "coach-a", "coach");
  otherCoach = ctxOf(b.id, "coach-b", "coach");

  const [ex] = await db
    .insert(schema.exercise)
    .values(exerciseRow({ name: "Supino reto", clinicId: null, source: "opengym", code: "supino" }))
    .returning({ id: schema.exercise.id });
  supino = ex.id;
});

describe("the uses-openGym flag on the student form", () => {
  const valid = {
    firstName: "Ana",
    lastName: "Aluna",
    email: "",
    phone: "",
    goal: "",
    sex: "" as const,
    birthDate: "",
    modality: "in_person" as const,
    usesOpenGym: true,
  };

  it("keeps the flag the coach chose", () => {
    expect(studentFormSchema.parse(valid).usesOpenGym).toBe(true);
  });

  it("treats a payload without the flag as false", () => {
    const { usesOpenGym: _omit, ...rest } = valid;
    void _omit;
    expect(acceptsAbsentProfile(studentFormSchema).parse(rest).usesOpenGym).toBe(false);
  });

  it("saves the flag through the DAL", async () => {
    const { id } = await student(coach, false);
    const updated = await students.updateStudent(coach, id, { firstName: "Ana", lastName: "Aluna", usesOpenGym: true });
    expect(updated?.usesOpenGym).toBe(true);
  });
});

describe("the workout-published message", () => {
  it("tells an openGym student that the file is in the portal", async () => {
    const ctx = coach;
    const before = (await templateKeys(ctx)).length;
    const { id } = await student(ctx, true);
    await notifyWorkoutPublished(ctx, id);

    const keys = (await templateKeys(ctx)).slice(before);
    expect(keys).toEqual(["workout_published_opengym"]);
  });

  it("keeps the usual message for a student without the flag", async () => {
    const ctx = otherCoach;
    const { id } = await student(ctx, false);
    await notifyWorkoutPublished(ctx, id);

    expect(await templateKeys(ctx)).toEqual(["workout_published"]);
  });
});

describe("the openGym download in the portal", () => {
  it("exports the active workout for an openGym student", async () => {
    const { id, aluno } = await student(coach, true);
    await publish(coach, id, "Hipertrofia");

    const state = await studentPortal.getMyWorkoutState(aluno);
    expect(state?.usesOpenGym).toBe(true);

    const result = await studentPortal.exportMyOpenGymPlan(aluno);
    expect(result?.plan.name).toBe("Hipertrofia");
    expect(result?.plan.routines.map((r) => r.name)).toEqual(["Ficha A"]);
    expect(result?.fileName).toMatch(/\.json$/);
  });

  it("exports the newest version after an update", async () => {
    const { id, aluno } = await student(coach, true);
    await publish(coach, id, "Hipertrofia");
    await studentWorkouts.lifecycle.editActive(coach, id);
    await studentWorkouts.lifecycle.publishDraft(coach, id, workout("Hipertrofia v2"));

    expect((await studentPortal.exportMyOpenGymPlan(aluno))?.plan.name).toBe(
      "Hipertrofia v2",
    );
  });

  it("refuses a student without the flag", async () => {
    const { id, aluno } = await student(coach, false);
    await publish(coach, id, "Hipertrofia");

    expect((await studentPortal.getMyWorkoutState(aluno))?.usesOpenGym).toBe(false);
    expect(await studentPortal.exportMyOpenGymPlan(aluno)).toBeNull();
  });

  it("returns nothing before the first publish", async () => {
    const { aluno } = await student(coach, true);
    expect(await studentPortal.exportMyOpenGymPlan(aluno)).toBeNull();
  });

  it("returns nothing for a user who is not an aluno of the clinic", async () => {
    const stranger = ctxOf(otherCoach.clinicId, "coach-b", "aluno");
    expect(await studentPortal.exportMyOpenGymPlan(stranger)).toBeNull();
  });
});
