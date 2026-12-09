import { NextResponse } from "next/server";

import { getWhatsAppProvider } from "@/lib/whatsapp-provider";
import { plans, whatsapp } from "@/server/dal";
import { forbidden } from "@/server/api";
import { withCoach } from "@/server/guard";

export function whatsappLocked() {
  return forbidden(
    "O WhatsApp está desativado para esta clínica. Fale com o suporte para reativá-lo.",
  );
}

export const GET = withCoach("coach.whatsapp.inbox", async ({ ctx }) => {
  if (!(await plans.getEntitlements(ctx)).whatsapp) return whatsappLocked();

  const inbox = await whatsapp.getInbox(ctx);
  const provider = getWhatsAppProvider();
  return NextResponse.json({
    ...inbox,
    deliveryEnabled: provider.canDeliver,
    deliveryMode: provider.deliveryMode,
  });
});
