import { NextResponse } from "next/server";

import { db } from "@/db";
import { billing } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const POST = withAdmin(
  "admin.invoices.cancel",
  { params: idParams },
  async ({ session, params }) => {
    const { id } = params;

    const invoice = await billing.cancelInvoice(db, id);
    if (!invoice) return notFound("Fatura não encontrada.");

    logger.info("admin.invoice.canceled", { invoiceId: id, by: session.user.id });
    return NextResponse.json({ invoice });
  },
);
