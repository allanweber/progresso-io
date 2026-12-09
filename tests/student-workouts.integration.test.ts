// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "@/db";
import * as schema from "@/db/schema";
import type { TenantContext } from "@/server/tenant";
import { studentPortal, studentWorkouts, workouts } from "@/server/dal";
import type { WorkoutWriteInput } from "@/server/dal/workouts";
import type { WorkoutReps } from "@/lib/workouts";

import { exerciseRow } from "./exercise-fixture";
import { createTestDb, type TestDb } from "./pglite";

/**
 * The student-workout DAL (versioned treino do aluno) + the aluno portal
 * boundary. Proves draft/publish/version lifecycle, LIVE hydration (a catalog
 * change reaches an already-published version), stored custom substitutes merged
 * with live library ones, tenant/student scoping, and that the portal never
 * exposes a draft or another student's data.
 */

let db: TestDb;
let coachA: TenantContext;
let coachB: TenantContext; // a coach in the other clinic

let alunoA: TenantContext;
let alunoB: TenantContext;
let strangerA: TenantContext;
let studentA: string;
let supino: string;
let crucifixo: string;
let triceps: string;

const range = (...values: number[]): WorkoutReps => ({ kind: "range", values });

async function addExercise(name: string, clinicId?: string | null) {
  const [row] = await db
    .insert(schema.exercise)
    .values(
      exerciseRow({
        name,
        clinicId: clinicId ?? null,
        source: clinicId ? "custom" : "opengym",
        code: clinicId ? null : name.toLowerCase().replace(/\s+/g, "_"),
      }),
    )
    .returning({ id: schema.exercise.id });
  return row.id;
}

function wk(name: string, withCustomSub = false): WorkoutWriteInput {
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
            reps: range(8, 10),
            load: "40 kg",
            rest: 90,
            technique: "dropset",
            note: null,
            groupId: null,
            customSubstitutes: withCustomSub
              ? [{ exerciseId: triceps, note: "ombro sensível" }]
              : [],
          },
        ],
      },
    ],
  };
}

async function currentVersionId(ctx: TenantContext, studentId: string) {
  const state = await studentWorkouts.lifecycle.getState(ctx, studentId);
  const h = state!.history.find((w) => w.prescriptionId === state!.current!.prescriptionId)!;
  return h.versions.find((v) => v.version === state!.current!.version)!.versionId;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(schema.user).values([
    { id: "coach-a", name: "Coach A", email: "coach-a@example.com" },
    { id: "aluno-a", name: "Aluno A", email: "aluno-a@example.com" },
    { id: "coach-b", name: "Coach B", email: "coach-b@example.com" },
    { id: "aluno-b", name: "Aluno B", email: "aluno-b@example.com" },
    { id: "stranger-a", name: "Stranger", email: "stranger@example.com" },
  ]);
  const [clinicA] = await db
    .insert(schema.clinic)
    .values({ name: "Clinic A", ownerUserId: "coach-a" })
    .returning();
  const [clinicB] = await db
    .insert(schema.clinic)
    .values({ name: "Clinic B", ownerUserId: "coach-b" })
    .returning();

  coachA = { db: db as unknown as DB, clinicId: clinicA.id, userId: "coach-a", role: "coach" };
  coachB = { db: db as unknown as DB, clinicId: clinicB.id, userId: "coach-b", role: "coach" };
  alunoA = { db: db as unknown as DB, clinicId: clinicA.id, userId: "aluno-a", role: "aluno" };
  alunoB = { db: db as unknown as DB, clinicId: clinicB.id, userId: "aluno-b", role: "aluno" };
  strangerA = { db: db as unknown as DB, clinicId: clinicA.id, userId: "stranger-a", role: "aluno" };

  supino = await addExercise("Supino reto");
  crucifixo = await addExercise("Crucifixo");
  triceps = await addExercise("Triceps corda");

  const [sa] = await db
    .insert(schema.student)
    .values({
      clinicId: clinicA.id,
      userId: "aluno-a",
      firstName: "Ana",
      lastName: "Silva",
      email: "ana@example.com",
    })
    .returning({ id: schema.student.id });
  studentA = sa.id;
  await db.insert(schema.student).values({
    clinicId: clinicB.id,
    userId: "aluno-b",
    firstName: "Bruno",
    lastName: "Costa",
    email: "bruno@example.com",
  });
});

