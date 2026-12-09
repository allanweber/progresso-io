import { and, asc, count, desc, eq, gte, inArray, isNull, max, or, sql, type SQL } from "drizzle-orm";

import { schema, type Database, type DB } from "@/db";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { captureOutbox } from "@/lib/test-outbox";
import { studentInitials } from "@/lib/students";
import {
  isWindowOpen,
  renderTemplate,
  WHATSAPP_QUEUE_MAX_AGE_MS,
  WHATSAPP_WINDOW_MS,
  type AdminWhatsAppOverviewDto,
  type TemplateVars,
  type WhatsAppConnectionDto,
  type WhatsAppConversationDto,
  type WhatsAppInboxDto,
  type WhatsAppMessageDto,
  type WhatsAppMessageStatus,
  type WhatsAppQueuedMessageDto,
  type WhatsAppSendInput,
  type WhatsAppTemplateDto,
  type WhatsAppThreadDto,
} from "@/lib/whatsapp-inbox";
import {
  getWhatsAppProvider,
  type WhatsAppProvider,
} from "@/lib/whatsapp-provider";
import type { TenantContext } from "@/server/tenant";
import { createNotification } from "./notifications";
import { getEntitlements } from "./plans";
import { withTransaction } from "./transaction";

/**
 * WhatsApp inbox access. Clinic-scoped — every query filters by `ctx.clinicId`,
 * derived from the session, never from client input. `sendToStudent` checks the
 * plan itself; the inbox routes check it for the coach. Conversations are
 * shared clinic-wide, like every other domain table.
 *
 * The one WhatsApp rule enforced here: free-text (`type: "text"`) may be sent
 * only while the 24h customer-service window is open (derived live from the
 * conversation's `lastInboundAt`); outside it, only an **approved** template may
 * go out. Both `sendMessage` (outbound) and `ingestInboundMessage` (inbound,
 * shared by the real webhook and the dev simulate endpoint) update the
 * denormalized `last*` columns so the list renders without touching the message
 * table. Delivery itself goes through the provider port — the dev provider logs
 * and never delivers, so outbound persists as `sent`.
 */

/** Domain errors the routes map to friendly 422 messages. */
export class WhatsAppSendError extends Error {
  constructor(readonly code: "window_closed" | "invalid_template") {
    super(code);
    this.name = "WhatsAppSendError";
  }
}

export class WhatsAppInboundError extends Error {
  constructor(readonly code: "invalid_phone") {
    super(code);
    this.name = "WhatsAppInboundError";
  }
}

/** A single-line preview of a body for the conversation list. */
function preview(body: string): string {
  const oneLine = body.replace(/\s+/g, " ").trim();
  return oneLine.length > 90 ? `${oneLine.slice(0, 89)}…` : oneLine;
}

function toIso(d: Date | null): string | null {
  return d ? d.toISOString() : null;
}

function initialOutboundStatus(
  provider: WhatsAppProvider,
): WhatsAppMessageStatus {
  return provider.deliveryMode === "handoff" ? "queued" : "sent";
}

async function supersedeQueued(
  ctx: TenantContext,
  conversationId: string,
  templateKey: string,
): Promise<void> {
  await ctx.db
    .update(schema.whatsappMessage)
    .set({ status: "dismissed" })
    .where(
      and(
        eq(schema.whatsappMessage.clinicId, ctx.clinicId),
        eq(schema.whatsappMessage.conversationId, conversationId),
        eq(schema.whatsappMessage.templateKey, templateKey),
        eq(schema.whatsappMessage.status, "queued"),
      ),
    );
}

/** The row shape shared by conversation reads (conversation + optional student). */
type ConversationRow = {
  id: string;
  studentId: string | null;
  phone: string;
  lastInboundAt: Date | null;
  lastMessageAt: Date | null;
  lastMessagePreview: string | null;
  lastMessageDirection: WhatsAppConversationDto["lastMessageDirection"];
  unreadCount: number;
  studentFirst: string | null;
  studentLast: string | null;
};

