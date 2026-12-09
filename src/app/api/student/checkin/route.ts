import { NextResponse } from "next/server";

import {
  CHECKIN_POSE_VALUES,
  checkinSubmitSchema,
  type CheckinListDto,
} from "@/lib/student-checkins";
import { studentCheckins, studentPrivacy } from "@/server/dal";
import { apiError, notFound, validationError } from "@/server/api";
import { withStudent } from "@/server/guard";
import { putCheckinPhoto, validateCheckinPhoto } from "@/server/r2";
import type { CheckinPhotoInput } from "@/server/dal/student-checkins";

export const GET = withStudent(
  "student.checkin.list",
  async ({ ctx }) => {
    const state = await studentCheckins.listMyCheckins(ctx);
    if (!state) return notFound("Aluno não encontrado.");
    return NextResponse.json(state satisfies CheckinListDto);
  },
);

export const POST = withStudent(
  "student.checkin.create",
  async ({ request, ctx }) => {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return apiError("Envio inválido.", 400);
    }

    const parsed = checkinSubmitSchema.safeParse({
      weightKg: form.get("weightKg"),
      note: form.get("note") ?? "",
    });
    if (!parsed.success) return validationError(parsed.error);

    const privacy = await studentPrivacy.getMyPrivacy(ctx);
    if (!privacy) return notFound("Aluno não encontrado.");
    const sentPhotos = CHECKIN_POSE_VALUES.some((pose) => {
      const file = form.get(pose);
      return file instanceof File && file.size > 0;
    });
    if (!privacy.photoConsentAt && sentPhotos) {
      return apiError(
        "Autorize o uso das suas fotos antes de enviar fotos no check-in.",
        403,
      );
    }

    const photos: { pose: (typeof CHECKIN_POSE_VALUES)[number]; file: File }[] = [];
    for (const pose of privacy.photoConsentAt ? CHECKIN_POSE_VALUES : []) {
      const file = form.get(pose);
      if (!(file instanceof File) || file.size === 0) {
        return apiError("Envie as 4 fotos (frente, costas, lado esquerdo e lado direito).", 422);
      }
      const check = validateCheckinPhoto(file);
      if (!check.ok) return apiError(check.message, 422);
      photos.push({ pose, file });
    }

    const studentId = await studentCheckins.getMyStudentId(ctx);
    if (!studentId) return notFound("Aluno não encontrado.");

    const stored: CheckinPhotoInput[] = [];
    for (const { pose, file } of photos) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const storageKey = await putCheckinPhoto(studentId, buffer, file.type);
      stored.push({ pose, storageKey });
    }

    const created = await studentCheckins.createStudentCheckin(ctx, {
      weightKg: parsed.data.weightKg,
      note: parsed.data.note,
      photos: stored,
    });
    if (!created) return notFound("Aluno não encontrado.");
    return NextResponse.json(created, { status: 201 });
  },
);
