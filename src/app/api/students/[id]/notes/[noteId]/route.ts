import { NextResponse } from "next/server";

import { noteUpdateSchema, type StudentNoteDto } from "@/lib/student-notes";
import { studentNotes } from "@/server/dal";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { withCoach } from "@/server/guard";

export const PATCH = withCoach(
  "coach.student.notes.update",
  {
    params: z.object({ id: uuidSchema, noteId: uuidSchema }),
    body: noteUpdateSchema,
  },
  async ({ ctx, params, body }) => {
    const { id, noteId } = params;

    const ok = await studentNotes.updateNote(ctx, noteId, body.body);
    if (!ok) return notFound("Nota não encontrada.");

    const note = await studentNotes.getNote(ctx, id, noteId);
    return NextResponse.json({ note } as { note: StudentNoteDto | null });
  },
);

export const DELETE = withCoach(
  "coach.student.notes.delete",
  { params: z.object({ noteId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { noteId } = params;

    const ok = await studentNotes.deleteNote(ctx, noteId);
    if (!ok) return notFound("Nota não encontrada.");
    return NextResponse.json({ ok: true });
  },
);
