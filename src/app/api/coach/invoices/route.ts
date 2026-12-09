import { NextResponse } from "next/server";

import { billing } from "@/server/dal";
import { withCoach } from "@/server/guard";

export const GET = withCoach("coach.invoices.list", async ({ ctx }) => {
  const invoices = await billing.listMyInvoices(ctx);
  return NextResponse.json({ invoices });
});
