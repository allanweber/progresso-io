import {
  makePrescriptionCreateActionSchema,
  type PrescriptionDraftDto,
  type PrescriptionPublishedDto,
  type PrescriptionStateDto,
} from "@/lib/prescriptions";
import { z } from "@/lib/validation";
import { type WorkoutReps, type WorkoutSessionDto } from "@/lib/workouts";
import { type WorkoutTechnique } from "@/lib/workout-techniques";

/**
 * Client-safe domain for a student's workout (treino do aluno). Unlike the
 * reusable template `workout`, a student's workout is **versioned**: a coach
 * builds a draft (invisible to the aluno) and **publishes** it, numbering a new
 * version each time.
 *
 * Following the diet model, a version stores only the **prescription structure**
 * (`WorkoutStructure`) — references, not a snapshot: which exercise + sets/reps/
 * load/rest/technique/grouping, plus any per-item custom substitutes. On every
 * read the DAL hydrates it against the current catalog (`hydrateStructure`), so
 * a coach's catalog correction (an exercise's images, instructions, or library
 * substitutes) reaches every student with no re-publish. The hydrated result is
 * a `WorkoutSessionDto[]` tree the read views render.
 *
 * Note the one deliberate difference from diets: a workout item **does** carry
 * per-item custom substitutes (cadastrados no treino), so the structure stores
 * them; library substitutes are still derived live on read.
 */

/* -------------------------------------------------------------------------- */
/*  Stored JSON structure (references only — presentation is derived live)     */
/* -------------------------------------------------------------------------- */

/** A custom substitute stored on a workout item: a catalog exercise + note. */
export type StructCustomSubstitute = {
  exerciseId: string;
  note: string | null;
};

/**
 * A stored exercise item — the **prescription** only: which exercise, how much
 * (sets/reps/load/rest), the optional advanced technique + grouping, and the
 * coach's custom substitutes. The exercise's name, images, instructions,
 * muscles and library substitutes are derived live from the catalog on read.
 */
export type StructExerciseRef = {
  exerciseId: string;
  sets: number;
  reps: WorkoutReps;
  load: string | null;
  rest: number;
  /** A short free-text observation for this exercise, or null. */
  note: string | null;
  technique: WorkoutTechnique | null;
  groupId: string | null;
  customSubstitutes: StructCustomSubstitute[];
};

/** A stored session (ficha): name + its ordered item refs. */
export type StructSession = {
  name: string;
  items: StructExerciseRef[];
};

/**
 * What a version persists — the prescription structure: sessions of exercise
 * refs, nothing about presentation. The read tree (`WorkoutSessionDto[]`) is
 * produced by hydrating this against the current catalog in the DAL.
 */
export type WorkoutStructure = { sessions: StructSession[] };

/** An empty structure (a brand-new blank draft). */
export const EMPTY_STRUCTURE: WorkoutStructure = { sessions: [] };

/* -------------------------------------------------------------------------- */
/*  Read DTOs                                                                  */
/* -------------------------------------------------------------------------- */

export type WorkoutContent = {
  notes: string | null;
  cardio: string | null;
  sessions: WorkoutSessionDto[];
};

export type StudentWorkoutDraftDto = PrescriptionDraftDto<WorkoutContent>;
export type StudentWorkoutPublishedDto = PrescriptionPublishedDto<WorkoutContent>;
export type StudentWorkoutStateDto = PrescriptionStateDto<WorkoutContent>;

/* -------------------------------------------------------------------------- */
/*  Input schemas (zod — validated at the API before the DAL)                  */
/* -------------------------------------------------------------------------- */

const nameSchema = z
  .string()
  .trim()
  .min(1, "Informe o nome do treino.")
  .max(120, "Nome muito longo.");

export const studentWorkoutCreateActionSchema =
  makePrescriptionCreateActionSchema(nameSchema);
