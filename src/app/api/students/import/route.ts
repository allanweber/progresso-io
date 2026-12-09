import { NextResponse } from "next/server";

import { importRequestSchema, type ImportResponse } from "@/lib/student-import";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { importMany } from "@/server/student-admission";
import { admissionFailure } from "@/server/student-admission-response";

export const POST = withCoach(
  "students.import",
  { body: importRequestSchema },
  async ({ ctx, body }) => {
    const outcome = await importMany(ctx, body);
    if (!outcome.ok) return admissionFailure(outcome);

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
  },
);
