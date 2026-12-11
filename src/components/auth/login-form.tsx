"use client";

import { useActionState } from "react";
import Link from "next/link";

import { signIn, signInWithGoogle } from "@/app/actions/auth";
import { AuthDivider } from "@/components/auth/auth-divider";
import { Field } from "@/components/ui/field";
import { FormError } from "@/components/auth/form-error";
import { GoogleButton } from "@/components/auth/google-button";
import { SubmitButton } from "@/components/ui/submit-button";

export function LoginForm({
  justReset,
  justVerified,
  justActivated,
  oauthError,
  blockedMessage,
}: {
  justReset?: boolean;
  justVerified?: boolean;
  justActivated?: boolean;
  oauthError?: boolean;
  blockedMessage?: string;
}) {
  const [state, formAction] = useActionState(signIn, undefined);
  const banner =
    state?.formError ??
    blockedMessage ??
    (oauthError ? "Não foi possível entrar com o Google. Tente novamente." : undefined);

  return (
    <div className="w-full max-w-[380px]">
      <div className="mb-8">
        <h1 className="mb-1.5 font-heading text-headline font-bold tracking-[-0.02em] text-foreground">
          Bem-vindo de volta
        </h1>
        <p className="text-sm text-muted-foreground">
          Não tem conta?{" "}
          <Link href="/register" className="font-medium text-primary hover:underline">
            Criar conta grátis
          </Link>
        </p>
      </div>

      {justVerified && (
        <div className="mb-4 rounded-[10px] bg-ok-bg px-4 py-3 text-body-dense font-medium text-ok-fg">
          Conta confirmada! Entre para continuar.
        </div>
      )}

      {justActivated && (
        <div className="mb-4 rounded-[10px] bg-ok-bg px-4 py-3 text-body-dense font-medium text-ok-fg">
          Acesso ativado! Entre para continuar.
        </div>
      )}

      {justReset && (
        <div className="mb-4 rounded-[10px] bg-ok-bg px-4 py-3 text-body-dense font-medium text-ok-fg">
          Senha redefinida! Entre com a nova senha.
        </div>
      )}

      <form action={signInWithGoogle}>
        <GoogleButton type="submit" label="Entrar com Google" className="mb-4" />
      </form>

      <div className="mb-5">
        <AuthDivider label="ou entre com e-mail" />
      </div>

      <form action={formAction} className="space-y-4">
        <FormError message={banner} />

        <Field
          id="email"
          name="email"
          label="E-mail"
          type="email"
          placeholder="seu@email.com"
          autoComplete="email"
          required
          error={state?.fieldErrors?.email}
        />

        <div className="space-y-2">
          <Field
            id="password"
            name="password"
            label="Senha"
            type="password"
            placeholder="••••••••"
            autoComplete="current-password"
            required
            error={state?.fieldErrors?.password}
          />
          {/* Both halves of "I'd rather not type this again" on one line: stay
              signed in, or recover the password you can't remember. Checked by
              default — the coach checking a treino between appointments is the
              normal case, and a login prompt is the app forgetting them. */}
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="rememberMe"
              className="flex cursor-pointer items-center gap-2 text-body-dense text-text-secondary"
            >
              <input
                id="rememberMe"
                name="rememberMe"
                type="checkbox"
                defaultChecked
                className="size-4 accent-primary"
              />
              Continuar conectado
            </label>
            <Link
              href="/forgot-password"
              className="text-body-dense text-primary hover:underline"
            >
              Esqueci a senha
            </Link>
          </div>
        </div>

        <SubmitButton size="lg" className="w-full">
          Entrar
        </SubmitButton>
      </form>

      <p className="mt-8 text-center text-xs text-meta">
        Ao entrar você concorda com os{" "}
        <Link href="/terms" className="text-primary hover:underline">
          Termos de Uso
        </Link>{" "}
        e{" "}
        <Link href="/privacy" className="text-primary hover:underline">
          Privacidade
        </Link>
      </p>
    </div>
  );
}
