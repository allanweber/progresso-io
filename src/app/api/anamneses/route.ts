import { NextResponse } from "next/server";

import { anamnesisFormSchema, anamnesisListQuerySchema } from "@/lib/anamneses";
import { anamneses } from "@/server/dal";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "anamneses.list",
  { query: anamnesisListQuerySchema },
  async ({ ctx, query }) => {
    return NextResponse.json(await anamneses.listAnamneses(ctx, query));
  },
);

export const POST = withCoach(
  "anamneses.create",
  { body: anamnesisFormSchema },
  async ({ ctx, body }) => {
    const result = await anamneses.createAnamnesis(ctx, body);
    logger.info("anamnesis.created", { anamnesisId: result.id });
    return NextResponse.json({ anamnesis: { id: result.id } }, { status: 201 });
  },
);
