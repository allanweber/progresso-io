"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Building2, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Plan } from "@/db/schema";
import { apiFetch } from "@/lib/api-client";
import {
  CLINIC_INVOICE_STATE_LABELS,
  CLINIC_INVOICE_STATES,
  CLINIC_STATUS_LABELS,
  CLINIC_STATUS_VALUES,
  clinicInvoiceState,
  clinicStatus,
  type AdminClinicDto,
  type ClinicInvoiceState,
  type ClinicStatus,
} from "@/lib/admin";
import { formatDateBR } from "@/lib/format";
import { PLAN_META } from "@/lib/plans";

type ClinicRow = AdminClinicDto & {
  status: ClinicStatus;
  invoice: { state: ClinicInvoiceState; daysLate: number };
};

const STATUS_BADGE: Record<
  ClinicStatus,
  "ok" | "info" | "warn" | "neutral" | "danger"
> = {
  subscribed: "ok",
  trial: "info",
  trial_ended: "warn",
  free: "neutral",
  blocked: "danger",
};

const PLAN_OPTIONS: Plan[] = ["free", "solo", "clinica", "enterprise"];

const columnHelper = createColumnHelper<ClinicRow>();

function planName(plan: string): string {
  return PLAN_META[plan as Plan]?.name ?? plan;
}

function daysLabel(days: number): string {
  return days === 1 ? "1 dia" : `${days} dias`;
}

function trialText(c: ClinicRow): string {
  if (!c.trialEndsAt) return "—";
  const date = formatDateBR(c.trialEndsAt.slice(0, 10));
  return c.status === "trial" ? `Termina ${date}` : `Terminou ${date}`;
}

function InvoiceCell({ c }: { c: ClinicRow }) {
  if (c.invoice.state === "overdue") {
    return (
      <div>
        <Badge variant="danger">
          Atrasada há {daysLabel(c.invoice.daysLate)}
        </Badge>
        <div className="mt-1 text-xs text-muted-foreground">
          Venceu {formatDateBR(c.overdueSince)}
        </div>
      </div>
    );
  }
  if (c.invoice.state === "upcoming") {
    return (
      <span className="text-body-dense text-foreground">
        Vence {formatDateBR(c.nextDueDate)}
      </span>
    );
  }
  return <span className="text-body-dense text-muted-foreground">—</span>;
}

