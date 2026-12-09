import { NextResponse } from "next/server";

import { db } from "@/db";
import { exerciseSubstitutionFormSchema } from "@/lib/exercises";
import { admin } from "@/server/dal";
import { apiError, idParams } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

const REASONS: Record<string, { message: string; status: number }> = {
  same_exercise: {
    message: "Um exercício não pode substituir a si mesmo.",
    status: 422,
  },
  exercise_not_found: { message: "Exercício não encontrado.", status: 404 },
  substitute_not_found: {
    message: "Exercício substituto não encontrado.",
    status: 422,
  },
  duplicate: { message: "Este substituto já está cadastrado.", status: 409 },
};

export const POST = withAdmin(
  "admin.exercises.substitution.add",
  { params: idParams, body: exerciseSubstitutionFormSchema },
  async ({ params, body }) => {
    const { id } = params;

    const result = await admin.addBaseExerciseSubstitution(
      db,
      id,
      body.substituteExerciseId,
    );
    if (!result.ok) {
      const r = REASONS[result.reason];
      return apiError(r.message, r.status);
    }
    logger.info("admin.exercise.base_substitution_added", {
      exerciseId: id,
      substituteExerciseId: body.substituteExerciseId,
    });
    return NextResponse.json({ substitute: result.substitute }, { status: 201 });
  },
);
