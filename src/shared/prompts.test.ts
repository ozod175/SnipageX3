import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_PROMPTS_MD } from "./default-prompts";
import { buildSystemPrompt, parsePromptsFile, PromptsError } from "./prompts";

const valid = "intro\n## BASE\nb\n## EXPLAIN\ne\n## BUGS\nbu\n## OPTIMIZE\no\n## DOCS\nd\n";

describe("prompts.md", () => {
  it("el fichero predeterminado coincide con la constante embebida y es válido", () => {
    const file = readFileSync("resources/prompts.default.md", "utf8");
    expect(file).toBe(DEFAULT_PROMPTS_MD);
    const sections = parsePromptsFile(file);
    expect(sections.BASE).toContain("PKF");
    expect(sections.BASE).toContain("#**Funprog"); // líneas con # dentro de BASE no son secciones
    expect(sections.EXPLAIN).toContain("Qué hace");
  });
  it("combina BASE + sección de la acción", () => {
    expect(buildSystemPrompt(parsePromptsFile(valid), "bugs")).toBe("b\n\nbu");
  });
  it("admite CRLF, BOM y títulos en minúsculas", () => {
    const text = "\uFEFF" + valid.replace(/\n/g, "\r\n").replace("## BASE", "# base:");
    expect(parsePromptsFile(text).BASE).toBe("b");
  });
  it("gestiona fichero vacío, sin secciones, incompleto o duplicado", () => {
    const code = (text: string) => { try { parsePromptsFile(text); return "ok"; } catch (e) { return e instanceof PromptsError ? e.code : "otro"; } };
    expect(code("  \n")).toBe("EMPTY");
    expect(code("hola")).toBe("INVALID_FORMAT");
    expect(code("## BASE\nb\n## DOCS\nd")).toBe("MISSING_SECTIONS");
    expect(code(valid.replace("e\n", "\n"))).toBe("MISSING_SECTIONS");
    expect(code(valid + "## BASE\nx")).toBe("DUPLICATE_SECTION");
  });
});
