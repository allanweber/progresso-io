import { NextResponse } from "next/server";

import { db } from "@/db";
import { bootstrapAdminEmail, isAdminEmail } from "@/lib/roles";
import { admin } from "@/server/dal";
import { z } from "@/lib/validation";
import { apiError, authIdSchema, notFound } from "@/server/api";
import { logger } from "@/server/observability";
import { withAdmin } from "@/server/guard";

export const DELETE = withAdmin(
  "admin.admins.delete",
  { params: z.object({ id: authIdSchema }) },
  async ({ session, params: { id } }) => {
    const target = await admin.getUserById(db, id);
    if (!target || target.role !== "admin") {
      return notFound("Administrador não encontrado.");
    }

    if (target.id === session.user.id) {
      return apiError("Você não pode remover a si mesmo.", 409);
    }
    if (isAdminEmail(target.email, bootstrapAdminEmail(process.env.ADMIN_EMAIL))) {
      return apiError("O administrador principal não pode ser removido.", 409);
    }

    const result = await admin.deleteAdminAtomic(db, id);
    if (result === "not_found") return notFound("Administrador não encontrado.");
    if (result === "last_admin") {
      return apiError("A plataforma precisa de ao menos um administrador.", 409);
    }

    logger.warn("admin.deleted", { userId: id, by: session.user.id });
    return NextResponse.json({ ok: true });
  },
);
