import { NextResponse } from "next/server";

import { db } from "@/db";
import { adminImportStartersSchema, type AdminImportResult } from "@/lib/admin";
import { starters } from "@/server/dal";
import { apiError } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const POST = withAdmin(
  "admin.workouts.import",
  { body: adminImportStartersSchema },
  async ({ body }) => {
    const result = await starters.importWorkoutStartersToClinic(
      db,
      body.clinicId,
      body.keys,
    );
    if (!result.ok) {
      if (result.reason === "clinic_not_found") {
        return apiError("Clínica não encontrada.", 404);
      }
      return apiError("Nenhum treino válido selecionado.", 422);
    }

    logger.info("admin.workouts_imported", {
      clinicId: body.clinicId,
      imported: result.imported.length,
      skipped: result.skipped.length,
    });
    const out: AdminImportResult = {
      imported: result.imported,
      skipped: result.skipped,
    };
    return NextResponse.json(out);
  },
);
