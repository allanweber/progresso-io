# Domain modules return typed results, and the route maps them to HTTP

A domain module (for example `student-admission.ts`, `prescription-lifecycle.ts`, or `updateClinicSettings`) does not return HTTP responses and does not throw for an expected refusal. It returns a discriminated union: `{ ok: true, ... }` or `{ ok: false, reason }`. Each `reason` is a snake_case string literal, for example `"not_found"`, `"at_cap"`, or `"slug_taken"`. The route layer maps each reason to an HTTP status and a PT-BR message with one exhaustive `switch`.

The route layer parses the request with zod and gives typed values to the module. The route schema contains only the rules that do not depend on the plan. If a rule depends on the entitlements of the clinic, the module reads the entitlements and returns a reason for that rule. For example, `admit` returns `"contact_required"` when the plan includes WhatsApp and an online student has no contact. `updateClinicSettings` returns `"branding_locked"` in the same way.

## Considered Options

- **Throw typed errors from the module**: rejected. A refusal is a normal result, not a failure. A `switch` on a union is exhaustive at compile time. A `catch` is not.
- **Kebab-case reasons**: rejected. Most of the code base already used snake_case, so one casing gives the next module a clear rule.
- **Let the module parse an `unknown` body when the schema depends on the plan**: rejected. The module signature then hides its real input, and the domain has to carry a `ZodError` in an `"invalid"` reason.

## Consequences

- When a module adds a new reason, the compiler shows each `switch` that must handle it.
- Each module takes typed values. No route declares `body: z.unknown()`.
- If the shape of a body is wrong and a plan rule also fails, the response shows only the shape errors first. The forms check both rules before they send the body.
