import {
  makePrescriptionCreateActionSchema,
  type PrescriptionDraftDto,
  type PrescriptionPublishedDto,
  type PrescriptionStateDto,
} from "@/lib/prescriptions";
import { z } from "@/lib/validation";
import {
  type DietDetailDto,
  type DietFoodSubstituteDto,
  type DietMacrosDto,
  type DietMealDto,
  type DietOrigin,
} from "@/lib/diets";

/**
 * Client-safe domain for a student's diet (dieta do aluno). Unlike the reusable
 * template `diet`, a student's diet is **versioned and snapshotted**: each
 * published version stores the whole meal tree as a self-contained JSON document
 * (`DietTree`) with the food description + per-100 g macros embedded and the
 * kcal/macros already computed. So a published version never changes when a base
 * food is later edited or archived — the history is immutable.
 *
 * The tree is always built on the **server** from the food catalog (see the DAL),
 * never trusted from the client: the client sends the same `foodId`+`grams`
 * payload the template builder emits, and the DAL embeds the snapshot.
 */

/* -------------------------------------------------------------------------- */
/*  Stored JSON tree (embedded snapshot + computed macros)                     */
/* -------------------------------------------------------------------------- */

/** Macros of a food line or a summed total (any field null if unmeasured). */
export type TreeMacros = DietMacrosDto;

/** A food line inside the tree — the food is embedded, macros pre-computed. */
export type TreeFoodLine = {
  foodId: string;
  description: string;
  code: string | null;
  origin: DietOrigin;
  grams: number;
  /** How the quantity was entered (medida caseira), or null for plain grams. */
  measureLabel: string | null;
  /** Grams of one of that measure (so a count = grams / measureGrams). */
  measureGrams: number | null;
  /** The food's macros per 100 g (kept so the builder can rescale on edit). */
  per100: TreeMacros;
  /** The macros already scaled to `grams` (what the read view displays). */
  macros: TreeMacros;
};

/**
 * A meal item in the **read** view: a food line, its coach-defined equivalences,
 * and the food's **catalog** substitutes (base + clinic). Both the macros and
 * `foodSubstitutes` are **derived live** from the catalog when the version's
 * stored structure is hydrated — nothing here is persisted. `foodSubstitutes`
 * `grams` is per 100 g of the item's food (scaled to the portion at render),
 * matching the template `DietFoodSubstitute`.
 */
export type TreeItem = TreeFoodLine & {
  substitutes: TreeFoodLine[];
  foodSubstitutes?: DietFoodSubstituteDto[];
};

/** A meal within the tree, with its summed totals. */
export type TreeMeal = {
  name: string;
  time: string | null;
  totals: TreeMacros;
  items: TreeItem[];
};

/** The whole meal tree of one diet version, self-contained. */
export type DietTree = {
  totals: TreeMacros;
  meals: TreeMeal[];
};

/** An empty tree — what an empty structure hydrates to (a blank draft). */
export const EMPTY_TREE: DietTree = {
  totals: { energyKcal: null, protein: null, carbohydrate: null, fat: null },
  meals: [],
};

/* -------------------------------------------------------------------------- */
/*  Stored structure (references only — nutrition is derived live on read)     */
/* -------------------------------------------------------------------------- */

/**
 * A stored meal item — **only the food and the quantity**: which food, how much,
 * and how the quantity was entered (medida caseira). Everything else (macros,
 * description, and the available **substitutions**) is derived live from the
 * catalog on read, so a coach's catalog correction reaches every student without
 * a re-publish. Substitutions are never stored on the diet.
 */
export type StructFoodRef = {
  foodId: string;
  grams: number;
  measureLabel?: string | null;
  measureGrams?: number | null;
};

/** A stored meal: name/time + its item refs. */
export type StructMeal = {
  name: string;
  time: string | null;
  items: StructFoodRef[];
};

/**
 * What a version persists — the **prescription structure**: meals of
 * food+quantity refs, nothing more. The read DTOs (`DietTree`) are produced by
 * hydrating this against the current catalog in the DAL.
 */
export type DietStructure = { meals: StructMeal[] };

/** An empty structure (a brand-new blank draft). */
export const EMPTY_STRUCTURE: DietStructure = { meals: [] };

/* -------------------------------------------------------------------------- */
/*  Read DTOs                                                                  */
/* -------------------------------------------------------------------------- */

export type DietContent = { notes: string | null; tree: DietTree };

export type StudentDietDraftDto = PrescriptionDraftDto<DietContent>;
export type StudentDietPublishedDto = PrescriptionPublishedDto<DietContent>;
export type StudentDietStateDto = PrescriptionStateDto<DietContent>;

/* -------------------------------------------------------------------------- */
/*  Input schemas (zod — validated at the API before the DAL)                  */
/* -------------------------------------------------------------------------- */

const nameSchema = z
  .string()
  .trim()
  .min(1, "Informe o nome da dieta.")
  .max(120, "Nome muito longo.");

export const studentDietCreateActionSchema =
  makePrescriptionCreateActionSchema(nameSchema);

/* -------------------------------------------------------------------------- */
/*  Pure tree → view mappers (client + server safe)                            */
/* -------------------------------------------------------------------------- */

/**
 * Maps a stored `DietTree` to the `DietMealDto[]` the read-only `DietMealsView`
 * already renders. Ids are synthesized from indices (the tree has no row ids),
 * and `foodSubstitutes` is the catalog swaps **frozen into the snapshot** at
 * publish (empty for versions published before that field existed).
 */
export function treeToMealDtos(tree: DietTree): DietMealDto[] {
  return tree.meals.map((meal, mi) => ({
    id: `m${mi}`,
    name: meal.name,
    time: meal.time,
    position: mi,
    totals: meal.totals,
    items: meal.items.map((it, ii) => ({
      id: `m${mi}i${ii}`,
      foodId: it.foodId,
      description: it.description,
      code: it.code,
      origin: it.origin,
      grams: it.grams,
      measureLabel: it.measureLabel,
      measureGrams: it.measureGrams,
      macros: it.macros,
      substitutes: it.substitutes.map((s, si) => ({
        id: `m${mi}i${ii}s${si}`,
        foodId: s.foodId,
        description: s.description,
        code: s.code,
        origin: s.origin,
        grams: s.grams,
        measureLabel: s.measureLabel,
        measureGrams: s.measureGrams,
        macros: s.macros,
      })),
      foodSubstitutes: it.foodSubstitutes ?? [],
    })),
  }));
}

/**
 * Maps a stored `DietTree` (+ name/notes) to the `DietDetailDto` the reusable
 * `DietBuilder` consumes as its initial data. `origin` is always "clinic" so the
 * builder treats it as editable.
 */
export function treeToDietDetail(
  dietId: string,
  name: string,
  notes: string | null,
  tree: DietTree,
): DietDetailDto {
  return {
    id: dietId,
    name,
    notes,
    origin: "clinic",
    archived: false,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    meals: treeToMealDtos(tree),
    totals: tree.totals,
  };
}
