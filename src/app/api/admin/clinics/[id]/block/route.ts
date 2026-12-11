import { NextResponse } from "next/server";

import { db } from "@/db";
import { clinicBlockSchema } from "@/lib/admin";
import { admin } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const PUT = withAdmin(
  "admin.clinics.block.set",
  { params: idParams, body: clinicBlockSchema },
  async ({ session, params, body }) => {
    const result = await admin.setClinicBlocked(db, params.id, body.blocked);
    if (!result.found) return notFound("Clínica não encontrada.");

    logger.warn(body.blocked ? "admin.clinic.blocked" : "admin.clinic.unblocked", {
      clinicId: params.id,
      endedSessions: result.endedSessions,
      by: session.user.id,
    });
    return NextResponse.json({ ok: true, blocked: body.blocked });
  },
);
