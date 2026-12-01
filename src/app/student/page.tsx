"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  ChevronRight,
  Clock,
  Dumbbell,
  FileDown,
  LineChart,
  ListChecks,
  LogOut,
  MessageCircle,
  ShieldCheck,
  Repeat,
  TrendingDown,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { MacroSummary } from "@/components/diets/diet-detail-view";
import {
  WorkoutExerciseDetail,
  WorkoutSessionsView,
  type GroupInfo,
} from "@/components/workouts/workout-detail-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import Link from "next/link";
import { apiFetch, ApiError } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import {
  formatGrams,
  formatKcal,
  type DietFoodSubstituteDto,
  type DietMacrosDto,
} from "@/lib/diets";
import type {
  StudentDietVersionDto,
  TreeItem,
  TreeMeal,
} from "@/lib/student-diets";
import type { StudentWorkoutVersionDto } from "@/lib/student-workouts";
import type { WorkoutExerciseDto } from "@/lib/workouts";
import { downloadOpenGymPlan, type OpenGymExportResponse } from "@/lib/opengym-plan";
import type {
  AlunoProfileDto,
  MyDietStateDto,
  MyWorkoutStateDto,
  StudentPrivacyDto,
} from "@/lib/student-portal";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  FEEDBACK_FREQUENCY_LABELS,
  WEEKDAY_LABELS,
} from "@/lib/clinic-settings";
import { fieldError } from "@/lib/form";
import {
  CHECKIN_POSE_INSTRUCTIONS,
  CHECKIN_POSE_LABELS,
  CHECKIN_POSE_VALUES,
  checkinSubmitSchema,
  formatCheckinDate,
  formatCheckinWeight,
  isCheckinPending,
  type CheckinDetailDto,
  type CheckinDto,
  type CheckinListDto,
} from "@/lib/student-checkins";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  anyCompressing as anySlotCompressing,
  appendPhotos,
  CheckinPhotoGrid,
  PhotoUploadSlot,
  uploadCheckinForm,
  usePhotoSlots,
} from "@/components/checkins/photo-upload";
import { WeightChart } from "@/components/checkins/weight-chart";
import { AssessmentView } from "@/components/checkins/assessment-view";
import { PlanSnapshotView } from "@/components/checkins/plan-snapshot";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/*  Tabs                                                                        */
/* -------------------------------------------------------------------------- */

type TabId = "treino" | "dieta" | "checkin" | "evolucao";

const TABS: {
  id: TabId;
  label: string;
  icon: typeof Dumbbell;
}[] = [
  { id: "treino", label: "Treino", icon: Dumbbell },
  { id: "dieta", label: "Dieta", icon: UtensilsCrossed },
  { id: "checkin", label: "Check-in", icon: ListChecks },
  { id: "evolucao", label: "Evolução", icon: LineChart },
];

/* -------------------------------------------------------------------------- */
/*  Small display helpers                                                       */
/* -------------------------------------------------------------------------- */

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase() || "?";
}

/** "2 unidade" (+ "100 g" as a sub) when a measure was used, else "100 g". */
function quantity(
  grams: number,
  measureLabel: string | null,
  measureGrams: number | null,
): { main: string; sub: string | null } {
  if (measureLabel && measureGrams && measureGrams > 0) {
    const count = Math.round(grams / measureGrams);
    return { main: `${count} ${measureLabel}`, sub: formatGrams(grams) };
  }
  return { main: formatGrams(grams), sub: null };
}

/** Proteína / carbo / gordura proportions, as bar segments. */
function macroRatio(m: DietMacrosDto): { color: string; pct: number }[] {
  const p = m.protein ?? 0;
  const c = m.carbohydrate ?? 0;
  const g = m.fat ?? 0;
  const tot = p + c + g || 1;
  return [
    { color: "bg-info-fg", pct: (p / tot) * 100 },
    { color: "bg-destructive", pct: (c / tot) * 100 },
    { color: "bg-amber-600", pct: (g / tot) * 100 },
  ];
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR");
}

/**
 * The food's catalog substitutes not already listed as a coach equivalence
 * (deduped by food), each scaled to the item's portion (catalog grams are per
 * 100 g of the item's food).
 */
function catalogSubs(
  item: TreeItem,
): { foodId: string; description: string; grams: number }[] {
  const added = new Set(item.substitutes.map((s) => s.foodId));
  return (item.foodSubstitutes ?? [])
    .filter((s: DietFoodSubstituteDto) => !added.has(s.foodId))
    .map((s: DietFoodSubstituteDto) => ({
      foodId: s.foodId,
      description: s.description,
      grams: Math.round((item.grams / 100) * s.grams),
    }));
}

