"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useForm, useStore } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type RowSelectionState,
} from "@tanstack/react-table";
import { Download, Sparkles, Trash2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { studentKeys } from "@/lib/student-queries";
import { ApiError, apiFetch } from "@/lib/api-client";
import { formatPhone } from "@/lib/phone";
import type { PlanUsageDto } from "@/lib/plans";
import {
  IMPORT_FIELD_LABELS,
  importTemplateCsv,
  MAX_IMPORT_FILE_BYTES,
  readImportFile,
  SKIP_REASON_LABELS,
  validateImportRows,
  type BulkInviteResponse,
  type ImportedStudentDto,
  type ImportField,
  type ImportResponse,
  type ImportRow,
  type ImportRowErrors,
} from "@/lib/student-import";
import { MODALITY_LABELS, SEX_LABELS, SEX_VALUES, MODALITY_VALUES } from "@/lib/students";
import { cn } from "@/lib/utils";

const NOT_INFORMED = "__none__";

const EMPTY_IMPORT: { rows: ImportRow[] } = { rows: [] };

type PreviewMeta = { errors: ImportRowErrors[] };

const previewColumns = createColumnHelper<ImportRow>();
const importedColumns = createColumnHelper<ImportedStudentDto>();

function downloadTemplate() {
  const blob = new Blob([importTemplateCsv()], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "modelo-alunos.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function CellError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs text-destructive">
      {message}
    </p>
  );
}

export default function StudentImportPage() {
  const queryClient = useQueryClient();
  const usage = useQuery({
    queryKey: ["coach-plan-usage"],
    queryFn: () => apiFetch<PlanUsageDto>("/api/coach/plan-usage"),
  });
  const hasWhatsapp = usage.data?.whatsapp ?? true;

  const [fileError, setFileError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [inviteFailures, setInviteFailures] = useState<Map<string, string>>(new Map());
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  const importMutation = useMutation({
    mutationFn: (rows: ImportRow[]) =>
      apiFetch<ImportResponse>("/api/students/import", {
        method: "POST",
        body: JSON.stringify({ rows }),
      }),
    onSuccess: (data) => {
      setResult(data);
      setRowSelection({});
      queryClient.invalidateQueries({ queryKey: studentKeys.list });
      queryClient.invalidateQueries({ queryKey: ["coach-plan-usage"] });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: (studentIds: string[]) =>
      apiFetch<BulkInviteResponse>("/api/students/invites", {
        method: "POST",
        body: JSON.stringify({ studentIds }),
      }),
    onSuccess: (data) => {
      setInvited((prev) => new Set([...prev, ...data.sent]));
      setInviteFailures((prev) => {
        const next = new Map(prev);
        for (const id of data.sent) next.delete(id);
        for (const f of data.failed) next.set(f.id, f.reason);
        return next;
      });
      setRowSelection({});
      queryClient.invalidateQueries({ queryKey: studentKeys.list });
    },
  });

  const form = useForm({
    defaultValues: EMPTY_IMPORT,
    onSubmit: async ({ value }) => {
      try {
        await importMutation.mutateAsync(value.rows);
      } catch {
        return;
      }
    },
  });

  const rows = useStore(form.store, (s) => s.values.rows);
  const validation = useMemo(
    () => validateImportRows(rows, hasWhatsapp),
    [rows, hasWhatsapp],
  );
  const errors = useMemo(
    () => (validation.ok ? rows.map(() => ({})) : validation.errors),
    [validation, rows],
  );
  const badRows = errors.filter((e) => Object.keys(e).length > 0).length;

  async function onFile(file: File | undefined) {
    setFileError(null);
    importMutation.reset();
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setFileError("Envie um arquivo CSV. Use o modelo desta página.");
      return;
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setFileError("O arquivo é muito grande. O máximo é 1 MB.");
      return;
    }
    const parsed = readImportFile(await file.text());
    if (!parsed.ok) {
      setFileError(parsed.error);
      return;
    }
    setFileName(file.name);
    form.reset({ rows: parsed.rows }, { keepDefaultValues: true });
  }

  const textCell = (field: ImportField, placeholder: string) =>
    previewColumns.display({
      id: field,
      header: IMPORT_FIELD_LABELS[field],
      cell: (ctx) => {
        const index = ctx.row.index;
        const message = (ctx.table.options.meta as PreviewMeta).errors[index]?.[field];
        const id = `row-${index}-${field}`;
        return (
          <form.Field name={`rows[${index}].${field}`}>
            {(f) => (
              <div className="min-w-36">
                <Input
                  id={id}
                  aria-label={`${IMPORT_FIELD_LABELS[field]}, linha ${ctx.row.original.line}`}
                  aria-invalid={message ? true : undefined}
                  aria-describedby={message ? `${id}-error` : undefined}
                  placeholder={placeholder}
                  value={f.state.value as string}
                  onBlur={f.handleBlur}
                  onChange={(e) => f.handleChange(e.target.value)}
                  className="h-9"
                />
                <CellError id={`${id}-error`} message={message} />
              </div>
            )}
          </form.Field>
        );
      },
    });

  const columns = useMemo(
    () => [
      previewColumns.accessor("line", {
        header: "Linha",
        cell: (ctx) => <span className="text-body-dense text-meta">{ctx.getValue()}</span>,
      }),
      textCell("firstName", "Juliana"),
      textCell("lastName", "Santos"),
      textCell("email", "juliana@email.com"),
      textCell("phone", "+55 11 99999-0000"),
      previewColumns.display({
        id: "modality",
        header: IMPORT_FIELD_LABELS.modality,
        cell: (ctx) => {
          const index = ctx.row.index;
          const message = (ctx.table.options.meta as PreviewMeta).errors[index]?.modality;
          const id = `row-${index}-modality`;
          return (
            <form.Field name={`rows[${index}].modality`}>
              {(f) => (
                <div className="min-w-36">
                  <Select
                    value={
                      (MODALITY_VALUES as readonly string[]).includes(f.state.value)
                        ? f.state.value
                        : undefined
                    }
                    onValueChange={(v) => f.handleChange(v)}
                  >
                    <SelectTrigger
                      id={id}
                      aria-label={`Modalidade, linha ${ctx.row.original.line}`}
                      aria-invalid={message ? true : undefined}
                      aria-describedby={message ? `${id}-error` : undefined}
                      onBlur={f.handleBlur}
                      className="h-9"
                    >
                      <SelectValue placeholder={f.state.value || "Escolha"} />
                    </SelectTrigger>
                    <SelectContent>
                      {MODALITY_VALUES.map((value) => (
                        <SelectItem key={value} value={value}>
                          {MODALITY_LABELS[value]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <CellError id={`${id}-error`} message={message} />
                </div>
              )}
            </form.Field>
          );
        },
      }),
      previewColumns.display({
        id: "sex",
        header: IMPORT_FIELD_LABELS.sex,
        cell: (ctx) => {
          const index = ctx.row.index;
          const message = (ctx.table.options.meta as PreviewMeta).errors[index]?.sex;
          const id = `row-${index}-sex`;
          return (
            <form.Field name={`rows[${index}].sex`}>
              {(f) => (
                <div className="min-w-36">
                  <Select
                    value={
                      f.state.value === ""
                        ? NOT_INFORMED
                        : (SEX_VALUES as readonly string[]).includes(f.state.value)
                          ? f.state.value
                          : undefined
                    }
                    onValueChange={(v) => f.handleChange(v === NOT_INFORMED ? "" : v)}
                  >
                    <SelectTrigger
                      id={id}
                      aria-label={`Sexo, linha ${ctx.row.original.line}`}
                      aria-invalid={message ? true : undefined}
                      aria-describedby={message ? `${id}-error` : undefined}
                      onBlur={f.handleBlur}
                      className="h-9"
                    >
                      <SelectValue placeholder={f.state.value} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NOT_INFORMED}>Não informado</SelectItem>
                      {SEX_VALUES.map((value) => (
                        <SelectItem key={value} value={value}>
                          {SEX_LABELS[value]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <CellError id={`${id}-error`} message={message} />
                </div>
              )}
            </form.Field>
          );
        },
      }),
      textCell("birthDate", "dd/mm/aaaa"),
      previewColumns.display({
        id: "remove",
        header: () => <span className="sr-only">Remover</span>,
        cell: (ctx) => (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remover linha ${ctx.row.original.line}`}
            onClick={() => form.removeFieldValue("rows", ctx.row.index)}
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
        ),
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form],
  );

  const previewTable = useReactTable<ImportRow>({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    meta: { errors } satisfies PreviewMeta,
  });

  const imported = useMemo(() => result?.imported ?? [], [result]);
  const importedTable = useReactTable({
    data: imported,
    getRowId: (s) => s.id,
    state: { rowSelection },
    onRowSelectionChange: setRowSelection,
    enableRowSelection: (row) =>
      row.original.modality === "online" && !invited.has(row.original.id),
    getCoreRowModel: getCoreRowModel(),
    columns: [
      importedColumns.display({
        id: "select",
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="Selecionar todos"
            className="size-4 accent-primary"
            checked={table.getIsAllRowsSelected()}
            ref={(el) => {
              if (el) el.indeterminate = table.getIsSomeRowsSelected();
            }}
            onChange={table.getToggleAllRowsSelectedHandler()}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={`Selecionar ${row.original.firstName} ${row.original.lastName}`}
            className="size-4 accent-primary"
            checked={row.getIsSelected()}
            disabled={!row.getCanSelect()}
            onChange={row.getToggleSelectedHandler()}
          />
        ),
      }),
      importedColumns.accessor((s) => `${s.firstName} ${s.lastName}`, {
        id: "name",
        header: "Aluno",
        cell: (ctx) => (
          <Link
            href={`/coach/students/${ctx.row.original.id}`}
            className="font-semibold text-foreground hover:text-primary"
          >
            {ctx.getValue()}
          </Link>
        ),
      }),
      importedColumns.accessor("modality", {
        header: "Modalidade",
        cell: (ctx) => (
          <span className="text-body-dense text-text-secondary">
            {MODALITY_LABELS[ctx.row.original.modality]}
          </span>
        ),
      }),
      importedColumns.accessor((s) => s.phone, {
        id: "phone",
        header: "WhatsApp",
        cell: (ctx) => (
          <span className="text-body-dense text-text-secondary">
            {ctx.getValue() ? formatPhone(ctx.getValue()) : "—"}
          </span>
        ),
      }),
      importedColumns.display({
        id: "invite",
        header: "Convite",
        cell: ({ row }) => {
          const s = row.original;
          if (invited.has(s.id)) {
            return <span className="text-body-dense font-medium text-primary">Convite enviado</span>;
          }
          const failure = inviteFailures.get(s.id);
          if (failure) {
            return <span className="text-body-dense text-destructive">{failure}</span>;
          }
          return (
            <span className="text-body-dense text-meta">
              {s.modality === "online" ? "Não enviado" : "Sem portal"}
            </span>
          );
        },
      }),
    ],
  });

  const selectedIds = Object.keys(rowSelection).filter((id) => rowSelection[id]);
  const importError = importMutation.error instanceof ApiError ? importMutation.error : null;

  return (
    <div className="mx-auto max-w-6xl">
      <Link
        href="/coach/students"
        className="text-body-dense text-meta transition-colors hover:text-primary"
      >
        ← Alunos
      </Link>
      <h1 className="mt-3 font-heading text-2xl font-bold text-foreground">
        Importar alunos
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Adicione a sua lista de alunos de uma vez com um arquivo CSV. A importação
        não envia convites nem mensagens. Você escolhe quando enviar o convite ao portal.
      </p>

      {result ? (
        <div className="mt-6 space-y-4">
          <div className="rounded-2xl bg-card p-6 shadow-rest">
            <h2 className="font-heading text-lg font-semibold text-foreground">
              {result.imported.length === 1
                ? "1 aluno importado"
                : `${result.imported.length} alunos importados`}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Nenhum convite foi enviado. Selecione os alunos online e envie o convite ao portal.
            </p>

            {result.skipped.length > 0 ? (
              <div className="mt-4 rounded-[10px] bg-warn-bg px-4 py-3 text-body-dense text-warn-fg">
                <p className="font-semibold">
                  {result.skipped.length === 1
                    ? "1 linha ignorada. O aluno já está na clínica e não mudou."
                    : `${result.skipped.length} linhas ignoradas. Os alunos já estão na clínica e não mudaram.`}
                </p>
                <ul className="mt-2 space-y-1" aria-label="Linhas ignoradas">
                  {result.skipped.map((s) => (
                    <li key={s.line}>
                      Linha {s.line} · {s.name}: {SKIP_REASON_LABELS[s.reason]}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {imported.length > 0 ? (
            <div className="rounded-2xl bg-card shadow-rest">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <p className="text-body-dense text-text-secondary">
                  {selectedIds.length === 0
                    ? "Nenhum aluno selecionado."
                    : selectedIds.length === 1
                      ? "1 aluno selecionado."
                      : `${selectedIds.length} alunos selecionados.`}
                </p>
                <Button
                  type="button"
                  disabled={selectedIds.length === 0 || inviteMutation.isPending}
                  onClick={() => inviteMutation.mutate(selectedIds)}
                >
                  {inviteMutation.isPending ? "Enviando…" : "Enviar convites ao portal"}
                </Button>
              </div>
              {inviteMutation.data ? (
                <p className="px-4 pb-3 text-body-dense text-text-secondary" role="status">
                  {inviteMutation.data.sent.length === 1
                    ? "1 convite enviado."
                    : `${inviteMutation.data.sent.length} convites enviados.`}
                  {inviteMutation.data.failed.length > 0
                    ? ` ${inviteMutation.data.failed.length} não enviado(s).`
                    : ""}
                </p>
              ) : null}
              {inviteMutation.error ? (
                <p className="px-4 pb-3 text-body-dense text-destructive" role="alert">
                  {inviteMutation.error.message}
                </p>
              ) : null}
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    {importedTable.getHeaderGroups().map((hg) => (
                      <TableRow key={hg.id} className="border-border">
                        {hg.headers.map((header) => (
                          <TableHead key={header.id}>
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {importedTable.getRowModel().rows.map((row) => (
                      <TableRow key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id} className="align-middle">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href="/coach/students">Ver alunos</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setResult(null);
                setFileName(null);
                setInvited(new Set());
                setInviteFailures(new Map());
                inviteMutation.reset();
                importMutation.reset();
                form.reset(EMPTY_IMPORT);
              }}
            >
              Importar outro arquivo
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
          className="mt-6 space-y-4"
        >
          <div className="rounded-2xl bg-card p-6 shadow-rest">
            <h2 className="font-heading text-lg font-semibold text-foreground">
              1. Prepare o arquivo
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Use uma linha para cada aluno. As colunas são: nome, sobrenome, email,
              whatsapp, modalidade (online ou presencial), sexo (masculino ou feminino)
              e data_nascimento (dd/mm/aaaa).
              {hasWhatsapp
                ? " Um aluno online precisa de e-mail e WhatsApp."
                : ""}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" onClick={downloadTemplate}>
                <Download className="size-4" aria-hidden />
                Baixar modelo CSV
              </Button>
              <label
                className={cn(
                  "inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-primary-deep px-5 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary-press",
                  "focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
                )}
              >
                <Upload className="size-4" aria-hidden />
                {fileName ? "Enviar outro arquivo" : "Enviar arquivo CSV"}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  aria-label="Arquivo CSV"
                  onChange={(e) => {
                    void onFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {fileName ? (
                <span className="text-body-dense text-meta">{fileName}</span>
              ) : null}
            </div>
            {fileError ? (
              <p className="mt-3 text-body-dense font-medium text-destructive" role="alert">
                {fileError}
              </p>
            ) : null}
          </div>

          {rows.length > 0 ? (
            <div className="rounded-2xl bg-card shadow-rest">
              <div className="p-4">
                <h2 className="font-heading text-lg font-semibold text-foreground">
                  2. Confira os alunos
                </h2>
                <p className="mt-1 text-sm text-muted-foreground" role="status">
                  {rows.length === 1 ? "1 aluno no arquivo." : `${rows.length} alunos no arquivo.`}
                  {badRows > 0
                    ? ` ${badRows === 1 ? "1 linha tem erro" : `${badRows} linhas têm erro`}. Corrija as células marcadas para importar.`
                    : " Todas as linhas estão corretas."}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Se um aluno já está na clínica com o mesmo e-mail ou WhatsApp, a importação
                  ignora a linha e não muda o aluno.
                </p>
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    {previewTable.getHeaderGroups().map((hg) => (
                      <TableRow key={hg.id} className="border-border">
                        {hg.headers.map((header) => (
                          <TableHead key={header.id}>
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {previewTable.getRowModel().rows.map((row) => (
                      <TableRow
                        key={row.id}
                        data-invalid={
                          Object.keys(errors[row.index] ?? {}).length > 0 ? true : undefined
                        }
                        className="data-[invalid]:bg-destructive/5"
                      >
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id} className="align-top">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {importError ? (
                <div
                  className="mx-4 mb-4 rounded-[10px] bg-destructive/10 px-4 py-3 text-body-dense font-medium text-destructive"
                  role="alert"
                >
                  <p>{importError.message}</p>
                  {importError.status === 403 ? (
                    <Button asChild size="sm" className="mt-3">
                      <Link href="/coach/settings">
                        <Sparkles className="size-4" aria-hidden />
                        Ver planos
                      </Link>
                    </Button>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3 border-t border-border-light p-4">
                <Button
                  type="submit"
                  disabled={badRows > 0 || importMutation.isPending || usage.isLoading}
                >
                  {importMutation.isPending
                    ? "Importando…"
                    : rows.length === 1
                      ? "Importar 1 aluno"
                      : `Importar ${rows.length} alunos`}
                </Button>
              </div>
            </div>
          ) : null}
        </form>
      )}
    </div>
  );
}