export default function AdminClinicsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | ClinicStatus>("all");
  const [plan, setPlan] = useState<"all" | Plan>("all");
  const [invoice, setInvoice] = useState<"all" | ClinicInvoiceState>("all");
  const [deleteTarget, setDeleteTarget] = useState<AdminClinicDto | null>(null);
  const [confirmText, setConfirmText] = useState("");

  const list = useQuery({
    queryKey: ["admin-clinics"],
    queryFn: () =>
      apiFetch<{ clinics: AdminClinicDto[] }>("/api/admin/clinics").then(
        (r) => r.clinics,
      ),
  });

  const del = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: true; deletedUsers: number }>(`/api/admin/clinics/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-clinics"] });
      queryClient.invalidateQueries({ queryKey: ["admin-anamneses"] });
      setDeleteTarget(null);
      setConfirmText("");
    },
  });

  const allRows = useMemo<ClinicRow[]>(() => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    return (list.data ?? []).map((c) => ({
      ...c,
      status: clinicStatus(c, now),
      invoice: clinicInvoiceState(c, today),
    }));
  }, [list.data]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allRows.filter(
      (c) =>
        (status === "all" || c.status === status) &&
        (plan === "all" || c.plan === plan) &&
        (invoice === "all" || c.invoice.state === invoice) &&
        (!term ||
          c.name.toLowerCase().includes(term) ||
          (c.ownerEmail ?? "").toLowerCase().includes(term)),
    );
  }, [allRows, search, status, plan, invoice]);

  const columns = useMemo(
    () => [
      columnHelper.accessor("name", {
        header: "Clínica",
        cell: (ctx) => {
          const c = ctx.row.original;
          return (
            <div className="min-w-0">
              <Link
                href={`/admin/clinics/${c.id}`}
                className="font-medium text-foreground hover:text-primary hover:underline"
              >
                {c.name}
              </Link>
              <div className="text-xs text-muted-foreground">
                {c.ownerEmail ?? "—"}
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor("status", {
        header: "Status",
        cell: (ctx) => (
          <Badge variant={STATUS_BADGE[ctx.getValue()]}>
            {CLINIC_STATUS_LABELS[ctx.getValue()]}
          </Badge>
        ),
      }),
      columnHelper.accessor("plan", {
        header: "Plano",
        cell: (ctx) => {
          const c = ctx.row.original;
          return (
            <div>
              <div className="text-body-dense text-foreground">
                {planName(c.plan)}
              </div>
              {c.plan === "free" && c.intendedPlan && c.intendedPlan !== "free" && (
                <div className="text-xs text-muted-foreground">
                  Escolheu {planName(c.intendedPlan)}
                </div>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor("trialEndsAt", {
        header: "Teste grátis",
        cell: (ctx) => (
          <span className="text-body-dense text-muted-foreground">
            {trialText(ctx.row.original)}
          </span>
        ),
      }),
      columnHelper.display({
        id: "invoice",
        header: "Próxima fatura",
        cell: (ctx) => <InvoiceCell c={ctx.row.original} />,
      }),
      columnHelper.display({
        id: "members",
        header: "Coaches / Alunos",
        cell: (ctx) => (
          <span className="text-body-dense text-muted-foreground">
            {ctx.row.original.coachCount} / {ctx.row.original.studentCount}
          </span>
        ),
      }),
      columnHelper.display({
        id: "actions",
        header: "",
        cell: (ctx) => (
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setConfirmText("");
                setDeleteTarget(ctx.row.original);
              }}
              aria-label={`Excluir ${ctx.row.original.name}`}
              className="text-destructive hover:text-destructive"
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ),
      }),
    ],
    [],
  );

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const canDelete =
    deleteTarget !== null && confirmText.trim() === deleteTarget.name;

  function openDelete(c: AdminClinicDto) {
    setConfirmText("");
    setDeleteTarget(c);
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex items-center gap-2">
        <Building2 className="size-6 text-primary" strokeWidth={2} />
        <h1 className="font-heading text-2xl font-bold text-foreground">
          Clínicas
        </h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Todas as clínicas da plataforma, com plano, teste grátis e faturas.
        Excluir uma clínica é permanente e remove seus coaches, alunos e todos os
        dados.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Nome ou e-mail…"
          aria-label="Buscar clínica"
          className="h-11"
        />
        <Select
          value={status}
          onValueChange={(v) => setStatus(v as "all" | ClinicStatus)}
        >
          <SelectTrigger className="w-full" aria-label="Filtrar por status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os status</SelectItem>
            {CLINIC_STATUS_VALUES.map((s) => (
              <SelectItem key={s} value={s}>
                {CLINIC_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={plan} onValueChange={(v) => setPlan(v as "all" | Plan)}>
          <SelectTrigger className="w-full" aria-label="Filtrar por plano">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os planos</SelectItem>
            {PLAN_OPTIONS.map((p) => (
              <SelectItem key={p} value={p}>
                {planName(p)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={invoice}
          onValueChange={(v) => setInvoice(v as "all" | ClinicInvoiceState)}
        >
          <SelectTrigger className="w-full" aria-label="Filtrar por fatura">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as faturas</SelectItem>
            {CLINIC_INVOICE_STATES.map((s) => (
              <SelectItem key={s} value={s}>
                {CLINIC_INVOICE_STATE_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {list.isError && (
        <p className="mt-4 text-sm text-destructive">
          {(list.error as Error).message}
        </p>
      )}

      <div className="mt-4 hidden overflow-x-auto rounded-2xl bg-card shadow-rest md:block">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((header) => (
                  <TableHead key={header.id}>
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className="align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {!list.isLoading && rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="text-center text-muted-foreground"
                >
                  Nenhuma clínica encontrada.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <ul className="mt-4 space-y-2.5 md:hidden">
        {table.getRowModel().rows.map(({ original: c }) => (
          <li key={c.id} className="rounded-2xl bg-card p-4 shadow-rest">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  href={`/admin/clinics/${c.id}`}
                  className="font-medium text-foreground hover:text-primary hover:underline"
                >
                  {c.name}
                </Link>
                <div className="truncate text-body-dense text-muted-foreground">
                  {c.ownerEmail ?? "—"}
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => openDelete(c)}
                aria-label={`Excluir ${c.name}`}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant={STATUS_BADGE[c.status]}>
                {CLINIC_STATUS_LABELS[c.status]}
              </Badge>
              <span className="text-body-dense text-foreground">
                Plano {planName(c.plan)}
              </span>
              {c.plan === "free" && c.intendedPlan && c.intendedPlan !== "free" && (
                <span className="text-xs text-muted-foreground">
                  (escolheu {planName(c.intendedPlan)})
                </span>
              )}
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Teste grátis</dt>
              <dd className="text-foreground">{trialText(c)}</dd>
              <dt className="text-muted-foreground">Próxima fatura</dt>
              <dd>
                <InvoiceCell c={c} />
              </dd>
              <dt className="text-muted-foreground">Coaches / Alunos</dt>
              <dd className="text-foreground">
                {c.coachCount} / {c.studentCount}
              </dd>
            </dl>
          </li>
        ))}
        {!list.isLoading && rows.length === 0 && (
          <li className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Nenhuma clínica encontrada.
          </li>
        )}
      </ul>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(o) => {
          if (!o && !del.isPending) {
            setDeleteTarget(null);
            setConfirmText("");
            del.reset();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir clínica</DialogTitle>
          </DialogHeader>
          {deleteTarget && (
            <>
              <p className="text-body-dense text-muted-foreground">
                A clínica{" "}
                <strong className="text-foreground">{deleteTarget.name}</strong> e
                TODOS os seus dados serão excluídos permanentemente:{" "}
                <strong className="text-foreground">
                  {deleteTarget.coachCount}
                </strong>{" "}
                coach(es),{" "}
                <strong className="text-foreground">
                  {deleteTarget.studentCount}
                </strong>{" "}
                aluno(s), além de dietas, treinos, anamneses e catálogo próprio.
                Esta ação não pode ser desfeita.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-clinic">
                  Digite{" "}
                  <strong className="text-foreground">{deleteTarget.name}</strong>{" "}
                  para confirmar
                </Label>
                <Input
                  id="confirm-clinic"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  autoComplete="off"
                  placeholder={deleteTarget.name}
                />
              </div>
            </>
          )}
          {del.isError && (
            <p className="text-body-dense font-medium text-destructive">
              {(del.error as Error).message}
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={del.isPending}>
                Cancelar
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => deleteTarget && del.mutate(deleteTarget.id)}
              disabled={!canDelete || del.isPending}
            >
              {del.isPending ? "Excluindo…" : "Excluir clínica"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