function toConversationDto(
  r: ConversationRow,
  now: number,
): WhatsAppConversationDto {
  const named = r.studentId && r.studentFirst && r.studentLast;
  const lastInboundAt = toIso(r.lastInboundAt);
  return {
    id: r.id,
    studentId: r.studentId,
    name: named
      ? `${r.studentFirst} ${r.studentLast}`
      : formatPhone(r.phone) || r.phone,
    initials: named
      ? studentInitials(r.studentFirst!, r.studentLast!)
      : r.phone.slice(-2),
    phone: r.phone,
    phoneDisplay: formatPhone(r.phone) || r.phone,
    lastInboundAt,
    lastMessageAt: toIso(r.lastMessageAt),
    lastMessagePreview: r.lastMessagePreview,
    lastMessageDirection: r.lastMessageDirection,
    unreadCount: r.unreadCount,
    windowOpen: isWindowOpen(lastInboundAt, now),
  };
}

const conversationColumns = {
  id: schema.whatsappConversation.id,
  studentId: schema.whatsappConversation.studentId,
  phone: schema.whatsappConversation.phone,
  lastInboundAt: schema.whatsappConversation.lastInboundAt,
  lastMessageAt: schema.whatsappConversation.lastMessageAt,
  lastMessagePreview: schema.whatsappConversation.lastMessagePreview,
  lastMessageDirection: schema.whatsappConversation.lastMessageDirection,
  unreadCount: schema.whatsappConversation.unreadCount,
  studentFirst: schema.student.firstName,
  studentLast: schema.student.lastName,
} as const;

function toMessageDto(r: {
  id: string;
  direction: WhatsAppMessageDto["direction"];
  type: WhatsAppMessageDto["type"];
  body: string;
  templateKey: string | null;
  status: WhatsAppMessageDto["status"];
  createdAt: Date;
}): WhatsAppMessageDto {
  return {
    id: r.id,
    direction: r.direction,
    type: r.type,
    body: r.body,
    templateKey: r.templateKey,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  };
}

const messageColumns = {
  id: schema.whatsappMessage.id,
  direction: schema.whatsappMessage.direction,
  type: schema.whatsappMessage.type,
  body: schema.whatsappMessage.body,
  templateKey: schema.whatsappMessage.templateKey,
  status: schema.whatsappMessage.status,
  createdAt: schema.whatsappMessage.createdAt,
} as const;

/** This clinic's connection, or a synthetic "disconnected" when there's no row. */
export async function getConnection(
  ctx: TenantContext,
): Promise<WhatsAppConnectionDto> {
  const [row] = await ctx.db
    .select()
    .from(schema.whatsappConnection)
    .where(eq(schema.whatsappConnection.clinicId, ctx.clinicId));

  if (!row) {
    return {
      status: "disconnected",
      provider: null,
      phone: null,
      phoneDisplay: null,
      metaAccountName: null,
      connectedAt: null,
    };
  }
  return {
    status: row.status,
    provider: row.provider,
    phone: row.phone,
    phoneDisplay: row.phone ? formatPhone(row.phone) : null,
    metaAccountName: row.metaAccountName,
    connectedAt: toIso(row.connectedAt),
  };
}

/** A template resolved for a clinic (clinic-specific row, else the base row). */
export type ResolvedTemplate = { key: string; title: string; body: string };

/**
 * Resolves ONE template `key` for a clinic: the clinic's own approved row if it
 * has one, else the app-wide **base** (`clinicId is null`) approved row, else
 * null. The single source of truth used by the composer send AND every event
 * automation — so all of them are "aware" of base + clinic templates.
 */
export async function resolveTemplate(
  ctx: TenantContext,
  key: string,
): Promise<ResolvedTemplate | null> {
  const rows = await ctx.db
    .select({
      key: schema.whatsappTemplate.key,
      title: schema.whatsappTemplate.title,
      body: schema.whatsappTemplate.body,
      clinicId: schema.whatsappTemplate.clinicId,
    })
    .from(schema.whatsappTemplate)
    .where(
      and(
        eq(schema.whatsappTemplate.key, key),
        eq(schema.whatsappTemplate.status, "approved"),
        or(
          isNull(schema.whatsappTemplate.clinicId),
          eq(schema.whatsappTemplate.clinicId, ctx.clinicId),
        ),
      ),
    );
  // Prefer the clinic's own row over the base row.
  const chosen = rows.find((r) => r.clinicId === ctx.clinicId) ?? rows[0];
  return chosen
    ? { key: chosen.key, title: chosen.title, body: chosen.body }
    : null;
}

