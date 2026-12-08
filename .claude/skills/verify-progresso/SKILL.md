---
name: verify-progresso
description: Start an isolated Progresso IO instance (Next.js web app with a throwaway Postgres), drive it in a real Chromium as the seeded coach, aluno, or admin, and capture screenshots, ARIA snapshots, outbox messages, and database rows as proof. Use it to confirm that a change works in the real app, to reproduce a bug in the browser, or to get mobile and desktop evidence for a user flow.
---

# Verify Progresso IO

Progresso IO is a Next.js 16 web app for coaches (personal trainers and nutritionists) and their alunos. The UI text is Brazilian Portuguese. The routes are English. The primary surface is the browser. The JSON API at `/api/*` is a secondary surface, and the pages call it through TanStack Query.

This skill starts a private instance, drives it with Playwright, and keeps the evidence. All helpers are in `.claude/skills/verify-progresso/scripts/`. Run them from the repo root.

## Rules before you start

- Do not drive the user's own dev server or the dev database (container `progresso`, port 5438). The user's data is in it.
- Do not run `pnpm build` or `pnpm test:e2e` while a verification instance runs. A build replaces `.next` under a running `next dev`, and nested API routes then return 404.
- Next 16 allows one `next dev` for each checkout. If the user's `pnpm dev` runs, `launch.sh` stops with a message. Ask the user to stop their server, or use a separate git worktree with its own `pnpm install`.
- Use `pnpm`, not `npm`.

## Launch

```bash
.claude/skills/verify-progresso/scripts/launch.sh
```

The script does these steps:

1. It refuses to continue if a `next dev` or `next build` from this checkout runs, or if Docker is not available.
2. It makes a run directory `~/.local/state/progresso-verify/runs/<run-id>/` and points the link `~/.local/state/progresso-verify/current` at it.
3. It starts a `postgres:16-alpine` container named `progresso-verify-pg-<run-id>` on the first free port from 5450. The container has the label `progresso-verify-run=<run-id>`.
4. It runs `pnpm run db:seed`, which applies the migrations and seeds the demo clinic.
5. It starts `next dev` on the first free port from 3300 in its own process group.
6. It waits until `/login` renders the text `Entrar` and `/api/test/outbox` answers.
7. It signs in each seeded role with curl and requests the main routes once, so that Turbopack compiles them before a journey starts.

Ready means that the last line is `READY run=<run-id> url=http://localhost:<port> evidence=<dir>`. A first launch takes about 1 to 3 minutes, most of it for the route compile.

The instance overrides `.env` so that nothing leaves the machine:

| Setting | Value | Effect |
| --- | --- | --- |
| `DATABASE_URL` | the throwaway container | The dev database stays untouched. |
| `ENABLE_TEST_OUTBOX` | `true` | E-mail and WhatsApp messages go to an in-memory outbox at `GET /api/test/outbox`. |
| `RESEND_API_KEY` | empty | No real e-mail is sent. |
| `WHATSAPP_PROVIDER` | `handoff` | No WhatsApp message is sent. The coach gets a "ready to send" handoff. |
| `LLM_API_KEY`, `LLM_PROVIDER` | empty, `stub` | "Gerar com IA" returns a fixed fixture. No credit is spent. |
| Turnstile, Sentry, GA, R2 keys | empty | No widget, no telemetry, and exercise image uploads answer 503. |
| `BETTER_AUTH_URL` | the instance URL | Invite links point at this instance. |

`NEXT_PUBLIC_EXERCISE_IMAGE_BASE_URL` stays as in `.env`, so catalog images load from the real CDN (read only).

Seeded accounts (password `progresso123` for all):

| Role | E-mail | Lands on |
| --- | --- | --- |
| Coach (owner of clinic "Studio Forja", slug `studio-forja`) | `coach@progresso.io` | `/coach` |
| Aluno "Ana Aluna" in the same clinic | `aluno@progresso.io` | `/student` |
| Platform admin | `admin@progresso.io` | `/admin` |

## Doctor

Run this first whenever something looks wrong. It is read-only.

```bash
.claude/skills/verify-progresso/scripts/doctor.sh [run-id]
```

Every line must start with `ok`. The checks are:

- The process group of `next dev` is alive and carries `PROGRESSO_VERIFY_RUN=<run-id>` in its environment.
- The app port is owned by that process group.
- The Postgres container runs and has the label of this run.
- `GET /api/health` answers 2xx.
- `GET /api/test/outbox` answers. If it does not, the port is not the verification server. Do not drive it.
- The seeded coach exists in the throwaway database.
- HEAD is the same as at launch. If you pulled a new migration, start a new run.

The exit code is 0 only when all checks pass.

## Drive

Write a journey as an ES module, then run it with the driver:

```bash
node .claude/skills/verify-progresso/scripts/drive.mjs <journey.mjs> [--viewport=desktop|mobile|both] [--headed]
```

The default viewport is `both`: desktop 1280×800, then mobile 390×844. Every screenshot deliverable in this repo must cover both viewports. The driver uses the Playwright Chromium in `~/.cache/ms-playwright`. The exit code is 0 only when the journey passes in every viewport.

A journey exports one default async function. The driver gives it these tools:

