import { NextResponse } from "next/server";

import { db } from "@/db";
import { admin } from "@/server/dal";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin("admin.clinics.list", async () => {
  const clinics = await admin.listAllClinics(db);
  return NextResponse.json({ clinics });
});
