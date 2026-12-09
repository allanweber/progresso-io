import { NextResponse } from "next/server";

import { db } from "@/db";
import { adminInvitations } from "@/server/dal";
import { idParams, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const DELETE = withAdmin(
  "admin.adminInvitations.revoke",
  { params: idParams },
  async ({ session, params }) => {
    const { id } = params;

    const revoked = await adminInvitations.revokeInvite(db, id);
    if (!revoked) return notFound("Convite não encontrado.");

    logger.info("admin.invite_revoked", { invitationId: id, by: session.user.id });
    return NextResponse.json({ ok: true });
  },
);
