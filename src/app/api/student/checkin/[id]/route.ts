import { NextResponse } from "next/server";

import type { CheckinDetailDto } from "@/lib/student-checkins";
import { studentCheckins } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { withStudent } from "@/server/guard";

export const GET = withStudent(
  "student.checkin.detail",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const detail = await studentCheckins.getMyCheckin(ctx, id);
    if (!detail) return notFound("Check-in não encontrado.");
    return NextResponse.json(detail satisfies CheckinDetailDto);
  },
);
