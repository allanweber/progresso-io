import { and, desc, eq, inArray, max } from "drizzle-orm";

import { schema } from "@/db";
import type { DietStructure } from "@/lib/student-diets";
import type { WorkoutStructure } from "@/lib/student-workouts";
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

type ParentInsert =
  | typeof schema.studentWorkout.$inferInsert
  | typeof schema.studentDiet.$inferInsert;

type VersionInsert =
  | typeof schema.studentWorkoutVersion.$inferInsert
  | typeof schema.studentDietVersion.$inferInsert;

export type PrescriptionBody = {
  tree: WorkoutStructure | DietStructure;
  notes: string | null;
  cardio?: string | null;
};

export type StoredVersion<B extends PrescriptionBody> = B & {
  id: string;
  status: "draft" | "published";
  version: number | null;
  publishedAt: Date | null;
};

export type PrescriptionDraft<H> = {
  prescriptionId: string;
  name: string;
  versionId: string;
  isNew: boolean;
  content: H;
};

export type PrescriptionPublished<H> = {
  prescriptionId: string;
  name: string;
  versionId: string;
  version: number;
  publishedAt: string;
  content: H;
};

export type PrescriptionHistory = {
  prescriptionId: string;
  name: string;
  status: "active" | "archived";
  versions: { versionId: string; version: number; publishedAt: string }[];
};

export type PrescriptionState<H> = {
  activeId: string | null;
  current: PrescriptionPublished<H> | null;
  draft: PrescriptionDraft<H> | null;
  history: PrescriptionHistory[];
};

export type PrescriptionAdapter<B extends PrescriptionBody, Input extends { name: string }, H, StateDto, VersionDto> = {
  tables: PrescriptionTables;
  blank: B;
  body(input: Input): B;
  bodyOf(version: StoredVersion<B>): B;
  hasItems(body: B): boolean;
  allVisible(ctx: TenantContext, body: B): Promise<boolean>;
  changed(next: B & { name: string }, previous: B & { name: string }): boolean;
  template(ctx: TenantContext, templateId: string): Promise<{ name: string; body: B } | null>;
  saveAsTemplate(ctx: TenantContext, name: string, content: H): Promise<string | null>;
  hydrate(ctx: TenantContext, bodies: B[]): Promise<H[]>;
  newParent(values: { clinicId: string; studentId: string; name: string; sourceId: string | null }): ParentInsert;
  newVersion(parentId: string, body: B): VersionInsert;
  presentState(state: PrescriptionState<H>): StateDto;
  presentVersion(version: PrescriptionPublished<H>): VersionDto;
};

export type PrescriptionWriteResult =
  | { ok: true; prescriptionId: string; versionId: string }
  | { ok: false; reason: "not_found" | "has_draft" | "invalid_item" | "no_active" | "empty" };

export type PrescriptionPublishResult =
  | { ok: true; prescriptionId: string; version: number; unchanged: boolean }
  | { ok: false; reason: "not_found" | "invalid_item" | "empty" };

export type SaveAsTemplateResult =
  | { ok: true; id: string }
  | { ok: false; reason: "not_found" | "invalid_item" };

export type DeleteVersionResult =
  | { ok: true; deletedPrescription: boolean }
  | { ok: false; reason: "not_found" | "current" };

export function createPrescriptionLifecycle<
  B extends PrescriptionBody,
  Input extends { name: string },
  H,
  StateDto,
  VersionDto,
