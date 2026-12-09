import { clinics, plans } from "@/server/dal";
import { notFound } from "@/server/api";
import { withStudent } from "@/server/guard";
import { readClinicLogo } from "@/server/r2";

export const GET = withStudent("student-portal.logo", async ({ ctx }) => {
  const [clinic, { brandedPortal }] = await Promise.all([
    clinics.getClinic(ctx),
    plans.getEntitlements(ctx),
  ]);
  if (!clinic?.logoKey || !brandedPortal) return notFound();

  const file = await readClinicLogo(clinic.logoKey);
  if (!file) return notFound();

  return new Response(new Uint8Array(file.body), {
    status: 200,
    headers: {
      "content-type": file.contentType,
      "cache-control": "private, max-age=86400",
    },
  });
});
