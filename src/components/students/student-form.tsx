"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { ApiError, apiFetch } from "@/lib/api-client";
import { formatPhone } from "@/lib/phone";
import type { Modality, Sex } from "@/db/schema";
import { fieldError } from "@/lib/form";
import {
  MODALITY_LABELS,
  MODALITY_VALUES,
  SEX_LABELS,
  SEX_VALUES,
  studentFormSchema,
  type StudentDto,
} from "@/lib/students";

/** Radix Select forbids an empty item value, so "no answer" needs a stand-in. */
const NOT_INFORMED = "__none__";

/**
 * The one form used for both creating and editing a student (per the "one form"
 * decision). It POSTs to the students collection or PUTs to the student, both
 * via TanStack Query, and validates with the same zod schema the API uses. On
 * success it invalidates the roster cache and navigates to the profile.
 */

type StudentFormValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  goal: string;
  // "" is the third state — "não informado" — which the schema turns into null.
  // A select with no empty option would force every coach to assign a sex to
  // an aluno they never asked, for a calculation they may never run.
  sex: Sex | "";
  birthDate: string;
  modality: Modality;
  usesOpenGym: boolean;
};

const EMPTY: StudentFormValues = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  goal: "",
  sex: "",
  birthDate: "",
  modality: "online",
  usesOpenGym: false,
};

function toValues(student: StudentDto): StudentFormValues {
  return {
    firstName: student.firstName,
    lastName: student.lastName,
    email: student.email ?? "",
    // Shown formatted (`+55 (11) …`, `+31 636051199`) rather than as the raw
    // stored digits: the coach needs to see the country code they saved. It
    // round-trips — normalizePhone parses this back to the same canonical form.
    phone: formatPhone(student.phone),
    goal: student.goal ?? "",
    sex: student.sex ?? "",
    birthDate: student.birthDate ?? "",
    modality: student.modality,
    usesOpenGym: student.usesOpenGym,
  };
}

export function StudentForm({
  mode,
  student,
}: {
  mode: "create" | "edit";
  student?: StudentDto;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (values: StudentFormValues) =>
      apiFetch<{ student: StudentDto }>(
        mode === "create" ? "/api/students" : `/api/students/${student!.id}`,
        { method: mode === "create" ? "POST" : "PUT", body: JSON.stringify(values) },
      ),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["students"] });
      queryClient.invalidateQueries({ queryKey: ["student", data.student.id] });
      router.push(`/coach/students/${data.student.id}`);
      router.refresh();
    },
  });

  const form = useForm({
    defaultValues: student ? toValues(student) : EMPTY,
    validators: { onChange: studentFormSchema },
    onSubmit: async ({ value }) => {
      // Errors are surfaced through `mutation` below; swallow the rejection so
      // TanStack Form doesn't treat it as an unhandled submit failure.
      try {
        await mutation.mutateAsync(value);
      } catch {
        /* handled via mutation.error */
      }
    },
  });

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
              placeholder="Ana"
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
              placeholder="Aluna"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={fieldError(field, serverErrors?.lastName)}
            />
          )}
        </form.Field>
      </div>

      <form.Field name="email">
        {(field) => (
          <Field
            id="email"
            label="E-mail"
            type="email"
            placeholder="ana@email.com"
            autoComplete="off"
            value={field.state.value}
            onBlur={field.handleBlur}
            onChange={(e) => field.handleChange(e.target.value)}
            error={fieldError(field, serverErrors?.email)}
          />
        )}
      </form.Field>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <form.Field name="phone">
          {(field) => (
            <Field
              id="phone"
              label="WhatsApp"
              placeholder="+55 11 99999-0000"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={fieldError(field, serverErrors?.phone)}
            />
          )}
        </form.Field>

        <form.Field name="modality">
          {(field) => (
            <div className="space-y-1.5">
              <Label htmlFor="modality">Modalidade</Label>
              <Select
                value={field.state.value}
                onValueChange={(v) => field.handleChange(v as Modality)}
              >
                <SelectTrigger id="modality" onBlur={field.handleBlur}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODALITY_VALUES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {MODALITY_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </form.Field>
      </div>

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
                  {/* Radix rejects "" as an item value, so the empty state
                      travels under a sentinel and is mapped back on the way
                      out — the stored value is still null. */}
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

      {/* Sex and birth date are what turn a 7-fold avaliação into a body-fat
          percentage (Jackson-Pollock is sex-specific and takes age). Said here
          rather than left implicit, because a coach who skips them will get a
          photo estimate later with no explanation of why. */}
      <p className="-mt-2 text-xs text-muted-foreground">
        Usados no cálculo de % de gordura por dobras cutâneas. Sem eles, a
        avaliação estima pelas fotos.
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

      {mode === "edit" && (
        <form.Field name="usesOpenGym">
          {(field) => (
            <label className="flex items-start gap-3 text-sm">
              <input
                id="usesOpenGym"
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.checked)}
              />
              <span>
                <span className="font-medium text-foreground">Usa o openGym</span>
                <span className="block text-xs text-muted-foreground">
                  A cada treino publicado, o aluno pode baixar o arquivo do openGym no
                  portal.
                </span>
              </span>
            </label>
          )}
        </form.Field>
      )}

      <div className="flex items-center gap-3 pt-1">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending
            ? "Salvando…"
            : mode === "create"
              ? "Adicionar aluno"
              : "Salvar alterações"}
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
    </form>
  );
}