/**
 * The effective approved template catalog for a clinic: every base template,
 * with a clinic-specific row overriding the base of the same `key`. Sorted by
 * title. Powers the composer's template picker.
 */
export async function listResolvedTemplates(
  ctx: TenantContext,
): Promise<WhatsAppTemplateDto[]> {
  const rows = await ctx.db
    .select({
      id: schema.whatsappTemplate.id,
      key: schema.whatsappTemplate.key,
      title: schema.whatsappTemplate.title,
      body: schema.whatsappTemplate.body,
      status: schema.whatsappTemplate.status,
      clinicId: schema.whatsappTemplate.clinicId,
    })
    .from(schema.whatsappTemplate)
    .where(
      and(
        eq(schema.whatsappTemplate.status, "approved"),
        or(
          isNull(schema.whatsappTemplate.clinicId),
          eq(schema.whatsappTemplate.clinicId, ctx.clinicId),
        ),
      ),
    );

  // Clinic row wins over the base row for the same key.
  const byKey = new Map<string, WhatsAppTemplateDto>();
  for (const r of rows) {
    const existing = byKey.get(r.key);
    if (!existing || r.clinicId === ctx.clinicId) {
      byKey.set(r.key, {
        id: r.id,
        key: r.key,
        title: r.title,
        body: r.body,
        status: r.status,
      });
    }
  }
  return [...byKey.values()].sort((a, b) =>
    a.title.localeCompare(b.title, "pt-BR"),
  );
}

/**
 * The coach inbox: conversations (newest first) + templates + connection. The
 * `deliveryEnabled` flag is added by the route (runtime provider), not here.
 */
export async function getInbox(
  ctx: TenantContext,
): Promise<Omit<WhatsAppInboxDto, "deliveryEnabled" | "deliveryMode">> {
  const now = Date.now();
  const rows = await ctx.db
    .select(conversationColumns)
    .from(schema.whatsappConversation)
    .leftJoin(
      schema.student,
      eq(schema.student.id, schema.whatsappConversation.studentId),
    )
    .where(eq(schema.whatsappConversation.clinicId, ctx.clinicId))
    .orderBy(desc(schema.whatsappConversation.lastMessageAt));

  return {
    conversations: rows.map((r) => toConversationDto(r, now)),
    queued: await listQueued(ctx),
    recentlyOpened: await listRecentlyOpened(ctx),
    templates: await listResolvedTemplates(ctx),
    connection: await getConnection(ctx),
  };
}

/** A single conversation's full thread, or null if it isn't in this clinic. */
export async function getThread(
  ctx: TenantContext,
  conversationId: string,
): Promise<WhatsAppThreadDto | null> {
  const [conv] = await ctx.db
    .select(conversationColumns)
    .from(schema.whatsappConversation)
    .leftJoin(
      schema.student,
      eq(schema.student.id, schema.whatsappConversation.studentId),
    )
    .where(
      and(
        eq(schema.whatsappConversation.id, conversationId),
        eq(schema.whatsappConversation.clinicId, ctx.clinicId),
      ),
    );
  if (!conv) return null;

  const messages = await ctx.db
    .select(messageColumns)
    .from(schema.whatsappMessage)
    .where(
      and(
        eq(schema.whatsappMessage.clinicId, ctx.clinicId),
        eq(schema.whatsappMessage.conversationId, conversationId),
      ),
    )
    .orderBy(schema.whatsappMessage.createdAt);

  return {
    conversation: toConversationDto(conv, Date.now()),
    messages: messages.map(toMessageDto),
  };
}

