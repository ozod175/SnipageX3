import type { AiAction } from "./types";

export const PROMPT_SECTIONS = ["BASE", "EXPLAIN", "BUGS", "OPTIMIZE", "DOCS"] as const;
export type PromptSection = (typeof PROMPT_SECTIONS)[number];
export type PromptSections = Record<PromptSection, string>;

/** Sección que acompaña a BASE para cada acción del asistente. */
export const ACTION_SECTION: Record<AiAction, Exclude<PromptSection, "BASE">> = {
  explain: "EXPLAIN",
  bugs: "BUGS",
  optimize: "OPTIMIZE",
  docs: "DOCS"
};

export const PROMPTS_HINT = "Corrígelo en el fichero, o pulsa «Restaurar predeterminado» (Configuración → Asistente IA) para volver al fichero original.";

export type PromptsErrorCode = "NOT_FOUND" | "NOT_ACCESSIBLE" | "TOO_LARGE" | "EMPTY" | "INVALID_FORMAT" | "MISSING_SECTIONS" | "DUPLICATE_SECTION";

/** Error con mensaje ya redactado para el usuario. */
export class PromptsError extends Error {
  constructor(public readonly code: PromptsErrorCode, message: string) {
    super(`${message} ${PROMPTS_HINT}`);
    this.name = "PromptsError";
  }
}

const HEADING = /^\s{0,3}#{1,3}\s*(BASE|EXPLAIN|BUGS|OPTIMIZE|DOCS)\s*:?\s*$/i;

/**
 * Extrae las cinco secciones de un `prompts.md`. Formato: líneas "## NOMBRE";
 * el texto previo a la primera sección se ignora. Lanza PromptsError con un
 * mensaje claro si el fichero está vacío, mal formado o le faltan secciones.
 */
export function parsePromptsFile(raw: string): PromptSections {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!text.trim()) throw new PromptsError("EMPTY", "El fichero de instrucciones de la IA está vacío.");

  const found = new Map<PromptSection, string[]>();
  let current: PromptSection | null = null;
  for (const line of text.split("\n")) {
    const match = HEADING.exec(line);
    if (match) {
      current = match[1].toUpperCase() as PromptSection;
      if (found.has(current)) throw new PromptsError("DUPLICATE_SECTION", `La sección ${current} aparece más de una vez.`);
      found.set(current, []);
    } else if (current) {
      found.get(current)!.push(line);
    }
  }

  if (!found.size) {
    throw new PromptsError(
      "INVALID_FORMAT",
      `El formato del fichero no es correcto: no se ha encontrado ninguna sección. Cada sección debe empezar con una línea como «## BASE» (${PROMPT_SECTIONS.join(", ")}).`
    );
  }

  const sections = {} as PromptSections;
  const missing: string[] = [];
  const empty: string[] = [];
  for (const name of PROMPT_SECTIONS) {
    const lines = found.get(name);
    if (!lines) { missing.push(name); continue; }
    const body = lines.join("\n").trim();
    if (!body) empty.push(name);
    sections[name] = body;
  }
  if (missing.length || empty.length) {
    const parts = [
      missing.length ? `faltan las secciones ${missing.join(", ")}` : "",
      empty.length ? `están vacías: ${empty.join(", ")}` : ""
    ].filter(Boolean);
    throw new PromptsError("MISSING_SECTIONS", `El fichero de instrucciones no es válido: ${parts.join("; ")}.`);
  }
  return sections;
}

/**
 * BASE + (bloque del glosario, si lo hay) + prompt de la acción: lo que se envía a la IA como instrucciones
 * de sistema. Sin glosario el resultado es exactamente BASE + acción, como antes. El glosario nunca se
 * mezcla con prompts.md: llega ya formateado desde shared/glossary.ts.
 */
export function buildSystemPrompt(sections: PromptSections, action: AiAction, glossaryBlock?: string | null): string {
  const parts = [sections.BASE];
  if (glossaryBlock) parts.push(glossaryBlock);
  parts.push(sections[ACTION_SECTION[action]]);
  return parts.join("\n\n");
}
