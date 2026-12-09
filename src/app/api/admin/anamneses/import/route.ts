import { NextResponse } from "next/server";

import { db } from "@/db";
import {
  adminImportStartersSchema,
  type AdminImportResult,
} from "@/lib/admin";
import { admin } from "@/server/dal";
import { apiError } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const POST = withAdmin(
  "admin.anamneses.import",
  { body: adminImportStartersSchema },
  async ({ body }) => {
    const result = await admin.importStartersToClinic(
      db,
      body.clinicId,
      body.keys,
    );
    if (!result.ok) {
      if (result.reason === "clinic_not_found") {
        return apiError("Clínica não encontrada.", 404);
      }
      return apiError("Nenhuma anamnese válida selecionada.", 422);
    }

    logger.info("admin.anamneses_imported", {
      clinicId: body.clinicId,
      imported: result.imported.length,
      skipped: result.skipped.length,
    });
    const body_: AdminImportResult = { imported: result.imported, skipped: result.skipped };
    return NextResponse.json(body_);
  },
);
