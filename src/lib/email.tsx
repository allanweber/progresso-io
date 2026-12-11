import "server-only";

import { render } from "@react-email/render";
import { Resend } from "resend";

import {
  ADMIN_INVITE_EMAIL_SUBJECT,
  AdminInviteEmail,
} from "@/components/emails/admin-invite-email";
import {
  ANAMNESIS_EMAIL_SUBJECT,
  AnamnesisEmail,
} from "@/components/emails/anamnesis-email";
import {
  COACH_INVITE_EMAIL_SUBJECT,
  CoachInviteEmail,
} from "@/components/emails/coach-invite-email";
import {
  INVITE_EMAIL_SUBJECT,
  InviteEmail,
} from "@/components/emails/invite-email";
import {
  INVOICE_DUE_EMAIL_SUBJECT,
  InvoiceDueEmail,
} from "@/components/emails/invoice-due-email";
import {
  OTP_EMAIL_COPY,
  OtpEmail,
  type OtpEmailType,
} from "@/components/emails/otp-email";
import { captureOutbox } from "@/lib/test-outbox";
import { logger } from "@/server/observability";

export type { OtpEmailType };

type SendOtpArgs = {
  email: string;
  otp: string;
  type: OtpEmailType;
};

const FROM = process.env.EMAIL_FROM ?? "Progresso Coach <no-reply@progressocoach.com>";

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

async function deliver(
  client: Resend,
  payload: Parameters<Resend["emails"]["send"]>[0],
  fields: Record<string, unknown>,
): Promise<void> {
  const { error } = await client.emails.send(payload);
  if (error) {
    logger.error("email.send_failed", { err: error, ...fields });
    return;
  }
  logger.info("email.sent", fields);
}

/** Renders the OTP e-mail to HTML + plain text. Exported for testing. */
export async function renderOtpEmail(
  otp: string,
  type: OtpEmailType,
): Promise<{ subject: string; html: string; text: string }> {
  const element = <OtpEmail otp={otp} type={type} />;
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  return { subject: OTP_EMAIL_COPY[type].subject, html, text };
}

/**
 * Sends an OTP e-mail through Resend. When `RESEND_API_KEY` is not configured
 * (local dev / tests) the code is logged to the server console instead so the
 * flow stays usable without a real e-mail provider.
 */
export async function sendOtpEmail({ email, otp, type }: SendOtpArgs): Promise<void> {
  // Captured for e2e (env-gated, never in production): the sign-up flow the
  // setup-guide spec drives ends at an OTP that exists nowhere else readable.
  captureOutbox({
    to: email,
    subject: `Código de ${type}`,
    kind: "otp",
    code: otp,
  });

  if (!resend) {
    console.info(`[email:dev] OTP for ${email} (${type}): ${otp}`);
    return;
  }

  const { subject, html, text } = await renderOtpEmail(otp, type);
  try {
    await deliver(
      resend,
      { from: FROM, to: email, subject, html, text },
      { template: "otp", type },
    );
  } catch (error) {
    logger.error("email.send_failed", { err: error, template: "otp", type });
    throw error;
  }
}

export type SendOtp = typeof sendOtpEmail;

type SendInviteArgs = {
  email: string;
  clinicName: string;
  firstName: string;
  acceptUrl: string;
  expiresInDays: number;
};

/**
 * Sends a student their invite e-mail (a link to set a password and activate
 * their aluno login). Falls back to a console log when Resend isn't configured
 * (local dev). Always records the accept URL in the test outbox when enabled,
 * so e2e can drive the accept flow without a real inbox.
 */
