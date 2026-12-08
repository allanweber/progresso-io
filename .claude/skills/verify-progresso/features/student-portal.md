# Aluno portal

An aluno signs in and sees the active diet, the active workout, earlier diets in read-only mode, and the check-in and evolution tabs.

## Sub-features

- `portal-diet` shows the active diet with its meals and foods.
- `portal-food-detail` opens a food dialog with `Distribuição de macros` and `Substituições equivalentes`.
- `portal-diet-history` shows `Dietas anteriores` and opens an earlier diet as `somente leitura`.
- `portal-workout` shows the active program and its fichas on the `Treino` tab.
- `portal-technique` opens a technique detail such as `Técnica: Drop set`.
- `portal-checkin` and `portal-evolution` open the `Check-in` and `Evolução` tabs.

## How to get to it (user POV)

- Sign in as the aluno on `/login` or on `/studio-forja/entrar`. The app opens `/student`.
- Choose the tabs `Dieta`, `Treino`, `Check-in`, and `Evolução`.

## Driving it with drive.mjs

Preconditions:

- The baseline from `README.md`. Ana Aluna has the active diet `Cutting` and the archived diet `Adaptação`.

- **Diet tab.** `aluno = await as("aluno")`. The heading `Cutting`, the text `v1 vigente`, the meal `Café da manhã`, and a food that contains `Arroz` are visible.
- **Food detail.** Choose `getByRole("button", { name: /Arroz/ }).first()`. A dialog has `Distribuição de macros`, `Substituições equivalentes`, and a food that contains `Batata`.
- **History.** Close the dialog. The text `Dietas anteriores` is visible. Choose `getByRole("button", { name: /Adaptação/ })`. A dialog shows `somente leitura`.
- **Workout tab.** Choose `getByRole("button", { name: "Treino" }).first()`. A heading that contains `Hipertrofia` and the text `Ficha A` are visible.
- **Technique.** Choose the first text `Drop set`. A dialog shows `Técnica: Drop set`.
- **Check-in and Evolução.** Choose each tab and `shot()` the result.
- **Proof.** `shot()` each tab and each dialog in both viewports.

## Gotchas

- This recipe is not driven by this skill yet. The selectors come from `e2e/student.spec.ts`. Confirm them on the first run and fix this file.
- The cookie banner also has `role="dialog"`. The driver accepts it before the page loads. If you open a page without the driver, scope `getByRole("dialog")` with a text filter.
- Other journeys can change what Ana sees. Run the portal recipe on a fresh instance, or before a journey that publishes to Ana.
