import { NextResponse } from "next/server";

import { z } from "@/lib/validation";
import { notifications } from "@/server/dal";
import { withCoach } from "@/server/guard";

const readBodySchema = z.object({
  ids: z.array(z.string().uuid()).max(200).optional(),
});

export const POST = withCoach(
  "notifications.markRead",
  { body: readBodySchema },
  async ({ ctx, body }) => {
    if (body.ids && body.ids.length > 0) {
      await notifications.markRead(ctx, body.ids);
    } else {
      await notifications.markAllRead(ctx);
    }

    return NextResponse.json({ ok: true, unread: await notifications.unreadCount(ctx) });
  },
);
