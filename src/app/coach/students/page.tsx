"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Plus, Sparkles, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { studentKeys } from "@/lib/student-queries";
import { apiFetch } from "@/lib/api-client";
import {
  formatUsage,
  isAtLimit,
  type PlanUsageDto,
} from "@/lib/plans";
import {
  ACCESS_LABELS,
  avatarPalette,
  deriveAccess,
  deriveStudentState,
  studentInitials,
  STUDENT_STATE_STYLES,
  type StudentRosterDto,
  type StudentStateKey,
} from "@/lib/students";
import { cn } from "@/lib/utils";
import { tintStyle } from "@/lib/tint";

const FILTERS: { key: StudentStateKey | "all"; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "active", label: "Ativos" },
  { key: "invited", label: "Convidados" },
  { key: "inactive", label: "Inativos" },
  { key: "archived", label: "Arquivados" },
];

const dateFmt = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const columnHelper = createColumnHelper<StudentRosterDto>();

const columns = [
  columnHelper.accessor((s) => `${s.firstName} ${s.lastName}`, {
    id: "student",
    header: "Aluno",
    cell: (ctx) => {
      const s = ctx.row.original;
      return (
        <div className="flex items-center gap-3">
          <div
            className="tint flex size-9 shrink-0 items-center justify-center rounded-full text-body-dense font-semibold"
            style={tintStyle(avatarPalette(s.id).fg, avatarPalette(s.id).bg)}
          >
            {studentInitials(s.firstName, s.lastName)}
          </div>
          <div className="min-w-0">
            <div className="truncate font-semibold text-foreground">
              {s.firstName} {s.lastName}
            </div>
            <div className="truncate text-xs text-meta">{s.email}</div>
          </div>
        </div>
      );
    },
  }),
  columnHelper.display({
    id: "state",
    header: "Estado",
    cell: (ctx) => {
      const state = deriveStudentState(ctx.row.original);
      const style = STUDENT_STATE_STYLES[state.key];
      return (
        <span
          className="inline-block rounded-full px-2.5 py-1 text-xs font-semibold"
          style={{ color: style.color, background: style.bg }}
        >
          {state.label}
        </span>
      );
    },
  }),
  columnHelper.display({
    id: "access",
    header: "Acesso",
    cell: (ctx) => (
      <span className="text-body-dense text-text-secondary">
        {ACCESS_LABELS[deriveAccess(ctx.row.original)]}
      </span>
    ),
  }),
  columnHelper.accessor((s) => s.goal ?? "—", {
    id: "goal",
    header: "Objetivo",
    cell: (ctx) => (
      <span className="text-body-dense text-text-secondary">{ctx.getValue()}</span>
    ),
  }),
  columnHelper.accessor("updatedAt", {
    id: "updatedAt",
    header: "Última atividade",
    cell: (ctx) => (
      <span className="text-body-dense text-meta">
        {dateFmt.format(new Date(ctx.getValue()))}
      </span>
    ),
  }),
];

const STATE_KEYS: readonly (StudentStateKey | "all")[] = [
  "all",
  "active",
  "invited",
  "inactive",
  "archived",
];

