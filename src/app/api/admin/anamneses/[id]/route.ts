import { NextResponse } from "next/server";

import { db } from "@/db";
import { admin } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const DELETE = withAdmin(
  "admin.anamneses.delete",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const ok = await admin.hardDeleteAnamnesis(db, id);
    if (!ok) return notFound("Anamnese não encontrada.");
    logger.info("admin.anamnesis_deleted", { anamnesisId: id });
    return NextResponse.json({ ok: true });
  },
);
