import { NextResponse } from "next/server";

import { db } from "@/db";
import { providerPriceSchema } from "@/lib/provider-prices";
import { providerPrices } from "@/server/dal";
import { fieldConflict, idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const PATCH = withAdmin(
  "admin.ai.prices.update",
  { params: idParams, body: providerPriceSchema },
  async ({ params, body }) => {
    const { id } = params;

    const result = await providerPrices.updateProviderPrice(db, id, body);
    if (!result.ok) {
      if (result.reason === "not_found") return notFound("Preço não encontrado.");
      const m = "Já existe um preço para este modelo nesta data.";
      return fieldConflict(m, { effectiveFrom: m });
    }
    logger.info("admin.ai.price.updated", { id });
    return NextResponse.json({
      price: providerPrices.toProviderPriceDto(result.row),
    });
  },
);

export const DELETE = withAdmin(
  "admin.ai.prices.delete",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const removed = await providerPrices.deleteProviderPrice(db, id);
    if (!removed) return notFound("Preço não encontrado.");
    logger.info("admin.ai.price.deleted", { id });
    return NextResponse.json({ ok: true });
  },
);
