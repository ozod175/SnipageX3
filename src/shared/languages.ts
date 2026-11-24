import { LANGUAGES } from "./types";

/** Variantes SQL antiguas: se unifican en "sql". */
export const LEGACY_SQL_LANGUAGES: readonly string[] = ["oracle-sql", "plsql"];
/** Lenguajes retirados del selector: los snippets antiguos se muestran como texto neutro. */
export const LEGACY_TEXT_LANGUAGES: readonly string[] = ["batch", "html", "css"];
/** Modo de texto neutro (también el "lenguaje" de las notas). */
export const TEXT_LANGUAGE = "text";

const LABELS: Record<string, string> = {
  "sage-x3": "Sage X3 4GL",
  sql: "SQL",
  javascript: "JavaScript",
  typescript: "TypeScript",
  xml: "XML",
  json: "JSON",
  powershell: "PowerShell",
  [TEXT_LANGUAGE]: "Texto sin formato",
  batch: "Texto sin formato (Batch)",
  html: "Texto sin formato (HTML)",
  css: "Texto sin formato (CSS)"
};

/** Convierte las variantes SQL antiguas a "sql"; el resto de valores se conservan tal cual (no destructivo). */
export function normalizeLanguage(value: string | null | undefined): string {
  const language = (value ?? "").trim().toLowerCase();
  if (!language) return "sage-x3";
  return LEGACY_SQL_LANGUAGES.includes(language) ? "sql" : language;
}

export const isOfferedLanguage = (value: string): boolean => (LANGUAGES as readonly string[]).includes(value);

export function languageLabel(value: string): string {
  const language = normalizeLanguage(value);
  return LABELS[language] ?? `Texto sin formato (${value})`;
}

/** Modo de Monaco: lo no soportado (batch/html/css/text/desconocido) se abre como texto neutro. */
export function monacoLanguageFor(value: string): string {
  const language = normalizeLanguage(value);
  return isOfferedLanguage(language) ? language : "plaintext";
}
