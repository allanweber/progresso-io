import { NextResponse } from "next/server";

import {
  type ClinicSettingsDto,
  clinicSettingsSchema,
} from "@/lib/clinic-settings";
import { clinics } from "@/server/dal";
import { withCoach } from "@/server/guard";
import {
  apiError,
  fieldConflict,
  notFound,
  readJson,
  validationError,
} from "@/server/api";

export const GET = withCoach("coach.settings.read", async (_request, ctx) => {
  const settings = await clinics.getClinicSettings(ctx);
  if (!settings) return notFound("Clínica não encontrada.");
  return NextResponse.json(settings satisfies ClinicSettingsDto);
});

export const PUT = withCoach("coach.settings.update", async (request, ctx) => {
  const body = await readJson(request);
  if (!body.ok) return body.response;

  const parsed = clinicSettingsSchema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error);

  const result = await clinics.updateClinicSettings(ctx, parsed.data);
  if (result.ok) return NextResponse.json(result.settings);
  switch (result.reason) {
    case "not_found":
      return notFound("Clínica não encontrada.");
    case "branding_locked":
      return apiError(
        "O portal personalizado está disponível apenas nos planos pagos.",
        403,
      );
    case "slug_taken": {
      const m = "Este endereço já está em uso.";
      return fieldConflict(m, { portalSlug: m });
    }
  }
});
