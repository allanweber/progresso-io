# Sign in and role routing

A user signs in with e-mail and password on `/login`, and the app sends each role to its own area. A visitor without a session who opens a protected area goes back to the login screen.

## Sub-features

- `login-coach` signs in the coach and opens `/coach`.
- `login-aluno` signs in the aluno and opens `/student`.
- `login-admin` signs in the admin and opens `/admin`.
- `login-wrong-password` rejects a wrong password and stays on `/login`.
- `login-guard` sends a visitor without a session from `/coach`, `/student`, or `/admin` to the login screen.
- `login-links` shows `Entrar com Google`, `Criar conta grátis`, and `Esqueci a senha`.
- `logout` signs out with `Sair` and clears the cached data.

## How to get to it (user POV)

- Open `/login` directly.
- Open a protected route without a session. The app shows the login screen.
- The clinic portal login at `/<clinic-slug>/entrar` (for alunos of a clinic, for example `/studio-forja/entrar`).
- Choose `Sair` in the top bar of an area to sign out.

## Driving it with drive.mjs

Preconditions:

- The baseline from `README.md`.

- **Login screen.** `page = await as(null)`, then `page.goto("/login")`. The heading `Bem-vindo de volta` is visible, and so are the button `Entrar com Google` and the links `Criar conta grátis` and `Esqueci a senha`.
- **Sign in for each role.** `await as("coach")`, `await as("aluno")`, and `await as("admin")`. Each call fills `getByLabel("E-mail")` and `getByLabel("Senha")`, chooses `getByRole("button", { name: "Entrar", exact: true })`, and waits for `/coach`, `/student`, or `/admin`.
- **Wrong password.** On an anonymous page, fill the coach e-mail and the password `errada123`, then choose `Entrar`. The URL stays `/login` and an error message appears.
- **Guard.** On an anonymous page, `goto("/coach")`, `goto("/student")`, and `goto("/admin")`. Each time the heading `Bem-vindo de volta` is visible.
- **Sign out.** As the coach, choose `getByRole("button", { name: "Sair" })`. The login screen appears. Then `goto("/coach")` shows the login screen again.
- **Proof.** `shot()` the login screen, the wrong-password state, and the landing page of each role.

## Gotchas

- The exact text of the wrong-password message is not confirmed in this map yet. Assert the URL and a visible alert, and record the text in this file after the first run.
- The `Entrar com Google` button shows when `GOOGLE_CLIENT_ID` is in `.env`. Do not choose it. It goes to Google.
- `getByLabel("Senha")` is not exact. On screens with `Confirmar senha`, use `{ exact: true }`.
- An aluno who activated from an invite returns to `/<slug>/entrar?activated=1`, not to `/login`.
