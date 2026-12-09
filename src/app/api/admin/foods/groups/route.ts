import { NextResponse } from "next/server";

import { db } from "@/db";
import { admin } from "@/server/dal";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin("admin.foods.groups", async () => {
  const groups = await admin.listFoodGroups(db);
  return NextResponse.json({ groups });
});
