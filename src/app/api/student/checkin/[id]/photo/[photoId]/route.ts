import { CHECKIN_POSE_LABELS } from "@/lib/student-checkins";
import { studentCheckins } from "@/server/dal";
import { z } from "@/lib/validation";
import { notFound, uuidSchema } from "@/server/api";
import { withStudent } from "@/server/guard";
import { checkinPhotoPlaceholder, readCheckinPhoto } from "@/server/r2";

export const GET = withStudent(
  "student.checkin.photo",
  { params: z.object({ id: uuidSchema, photoId: uuidSchema }) },
  async ({ ctx, params }) => {
    const { id, photoId } = params;

    const photo = await studentCheckins.getMyCheckinPhoto(ctx, id, photoId);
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
