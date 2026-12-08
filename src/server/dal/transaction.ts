import type { TenantContext } from "@/server/tenant";

export function withTransaction<T>(
  ctx: TenantContext,
  run: (txCtx: TenantContext) => Promise<T>,
): Promise<T> {
  return ctx.db.transaction((tx) => run({ ...ctx, db: tx as unknown as typeof ctx.db }));
}
