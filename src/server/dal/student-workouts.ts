import { and, eq, inArray, isNull, or } from "drizzle-orm";

import { schema } from "@/db";
import {
  EMPTY_STRUCTURE,
  type StudentWorkoutStateDto,
  type StudentWorkoutVersionDto,
  type WorkoutStructure,
} from "@/lib/student-workouts";
import type { OpenGymExportResponse } from "@/lib/opengym-plan";
import { workoutChanged } from "@/lib/plan-changes";
import type { WorkoutSessionDto } from "@/lib/workouts";
import type { TenantContext } from "@/server/tenant";
import { createPrescriptionLifecycle } from "./prescription-lifecycle";
import {
  buildExerciseDto,
  exportToOpenGym,
  loadExerciseCatalog,
  type ExerciseCatalog,
} from "./workout-hydrate";
import {
  createWorkout,
  detailToWriteInput,
  getWorkout,
  type WorkoutWriteInput,
} from "./workouts";

/**
 * Student-workout DAL. Every read and write is scoped by `ctx.clinicId` (+ the
 * `studentId`). A version stores only the **prescription structure** (exercise
 * refs + sets/reps/load/rest/technique + custom substitutes); the exercise
 * presentation and library substitutes are derived live from the catalog on read
 * (`hydrateStructure`), so a coach's catalog correction reaches every student
 * without a re-publish. Publishing numbers a version (1..N); the first publish of
 * a new workout archives the student's previous one.
 *
 * At most one draft version exists per student at a time, so the Treino tab is
 * always in exactly one of: draft / current / empty.
 */

/* -------------------------------------------------------------------------- */
/*  Structure ⇄ write input                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The persisted structure for a write payload. Unlike diets, a workout item
 * keeps its **custom substitutes** (cadastrados no treino); library substitutes
 * are still derived live on read, never stored.
 */
function toStructure(input: WorkoutWriteInput): WorkoutStructure {
  return {
    sessions: input.sessions.map((s) => ({
      name: s.name,
      items: s.exercises.map((x) => ({
        exerciseId: x.exerciseId,
        sets: x.sets,
        reps: x.reps,
        load: x.load,
        rest: x.rest,
        note: x.note,
        technique: x.technique,
        groupId: x.groupId,
        customSubstitutes: x.customSubstitutes.map((cs) => ({
          exerciseId: cs.exerciseId,
          note: cs.note,
        })),
      })),
    })),
  };
}

/** Every distinct exercise id a structure references (items + custom subs). */
function referencedExerciseIds(structure: WorkoutStructure): string[] {
  const ids = new Set<string>();
  for (const s of structure.sessions) {
    for (const it of s.items) {
      ids.add(it.exerciseId);
      for (const cs of it.customSubstitutes) ids.add(cs.exerciseId);
    }
  }
  return [...ids];
}

/** Hydrates a structure into a session tree using a preloaded catalog (no I/O). */
function hydrateWith(
  structure: WorkoutStructure,
  catalog: Map<string, ExerciseCatalog>,
): WorkoutSessionDto[] {
  return structure.sessions.map((s, si) => ({
    id: `s${si}`,
    name: s.name,
    position: si,
    exercises: s.items.map((it, ei) =>
      buildExerciseDto(
        {
          id: `s${si}e${ei}`,
          exerciseId: it.exerciseId,
          sets: it.sets,
          reps: it.reps,
          load: it.load,
          rest: it.rest,
          note: it.note ?? null,
          technique: it.technique,
          groupId: it.groupId,
          customSubstitutes: it.customSubstitutes,
        },
        catalog,
      ),
    ),
  }));
}

/** Loads the catalog for several structures at once — one joined query total. */
async function loadCatalogFor(
  ctx: TenantContext,
  structures: WorkoutStructure[],
): Promise<Map<string, ExerciseCatalog>> {
  const ids = new Set<string>();
  for (const st of structures) {
    for (const id of referencedExerciseIds(st)) ids.add(id);
  }
  return loadExerciseCatalog(ctx, [...ids]);
}

/**
 * Hydrates ONE stored structure into a read tree from the CURRENT catalog: the
 * exercise's live name, images, instructions, muscles and its library
 * substitutes (merged with the item's custom ones). A ref whose exercise is no
 * longer visible becomes an "Exercício indisponível" placeholder. One joined
 * query does the whole hydration.
 */
export async function hydrateStructure(
  ctx: TenantContext,
  structure: WorkoutStructure,
): Promise<WorkoutSessionDto[]> {
  const catalog = await loadCatalogFor(ctx, [structure]);
  return hydrateWith(structure, catalog);
}

/* -------------------------------------------------------------------------- */
/*  Write guards                                                               */
/* -------------------------------------------------------------------------- */

