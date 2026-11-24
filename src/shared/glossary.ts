/**
 * Glosario de la IA (`glosario.md`). Lógica PURA (sin Electron ni acceso a disco), usada por el proceso
 * principal y cubierta por `glossary.test.ts`.
 *
 * Formato del fichero (ver también resources/glosario.default.md):
 *   - El texto anterior a la primera entrada se ignora.
 *   - Cada entrada empieza con una línea que contiene únicamente "## TÍTULO" (en la columna 0).
 *   - La línea siguiente es "claves: palabra1, palabra2, ..." ("claves: *" = se añade siempre).
 *   - El cuerpo llega hasta la siguiente línea "## ".
 *   - Entrada sin línea "claves:", con claves vacías o sin cuerpo: se ignora y se devuelve un aviso.
 */

export interface GlossaryEntry {
  title: string;
  /** Claves tal cual están escritas en el fichero (sin la marca "*"). */
  keys: string[];
  /** "claves: *": se añade siempre. */
  always: boolean;
  body: string;
}

export interface ParsedGlossary {
  entries: GlossaryEntry[];
  /** Avisos legibles (entradas ignoradas, etc.) para el log y para Configuración. */
  warnings: string[];
}

export const GLOSSARY_FILE_NAME = "glosario.md";
export const GLOSSARY_DEFAULT_MAX_CHARS = 4000;
export const GLOSSARY_MIN_MAX_CHARS = 500;
export const GLOSSARY_MAX_MAX_CHARS = 20000;

export const GLOSSARY_HEADER =
  "GLOSARIO DE REFERENCIA\n\n(Referencia fiable de sintaxis y funcionamiento de Sage X3. Úsala solo si es relevante para el código.)";

/** Valor válido para el máximo de caracteres (entero entre el mínimo y el máximo permitidos). */
export function clampGlossaryMaxChars(value: unknown): number {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n)) return GLOSSARY_DEFAULT_MAX_CHARS;
  return Math.min(GLOSSARY_MAX_MAX_CHARS, Math.max(GLOSSARY_MIN_MAX_CHARS, Math.round(n)));
}

const ENTRY_HEADING = /^## (.*)$/;
const KEYS_LINE = /^\s*claves\s*:(.*)$/i;

const normalizeTitle = (title: string): string =>
  title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Entradas explicativas del principio del fichero: no llevan "claves:" y no deben generar aviso. */
const SILENT_TITLES = new Set(["Cómo funciona", "Cómo añadir entradas"].map(normalizeTitle));

