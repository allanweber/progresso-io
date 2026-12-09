import { NextResponse } from "next/server";

import { clinics, plans } from "@/server/dal";
import { apiError } from "@/server/api";
import { withCoach } from "@/server/guard";
import { receiveClinicLogo } from "@/server/r2";

export const POST = withCoach(
  "coach.settings.logo",
  async ({ request, ctx }) => {
    if (!(await plans.getEntitlements(ctx)).brandedPortal) {
      return apiError(
        "O portal personalizado está disponível apenas nos planos pagos.",
        403,
      );
    }

    const result = await receiveClinicLogo(request);
    if (!result.ok) return result.response;

    await clinics.setClinicLogoKey(ctx, result.key);
    return NextResponse.json({ hasLogo: true });
  },
);
