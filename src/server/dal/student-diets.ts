import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";

import { schema } from "@/db";
import type { DietFoodSubstituteDto } from "@/lib/diets";
import { dietChanged } from "@/lib/plan-changes";
import type { TenantContext } from "@/server/tenant";
import {
  EMPTY_STRUCTURE,
  type DietStructure,
  type DietTree,
  type StructFoodRef,
  type StudentDietStateDto,
  type StudentDietVersionDto,
  type TreeFoodLine,
  type TreeMacros,
} from "@/lib/student-diets";
import { createDiet, getDiet, type DietWriteInput } from "./diets";
import { createPrescriptionLifecycle } from "./prescription-lifecycle";

/**
 * Student-diet DAL. Every read and write is scoped by `ctx.clinicId` (+ the
 * `studentId`). A version stores only the **prescription structure** (food +
 * quantity refs); nutrition and catalog substitutions are derived live from the
 * catalog on read (`hydrateStructure`), so a coach's catalog correction reaches
 * every student without a re-publish. Publishing numbers a version (1..N); the
 * first publish of a new diet archives the student's previous one.
 *
 * At most one draft version exists per student at a time (across all their
 * diets), so the Dieta tab is always in exactly one of: draft / current / empty.
 */

/* -------------------------------------------------------------------------- */
/*  Structure → live tree hydration (from the current catalog)                 */
/* -------------------------------------------------------------------------- */

type FoodRow = {
  id: string;
  description: string;
  code: string | null;
  clinicId: string | null;
  energyKcal: number | null;
  protein: number | null;
  carbohydrate: number | null;
  fat: number | null;
};

function scale(value: number | null, grams: number): number | null {
  if (value === null || value === undefined) return null;
  return (value * grams) / 100;
}

function per100Of(f: FoodRow): TreeMacros {
  return {
    energyKcal: f.energyKcal,
    protein: f.protein,
    carbohydrate: f.carbohydrate,
    fat: f.fat,
  };
}

function macrosFor(f: FoodRow, grams: number): TreeMacros {
  return {
    energyKcal: scale(f.energyKcal, grams),
    protein: scale(f.protein, grams),
    carbohydrate: scale(f.carbohydrate, grams),
    fat: scale(f.fat, grams),
  };
}

function addMacro(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null;
  return (a ?? 0) + (b ?? 0);
}

function sumMacros(list: TreeMacros[]): TreeMacros {
  return list.reduce<TreeMacros>(
    (acc, m) => ({
      energyKcal: addMacro(acc.energyKcal, m.energyKcal),
      protein: addMacro(acc.protein, m.protein),
      carbohydrate: addMacro(acc.carbohydrate, m.carbohydrate),
      fat: addMacro(acc.fat, m.fat),
    }),
    { energyKcal: null, protein: null, carbohydrate: null, fat: null },
  );
}

function lineFrom(
  f: FoodRow,
  grams: number,
  measureLabel: string | null | undefined,
  measureGrams: number | null | undefined,
): TreeFoodLine {
  return {
    foodId: f.id,
    description: f.description,
    code: f.code,
    origin: f.clinicId === null ? "base" : "clinic",
    grams,
    measureLabel: measureLabel ?? null,
    measureGrams: measureGrams ?? null,
    per100: per100Of(f),
    macros: macrosFor(f, grams),
  };
}

/** Every distinct foodId referenced by a structure (item foods only). */
function referencedFoodIds(structure: DietStructure): string[] {
  const ids = new Set<string>();
  for (const meal of structure.meals) {
    for (const item of meal.items) ids.add(item.foodId);
  }
  return [...ids];
}

/**
 * The persisted structure for a write payload — **food + quantity only**. Any
 * per-item equivalences the builder may carry are dropped: a student diet stores
 * just the prescription, and swaps are the food's catalog substitutes, live.
 */
function toStructure(input: Pick<DietWriteInput, "meals">): DietStructure {
  return {
    meals: input.meals.map((m) => ({
      name: m.name,
      time: m.time,
      items: m.items.map((it) => ({
        foodId: it.foodId,
        grams: it.grams,
        measureLabel: it.measureLabel ?? null,
        measureGrams: it.measureGrams ?? null,
      })),
    })),
  };
}