/** Marks a conversation read (unread → 0). Returns false if not in this clinic. */
export async function markRead(
  ctx: TenantContext,
  conversationId: string,
): Promise<boolean> {
  const rows = await ctx.db
    .update(schema.whatsappConversation)
    .set({ unreadCount: 0, updatedAt: new Date() })
    .where(
      and(
        eq(schema.whatsappConversation.id, conversationId),
        eq(schema.whatsappConversation.clinicId, ctx.clinicId),
      ),
    )
    .returning({ id: schema.whatsappConversation.id });
  return rows.length > 0;
}

/**
 * Sends an outbound message on a conversation. Enforces the 24h window for
 * free-text and template approval, delegates delivery to the provider port,
 * persists the message (status `sent`), and updates the conversation preview.
 * Returns null if the conversation isn't in this clinic (404); throws
 * `WhatsAppSendError` on a closed window or an unapproved/unknown template.
 */
export async function sendMessage(
  ctx: TenantContext,
  conversationId: string,
  input: WhatsAppSendInput,
): Promise<WhatsAppMessageDto | null> {
  const [conv] = await ctx.db
    .select({
      id: schema.whatsappConversation.id,
      phone: schema.whatsappConversation.phone,
      lastInboundAt: schema.whatsappConversation.lastInboundAt,
      studentFirst: schema.student.firstName,
    })
    .from(schema.whatsappConversation)
    .leftJoin(
      schema.student,
      eq(schema.student.id, schema.whatsappConversation.studentId),
    )
    .where(
      and(
        eq(schema.whatsappConversation.id, conversationId),
        eq(schema.whatsappConversation.clinicId, ctx.clinicId),
      ),
    );
  if (!conv) return null;

  const provider = getWhatsAppProvider();
  const handoff = provider.deliveryMode === "handoff";
  let renderedBody: string;
  let templateKey: string | null = null;
  let providerMessageId: string | undefined;

  if (input.type === "text") {
    if (!handoff && !isWindowOpen(toIso(conv.lastInboundAt))) {
      throw new WhatsAppSendError("window_closed");
    }
    renderedBody = input.body!.trim();
    ({ providerMessageId } = await provider.sendSessionMessage(
      conv.phone,
      renderedBody,
    ));
  } else {
    // Resolve clinic-specific → base by key (approved only).
    const tpl = await resolveTemplate(ctx, input.templateKey!);
    if (!tpl) throw new WhatsAppSendError("invalid_template");
    templateKey = tpl.key;
    renderedBody = renderTemplate(tpl.body, {
      nome: conv.studentFirst ?? undefined,
    });
    ({ providerMessageId } = await provider.sendTemplateMessage(
      conv.phone,
      tpl.key,
      renderedBody,
    ));
  }

  const msg = await withTransaction(ctx, (txCtx) =>
    recordOutbound(txCtx, conversationId, {
      type: input.type,
      body: renderedBody,
      templateKey,
      providerMessageId,
    }),
  );
  return toMessageDto(msg);
}

async function recordOutbound(
  ctx: TenantContext,
  conversationId: string,
  message: {
    type: "text" | "template";
    body: string;
    templateKey: string | null;
    providerMessageId: string | undefined;
  },
) {
  const provider = getWhatsAppProvider();
  if (provider.deliveryMode === "handoff" && message.templateKey) {
    await supersedeQueued(ctx, conversationId, message.templateKey);
  }
  const now = new Date();
  const [msg] = await ctx.db
    .insert(schema.whatsappMessage)
    .values({
      clinicId: ctx.clinicId,
      conversationId,
      direction: "outbound",
      type: message.type,
      body: message.body,
      templateKey: message.templateKey,
      status: initialOutboundStatus(provider),
      providerMessageId: message.providerMessageId ?? null,
      createdByUserId: ctx.userId,
    })
    .returning(messageColumns);
  await ctx.db
    .update(schema.whatsappConversation)
    .set({
      lastMessageAt: now,
      lastMessagePreview: preview(message.body),
      lastMessageDirection: "outbound",
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.whatsappConversation.id, conversationId),
        eq(schema.whatsappConversation.clinicId, ctx.clinicId),
      ),
    );
  return msg;
}

