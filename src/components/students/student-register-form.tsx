"use client";

import { useEffect } from "react";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { studentKeys } from "@/lib/student-queries";
import { cn } from "@/lib/utils";
import { ApiError, apiFetch } from "@/lib/api-client";
import type { Modality, Sex } from "@/db/schema";
import { fieldError } from "@/lib/form";
import {
  ANAMNESIS_OBJECTIVE_LABELS,
  ANAMNESIS_MODALITY_LABELS,
  type AnamnesisListResponse,
} from "@/lib/anamneses";
import type { PlanUsageDto } from "@/lib/plans";
import {
  makeStudentRegistrationSchema,
  SEX_LABELS,
  SEX_VALUES,
  type StudentDto,
} from "@/lib/students";

/**
 * The merged "Convidar novo aluno" screen. One action: it creates the student,
 * optionally assigns (snapshots) an anamnese, and — for an ONLINE student on a
 * plan with WhatsApp — sends the WhatsApp anamnese fill link (portal access
 * follows on the first published diet/workout); an OFFLINE student is created and
 * the coach is taken to fill the anamnese. On the free plan WhatsApp isn't
 * available, so neither WhatsApp nor e-mail is required and no WhatsApp link is
 * sent. Built on TanStack Form + TanStack Query, validated with the same
 * (plan-aware) zod schema the API uses.
 */

// Radix Select can't hold an empty value, so "no anamnese" uses this sentinel.
const NO_ANAMNESIS = "__none__";

type RegisterValues = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  goal: string;
  // "" is the third state — "não informado" — which the schema turns into null.
  sex: Sex | "";
  birthDate: string;
  modality: Modality;
  anamnesisId: string;
};

/** Radix Select forbids an empty item value, so "no answer" needs a stand-in. */
const NOT_INFORMED = "__none__";

const EMPTY: RegisterValues = {
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
  goal: "",
  sex: "",
  birthDate: "",
  modality: "online",
  anamnesisId: "",
};

type RegisterResponse = { student: StudentDto; access: Modality; sent: boolean };

export function StudentRegisterForm() {
  // Gate the form on the plan capability so the schema (and copy) mount correct:
  // free clinics don't require WhatsApp/e-mail and don't send WhatsApp links.
  const usage = useQuery({
    queryKey: ["coach-plan-usage"],
    queryFn: () => apiFetch<PlanUsageDto>("/api/coach/plan-usage"),
  });

  if (usage.isLoading || !usage.data) {
    return (
      <p className="text-sm text-muted-foreground">Carregando…</p>
    );
  }

  return <RegisterFormBody hasWhatsapp={usage.data.whatsapp} />;
}

