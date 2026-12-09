import { NextResponse } from "next/server";

import { db } from "@/db";
import { aiSettingsSchema } from "@/lib/ai-settings";
import { aiSettings } from "@/server/dal";

import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const PUT = withAdmin(
  "admin.ai.settings.update",
  { body: aiSettingsSchema },
  async ({ body }) => {
    const settings = await aiSettings.updateAiSettings(db, body);
    logger.info("admin.ai.settings.updated", {
      model: settings.model,
      fallbackModels: settings.fallbackModels,
    });
    return NextResponse.json({ settings });
  },
);