export async function latestTemplateSends(
  ctx: TenantContext,
  keys: readonly string[],
): Promise<Map<string, Map<string, Date>>> {
  const rows = await ctx.db
    .select({
      studentId: schema.whatsappConversation.studentId,
      templateKey: schema.whatsappMessage.templateKey,
      last: max(schema.whatsappMessage.createdAt),
    })
    .from(schema.whatsappMessage)
    .innerJoin(
      schema.whatsappConversation,
      eq(schema.whatsappConversation.id, schema.whatsappMessage.conversationId),
    )
    .where(
      and(
        eq(schema.whatsappMessage.clinicId, ctx.clinicId),
        inArray(schema.whatsappMessage.templateKey, [...keys]),
      ),
    )
    .groupBy(schema.whatsappConversation.studentId, schema.whatsappMessage.templateKey);

  const byStudent = new Map<string, Map<string, Date>>();
  for (const row of rows) {
    if (!row.studentId || !row.templateKey || !row.last) continue;
    const sends = byStudent.get(row.studentId) ?? new Map<string, Date>();
    sends.set(row.templateKey, row.last);
    byStudent.set(row.studentId, sends);
  }
  return byStudent;
}

export type StudentTemplate = { key: string; vars?: TemplateVars; outboxKind?: string };

export type SendToStudentResult =
  | { ok: true; conversationId: string; messageId: string }
  | { ok: false; reason: "no_whatsapp" | "no_phone" | "offline" | "no_template" };

export async function sendToStudent(
  ctx: TenantContext,
  studentId: string,
  { key, vars = {}, outboxKind = key }: StudentTemplate,
): Promise<SendToStudentResult> {
  if (!(await getEntitlements(ctx)).whatsapp) return { ok: false, reason: "no_whatsapp" };

  const [student] = await ctx.db
    .select({
      phone: schema.student.phone,
      firstName: schema.student.firstName,
      modality: schema.student.modality,
    })
    .from(schema.student)
    .where(
      and(
        eq(schema.student.id, studentId),
        eq(schema.student.clinicId, ctx.clinicId),
      ),
    );
  const phone = student?.phone;
  if (!phone) return { ok: false, reason: "no_phone" };
  if (student.modality !== "online") return { ok: false, reason: "offline" };

  const tpl = await resolveTemplate(ctx, key);
  if (!tpl) return { ok: false, reason: "no_template" };

  const body = renderTemplate(tpl.body, {
    nome: vars.nome ?? student.firstName,
    periodo: vars.periodo,
    link: vars.link,
  });
  if (vars.link) {
    captureOutbox({ to: phone, subject: "WhatsApp", kind: outboxKind, url: vars.link });
  }

  const { providerMessageId } = await getWhatsAppProvider().sendTemplateMessage(
    phone,
    tpl.key,
    body,
  );

  return withTransaction(ctx, async (txCtx) => {
    const [conv] = await txCtx.db
      .insert(schema.whatsappConversation)
      .values({ clinicId: ctx.clinicId, studentId, phone })
      .onConflictDoUpdate({
        target: [schema.whatsappConversation.clinicId, schema.whatsappConversation.phone],
        set: { updatedAt: new Date() },
      })
      .returning({ id: schema.whatsappConversation.id });
    const msg = await recordOutbound(txCtx, conv.id, {
      type: "template",
      body,
      templateKey: tpl.key,
      providerMessageId,
    });
    return { ok: true, conversationId: conv.id, messageId: msg.id };
  });
}

/**
 * Ingests an inbound message — the shared path for the real webhook and the dev
 * simulate endpoint. Resolves the thread by normalized phone (creating it, and
 * linking a student whose number matches, when absent), appends the inbound
 * message, and **reopens the 24h window** (`lastInboundAt = now`) while bumping
 * the unread counter. The student is always derived from the phone — never
 * passed in — exactly as a production webhook will behave.
 */
