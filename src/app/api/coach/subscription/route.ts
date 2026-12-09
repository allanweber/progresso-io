import { NextResponse } from "next/server";
import { z } from "@/lib/validation";

import { formatBRL, PLAN_PRICE_CENTS } from "@/lib/billing";
import { sendSubscriptionRequestEmail } from "@/lib/email";
import { PLAN_META, SIGNUP_PLAN_IDS } from "@/lib/plans";
import { buildPixPayload, pixReceiver } from "@/lib/pix";
import { getSession } from "@/lib/session";
import { billing, clinics } from "@/server/dal";
import { apiError, notFound } from "@/server/api";
import { withCoach } from "@/server/guard";

const subscriptionSchema = z.object({
  plan: z.enum(SIGNUP_PLAN_IDS).refine((p) => p !== "free", {
    message: "Escolha um plano pago.",
  }),
});

export const POST = withCoach(
  "coach.subscription.request",
  async ({ request, ctx }) => {
    const parsed = subscriptionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return apiError("Escolha um plano válido para assinar.", 400);
    }
    const { plan } = parsed.data;

    const result = await billing.requestSubscription(ctx, plan);
    if ("error" in result) {
      return apiError(
        "Esse plano não pode ser assinado pelo app. Fale com a gente.",
        400,
      );
    }
    const { invoice, created } = result;

    const clinic = await clinics.getClinic(ctx);
    if (!clinic) return notFound("Clínica não encontrada.");

    const receiver = pixReceiver();
    const pixPayload = receiver
      ? buildPixPayload({
          key: receiver.key,
          merchantName: receiver.merchantName,
          merchantCity: receiver.merchantCity,
          amountCents: invoice.totalCents,
          reference: String(invoice.number),
        })
      : null;

    if (created) {
      const session = await getSession();
      await sendSubscriptionRequestEmail({
        clinicName: clinic.name,
        coachName: session?.user.name ?? "Coach",
        coachEmail: session?.user.email ?? "—",
        planName: PLAN_META[plan].name,
        amount: formatBRL(PLAN_PRICE_CENTS[plan] ?? 0),
        invoiceNumber: invoice.number,
      });
    }

    return NextResponse.json({
      invoice: {
        id: invoice.id,
        number: invoice.number,
        dueDate: invoice.dueDate,
        totalCents: invoice.totalCents,
      },
      pixPayload,
      planName: PLAN_META[plan].name,
    });
  },
);
