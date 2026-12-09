import { NextResponse } from "next/server";

import { db } from "@/db";
import {
  adminAnamnesisListQuerySchema,
  type AdminAnamnesisListResponse,
} from "@/lib/admin";
import { admin } from "@/server/dal";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin(
  "admin.anamneses.list",
  { query: adminAnamnesisListQuerySchema },
  async ({ query }) => {
    const result = await admin.listAnamnesesAcrossClinics(db, query);

    const body: AdminAnamnesisListResponse = {
      items: result.items.map((r) => ({
        id: r.id,
        name: r.name,
        clinicId: r.clinicId,
        clinicName: r.clinicName,
        origin: r.sourceKey ? "system" : "clinic",
        sourceKey: r.sourceKey,
        objective: r.objective,
        modality: r.modality,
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
