import { NextResponse } from "next/server";

import type { CheckinDetailDto } from "@/lib/student-checkins";
import { coachCheckins } from "@/server/dal";
import type { UpdateCoachCheckinInput } from "@/server/dal/coach-checkins";
import {
  parseCoachCheckinForm,
  storeCheckinPhotos,
} from "@/server/checkin-form";
import { z } from "@/lib/validation";
import { apiError, notFound, uuidSchema } from "@/server/api";
import { withCoach } from "@/server/guard";
import { logger } from "@/server/observability";
import { deleteCheckinPhoto } from "@/server/r2";

export const GET = withCoach(
  "coach.checkin.detail",
  { params: z.object({ id: uuidSchema, checkinId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { id, checkinId } = params;

    const detail = await coachCheckins.getStudentCheckin(ctx, id, checkinId);
    if (!detail) return notFound("Check-in não encontrado.");
    return NextResponse.json(detail satisfies CheckinDetailDto);
  },
);

export const PATCH = withCoach(
  "coach.checkin.update",
  { params: z.object({ id: uuidSchema, checkinId: uuidSchema }) },
  async ({ request, ctx, params }) => {
    const { id, checkinId } = params;

    const current = await coachCheckins.getStudentCheckin(ctx, id, checkinId);
    if (!current) return notFound("Check-in não encontrado.");

    const form = await parseCoachCheckinForm(request);
    if (!form.ok) return form.response;
    const { date, modality, weightKg, note, assessment, photoFiles, removePoses } =
      form.data;

    const keptPoses = new Set(
      current.photos
        .map((p) => p.pose)
        .filter((pose) => !removePoses.includes(pose)),
    );
    for (const { pose } of photoFiles) keptPoses.add(pose);
    if (
      weightKg === null &&
      note === null &&
      keptPoses.size === 0 &&
      assessment === null
    ) {
      return apiError(
        "Informe ao menos um dado (peso, observação, fotos ou medidas).",
        422,
      );
    }

    const input: UpdateCoachCheckinInput = {
      date,
      modality,
      weightKg,
      note,
      photos: await storeCheckinPhotos(id, photoFiles),
      removePoses,
      assessment,
    };
    const result = await coachCheckins.updateCheckin(ctx, id, checkinId, input);
    if (!result) return notFound("Check-in não encontrado.");

    for (const key of result.orphanedKeys) {
      if (!(await deleteCheckinPhoto(key))) {
        logger.warn("checkin.photo_delete_missed", { checkinId, key });
      }
    }

    return NextResponse.json(result.detail satisfies CheckinDetailDto);
  },
);

export const DELETE = withCoach(
  "coach.checkin.delete",
  { params: z.object({ id: uuidSchema, checkinId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { id, checkinId } = params;

    const photoKeys = await coachCheckins.deleteCheckin(ctx, id, checkinId);
    if (!photoKeys) return notFound("Check-in não encontrado.");

    logger.warn("checkin.hard_deleted", {
      checkinId,
      studentId: id,
      clinicId: ctx.clinicId,
      photos: photoKeys.length,
    });

    for (const key of photoKeys) {
      if (!(await deleteCheckinPhoto(key))) {
        logger.warn("checkin.photo_delete_missed", { checkinId, key });
      }
    }

    return NextResponse.json({ ok: true });
  },
);