export default function StudentsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Seed from the URL so returning from a student's profile keeps the filter.
  const [filter, setFilter] = useState<StudentStateKey | "all">(() => {
    const f = searchParams.get("filter");
    return f && STATE_KEYS.includes(f as StudentStateKey | "all")
      ? (f as StudentStateKey | "all")
      : "all";
  });

  // Mirror the active filter into the URL (replace, no history spam).
  useEffect(() => {
    const qs = filter === "all" ? "" : `?filter=${filter}`;
    router.replace(`${pathname}${qs}`, { scroll: false });
  }, [filter, pathname, router]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: studentKeys.list,
    queryFn: () =>
      apiFetch<{ students: StudentRosterDto[] }>("/api/students").then(
        (r) => r.students,
      ),
  });

  // Plan capacity for the header chip (shared cache with settings + dashboard).
  const { data: usage } = useQuery({
    queryKey: ["coach-plan-usage"],
    queryFn: () => apiFetch<PlanUsageDto>("/api/coach/plan-usage"),
  });

  const students = useMemo(() => data ?? [], [data]);
  const filtered = useMemo(
    () =>
      filter === "all"
        ? students
        : students.filter((s) => deriveStudentState(s).key === filter),
    [students, filter],
  );

  const activeCount = useMemo(
    () => students.filter((s) => s.status !== "archived").length,
    [students],
  );

  const table = useReactTable({
    data: filtered,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">
            Alunos
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {students.length} no total · {activeCount} ativos
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {usage ? (
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-3 py-1.5 text-body-dense font-medium",
                isAtLimit(usage.students.used, usage.students.limit)
                  ? "border-destructive/30 bg-destructive/10 text-destructive"
                  : "border-border bg-card text-muted-foreground",
              )}
              title={`Alunos ativos no plano ${usage.planName}`}
            >
              {formatUsage(usage.students.used, usage.students.limit)} alunos
            </span>
          ) : null}
          {usage && isAtLimit(usage.students.used, usage.students.limit) ? (
            <Button asChild>
              <Link href="/coach/settings">
                <Sparkles className="size-4" aria-hidden />
                Limite de {usage.students.limit} alunos · ver planos
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="outline">
                <Link href="/coach/students/import">
                  <Upload className="size-4" aria-hidden />
                  Importar alunos
                </Link>
              </Button>
              <Button asChild>
                <Link href="/coach/students/new">
                  <Plus className="size-4" />
                  Adicionar aluno
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={
              filter === f.key
                ? "rounded-full bg-primary px-3.5 py-1.5 text-body-dense font-medium text-primary-foreground"
                : "rounded-full border border-border bg-card px-3.5 py-1.5 text-body-dense font-medium text-text-secondary transition-colors hover:border-primary hover:text-primary"
            }
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="mt-4 rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground shadow-rest">
          Carregando alunos…
        </div>
      ) : isError ? (
        <div className="mt-4 rounded-2xl bg-card p-10 text-center text-sm text-destructive shadow-rest">
          {(error as Error).message}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground shadow-rest">
          {students.length === 0
            ? "Nenhum aluno ainda. Adicione o primeiro para começar."
            : "Nenhum aluno neste filtro."}
        </div>
      ) : (
        <>
          {/* Mobile: a card per aluno — the table's five columns don't fit a
              phone, so small screens get a stacked, tappable card list. */}
          <ul className="mt-4 space-y-3 md:hidden">
            {filtered.map((s) => {
              const state = deriveStudentState(s);
              const style = STUDENT_STATE_STYLES[state.key];
              return (
                <li key={s.id}>
                  <Link
                    href={`/coach/students/${s.id}`}
                    className="block rounded-2xl bg-card p-4 shadow-rest transition-colors hover:border-primary"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="tint flex size-10 shrink-0 items-center justify-center rounded-full text-body font-semibold"
                        style={tintStyle(avatarPalette(s.id).fg, avatarPalette(s.id).bg)}
                      >
                        {studentInitials(s.firstName, s.lastName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-foreground">
                            {s.firstName} {s.lastName}
                          </span>
                          <span
                            className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold"
                            style={{ color: style.color, background: style.bg }}
                          >
                            {state.label}
                          </span>
                        </div>
                        <div className="truncate text-xs text-meta">
                          {s.email}
                        </div>
                      </div>
                    </div>

                    <dl className="mt-3 flex items-start justify-between gap-3 border-t border-border-light pt-3 text-body-dense">
                      <div className="min-w-0">
                        <dt className="text-caption text-meta">Objetivo</dt>
                        <dd className="truncate text-text-secondary">
                          {s.goal ?? "—"}
                        </dd>
                      </div>
                      <div className="shrink-0 text-right">
                        <dt className="text-caption text-meta">Acesso</dt>
                        <dd className="text-text-secondary">
                          {ACCESS_LABELS[deriveAccess(s)]}
                        </dd>
                      </div>
                      <div className="shrink-0 text-right">
                        <dt className="text-caption text-meta">Atividade</dt>
                        <dd className="text-meta">
                          {dateFmt.format(new Date(s.updatedAt))}
                        </dd>
                      </div>
                    </dl>
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Desktop: the full TanStack table. */}
          <div className="mt-4 hidden overflow-x-auto rounded-2xl bg-card shadow-rest md:block">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id} className="border-border">
                    {hg.headers.map((header) => (
                      <TableHead key={header.id}>
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    onClick={() =>
                      router.push(`/coach/students/${row.original.id}`)
                    }
                    className="cursor-pointer hover:bg-surface-light"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="align-middle">
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
