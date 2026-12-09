import { NextResponse } from "next/server";

import { db } from "@/db";
import { planChangeSchema } from "@/lib/billing";
import { billing } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const PUT = withAdmin(
  "admin.clinics.plan.set",
  { params: idParams, body: planChangeSchema },
  async ({ session, params, body }) => {
    const { id } = params;

    const result = await billing.setClinicPlan(
      db,
      id,
      body.plan,
      session.user.id,
      body.note ?? null,
    );
    if (!result.ok) return notFound("Clínica não encontrada.");

    if (result.changed) {
      logger.info("admin.clinic.plan_changed", {
        clinicId: id,
        fromPlan: result.fromPlan,
        toPlan: result.toPlan,
        by: session.user.id,
      });
    }
    return NextResponse.json({
      ok: true,
      fromPlan: result.fromPlan,
      toPlan: result.toPlan,
      changed: result.changed,
    });
  },
);