/** How many distinct swaps a food offers (coach equivalences + catalog). */
function subCount(item: TreeItem): number {
  return item.substitutes.length + catalogSubs(item).length;
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                        */
/* -------------------------------------------------------------------------- */

export default function StudentPortalPage() {
  const [tab, setTab] = useState<TabId>("dieta");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [confirmDeletion, setConfirmDeletion] = useState(false);

  const profile = useQuery({
    queryKey: ["student", "profile"],
    queryFn: () => apiFetch<AlunoProfileDto>("/api/student/profile"),
  });
  const privacy = useQuery({
    queryKey: ["student", "privacy"],
    queryFn: () => apiFetch<StudentPrivacyDto>("/api/student/privacy"),
    enabled: privacyOpen,
  });
  const photoConsent = useMutation({
    mutationFn: (consent: boolean) =>
      apiFetch<StudentPrivacyDto>("/api/student/privacy/photo-consent", {
        method: "PUT",
        body: JSON.stringify({ photoConsent: consent }),
      }),
    onSuccess: (data) => queryClient.setQueryData(["student", "privacy"], data),
  });
  const deletionRequest = useMutation({
    mutationFn: () =>
      apiFetch<StudentPrivacyDto>("/api/student/privacy/deletion-request", {
        method: "POST",
      }),
    onSuccess: (data) => {
      setConfirmDeletion(false);
      queryClient.setQueryData(["student", "privacy"], data);
    },
  });
  const privacyError =
    photoConsent.error instanceof ApiError
      ? photoConsent.error.message
      : deletionRequest.error instanceof ApiError
        ? deletionRequest.error.message
        : undefined;

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await authClient.signOut();
    } finally {
      // Wipe the cache so the next account never sees this aluno's data.
      queryClient.clear();
      router.replace("/login");
      router.refresh();
    }
  }

  const p = profile.data;

  return (
    <div className="posture-reading min-h-screen bg-ground-aluno text-foreground">
      {/* Desktop top bar. A branded clinic's aluno sees THEIR coach's mark and
          name here, not ours — the portal is the clinic's front door, and the
          Progresso wordmark beside a clinic name only ever read as clutter. An
          unbranded clinic keeps the original chrome exactly. */}
      <header className="hidden h-[60px] items-center gap-3.5 border-b border-border bg-card px-8 lg:flex">
        {p?.clinicHasLogo ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/api/student/clinic/logo"
              alt={p.clinicName}
              className="size-[30px] rounded-lg object-cover"
            />
            <span className="font-heading text-subtitle font-semibold">
              {p.clinicName}
            </span>
          </>
        ) : (
          <>
            <Logo size={30} />
            <span className="font-heading text-subtitle font-semibold">
              Progresso
            </span>
          </>
        )}
        <div className="flex-1" />
        {p?.clinicName && !p.clinicHasLogo ? (
          <span className="text-body text-muted-foreground">{p.clinicName}</span>
        ) : null}
        <div className="flex size-[34px] items-center justify-center rounded-full bg-primary text-body-dense font-semibold text-primary-foreground">
          {p ? initials(p.name) : "…"}
        </div>
        <ThemeToggle />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setPrivacyOpen(true)}
          aria-label="Privacidade"
        >
          <ShieldCheck className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleSignOut}
          disabled={signingOut}
          aria-label="Sair"
        >
          <LogOut className="size-4" />
        </Button>
      </header>

      {/* Mobile header */}
      <header className="flex items-center gap-3 bg-primary-panel px-5 py-4 text-white lg:hidden">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/20 text-subtitle font-semibold">
          {p ? initials(p.name) : "…"}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-subtitle font-semibold">
            {p ? `Oi, ${p.firstName}!` : "…"}
          </div>
          <div className="truncate text-label opacity-75">
            {p
              ? [p.coachName ? `Coach: ${p.coachName}` : null, p.clinicName]
                  .filter(Boolean)
                  .join(" · ")
              : ""}
          </div>
        </div>
        {p?.goal ? (
          <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-label font-semibold text-primary-panel dark:bg-white/15 dark:text-white">
            {p.goal}
          </span>
        ) : null}
        <ThemeToggle className="border-white/30 text-white hover:bg-white/20" />
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setPrivacyOpen(true)}
          aria-label="Privacidade"
          className="shrink-0 text-white hover:bg-white/20 hover:text-white"
        >
          <ShieldCheck className="size-5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={handleSignOut}
          disabled={signingOut}
          aria-label="Sair"
          className="shrink-0 text-white hover:bg-white/20 hover:text-white"
        >
          <LogOut className="size-5" />
        </Button>
      </header>

      <div className="mx-auto max-w-[1180px] px-4 pb-24 pt-7 lg:px-6 lg:pb-16">
        <div className="grid items-start gap-6 lg:grid-cols-[262px_1fr]">
          {/* Desktop sidebar */}
          <aside className="sticky top-[88px] hidden flex-col gap-4 lg:flex">
            <div className="rounded-2xl bg-card p-5 text-center shadow-rest">
              <div className="mx-auto mb-3 flex size-[68px] items-center justify-center rounded-full bg-primary text-headline font-semibold text-primary-foreground">
                {p ? initials(p.name) : "…"}
              </div>
              <div className="font-heading text-title font-semibold">
                {p?.name ?? "…"}
              </div>
              {p?.coachName ? (
                <div className="mt-1 text-label text-muted-foreground">
                  Coach: {p.coachName}
                </div>
              ) : null}
              <div className="text-label text-muted-foreground">
                {p?.clinicName ?? ""}
              </div>
              {p?.goal ? (
                <span className="mt-3 inline-block rounded-full bg-primary-light px-3 py-1 text-label font-semibold text-primary">
                  {p.goal}
                </span>
              ) : null}
            </div>
            <nav className="flex flex-col gap-0.5 rounded-2xl bg-card p-2 shadow-rest">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = t.id === tab;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-body font-medium transition-colors ${
                      active
                        ? "bg-primary-light font-semibold text-primary"
                        : "text-text-secondary hover:bg-muted dark:text-muted-foreground"
                    }`}
                  >
                    <Icon className="size-[19px]" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Main content */}
          <main className="min-w-0">
            {tab === "dieta" ? (
              <DietTab />
            ) : tab === "treino" ? (
              <WorkoutTab />
            ) : tab === "checkin" ? (
              <CheckinTab />
            ) : (
              <EvolucaoTab />
            )}
          </main>
        </div>
      </div>

      {/* Mobile bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-50 flex border-t border-border bg-card lg:hidden">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex flex-1 flex-col items-center gap-1 border-t-[2.5px] px-1 pb-[calc(0.7rem+env(safe-area-inset-bottom,0))] pt-2.5 text-label ${
                active
                  ? "border-primary font-semibold text-primary"
                  : "border-transparent text-muted-foreground"
              }`}
            >
              <Icon className="size-5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>
      <Dialog
        open={privacyOpen}
        onOpenChange={(open) => {
          setPrivacyOpen(open);
          if (!open) setConfirmDeletion(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Privacidade e seus dados</DialogTitle>
          </DialogHeader>
          {privacy.isPending ? (
            <p className="text-body text-muted-foreground">Carregando…</p>
          ) : privacy.isError ? (
            <p className="text-body text-destructive">
              Não foi possível carregar suas preferências. Tente novamente.
            </p>
          ) : (
            <div className="flex flex-col gap-5">
              <p className="text-body-dense text-muted-foreground">
                {p?.clinicName ?? "Sua clínica"} é a responsável pelos seus
                dados. O Progresso guarda os dados em nome dela. Veja a{" "}
                <Link href="/privacy" target="_blank" className="text-primary underline">
                  Política de Privacidade
                </Link>
                .
              </p>

              <section className="space-y-2">
                <h3 className="text-subtitle font-semibold">Fotos de evolução</h3>
                {privacy.data.photoConsentAt ? (
                  <>
                    <p className="text-body-dense text-muted-foreground">
                      Você autorizou as fotos em{" "}
                      {formatDate(privacy.data.photoConsentAt)}. Só
                      os coaches da sua clínica veem as fotos.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={photoConsent.isPending}
                      onClick={() => photoConsent.mutate(false)}
                    >
                      Revogar autorização
                    </Button>
                    <p className="text-label text-muted-foreground">
                      Se você revogar, você envia os check-ins sem fotos. As fotos
                      já enviadas ficam até você pedir a exclusão dos dados.
                    </p>
                  </>
                ) : (
                  <p className="text-body-dense text-muted-foreground">
                    Você não autorizou o uso de fotos. Autorize na aba Check-in
                    antes de enviar fotos.
                  </p>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-subtitle font-semibold">Excluir meus dados</h3>
                {privacy.data.deletionRequestedAt ? (
                  <p className="text-body-dense text-muted-foreground">
                    Você pediu a exclusão em{" "}
                    {formatDate(privacy.data.deletionRequestedAt)}.
                    Seu coach recebeu o pedido e vai excluir seus dados, fotos
                    incluídas.
                  </p>
                ) : confirmDeletion ? (
                  <>
                    <p className="text-body-dense text-muted-foreground">
                      Seu coach vai excluir todos os seus dados: anamnese,
                      check-ins, fotos, dietas, treinos e seu acesso ao portal.
                      Depois da exclusão, não é possível recuperar os dados.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeletion(false)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={deletionRequest.isPending}
                        onClick={() => deletionRequest.mutate()}
                      >
                        {deletionRequest.isPending
                          ? "Enviando…"
                          : "Confirmar pedido de exclusão"}
                      </Button>
                    </div>
                  </>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setConfirmDeletion(true)}
                  >
                    Pedir a exclusão dos meus dados
                  </Button>
                )}
              </section>

              {privacyError ? (
                <div className="rounded-[10px] bg-destructive/10 px-4 py-3 text-body-dense font-medium text-destructive">
                  {privacyError}
                </div>
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Check-in tab (submit this week's check-in)                                  */
/* -------------------------------------------------------------------------- */

function CheckinTab() {
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: ["student", "profile"],
    queryFn: () => apiFetch<AlunoProfileDto>("/api/student/profile"),
  });
  const privacy = useQuery({
    queryKey: ["student", "privacy"],
    queryFn: () => apiFetch<StudentPrivacyDto>("/api/student/privacy"),
  });
  const consent = useMutation({
    mutationFn: () =>
      apiFetch<StudentPrivacyDto>("/api/student/privacy/photo-consent", {
        method: "PUT",
        body: JSON.stringify({ photoConsent: true }),
      }),
    onSuccess: (data) => queryClient.setQueryData(["student", "privacy"], data),
  });
  const consentForm = useForm({
    defaultValues: { accepted: false },
    onSubmit: ({ value }) => {
      if (value.accepted) consent.mutate();
    },
  });
  const hasConsent = Boolean(privacy.data?.photoConsentAt);
  const { photos, pick: pickPhoto, remove: removePhoto, reset: resetPhotos } =
    usePhotoSlots();
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);

  const mutation = useMutation({
    mutationFn: (fd: FormData) =>
      uploadCheckinForm<CheckinDto>("/api/student/checkin", fd, setProgress),
    onSuccess: () => {
      setDone(true);
      queryClient.invalidateQueries({ queryKey: ["student", "checkin"] });
    },
  });

  const form = useForm({
    defaultValues: { weightKg: "", note: "" },
    validators: { onChange: checkinSubmitSchema },
    onSubmit: async ({ value }) => {
      const fd = new FormData();
      fd.set("weightKg", value.weightKg);
      if (value.note) fd.set("note", value.note);
      if (hasConsent) {
        if (!CHECKIN_POSE_VALUES.every((p) => photos[p])) return;
        appendPhotos(fd, photos);
      }
      setProgress(0);
      try {
        await mutation.mutateAsync(fd);
      } catch {
        /* surfaced via mutation.error below */
      }
    },
  });

  function reset() {
    resetPhotos();
    setProgress(0);
    setDone(false);
    mutation.reset();
    form.reset();
  }

  const allPhotos = CHECKIN_POSE_VALUES.every(
    (p) => photos[p] && !photos[p]!.compressing,
  );
  const anyCompressing = anySlotCompressing(photos);
  const banner =
    mutation.error instanceof ApiError ? mutation.error.message : undefined;

  if (done) {
    return (
      <div className="mt-2">
        <h1 className="font-heading text-headline font-semibold tracking-tight">
          Check-in
        </h1>
        <div className="mt-6 flex flex-col items-center gap-4 rounded-2xl bg-card p-10 text-center shadow-rest">
          <div className="flex size-14 items-center justify-center rounded-full bg-primary-light text-primary">
            <Check className="size-7" />
          </div>
          <div>
            <div className="font-heading text-title font-semibold">
              Check-in enviado ao seu coach 💪
            </div>
            <p className="mt-1 text-body text-muted-foreground">
              {hasConsent
                ? "Ele já pode ver seu peso, seu relato e suas fotos."
                : "Ele já pode ver seu peso e seu relato."}
            </p>
          </div>
          <Button variant="outline" onClick={reset}>
            Enviar outro check-in
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
      className="mt-2"
    >
      <h1 className="font-heading text-headline font-semibold tracking-tight">
        {profile.data
          ? `Check-in ${FEEDBACK_FREQUENCY_LABELS[profile.data.feedbackFrequency].label.toLowerCase()}`
          : "Check-in"}
      </h1>
      <p className="mt-1 max-w-[52ch] text-body text-muted-foreground">
        Registrado na data de hoje. Seu coach recebe assim que você enviar.
      </p>
      {profile.data ? (
        <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary-light px-3 py-1 text-label font-medium text-primary">
          <CalendarClock className="size-3.5" />
          {FEEDBACK_FREQUENCY_LABELS[profile.data.feedbackFrequency].label} ·{" "}
          {WEEKDAY_LABELS[profile.data.feedbackPreferredDay]}
        </div>
      ) : null}

      <div className="mt-5 flex flex-col gap-5 rounded-2xl bg-card p-5 shadow-rest">
        {/* Weight */}
        <form.Field name="weightKg">
          {(field) => (
            <Field
              id="weightKg"
              label="Peso atual (kg)"
              type="text"
              inputMode="decimal"
              placeholder="71,4"
              value={field.state.value}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
              error={fieldError(field)}
            />
          )}
        </form.Field>

        {/* Note */}
        <form.Field name="note">
          {(field) => (
            <div className="space-y-1.5">
              <Label htmlFor="note">Como foi a semana?</Label>
              <Textarea
                id="note"
                rows={4}
                placeholder="Ótima! Consegui bater todas as séries…"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
              />
              <p className="text-label text-muted-foreground">Opcional.</p>
            </div>
          )}
        </form.Field>

        {/* Photos */}
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <Label>Fotos</Label>
            <span className="text-label text-muted-foreground">
              {hasConsent
                ? "As 4 poses são obrigatórias"
                : "Opcional, com a sua autorização"}
            </span>
          </div>

          <details className="overflow-hidden rounded-xl border border-border bg-muted/40">
            <summary className="flex cursor-pointer items-center justify-between px-3 py-2.5 text-body-dense font-semibold text-foreground">
              Como tirar as fotos
              <ChevronRight className="size-4 text-muted-foreground" />
            </summary>
            <ol className="flex list-decimal flex-col gap-1.5 px-7 pb-3 text-body-dense text-muted-foreground">
              {CHECKIN_POSE_VALUES.map((pose) => (
                <li key={pose}>
                  <strong className="font-semibold text-foreground">
                    {CHECKIN_POSE_LABELS[pose]}
                  </strong>{" "}
                  — {CHECKIN_POSE_INSTRUCTIONS[pose]}
                </li>
              ))}
            </ol>
          </details>

          {privacy.isPending ? (
            <p className="text-body-dense text-muted-foreground">Carregando…</p>
          ) : !hasConsent ? (
            <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-4">
              <p className="text-body-dense font-semibold text-foreground">
                Autorização para as fotos
              </p>
              <p className="text-body-dense text-muted-foreground">
                As fotos mostram o seu corpo e são dados sensíveis. Só os
                coaches de {profile.data?.clinicName ?? "sua clínica"} podem ver
                as fotos. As fotos não têm link público. Você pode revogar esta
                autorização e pedir a exclusão das fotos no menu Privacidade.
              </p>
              <p className="text-body-dense text-muted-foreground">
                A autorização é opcional. Sem ela, você envia o check-in sem
                fotos.
              </p>
              <consentForm.Field name="accepted">
                {(field) => (
                  <label
                    htmlFor="photoConsent"
                    className="flex cursor-pointer items-start gap-2 text-body-dense text-foreground"
                  >
                    <input
                      id="photoConsent"
                      type="checkbox"
                      checked={field.state.value}
                      onChange={(e) => field.handleChange(e.target.checked)}
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                    />
                    Autorizo o envio e o armazenamento das minhas fotos de
                    evolução para o acompanhamento com meu coach.
                  </label>
                )}
              </consentForm.Field>
              {consent.error instanceof ApiError ? (
                <p className="text-body-dense font-medium text-destructive">
                  {consent.error.message}
                </p>
              ) : null}
              <consentForm.Subscribe selector={(s) => s.values.accepted}>
                {(accepted) => (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!accepted || consent.isPending}
                    onClick={() => consentForm.handleSubmit()}
                  >
                    {consent.isPending ? "Salvando…" : "Confirmar autorização"}
                  </Button>
                )}
              </consentForm.Subscribe>
            </div>
          ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {CHECKIN_POSE_VALUES.map((pose) => (
              <PhotoUploadSlot
                key={pose}
                pose={pose}
                slot={photos[pose]}
                disabled={mutation.isPending}
                onPick={(file) => pickPhoto(pose, file)}
                onRemove={() => removePhoto(pose)}
              />
            ))}
          </div>
          )}
        </div>

        {banner ? (
          <div className="rounded-[10px] bg-destructive/10 px-4 py-3 text-body-dense font-medium text-destructive">
            {banner}
          </div>
        ) : null}

        {/* Submit + upload progress bar (tight to the transfer) */}
        {mutation.isPending ? (
          <div
            className="space-y-2"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label="Enviando check-in"
          >
            <div className="flex items-center justify-between text-body-dense font-medium text-foreground">
              <span>{progress < 100 ? "Enviando…" : "Finalizando…"}</span>
              <span className="tabular-nums text-muted-foreground">
                {progress}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-150 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        ) : (
          <form.Subscribe selector={(s) => s.canSubmit}>
            {(canSubmit) => (
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={
                  !canSubmit || privacy.isPending || (hasConsent && !allPhotos)
                }
              >
                {anyCompressing ? "Processando fotos…" : "Enviar check-in"}
              </Button>
            )}
          </form.Subscribe>
        )}
      </div>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/*  Evolução tab (weight chart + check-in history)                             */
/* -------------------------------------------------------------------------- */

function EvolucaoTab() {
  const [detailId, setDetailId] = useState<string | null>(null);
  const state = useQuery({
    queryKey: ["student", "checkin"],
    queryFn: () => apiFetch<CheckinListDto>("/api/student/checkin"),
  });

  if (state.isPending) {
    return <p className="mt-8 text-body text-muted-foreground">Carregando…</p>;
  }
  if (state.isError) {
    return (
      <p className="mt-8 text-body text-destructive">
        Não foi possível carregar sua evolução. Tente novamente.
      </p>
    );
  }

  const { checkins, weightSeries } = state.data;

  if (checkins.length === 0) {
    return (
      <div className="mt-2">
        <h1 className="font-heading text-headline font-semibold tracking-tight">
          Minha evolução
        </h1>
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-card/60 p-10 text-center ">
          <p className="mx-auto max-w-[42ch] text-body text-muted-foreground">
            Você ainda não enviou nenhum check-in. Faça seu primeiro na aba
            Check-in e acompanhe sua evolução aqui.
          </p>
        </div>
      </div>
    );
  }

  const first = weightSeries[0]?.weightKg;
  const last = weightSeries[weightSeries.length - 1]?.weightKg;
  const delta =
    first !== undefined && last !== undefined ? last - first : undefined;

  return (
    <div className="mt-2 min-w-0">
      <h1 className="font-heading text-headline font-semibold tracking-tight">
        Minha evolução
      </h1>

      {/* Weight chart */}
      {weightSeries.length > 0 ? (
        <div className="mt-5 rounded-2xl bg-card p-4 shadow-rest">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <div className="text-label text-muted-foreground">
                Peso atual
              </div>
              <div className="font-heading text-headline font-bold tabular-nums tracking-tight">
                {last !== undefined ? `${formatCheckinWeight(last)} kg` : "—"}
              </div>
            </div>
            {delta !== undefined && delta !== 0 ? (
              <span
                className={cn(
                  "flex items-center gap-1 rounded-full px-2.5 py-1 text-body-dense font-semibold tabular-nums",
                  delta < 0
                    ? "bg-primary-light text-primary"
                    : "bg-amber-100 text-warn-fg dark:bg-amber-950/40",
                )}
              >
                {delta < 0 ? (
                  <TrendingDown className="size-4" />
                ) : (
                  <TrendingUp className="size-4" />
                )}
                {delta < 0 ? "−" : "+"}
                {formatCheckinWeight(Math.abs(delta))} kg
              </span>
            ) : null}
          </div>
          <WeightChart series={weightSeries} />
          {weightSeries.length === 1 ? (
            <p className="mt-2 text-center text-label text-muted-foreground">
              Registre mais check-ins para ver sua curva de evolução.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* History */}
      <div className="mt-4 rounded-2xl bg-card p-4 shadow-rest">
        <div className="mb-1 text-subtitle font-semibold">Histórico de check-ins</div>
        <div className="flex flex-col">
          {checkins.map((c) => (
            <CheckinRow key={c.id} checkin={c} onOpen={() => setDetailId(c.id)} />
          ))}
        </div>
      </div>

      <CheckinDetailDialog
        checkinId={detailId}
        onClose={() => setDetailId(null)}
      />
    </div>
  );
}

/** One timeline row (a button): date + weight + note; opens the detail modal. */
function CheckinRow({
  checkin,
  onOpen,
}: {
  checkin: CheckinDto;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex items-start gap-3 border-b border-border-light py-2.5 text-left transition-colors last:border-b-0 hover:bg-muted/40"
    >
      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-body font-semibold tabular-nums">
            {checkin.weightKg !== null
              ? `${formatCheckinWeight(checkin.weightKg)} kg`
              : "Anotação"}
          </span>
          {checkin.author === "coach" ? (
            <Badge
              variant="neutral"
              className="h-4 px-1.5 py-0 text-eyebrow font-semibold"
            >
              coach
            </Badge>
          ) : null}
          {checkin.photoCount > 0 ? (
            <span className="text-label text-muted-foreground">
              {checkin.photoCount}{" "}
              {checkin.photoCount === 1 ? "foto" : "fotos"}
            </span>
          ) : null}
          {checkin.author === "student" ? (
            isCheckinPending(checkin) ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-label font-semibold text-warn-fg dark:bg-amber-950/40">
                <Clock className="size-3" /> aguardando resposta
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-light px-1.5 py-0.5 text-label font-semibold text-primary">
                <MessageCircle className="size-3" /> respondido
              </span>
            )
          ) : null}
        </div>
        {checkin.note ? (
          <p className="mt-0.5 line-clamp-2 text-body-dense text-muted-foreground">
            {checkin.note}
          </p>
        ) : null}
      </div>
      <span className="flex shrink-0 items-center gap-1 text-label text-muted-foreground">
        {formatCheckinDate(checkin.date)}
        <ChevronRight className="size-3.5" />
      </span>
    </button>
  );
}

/** The history-entry modal: weight + note + the four pose photos. */
function CheckinDetailDialog({
  checkinId,
  onClose,
}: {
  checkinId: string | null;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ["student", "checkin", "detail", checkinId],
    queryFn: () =>
      apiFetch<CheckinDetailDto>(`/api/student/checkin/${checkinId}`),
    enabled: checkinId !== null,
  });

  const d = detail.data;

  return (
    <Dialog open={checkinId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="posture-reading max-h-[88vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-title">
            {d?.weightKg !== null && d?.weightKg !== undefined
              ? `${formatCheckinWeight(d.weightKg)} kg`
              : "Check-in"}
            {d?.author === "coach" ? (
              <Badge
                variant="neutral"
                className="h-4 px-1.5 py-0 text-eyebrow font-semibold"
              >
                coach
              </Badge>
            ) : null}
          </DialogTitle>
          {d ? (
            <p className="text-label text-muted-foreground">
              {formatCheckinDate(d.date)}
            </p>
          ) : null}
        </DialogHeader>

        {detail.isPending && checkinId ? (
          <p className="text-body text-muted-foreground">Carregando…</p>
        ) : detail.isError ? (
          <p className="text-body text-destructive">
            Não foi possível carregar este check-in.
          </p>
        ) : d ? (
          <div className="flex flex-col gap-4">
            {d.note ? (
              <div className="rounded-xl bg-muted/40 px-3.5 py-3 text-body text-foreground">
                {d.note}
              </div>
            ) : null}

            {/* The coach's response (once reviewed). */}
            {d.feedback ? (
              <div className="rounded-xl border border-primary/25 bg-primary-light/50 px-3.5 py-3">
                <div className="mb-1 flex items-center gap-1.5 text-label font-semibold text-primary">
                  <MessageCircle className="size-3.5" />
                  Resposta do coach
                </div>
                <p className="whitespace-pre-line text-body text-foreground">
                  {d.feedback}
                </p>
              </div>
            ) : d.author === "student" ? (
              <div className="flex items-center gap-1.5 rounded-xl bg-warn-bg px-3.5 py-2.5 text-body-dense font-medium text-warn-fg dark:bg-amber-950/30">
                <Clock className="size-4" />
                Aguardando resposta do seu coach.
              </div>
            ) : null}

            {/* Measures the coach recorded, if any. */}
            {d.assessment ? <AssessmentView assessment={d.assessment} /> : null}

            {/* The dieta/treino that were in force on this date. */}
            <PlanSnapshotView diet={d.diet} workout={d.workout} />

            {d.photos.length > 0 ? (
              <div>
                <div className="mb-2 text-label font-medium text-muted-foreground">
                  Fotos
                </div>
                <CheckinPhotoGrid
                  basePath={`/api/student/checkin/${d.id}/photo`}
                  photos={d.photos}
                />
              </div>
            ) : (
              <p className="text-body text-muted-foreground">
                Sem fotos neste check-in.
              </p>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*  Dieta tab                                                                   */
/* -------------------------------------------------------------------------- */

function DietTab() {
  const [selectedFood, setSelectedFood] = useState<TreeItem | null>(null);
  const [historyVersionId, setHistoryVersionId] = useState<string | null>(null);

  const state = useQuery({
    queryKey: ["student", "diet"],
    queryFn: () => apiFetch<MyDietStateDto>("/api/student/diet"),
  });

  if (state.isPending) {
    return <p className="mt-8 text-body text-muted-foreground">Carregando…</p>;
  }
  if (state.isError) {
    return (
      <p className="mt-8 text-body text-destructive">
        Não foi possível carregar sua dieta. Tente novamente.
      </p>
    );
  }

  const { current, history } = state.data;

  // History rows: every published version except the current active one,
  // newest first. Flat, read-only list (faithful to the design).
  const historyRows = history
    .flatMap((d) =>
      d.versions.map((v) => ({
        versionId: v.versionId,
        version: v.version,
        dietId: d.dietId,
        dietName: d.dietName,
        status: d.status,
        publishedAt: v.publishedAt,
      })),
    )
    .filter(
      (r) =>
        !(
          current &&
          r.dietId === current.dietId &&
          r.version === current.version
        ),
    )
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  if (!current && historyRows.length === 0) {
    return (
      <div className="mt-2">
        <h1 className="font-heading text-headline font-semibold tracking-tight">
          Dieta
        </h1>
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-card/60 p-10 text-center ">
          <p className="mx-auto max-w-[42ch] text-body text-muted-foreground">
            Você ainda não tem uma dieta. Assim que seu coach publicar, ela
            aparece aqui.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {current ? (
        <>
          {/* Header */}
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2.5">
            <div>
              <h1 className="font-heading text-headline font-semibold tracking-tight">
                {current.dietName}
              </h1>
              <p className="mt-1 text-body-dense text-muted-foreground">
                Versão {current.version} · publicada em{" "}
                {formatDate(current.publishedAt)}
              </p>
            </div>
            <Badge className="bg-primary-light font-semibold text-primary">
              v{current.version} vigente
            </Badge>
          </div>

          {/* Total macros + ratio */}
          <div className="mb-4 rounded-2xl bg-card p-4 shadow-rest">
            <MacroSummary totals={current.tree.totals} />
            <RatioBar macros={current.tree.totals} className="mt-3.5" />
          </div>

          {/* Meals */}
          <div className="grid gap-4 lg:grid-cols-2">
            {current.tree.meals.map((meal, mi) => (
              <MealCard key={mi} meal={meal} onOpenFood={setSelectedFood} />
            ))}
          </div>
        </>
      ) : (
        <h1 className="font-heading text-headline font-semibold tracking-tight">
          Dieta
        </h1>
      )}

      {/* History */}
      {historyRows.length > 0 ? (
        <section className="mt-8 border-t border-border pt-5">
          <h2 className="mb-3 font-heading text-subtitle font-semibold text-muted-foreground">
            Dietas anteriores
          </h2>
          <div className="flex flex-col gap-2.5">
            {historyRows.map((r) => (
              <button
                key={r.versionId}
                onClick={() => setHistoryVersionId(r.versionId)}
                className="flex items-center gap-3.5 rounded-xl bg-card p-3.5 text-left shadow-rest transition-colors hover:bg-muted/40"
              >
                <div className="flex size-[38px] shrink-0 items-center justify-center rounded-[9px] bg-surface-dark-mid font-heading text-label font-bold tabular-nums text-white">
                  v{r.version}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-body font-semibold">
                    {r.dietName}
                  </div>
                  <div className="mt-0.5 text-label text-muted-foreground">
                    {r.status === "archived" ? "Arquivada" : "Ativa"} · publicada
                    em {formatDate(r.publishedAt)}
                  </div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <FoodDetailDialog
        item={selectedFood}
        onClose={() => setSelectedFood(null)}
      />
      <HistoryVersionDialog
        versionId={historyVersionId}
        onClose={() => setHistoryVersionId(null)}
      />
    </div>
  );
}

/** The P/C/G distribution bar. */
function RatioBar({
  macros,
  className = "",
}: {
  macros: DietMacrosDto;
  className?: string;
}) {
  return (
    <div className={`flex h-1.5 overflow-hidden rounded bg-muted ${className}`}>
      {macroRatio(macros).map((seg, i) => (
        <div key={i} className={seg.color} style={{ width: `${seg.pct}%` }} />
      ))}
    </div>
  );
}

/** One meal: header + clickable food rows + per-meal macro footer. */
function MealCard({
  meal,
  onOpenFood,
}: {
  meal: TreeMeal;
  onOpenFood: (item: TreeItem) => void;
}) {
  return (
    <div className="self-start overflow-hidden rounded-2xl bg-card shadow-rest">
      <div className="flex items-baseline gap-2.5 border-b border-border-light px-[18px] py-3.5">
        <span className="font-heading text-subtitle font-semibold">
          {meal.name}
        </span>
        {meal.time ? (
          <span className="text-label text-muted-foreground">{meal.time}</span>
        ) : null}
      </div>
      {meal.items.map((item, ii) => {
        const q = quantity(item.grams, item.measureLabel, item.measureGrams);
        return (
          <button
            key={ii}
            onClick={() => onOpenFood(item)}
            className="flex w-full items-start gap-3 border-b border-border-light px-[18px] py-3 text-left text-body-dense transition-colors last:border-b-0 hover:bg-muted/40"
          >
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-foreground">
                {item.description}
              </div>
              {subCount(item) > 0 ? (
                <div className="mt-1 inline-flex items-center gap-1 text-label font-medium text-warn-fg">
                  <Repeat className="size-3 shrink-0" />
                  <span>
                    {subCount(item)}{" "}
                    {subCount(item) === 1 ? "substituição" : "substituições"}
                  </span>
                </div>
              ) : null}
            </div>
            <div className="shrink-0 text-right">
              <div className="whitespace-nowrap text-body font-semibold tabular-nums text-foreground">
                {q.main}
              </div>
              {q.sub ? (
                <div className="mt-px text-label tabular-nums text-muted-foreground">
                  {q.sub}
                </div>
              ) : null}
              {item.macros.energyKcal !== null ? (
                <div className="mt-px text-label tabular-nums text-muted-foreground">
                  {formatKcal(item.macros.energyKcal)} kcal
                </div>
              ) : null}
            </div>
            <ChevronRight className="mt-1 size-4 shrink-0 self-center text-muted-foreground" />
          </button>
        );
      })}
      <div className="flex flex-wrap justify-end gap-x-4 gap-y-1 bg-muted/30 px-[18px] py-2.5 dark:bg-muted/10">
        <MacroSummary totals={meal.totals} />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Food-detail dialog (macros + distribution + substitutions)                 */
/* -------------------------------------------------------------------------- */

function FoodDetailDialog({
  item,
  onClose,
}: {
  item: TreeItem | null;
  onClose: () => void;
}) {
  const macroCards = item
    ? [
        {
          label: "Calorias",
          value: formatKcal(item.macros.energyKcal),
          unit: "kcal",
          color: "text-primary",
          bg: "bg-primary-light",
        },
        {
          label: "Proteínas",
          value: formatGrams(item.macros.protein),
          unit: "",
          color: "text-info-fg",
          bg: "bg-info-bg dark:bg-blue-950/40",
        },
        {
          label: "Carboidratos",
          value: formatGrams(item.macros.carbohydrate),
          unit: "",
          color: "text-destructive",
          bg: "bg-danger-bg dark:bg-red-950/40",
        },
        {
          label: "Gorduras",
          value: formatGrams(item.macros.fat),
          unit: "",
          color: "text-amber-600",
          bg: "bg-warn-bg dark:bg-amber-950/40",
        },
      ]
    : [];
  const q = item
    ? quantity(item.grams, item.measureLabel, item.measureGrams)
    : null;

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="posture-reading max-h-[88vh] overflow-y-auto sm:max-w-[520px]">
        {item ? (
          <>
            <DialogHeader>
              <DialogTitle className="font-heading text-title">
                {item.description}
              </DialogTitle>
              <p className="text-label text-muted-foreground">
                Porção: {q!.main}
                {q!.sub ? ` · ${q!.sub}` : ""}
              </p>
            </DialogHeader>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {macroCards.map((mc) => (
                <div key={mc.label} className={`rounded-xl p-3.5 ${mc.bg}`}>
                  <div className="flex items-baseline gap-1">
                    <span
                      className={`font-heading text-headline font-bold tabular-nums ${mc.color}`}
                    >
                      {mc.value}
                    </span>
                    {mc.unit ? (
                      <span
                        className={`text-label font-semibold opacity-80 ${mc.color}`}
                      >
                        {mc.unit}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 text-label font-medium text-muted-foreground">
                    {mc.label}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-card p-3.5 shadow-rest">
              <div className="mb-2 text-label font-medium text-muted-foreground">
                Distribuição de macros
              </div>
              <div className="flex h-2 overflow-hidden rounded bg-muted">
                {macroRatio(item.macros).map((seg, i) => (
                  <div
                    key={i}
                    className={seg.color}
                    style={{ width: `${seg.pct}%` }}
                  />
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-3.5 text-label font-semibold text-text-secondary">
                {[
                  { label: "Proteína", color: "bg-info-fg" },
                  { label: "Carbo", color: "bg-destructive" },
                  { label: "Gordura", color: "bg-amber-600" },
                ].map((k) => (
                  <span key={k.label} className="inline-flex items-center gap-1.5">
                    <span
                      className={`size-2 shrink-0 rounded-full ${k.color}`}
                      aria-hidden
                    />
                    {k.label}
                  </span>
                ))}
              </div>
            </div>

            {subCount(item) > 0 ? (
              <div>
                <div className="mb-2 font-heading text-subtitle font-semibold">
                  Substituições equivalentes
                </div>
                <div className="overflow-hidden rounded-xl bg-card shadow-rest">
                  {/* Coach-defined equivalences (already scaled, may use a measure). */}
                  {item.substitutes.map((s, si) => {
                    const sq = quantity(
                      s.grams,
                      s.measureLabel,
                      s.measureGrams,
                    );
                    return (
                      <div
                        key={`e${si}`}
                        className="flex items-center gap-2 border-b border-border-light px-3.5 py-3 text-body-dense text-warn-fg last:border-b-0"
                      >
                        <Repeat className="size-3.5 shrink-0" />
                        <span>
                          ≈ {sq.main} {s.description}
                        </span>
                      </div>
                    );
                  })}
                  {/* Catalog substitutes (scaled to the portion). */}
                  {catalogSubs(item).map((s) => (
                    <div
                      key={`c${s.foodId}`}
                      className="flex items-center gap-2 border-b border-border-light px-3.5 py-3 text-body-dense text-warn-fg last:border-b-0"
                    >
                      <Repeat className="size-3.5 shrink-0" />
                      <span>
                        ≈ {formatGrams(s.grams)} {s.description}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*  History version dialog (flat, read-only)                                    */
/* -------------------------------------------------------------------------- */

function HistoryVersionDialog({
  versionId,
  onClose,
}: {
  versionId: string | null;
  onClose: () => void;
}) {
  const version = useQuery({
    queryKey: ["student", "diet", "version", versionId],
    queryFn: () =>
      apiFetch<StudentDietVersionDto>(
        `/api/student/diet/versions/${versionId}`,
      ),
    enabled: versionId !== null,
  });

  return (
    <Dialog open={versionId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="posture-reading max-h-[88vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="font-heading text-title">
            {version.data
              ? `${version.data.dietName} · v${version.data.version}`
              : "Dieta"}
          </DialogTitle>
          {version.data ? (
            <p className="text-label text-muted-foreground">
              Publicada em {formatDate(version.data.publishedAt)}
            </p>
          ) : null}
        </DialogHeader>

        {version.isPending && versionId ? (
          <p className="text-body text-muted-foreground">Carregando…</p>
        ) : version.isError ? (
          <p className="text-body text-destructive">
            Não foi possível carregar esta versão.
          </p>
        ) : version.data ? (
          <div className="flex flex-col gap-3.5">
            {version.data.tree.meals.map((meal, mi) => (
              <div
                key={mi}
                className="overflow-hidden rounded-xl bg-card shadow-rest"
              >
                <div className="border-b border-border-light px-4 py-3 font-heading text-subtitle font-semibold">
                  {meal.name}
                  {meal.time ? (
                    <span className="ml-2 text-label font-normal text-muted-foreground">
                      {meal.time}
                    </span>
                  ) : null}
                </div>
                {meal.items.map((item, ii) => {
                  const q = quantity(
                    item.grams,
                    item.measureLabel,
                    item.measureGrams,
                  );
                  return (
                    <div
                      key={ii}
                      className="flex items-center justify-between gap-2.5 border-b border-border-light px-4 py-2.5 text-body-dense last:border-b-0"
                    >
                      <span className="font-medium text-foreground">
                        {item.description}
                      </span>
                      <span className="shrink-0 whitespace-nowrap font-semibold text-muted-foreground">
                        {q.main}
                        {q.sub ? ` · ${q.sub}` : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
            <p className="text-label text-muted-foreground">
              Versão arquivada · somente leitura.
            </p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*  Treino tab                                                                  */
/* -------------------------------------------------------------------------- */

function WorkoutTab() {
  const [detail, setDetail] = useState<{
    exercise: WorkoutExerciseDto;
    group: GroupInfo | null;
  } | null>(null);
  const [historyVersionId, setHistoryVersionId] = useState<string | null>(null);

  const state = useQuery({
    queryKey: ["student", "workout"],
    queryFn: () => apiFetch<MyWorkoutStateDto>("/api/student/workout"),
  });
  const openGymDownload = useMutation({
    mutationFn: () => apiFetch<OpenGymExportResponse>("/api/student/workout/opengym"),
    onSuccess: downloadOpenGymPlan,
  });

  if (state.isPending) {
    return <p className="mt-8 text-body text-muted-foreground">Carregando…</p>;
  }
  if (state.isError) {
    return (
      <p className="mt-8 text-body text-destructive">
        Não foi possível carregar seu treino. Tente novamente.
      </p>
    );
  }

  const { current, history, usesOpenGym } = state.data;

  const historyRows = history
    .flatMap((w) =>
      w.versions.map((v) => ({
        versionId: v.versionId,
        version: v.version,
        workoutId: w.workoutId,
        workoutName: w.workoutName,
        status: w.status,
        publishedAt: v.publishedAt,
      })),
    )
    .filter(
      (r) =>
        !(
          current &&
          r.workoutId === current.workoutId &&
          r.version === current.version
        ),
    )
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  if (!current && historyRows.length === 0) {
    return (
      <div className="mt-2">
        <h1 className="font-heading text-headline font-semibold tracking-tight">
          Treino
        </h1>
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-card/60 p-10 text-center ">
          <p className="mx-auto max-w-[42ch] text-body text-muted-foreground">
            Você ainda não tem um treino. Assim que seu coach publicar, ele
            aparece aqui.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {current ? (
        <>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2.5">
            <div>
              <h1 className="font-heading text-headline font-semibold tracking-tight">
                {current.workoutName}
              </h1>
              <p className="mt-1 text-body-dense text-muted-foreground">
                Versão {current.version} · publicada em{" "}
                {formatDate(current.publishedAt)}
              </p>
            </div>
            <Badge className="bg-primary-light font-semibold text-primary">
              v{current.version} vigente
            </Badge>
          </div>

          {usesOpenGym && (
            <section className="mb-4 rounded-xl bg-card p-4 shadow-rest">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-heading text-subtitle font-semibold">
                  Treino no openGym
                </h2>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openGymDownload.mutate()}
                  disabled={openGymDownload.isPending}
                >
                  <FileDown className="size-4" />
                  {openGymDownload.isPending ? "Baixando…" : "Baixar para o openGym"}
                </Button>
              </div>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-body-dense text-muted-foreground">
                <li>Baixe o arquivo do treino.</li>
                <li>No openGym, abra a importação de plano.</li>
                <li>Escolha o arquivo baixado.</li>
              </ol>
              {openGymDownload.isError && (
                <p className="mt-2 text-body-dense text-destructive">
                  Não foi possível baixar o arquivo. Tente novamente.
                </p>
              )}
            </section>
          )}

          <WorkoutSessionsView
            sessions={current.sessions}
            cardio={current.cardio}
            onExerciseClick={(exercise, group) => setDetail({ exercise, group })}
            posture="reading"
          />
        </>
      ) : (
        <h1 className="font-heading text-headline font-semibold tracking-tight">
          Treino
        </h1>
      )}

      {historyRows.length > 0 ? (
        <section className="mt-8 border-t border-border pt-5">
          <h2 className="mb-3 font-heading text-subtitle font-semibold text-muted-foreground">
            Treinos anteriores
          </h2>
          <div className="flex flex-col gap-2.5">
            {historyRows.map((r) => (
              <button
                key={r.versionId}
                onClick={() => setHistoryVersionId(r.versionId)}
                className="flex items-center gap-3.5 rounded-xl bg-card p-3.5 text-left shadow-rest transition-colors hover:bg-muted/40"
              >
                <div className="flex size-[38px] shrink-0 items-center justify-center rounded-[9px] bg-surface-dark-mid font-heading text-label font-bold tabular-nums text-white">
                  v{r.version}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-body font-semibold">
                    {r.workoutName}
                  </div>
                  <div className="mt-0.5 text-label text-muted-foreground">
                    {r.status === "archived" ? "Arquivado" : "Ativo"} · publicado
                    em {formatDate(r.publishedAt)}
                  </div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <WorkoutExerciseDetail
        exercise={detail?.exercise ?? null}
        group={detail?.group ?? null}
        onClose={() => setDetail(null)}
        posture="reading"
      />
      <WorkoutHistoryDialog
        versionId={historyVersionId}
        onClose={() => setHistoryVersionId(null)}
      />
    </div>
  );
}

function WorkoutHistoryDialog({
  versionId,
  onClose,
}: {
  versionId: string | null;
  onClose: () => void;
}) {
  const version = useQuery({
    queryKey: ["student", "workout", "version", versionId],
    queryFn: () =>
      apiFetch<StudentWorkoutVersionDto>(
        `/api/student/workout/versions/${versionId}`,
      ),
    enabled: versionId !== null,
  });

  return (
    <Dialog open={versionId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="posture-reading max-h-[88vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="font-heading text-title">
            {version.data
              ? `${version.data.workoutName} · v${version.data.version}`
              : "Treino"}
          </DialogTitle>
          {version.data ? (
            <p className="text-label text-muted-foreground">
              Publicado em {formatDate(version.data.publishedAt)}
            </p>
          ) : null}
        </DialogHeader>

        {version.isPending && versionId ? (
          <p className="text-body text-muted-foreground">Carregando…</p>
        ) : version.isError ? (
          <p className="text-body text-destructive">
            Não foi possível carregar esta versão.
          </p>
        ) : version.data ? (
          <div className="flex flex-col gap-3.5">
            <WorkoutSessionsView
              sessions={version.data.sessions}
              cardio={version.data.cardio}
              posture="reading"
            />
            <p className="text-label text-muted-foreground">
              Versão arquivada · somente leitura.
            </p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