/** Loads the given foods scoped to what this clinic can see (base + own). */
async function selectFoods(
  ctx: TenantContext,
  ids: string[],
): Promise<Map<string, FoodRow>> {
  if (ids.length === 0) return new Map();
  const rows = await ctx.db
    .select({
      id: schema.food.id,
      description: schema.food.description,
      code: schema.food.code,
      clinicId: schema.food.clinicId,
      energyKcal: schema.food.energyKcal,
      protein: schema.food.protein,
      carbohydrate: schema.food.carbohydrate,
      fat: schema.food.fat,
    })
    .from(schema.food)
    .where(
      and(
        inArray(schema.food.id, ids),
        or(isNull(schema.food.clinicId), eq(schema.food.clinicId, ctx.clinicId)),
      ),
    );
  return new Map(rows.map((r) => [r.id, r]));
}

/**
 * The write-time `invalid_food` guard: every referenced food must be visible to
 * the clinic (base or own), so a structure can never point at another clinic's
 * data or a non-existent id.
 */
async function allFoodsVisible(
  ctx: TenantContext,
  structure: DietStructure,
): Promise<boolean> {
  const ids = referencedFoodIds(structure);
  const map = await selectFoods(ctx, ids);
  return map.size === ids.length;
}

const NULL_MACROS: TreeMacros = {
  energyKcal: null,
  protein: null,
  carbohydrate: null,
  fat: null,
};

/** A placeholder line for a ref whose food is no longer visible (hard-deleted). */
function missingLine(ref: StructFoodRef): TreeFoodLine {
  return {
    foodId: ref.foodId,
    description: "Alimento indisponível",
    code: null,
    origin: "base",
    grams: ref.grams,
    measureLabel: ref.measureLabel ?? null,
    measureGrams: ref.measureGrams ?? null,
    per100: NULL_MACROS,
    macros: NULL_MACROS,
  };
}

/**
 * Hydrates a stored **structure** into a read `DietTree` from the CURRENT
 * catalog: embeds each food's description + macros (scaled to the portion),
 * computes per-meal / diet totals, and attaches the food's live catalog
 * substitutes. Because it reads live, a coach's catalog correction (macros,
 * substitutions) reaches every student without a re-publish. A ref whose food is
 * no longer visible becomes an "Alimento indisponível" placeholder (null macros).
 */
export async function hydrateStructure(
  ctx: TenantContext,
  structure: DietStructure,
): Promise<DietTree> {
  const foods = await selectFoods(ctx, referencedFoodIds(structure));
  const itemFoodIds = [
    ...new Set(structure.meals.flatMap((m) => m.items.map((it) => it.foodId))),
  ];
  const catalogByFood = await loadCatalogSubstitutes(ctx, itemFoodIds);

  const lineFor = (ref: StructFoodRef): TreeFoodLine => {
    const f = foods.get(ref.foodId);
    return f
      ? lineFrom(f, ref.grams, ref.measureLabel, ref.measureGrams)
      : missingLine(ref);
  };

  const meals = structure.meals.map((m) => {
    const items = m.items.map((ref) => ({
      ...lineFor(ref),
      // Student diets store no per-item equivalences — swaps come live from the
      // food's catalog substitutes below.
      substitutes: [],
      foodSubstitutes: catalogByFood.get(ref.foodId) ?? [],
    }));
    return {
      name: m.name,
      time: m.time,
      totals: sumMacros(items.map((i) => i.macros)),
      items,
    };
  });
  return { totals: sumMacros(meals.map((m) => m.totals)), meals };
}

/**
 * The catalog substitutes (base + this clinic's) for a set of item foods, keyed
 * by the item foodId. `grams` is per 100 g of the item's food (as stored),
 * scaled to the portion at render time.
 */
async function loadCatalogSubstitutes(
  ctx: TenantContext,
  foodIds: string[],
): Promise<Map<string, DietFoodSubstituteDto[]>> {
  const byFood = new Map<string, DietFoodSubstituteDto[]>();
  if (foodIds.length === 0) return byFood;

  const rows = await ctx.db
    .select({
      foodId: schema.foodSubstitution.foodId,
      grams: schema.foodSubstitution.grams,
      subFoodId: schema.food.id,
      description: schema.food.description,
    })
    .from(schema.foodSubstitution)
    .innerJoin(
      schema.food,
      eq(schema.foodSubstitution.substituteFoodId, schema.food.id),
    )
    .where(
      and(
        inArray(schema.foodSubstitution.foodId, foodIds),
        or(
          isNull(schema.foodSubstitution.clinicId),
          eq(schema.foodSubstitution.clinicId, ctx.clinicId),
        ),
      ),
    )
    .orderBy(asc(schema.food.description));

  for (const r of rows) {
    const list = byFood.get(r.foodId) ?? [];
    list.push({ foodId: r.subFoodId, description: r.description, grams: r.grams });
    byFood.set(r.foodId, list);
  }
  return byFood;
}

