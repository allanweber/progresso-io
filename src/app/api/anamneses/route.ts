import { NextResponse } from "next/server";

import { anamnesisFormSchema, anamnesisListQuerySchema } from "@/lib/anamneses";
import { anamneses } from "@/server/dal";
import { validationError } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";

export const GET = withCoach("anamneses.list", async ({ request, ctx }) => {
  const p = new URL(request.url).searchParams;
  const parsed = anamnesisListQuerySchema.safeParse({
    search: p.get("search") || undefined,
    page: p.get("page") || undefined,
    pageSize: p.get("pageSize") || undefined,
  });
  if (!parsed.success) return validationError(parsed.error);
  const q = parsed.data;

  const result = await anamneses.listAnamneses(ctx, {
    search: q.search,
    page: q.page,
    pageSize: q.pageSize,
  });
  return NextResponse.json(result);
});

export const POST = withCoach(
  "anamneses.create",
  { body: anamnesisFormSchema },
  async ({ ctx, body }) => {
    const result = await anamneses.createAnamnesis(ctx, body);
    logger.info("anamnesis.created", { anamnesisId: result.id });
    return NextResponse.json({ anamnesis: { id: result.id } }, { status: 201 });
  },
);
