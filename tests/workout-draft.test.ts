import { afterEach, describe, expect, it } from "vitest";

import {
  detachExercise,
  emptyDraft,
  forgetStoredDraft,
  fromDetail,
  inferDefaults,
  loadStoredDraft,
  moveExercise,
  newExerciseDraft,
  newPrescription,
  newSession,
  storeDraft,
  supersetGroupIds,
  validateDraft,
} from "@/lib/workout-draft";
import {
  detailToInput,
  type WorkoutExerciseDto,
  type WorkoutExerciseSubstituteDto,
  type WorkoutSource,
} from "@/lib/workouts";

const counter = () => {
  let n = 0;
  return () => `g${++n}`;
};
const ids = (linked: boolean[]) =>
  supersetGroupIds(linked.map((l) => ({ linked: l })), counter());

describe("supersetGroupIds", () => {
  it("joins an exercise with the one above it", () => {
    expect(ids([false, true])).toEqual(["g1", "g1"]);
  });

  it("keeps a super set growing while each next exercise is linked", () => {
    expect(ids([false, true, true, true])).toEqual(["g1", "g1", "g1", "g1"]);
  });

  it("leaves unlinked exercises out of any block", () => {
    expect(ids([false, false, true, false])).toEqual([null, "g1", "g1", null]);
  });

  it("starts a new block after an unlinked exercise", () => {
    expect(ids([false, true, false, true])).toEqual(["g1", "g1", "g2", "g2"]);
  });

  it("ignores a link on the first exercise, which has nothing above it", () => {
    expect(ids([true, false])).toEqual([null, null]);
    expect(ids([true, true])).toEqual(["g1", "g1"]);
  });
});

const rows = (linked: boolean[]) => linked.map((l, i) => ({ key: String.fromCharCode(65 + i), linked: l }));
const shape = (list: { key: string; linked: boolean }[]) =>
  list.map((x) => (x.linked ? `+${x.key}` : x.key)).join(" ");

describe("detachExercise", () => {
  it("keeps the block together when a middle member leaves", () => {
    expect(shape(detachExercise(rows([false, true, true]), 1))).toBe("A +C");
  });

  it("starts the rest of the block fresh when its first member leaves", () => {
    expect(shape(detachExercise(rows([false, true, true]), 0))).toBe("B +C");
  });

  it("does not join the next exercise to the one above an unlinked exercise", () => {
    expect(shape(detachExercise(rows([false, false, true]), 1))).toBe("A C");
  });
});

describe("moveExercise", () => {
  it("takes a dragged exercise out of its super set", () => {
    expect(shape(moveExercise(rows([false, true, true, false]), 1, 3))).toBe("A +C D B");
  });
});

const EXERCISE_A = "11111111-1111-4111-8111-111111111111";
const EXERCISE_B = "22222222-2222-4222-8222-222222222222";
const EXERCISE_C = "33333333-3333-4333-8333-333333333333";

function substitute(
  source: "library" | "custom",
  exerciseId: string,
  note: string | null,
): WorkoutExerciseSubstituteDto {
  return {
    exerciseId,
    name: "Substituto",
    code: null,
    origin: "base",
    instructions: [],
    mapPrimary: [],
    source,
    note,
    image: null,
    video: null,
    femaleImage: null,
    femaleVideo: null,
  };
}

function exercise(over: Partial<WorkoutExerciseDto>): WorkoutExerciseDto {
  return {
    id: "row",
    exerciseId: EXERCISE_A,
    name: "Supino",
    code: null,
    origin: "base",
    category: null,
    equipment: null,
    target: null,
    mapPrimary: [],
    mapSecondary: [],
    instructions: [],
    available: true,
    sets: 3,
    reps: { kind: "range", values: [10, 12] },
    load: null,
    rest: 90,
    note: null,
    technique: null,
    groupId: null,
    substitutes: [],
    image: null,
    video: null,
    femaleImage: null,
    femaleVideo: null,
    ...over,
  };
}

const source: WorkoutSource = {
  name: "Treino A",
  notes: null,
  cardio: "20 min",
  sessions: [
    {
      id: "s1",
      name: "Peito",
      position: 0,
      exercises: [
        exercise({ exerciseId: EXERCISE_A, groupId: "g1", load: "40 kg" }),
        exercise({ exerciseId: EXERCISE_B, groupId: "g1", rest: 0 }),
        exercise({
          exerciseId: EXERCISE_C,
          substitutes: [
            substitute("library", EXERCISE_A, null),
            substitute("custom", EXERCISE_B, "Sem banco"),
          ],
        }),
      ],
    },
  ],
};

describe("inferDefaults", () => {
  it("returns the most frequent pair of sets and rest", () => {
    expect(
      inferDefaults([
        { sets: 4, rest: 60 },
        { sets: 3, rest: 90 },
        { sets: 3, rest: 90 },
      ]),
    ).toEqual({ sets: 3, rest: 90 });
  });

  it("keeps the first pair when two pairs have the same count", () => {
    expect(
      inferDefaults([
        { sets: 4, rest: 60 },
        { sets: 3, rest: 90 },
        { sets: 3, rest: 90 },
        { sets: 4, rest: 60 },
      ]),
    ).toEqual({ sets: 4, rest: 60 });
  });

  it("returns null for a session with no exercises", () => {
    expect(inferDefaults([])).toBeNull();
  });
});

