import { NextResponse } from "next/server";

import { todayYmd } from "@/lib/calendar";
import type { CheckinListDto } from "@/lib/student-checkins";
import { coachCheckins } from "@/server/dal";
import { withCoach } from "@/server/guard";
import { notifyCheckinFeedback } from "@/server/whatsapp-automations";
import type { CreateCoachCheckinInput } from "@/server/dal/coach-checkins";
import {
  parseCoachCheckinForm,
  storeCheckinPhotos,
} from "@/server/checkin-form";
import { apiError, idParams, notFound } from "@/server/api";

export const GET = withCoach(
  "coach.checkin.list",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const state = await coachCheckins.listStudentCheckins(ctx, id);
    if (!state) return notFound("Aluno não encontrado.");
    return NextResponse.json(state satisfies CheckinListDto);
  },
);

export const POST = withCoach(
  "coach.checkin.create",
  { params: idParams },
  async ({ request, ctx, params }) => {
    const { id } = params;

    const form = await parseCoachCheckinForm(request);
    if (!form.ok) return form.response;
    const { date, modality, weightKg, note, assessment, photoFiles } = form.data;

    const empty =
      weightKg === null &&
      note === null &&
      photoFiles.length === 0 &&
      assessment === null;
    if (empty) {
      return apiError(
        "Informe ao menos um dado (peso, observação, fotos ou medidas).",
        422,
      );
    }

    const input: CreateCoachCheckinInput = {
      date,
      modality,
      weightKg,
      note,
      photos: await storeCheckinPhotos(id, photoFiles),
      assessment,
    };
    const created = await coachCheckins.createCoachCheckin(ctx, id, input);
    if (!created) return notFound("Aluno não encontrado.");

    if (note && date === todayYmd()) {
      const origin = new URL(request.url).origin;
      await notifyCheckinFeedback(ctx, id, `${origin}/student`);
    }

    return NextResponse.json(created, { status: 201 });
  },
);
