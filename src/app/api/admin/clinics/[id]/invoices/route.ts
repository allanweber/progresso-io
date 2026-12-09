import { NextResponse } from "next/server";

import { db } from "@/db";
import { invoiceWriteSchema } from "@/lib/billing";
import { billing } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin(
  "admin.clinics.invoices.list",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const invoices = await billing.listInvoicesForClinic(db, id);
    return NextResponse.json({ invoices });
  },
);

export const POST = withAdmin(
  "admin.clinics.invoices.create",
  { params: idParams, body: invoiceWriteSchema },
  async ({ session, params, body }) => {
    const { id } = params;

    const invoice = await billing.createInvoice(db, id, body, session.user.id);
    if (!invoice) return notFound("Clínica não encontrada.");

    logger.info("admin.invoice.created", {
      clinicId: id,
      invoiceId: invoice.id,
      number: invoice.number,
      by: session.user.id,
    });
    return NextResponse.json({ invoice }, { status: 201 });
  },
);
