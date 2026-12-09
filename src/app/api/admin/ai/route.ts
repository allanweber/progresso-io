import { NextResponse } from "next/server";

import { db } from "@/db";
import type { AdminAiOverviewDto } from "@/lib/ai-programs";
import { isLlmConfigured } from "@/lib/llm-provider";
import { ai, aiSettings } from "@/server/dal";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin("admin.ai.overview", async () => {
  const [overview, settings] = await Promise.all([
    ai.getAdminAiOverview(db),
    aiSettings.getAiSettings(db),
  ]);
  return NextResponse.json({
    configured: isLlmConfigured(),
    settings,
    ...overview,
  } satisfies AdminAiOverviewDto);
});
