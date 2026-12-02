import { NextResponse } from "next/server";

import {
  IMPORT_FIELD_LABELS,
  importRequestSchema,
  validateImportRows,
  type ImportField,
  type ImportResponse,
} from "@/lib/student-import";
import { plans } from "@/server/dal";
import { apiError, readJson, validationError } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { importStudents } from "@/server/student-import";

export const POST = withCoach("students.import", async (request, ctx) => {
  const body = await readJson(request);
  if (!body.ok) return body.response;

  const parsed = importRequestSchema.safeParse(body.data);
  if (!parsed.success) return validationError(parsed.error);

  const hasWhatsapp = await plans.canUseWhatsapp(ctx);
  const checked = validateImportRows(parsed.data.rows, hasWhatsapp);
  if (!checked.ok) {
    const index = checked.errors.findIndex((e) => Object.keys(e).length > 0);
    const [field, message] = Object.entries(checked.errors[index])[0] as [
      ImportField,
      string,
    ];
    const line = parsed.data.rows[index].line;
    return apiError(
      `Linha ${line}, ${IMPORT_FIELD_LABELS[field]}: ${message} Corrija a linha e tente novamente.`,
      422,
    );
  }

  const outcome = await importStudents(ctx, checked.rows);
  if (!outcome.ok) {
    logger.info("student.import_blocked", {
      reason: outcome.reason,
      toImport: outcome.toImport,
      remaining: outcome.remaining,
    });
    return apiError(
      `O arquivo tem ${outcome.toImport} alunos novos, mas o seu plano tem espaço para ${outcome.remaining} (limite de ${outcome.limit} alunos ativos). Nenhum aluno foi importado.`,
      403,
    );
  }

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
