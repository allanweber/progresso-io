// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Session } from "@/lib/auth";
import type { TenantContext } from "@/server/tenant";

const getTenantContext = vi.fn<() => Promise<TenantContext | null>>();
vi.mock("@/server/tenant", () => ({
  getTenantContext: () => getTenantContext(),
}));

const getAdminSession = vi.fn<() => Promise<Session | null>>();
vi.mock("@/server/admin", () => ({
  getAdminSession: () => getAdminSession(),
}));

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

import { z } from "@/lib/validation";
import { idParams } from "@/server/api";
import { withAdmin, withCoach, withStudent } from "@/server/guard";

const tenant = (role: TenantContext["role"]): TenantContext => ({
  db: {} as TenantContext["db"],
  clinicId: "clinic-1",
  userId: "user-1",
  role,
});

const SESSION = { user: { id: "admin-1", role: "admin" } } as Session;

const req = () => new Request("https://app.test/api/thing");

const tenantHandler = () =>
  vi.fn<(input: { request: Request; ctx: TenantContext }) => Response>(
    () => new Response("ok"),
  );
const adminHandler = () =>
  vi.fn<(input: { request: Request; session: Session }) => Response>(
    () => new Response("ok"),
  );

beforeEach(() => {
  getTenantContext.mockReset();
  getAdminSession.mockReset();
});

describe("withCoach", () => {
  it("answers 401 without running the handler when there is no session", async () => {
    getTenantContext.mockResolvedValue(null);
    const inner = tenantHandler();

    const res = await withCoach("t.coach", inner)(req(), undefined);

    expect(res.status).toBe(401);
    expect(inner).not.toHaveBeenCalled();
  });

  it("answers 403 without running the handler for an aluno", async () => {
    getTenantContext.mockResolvedValue(tenant("aluno"));
    const inner = tenantHandler();

    const res = await withCoach("t.coach", inner)(req(), undefined);

    expect(res.status).toBe(403);
    expect(inner).not.toHaveBeenCalled();
  });

  it("runs the handler for a coach and hands it the tenant context", async () => {
    getTenantContext.mockResolvedValue(tenant("coach"));
    const inner = tenantHandler();

    const res = await withCoach("t.coach", inner)(req(), undefined);

    expect(res.status).toBe(200);
    expect(inner).toHaveBeenCalledTimes(1);
    expect(inner.mock.calls[0][0].ctx).toMatchObject({ clinicId: "clinic-1" });
  });
});

describe("withStudent", () => {
  it("answers 403 without running the handler for a coach", async () => {
    getTenantContext.mockResolvedValue(tenant("coach"));
    const inner = tenantHandler();

    const res = await withStudent("t.student", inner)(req(), undefined);

    expect(res.status).toBe(403);
    expect(inner).not.toHaveBeenCalled();
  });

  it("runs the handler for an aluno", async () => {
    getTenantContext.mockResolvedValue(tenant("aluno"));
    const inner = tenantHandler();

    const res = await withStudent("t.student", inner)(req(), undefined);

    expect(res.status).toBe(200);
    expect(inner).toHaveBeenCalledTimes(1);
  });
});

describe("withAdmin", () => {
  it("answers 403 — not 401 — without running the handler when unauthenticated", async () => {
    getAdminSession.mockResolvedValue(null);
    const inner = adminHandler();

    const res = await withAdmin("t.admin", inner)(req(), undefined);

    expect(res.status).toBe(403);
    expect(inner).not.toHaveBeenCalled();
  });

  it("runs the handler for an admin and hands it the session", async () => {
    getAdminSession.mockResolvedValue(SESSION);
    const inner = adminHandler();

    const res = await withAdmin("t.admin", inner)(req(), undefined);

    expect(res.status).toBe(200);
    expect(inner.mock.calls[0][0].session).toBe(SESSION);
  });
});

describe("declared inputs", () => {
  const schemas = {
    params: idParams,
    query: z.object({ page: z.coerce.number().int().min(1) }),
    body: z.object({ name: z.string().min(1) }),
  };
  const ID = "6f1c3c1e-8d2a-4c4b-9a43-3c2f4a5b6c7d";
  const routeCtx = (id: string) => ({ params: Promise.resolve({ id }) });
  const post = (body: string, query = "?page=2") =>
    new Request(`https://app.test/api/thing${query}`, { method: "POST", body });

  beforeEach(() => getTenantContext.mockResolvedValue(tenant("coach")));

  it("hands the parsed params, query, and body to the handler", async () => {
    const inner = vi.fn(() => new Response("ok"));

    const res = await withCoach("t.in", schemas, inner)(
      post(JSON.stringify({ name: "Ana" })),
      routeCtx(ID),
    );

    expect(res.status).toBe(200);
    expect(inner).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { id: ID },
        query: { page: 2 },
        body: { name: "Ana" },
        ctx: expect.objectContaining({ clinicId: "clinic-1" }),
      }),
    );
  });

  it("answers 404 for a malformed param without running the handler", async () => {
    const inner = vi.fn(() => new Response("ok"));

    const res = await withCoach("t.in", schemas, inner)(
      post(JSON.stringify({ name: "Ana" })),
      routeCtx("../etc/passwd"),
    );

    expect(res.status).toBe(404);
    expect(inner).not.toHaveBeenCalled();
  });

  it("answers 422 for an invalid query without running the handler", async () => {
    const inner = vi.fn(() => new Response("ok"));

    const res = await withCoach("t.in", schemas, inner)(
      post(JSON.stringify({ name: "Ana" }), "?page=0"),
      routeCtx(ID),
    );

    expect(res.status).toBe(422);
    expect(inner).not.toHaveBeenCalled();
  });

  it("answers 400 for a body that is not JSON without running the handler", async () => {
    const inner = vi.fn(() => new Response("ok"));

    const res = await withCoach("t.in", schemas, inner)(post("{"), routeCtx(ID));

    expect(res.status).toBe(400);
    expect(inner).not.toHaveBeenCalled();
  });

  it("answers 422 with field errors for an invalid body without running the handler", async () => {
    const inner = vi.fn(() => new Response("ok"));

    const res = await withCoach("t.in", schemas, inner)(
      post(JSON.stringify({ name: "" })),
      routeCtx(ID),
    );

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ fieldErrors: { name: expect.any(String) } });
    expect(inner).not.toHaveBeenCalled();
  });

  it("checks the role before it reads any input", async () => {
    getTenantContext.mockResolvedValue(tenant("aluno"));
    const inner = vi.fn(() => new Response("ok"));

    const res = await withCoach("t.in", schemas, inner)(post("{"), routeCtx("bad"));

    expect(res.status).toBe(403);
    expect(inner).not.toHaveBeenCalled();
  });

  it("hands the admin session and the parsed params to an admin handler", async () => {
    getAdminSession.mockResolvedValue(SESSION);
    const inner = vi.fn(() => new Response("ok"));

    await withAdmin("t.admin.in", { params: idParams }, inner)(req(), routeCtx(ID));

    expect(inner).toHaveBeenCalledWith(
      expect.objectContaining({ session: SESSION, params: { id: ID } }),
    );
  });
});