export async function sendInviteEmail({
  email,
  clinicName,
  firstName,
  acceptUrl,
  expiresInDays,
}: SendInviteArgs): Promise<void> {
  captureOutbox({
    to: email,
    subject: INVITE_EMAIL_SUBJECT,
    kind: "invite",
    url: acceptUrl,
  });

  if (!resend) {
    console.info(`[email:dev] invite for ${email}: ${acceptUrl}`);
    return;
  }

  const element = (
    <InviteEmail
      clinicName={clinicName}
      firstName={firstName}
      acceptUrl={acceptUrl}
      expiresInDays={expiresInDays}
    />
  );
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  try {
    await deliver(
      resend,
      {
        from: FROM,
        to: email,
        subject: INVITE_EMAIL_SUBJECT,
        html,
        text,
      },
      { template: "invite" },
    );
  } catch (error) {
    logger.error("email.send_failed", { err: error, template: "invite" });
    throw error;
  }
}

export type SendInvite = typeof sendInviteEmail;

type SendAnamnesisArgs = {
  email: string;
  clinicName: string;
  firstName: string;
  fillUrl: string;
};

/**
 * Sends an online student their anamnese link by e-mail.
 *
 * The same link also goes out over WhatsApp, and both matter: WhatsApp is where
 * a student actually reads things, while e-mail is the copy that survives, that a
 * free clinic still has (WhatsApp is a paid channel), and that can be found again
 * a week later. This used to be WhatsApp-only, which meant a free clinic's newly
 * registered aluno was never contacted at all.
 *
 * Falls back to a console log when Resend isn't configured (local dev), and
 * always records the fill URL in the test outbox so e2e can drive the flow.
 */
export async function sendAnamnesisEmail({
  email,
  clinicName,
  firstName,
  fillUrl,
}: SendAnamnesisArgs): Promise<void> {
  captureOutbox({
    to: email,
    subject: ANAMNESIS_EMAIL_SUBJECT,
    kind: "anamnesis_fill",
    url: fillUrl,
  });

  if (!resend) {
    console.info(`[email:dev] anamnese for ${email}: ${fillUrl}`);
    return;
  }

  const element = (
    <AnamnesisEmail
      clinicName={clinicName}
      firstName={firstName}
      fillUrl={fillUrl}
    />
  );
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  try {
    await deliver(
      resend,
      {
        from: FROM,
        to: email,
        subject: ANAMNESIS_EMAIL_SUBJECT,
        html,
        text,
      },
      { template: "anamnesis" },
    );
  } catch (error) {
    logger.error("email.send_failed", { err: error, template: "anamnesis" });
    throw error;
  }
}

type SendAdminInviteArgs = {
  email: string;
  firstName: string;
  acceptUrl: string;
  expiresInDays: number;
};

/**
 * Sends a new platform admin their invite e-mail (a link to set a password and
 * activate their admin login). Falls back to a console log when Resend isn't
 * configured (local dev), and always records the accept URL in the test outbox
 * so e2e can drive the accept flow without a real inbox.
 */
export async function sendAdminInviteEmail({
  email,
  firstName,
  acceptUrl,
  expiresInDays,
}: SendAdminInviteArgs): Promise<void> {
  captureOutbox({
    to: email,
    subject: ADMIN_INVITE_EMAIL_SUBJECT,
    kind: "admin_invite",
    url: acceptUrl,
  });

  if (!resend) {
    console.info(`[email:dev] admin invite for ${email}: ${acceptUrl}`);
    return;
  }

  const element = (
    <AdminInviteEmail
      firstName={firstName}
      acceptUrl={acceptUrl}
      expiresInDays={expiresInDays}
    />
  );
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  try {
    await deliver(
      resend,
      {
        from: FROM,
        to: email,
        subject: ADMIN_INVITE_EMAIL_SUBJECT,
        html,
        text,
      },
      { template: "admin_invite" },
    );
  } catch (error) {
    logger.error("email.send_failed", { err: error, template: "admin_invite" });
    throw error;
  }
}

type SendCoachInviteArgs = {
  email: string;
  firstName: string;
  clinicName: string;
  acceptUrl: string;
  expiresInDays: number;
};

