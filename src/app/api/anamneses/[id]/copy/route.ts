import { NextResponse } from "next/server";

import { anamneses } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const POST = withCoach(
  "anamneses.copy",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const result = await anamneses.copyAnamnesis(ctx, id);
    if (!result.ok) return notFound("Anamnese não encontrada.");
    logger.info("anamnesis.copied", { sourceAnamnesisId: id, anamnesisId: result.id });
    return NextResponse.json({ anamnesis: { id: result.id } }, { status: 201 });
  },
);
