import { aiDietGenerateSchema } from "@/lib/ai-programs";
import { idParams } from "@/server/api";
import { generateDiet } from "@/server/ai/generate";
import { generateResponse } from "@/server/ai/route-handler";
import { withCoach } from "@/server/guard";

export const POST = withCoach(
  "student-diet.generate",
  { params: idParams, body: aiDietGenerateSchema },
  async ({ ctx, params, body }) =>
    generateResponse(params.id, await generateDiet(ctx, params.id, body)),
);
