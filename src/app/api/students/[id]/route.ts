import { NextResponse } from "next/server";

import { toStudentDto } from "@/lib/students";
import { students } from "@/server/dal";
import { isUuid, notFound, readJson } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { setStatus, update } from "@/server/student-admission";
import { admissionFailure } from "@/server/student-admission-response";
import type { TenantContext } from "@/server/tenant";

/**
 * A single student: read (profile), edit (PUT — same schema/form as create),
 * lifecycle change (PATCH status) and soft-archive (DELETE). All tenant-scoped.
 */

type Params = { params: Promise<{ id: string }> };

export const GET = withCoach<Params>(
  "students.get",
  async (_request, ctx, { params }) => {
    const { id } = await params;
    if (!isUuid(id)) return notFound();

    const student = await students.getStudentRoster(ctx, id);
    if (!student) return notFound("Aluno não encontrado.");
    return NextResponse.json({ student: toStudentDto(student) });
  },
);

export const PUT = withCoach<Params>(
  "students.update",
  async (request, ctx, { params }) => {
    const { id } = await params;
    if (!isUuid(id)) return notFound();

    const body = await readJson(request);
    if (!body.ok) return body.response;

    const result = await update(ctx, id, body.data);
    if (!result.ok) return admissionFailure(result, "update");
    logger.info("student.updated", { studentId: id });
    return NextResponse.json({ student: toStudentDto(result.student) });
  },
);

async function changeStatus(ctx: TenantContext, id: string, body: unknown) {
  const result = await setStatus(ctx, id, body);
  if (!result.ok) return admissionFailure(result, "setStatus");
  logger.info("student.status_changed", { studentId: id, status: result.student.status });
  return NextResponse.json({ student: toStudentDto(result.student) });
}

export const PATCH = withCoach<Params>(
  "students.setStatus",
  async (request, ctx, { params }) => {
    const { id } = await params;
    if (!isUuid(id)) return notFound();

    const body = await readJson(request);
    if (!body.ok) return body.response;

    return changeStatus(ctx, id, body.data);
  },
);

export const DELETE = withCoach<Params>(
  "students.archive",
  async (_request, ctx, { params }) => {
    const { id } = await params;
    if (!isUuid(id)) return notFound();

    return changeStatus(ctx, id, { status: "archived" });
  },
);
