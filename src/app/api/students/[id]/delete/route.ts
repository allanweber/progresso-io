import { NextResponse } from "next/server";

import { students } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withCoach } from "@/server/guard";
import { deleteCheckinPhotos } from "@/server/r2";

export const DELETE = withCoach(
  "students.hardDelete",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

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
