import { NextResponse } from "next/server";

import { fieldErrors, type FieldErrors, z } from "@/lib/validation";

/**
 * Small helpers for JSON API route handlers so responses stay consistent:
 * errors are always `{ error }` (plus `{ fieldErrors }` for validation), with
 * PT-BR messages. Every handler still validates input with zod and derives the
 * tenant from the session — these only shape the response.
 */

export function apiError(message: string, status: number): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

/** 401 for unauthenticated / tenant-less requests. */
export function unauthorized(): NextResponse {
  return apiError("Não autenticado.", 401);
}

/** 403 for an authenticated user who lacks the required role (e.g. non-admin). */
export function forbidden(
  message = "Acesso restrito ao administrador.",
): NextResponse {
  return apiError(message, 403);
}

/** 404 for a resource missing in this clinic (or a hidden test route). */
export function notFound(message = "Não encontrado."): NextResponse {
  return apiError(message, 404);
}

/**
 * 409 conflict that also carries per-field messages, so a duplicate-value error
 * (e.g. an e-mail/WhatsApp already used) renders under the offending field
 * instead of only in a generic banner.
 */
export function fieldConflict(
  message: string,
  fields: FieldErrors,
): NextResponse {
  return NextResponse.json({ error: message, fieldErrors: fields }, { status: 409 });
}

export function fieldInvalid(fields: FieldErrors): NextResponse {
  return NextResponse.json(
    { error: "Verifique os campos informados.", fieldErrors: fields },
    { status: 422 },
  );
}

/** 422 with per-field messages from a failed zod parse. */
export function validationError(error: z.ZodError): NextResponse {
  return fieldInvalid(fieldErrors(error));
}

/**
 * Reads a JSON body, returning either the parsed value or a ready-made 400 —
 * so handlers stay `const body = await readJson(request); if (!body.ok) return
 * body.response;`.
 */
export async function readJson(
  request: Request,
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  try {
    return { ok: true, data: await request.json() };
  } catch {
    return { ok: false, response: apiError("Corpo da requisição inválido.", 400) };
  }
}

export const uuidSchema = z.string().uuid();

export const idParams = z.object({ id: uuidSchema });

export const versionParams = z.object({ id: uuidSchema, versionId: uuidSchema });

/** Whether a route param is a well-formed UUID (guards DB lookups). */
export function isUuid(value: string): boolean {
  return uuidSchema.safeParse(value).success;
}

// Better Auth generates opaque text ids for `user.id` (not UUIDs), so `isUuid`
// cannot guard them. Bound the shape instead: a plausible id is a non-empty run
// of URL-safe id characters. This is a cheap shape check, NOT authorization —
// every caller still gates on the session and scopes by tenant.
export const authIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);


export function appOrigin(request: Request): string {
  return process.env.BETTER_AUTH_URL ?? new URL(request.url).origin;
}
