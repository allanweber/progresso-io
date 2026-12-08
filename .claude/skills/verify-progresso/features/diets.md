# Diet library and assignment

A coach builds a diet in the library, copies it, and assigns it to an aluno as a draft that the coach then publishes as a version.

## Sub-features

- `diet-create` builds a diet with meals and foods and saves it.
- `diet-copy` makes a copy with the suffix `(cópia)`.
- `diet-meal-duplicate` duplicates a meal below the original.
- `diet-assign` assigns a library diet to an aluno as a draft.
- `diet-publish` publishes the draft as `v1` (or as a new version).

## How to get to it (user POV)

- Choose `Dietas` in the coach sidebar (`/coach/diets`), then `Nova dieta` (`/coach/diets/new`).
- Open a diet from the list (`/coach/diets/<id>`), then choose `Criar cópia` or edit it (`/coach/diets/<id>/edit`).
- Open an aluno profile, then the diet tab (`/coach/students/<id>/diet`), then `Atribuir dieta da minha lista`.

## Driving it with drive.mjs

Preconditions:

- The baseline from `README.md`.
- The food catalog from the seed (TACO foods such as `Arroz` and `Batata`).

- **New diet.** `coach.goto("/coach/diets/new")`. Fill `getByPlaceholder("Ex.: Cutting 1800 kcal")` with a unique name. Fill the first `getByPlaceholder("Nome da refeição")`.
- **Add a food.** In the meal, search for `arroz` and choose the first result. The food row shows grams and macros.
- **Save.** Choose `getByRole("button", { name: "Salvar dieta" })`. The URL matches `/coach/diets/<uuid>` and the heading shows the name.
- **Copy.** Choose `Criar cópia`. The URL changes to a new id and the heading ends with `(cópia)`.
- **Duplicate a meal.** On `/coach/diets/<id>/edit`, choose `getByRole("button", { name: "Duplicar refeição <meal name>" })`. A new meal `<meal name> (cópia)` appears below the original. Save.
- **Assign.** As the coach, open the diet tab of a new aluno, choose `Atribuir dieta da minha lista`, search in `Buscar nas suas dietas…`, and choose the diet. A draft appears.
- **Publish.** Choose `Publicar (v1)`. The diet shows the badge `v1 vigente`.
- **Second view.** Sign in as the aluno who received the diet. The diet name is the heading on `/student`. Or run `sql("select name from diet where name = '<name>'")`.
- **Proof.** `shot()` the builder before the save, the saved diet, the copy, and the published version.

## Gotchas

- This recipe is not driven by this skill yet. The food search, the assign dialog, and the publish labels come from the source and the e2e suite. Confirm them on the first run and fix this file.
- The builder renders the meal tree only after it mounts. Wait for the meal inputs before you type.
- To publish to Ana Aluna changes the diet that the portal recipe expects. Use a new aluno from `students-register` for the assign path.
- The first publish can send the portal invite to an aluno without access. Check the outbox, but do not assert that no message was sent.