| Tool | Use |
| --- | --- |
| `as(role)` | Opens a new browser context and signs in through the real `/login` form. `role` is `"coach"`, `"aluno"`, `"admin"`, or `null` for an anonymous page. Returns a Playwright `page`. |
| `newPage()` | A new anonymous context, for example for the aluno who opens an invite link. |
| `step(name, fn)` | A named step. The log records `STEP`, `PASS`, or `FAIL`. On a failure the driver saves `FAIL-page<n>.png` for each open page. |
| `shot(page, name)` | Saves a full-page PNG and an ARIA snapshot (`.aria.txt`, which starts with the URL). |
| `expect` | Playwright `expect` with a 30-second timeout. |
| `outbox(to)`, `waitForMessage(to, kind)` | Read the test outbox. `to` is an e-mail or a phone number. Phones are compared by their last digits. |
| `sql(query)` | Runs a query in a read-only transaction on the throwaway database. Returns the `psql` text output. |
| `log(text)`, `unique`, `viewport`, `appUrl` | Log a line, a unique suffix for test data, the current viewport, and the base URL. |

Example (the proven journey is `.claude/skills/verify-progresso/journeys/students-register.mjs`):

```js
export default async function ({ as, step, shot, expect }) {
  let coach;
  await step("coach signs in", async () => { coach = await as("coach"); });
  await step("roster shows Ana", async () => {
    await coach.goto("/coach/students");
    await expect(coach.getByRole("heading", { name: "Alunos" })).toBeVisible();
    await expect(coach.getByText("Ana Aluna").filter({ visible: true }).first()).toBeVisible();
    await shot(coach, "roster");
  });
}
```

Put one-off journeys in the session scratchpad. Put a journey that a feature file refers to in `.claude/skills/verify-progresso/journeys/`.

Selector rules:

- Use `getByRole`, `getByLabel`, and `getByPlaceholder` with the Portuguese text that the user sees. The recipes in `features/` list the real names.
- Many screens render a desktop table and a mobile list at the same time, and hide one with CSS. Add `.filter({ visible: true })` before `.first()`, or the locator can find the hidden copy.
- The driver accepts the cookie banner before each page loads (`localStorage["progresso-cookie-consent"] = "accepted"`). The banner has `role="dialog"`, so without this a `getByRole("dialog")` can match it.

For a quick look without a script, you can also open the instance URL in Claude in Chrome and sign in with a seeded account. Use the driver for proof, because it records the steps and both viewports.

## Evidence

The evidence for a run is in `~/.local/state/progresso-verify/runs/<run-id>/evidence/`:

- `seed.log` and `server.log`: the seed output and the `next dev` log. Server errors appear in `server.log`.
- `<journey>/journey.log`: each step with a timestamp, `PASS` or `FAIL`, the SQL output, the outbox lines, and a stack trace on failure.
- `<journey>/<viewport>/NN-<name>.png` and `NN-<name>.aria.txt`: the screenshots and ARIA snapshots, in sequence.

Proof standards:

- Drive the real user path: the login form, the buttons, the links. Do not call `/api/*` directly to set up the state that you claim to prove. Do not write to the database.
- Capture the action and the result. Take a shot before the action and after it, not only the last screen.
- Verify side effects in addition to the screen. Use `sql()` for rows and `waitForMessage()` for e-mail and WhatsApp messages.
- The outbox is the only mock. It replaces Resend and WhatsApp at the boundary where the app sends to an external service, and the same code path builds the message.
- The `stub` LLM provider replaces OpenRouter. An AI journey proves the flow around the generation, not the quality of a real model.
- If a journey fails because the seed does not have a precondition, report the failure and the reason. Do not change the journey to pass.
- Give the user the absolute paths of the evidence files.

## Cleanup

```bash
.claude/skills/verify-progresso/scripts/cleanup.sh [run-id]
```

The script stops only the process group that it started, after it checks the `PROGRESSO_VERIFY_RUN` marker. It removes only the container with the label of the run. It removes the `current` link. It does not remove the evidence directory, and it lists its contents at the end. Run cleanup after a failed launch too, because a failed launch can leave a container.

To find runs that were not cleaned up:

```bash
docker ps -a --filter label=progresso-verify-run --format '{{.Names}} {{.Status}}'
```

Do not kill processes by name (for example `pkill node` or `pkill next`). The user's editor, dev server, and other projects run on this machine.

## Helpers

| Script | Invocation | Writes |
| --- | --- | --- |
| `scripts/launch.sh` | `launch.sh` | Run directory, container, `next dev` process group |
| `scripts/doctor.sh` | `doctor.sh [run-id]` | Nothing |
| `scripts/drive.mjs` | `node drive.mjs <journey.mjs> [--viewport=…] [--headed]` | Evidence for the journey |
| `scripts/sql.sh` | `sql.sh "<select …>" [run-id]` | Nothing (read-only transaction) |
| `scripts/cleanup.sh` | `cleanup.sh [run-id]` | Removes the container and the process group, keeps the evidence |

Environment overrides: `PROGRESSO_VERIFY_HOME` (state root), `VERIFY_PG_PORT` and `VERIFY_APP_PORT` (first port to try).

## Feature map

Read `features/README.md` before you drive a feature. Each feature file lists the entry points, a recipe with the real selectors, and the end state that proves the feature works.

## Known limits

- One instance for each checkout, because of the Next lockfile. Two agents cannot verify in parallel in the same checkout.
- The machine can be under heavy load. A first request to a route that was not warmed can take more than 10 seconds, and the database client then reports `CONNECT_TIMEOUT` in `server.log`. Run `doctor.sh`, then run the journey again. Add the route to the `warm` list in `launch.sh` if it is a frequent target.
- The Next dev-tools button (a round "N") shows in the lower-left corner of every screenshot and can cover content. Do not report it as an app defect.
- `next dev` serves uncommitted changes and reloads them. It is not the production build. For a bug that occurs only in production, use `pnpm test:e2e`, and only when the user asks for it.
