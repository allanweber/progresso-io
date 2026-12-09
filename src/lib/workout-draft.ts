import { CATEGORY_LABELS, type ExerciseCategory } from "@/lib/exercises";
import { z } from "@/lib/validation";
import { WORKOUT_TECHNIQUES, type WorkoutTechnique } from "@/lib/workout-techniques";
import {
  ownSubstitutes,
  workoutFormSchema,
  type WorkoutReps,
  type WorkoutFormValues,
  type WorkoutSource,
} from "@/lib/workouts";

export type CustomSubDraft = {
  key: string;
  exerciseId: string;
  name: string;
  code: string | null;
  thumbnail: string | null;
  note: string;
};

export type PrescriptionDraft = {
  sets: number;
  reps: WorkoutReps;
  load: string;
  rest: number;
  technique: WorkoutTechnique | null;
  note: string;
  customSubstitutes: CustomSubDraft[];
};

export type PrescriptionDefaults = { sets: number; rest: number };

export type ExerciseDraft = PrescriptionDraft & {
  key: string;
  exerciseId: string;
  name: string;
  code: string | null;
  category: string;
  thumbnail: string | null;
  linked: boolean;
};

export type SessionDraft = {
  key: string;
  name: string;
  exercises: ExerciseDraft[];
  defaults: PrescriptionDefaults | null;
};

export type WorkoutShell = { name: string; notes: string; cardio: string };

export type WorkoutDraft = WorkoutShell & { sessions: SessionDraft[] };

export type DraftCheck =
  | { ok: true; payload: WorkoutFormValues }
  | { ok: false; reason: "unnamed_sessions"; keys: string[] }
  | { ok: false; reason: "invalid" };

const newKey = () => crypto.randomUUID();

export function newPrescription(defaults?: PrescriptionDefaults | null): PrescriptionDraft {
  return {
    sets: defaults?.sets ?? 3,
    reps: { kind: "range", values: [10, 12] },
    load: "",
    rest: defaults?.rest ?? 90,
    technique: null,
    note: "",
    customSubstitutes: [],
  };
}

export function inferDefaults(
  exercises: { sets: number; rest: number }[],
): PrescriptionDefaults | null {
  const tally = new Map<string, { value: PrescriptionDefaults; count: number }>();
  for (const x of exercises) {
    const key = `${x.sets}:${x.rest}`;
    const entry = tally.get(key) ?? { value: { sets: x.sets, rest: x.rest }, count: 0 };
    entry.count += 1;
    tally.set(key, entry);
  }
  let best: { value: PrescriptionDefaults; count: number } | null = null;
  for (const entry of tally.values()) {
    if (!best || entry.count > best.count) best = entry;
  }
  return best?.value ?? null;
}

export function emptyDraft(): WorkoutDraft {
  return { name: "", notes: "", cardio: "", sessions: [] };
}

export function newSession(): SessionDraft {
  return { key: newKey(), name: "", exercises: [], defaults: null };
}

export function newExerciseDraft(
  picked: {
    id: string;
    name: string;
    code: string | null;
    category: ExerciseCategory;
    image: string | null;
  },
  prescription: PrescriptionDraft,
): ExerciseDraft {
  return {
    ...prescription,
    key: newKey(),
    exerciseId: picked.id,
    name: picked.name,
    code: picked.code,
    category: CATEGORY_LABELS[picked.category],
    thumbnail: picked.image,
    linked: false,
  };
}

export function fromDetail(workout: WorkoutSource): WorkoutDraft {
  return {
    name: workout.name,
    notes: workout.notes ?? "",
    cardio: workout.cardio ?? "",
    sessions: workout.sessions.map((s) => ({
      key: newKey(),
      name: s.name,
      defaults: inferDefaults(s.exercises),
      exercises: s.exercises.map((x, i) => ({
        key: newKey(),
        linked: i > 0 && x.groupId !== null && x.groupId === s.exercises[i - 1].groupId,
        exerciseId: x.exerciseId,
        name: x.name,
        code: x.code,
        category: x.category ? CATEGORY_LABELS[x.category] : "",
        thumbnail: x.image,
        sets: x.sets,
        reps: x.reps,
        load: x.load ?? "",
        rest: x.rest,
        technique: x.technique,
        note: x.note ?? "",
        customSubstitutes: ownSubstitutes(x.substitutes).map((sub) => ({
          key: newKey(),
          exerciseId: sub.exerciseId,
          name: sub.name,
          code: sub.code,
          thumbnail: sub.image,
          note: sub.note ?? "",
        })),
      })),
    })),
  };
}

