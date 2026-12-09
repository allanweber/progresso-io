import { z } from "@/lib/validation";

export type PrescriptionDraftDto<C> = C & {
  prescriptionId: string;
  name: string;
  versionId: string;
  isNew: boolean;
};

export type PrescriptionPublishedDto<C> = C & {
  prescriptionId: string;
  name: string;
  versionId: string;
  version: number;
  publishedAt: string;
};

export type PrescriptionHistoryVersionDto = {
  versionId: string;
  version: number;
  publishedAt: string;
};

export type PrescriptionHistoryDto = {
  prescriptionId: string;
  name: string;
  status: "active" | "archived";
  versions: PrescriptionHistoryVersionDto[];
};

export type PrescriptionStateDto<C> = {
  activeId: string | null;
  current: PrescriptionPublishedDto<C> | null;
  draft: PrescriptionDraftDto<C> | null;
  history: PrescriptionHistoryDto[];
};

export function makePrescriptionCreateActionSchema(name: z.ZodString) {
  return z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("blank"), name }),
    z.object({
      kind: z.literal("template"),
      templateId: z.string().uuid("Modelo inválido."),
      name: name.optional(),
    }),
    z.object({ kind: z.literal("edit") }),
  ]);
}

export type PrescriptionCreateAction = z.infer<
  ReturnType<typeof makePrescriptionCreateActionSchema>
>;

export const prescriptionSaveAsTemplateSchema = z.object({
  versionId: z.string().uuid("Versão inválida.").optional(),
});
