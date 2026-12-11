export const CLINIC_BLOCKED_CODES = ["CLINIC_BLOCKED", "CLINIC_BLOCKED_STUDENT"] as const;

export type ClinicBlockedCode = (typeof CLINIC_BLOCKED_CODES)[number];

export const CLINIC_BLOCKED_MESSAGES: Record<ClinicBlockedCode, string> = {
  CLINIC_BLOCKED:
    "Não foi possível entrar. Fale com a gente em contato@progressocoach.com.",
  CLINIC_BLOCKED_STUDENT:
    "O acesso ao seu portal está suspenso no momento. Fale com o seu coach.",
};

export function clinicBlockedMessage(code: string | undefined): string | undefined {
  const match = CLINIC_BLOCKED_CODES.find((c) => c === code);
  return match ? CLINIC_BLOCKED_MESSAGES[match] : undefined;
}
