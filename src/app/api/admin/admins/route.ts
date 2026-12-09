import { NextResponse } from "next/server";

import { db } from "@/db";
import { adminInviteSchema } from "@/lib/admin";
import { sendAdminInviteEmail } from "@/lib/email";
import { bootstrapAdminEmail, isAdminEmail } from "@/lib/roles";
import { admin, adminInvitations } from "@/server/dal";
import { ADMIN_INVITE_TTL_DAYS } from "@/server/dal/admin-invitations";
import { appOrigin, fieldConflict } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const GET = withAdmin("admin.admins.list", async ({ session }) => {
  const bootstrap = bootstrapAdminEmail(process.env.ADMIN_EMAIL);
  const [admins, invites] = await Promise.all([
    admin.listAdmins(db),
    adminInvitations.listPendingInvites(db),
  ]);

  return NextResponse.json({
    admins: admins.map((a) => ({
      id: a.id,
      name: a.name,
      email: a.email,
      createdAt: a.createdAt.toISOString(),
      isSelf: a.id === session.user.id,
      isBootstrap: isAdminEmail(a.email, bootstrap),
    })),
    invites: invites.map((i) => ({
      id: i.id,
      name: i.name,
      email: i.email,
      createdAt: i.createdAt.toISOString(),
      expiresAt: i.expiresAt.toISOString(),
    })),
    total: admins.length,
  });
});

export const POST = withAdmin(
  "admin.admins.invite",
  { body: adminInviteSchema },
  async ({ request, session, body }) => {
    const { name, email } = body;

    if (await admin.getUserByEmail(db, email)) {
      const m = "Já existe uma conta com este e-mail.";
      return fieldConflict(m, { email: m });
    }
    if (await adminInvitations.hasPendingInvite(db, email)) {
      const m = "Já existe um convite pendente para este e-mail.";
      return fieldConflict(m, { email: m });
    }

    const { rawToken } = await adminInvitations.createAdminInvitation(db, {
      email,
      name,
      invitedByUserId: session.user.id,
    });

    const base = appOrigin(request);
    await sendAdminInviteEmail({
      email,
      firstName: name.split(" ")[0] || name,
      acceptUrl: `${base}/admin-invite/accept?token=${rawToken}`,
      expiresInDays: ADMIN_INVITE_TTL_DAYS,
    });

    logger.info("admin.invited", { email, invitedBy: session.user.id });
    return NextResponse.json({ ok: true }, { status: 201 });
  },
);