describe("student workout DAL", () => {
  it("drafts, publishes v1, and stores custom substitutes", async () => {
    const created = await studentWorkouts.lifecycle.createBlankDraft(coachA, studentA, "Hipertrofia");
    expect(created.ok).toBe(true);

    let state = await studentWorkouts.lifecycle.getState(coachA, studentA);
    expect(state!.draft!.isNew).toBe(true);
    expect(state!.current).toBeNull();

    const pub = await studentWorkouts.lifecycle.publishDraft(coachA, studentA, wk("Hipertrofia", true));
    expect(pub).toMatchObject({ ok: true, version: 1 });

    state = await studentWorkouts.lifecycle.getState(coachA, studentA);
    expect(state!.draft).toBeNull();
    expect(state!.current!.version).toBe(1);
    const ex = state!.current!.sessions[0].exercises[0];
    expect(ex.name).toBe("Supino reto");
    expect(ex.technique).toBe("dropset");
    // The stored custom substitute is present and merged first.
    expect(ex.substitutes[0]).toMatchObject({
      source: "custom",
      name: "Triceps corda",
      note: "ombro sensível",
    });
  });

  it("rejects publishing an empty draft", async () => {
    await studentWorkouts.lifecycle.createBlankDraft(coachA, studentA, "Vazio");
    const pub = await studentWorkouts.lifecycle.publishDraft(coachA, studentA, {
      name: "Vazio",
      notes: null,
      cardio: null,
      sessions: [],
    });
    expect(pub).toEqual({ ok: false, reason: "empty" });
    await studentWorkouts.lifecycle.discardDraft(coachA, studentA);
  });

  it("blocks a second concurrent draft", async () => {
    await studentWorkouts.lifecycle.createBlankDraft(coachA, studentA, "Um");
    const second = await studentWorkouts.lifecycle.createBlankDraft(coachA, studentA, "Dois");
    expect(second).toEqual({ ok: false, reason: "has_draft" });
    await studentWorkouts.lifecycle.discardDraft(coachA, studentA);
  });

  it("reflects a live catalog substitution added after publish", async () => {
    const versionId = await currentVersionId(coachA, studentA);
    // No library sub yet for supino → only the custom one.
    let version = await studentWorkouts.lifecycle.getVersion(coachA, studentA, versionId);
    expect(version!.sessions[0].exercises[0].substitutes.map((s) => s.name)).toEqual([
      "Triceps corda",
    ]);

    await db.insert(schema.exerciseSubstitution).values({
      clinicId: null,
      exerciseId: supino,
      substituteExerciseId: crucifixo,
    });

    version = await studentWorkouts.lifecycle.getVersion(coachA, studentA, versionId);
    const names = version!.sessions[0].exercises[0].substitutes.map((s) => s.name);
    expect(names).toContain("Triceps corda"); // custom
    expect(names).toContain("Crucifixo"); // live library
  });

  it("saves the current workout as a template with its own substitutes only", async () => {
    const res = await studentWorkouts.lifecycle.saveAsTemplate(coachA, studentA);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const template = await workouts.getWorkout(coachA, res.id);
    expect(template!.name).toBe("Hipertrofia");
    const ex = template!.sessions[0].exercises[0];
    expect(ex).toMatchObject({ exerciseId: supino, sets: 4, load: "40 kg", technique: "dropset" });
    expect(ex.substitutes.filter((s) => s.source === "custom")).toEqual([
      expect.objectContaining({ exerciseId: triceps, note: "ombro sensível" }),
    ]);
  });

  it("edits the active workout into a new version and archives on a new workout", async () => {
    // Edit active → v2.
    const edit = await studentWorkouts.lifecycle.editActive(coachA, studentA);
    expect(edit.ok).toBe(true);
    await studentWorkouts.lifecycle.publishDraft(coachA, studentA, wk("Hipertrofia v2"));
    let state = await studentWorkouts.lifecycle.getState(coachA, studentA);
    expect(state!.current!.version).toBe(2);

    // A brand-new workout's first publish archives the previous one.
    await studentWorkouts.lifecycle.createBlankDraft(coachA, studentA, "Cutting força");
    await studentWorkouts.lifecycle.publishDraft(coachA, studentA, wk("Cutting força"));
    state = await studentWorkouts.lifecycle.getState(coachA, studentA);
    expect(state!.current!.name).toBe("Cutting força");
    expect(state!.history.some((h) => h.status === "archived")).toBe(true);
  });

  it("deletes history versions one by one, never the aluno-visible one", async () => {
    const before = await studentWorkouts.lifecycle.getState(coachA, studentA);
    const currentEntry = before!.history.find(
      (h) => h.prescriptionId === before!.activeId,
    )!;

    // The version the aluno is training is refused.
    expect(
      await studentWorkouts.lifecycle.deleteVersion(
        coachA,
        studentA,
        currentEntry.versions[0].versionId,
      ),
    ).toEqual({ ok: false, reason: "current" });

    const archived = before!.history.find((h) => h.status === "archived")!;
    expect(archived.versions).toHaveLength(2); // Hipertrofia v2, v1

    // Another clinic can't delete it.
    expect(
      await studentWorkouts.lifecycle.deleteVersion(
        coachB,
        studentA,
        archived.versions[0].versionId,
      ),
    ).toEqual({ ok: false, reason: "not_found" });

    // One archived version goes on its own; the workout keeps the rest.
    expect(
      await studentWorkouts.lifecycle.deleteVersion(
        coachA,
        studentA,
        archived.versions[0].versionId,
      ),
    ).toEqual({ ok: true, deletedPrescription: false });
    let state = await studentWorkouts.lifecycle.getState(coachA, studentA);
    expect(
      state!.history.find((h) => h.prescriptionId === archived.prescriptionId)!.versions,
    ).toHaveLength(1);

    // Deleting the last one takes the now-empty workout with it.
    expect(
      await studentWorkouts.lifecycle.deleteVersion(
        coachA,
        studentA,
        archived.versions[1].versionId,
      ),
    ).toEqual({ ok: true, deletedPrescription: true });
    state = await studentWorkouts.lifecycle.getState(coachA, studentA);
    expect(
      state!.history.some((h) => h.prescriptionId === archived.prescriptionId),
    ).toBe(false);
    // The aluno's current workout is untouched throughout.
    expect(state!.current!.name).toBe("Cutting força");
    expect(state!.current!.version).toBe(before!.current!.version);
  });
});