/**
 * Sends a new coach their invite e-mail (a link to set a password and activate
 * their coach login inside the inviting clinic). Falls back to a console log
 * when Resend isn't configured (local dev), and always records the accept URL in
 * the test outbox so e2e can drive the accept flow without a real inbox.
 */
export async function sendCoachInviteEmail({
  email,
  firstName,
  clinicName,
  acceptUrl,
  expiresInDays,
}: SendCoachInviteArgs): Promise<void> {
  captureOutbox({
    to: email,
    subject: COACH_INVITE_EMAIL_SUBJECT,
    kind: "coach_invite",
    url: acceptUrl,
  });

  if (!resend) {
    console.info(`[email:dev] coach invite for ${email}: ${acceptUrl}`);
    return;
  }

  const element = (
    <CoachInviteEmail
      firstName={firstName}
      clinicName={clinicName}
      acceptUrl={acceptUrl}
      expiresInDays={expiresInDays}
    />
  );
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  try {
    await deliver(
      resend,
      {
        from: FROM,
        to: email,
        subject: COACH_INVITE_EMAIL_SUBJECT,
        html,
        text,
      },
      { template: "coach_invite" },
    );
  } catch (error) {
    logger.error("email.send_failed", { err: error, template: "coach_invite" });
    throw error;
  }
}

/** Where contact-form messages are delivered. Kept server-side (not exposed). */
const CONTACT_TO = process.env.CONTACT_EMAIL;

/**
 * Sends a contact-form message to the internal contact address. The recipient
 * is never exposed to the client; the sender's e-mail is set as reply-to so
 * replies go straight back to them. Logs to the console when Resend or the
 * contact address isn't configured (local dev).
 */
export async function sendContactEmail({
  name,
  email,
  message,
}: {
  name: string;
  email: string;
  message: string;
}): Promise<void> {
  const subject = `Contato via site — ${name}`;
  const text = `Nome: ${name}\nE-mail: ${email}\n\nMensagem:\n${message}`;

  if (!resend || !CONTACT_TO) {
    console.info(`[email:dev] contact from ${name} <${email}>: ${message}`);
    return;
  }

  try {
    await deliver(
      resend,
      {
        from: FROM,
        to: CONTACT_TO,
        replyTo: email,
        subject,
        text,
      },
      { template: "contact" },
    );
  } catch (error) {
    logger.error("email.send_failed", { err: error, template: "contact" });
    throw error;
  }
}

/**
 * Tells the internal contact address that a coach asked to subscribe, so the
 * fatura can be reconciled and marked paid. There is no gateway webhook yet
 * (roadmap item 0 Phase 2), so this e-mail *is* the notification that money is
 * on its way. Reply-to is the coach, so answering reaches them directly.
 *
 * Never throws: the coach's subscription request must not fail because e-mail
 * is down or unconfigured — the fatura is already persisted, which is the
 * durable record. Logs to the console when Resend/CONTACT_EMAIL are unset.
 */
export async function sendSubscriptionRequestEmail({
  clinicName,
  coachName,
  coachEmail,
  planName,
  amount,
  invoiceNumber,
}: {
  clinicName: string;
  coachName: string;
  coachEmail: string;
  planName: string;
  amount: string;
  invoiceNumber: number;
}): Promise<void> {
  const subject = `Assinatura solicitada — ${clinicName} (${planName})`;
  const text = [
    `Clínica: ${clinicName}`,
    `Coach: ${coachName} <${coachEmail}>`,
    `Plano: ${planName}`,
    `Valor: ${amount}`,
    `Fatura: #${invoiceNumber}`,
    "",
    "O coach viu o Pix no app e deve pagar em instantes.",
    `Confira o recebimento e marque a fatura #${invoiceNumber} como paga —`,
    "isso libera o plano na hora.",
  ].join("\n");

  if (!resend || !CONTACT_TO) {
    console.info(
      `[email:dev] subscription request: ${clinicName} → ${planName} (fatura #${invoiceNumber})`,
    );
    return;
  }

  try {
    await deliver(
      resend,
      {
        from: FROM,
        to: CONTACT_TO,
        replyTo: coachEmail,
        subject,
        text,
      },
      { template: "subscription_request" },
    );
  } catch (error) {
    // Swallowed on purpose — see the note above.
    logger.error("email.send_failed", {
      err: error,
      template: "subscription_request",
    });
  }
}