export function parseGlossary(raw: string): ParsedGlossary {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks: Array<{ title: string; lines: string[] }> = [];
  let current: { title: string; lines: string[] } | null = null;
  for (const line of text.split("\n")) {
    const heading = ENTRY_HEADING.exec(line);
    if (heading) {
      current = { title: heading[1].trim(), lines: [] };
      blocks.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }

  const entries: GlossaryEntry[] = [];
  const warnings: string[] = [];
  for (const block of blocks) {
    const label = block.title ? `«${block.title}»` : "(sin título)";
    // La línea "claves:" va justo debajo del título (se toleran líneas en blanco intermedias).
    const first = block.lines.findIndex((line) => line.trim() !== "");
    const keysMatch = first >= 0 ? KEYS_LINE.exec(block.lines[first]) : null;
    if (!keysMatch) {
      if (!SILENT_TITLES.has(normalizeTitle(block.title))) warnings.push(`Entrada ${label} ignorada: no tiene la línea «claves:» justo debajo del título.`);
      continue;
    }
    const keys = keysMatch[1].split(",").map((key) => key.trim()).filter(Boolean);
    if (!keys.length) { warnings.push(`Entrada ${label} ignorada: la línea «claves:» está vacía.`); continue; }
    if (!block.title) { warnings.push(`Entrada (sin título) ignorada: falta el título después de «## ».`); continue; }
    const body = block.lines.slice(first + 1).join("\n").trim();
    if (!body) { warnings.push(`Entrada ${label} ignorada: no tiene cuerpo.`); continue; }
    const always = keys.includes("*");
    entries.push({ title: block.title, keys: keys.filter((key) => key !== "*"), always, body });
  }
  return { entries, warnings };
}

const WORD_CHAR = "\\p{L}\\p{N}_";
const WORD_CHAR_TEST = /[\p{L}\p{N}_]/u;
const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Expresión de una clave: sin distinguir mayúsculas; los espacios internos equivalen a uno o más
 * espacios/tabuladores; si el primer o el último carácter es letra, número o "_", no puede haber otro
 * carácter de ese tipo pegado en ese extremo (así "OK" no coincide con "BOOK"). Si el extremo es un
 * símbolo ("[F:", "date$", "mess(") no se aplica esa condición.
 */
export function keyToRegExp(key: string): RegExp | null {
  const trimmed = key.trim();
  if (!trimmed) return null;
  const chars = Array.from(trimmed);
  const before = WORD_CHAR_TEST.test(chars[0]) ? `(?<![${WORD_CHAR}])` : "";
  const after = WORD_CHAR_TEST.test(chars[chars.length - 1]) ? `(?![${WORD_CHAR}])` : "";
  const core = trimmed.split(/\s+/).map(escapeRegex).join("[ \\t]+");
  return new RegExp(`${before}${core}${after}`, "iu");
}

/** Código sin las líneas de comentario (las que empiezan por "#", con o sin sangría). */
export function stripCommentLines(code: string): string {
  return code.split(/\r\n|\r|\n/).filter((line) => !line.trimStart().startsWith("#")).join("\n");
}

const keyIdentity = (key: string): string => key.trim().replace(/\s+/g, " ").toLowerCase();

/** Número de claves DISTINTAS de la entrada que aparecen en el código. */
function matchingKeyCount(entry: GlossaryEntry, code: string): number {
  const matched = new Set<string>();
  for (const key of entry.keys) {
    const id = keyIdentity(key);
    if (matched.has(id)) continue;
    const regex = keyToRegExp(key);
    if (regex && regex.test(code)) matched.add(id);
  }
  return matched.size;
}

const entryText = (entry: GlossaryEntry): string => `[${entry.title}]\n\n${entry.body}`;

export interface GlossarySelection {
  entries: GlossaryEntry[];
  /** Bloque listo para enviar (cabecera + entradas), o null si no hay entradas seleccionadas. */
  block: string | null;
}

/**
 * Entradas que se envían para un código:
 *  1. Primero las "claves: *", luego por nº de claves distintas coincidentes (de más a menos) y, a igualdad,
 *     por orden de aparición en el fichero.
 *  2. Se añaden en ese orden mientras el bloque completo (cabecera incluida) no supere `maxChars`.
 *     Una entrada nunca se corta: si no cabe se salta y se prueba con las siguientes.
 */
export function selectGlossaryEntries(entries: GlossaryEntry[], code: string, maxChars: number): GlossarySelection {
  const searchable = stripCommentLines(code);
  const candidates = entries
    .map((entry, index) => ({ entry, index, count: entry.always ? 0 : matchingKeyCount(entry, searchable) }))
    .filter((candidate) => candidate.entry.always || candidate.count > 0)
    .sort((a, b) => Number(b.entry.always) - Number(a.entry.always) || b.count - a.count || a.index - b.index);

  const chosen: GlossaryEntry[] = [];
  let total = GLOSSARY_HEADER.length;
  for (const { entry } of candidates) {
    const cost = 2 + entryText(entry).length; // "\n\n" + [TÍTULO]\n\ncuerpo
    if (total + cost > maxChars) continue;
    chosen.push(entry);
    total += cost;
  }
  return { entries: chosen, block: chosen.length ? formatGlossaryBlock(chosen) : null };
}

export function formatGlossaryBlock(entries: GlossaryEntry[]): string {
  return [GLOSSARY_HEADER, ...entries.map(entryText)].join("\n\n");
}
