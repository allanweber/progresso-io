import { NextResponse } from "next/server";

import { db } from "@/db";
import { adminStudentFilterSchema } from "@/lib/admin";
import { admin } from "@/server/dal";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin(
  "admin.students.list",
  { query: adminStudentFilterSchema },
  async ({ query }) => {
    const students = await admin.listAllStudents(db, query);
    return NextResponse.json({ students });
  },
);
