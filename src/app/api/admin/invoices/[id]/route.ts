import { NextResponse } from "next/server";

import { db } from "@/db";
import { invoiceWriteSchema } from "@/lib/billing";
import { admin, billing } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin(
  "admin.invoices.detail",
  { params: idParams },
  async ({ params }) => {
    const { id } = params;

    const invoice = await billing.getInvoice(db, id);
    if (!invoice) return notFound("Fatura não encontrada.");

    const clinic = await admin.getClinicAdminRow(db, invoice.clinicId);
    return NextResponse.json({ invoice, clinic });
  },
);

export const PUT = withAdmin(
  "admin.invoices.update",
  { params: idParams, body: invoiceWriteSchema },
  async ({ session, params, body }) => {
    const { id } = params;

    const invoice = await billing.updateInvoice(db, id, body);
    if (!invoice) return notFound("Fatura não encontrada.");

    logger.info("admin.invoice.updated", { invoiceId: id, by: session.user.id });
    return NextResponse.json({ invoice });
  },
);

export const DELETE = withAdmin(
  "admin.invoices.delete",
  { params: idParams },
  async ({ session, params }) => {
    const { id } = params;

    const deleted = await billing.deleteInvoice(db, id);
    if (!deleted) return notFound("Fatura não encontrada.");

    logger.info("admin.invoice.deleted", { invoiceId: id, by: session.user.id });
    return NextResponse.json({ ok: true });
  },
);
