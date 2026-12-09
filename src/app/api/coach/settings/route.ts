import { NextResponse } from "next/server";

import {
  type ClinicSettingsDto,
  clinicSettingsSchema,
} from "@/lib/clinic-settings";
import { clinics } from "@/server/dal";
import { withCoach } from "@/server/guard";
import { apiError, fieldConflict, notFound } from "@/server/api";

export const GET = withCoach("coach.settings.read", async ({ ctx }) => {
  const settings = await clinics.getClinicSettings(ctx);
  if (!settings) return notFound("Clínica não encontrada.");
  return NextResponse.json(settings satisfies ClinicSettingsDto);
});

const SLUG_TAKEN = "Este endereço já está em uso.";

export const PUT = withCoach(
  "coach.settings.update",
  { body: clinicSettingsSchema },
  async ({ ctx, body }) => {
    const result = await clinics.updateClinicSettings(ctx, body);
    if (result.ok) return NextResponse.json(result.settings);
    switch (result.reason) {
      case "not_found":
        return notFound("Clínica não encontrada.");
      case "branding_locked":
        return apiError(
          "O portal personalizado está disponível apenas nos planos pagos.",
          403,
        );
      case "slug_taken":
        return fieldConflict(SLUG_TAKEN, { portalSlug: SLUG_TAKEN });
    }
  },
);
