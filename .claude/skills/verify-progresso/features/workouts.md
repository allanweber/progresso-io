# Workout library and assignment

A coach builds a workout program with fichas and exercises, sets the prescription for each exercise, and assigns the program to an aluno.

## Sub-features

- `workout-create` builds a program with one or more fichas and saves it.
- `workout-prescription` sets séries and the kind of repetitions (`Número`, `Intervalo`, `Pirâmide`, `Falha`).
- `workout-technique` shows techniques such as `Super set` and `Drop set` and the exercise detail dialog.
- `workout-copy` makes a copy with `Criar cópia`.
- `workout-assign` assigns a library program to an aluno and publishes it.

## How to get to it (user POV)

- Choose `Treinos` in the coach sidebar (`/coach/workouts`), then the new-program action (`/coach/workouts/new`).
- Open a program from the list (`/coach/workouts/<id>`).
- Open an aluno profile, then the workout tab (`/coach/students/<id>/workout`), then `Atribuir treino da minha lista`.

## Driving it with drive.mjs

Preconditions:

- The baseline from `README.md`.
- The exercise catalog from the seed (for example `agachamento`).

- **New program.** `coach.goto("/coach/workouts/new")`. Fill `getByPlaceholder("Ex.: Hipertrofia · 4x semana")` with a unique name.
- **Add a ficha.** Choose `getByRole("button", { name: "Nova ficha" })`, then fill `getByPlaceholder(/Nome da ficha/)` with `Ficha A · Pernas`.
- **Add an exercise.** Choose `Adicionar exercício`, fill `getByPlaceholder(/Buscar exercício/)` with `agachamento`, and choose the first button with that text. The buttons `Aumentar Séries` and `Diminuir Séries` appear.
- **Pyramid reps.** Choose `getByRole("button", { name: /^Tipo de repetições/ })`, then `Pirâmide`. The hint `o peso aumenta e as repetições diminuem` appears and `getByLabel("Séries")` has the value `4`. `Adicionar posição` changes it to `5`.
- **Save.** Choose `Salvar treino`. The URL matches `/coach/workouts/<uuid>` and the heading shows the name.
- **Assign.** Open the workout tab of a new aluno, choose `Atribuir treino da minha lista`, search in `Buscar nos seus treinos…`, choose the program, and publish it.
- **Second view.** Sign in as that aluno, choose the `Treino` tab on `/student`, and see the program heading and `Ficha A`.
- **Proof.** `shot()` the prescription panel, the saved program, and the aluno view.

## Gotchas

- This recipe is not driven by this skill yet. The selectors come from `e2e/workouts.spec.ts` and the source. Confirm them on the first run and fix this file.
- Exercise thumbnails load from the CDN in `NEXT_PUBLIC_EXERCISE_IMAGE_BASE_URL`. If the CDN is not reachable, the thumbnails are empty, but the flow still works.
- Custom exercise image uploads answer 503, because R2 is off in the verification instance.
- In a pyramid, `Séries` follows the number of positions and the stepper buttons disappear. Do not wait for `Aumentar Séries` after you choose `Pirâmide`.