describe("aluno portal workout boundary", () => {
  it("shows the aluno their own published current, never a draft", async () => {
    // Open a draft — it must stay invisible to the aluno.
    await studentWorkouts.lifecycle.editActive(coachA, studentA);

    const state = await studentPortal.getMyWorkoutState(alunoA);
    expect(state!.current!.name).toBe("Cutting força");
    // MyWorkoutStateDto has no `draft` field at all.
    expect(state).not.toHaveProperty("draft");

    await studentWorkouts.lifecycle.discardDraft(coachA, studentA);
  });

  it("never exposes another student's version, nor to an unlinked user", async () => {
    const versionId = await currentVersionId(coachA, studentA);
    // The aluno's own version resolves.
    expect(await studentPortal.getMyWorkoutVersion(alunoA, versionId)).not.toBeNull();
    // A different clinic's aluno and an unlinked user get null.
    expect(await studentPortal.getMyWorkoutVersion(alunoB, versionId)).toBeNull();
    expect(await studentPortal.getMyWorkoutState(strangerA)).toBeNull();
  });
});

/**
 * Publishing is not saving: it numbers a version, freezes it into the histórico
 * and pings the aluno. An untouched draft must therefore close without doing any
 * of that — on its own student, so the counts above stay put.
 */
describe("publishing a workout draft that changed nothing", () => {
  let studentC: string;

  beforeAll(async () => {
    const [row] = await db
      .insert(schema.student)
      .values({
        clinicId: coachA.clinicId,
        firstName: "Carla",
        lastName: "Dias",
        email: "carla@example.com",
      })
      .returning({ id: schema.student.id });
    studentC = row.id;
    await studentWorkouts.lifecycle.createBlankDraft(coachA, studentC, "Hipertrofia");
    await studentWorkouts.lifecycle.publishDraft(coachA, studentC, wk("Hipertrofia"));
  });

  it("closes the draft and leaves the published version standing", async () => {
    expect((await studentWorkouts.lifecycle.editActive(coachA, studentC)).ok).toBe(true);
    const res = await studentWorkouts.lifecycle.publishDraft(
      coachA,
      studentC,
      wk("Hipertrofia"),
    );
    expect(res).toMatchObject({ ok: true, version: 1, unchanged: true });

    const state = await studentWorkouts.lifecycle.getState(coachA, studentC);
    expect(state!.current!.version).toBe(1);
    // The draft is gone, so the coach can edit again without "has_draft".
    expect(state!.draft).toBeNull();
    // And the histórico has no identical twin.
    const h = state!.history.find((w) => w.prescriptionId === state!.current!.prescriptionId)!;
    expect(h.versions).toHaveLength(1);
  });

  it("publishes when the prescription actually changed", async () => {
    expect((await studentWorkouts.lifecycle.editActive(coachA, studentC)).ok).toBe(true);
    const changed = wk("Hipertrofia");
    changed.sessions[0].exercises[0].sets = 5;
    const res = await studentWorkouts.lifecycle.publishDraft(coachA, studentC, changed);
    expect(res).toMatchObject({ ok: true, version: 2, unchanged: false });

    const state = await studentWorkouts.lifecycle.getState(coachA, studentC);
    expect(state!.current!.version).toBe(2);
  });
});
