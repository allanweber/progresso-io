import { describe, expect, it } from "vitest";

import {
  importTemplateCsv,
  parseCsv,
  readImportFile,
  validateImportRows,
  type ImportRow,
} from "@/lib/student-import";

const row = (over: Partial<ImportRow> = {}): ImportRow => ({
  line: 2,
  firstName: "Ana",
  lastName: "Silva",
  email: "ana@example.com",
  phone: "11 99999-0001",
  modality: "online",
  sex: "",
  birthDate: "",
  ...over,
});

describe("parseCsv", () => {
  it("reads quoted cells, escaped quotes and CRLF line ends", () => {
    expect(parseCsv('a;"b;c";"d ""e"""\r\n1;2;3')).toEqual([
      ["a", "b;c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });

  it("uses a comma when the header has more commas than semicolons", () => {
    expect(parseCsv("nome,sobrenome\nAna,Silva\n")).toEqual([
      ["nome", "sobrenome"],
      ["Ana", "Silva"],
    ]);
  });
});

describe("readImportFile", () => {
  it("reads the downloaded template as a file with no alunos", () => {
    const result = readImportFile(importTemplateCsv());
    expect(result.ok).toBe(false);
  });

  it("maps the template columns, accents and labels to the row fields", () => {
    const csv = `${importTemplateCsv()}Ana;Silva;ANA@example.com;11999990001;Presencial;F;14/03/1990\n\n`;
    const result = readImportFile(csv);
    expect(result).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          firstName: "Ana",
          lastName: "Silva",
          email: "ANA@example.com",
          phone: "11999990001",
          modality: "in_person",
          sex: "feminino",
          birthDate: "14/03/1990",
        },
      ],
    });
  });

  it("accepts headers with accents and other case", () => {
    const result = readImportFile("Nome;Sobrenome;E-mail;Data de Nascimento\nAna;Silva;a@b.com;01/01/1990");
    expect(result.ok && result.rows[0]).toMatchObject({
      email: "a@b.com",
      birthDate: "01/01/1990",
    });
  });

  it("rejects a file without the name columns", () => {
    const result = readImportFile("foo;bar\n1;2");
    expect(result.ok).toBe(false);
  });
});

describe("validateImportRows", () => {
  it("accepts valid rows and gives the stored values", () => {
    const result = validateImportRows([row({ birthDate: "14/03/1990", sex: "feminino" })], true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows[0]).toMatchObject({
        line: 2,
        email: "ana@example.com",
        phone: "5511999990001",
        birthDate: "1990-03-14",
        sex: "feminino",
        modality: "online",
      });
    }
  });

  it("marks each bad cell with the reason", () => {
    const result = validateImportRows(
      [row({ firstName: "", email: "x", modality: "remoto", sex: "z", birthDate: "31/02/1990" })],
      true,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors[0]).sort()).toEqual(
        ["birthDate", "email", "firstName", "modality", "sex"].sort(),
      );
    }
  });

  it("requires e-mail and WhatsApp for an online aluno on a paid plan only", () => {
    const bare = row({ email: "", phone: "" });
    const paid = validateImportRows([bare], true);
    expect(paid.ok).toBe(false);
    if (!paid.ok) expect(Object.keys(paid.errors[0]).sort()).toEqual(["email", "phone"]);
    expect(validateImportRows([bare], false).ok).toBe(true);
    expect(validateImportRows([row({ email: "", phone: "", modality: "in_person" })], true).ok).toBe(true);
  });

  it("marks an e-mail or WhatsApp that repeats in the file", () => {
    const result = validateImportRows(
      [
        row(),
        row({ line: 3, email: "outro@example.com", phone: "+55 11 99999-0001" }),
        row({ line: 4, phone: "11 98888-0000", email: "ANA@example.com" }),
      ],
      true,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]).toEqual({});
      expect(result.errors[1].phone).toContain("linha 2");
      expect(result.errors[2].email).toContain("linha 2");
    }
  });
});