export async function ingestInboundMessage(
  ctx: TenantContext,
  event: { from: string; body: string; providerMessageId?: string },
): Promise<{ conversationId: string }> {
  const phone = normalizePhone(event.from);
  if (!phone) throw new WhatsAppInboundError("invalid_phone");

  let [conv] = await ctx.db
    .select({
      id: schema.whatsappConversation.id,
      unreadCount: schema.whatsappConversation.unreadCount,
      studentId: schema.whatsappConversation.studentId,
    })
    .from(schema.whatsappConversation)
    .where(
      and(
        eq(schema.whatsappConversation.clinicId, ctx.clinicId),
        eq(schema.whatsappConversation.phone, phone),
      ),
    );

  // The matched student's name, resolved once, for the notification below.
  let contactName: string | null = null;

  if (!conv) {
    const [student] = await ctx.db
      .select({
        id: schema.student.id,
        firstName: schema.student.firstName,
        lastName: schema.student.lastName,
      })
      .from(schema.student)
      .where(
        and(
          eq(schema.student.clinicId, ctx.clinicId),
          eq(schema.student.phone, phone),
        ),
      );
    const [created] = await ctx.db
      .insert(schema.whatsappConversation)
      .values({
        clinicId: ctx.clinicId,
        studentId: student?.id ?? null,
        phone,
      })
      .returning({ id: schema.whatsappConversation.id });
    conv = { id: created.id, unreadCount: 0, studentId: student?.id ?? null };
    if (student) contactName = `${student.firstName} ${student.lastName}`;
  }

  // Coalesce the bell: only notify when the thread transitions 0 → unread, so a
  // rapid back-and-forth rings once (until the coach opens it, resetting unread).
  const wasUnreadZero = conv.unreadCount === 0;

  const now = new Date();
  await ctx.db.insert(schema.whatsappMessage).values({
    clinicId: ctx.clinicId,
    conversationId: conv.id,
    direction: "inbound",
    type: "text",
    body: event.body,
    status: "delivered",
    providerMessageId: event.providerMessageId ?? null,
  });

  await ctx.db
    .update(schema.whatsappConversation)
    .set({
      lastInboundAt: now,
      lastMessageAt: now,
      lastMessagePreview: preview(event.body),
      lastMessageDirection: "inbound",
      unreadCount: sql`${schema.whatsappConversation.unreadCount} + 1`,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.whatsappConversation.id, conv.id),
        eq(schema.whatsappConversation.clinicId, ctx.clinicId),
      ),
    );

  if (wasUnreadZero) {
    // Resolve the contact's display name (student name, else formatted phone).
    if (!contactName && conv.studentId) {
      const [s] = await ctx.db
        .select({
          firstName: schema.student.firstName,
          lastName: schema.student.lastName,
        })
        .from(schema.student)
        .where(
          and(
            eq(schema.student.id, conv.studentId),
            eq(schema.student.clinicId, ctx.clinicId),
          ),
        );
      if (s) contactName = `${s.firstName} ${s.lastName}`;
    }
    await createNotification(ctx.db, {
      clinicId: ctx.clinicId,
      type: "whatsapp_received",
      data: {
        conversationId: conv.id,
        studentId: conv.studentId,
        contactName: contactName ?? (formatPhone(phone) || phone),
        preview: preview(event.body),
      },
    });
  }

  return { conversationId: conv.id };
}

/**
 * Conversations awaiting a coach reply (unanswered inbound) for the dashboard
 * "WhatsApp aguardando" widget, newest first. Empty for a clinic with no
 * WhatsApp activity (e.g. a Free clinic).
 */
export async function listWaiting(
  ctx: TenantContext,
  limit = 5,
): Promise<WhatsAppConversationDto[]> {
  const now = Date.now();
  const rows = await ctx.db
    .select(conversationColumns)
    .from(schema.whatsappConversation)
    .leftJoin(
      schema.student,
      eq(schema.student.id, schema.whatsappConversation.studentId),
    )
    .where(
      and(
        eq(schema.whatsappConversation.clinicId, ctx.clinicId),
        gte(schema.whatsappConversation.unreadCount, 1),
      ),
    )
    .orderBy(desc(schema.whatsappConversation.lastMessageAt))
    .limit(limit);
  return rows.map((r) => toConversationDto(r, now));
}

/**
 * How many conversations are awaiting a coach reply (unanswered inbound) — the
 * total, uncapped, for the sidebar WhatsApp badge. Clinic-scoped; 0 for a clinic
 * with no waiting conversations.
 */
