import fs from "node:fs/promises";
import { parseGlossary, selectGlossaryEntries, type ParsedGlossary } from "../../shared/glossary";

/** Sin dependencias de Electron ni de la base de datos: se puede probar con vitest. */
export const GLOSSARY_MAX_BYTES = 1024 * 1024;

export type GlossaryFileRead =
  | { ok: true; text: string; warnings: string[] }
  | { ok: false; reason: string; /** true = el fichero no existe */ missing?: boolean };

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Lee glosario.md del disco (UTF-8). Nunca lanza: devuelve el motivo si no se puede usar. */
export async function readGlossaryFile(file: string): Promise<GlossaryFileRead> {
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile()) return { ok: false, reason: `La ruta del glosario no es un fichero: ${file}.` };
    if (stat.size > GLOSSARY_MAX_BYTES) return { ok: false, reason: "El glosario es demasiado grande (máximo 1 MB)." };
    const text = await fs.readFile(file, "utf8");
    // Un fichero guardado en ANSI (Bloc de notas antiguo) deja caracteres «�» al leerlo como UTF-8.
    const warnings = text.includes("\uFFFD") ? ["El glosario no parece estar guardado en UTF-8 (hay caracteres no válidos): revisa los acentos y guárdalo como UTF-8."] : [];
    return { ok: true, text, warnings };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return { ok: false, reason: `No se encuentra el glosario: ${file}.`, missing: true };
    return { ok: false, reason: `No se puede leer el glosario (${file}): ${describe(error)}.` };
  }
}

export interface GlossaryLoadOptions {
  /** Casilla «Usar glosario». */
  enabled: boolean;
  /** Ruta de glosario.md; null o vacía = sin glosario. */
  filePath: string | null;
  maxChars: number;
  /** Código del snippet sobre el que se seleccionan las entradas. */
  code: string;
}

export interface GlossaryLoadResult {
  /** Bloque a enviar, o null si no hay glosario o ninguna entrada seleccionada. */
  block: string | null;
  /** Motivos por los que no hay glosario / entradas ignoradas, para el log. */
  warnings: string[];
}

/**
 * Prepara el bloque de glosario de UNA petición. Lee el fichero en cada llamada (los cambios se aplican en
 * la siguiente petición, sin reiniciar). Pase lo que pase NO lanza: si no hay glosario, la petición sigue
 * sin él y el motivo viaja en `warnings`.
 */
export async function loadGlossaryBlock(options: GlossaryLoadOptions): Promise<GlossaryLoadResult> {
  try {
    if (!options.enabled) return { block: null, warnings: ["Glosario desactivado en Configuración: la petición se envía sin glosario."] };
    if (!options.filePath?.trim()) return { block: null, warnings: ["No hay ruta de glosario configurada: la petición se envía sin glosario."] };
    const read = await readGlossaryFile(options.filePath);
    if (!read.ok) return { block: null, warnings: [`${read.reason} La petición se envía sin glosario.`] };
    const parsed: ParsedGlossary = parseGlossary(read.text);
    const selection = selectGlossaryEntries(parsed.entries, options.code, options.maxChars);
    return { block: selection.block, warnings: [...read.warnings, ...parsed.warnings] };
  } catch (error) {
    return { block: null, warnings: [`Error inesperado al preparar el glosario (${describe(error)}): la petición se envía sin glosario.`] };
  }
}
