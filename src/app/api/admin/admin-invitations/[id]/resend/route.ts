import { NextResponse } from "next/server";

import { db } from "@/db";
import { sendAdminInviteEmail } from "@/lib/email";
import { adminInvitations } from "@/server/dal";
import { ADMIN_INVITE_TTL_DAYS } from "@/server/dal/admin-invitations";
import { appOrigin, idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const POST = withAdmin(
  "admin.adminInvitations.resend",
  { params: idParams },
  async ({ request, session, params }) => {
    const invite = await adminInvitations.getPendingInvite(db, params.id);
    if (!invite) return notFound("Convite não encontrado.");

    const { rawToken } = await adminInvitations.createAdminInvitation(db, {
      email: invite.email,
      name: invite.name,
      invitedByUserId: session.user.id,
    });

    await sendAdminInviteEmail({
      email: invite.email,
      firstName: invite.name.split(" ")[0] || invite.name,
      acceptUrl: `${appOrigin(request)}/admin-invite/accept?token=${rawToken}`,
      expiresInDays: ADMIN_INVITE_TTL_DAYS,
    });

    logger.info("admin.invite_resent", { email: invite.email, by: session.user.id });
    return NextResponse.json({ ok: true });
  },
);