export async function countWaiting(ctx: TenantContext): Promise<number> {
  const [row] = await ctx.db
    .select({ n: count() })
    .from(schema.whatsappConversation)
    .where(
      and(
        eq(schema.whatsappConversation.clinicId, ctx.clinicId),
        gte(schema.whatsappConversation.unreadCount, 1),
      ),
    );
  return row?.n ?? 0;
}

function activeQueueFilter(ctx: TenantContext) {
  return and(
    eq(schema.whatsappMessage.clinicId, ctx.clinicId),
    eq(schema.whatsappMessage.direction, "outbound"),
    eq(schema.whatsappMessage.status, "queued"),
    gte(
      schema.whatsappMessage.createdAt,
      new Date(Date.now() - WHATSAPP_QUEUE_MAX_AGE_MS),
    ),
  );
}

export async function listQueued(
  ctx: TenantContext,
  limit = 50,
): Promise<WhatsAppQueuedMessageDto[]> {
  return selectQueueItems(
    ctx,
    activeQueueFilter(ctx),
    asc(schema.whatsappMessage.createdAt),
    limit,
  );
}

export async function listRecentlyOpened(
  ctx: TenantContext,
  limit = 10,
): Promise<WhatsAppQueuedMessageDto[]> {
  return selectQueueItems(
    ctx,
    and(
      eq(schema.whatsappMessage.clinicId, ctx.clinicId),
      eq(schema.whatsappMessage.status, "handed_off"),
      gte(
        schema.whatsappMessage.createdAt,
        new Date(Date.now() - WHATSAPP_QUEUE_MAX_AGE_MS),
      ),
    ),
    desc(schema.whatsappMessage.createdAt),
    limit,
  );
}