function RegisterFormBody({ hasWhatsapp }: { hasWhatsapp: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const templates = useQuery({
    queryKey: ["anamneses", "templates"],
    queryFn: () =>
      apiFetch<AnamnesisListResponse>("/api/anamneses?pageSize=100"),
  });

  const mutation = useMutation({
    mutationFn: (values: RegisterValues) =>
      apiFetch<RegisterResponse>("/api/students", {
        method: "POST",
        body: JSON.stringify(values),
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: studentKeys.list });
      queryClient.invalidateQueries({ queryKey: ["coach-plan-usage"] });
      // Online → back to the profile; offline (or online with no anamnese to
      // send) → straight to filling the anamnese.
      if (data.access === "online") {
        router.push(`/coach/students/${data.student.id}`);
      } else {
        router.push(`/coach/students/${data.student.id}/anamnesis`);
      }
      router.refresh();
    },
  });

  const form = useForm({
    defaultValues: EMPTY,
    validators: { onChange: makeStudentRegistrationSchema(hasWhatsapp) },
    onSubmit: async ({ value }) => {
      try {
        await mutation.mutateAsync(value);
      } catch {
        /* surfaced via mutation.error */
      }
    },
  });

  // Default the anamnese select to the first template once they load (a
  // convenience default — the anamnese is optional; "Nenhuma" clears it).
  const items = templates.data?.items ?? [];
  useEffect(() => {
    if (items.length && !form.getFieldValue("anamnesisId")) {
      form.setFieldValue("anamnesisId", items[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  const serverErrors =
    mutation.error instanceof ApiError ? mutation.error.fieldErrors : undefined;
  const banner =
    mutation.error instanceof ApiError && !mutation.error.fieldErrors
      ? mutation.error.message
      : undefined;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
      className="space-y-5"
    >
      {banner && (
        <div className="rounded-[10px] bg-destructive/10 px-4 py-3 text-body-dense font-medium text-destructive">
          {banner}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <form.Field name="firstName">
          {(field) => (
            <Field
              id="firstName"
              label="Nome"
              placeholder="Juliana"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={fieldError(field, serverErrors?.firstName)}
            />
          )}
        </form.Field>
        <form.Field name="lastName">
          {(field) => (
            <Field
              id="lastName"
              label="Sobrenome"
              placeholder="Santos"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={fieldError(field, serverErrors?.lastName)}
            />
          )}
        </form.Field>
      </div>

      <form.Subscribe selector={(s) => s.values.modality}>
        {(modality) => {
          // On a plan with WhatsApp, an online student needs both identifiers;
          // free clinics require neither (WhatsApp isn't available there).
          const contactRequired = hasWhatsapp && modality === "online";
          return (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <form.Field name="phone">
                {(field) => (
                  <Field
                    id="phone"
                    label={hasWhatsapp ? "WhatsApp" : "WhatsApp (opcional)"}
                    placeholder="+55 11 99999-0000"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    error={fieldError(field, serverErrors?.phone)}
                  />
                )}
              </form.Field>
              <form.Field name="email">
                {(field) => (
                  <Field
                    id="email"
                    type="email"
                    label={contactRequired ? "E-mail" : "E-mail (opcional)"}
                    placeholder="juliana@email.com"
                    autoComplete="off"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    error={fieldError(field, serverErrors?.email)}
                  />
                )}
              </form.Field>
            </div>
          );
        }}
      </form.Subscribe>

      <form.Field name="anamnesisId">
        {(field) => (
          <div className="space-y-1.5">
            <Label htmlFor="anamnesisId">Anamnese (opcional)</Label>
            <Select
              value={field.state.value === "" ? NO_ANAMNESIS : field.state.value}
              onValueChange={(v) =>
                field.handleChange(v === NO_ANAMNESIS ? "" : v)
              }
              disabled={templates.isLoading}
            >
              <SelectTrigger id="anamnesisId" onBlur={field.handleBlur}>
                <SelectValue
                  placeholder={
                    templates.isLoading ? "Carregando…" : "Nenhuma"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_ANAMNESIS}>
                  Nenhuma (preencho depois)
                </SelectItem>
                {items.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name} · {ANAMNESIS_OBJECTIVE_LABELS[a.objective]}
                    {" · "}
                    {ANAMNESIS_MODALITY_LABELS[a.modality]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldError(field, serverErrors?.anamnesisId) && (
              <p className="text-body-dense text-destructive">
                {fieldError(field, serverErrors?.anamnesisId)}
              </p>
            )}
          </div>
        )}
      </form.Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <form.Field name="sex">
          {(field) => (
            <div className="space-y-1.5">
              <Label htmlFor="sex">Sexo (opcional)</Label>
              <Select
                value={field.state.value === "" ? NOT_INFORMED : field.state.value}
                onValueChange={(v) =>
                  field.handleChange(v === NOT_INFORMED ? "" : (v as Sex))
                }
              >
                <SelectTrigger id="sex" onBlur={field.handleBlur}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {/* Radix rejects "" as an item value, so "no answer" travels
                      under a sentinel and is mapped back out. */}
                  <SelectItem value={NOT_INFORMED}>Não informado</SelectItem>
                  {SEX_VALUES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {SEX_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </form.Field>

        <form.Field name="birthDate">
          {(field) => (
            <DateInput
              id="birthDate"
              label="Nascimento (opcional)"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(v) => field.handleChange(v)}
              error={fieldError(field, serverErrors?.birthDate)}
            />
          )}
        </form.Field>
      </div>

      {/* Both feed the skinfold body-fat calculation, which is sex-specific and
          takes age. Cheap to ask at intake, and a nuisance to chase later. */}
      <p className="-mt-2 text-xs text-muted-foreground">
        Usados no cálculo de % de gordura por dobras cutâneas. Sem eles, a
        avaliação com IA estima pelas fotos.
      </p>

      <form.Field name="goal">
        {(field) => (
          <Field
            id="goal"
            label="Objetivo (opcional)"
            placeholder="Hipertrofia, emagrecimento…"
            value={field.state.value}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
            error={fieldError(field, serverErrors?.goal)}
          />
        )}
      </form.Field>

      <form.Field name="modality">
        {(field) => (
          <div className="space-y-2">
            <Label>Tipo de acesso</Label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    value: "online" as const,
                    title: "Portal online",
                    hint: "treinos e dietas no app",
                  },
                  {
                    value: "in_person" as const,
                    title: "Offline / presencial",
                    hint: "sem acesso ao portal",
                  },
                ]
              ).map((opt) => {
                const active = field.state.value === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => field.handleChange(opt.value)}
                    className={cn(
                      "rounded-[12px] border-[1.5px] px-4 py-3 text-left transition-colors",
                      active
                        ? "border-primary bg-primary-light"
                        : "border-input hover:bg-secondary",
                    )}
                  >
                    <div
                      className={cn(
                        "text-sm font-semibold",
                        active ? "text-primary" : "text-foreground",
                      )}
                    >
                      {opt.title}
                    </div>
                    <div className="mt-0.5 text-body-dense text-muted-foreground">
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </form.Field>

      <form.Subscribe selector={(s) => s.values.modality}>
        {(modality) => (
          <div className="rounded-[10px] bg-info-bg px-4 py-3 text-body-dense text-info-fg">
            {modality !== "online"
              ? "O aluno não recebe acesso ao portal. Após registrar, você preenche a anamnese dele."
              : hasWhatsapp
                ? "O link da anamnese fica pronto para você enviar no WhatsApp. O convite ao portal é preparado quando você publicar a primeira dieta ou treino."
                : "O acesso ao portal é enviado por e-mail quando você publicar a primeira dieta ou treino. As mensagens prontas para o WhatsApp estão desativadas nesta clínica."}
          </div>
        )}
      </form.Subscribe>

      <form.Subscribe selector={(s) => s.values.modality}>
        {(modality) => {
          // "Enviar convite" only when an online student is actually invited over
          // WhatsApp; otherwise it's just a registration.
          const sendsInvite = modality === "online" && hasWhatsapp;
          return (
            <div className="flex items-center gap-3 pt-1">
              <Button type="submit" disabled={mutation.isPending || templates.isLoading}>
                {mutation.isPending
                  ? "Salvando…"
                  : sendsInvite
                    ? "Enviar convite"
                    : "Registrar aluno"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.back()}
                disabled={mutation.isPending}
              >
                Cancelar
              </Button>
            </div>
          );
        }}
      </form.Subscribe>
    </form>
  );
}
