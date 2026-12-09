import { NextResponse } from "next/server";

import { receiveExerciseImage } from "@/server/r2";
import { withCoach } from "@/server/guard";

export const POST = withCoach("exercises.image.upload", async ({ request }) => {
  const result = await receiveExerciseImage(request);
  if (!result.ok) return result.response;
  return NextResponse.json({ key: result.key }, { status: 201 });
});
