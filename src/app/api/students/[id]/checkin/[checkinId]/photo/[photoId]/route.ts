import { NextResponse } from "next/server";

import {
  CHECKIN_POSE_LABELS,
  checkinPhotoPoseSchema,
  type CheckinPhotoDto,
} from "@/lib/student-checkins";
import { coachCheckins } from "@/server/dal";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { withCoach } from "@/server/guard";
import { checkinPhotoPlaceholder, readCheckinPhoto } from "@/server/r2";

export const GET = withCoach(
  "coach.checkin.photo",
  {
    params: z.object({ id: uuidSchema, checkinId: uuidSchema, photoId: uuidSchema }),
  },
  async ({ ctx, params }) => {
    const { id, checkinId, photoId } = params;

    const photo = await coachCheckins.getStudentCheckinPhoto(
      ctx,
      id,
      checkinId,
      photoId,
    );
    if (!photo) return notFound("Foto não encontrada.");

    const found = await readCheckinPhoto(photo.storageKey);
    const { body, contentType } =
      found ?? checkinPhotoPlaceholder(CHECKIN_POSE_LABELS[photo.pose]);

    return new Response(new Uint8Array(body), {
      status: 200,
      headers: {
        "content-type": contentType,
        "cache-control": found ? "private, max-age=3600" : "private, no-store",
      },
    });
  },
);

export const PATCH = withCoach(
  "coach.checkin.photo.pose",
  {
    params: z.object({ id: uuidSchema, checkinId: uuidSchema, photoId: uuidSchema }),
    body: checkinPhotoPoseSchema,
  },
  async ({ ctx, params, body }) => {
    const { id, checkinId, photoId } = params;

    const photos = await coachCheckins.movePhotoToPose(
      ctx,
      id,
      checkinId,
      photoId,
      body.pose,
    );
    if (!photos) return notFound("Foto não encontrada.");

    return NextResponse.json({ photos } satisfies { photos: CheckinPhotoDto[] });
  },
);
