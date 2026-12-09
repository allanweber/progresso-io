import { NextResponse } from "next/server";

import { db } from "@/db";
import {
  adminTemplateListQuerySchema,
  type AdminTemplateListResponse,
} from "@/lib/admin";
import { admin } from "@/server/dal";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin(
  "admin.workouts.list",
  { query: adminTemplateListQuerySchema },
  async ({ query }) => {
    const result = await admin.listWorkoutsAcrossClinics(db, query);

    const body: AdminTemplateListResponse = {
      items: result.items.map((r) => ({
        id: r.id,
        name: r.name,
        clinicId: r.clinicId,
        clinicName: r.clinicName,
        origin: r.origin,
        sourceKey: r.sourceKey,
        archived: r.archived,
        updatedAt: r.updatedAt.toISOString(),
        studentUsageCount: r.studentUsageCount,
      })),
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
    };
    return NextResponse.json(body);
  },
);
