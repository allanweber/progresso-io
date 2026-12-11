import type { Metadata } from "next";

import { BrandPanel } from "@/components/auth/brand-panel";
import { LoginForm } from "@/components/auth/login-form";
import { clinicBlockedMessage } from "@/lib/clinic-block";

export const metadata: Metadata = {
  title: "Entrar — Progresso Coach",
  description: "Acesse sua conta Progresso Coach.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    reset?: string;
    error?: string;
    verified?: string;
    activated?: string;
  }>;
}) {
  const { reset, error, verified, activated } = await searchParams;
  const blockedMessage = clinicBlockedMessage(error);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <BrandPanel />
      <div className="flex flex-1 items-center justify-center bg-surface-light px-6 py-10">
        <LoginForm
          justReset={reset === "1"}
          justVerified={verified === "1"}
          justActivated={activated === "1"}
          oauthError={!!error && !blockedMessage}
          blockedMessage={blockedMessage}
        />
      </div>
    </div>
  );
}
