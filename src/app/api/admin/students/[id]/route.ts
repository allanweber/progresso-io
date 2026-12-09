import { NextResponse } from "next/server";

import { db } from "@/db";
import { admin } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";
import { deleteCheckinPhotos } from "@/server/r2";

export const DELETE = withAdmin(
  "admin.students.hardDelete",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const result = await admin.hardDeleteStudent(db, id);
    if (!result.deleted) return notFound("Aluno não encontrado.");

    logger.warn("student.hard_deleted", {
      studentId: id,
      deletedUser: result.deletedUser,
      photos: result.photoKeys.length,
    });
    const missed = await deleteCheckinPhotos(result.photoKeys);
    if (missed.length > 0) {
      logger.warn("student.photo_delete_missed", { studentId: id, missed: missed.length });
    }
    return NextResponse.json({ ok: true, deletedUser: result.deletedUser });
  },
);
