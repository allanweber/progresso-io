import { NextResponse } from "next/server";

import { students } from "@/server/dal";
import { isUuid, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { deleteCheckinPhotos } from "@/server/r2";

type Params = { params: Promise<{ id: string }> };

export const DELETE = withCoach<Params>(
  "students.hardDelete",
  async (_request, ctx, { params }) => {
    const { id } = await params;
    if (!isUuid(id)) return notFound();

    const photoKeys = await students.hardDeleteStudent(ctx, id);
    if (!photoKeys) return notFound("Aluno não encontrado.");

    logger.warn("student.hard_deleted", {
      studentId: id,
      clinicId: ctx.clinicId,
      photos: photoKeys.length,
    });
    const missed = await deleteCheckinPhotos(photoKeys);
    if (missed.length > 0) {
      logger.warn("student.photo_delete_missed", { studentId: id, missed: missed.length });
    }
    return NextResponse.json({ ok: true });
  },
);