async function selectQueueItems(
  ctx: TenantContext,
  filter: SQL | undefined,
  order: SQL,
  limit: number,
): Promise<WhatsAppQueuedMessageDto[]> {
  const rows = await ctx.db
    .select({
      id: schema.whatsappMessage.id,
      conversationId: schema.whatsappMessage.conversationId,
      body: schema.whatsappMessage.body,
      templateKey: schema.whatsappMessage.templateKey,
      createdAt: schema.whatsappMessage.createdAt,
      studentId: schema.whatsappConversation.studentId,
      phone: schema.whatsappConversation.phone,
      studentFirst: schema.student.firstName,
      studentLast: schema.student.lastName,
    })
    .from(schema.whatsappMessage)
    .innerJoin(
      schema.whatsappConversation,
      eq(schema.whatsappConversation.id, schema.whatsappMessage.conversationId),
    )
    .leftJoin(
      schema.student,
      eq(schema.student.id, schema.whatsappConversation.studentId),
    )
    .where(filter)
    .orderBy(order)
    .limit(limit);

  return rows.map((r) => {
    const named = r.studentId && r.studentFirst && r.studentLast;
    return {
      id: r.id,
      conversationId: r.conversationId,
      studentId: r.studentId,
      name: named
        ? `${r.studentFirst} ${r.studentLast}`
        : formatPhone(r.phone) || r.phone,
      initials: named
        ? studentInitials(r.studentFirst!, r.studentLast!)
        : r.phone.slice(-2),
      phone: r.phone,
      body: r.body,
      templateKey: r.templateKey,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

export async function countQueued(ctx: TenantContext): Promise<number> {
  const [row] = await ctx.db
    .select({ n: count() })
    .from(schema.whatsappMessage)
    .where(activeQueueFilter(ctx));
  return row?.n ?? 0;
}

export async function countAwaitingCoach(ctx: TenantContext): Promise<number> {
  const [waiting, queued] = await Promise.all([
    countWaiting(ctx),
    countQueued(ctx),
  ]);
  return waiting + queued;
}

async function resolveQueued(
  ctx: TenantContext,
  messageId: string,
  next: "handed_off" | "dismissed",
): Promise<WhatsAppMessageDto | null> {
  const scope = and(
    eq(schema.whatsappMessage.id, messageId),
    eq(schema.whatsappMessage.clinicId, ctx.clinicId),
    eq(schema.whatsappMessage.direction, "outbound"),
  );
  const [updated] = await ctx.db
    .update(schema.whatsappMessage)
    .set({ status: next })
    .where(and(scope, eq(schema.whatsappMessage.status, "queued")))
    .returning(messageColumns);
  if (updated) return toMessageDto(updated);

  const [existing] = await ctx.db
    .select(messageColumns)
    .from(schema.whatsappMessage)
    .where(scope);
  return existing ? toMessageDto(existing) : null;
}

export function markHandedOff(ctx: TenantContext, messageId: string) {
  return resolveQueued(ctx, messageId, "handed_off");
}

export async function withdrawQueued(
  ctx: { db: Database; clinicId: string },
  studentId: string,
  templateKeys?: readonly string[],
): Promise<void> {
  await ctx.db
    .update(schema.whatsappMessage)
    .set({ status: "dismissed" })
    .where(
      and(
        eq(schema.whatsappMessage.clinicId, ctx.clinicId),
        eq(schema.whatsappMessage.status, "queued"),
        inArray(
          schema.whatsappMessage.conversationId,
          ctx.db
            .select({ id: schema.whatsappConversation.id })
            .from(schema.whatsappConversation)
            .where(
              and(
                eq(schema.whatsappConversation.clinicId, ctx.clinicId),
                eq(schema.whatsappConversation.studentId, studentId),
              ),
            ),
        ),
        templateKeys
          ? inArray(schema.whatsappMessage.templateKey, [...templateKeys])
          : undefined,
      ),
    );
}

export function dismissQueued(ctx: TenantContext, messageId: string) {
  return resolveQueued(ctx, messageId, "dismissed");
}

/**
 * The platform-admin per-tenant WhatsApp overview — the ONE cross-tenant read
 * here (guarded by `getAdminSession()` in its route, not by a TenantContext).
 * Per clinic: connection status + display number (from `whatsapp_connection`),
 * messages this calendar month, and currently-open 24h windows — both computed
 * live from the message/conversation tables.
 */
export async function getAdminOverview(
  db: DB,
): Promise<AdminWhatsAppOverviewDto> {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const windowThreshold = new Date(now.getTime() - WHATSAPP_WINDOW_MS);

  const clinics = await db
    .select({ id: schema.clinic.id, name: schema.clinic.name })
    .from(schema.clinic);

  const connections = await db
    .select({
      clinicId: schema.whatsappConnection.clinicId,
      status: schema.whatsappConnection.status,
      phone: schema.whatsappConnection.phone,
    })
    .from(schema.whatsappConnection);
  const connByClinic = new Map(connections.map((c) => [c.clinicId, c]));

  const msgCounts = await db
    .select({
      clinicId: schema.whatsappMessage.clinicId,
      n: count(),
    })
    .from(schema.whatsappMessage)
    .where(gte(schema.whatsappMessage.createdAt, monthStart))
    .groupBy(schema.whatsappMessage.clinicId);
  const msgByClinic = new Map(msgCounts.map((m) => [m.clinicId, m.n]));

  const winCounts = await db
    .select({
      clinicId: schema.whatsappConversation.clinicId,
      n: count(),
    })
    .from(schema.whatsappConversation)
    .where(gte(schema.whatsappConversation.lastInboundAt, windowThreshold))
    .groupBy(schema.whatsappConversation.clinicId);
  const winByClinic = new Map(winCounts.map((w) => [w.clinicId, w.n]));

  const tenants = clinics
    .map((c) => {
      const conn = connByClinic.get(c.id);
      return {
        clinicId: c.id,
        name: c.name,
        phoneDisplay: conn?.phone ? formatPhone(conn.phone) : null,
        status: conn?.status ?? ("disconnected" as const),
        messagesThisMonth: msgByClinic.get(c.id) ?? 0,
        openWindows: winByClinic.get(c.id) ?? 0,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  return {
    tenants,
    connectedCount: tenants.filter((t) => t.status === "connected").length,
    totalMessagesThisMonth: tenants.reduce(
      (s, t) => s + t.messagesThisMonth,
      0,
    ),
    totalOpenWindows: tenants.reduce((s, t) => s + t.openWindows, 0),
  };
}
