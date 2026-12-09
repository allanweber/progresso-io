import { NextResponse } from "next/server";

import { plans, whatsapp } from "@/server/dal";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "coach.whatsapp.waitingCount",
  async ({ ctx }) => {
    const count = (await plans.getEntitlements(ctx)).whatsapp
      ? await whatsapp.countAwaitingCoach(ctx)
      : 0;
    return NextResponse.json({ count });
  },
);