export function validateDraft(draft: WorkoutDraft): DraftCheck {
  const unnamed = draft.sessions.filter((s) => !s.name.trim()).map((s) => s.key);
  if (unnamed.length > 0) return { ok: false, reason: "unnamed_sessions", keys: unnamed };
  const parsed = workoutFormSchema.safeParse({
    name: draft.name,
    notes: draft.notes,
    cardio: draft.cardio,
    sessions: draft.sessions.map((s) => {
      const groupIds = supersetGroupIds(s.exercises, newKey);
      return {
        name: s.name,
        exercises: s.exercises.map((x, i) => ({
          exerciseId: x.exerciseId,
          sets: x.sets,
          reps: x.reps,
          load: x.load,
          rest: x.rest,
          technique: x.technique,
          note: x.note,
          groupId: groupIds[i],
          customSubstitutes: x.customSubstitutes.map((cs) => ({
            exerciseId: cs.exerciseId,
            note: cs.note,
          })),
        })),
      };
    }),
  });
  return parsed.success ? { ok: true, payload: parsed.data } : { ok: false, reason: "invalid" };
}

export function supersetGroupIds<T extends { linked: boolean }>(
  exercises: T[],
  newId: () => string,
): (string | null)[] {
  const ids: (string | null)[] = [];
  exercises.forEach((ex, i) => {
    const next = exercises[i + 1];
    if (i > 0 && ex.linked) ids.push(ids[i - 1]);
    else ids.push(next?.linked ? newId() : null);
  });
  return ids;
}

export type GroupMark = { position: number; total: number; above: string | null };

export function groupMarks(exercises: ExerciseDraft[]): (GroupMark | null)[] {
  let n = 0;
  const ids = supersetGroupIds(exercises, () => `g${n++}`);
  return ids.map((id, i) => {
    if (!id) return null;
    const first = ids.indexOf(id);
    return {
      position: i - first + 1,
      total: ids.lastIndexOf(id) - first + 1,
      above: i > first ? exercises[i - 1].name : null,
    };
  });
}

export function detachExercise<T extends { linked: boolean }>(exercises: T[], index: number): T[] {
  const removed = exercises[index];
  const keepLink = index > 0 && removed.linked;
  return exercises
    .filter((_, i) => i !== index)
    .map((ex, i) => (i === index && ex.linked && !keepLink ? { ...ex, linked: false } : ex));
}

export function moveExercise<T extends { linked: boolean }>(
  exercises: T[],
  from: number,
  to: number,
): T[] {
  const next = detachExercise(exercises, from);
  next.splice(to, 0, { ...exercises[from], linked: false });
  return next;
}

const storedRepsSchema: z.ZodType<WorkoutReps> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fixed"), value: z.number() }),
  z.object({ kind: z.literal("range"), values: z.array(z.number()) }),
  z.object({ kind: z.literal("pyramid"), values: z.array(z.number()) }),
  z.object({ kind: z.literal("duration"), seconds: z.number() }),
  z.object({ kind: z.literal("failure") }),
]);

const storedDraftSchema: z.ZodType<WorkoutDraft> = z.object({
  name: z.string().default(""),
  notes: z.string().default(""),
  cardio: z.string().default(""),
  sessions: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      defaults: z.object({ sets: z.number(), rest: z.number() }).nullable().default(null),
      exercises: z.array(
        z.object({
          key: z.string(),
          exerciseId: z.string(),
          name: z.string(),
          code: z.string().nullable(),
          category: z.string(),
          thumbnail: z.string().nullable(),
          linked: z.boolean(),
          sets: z.number(),
          reps: storedRepsSchema,
          load: z.string().default(""),
          rest: z.number(),
          technique: z.enum(WORKOUT_TECHNIQUES).nullable().default(null),
          note: z.string().default(""),
          customSubstitutes: z
            .array(
              z.object({
                key: z.string(),
                exerciseId: z.string(),
                name: z.string(),
                code: z.string().nullable(),
                thumbnail: z.string().nullable(),
                note: z.string().default(""),
              }),
            )
            .default([]),
        }),
      ),
    }),
  ),
});

export function loadStoredDraft(storageKey: string): WorkoutDraft | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = storedDraftSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function storeDraft(storageKey: string, draft: WorkoutDraft) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(draft));
  } catch {}
}

export function forgetStoredDraft(storageKey: string) {
  try {
    localStorage.removeItem(storageKey);
  } catch {}
}
