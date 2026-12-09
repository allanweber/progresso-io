import { z } from "@/lib/validation";
import { makeStudentImportRowSchema } from "@/lib/students";

export const MAX_IMPORT_ROWS = 500;
export const MAX_IMPORT_FILE_BYTES = 1_000_000;

export const IMPORT_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "modality",
  "sex",
  "birthDate",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_COLUMNS: Record<ImportField, string> = {
  firstName: "nome",
  lastName: "sobrenome",
  email: "email",
  phone: "whatsapp",
  modality: "modalidade",
  sex: "sexo",
  birthDate: "data_nascimento",
};

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  firstName: "Nome",
  lastName: "Sobrenome",
  email: "E-mail",
  phone: "WhatsApp",
  modality: "Modalidade",
  sex: "Sexo",
  birthDate: "Nascimento",
};

const HEADER_ALIASES: Record<string, ImportField> = {
  nome: "firstName",
  primeiro_nome: "firstName",
  sobrenome: "lastName",
  email: "email",
  e_mail: "email",
  whatsapp: "phone",
  telefone: "phone",
  celular: "phone",
  modalidade: "modality",
  sexo: "sex",
  data_nascimento: "birthDate",
  data_de_nascimento: "birthDate",
  nascimento: "birthDate",
};

export type ImportRow = Record<ImportField, string> & { line: number };

export type ImportRowErrors = Partial<Record<ImportField, string>>;

export type ImportedStudentDto = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  modality: "online" | "in_person";
};

export type SkippedImportRow = {
  line: number;
  name: string;
  reason: "email" | "phone";
};

export type ImportResponse = {
  imported: ImportedStudentDto[];
  skipped: SkippedImportRow[];
};

export type InviteFailure = { id: string; reason: string };

export type BulkInviteResponse = { sent: string[]; failed: InviteFailure[] };

export const SKIP_REASON_LABELS: Record<SkippedImportRow["reason"], string> = {
  email: "Já existe um aluno com este e-mail.",
  phone: "Já existe um aluno com este WhatsApp.",
};

export function importTemplateCsv(): string {
  return `﻿${IMPORT_FIELDS.map((f) => IMPORT_COLUMNS[f]).join(";")}\r\n`;
}

function normalizeKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const semicolons = firstLine.split(";").length;
  const commas = firstLine.split(",").length;
  return semicolons >= commas ? ";" : ",";
}

export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, "");
  const delimiter = detectDelimiter(source);
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === delimiter) {
      record.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      record.push(cell);
      records.push(record);
      record = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || record.length > 0) {
    record.push(cell);
    records.push(record);
  }
  return records;
}

function normalizeModality(raw: string): string {
  const key = normalizeKey(raw);
  if (key === "online") return "online";
  if (key === "presencial" || key === "in_person" || key === "offline") {
    return "in_person";
  }
  return raw.trim();
}

function normalizeSex(raw: string): string {
  const key = normalizeKey(raw);
  if (key === "masculino" || key === "m") return "masculino";
  if (key === "feminino" || key === "f") return "feminino";
  return raw.trim();
}

export type ParsedImportFile =
  | { ok: true; rows: ImportRow[] }
  | { ok: false; error: string };

export function readImportFile(text: string): ParsedImportFile {
  const records = parseCsv(text);
  const [header, ...body] = records;
  if (!header) {
    return { ok: false, error: "O arquivo está vazio. Use o modelo CSV." };
  }

  const columns = header.map((h) => HEADER_ALIASES[normalizeKey(h)] ?? null);
  if (!columns.includes("firstName") || !columns.includes("lastName")) {
    return {
      ok: false,
      error:
        "O arquivo não tem as colunas nome e sobrenome. Baixe o modelo CSV e use as colunas dele.",
    };
  }

  const rows: ImportRow[] = [];
  body.forEach((cells, index) => {
    if (cells.every((c) => c.trim() === "")) return;
    const row: ImportRow = {
      line: index + 2,
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      modality: "",
      sex: "",
      birthDate: "",
    };
    columns.forEach((field, i) => {
      if (field) row[field] = (cells[i] ?? "").trim();
    });
    row.modality = normalizeModality(row.modality);
    row.sex = normalizeSex(row.sex);
    rows.push(row);
  });

  if (rows.length === 0) {
    return { ok: false, error: "O arquivo não tem alunos. Adicione uma linha para cada aluno." };
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      error: `O arquivo tem ${rows.length} alunos. O máximo é ${MAX_IMPORT_ROWS} por importação.`,
    };
  }
  return { ok: true, rows };
}

export type ImportRowValues = z.output<ReturnType<typeof makeStudentImportRowSchema>> & {
  line: number;
};

export type ImportValidation =
  | { ok: true; rows: ImportRowValues[] }
  | { ok: false; errors: ImportRowErrors[]; first: ImportRowError };

export type ImportRowError = { index: number; field: ImportField; message: string };

function firstRowError(errors: ImportRowErrors[]): ImportRowError | null {
  for (const [index, rowErrors] of errors.entries()) {
    for (const field of IMPORT_FIELDS) {
      const message = rowErrors[field];
      if (message) return { index, field, message };
    }
  }
  return null;
}

export function validateImportRows(
  rows: readonly Record<string, unknown>[],
  requireContact: boolean,
): ImportValidation {
  const schema = makeStudentImportRowSchema(requireContact);
  const errors: ImportRowErrors[] = rows.map(() => ({}));
  const values: (ImportRowValues | null)[] = rows.map((row, index) => {
    const parsed = schema.safeParse(row);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "") as ImportField;
        if (IMPORT_FIELDS.includes(key) && !errors[index][key]) {
          errors[index][key] = issue.message;
        }
      }
      return null;
    }
    const line = typeof row.line === "number" ? row.line : index + 2;
    return { ...parsed.data, line };
  });

  for (const field of ["email", "phone"] as const) {
    const firstSeen = new Map<string, number>();
    values.forEach((value, index) => {
      const key = value?.[field];
      if (!value || !key) return;
      const first = firstSeen.get(key);
      if (first === undefined) {
        firstSeen.set(key, index);
        return;
      }
      const firstLine = values[first]?.line ?? first + 2;
      errors[index][field] ??= `Repetido na linha ${firstLine} do arquivo.`;
    });
  }

  const first = firstRowError(errors);
  if (first) return { ok: false, errors, first };
  return { ok: true, rows: values as ImportRowValues[] };
}

export const importRequestSchema = z.object({
  rows: z
    .array(
      z.object({
        line: z.number().int().min(1).max(1_000_000),
        firstName: z.string().max(200),
        lastName: z.string().max(200),
        email: z.string().max(320),
        phone: z.string().max(60),
        modality: z.string().max(40),
        sex: z.string().max(40),
        birthDate: z.string().max(40),
      }),
    )
    .min(1, "O arquivo não tem alunos.")
    .max(MAX_IMPORT_ROWS, `O máximo é ${MAX_IMPORT_ROWS} alunos por importação.`),
});

export type ImportRequest = z.output<typeof importRequestSchema>;

export const bulkInviteRequestSchema = z.object({
  studentIds: z
    .array(z.uuid("Aluno inválido."))
    .min(1, "Selecione pelo menos um aluno.")
    .max(MAX_IMPORT_ROWS, `Selecione no máximo ${MAX_IMPORT_ROWS} alunos.`),
});
