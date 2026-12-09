import { NextResponse } from "next/server";

import { noteCreateSchema, type StudentNoteDto } from "@/lib/student-notes";
import { studentNotes } from "@/server/dal";
import { apiError, idParams, notFound } from "@/server/api";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "coach.student.notes.list",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const notes = await studentNotes.listNotes(ctx, id);
    if (!notes) return notFound("Aluno não encontrado.");
    return NextResponse.json({ notes } as { notes: StudentNoteDto[] });
  },
);

export const POST = withCoach(
  "coach.student.notes.create",
  { params: idParams, body: noteCreateSchema },
  async ({ ctx, params, body }) => {
    const { id } = params;

    if (body.checkinId !== null) {
      const belongs = await studentNotes.checkinBelongsToStudent(
        ctx,
        id,
        body.checkinId,
      );
      if (!belongs) return apiError("Check-in não encontrado.", 422);
    }

    const note = await studentNotes.createNote(ctx, {
      studentId: id,
      body: body.body,
      checkinId: body.checkinId,
    });
    if (!note) return notFound("Aluno não encontrado.");
    return NextResponse.json({ note } satisfies { note: StudentNoteDto }, {
      status: 201,
    });
  },
);
