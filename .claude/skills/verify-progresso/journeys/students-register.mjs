export default async function ({ as, newPage, step, shot, expect, waitForMessage, outbox, sql, log, unique }) {
  const email = `verify-${unique}@example.com`;
  const digits = unique.slice(-8).padStart(8, "0");
  const phone = `11 9${digits.slice(0, 4)}-${digits.slice(4)}`;
  const lastName = `Verifica${unique.slice(-5)}`;
  let coach;

  await step("coach signs in through /login", async () => {
    coach = await as("coach");
  });

  await step("roster shows the seeded aluno", async () => {
    await coach.goto("/coach/students");
    await expect(coach.getByRole("heading", { name: "Alunos" })).toBeVisible();
    await expect(coach.getByText("Ana Aluna").filter({ visible: true }).first()).toBeVisible();
    await shot(coach, "roster-before");
  });

  await step("coach fills the registration form", async () => {
    await coach.goto("/coach/students/new");
    await coach.getByLabel("Nome", { exact: true }).fill("Bruna");
    await coach.getByLabel("Sobrenome").fill(lastName);
    await coach.getByLabel("WhatsApp").fill(phone);
    await coach.getByLabel("E-mail", { exact: true }).fill(email);
    await coach.getByLabel("Objetivo (opcional)").fill("Hipertrofia");
    await expect(coach.locator("#anamnesisId")).not.toHaveText(/Carregando|Nenhuma/);
    await shot(coach, "form-filled");
  });

  await step("submit lands on the new profile", async () => {
    await coach.getByRole("button", { name: "Enviar convite" }).click();
    await coach.waitForURL(/\/coach\/students\/[0-9a-f-]{36}$/);
    await expect(coach.getByRole("heading", { name: `Bruna ${lastName}` })).toBeVisible();
    await expect(coach.getByText(email).filter({ visible: true }).first()).toBeVisible();
    await shot(coach, "profile-created");
  });

  await step("the database has exactly one row for the new aluno", async () => {
    const out = sql(`select first_name, last_name, email, phone, modality, status, clinic_id is not null as has_clinic from student where email = '${email}'`);
    log(`sql:\n${out.trim()}`);
    if (!out.includes("(1 row)")) throw new Error(`expected 1 student row for ${email}`);
  });

  await step("registration sent the anamnese link by WhatsApp, not the portal invite", async () => {
    const fill = await waitForMessage(phone, "anamnesis_fill");
    log(`outbox anamnesis_fill to=${fill.to} url=${fill.url ?? "(none)"}`);
    const kinds = [...(await outbox(phone)), ...(await outbox(email))].map((m) => m.kind);
    if (kinds.includes("invite")) throw new Error(`an invite was sent too early: ${JSON.stringify(kinds)}`);
  });

  await step("coach sends the portal invite from the profile", async () => {
    await coach.getByRole("button", { name: "Enviar convite" }).click();
    await expect(coach.getByText(/Convite pronto para enviar no/)).toBeVisible();
    await shot(coach, "invite-ready");
  });

  let inviteUrl;
  await step("the invite e-mail reached the outbox", async () => {
    const invite = await waitForMessage(email, "invite");
    inviteUrl = invite.url;
    log(`outbox invite to=${invite.to} subject="${invite.subject}"`);
    if (!inviteUrl) throw new Error("the invite has no URL");
  });

  await step("the aluno activates the account from the invite link", async () => {
    const aluno = await newPage();
    await aluno.goto(inviteUrl);
    await expect(aluno.getByRole("heading", { name: "Ative seu acesso" })).toBeVisible();
    await aluno.getByLabel("Senha", { exact: true }).fill("alunosenha123");
    await aluno.getByLabel("Confirmar senha").fill("alunosenha123");
    await aluno.getByRole("button", { name: "Ativar acesso" }).click();
    const slug = new URL(inviteUrl).pathname.split("/")[1];
    await aluno.waitForURL(new RegExp(`/${slug}/entrar\\?activated=1`));
    await shot(aluno, "aluno-activated");
  });

  await step("the student row is now linked to a login", async () => {
    const out = sql(`select s.email, u.email as login_email from student s join "user" u on u.id = s.user_id where s.email = '${email}'`);
    log(`sql:\n${out.trim()}`);
    if (!out.includes("(1 row)")) throw new Error("the student is not linked to a user after activation");
  });

  await step("the roster lists the new aluno", async () => {
    await coach.goto("/coach/students");
    await expect(coach.getByText(`Bruna ${lastName}`).filter({ visible: true }).first()).toBeVisible();
    await shot(coach, "roster-after");
  });
}
