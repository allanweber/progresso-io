import { NextResponse } from "next/server";

import type { EvolutionDto } from "@/lib/student-checkins";
import { coachCheckins } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "coach.evolution",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const evo = await coachCheckins.getStudentEvolution(ctx, id);
    if (!evo) return notFound("Aluno não encontrado.");
    return NextResponse.json(evo satisfies EvolutionDto);
  },
);
