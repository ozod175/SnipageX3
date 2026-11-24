import type { SnippetKind } from "./types";

/**
 * Etiquetas de sistema de clasificación. Tienen id fijo (no hace falta ningún
 * cambio de esquema en Prisma): se reconocen por id, no por nombre.
 */
export const SYSTEM_TAGS = {
  snippet: { id: "sys-tag-snippet", name: "Snippet", color: "#7FA88F" },
  note: { id: "sys-tag-nota", name: "Nota", color: "#E0A458" }
} as const satisfies Record<SnippetKind, { id: string; name: string; color: string }>;

export const SYSTEM_TAG_IDS: readonly string[] = [SYSTEM_TAGS.snippet.id, SYSTEM_TAGS.note.id];

export const isSystemTagId = (id: string): boolean => SYSTEM_TAG_IDS.includes(id);

/** ¿El nombre coincide (sin distinguir mayúsculas) con el de una etiqueta de sistema? */
export const isSystemTagName = (name: string): boolean => {
  const normalized = name.trim().toLowerCase();
  return Object.values(SYSTEM_TAGS).some((tag) => tag.name.toLowerCase() === normalized);
};

export const kindLabel = (kind: SnippetKind): string => (kind === "note" ? "Nota" : "Snippet");
