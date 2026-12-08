import { NextResponse } from "next/server";

import type { ImportResponse } from "@/lib/student-import";
import { readJson } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { importMany } from "@/server/student-admission";
import { admissionFailure } from "@/server/student-admission-response";

export const POST = withCoach("students.import", async (request, ctx) => {
  const body = await readJson(request);
  if (!body.ok) return body.response;

  const outcome = await importMany(ctx, body.data);
  if (!outcome.ok) return admissionFailure(outcome, "importMany");

  logger.info("student.imported", {
    imported: outcome.imported.length,
    skipped: outcome.skipped.length,
  });
  const response: ImportResponse = {
    imported: outcome.imported.map((s) => ({
      id: s.id,
      firstName: s.firstName,
      lastName: s.lastName,
      email: s.email,
      phone: s.phone,
      modality: s.modality,
    })),
    skipped: outcome.skipped,
  };
  return NextResponse.json(response, { status: 201 });
});