/** Whether a structure has at least one food item (required to publish). */
function structureHasItems(structure: DietStructure): boolean {
  return structure.meals.some((m) => m.items.length > 0);
}

/** Rebuilds a `DietWriteInput` from a stored tree (for save-as-template). */
function treeToWriteInput(name: string, tree: DietTree): DietWriteInput {
  return {
    name,
    notes: null,
    meals: tree.meals.map((m) => ({
      name: m.name,
      time: m.time,
      items: m.items.map((it) => ({
        foodId: it.foodId,
        grams: it.grams,
        measureLabel: it.measureLabel,
        measureGrams: it.measureGrams,
        substitutes: it.substitutes.map((s) => ({
          foodId: s.foodId,
          grams: s.grams,
          measureLabel: s.measureLabel,
          measureGrams: s.measureGrams,
        })),
      })),
    })),
  };
}
type DietBody = { tree: DietStructure; notes: string | null };

type DietContent = { notes: string | null; tree: DietTree };

function bodyOf(input: Pick<DietWriteInput, "meals" | "notes">): DietBody {
  return { tree: toStructure(input), notes: input.notes };
}

const lifecycle = createPrescriptionLifecycle<
  DietBody,
  DietWriteInput,
  DietContent,
  StudentDietStateDto,
  StudentDietVersionDto
>({
  tables: {
    parent: schema.studentDiet,
    version: schema.studentDietVersion,
    parentId: schema.studentDietVersion.studentDietId,
  },
  blank: { tree: EMPTY_STRUCTURE, notes: null },
  body: bodyOf,
  bodyOf: (v) => ({ tree: v.tree, notes: v.notes }),
  hasItems: (body) => structureHasItems(body.tree),
  allVisible: (ctx, body) => allFoodsVisible(ctx, body.tree),
  changed: dietChanged,
  async template(ctx, templateId) {
    const detail = await getDiet(ctx, templateId);
    return detail ? { name: detail.name, body: bodyOf(detail) } : null;
  },
  async saveAsTemplate(ctx, name, content) {
    const res = await createDiet(ctx, treeToWriteInput(name, content.tree));
    return res.ok ? res.id : null;
  },
  hydrate: (ctx, bodies) =>
    Promise.all(
      bodies.map(async (b) => ({ notes: b.notes, tree: await hydrateStructure(ctx, b.tree) })),
    ),
  newParent: ({ clinicId, studentId, name, sourceId }) => ({
    clinicId,
    studentId,
    name,
    sourceDietId: sourceId,
    status: "draft",
  }),
  newVersion: (parentId, body) => ({ studentDietId: parentId, status: "draft", ...body }),
  presentState: ({ activeId, current, draft, history }) => ({
    activeDietId: activeId,
    current: current && {
      dietId: current.prescriptionId,
      dietName: current.name,
      version: current.version,
      publishedAt: current.publishedAt,
      ...current.content,
    },
    draft: draft && {
      dietId: draft.prescriptionId,
      dietName: draft.name,
      versionId: draft.versionId,
      isNewDiet: draft.isNew,
      ...draft.content,
    },
    history: history.map((h) => ({
      dietId: h.prescriptionId,
      dietName: h.name,
      status: h.status,
      versions: h.versions,
    })),
  }),
  presentVersion: (v) => ({
    dietId: v.prescriptionId,
    dietName: v.name,
    version: v.version,
    publishedAt: v.publishedAt,
    ...v.content,
  }),
});

export const {
  getState: getStudentDietState,
  getVersion: getStudentDietVersion,
  createBlankDraft,
  createFromTemplate,
  editActive,
  saveDraft,
  publishDraft,
  discardDraft,
  saveAsTemplate,
  deleteVersion: deleteStudentDietVersion,
} = lifecycle;
