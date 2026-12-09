import { NextResponse } from "next/server";

import { notFound } from "@/server/api";
import { withCoach } from "@/server/guard";
import { getPlanUsage } from "@/server/plan-usage";

export const GET = withCoach("coach.planUsage.read", async ({ ctx }) => {
  const usage = await getPlanUsage(ctx);
  if (!usage) return notFound("Clínica não encontrada.");
  return NextResponse.json(usage);
});
