import { z } from "zod";
import { normalizeLanguage } from "./languages";

export const snippetDraftSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1, "El título es obligatorio").max(180),
  description: z.string().max(10_000),
  kind: z.enum(["snippet", "note"]).optional(),
  clienteId: z.string().min(1, "Debes elegir un cliente").nullable(),
  moduleId: z.string().min(1, "Debes elegir un módulo").nullable(),
  // Acepta valores antiguos (batch/html/css...) para poder abrir y guardar registros viejos;
  // las variantes SQL se unifican en "sql".
  language: z.string().trim().max(40).transform(normalizeLanguage),
  // Las notas pueden llevar capturas incrustadas, de ahí el límite alto.
  code: z.string().max(25_000_000),
  notes: z.string().max(100_000),
  compatibility: z.string().max(1_000),
  author: z.string().max(200),
  favorite: z.boolean(),
  difficulty: z.string().max(80),
  tagIds: z.array(z.string()).max(100).transform((ids) => [...new Set(ids)]),
  relatedIds: z.array(z.string()).max(100).transform((ids) => [...new Set(ids)])
}).refine((draft) => draft.kind === "note" || draft.moduleId !== null, {
  // Un snippet exige módulo (y por tanto cliente). Una nota puede ir sin módulo: se archiva en "Sin clasificar".
  message: "Debes elegir un módulo (y por tanto un cliente) antes de guardar.",
  path: ["moduleId"]
});