/** The write-time `invalid_exercise` guard: every referenced exercise visible. */
async function allExercisesVisible(
  ctx: TenantContext,
  structure: WorkoutStructure,
): Promise<boolean> {
  const ids = referencedExerciseIds(structure);
  if (ids.length === 0) return true;
  const rows = await ctx.db
    .select({ id: schema.exercise.id })
    .from(schema.exercise)
    .where(
      and(
        inArray(schema.exercise.id, ids),
        or(
          isNull(schema.exercise.clinicId),
          eq(schema.exercise.clinicId, ctx.clinicId),
        ),
      ),
    );
  return rows.length === ids.length;
}

/** Whether a structure has at least one exercise item (required to publish). */
function structureHasItems(structure: WorkoutStructure): boolean {
  return structure.sessions.some((s) => s.items.length > 0);
}

type WorkoutBody = { tree: WorkoutStructure; notes: string | null; cardio: string | null };

type WorkoutContent = { notes: string | null; cardio: string | null; sessions: WorkoutSessionDto[] };

function bodyOf(input: WorkoutWriteInput): WorkoutBody {
  return { tree: toStructure(input), notes: input.notes, cardio: input.cardio ?? null };
}

const lifecycle = createPrescriptionLifecycle<
  WorkoutBody,
  WorkoutWriteInput,
  WorkoutContent,
  StudentWorkoutStateDto,
  StudentWorkoutVersionDto
>({
  tables: {
    parent: schema.studentWorkout,
    version: schema.studentWorkoutVersion,
    parentId: schema.studentWorkoutVersion.studentWorkoutId,
  },
  blank: { tree: EMPTY_STRUCTURE, notes: null, cardio: null },
  body: bodyOf,
  bodyOf: (v) => ({ tree: v.tree, notes: v.notes, cardio: v.cardio }),
  hasItems: (body) => structureHasItems(body.tree),
  allVisible: (ctx, body) => allExercisesVisible(ctx, body.tree),
  changed: workoutChanged,
  async template(ctx, templateId) {
    const detail = await getWorkout(ctx, templateId);
    if (!detail) return null;
    return {
      name: detail.name,
      body: bodyOf(detailToWriteInput(detail.name, detail.notes, detail.cardio, detail.sessions)),
    };
  },
  async saveAsTemplate(ctx, name, content) {
    const res = await createWorkout(
      ctx,
      detailToWriteInput(name, content.notes, content.cardio, content.sessions),
    );
    return res.ok ? res.id : null;
  },
  async hydrate(ctx, bodies) {
    const catalog = await loadCatalogFor(
      ctx,
      bodies.map((b) => b.tree),
    );
    return bodies.map((b) => ({
      notes: b.notes,
      cardio: b.cardio,
      sessions: hydrateWith(b.tree, catalog),
    }));
  },
  newParent: ({ clinicId, studentId, name, sourceId }) => ({
    clinicId,
    studentId,
    name,
    sourceWorkoutId: sourceId,
    status: "draft",
  }),
  newVersion: (parentId, body) => ({ studentWorkoutId: parentId, status: "draft", ...body }),
  presentState: ({ activeId, current, draft, history }) => ({
    activeWorkoutId: activeId,
    current: current && {
      workoutId: current.prescriptionId,
      workoutName: current.name,
      versionId: current.versionId,
      version: current.version,
      publishedAt: current.publishedAt,
      ...current.content,
    },
    draft: draft && {
      workoutId: draft.prescriptionId,
      workoutName: draft.name,
      versionId: draft.versionId,
      isNewWorkout: draft.isNew,
      ...draft.content,
    },
    history: history.map((h) => ({
      workoutId: h.prescriptionId,
      workoutName: h.name,
      status: h.status,
      versions: h.versions,
    })),
  }),
  presentVersion: (v) => ({
    workoutId: v.prescriptionId,
    workoutName: v.name,
    version: v.version,
    publishedAt: v.publishedAt,
    ...v.content,
  }),
});

export const {
  getState: getStudentWorkoutState,
  getVersion: getStudentWorkoutVersion,
  createBlankDraft,
  createFromTemplate,
  editActive,
  saveDraft,
  publishDraft,
  discardDraft,
  saveAsTemplate,
  deleteVersion: deleteStudentWorkoutVersion,
} = lifecycle;

export async function exportOpenGymPlan(
  ctx: TenantContext,
  studentId: string,
  versionId: string,
  now: Date = new Date(),
): Promise<OpenGymExportResponse | null> {
  const version = await getStudentWorkoutVersion(ctx, studentId, versionId);
  if (!version) return null;
  return exportToOpenGym(
    ctx,
    {
      name: version.workoutName,
      notes: version.notes,
      cardio: version.cardio,
      sessions: version.sessions,
    },
    now,
  );
}