describe("emptyDraft", () => {
  it("has no name, no text, and no sessions", () => {
    expect(emptyDraft()).toEqual({ name: "", notes: "", cardio: "", sessions: [] });
  });
});

describe("fromDetail", () => {
  it("links the exercises that share a group and keeps only the custom substitutes", () => {
    const draft = fromDetail(source);
    const exercises = draft.sessions[0].exercises;
    expect(draft.notes).toBe("");
    expect(exercises.map((x) => x.linked)).toEqual([false, true, false]);
    expect(exercises[2].customSubstitutes.map((cs) => cs.exerciseId)).toEqual([EXERCISE_B]);
  });
});

describe("validateDraft", () => {
  it("gives the payload that the API accepts, with the same groups as the source", () => {
    const check = validateDraft(fromDetail(source));
    if (!check.ok) throw new Error(check.reason);
    const [first, second, third] = check.payload.sessions[0].exercises;
    expect(first.groupId).not.toBeNull();
    expect(second.groupId).toBe(first.groupId);
    expect(third.groupId).toBeNull();
    expect(check.payload.notes).toBeNull();
    expect(first.load).toBe("40 kg");
    expect(third.customSubstitutes).toEqual([{ exerciseId: EXERCISE_B, note: "Sem banco" }]);
  });

  it("names the sessions with no name", () => {
    const draft = fromDetail(source);
    draft.sessions[0].name = "  ";
    expect(validateDraft(draft)).toEqual({
      ok: false,
      reason: "unnamed_sessions",
      keys: [draft.sessions[0].key],
    });
  });

  it("refuses a draft that the schema refuses", () => {
    const draft = fromDetail(source);
    draft.name = "";
    expect(validateDraft(draft)).toEqual({ ok: false, reason: "invalid" });
  });

  it("changes empty load and note text to null", () => {
    const draft = fromDetail(source);
    draft.sessions[0].exercises[0].load = "   ";
    draft.sessions[0].exercises[0].note = "";
    const check = validateDraft(draft);
    if (!check.ok) throw new Error(check.reason);
    expect(check.payload.sessions[0].exercises[0]).toMatchObject({ load: null, note: null });
  });
});

describe("detailToInput", () => {
  it("keeps the stored groups and only the custom substitutes", () => {
    const input = detailToInput(source);
    const exercises = input.sessions[0].exercises;
    expect(exercises.map((x) => x.groupId)).toEqual(["g1", "g1", null]);
    expect(exercises[2].customSubstitutes).toEqual([{ exerciseId: EXERCISE_B, note: "Sem banco" }]);
  });
});

describe("newExerciseDraft", () => {
  it("copies the prescription and starts out of any super set", () => {
    const prescription = { ...newPrescription({ sets: 4, rest: 60 }), load: "20 kg" };
    const draft = newExerciseDraft(
      { id: EXERCISE_A, name: "Supino", code: "SUP", category: "strength", image: null },
      prescription,
    );
    expect(draft).toMatchObject({
      exerciseId: EXERCISE_A,
      name: "Supino",
      sets: 4,
      rest: 60,
      load: "20 kg",
      linked: false,
      category: "Força",
    });
    expect(draft.key).not.toBe(newSession().key);
  });
});

describe("stored drafts", () => {
  const KEY = "workout-draft:test";
  afterEach(() => localStorage.clear());

  it("reads back the draft that it stored", () => {
    const draft = fromDetail(source);
    storeDraft(KEY, draft);
    expect(loadStoredDraft(KEY)).toEqual(draft);
  });

  it("fills the fields that an older draft does not have", () => {
    const old = JSON.parse(JSON.stringify(fromDetail(source)));
    delete old.name;
    delete old.sessions[0].defaults;
    delete old.sessions[0].exercises[2].customSubstitutes;
    delete old.sessions[0].exercises[2].technique;
    localStorage.setItem(KEY, JSON.stringify(old));
    const loaded = loadStoredDraft(KEY);
    expect(loaded?.name).toBe("");
    expect(loaded?.sessions[0].defaults).toBeNull();
    expect(loaded?.sessions[0].exercises[2]).toMatchObject({ customSubstitutes: [], technique: null });
  });

  it("refuses text that is not a draft", () => {
    localStorage.setItem(KEY, "{not json");
    expect(loadStoredDraft(KEY)).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ sessions: [{ name: 1 }] }));
    expect(loadStoredDraft(KEY)).toBeNull();
  });

  it("forgets a stored draft", () => {
    storeDraft(KEY, emptyDraft());
    forgetStoredDraft(KEY);
    expect(loadStoredDraft(KEY)).toBeNull();
  });
});