export type NewClinicNotice = {
  clinicName: string;
  coachName: string;
  coachEmail: string;
  intendedPlanName: string | null;
  trialEndsAt: Date | null;
};

export async function sendNewClinicEmail({
  clinicName,
  coachName,
  coachEmail,
  intendedPlanName,
  trialEndsAt,
}: NewClinicNotice): Promise<void> {
  const subject = `Nova clínica cadastrada — ${clinicName}`;
  const text = [
    `Clínica: ${clinicName}`,
    `Coach: ${coachName} <${coachEmail}>`,
    `Plano escolhido no cadastro: ${intendedPlanName ?? "nenhum"}`,
    `Teste grátis até: ${trialEndsAt ? trialEndsAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "sem teste"}`,
  ].join("\n");

  captureOutbox({ to: CONTACT_TO ?? "", subject, kind: "new_clinic" });

  if (!resend || !CONTACT_TO) {
    console.info(`[email:dev] new clinic: ${clinicName} (${coachEmail})`);
    return;
  }

  try {
    await deliver(
      resend,
      {
        from: FROM,
        to: CONTACT_TO,
        replyTo: coachEmail,
        subject,
        text,
      },
      { template: "new_clinic" },
    );
  } catch (error) {
    logger.error("email.send_failed", { err: error, template: "new_clinic" });
  }
}

export type NotifyNewClinic = typeof sendNewClinicEmail;

type SendInvoiceDueArgs = {
  email: string;
  firstName: string;
  duePhrase: string;
  amount: string;
  invoiceLabel: string;
  appUrl: string;
  /** The fatura PDF (`renderInvoicePdf`), attached so it's readable without login. */
  pdf: Buffer;
  pdfFilename: string;
};

/**
 * The fatura-due reminder e-mail (issue #99) — the channel used whenever a
 * clinic can't get the WhatsApp reminder (Free plan, or a paid clinic with no
 * WhatsApp number saved in Settings). Attaches the fatura PDF and links back
 * to the dashboard, where the existing billing banner + "Assinar" flow live.
 *
 * Never throws: this is a best-effort nudge fired from the daily cron
 * (`runInvoiceReminders`) — one bad send must not stop the rest of the run.
 * Falls back to a console log when Resend isn't configured (local dev).
 */
export async function sendInvoiceDueEmail({
  email,
  firstName,
  duePhrase,
  amount,
  invoiceLabel,
  appUrl,
  pdf,
  pdfFilename,
}: SendInvoiceDueArgs): Promise<void> {
  captureOutbox({
    to: email,
    subject: INVOICE_DUE_EMAIL_SUBJECT,
    kind: "invoice_due",
    url: appUrl,
  });

  if (!resend) {
    console.info(`[email:dev] fatura ${invoiceLabel} ${duePhrase} for ${email}`);
    return;
  }

  const element = (
    <InvoiceDueEmail
      firstName={firstName}
      duePhrase={duePhrase}
      amount={amount}
      invoiceLabel={invoiceLabel}
      appUrl={appUrl}
    />
  );
  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);
  try {
    await deliver(
      resend,
      {
        from: FROM,
        to: email,
        subject: INVOICE_DUE_EMAIL_SUBJECT,
        html,
        text,
        attachments: [{ filename: pdfFilename, content: pdf }],
      },
      { template: "invoice_due" },
    );
  } catch (error) {
    logger.error("email.send_failed", { err: error, template: "invoice_due" });
  }
}
