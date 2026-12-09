import { NextResponse } from "next/server";

import { db } from "@/db";
import { markPaidSchema } from "@/lib/billing";
import { billing } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const POST = withAdmin(
  "admin.invoices.pay",
  { params: idParams, body: markPaidSchema },
  async ({ session, params, body }) => {
    const { id } = params;

    const invoice = await billing.markInvoicePaid(
      db,
      id,
      body,
      session.user.id,
    );
    if (!invoice) return notFound("Fatura não encontrada.");

    logger.info("admin.invoice.paid", {
      invoiceId: id,
      paymentMethod: body.paymentMethod,
      plan: invoice.planSnapshot,
      by: session.user.id,
    });
    return NextResponse.json({ invoice });
  },
);
