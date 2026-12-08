# Progresso IO verification map

This directory is the maintained source for the verification of user-facing behavior in Progresso IO. Read this index before you drive the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Start an instance with `scripts/launch.sh` and wait for the `READY` line.
- Run `scripts/doctor.sh` and require that every line starts with `ok`.
- The seed gives one clinic, "Studio Forja" (slug `studio-forja`), with the coach "Thiago Coach" (`coach@progresso.io`), the aluno "Ana Aluna" (`aluno@progresso.io`), and the platform admin (`admin@progresso.io`). The password is `progresso123` for all three.
- Ana Aluna has an active diet "Cutting" (v1), an archived diet "Adaptação", and an active workout "Hipertrofia · 4x semana" with "Ficha A", "Ficha B", and "Ficha C".
- The clinic has an overdue invoice. A red banner "Fatura #2 vencida" shows on the coach pages.
- Never drive an instance that this run did not start.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say something different.
- Use ARIA roles, labels, and placeholders with the Portuguese text. Do not use CSS classes or DOM position.
- Treat every quoted name as literal. Keep accents.
- Add `.filter({ visible: true })` before `.first()` on screens that have a desktop table and a mobile list.
- Make new test data unique with the `unique` value from the driver. The data stays in the throwaway database until cleanup.
- Run every recipe in both viewports, unless the feature file says that a path exists in only one.

## Proof and skip reporting

- Capture the user action and the result, not only the final screen.
- UI proof is a screenshot and an ARIA snapshot from `shot()`, for desktop and mobile.
- Proof of a change in data is a second, read-only view: a reload, a different role, a `sql()` query, or a `waitForMessage()` read.
- Record the feature ID and the entry point in the step names.
- If a path is not reachable, report the attempted step and the missing precondition.
- Do not report an entry point as verified because a different entry point passed.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph that describes the behavior that the user sees. Then it has exactly four H2 sections, in this order:

1. `Sub-features` lists short IDs, with one line for each behavior.
2. `How to get to it (user POV)` lists every entry point for the user.
3. `Driving it with drive.mjs` starts with `Preconditions:`, then gives labeled bullets that pair each user action with the exact Playwright call and the result that you can see.
4. `Gotchas` lists traps that can waste a run or make it invalid.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

| Feature | File | Journey script | Status |
| --- | --- | --- | --- |
| Sign in and role routing | [auth-login.md](./auth-login.md) | none | Recipe only. Sign-in is proven indirectly, because every journey signs in with `as()`. |
| Register an aluno and activate the portal | [students-register.md](./students-register.md) | `journeys/students-register.mjs` | Proven on 2026-12-08, desktop and mobile. |
| Diet library and assignment | [diets.md](./diets.md) | none | Recipe only. Not driven by this skill yet. |
| Workout library and assignment | [workouts.md](./workouts.md) | none | Recipe only. Not driven by this skill yet. |
| Aluno portal | [student-portal.md](./student-portal.md) | none | Recipe only. Not driven by this skill yet. |

When you prove a recipe, save its journey in `journeys/`, then update the status in this table.

Other areas without a feature file yet: anamneses (`/coach/anamneses`), calendar (`/coach/calendar`), WhatsApp inbox (`/coach/whatsapp`), library of foods and exercises (`/coach/library`), settings and branding (`/coach/settings`), student import (`/coach/students/import`), AI generator ("Gerar com IA"), check-ins and evolution, sign-up and onboarding (`/register`, `/onboarding`), and the admin area (`/admin/*`).
