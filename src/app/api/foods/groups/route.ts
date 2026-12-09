import { NextResponse } from "next/server";

import { foods } from "@/server/dal";
import { withCoach } from "@/server/guard";

export const GET = withCoach("foods.groups", async ({ ctx }) => {
  const groups = await foods.listFoodGroups(ctx);
  return NextResponse.json({ groups });
});
