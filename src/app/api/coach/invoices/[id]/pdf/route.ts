import { NextResponse } from "next/server";

import { billing, clinics } from "@/server/dal";
import { renderInvoicePdf } from "@/server/invoice-pdf";
import { idParams, notFound } from "@/server/api";
import { withCoach } from "@/server/guard";

export const GET = withCoach(
  "coach.invoices.pdf",
  { params: idParams },
  async ({ ctx, params }) => {
    const { id } = params;

    const invoice = await billing.getInvoice(ctx.db, id);
    if (!invoice || invoice.clinicId !== ctx.clinicId) {
      return notFound("Fatura não encontrada.");
    }

    const clinic = await clinics.getClinic(ctx);
    const pdf = await renderInvoicePdf(invoice, clinic?.name ?? "Clínica");
    const filename = `fatura-${String(invoice.number).padStart(4, "0")}.pdf`;

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="${filename}"`,
        "cache-control": "private, no-store",
      },
    });
  },
);
