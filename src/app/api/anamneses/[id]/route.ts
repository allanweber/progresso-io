import { NextResponse } from "next/server";

import { anamnesisFormSchema } from "@/lib/anamneses";
import { anamneses } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "anamneses.detail",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const anamnesis = await anamneses.getAnamnesis(ctx, id);
    if (!anamnesis) return notFound("Anamnese não encontrada.");
    return NextResponse.json(anamnesis);
  },
);

export const PUT = withCoach(
  "anamneses.update",
  { params: idParams, body: anamnesisFormSchema },
  async ({ ctx, params, body }) => {
    const { id } = params;

    const result = await anamneses.updateAnamnesis(ctx, id, body);
    if (!result.ok) return notFound("Anamnese não encontrada.");
    logger.info("anamnesis.updated", { anamnesisId: id });
    return NextResponse.json({ anamnesis: { id } });
  },
);

export const DELETE = withCoach(
  "anamneses.delete",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const ok = await anamneses.deleteAnamnesis(ctx, id);
    if (!ok) return notFound("Anamnese não encontrada.");
    logger.info("anamnesis.deleted", { anamnesisId: id });
    return NextResponse.json({ anamnesis: { id } });
  },
);
