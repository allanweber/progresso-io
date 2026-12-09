import { NextResponse } from "next/server";

import type { StudentStatus } from "@/db/schema";
import {
  studentStatusSchema,
  studentUpdateBodySchema,
  toStudentDto,
} from "@/lib/students";
import { students } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { setStatus, update } from "@/server/student-admission";
import { admissionFailure } from "@/server/student-admission-response";
import type { TenantContext } from "@/server/tenant";

export const GET = withCoach(
  "students.get",
  { params: idParams },
  async ({ ctx, params }) => {
    const student = await students.getStudentRoster(ctx, params.id);
    if (!student) return notFound("Aluno não encontrado.");
    return NextResponse.json({ student: toStudentDto(student) });
  },
);

export const PUT = withCoach(
  "students.update",
  { params: idParams, body: studentUpdateBodySchema },
  async ({ ctx, params, body }) => {
    const result = await update(ctx, params.id, body);
    if (!result.ok) return admissionFailure(result);
    logger.info("student.updated", { studentId: params.id });
    return NextResponse.json({ student: toStudentDto(result.student) });
  },
);

async function changeStatus(ctx: TenantContext, id: string, status: StudentStatus) {
  const result = await setStatus(ctx, id, status);
  if (!result.ok) return admissionFailure(result);
  logger.info("student.status_changed", { studentId: id, status: result.student.status });
  return NextResponse.json({ student: toStudentDto(result.student) });
}

export const PATCH = withCoach(
  "students.setStatus",
  { params: idParams, body: studentStatusSchema },
  ({ ctx, params, body }) => changeStatus(ctx, params.id, body.status),
);

export const DELETE = withCoach(
  "students.archive",
  { params: idParams },
  ({ ctx, params }) => changeStatus(ctx, params.id, "archived"),
);
