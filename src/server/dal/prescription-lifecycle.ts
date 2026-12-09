import { and, desc, eq, inArray, max } from "drizzle-orm";

import { schema } from "@/db";
import type {
  PrescriptionDraftDto,
  PrescriptionHistoryDto,
  PrescriptionPublishedDto,
  PrescriptionStateDto,
} from "@/lib/prescriptions";
import type { TenantContext } from "@/server/tenant";
import { withTransaction } from "./transaction";

export type PrescriptionTables =
  | {
      parent: typeof schema.studentWorkout;
      version: typeof schema.studentWorkoutVersion;
      parentId: typeof schema.studentWorkoutVersion.studentWorkoutId;
    }
  | {
      parent: typeof schema.studentDiet;
      version: typeof schema.studentDietVersion;
      parentId: typeof schema.studentDietVersion.studentDietId;
    };

export type StoredVersion<B extends object> = B & {
  id: string;
  status: "draft" | "published";
  version: number | null;
  publishedAt: Date | null;
};

type PublishedVersion<B extends object> = StoredVersion<B> & {
  status: "published";
  version: number;
  publishedAt: Date;
};

function isPublished<B extends object>(
  version: StoredVersion<B>,
): version is PublishedVersion<B> {
  return (
    version.status === "published" &&
    version.version !== null &&
    version.publishedAt !== null
  );
}

export type PrescriptionAdapter<
  T extends PrescriptionTables,
  B extends object,
  Input extends { name: string },
  C extends object,
> = {
  tables: T;
  blank: B;
  fromInput(input: Input): B;
  fromStored(version: StoredVersion<B>): B;
  hasItems(body: B): boolean;
  allVisible(ctx: TenantContext, body: B): Promise<boolean>;
  changed(next: B & { name: string }, previous: B & { name: string }): boolean;
  template(
    ctx: TenantContext,
    templateId: string,
  ): Promise<{ name: string; body: B } | null>;
  saveAsTemplate(
    ctx: TenantContext,
    name: string,
    body: B,
  ): Promise<string | null>;
  hydrate(ctx: TenantContext, bodies: B[]): Promise<C[]>;
  newParent(values: {
    clinicId: string;
    studentId: string;
    name: string;
    sourceId: string | null;
  }): T["parent"]["$inferInsert"];
  newVersion(parentId: string, body: B): T["version"]["$inferInsert"];
};

export type PrescriptionWriteResult =
  | { ok: true; prescriptionId: string; versionId: string }
  | {
      ok: false;
      reason: "not_found" | "has_draft" | "invalid_item" | "no_active";
    };

export type DraftWriteResult =
  | { ok: true; prescriptionId: string; versionId: string }
  | { ok: false; reason: "not_found" | "invalid_item" };

export type PrescriptionPublishResult =
  | { ok: true; prescriptionId: string; version: number; unchanged: boolean }
  | { ok: false; reason: "not_found" | "invalid_item" | "empty" };

export type SaveAsTemplateResult =
  | { ok: true; id: string }
  | { ok: false; reason: "not_found" | "invalid_item" };

export type DiscardDraftResult =
  | { ok: true }
  | { ok: false; reason: "not_found" };

export type DeleteVersionResult =
  | { ok: true; deletedPrescription: boolean }
  | { ok: false; reason: "not_found" | "current" };

export type PrescriptionFailureReason =
  | Extract<PrescriptionWriteResult, { ok: false }>["reason"]
  | Extract<PrescriptionPublishResult, { ok: false }>["reason"]
  | Extract<SaveAsTemplateResult, { ok: false }>["reason"]
  | Extract<DeleteVersionResult, { ok: false }>["reason"];

const NOT_FOUND = { ok: false, reason: "not_found" } as const;

export function createPrescriptionLifecycle<
  T extends PrescriptionTables,
  B extends object,
  Input extends { name: string },
  C extends object,
