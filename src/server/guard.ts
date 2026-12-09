import type { Session } from "@/lib/auth";
import type { z } from "@/lib/validation";
import {
  forbidden,
  notFound,
  readJson,
  unauthorized,
  validationError,
} from "@/server/api";
import { getAdminSession } from "@/server/admin";
import { type RouteHandler, withRoute } from "@/server/observability";
import { getTenantContext, type TenantContext } from "@/server/tenant";

type NoInput = Record<never, never>;

export type InputSchemas = {
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
};

type Parsed<S extends InputSchemas, K extends keyof InputSchemas> =
  S[K] extends z.ZodType ? z.output<S[K]> : undefined;

export type RouteInput<S extends InputSchemas> = {
  request: Request;
  params: Parsed<S, "params">;
  query: Parsed<S, "query">;
  body: Parsed<S, "body">;
};

type InputHandler<S extends InputSchemas, Who> = (
  input: RouteInput<S> & Who,
) => Promise<Response> | Response;

type ParseResult<S extends InputSchemas> =
  | { ok: true; input: RouteInput<S> }
  | { ok: false; response: Response };

async function parseInput<S extends InputSchemas>(
  schemas: S,
  request: Request,
  routeCtx: unknown,
): Promise<ParseResult<S>> {
  let params: unknown;
  if (schemas.params) {
    const raw = await (routeCtx as { params?: Promise<unknown> } | undefined)?.params;
    const parsed = schemas.params.safeParse(raw ?? {});
    if (!parsed.success) return { ok: false, response: notFound() };
    params = parsed.data;
  }

  let query: unknown;
  if (schemas.query) {
    const raw = Object.fromEntries(
      [...new URL(request.url).searchParams].filter(([, value]) => value !== ""),
    );
    const parsed = schemas.query.safeParse(raw);
    if (!parsed.success) return { ok: false, response: validationError(parsed.error) };
    query = parsed.data;
  }

  let body: unknown;
  if (schemas.body) {
    const json = await readJson(request);
    if (!json.ok) return { ok: false, response: json.response };
    const parsed = schemas.body.safeParse(json.data);
    if (!parsed.success) return { ok: false, response: validationError(parsed.error) };
    body = parsed.data;
  }

  return { ok: true, input: { request, params, query, body } as RouteInput<S> };
}

type Resolve<Who extends object> = () => Promise<Who | Response>;

function guarded<Who extends object>(resolve: Resolve<Who>) {
  function guard(
    name: string,
    handler: InputHandler<NoInput, Who>,
  ): RouteHandler<unknown>;
  function guard<S extends InputSchemas>(
    name: string,
    schemas: S,
    handler: InputHandler<S, Who>,
  ): RouteHandler<unknown>;
  function guard(
    name: string,
    ...args:
      | [InputHandler<InputSchemas, Who>]
      | [InputSchemas, InputHandler<InputSchemas, Who>]
  ): RouteHandler<unknown> {
    const [schemas, handler] = args.length === 1 ? [{}, args[0]] : args;
    return withRoute(name, async (request, routeCtx) => {
      const who = await resolve();
      if (who instanceof Response) return who;
      const parsed = await parseInput(schemas, request, routeCtx);
      if (!parsed.ok) return parsed.response;
      return handler({ ...parsed.input, ...who });
    });
  }
  return guard;
}

function tenantWithRole(role: TenantContext["role"]): Resolve<{ ctx: TenantContext }> {
  return async () => {
    const tenant = await getTenantContext();
    if (!tenant) return unauthorized();
    if (tenant.role !== role) return forbidden();
    return { ctx: tenant };
  };
}

export const withCoach = guarded(tenantWithRole("coach"));

export const withStudent = guarded(tenantWithRole("aluno"));

export const withAdmin = guarded<{ session: Session }>(async () => {
  const session = await getAdminSession();
  return session ? { session } : forbidden();
});
