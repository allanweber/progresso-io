# Register an aluno and activate the portal

A coach registers a new aluno, the app sends the anamnese link by WhatsApp, the coach sends the portal invite, and the aluno activates an account from the invite link.

## Sub-features

- `register-online` creates an online aluno and opens the profile.
- `register-validate` blocks a submit with empty required fields.
- `register-offline` creates an offline aluno and opens the coach anamnese form.
- `register-anamnese-link` sends the anamnese link (WhatsApp, kind `anamnesis_fill`) on registration, and no portal invite.
- `invite-send` sends the portal invite (kind `invite`) from the profile.
- `invite-activate` lets the aluno set a password from the invite link.

## How to get to it (user POV)

- Choose `Adicionar aluno` on `/coach/students`.
- Go to `/coach/students/new` directly.
- Choose `Enviar convite` on the profile of an aluno who has no portal access.
- The aluno opens the invite link from the e-mail (`/<clinic-slug>/invite/accept?token=…`).

## Driving it with drive.mjs

Preconditions:

- The baseline from `README.md`.
- The clinic is below its plan limit (the seed shows `1 / 100 alunos`).

- **Full journey.** Run `node .claude/skills/verify-progresso/scripts/drive.mjs .claude/skills/verify-progresso/journeys/students-register.mjs`. The log ends with `RESULT PASS`.
- **Roster before.** `coach.goto("/coach/students")`. The heading `Alunos` and the text `Ana Aluna` are visible.
- **Fill the form.** `coach.goto("/coach/students/new")`, then fill `getByLabel("Nome", { exact: true })`, `getByLabel("Sobrenome")`, `getByLabel("WhatsApp")`, `getByLabel("E-mail", { exact: true })`, and `getByLabel("Objetivo (opcional)")`. Wait until `locator("#anamnesisId")` does not show `Carregando` or `Nenhuma`.
- **Submit (online).** Choose `getByRole("button", { name: "Enviar convite" })`. The URL matches `/coach/students/<uuid>`, and the heading shows the full name.
- **Row stored.** `sql("select … from student where email = '<email>'")` returns `(1 row)` with `modality = online`.
- **Anamnese link.** `waitForMessage(phone, "anamnesis_fill")` returns a message with a URL on `/<slug>/anamnesis/fill?token=…`. The outbox has no `invite` for the phone or the e-mail.
- **Send invite.** On the profile, choose `getByRole("button", { name: "Enviar convite" })`. The text `Convite pronto para enviar no` appears.
- **Invite e-mail.** `waitForMessage(email, "invite")` returns the subject `Seu convite — Progresso IO` and a URL.
- **Activate.** In `newPage()`, open the invite URL. The heading `Ative seu acesso` appears. Fill `getByLabel("Senha", { exact: true })` and `getByLabel("Confirmar senha")`, then choose `Ativar acesso`. The URL matches `/<slug>/entrar?activated=1`.
- **Link stored.** `sql()` with a join from `student.user_id` to `"user".id` returns `(1 row)`.
- **Roster after.** `coach.goto("/coach/students")`. The new full name is visible.
- **Validation.** On `/coach/students/new`, choose `Enviar convite` with empty fields. `Informe o nome.` and `Informe o sobrenome.` appear and the URL stays `/coach/students/new`.
- **Offline.** Choose `getByRole("button", { name: /Offline \/ presencial/ })`. The submit button changes to `Registrar aluno`. After the submit, the URL matches `/coach/students/<uuid>/anamnesis` and `Salvar anamnese` is visible.
- **Proof.** The shots `roster-before`, `form-filled`, `profile-created`, `invite-ready`, `aluno-activated`, and `roster-after` exist in `desktop/` and `mobile/`, and `journey.log` has the SQL and outbox lines.

## Gotchas

- The anamnese template select fills in asynchronously. If you submit before it settles, the aluno is created but no `anamnesis_fill` message is sent.
- The anamnese link goes by WhatsApp and the outbox keys it by phone. The portal invite goes by e-mail. Ask the outbox for the correct recipient.
- The app stores the phone as `55` plus the digits. Compare phones by their last digits, as `outbox()` does.
- Registration does not send the portal invite. The invite goes out on the first diet or workout that the coach publishes, or with the `Enviar convite` button on the profile.
- The invite points at the clinic portal (`/<slug>/…`), not at `/login`. Read the slug from the invite URL.
- On desktop, `getByText(email).first()` can match the hidden mobile list. Add `.filter({ visible: true })`.
- The offline and validation paths are in the recipe but not in `journeys/students-register.mjs` yet.
