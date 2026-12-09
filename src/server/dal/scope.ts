import { eq, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import type { TenantContext } from "@/server/tenant";

const MAX_PAGE_SIZE = 100;

export function visibleTo(ctx: Pick<TenantContext, "clinicId">, clinicId: AnyPgColumn): SQL {
  return or(isNull(clinicId), eq(clinicId, ctx.clinicId))!;
}

export function tokenMatches(text: AnyPgColumn | SQL, term: string | undefined): SQL[] {
  const trimmed = term?.trim();
  if (!trimmed) return [];
  return trimmed
    .split(/\s+/)
    .map((token) => sql`${text} like '%' || unaccent(lower(${token})) || '%'`);
}

export function unaccented(column: AnyPgColumn): SQL {
  return sql`unaccent(lower(${column}))`;
}

export function pageWindow(
  params: { page?: number; pageSize?: number },
  defaultSize: number,
) {
  const page = Math.max(1, Math.trunc(params.page ?? 1));
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Math.trunc(params.pageSize ?? defaultSize)),
  );
  return { page, pageSize, offset: (page - 1) * pageSize };
}