>(adapter: PrescriptionAdapter<B, Input, H, StateDto, VersionDto>) {
  const t = adapter.tables;
  const stored = (row: { id: string }) => row as StoredVersion<B>;

  async function studentInClinic(ctx: TenantContext, studentId: string): Promise<boolean> {
    const [row] = await ctx.db
      .select({ id: schema.student.id })
      .from(schema.student)
      .where(and(eq(schema.student.id, studentId), eq(schema.student.clinicId, ctx.clinicId)));
    return Boolean(row);
  }

  function ownedBy(ctx: TenantContext, studentId: string) {
    return and(eq(t.parent.clinicId, ctx.clinicId), eq(t.parent.studentId, studentId));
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

  async function latestPublished(ctx: TenantContext, parentId: string) {
    const [row] = await ctx.db
      .select()
      .from(t.version)
      .where(and(eq(t.parentId, parentId), eq(t.version.status, "published")))
      .orderBy(desc(t.version.version))
      .limit(1);
    return row ? stored(row) : null;
  }

  async function findPublished(ctx: TenantContext, studentId: string, versionId: string) {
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
    return row ? { parent: row.parent, version: stored(row.version) } : null;
  }

  async function openDraftGuard(
    ctx: TenantContext,
    studentId: string,
  ): Promise<PrescriptionWriteResult | null> {
    if (!(await studentInClinic(ctx, studentId))) return { ok: false, reason: "not_found" };
    if (await findDraft(ctx, studentId)) return { ok: false, reason: "has_draft" };
    return null;
  }

  async function createNew(
    ctx: TenantContext,
    studentId: string,
    name: string,
    sourceId: string | null,
    body: B,
  ): Promise<PrescriptionWriteResult> {
    return withTransaction(ctx, async (txCtx) => {
      const [parent] = await txCtx.db
        .insert(t.parent)
        .values(adapter.newParent({ clinicId: ctx.clinicId, studentId, name, sourceId }))
        .returning({ id: t.parent.id });
      const [version] = await txCtx.db
        .insert(t.version)
        .values(adapter.newVersion(parent.id, body))
        .returning({ id: t.version.id });
      return { ok: true, prescriptionId: parent.id, versionId: version.id };
    });
  }

  async function getState(ctx: TenantContext, studentId: string): Promise<StateDto | null> {
    if (!(await studentInClinic(ctx, studentId))) return null;

    const parents = await ctx.db
      .select({ id: t.parent.id, name: t.parent.name, status: t.parent.status })
      .from(t.parent)
      .where(ownedBy(ctx, studentId))
      .orderBy(desc(t.parent.createdAt), desc(t.parent.id));
    if (parents.length === 0) {
      return adapter.presentState({ activeId: null, current: null, draft: null, history: [] });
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
    const versions = rows.map((r) => ({ parentId: r.parentId, version: stored(r.version) }));

    const publishedByParent = new Map<string, StoredVersion<B>[]>();
    for (const { parentId, version } of versions) {
      if (version.status !== "published") continue;
      publishedByParent.set(parentId, [...(publishedByParent.get(parentId) ?? []), version]);
    }
    for (const list of publishedByParent.values()) {
      list.sort((a, b) => (b.version ?? 0) - (a.version ?? 0));
    }

    const draftRow = versions.find((v) => v.version.status === "draft") ?? null;
    const draftParent = draftRow ? parents.find((p) => p.id === draftRow.parentId)! : null;
    const active = parents.find((p) => p.status === "active") ?? null;
    const currentVersion = active ? (publishedByParent.get(active.id)?.[0] ?? null) : null;

    const hydrated = await adapter.hydrate(
      ctx,
      [draftRow?.version, currentVersion].flatMap((v) => (v ? [adapter.bodyOf(v)] : [])),
    );
    const draftContent = draftRow ? hydrated.shift() : undefined;
    const currentContent = currentVersion ? hydrated.shift() : undefined;

    return adapter.presentState({
      activeId: active?.id ?? null,
      draft:
        draftRow && draftParent
          ? {
              prescriptionId: draftParent.id,
              name: draftParent.name,
              versionId: draftRow.version.id,
              isNew: draftParent.status === "draft",
              content: draftContent!,
            }
          : null,
      current:
        active && currentVersion
          ? {
              prescriptionId: active.id,
              name: active.name,
              versionId: currentVersion.id,
              version: currentVersion.version!,
              publishedAt: currentVersion.publishedAt!.toISOString(),
              content: currentContent!,
            }
          : null,
      history: parents
        .filter((p) => (publishedByParent.get(p.id)?.length ?? 0) > 0)
        .map((p) => ({
          prescriptionId: p.id,
          name: p.name,
          status: p.status === "archived" ? "archived" : "active",
          versions: (publishedByParent.get(p.id) ?? []).map((v) => ({
            versionId: v.id,
            version: v.version!,
            publishedAt: v.publishedAt!.toISOString(),
          })),
        })),
    });
  }

  async function readPublished(
    ctx: TenantContext,
    studentId: string,
    versionId: string,
  ): Promise<PrescriptionPublished<H> | null> {
    const row = await findPublished(ctx, studentId, versionId);
    if (!row) return null;
    const [content] = await adapter.hydrate(ctx, [adapter.bodyOf(row.version)]);
    return {
      prescriptionId: row.parent.id,
      name: row.parent.name,
      versionId: row.version.id,
      version: row.version.version!,
      publishedAt: row.version.publishedAt!.toISOString(),
      content,
    };
  }

  async function getVersion(
    ctx: TenantContext,
    studentId: string,
    versionId: string,
  ): Promise<VersionDto | null> {
    const version = await readPublished(ctx, studentId, versionId);
    return version ? adapter.presentVersion(version) : null;
  }

  async function createBlankDraft(
    ctx: TenantContext,
    studentId: string,
    name: string,
  ): Promise<PrescriptionWriteResult> {
    const blocked = await openDraftGuard(ctx, studentId);
    if (blocked) return blocked;
    return createNew(ctx, studentId, name, null, adapter.blank);
  }

  async function createFromTemplate(
    ctx: TenantContext,
    studentId: string,
    templateId: string,
    name?: string,
  ): Promise<PrescriptionWriteResult> {
    const blocked = await openDraftGuard(ctx, studentId);
    if (blocked) return blocked;

    const template = await adapter.template(ctx, templateId);
    if (!template) return { ok: false, reason: "not_found" };
    if (!(await adapter.allVisible(ctx, template.body))) return { ok: false, reason: "invalid_item" };

    return createNew(ctx, studentId, name?.trim() || template.name, templateId, template.body);
  }

  async function editActive(ctx: TenantContext, studentId: string): Promise<PrescriptionWriteResult> {
    const blocked = await openDraftGuard(ctx, studentId);
    if (blocked) return blocked;

    const [active] = await ctx.db
      .select({ id: t.parent.id })
      .from(t.parent)
      .where(and(ownedBy(ctx, studentId), eq(t.parent.status, "active")));
    if (!active) return { ok: false, reason: "no_active" };

    const latest = await latestPublished(ctx, active.id);
    const [version] = await ctx.db
      .insert(t.version)
      .values(adapter.newVersion(active.id, latest ? adapter.bodyOf(latest) : adapter.blank))
      .returning({ id: t.version.id });
    return { ok: true, prescriptionId: active.id, versionId: version.id };
  }

  async function saveDraft(
    ctx: TenantContext,
    studentId: string,
    input: Input,
  ): Promise<PrescriptionWriteResult> {
    const draft = await findDraft(ctx, studentId);
    if (!draft) return { ok: false, reason: "not_found" };

    const body = adapter.body(input);
    if (!(await adapter.allVisible(ctx, body))) return { ok: false, reason: "invalid_item" };

    await withTransaction(ctx, async (txCtx) => {
      await txCtx.db
        .update(t.parent)
        .set({ name: input.name, updatedAt: new Date() })
        .where(eq(t.parent.id, draft.parent.id));
      await txCtx.db
        .update(t.version)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(t.version.id, draft.version.id));
    });
    return { ok: true, prescriptionId: draft.parent.id, versionId: draft.version.id };
  }

  async function discardDraft(ctx: TenantContext, studentId: string): Promise<boolean> {
    const draft = await findDraft(ctx, studentId);
    if (!draft) return false;

    await withTransaction(ctx, async (txCtx) => {
      await txCtx.db.delete(t.version).where(eq(t.version.id, draft.version.id));
      if (draft.parent.status === "draft") {
        await txCtx.db.delete(t.parent).where(eq(t.parent.id, draft.parent.id));
      }
    });
    return true;
  }

  async function publishDraft(
    ctx: TenantContext,
    studentId: string,
    input: Input,
  ): Promise<PrescriptionPublishResult> {
    const draft = await findDraft(ctx, studentId);
    if (!draft) return { ok: false, reason: "not_found" };

    const body = adapter.body(input);
    if (!(await adapter.allVisible(ctx, body))) return { ok: false, reason: "invalid_item" };
    if (!adapter.hasItems(body)) return { ok: false, reason: "empty" };

    const previous = await latestPublished(ctx, draft.parent.id);
    if (
      previous &&
      !adapter.changed(
        { ...body, name: input.name },
        { ...adapter.bodyOf(previous), name: draft.parent.name },
      )
    ) {
      await discardDraft(ctx, studentId);
      return { ok: true, prescriptionId: draft.parent.id, version: previous.version!, unchanged: true };
    }

    return withTransaction(ctx, async (txCtx) => {
      const [{ highest }] = await txCtx.db
        .select({ highest: max(t.version.version) })
        .from(t.version)
        .where(eq(t.parentId, draft.parent.id));
      const version = (highest ?? 0) + 1;
      const now = new Date();

      await txCtx.db
        .update(t.parent)
        .set({ name: input.name, updatedAt: now })
        .where(eq(t.parent.id, draft.parent.id));
      await txCtx.db
        .update(t.version)
        .set({
          ...body,
          status: "published",
          version,
          publishedAt: now,
          publishedBy: ctx.userId,
          updatedAt: now,
        })
        .where(eq(t.version.id, draft.version.id));

      if (draft.parent.status === "draft") {
        await txCtx.db
          .update(t.parent)
          .set({ status: "archived", updatedAt: now })
          .where(and(ownedBy(ctx, studentId), eq(t.parent.status, "active")));
        await txCtx.db
          .update(t.parent)
          .set({ status: "active", updatedAt: now })
          .where(eq(t.parent.id, draft.parent.id));
      }

      return { ok: true, prescriptionId: draft.parent.id, version, unchanged: false };
    });
  }

  async function saveAsTemplate(
    ctx: TenantContext,
    studentId: string,
    versionId?: string,
  ): Promise<SaveAsTemplateResult> {
    let sourceVersionId = versionId;
    if (!sourceVersionId) {
      const [active] = await ctx.db
        .select({ id: t.parent.id })
        .from(t.parent)
        .where(and(ownedBy(ctx, studentId), eq(t.parent.status, "active")));
      sourceVersionId = active ? (await latestPublished(ctx, active.id))?.id : undefined;
    }
    const source = sourceVersionId ? await readPublished(ctx, studentId, sourceVersionId) : null;
    if (!source) return { ok: false, reason: "not_found" };

    const id = await adapter.saveAsTemplate(ctx, source.name, source.content);
    return id ? { ok: true, id } : { ok: false, reason: "invalid_item" };
  }

  async function deleteVersion(
    ctx: TenantContext,
    studentId: string,
    versionId: string,
  ): Promise<DeleteVersionResult> {
    const row = await findPublished(ctx, studentId, versionId);
    if (!row) return { ok: false, reason: "not_found" };

    const siblings = await ctx.db
      .select({ id: t.version.id, version: t.version.version, status: t.version.status })
      .from(t.version)
      .where(eq(t.parentId, row.parent.id));

    const newestPublished = siblings
      .filter((v) => v.status === "published")
      .reduce((highest, v) => Math.max(highest, v.version ?? 0), 0);
    if (row.parent.status === "active" && (row.version.version ?? 0) === newestPublished) {
      return { ok: false, reason: "current" };
    }

    const lastOne = siblings.every((v) => v.id === versionId);
    await withTransaction(ctx, async (txCtx) => {
      await txCtx.db.delete(t.version).where(eq(t.version.id, versionId));
      if (lastOne) await txCtx.db.delete(t.parent).where(eq(t.parent.id, row.parent.id));
    });
    return { ok: true, deletedPrescription: lastOne };
  }

  return {
    getState,
    getVersion,
    readPublished,
    createBlankDraft,
    createFromTemplate,
    editActive,
    saveDraft,
    publishDraft,
    discardDraft,
    saveAsTemplate,
    deleteVersion,
  };
}
