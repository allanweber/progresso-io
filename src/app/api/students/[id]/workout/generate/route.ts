import { aiWorkoutGenerateSchema } from "@/lib/ai-programs";
import { idParams } from "@/server/api";
import { generateWorkout } from "@/server/ai/generate";
import { generateResponse } from "@/server/ai/route-handler";
import { withCoach } from "@/server/guard";

export const POST = withCoach(
  "student-workout.generate",
  { params: idParams, body: aiWorkoutGenerateSchema },
  async ({ ctx, params, body }) =>
    generateResponse(params.id, await generateWorkout(ctx, params.id, body)),
);
