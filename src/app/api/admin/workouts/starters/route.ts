import { NextResponse } from "next/server";

import type { AdminTemplateStarterDto } from "@/lib/admin";
import { STARTER_WORKOUTS } from "@/server/workouts/starter-templates";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin("admin.workouts.starters", async () => {
  const starters: AdminTemplateStarterDto[] = STARTER_WORKOUTS.map((s) => ({
    key: s.key,
    name: s.name,
  }));
  return NextResponse.json({ starters });
});
