import { NextResponse } from "next/server";

import { db } from "@/db";
import { whatsapp } from "@/server/dal";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin("admin.whatsapp.overview", async () => {
  const overview = await whatsapp.getAdminOverview(db);
  return NextResponse.json(overview);
});