>(adapter: PrescriptionAdapter<T, B, Input, C>) {
  const t: PrescriptionTables = adapter.tables;
  const stored = (row: { id: string }) => row as StoredVersion<B>;

  function ownedBy(ctx: TenantContext, studentId: string) {
    return and(
      eq(t.parent.clinicId, ctx.clinicId),
      eq(t.parent.studentId, studentId),
    );
  }

  function studentQuery(ctx: TenantContext, studentId: string) {
    return ctx.db
      .select({ id: schema.student.id })
      .from(schema.student)
      .where(
        and(
          eq(schema.student.id, studentId),
          eq(schema.student.clinicId, ctx.clinicId),
        ),
      );
  }

  function underStudentLock<R>(
    ctx: TenantContext,
    studentId: string,
    run: (txCtx: TenantContext) => Promise<R>,
  ): Promise<R | typeof NOT_FOUND> {
    return withTransaction(ctx, async (txCtx) => {
      const [student] = await studentQuery(txCtx, studentId).for("update");
      return student ? run(txCtx) : NOT_FOUND;
    });
  }

  async function findDraft(ctx: TenantContext, studentId: string) {
    const [row] = await ctx.db
      .select({ parent: t.parent, version: t.version })
      .from(t.version)
      .innerJoin(t.parent, eq(t.parentId, t.parent.id))
      .where(and(ownedBy(ctx, studentId), eq(t.version.status, "draft")))
      .limit(1);
    return row ? { parent: row.parent, version: stored(row.version) } : null;
  }

  async function findActive(
    ctx: TenantContext,
    studentId: string,
  ): Promise<{ id: string; name: string } | null> {
    const [row] = await ctx.db
      .select({ id: t.parent.id, name: t.parent.name })
      .from(t.parent)
      .where(and(ownedBy(ctx, studentId), eq(t.parent.status, "active")));
    return row ?? null;
  }

  async function latestPublished(
    ctx: TenantContext,
    parentId: string,
  ): Promise<PublishedVersion<B> | null> {
    const [row] = await ctx.db
      .select()
      .from(t.version)
      .where(and(eq(t.parentId, parentId), eq(t.version.status, "published")))
      .orderBy(desc(t.version.version))
      .limit(1);
    const version = row ? stored(row) : null;
    return version && isPublished(version) ? version : null;
  }

  async function findPublished(
    ctx: TenantContext,
    studentId: string,
    versionId: string,
  ) {
    const [row] = await ctx.db
      .select({ parent: t.parent, version: t.version })
      .from(t.version)
      .innerJoin(t.parent, eq(t.parentId, t.parent.id))
      .where(
        and(
          eq(t.version.id, versionId),
          ownedBy(ctx, studentId),
          eq(t.version.status, "published"),
        ),
      );
    const version = row ? stored(row.version) : null;
    return row && version && isPublished(version)
      ? { parent: row.parent, version }
      : null;
  }

  function published(
    parent: { id: string; name: string },
    version: PublishedVersion<B>,
    content: C,
  ): PrescriptionPublishedDto<C> {
    return {
      ...content,
      prescriptionId: parent.id,
      name: parent.name,
      versionId: version.id,
      version: version.version,
      publishedAt: version.publishedAt.toISOString(),
    };
  }

  async function insertVersion(
    ctx: TenantContext,
    parentId: string,
    body: B,
  ): Promise<string> {
    const [version] = await ctx.db
      .insert(t.version)
      .values(adapter.newVersion(parentId, body))
      .returning({ id: t.version.id });
    return version.id;
  }

  function openDraft(
    ctx: TenantContext,
    studentId: string,
    create: (txCtx: TenantContext) => Promise<PrescriptionWriteResult>,
  ): Promise<PrescriptionWriteResult> {
    return underStudentLock(ctx, studentId, async (txCtx) =>
      (await findDraft(txCtx, studentId))
        ? { ok: false, reason: "has_draft" }
        : create(txCtx),
    );
  }

  async function insertNew(
    txCtx: TenantContext,
    studentId: string,
    name: string,
    sourceId: string | null,
    body: B,
  ): Promise<{ ok: true; prescriptionId: string; versionId: string }> {
    const [parent] = await txCtx.db
      .insert(t.parent)
      .values(
        adapter.newParent({
          clinicId: txCtx.clinicId,
          studentId,
          name,
          sourceId,
        }),
      )
      .returning({ id: t.parent.id });
    const versionId = await insertVersion(txCtx, parent.id, body);
    return { ok: true, prescriptionId: parent.id, versionId };
  }

  async function hydrateSlots(
    ctx: TenantContext,
    slots: (StoredVersion<B> | undefined)[],
  ): Promise<(C | undefined)[]> {
    const bodies = slots.flatMap((v) => (v ? [adapter.fromStored(v)] : []));
    const contents = await adapter.hydrate(ctx, bodies);
    let next = 0;
    return slots.map((v) => (v ? contents[next++] : undefined));
  }

  async function getState(
    ctx: TenantContext,
    studentId: string,
  ): Promise<PrescriptionStateDto<C> | null> {
    const [student] = await studentQuery(ctx, studentId);
    if (!student) return null;

    const parents = await ctx.db
      .select({ id: t.parent.id, name: t.parent.name, status: t.parent.status })
      .from(t.parent)
      .where(ownedBy(ctx, studentId))
      .orderBy(desc(t.parent.createdAt), desc(t.parent.id));
    if (parents.length === 0) {
      return { activeId: null, current: null, draft: null, history: [] };
    }

    const rows = await ctx.db
      .select({ parentId: t.parentId, version: t.version })
      .from(t.version)
      .where(
        inArray(
          t.parentId,
          parents.map((p) => p.id),
        ),
      );
    const versions = rows.map((r) => ({
      parentId: r.parentId,
      version: stored(r.version),
    }));

    const publishedByParent = new Map<string, PublishedVersion<B>[]>();
    for (const { parentId, version } of versions) {
      if (!isPublished(version)) continue;
      publishedByParent.set(parentId, [
        ...(publishedByParent.get(parentId) ?? []),
        version,
      ]);
    }
    for (const list of publishedByParent.values()) {
      list.sort((a, b) => b.version - a.version);
    }

    const draftRow = versions.find((v) => v.version.status === "draft");
    const draftParent = draftRow
      ? parents.find((p) => p.id === draftRow.parentId)
      : undefined;
    const active = parents.find((p) => p.status === "active");
    const currentVersion = active
      ? publishedByParent.get(active.id)?.[0]
      : undefined;

    const [draftContent, currentContent] = await hydrateSlots(ctx, [
      draftRow?.version,
      currentVersion,
    ]);

    const draft: PrescriptionDraftDto<C> | null =
      draftRow && draftParent && draftContent
        ? {
            ...draftContent,
            prescriptionId: draftParent.id,
            name: draftParent.name,
            versionId: draftRow.version.id,
            isNew: draftParent.status === "draft",
          }
        : null;

    const history: PrescriptionHistoryDto[] = parents.flatMap((p) => {
      const list = publishedByParent.get(p.id) ?? [];
      if (list.length === 0) return [];
      return [
        {
          prescriptionId: p.id,
          name: p.name,
          status: p.status === "archived" ? "archived" : "active",
          versions: list.map((v) => ({
            versionId: v.id,
            version: v.version,
            publishedAt: v.publishedAt.toISOString(),
          })),
        },
      ];
    });

    return {
      activeId: active?.id ?? null,
      draft,
      current:
        active && currentVersion && currentContent
          ? published(active, currentVersion, currentContent)
          : null,
      history,
    };
  }

  async function getVersion(
    ctx: TenantContext,
    studentId: string,
    versionId: string,
  ): Promise<PrescriptionPublishedDto<C> | null> {
    const row = await findPublished(ctx, studentId, versionId);
    if (!row) return null;
    const [content] = await adapter.hydrate(ctx, [adapter.fromStored(row.version)]);
    return published(row.parent, row.version, content);
  }

  function createBlankDraft(
    ctx: TenantContext,
    studentId: string,
    name: string,
  ): Promise<PrescriptionWriteResult> {
    return openDraft(ctx, studentId, (txCtx) =>
      insertNew(txCtx, studentId, name, null, adapter.blank),
    );
  }

  async function createFromTemplate(
    ctx: TenantContext,
    studentId: string,
    templateId: string,
    name?: string,
  ): Promise<PrescriptionWriteResult> {
    return openDraft(ctx, studentId, async (txCtx) => {
      const template = await adapter.template(txCtx, templateId);
      if (!template) return NOT_FOUND;
      if (!(await adapter.allVisible(txCtx, template.body))) {
        return { ok: false, reason: "invalid_item" };
      }
      return insertNew(
        txCtx,
        studentId,
        name?.trim() || template.name,
        templateId,
        template.body,
      );
    });
  }

  function editActive(
    ctx: TenantContext,
    studentId: string,
  ): Promise<PrescriptionWriteResult> {
    return openDraft(ctx, studentId, async (txCtx) => {
      const active = await findActive(txCtx, studentId);
      if (!active) return { ok: false, reason: "no_active" };
      const latest = await latestPublished(txCtx, active.id);
      const versionId = await insertVersion(
        txCtx,
        active.id,
        latest ? adapter.fromStored(latest) : adapter.blank,
      );
      return { ok: true, prescriptionId: active.id, versionId };
    });
  }

  async function overwriteDraft(
    txCtx: TenantContext,
    draft: NonNullable<Awaited<ReturnType<typeof findDraft>>>,
    name: string,
    body: B,
  ): Promise<DraftWriteResult> {
    const now = new Date();
    await txCtx.db
      .update(t.parent)
      .set({ name, updatedAt: now })
      .where(eq(t.parent.id, draft.parent.id));
    await txCtx.db
      .update(t.version)
      .set({ ...body, updatedAt: now })
      .where(eq(t.version.id, draft.version.id));
    return {
      ok: true,
      prescriptionId: draft.parent.id,
      versionId: draft.version.id,
    };
  }

  function saveDraft(
    ctx: TenantContext,
    studentId: string,
    input: Input,
  ): Promise<DraftWriteResult> {
    return underStudentLock(ctx, studentId, async (txCtx) => {
      const draft = await findDraft(txCtx, studentId);
      if (!draft) return NOT_FOUND;
      const body = adapter.fromInput(input);
      if (!(await adapter.allVisible(txCtx, body))) {
        return { ok: false, reason: "invalid_item" };
      }
      return overwriteDraft(txCtx, draft, input.name, body);
    });
  }

  function writeDraft(
    ctx: TenantContext,
    studentId: string,
    input: Input,
  ): Promise<DraftWriteResult> {
    return underStudentLock(ctx, studentId, async (txCtx) => {
      const body = adapter.fromInput(input);
      if (!(await adapter.allVisible(txCtx, body))) {
        return { ok: false, reason: "invalid_item" };
      }
      const draft = await findDraft(txCtx, studentId);
      return draft
        ? overwriteDraft(txCtx, draft, input.name, body)
        : insertNew(txCtx, studentId, input.name, null, body);
    });
  }

  async function deleteDraft(
    txCtx: TenantContext,
    draft: NonNullable<Awaited<ReturnType<typeof findDraft>>>,
  ): Promise<void> {
    await txCtx.db.delete(t.version).where(eq(t.version.id, draft.version.id));
    if (draft.parent.status === "draft") {
      await txCtx.db.delete(t.parent).where(eq(t.parent.id, draft.parent.id));
    }
  }

  function discardDraft(
    ctx: TenantContext,
    studentId: string,
  ): Promise<DiscardDraftResult> {
    return underStudentLock(ctx, studentId, async (txCtx) => {
      const draft = await findDraft(txCtx, studentId);
      if (!draft) return NOT_FOUND;
      await deleteDraft(txCtx, draft);
      return { ok: true };
    });
  }

  function publishDraft(
    ctx: TenantContext,
    studentId: string,
    input: Input,
  ): Promise<PrescriptionPublishResult> {
    return underStudentLock(ctx, studentId, async (txCtx) => {
      const draft = await findDraft(txCtx, studentId);
      if (!draft) return NOT_FOUND;

      const body = adapter.fromInput(input);
      if (!(await adapter.allVisible(txCtx, body))) {
        return { ok: false, reason: "invalid_item" };
      }
      if (!adapter.hasItems(body)) return { ok: false, reason: "empty" };

      const previous = await latestPublished(txCtx, draft.parent.id);
      if (
        previous &&
        !adapter.changed(
          { ...body, name: input.name },
          { ...adapter.fromStored(previous), name: draft.parent.name },
        )
      ) {
        await deleteDraft(txCtx, draft);
        return {
          ok: true,
          prescriptionId: draft.parent.id,
          version: previous.version,
          unchanged: true,
        };
      }

      const [{ highest }] = await txCtx.db
        .select({ highest: max(t.version.version) })
        .from(t.version)
        .where(eq(t.parentId, draft.parent.id));
      const version = (highest ?? 0) + 1;
      const now = new Date();

      await txCtx.db
        .update(t.version)
        .set({
          ...body,
          status: "published",
          version,
          publishedAt: now,
          publishedBy: txCtx.userId,
          updatedAt: now,
        })
        .where(eq(t.version.id, draft.version.id));

      const isNew = draft.parent.status === "draft";
      if (isNew) {
        await txCtx.db
          .update(t.parent)
          .set({ status: "archived", updatedAt: now })
          .where(and(ownedBy(txCtx, studentId), eq(t.parent.status, "active")));
      }
      await txCtx.db
        .update(t.parent)
        .set({
          name: input.name,
          updatedAt: now,
          ...(isNew ? { status: "active" as const } : {}),
        })
        .where(eq(t.parent.id, draft.parent.id));

      return {
        ok: true,
        prescriptionId: draft.parent.id,
        version,
        unchanged: false,
      };
    });
  }

  async function templateSource(
    ctx: TenantContext,
    studentId: string,
    versionId?: string,
  ) {
    if (versionId) return findPublished(ctx, studentId, versionId);
    const active = await findActive(ctx, studentId);
    const version = active ? await latestPublished(ctx, active.id) : null;
    return active && version ? { parent: active, version } : null;
  }

  async function saveAsTemplate(
    ctx: TenantContext,
    studentId: string,
    versionId?: string,
  ): Promise<SaveAsTemplateResult> {
    const source = await templateSource(ctx, studentId, versionId);
    if (!source) return NOT_FOUND;

    const id = await adapter.saveAsTemplate(
      ctx,
      source.parent.name,
      adapter.fromStored(source.version),
    );
    return id ? { ok: true, id } : { ok: false, reason: "invalid_item" };
  }

  function deleteVersion(
    ctx: TenantContext,
    studentId: string,
    versionId: string,
  ): Promise<DeleteVersionResult> {
    return underStudentLock(ctx, studentId, async (txCtx) => {
      const row = await findPublished(txCtx, studentId, versionId);
      if (!row) return NOT_FOUND;

      const siblings = await txCtx.db
        .select({
          id: t.version.id,
          version: t.version.version,
          status: t.version.status,
        })
        .from(t.version)
        .where(eq(t.parentId, row.parent.id));

      const newestPublished = siblings
        .filter((v) => v.status === "published")
        .reduce((highest, v) => Math.max(highest, v.version ?? 0), 0);
      if (
        row.parent.status === "active" &&
        row.version.version === newestPublished
      ) {
        return { ok: false, reason: "current" };
      }

      const lastOne = siblings.every((v) => v.id === versionId);
      await txCtx.db.delete(t.version).where(eq(t.version.id, versionId));
      if (lastOne) {
        await txCtx.db.delete(t.parent).where(eq(t.parent.id, row.parent.id));
      }
      return { ok: true, deletedPrescription: lastOne };
    });
  }

  return {
    getState,
    getVersion,
    createBlankDraft,
    createFromTemplate,
    editActive,
    saveDraft,
    writeDraft,
    publishDraft,
    discardDraft,
    saveAsTemplate,
    deleteVersion,
  };
}

export type PrescriptionLifecycle<
  Input extends { name: string },
  C extends object,
> = ReturnType<
  typeof createPrescriptionLifecycle<PrescriptionTables, object, Input, C>
>;
