import { NextResponse } from "next/server";

import { db } from "@/db";
import { providerPriceSchema } from "@/lib/provider-prices";
import { providerPrices } from "@/server/dal";
import { fieldConflict } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin("admin.ai.prices.list", async () => {
  const rows = await providerPrices.listProviderPrices(db);
  return NextResponse.json({
    prices: rows.map(providerPrices.toProviderPriceDto),
  });
});

export const POST = withAdmin(
  "admin.ai.prices.create",
  { body: providerPriceSchema },
  async ({ body }) => {
    const result = await providerPrices.createProviderPrice(db, body);
    if (!result.ok) {
      const m = "Já existe um preço para este modelo nesta data.";
      return fieldConflict(m, { effectiveFrom: m });
    }
    logger.info("admin.ai.price.created", {
      provider: body.provider,
      model: body.model,
    });
    return NextResponse.json(
      { price: providerPrices.toProviderPriceDto(result.row) },
      { status: 201 },
    );
  },
);
