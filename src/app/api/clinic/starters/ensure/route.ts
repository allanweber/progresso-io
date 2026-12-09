import { NextResponse } from "next/server";

import { starters } from "@/server/dal";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { STARTER_KEYS } from "@/server/starters/catalog";
import { z } from "@/lib/validation";

const keyList = z.array(z.string().trim().min(1).max(64)).max(100);

const selectionSchema = z.object({
  diets: keyList.optional(),
  workouts: keyList.optional(),
  anamneses: keyList.optional(),
});

function allow(
  keys: string[] | undefined,
  valid: readonly string[],
): string[] | undefined {
  return keys?.filter((key) => valid.includes(key));
}

export const POST = withCoach(
  "clinic.starters.ensure",
  { body: selectionSchema },
  async ({ ctx, body }) => {
    const result = await starters.ensureClinicStarters(ctx.db, ctx.clinicId, ctx.userId, {
      diets: allow(body.diets, STARTER_KEYS.diets),
      workouts: allow(body.workouts, STARTER_KEYS.workouts),
      anamneses: allow(body.anamneses, STARTER_KEYS.anamneses),
    });

    const imported =
      result.imported.diets.length +
      result.imported.workouts.length +
      result.imported.anamneses.length;
    if (imported > 0) {
      logger.info("clinic.starters_imported", { clinicId: ctx.clinicId, imported });
    }

    return NextResponse.json({
      seeded: result.seeded,
      startersSeededAt: result.startersSeededAt?.toISOString() ?? null,
      imported: result.imported,
    });
  },
);
