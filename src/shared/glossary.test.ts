import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_GLOSARIO_MD } from "./default-glosario";
import { DEFAULT_PROMPTS_MD } from "./default-prompts";
import {
  clampGlossaryMaxChars, formatGlossaryBlock, GLOSSARY_DEFAULT_MAX_CHARS, GLOSSARY_HEADER, parseGlossary,
  selectGlossaryEntries, stripCommentLines, type GlossaryEntry
} from "./glossary";
import { buildSystemPrompt, parsePromptsFile } from "./prompts";

const fixture = readFileSync("src/shared/fixtures/glosario.test.md", "utf8");
const parsed = parseGlossary(fixture);
const MAX = 100000;
const titles = (code: string, max = MAX) => selectGlossaryEntries(parsed.entries, code, max).entries.map((entry) => entry.title);
const entry = (title: string, body: string, ...keys: string[]): GlossaryEntry => ({ title, keys, always: false, body });

describe("glosario.md: lectura", () => {
  it("ignora el texto previo y las dos entradas explicativas sin avisar", () => {
    expect(parsed.entries.map((e) => e.title)).toEqual(["Sintaxis básica", "Transacciones", "Lectura de tablas", "Variable OK", "Variables locales", "Clase abierta", "Fechas", "Mensajes"]);
    expect(parsed.warnings.some((w) => /Cómo/.test(w))).toBe(false);
  });
  it("avisa de las entradas sin línea «claves:» o con claves vacías, y las ignora", () => {
    expect(parsed.warnings).toHaveLength(2);
    expect(parsed.warnings[0]).toContain("Entrada sin claves");
    expect(parsed.warnings[1]).toContain("Entrada con claves vacías");
  });
  it("«claves: *» marca la entrada como «siempre» y las claves se separan por comas", () => {
    expect(parsed.entries[0]).toMatchObject({ title: "Sintaxis básica", always: true, keys: [] });
    expect(parsed.entries[1].keys).toEqual(["Trbegin", "Commit", "Trbegin", "Rollback"]);
    expect(parsed.entries[1].body).toBe("CUERPO-TRANSACCIONES: marcador de transacciones.");
  });
  it("admite CRLF y BOM, y no confunde «###» ni «##» con sangría con un título", () => {
    const text = "\uFEFFpreámbulo\r\n## A\r\nclaves: x\r\ncuerpo A\r\n### no es título\r\n    ## tampoco\r\n## B\r\nclaves: y\r\ncuerpo B\r\n";
    const result = parseGlossary(text);
    expect(result.entries.map((e) => e.title)).toEqual(["A", "B"]);
    expect(result.entries[0].body).toBe("cuerpo A\n### no es título\n    ## tampoco");
  });
  it("cuerpo vacío o título vacío: se ignora con aviso", () => {
    expect(parseGlossary("## A\nclaves: x\n").warnings[0]).toContain("no tiene cuerpo");
    expect(parseGlossary("## \nclaves: x\ncuerpo").entries).toHaveLength(0);
  });
});

describe("glosario.md: selección por claves", () => {
  it("Trbegin + Read → entradas de transacciones y lectura (más la «siempre»)", () => {
    expect(titles("Trbegin\nRead [ITM]\nCommit")).toEqual(["Sintaxis básica", "Transacciones", "Lectura de tablas"]);
  });
  it("código sin ninguna palabra clave → solo «Sintaxis básica»", () => {
    expect(titles("Funprog X(Y)\nx = 1 + 2\nTROPEZON")).toEqual(["Sintaxis básica"]);
    expect(titles("x = 1 + 2\ny = x * 3")).toEqual(["Sintaxis básica"]);
    expect(titles("")).toEqual(["Sintaxis básica"]);
  });
  it("«BOOK» no activa «OK»; «OK» y «GOK» sí", () => {
    expect(titles("BOOK = 1\nBOOKING")).toEqual(["Sintaxis básica"]);
    expect(titles("If OK : Endif")).toContain("Variable OK");
    expect(titles("GOK = 1")).toContain("Variable OK");
    expect(titles("NOOK, OKAY, _OK, OK_")).toEqual(["Sintaxis básica"]);
  });
  it("«Read» no coincide con «Readme» pero sí con «read», «READ» o «Read:»", () => {
    expect(titles("Readme")).toEqual(["Sintaxis básica"]);
    expect(titles("# nota\nReadme.txt\nReading")).toEqual(["Sintaxis básica"]);
    for (const code of ["read [F:ITM]", "READ x", "Read:", "x=1 : Read"]) expect(titles(code)).toContain("Lectura de tablas");
  });
  it("los espacios de una clave equivalen a uno o más espacios o tabuladores (no saltos de línea)", () => {
    for (const code of ["Local Char X", "Local   Char X", "Local\tChar X", "LOCAL \t Char X"]) expect(titles(code)).toContain("Variables locales");
    expect(titles("Local\nChar X")).not.toContain("Variables locales");
    expect(titles("LocalChar X")).not.toContain("Variables locales");
  });
  it("si el extremo de la clave es un símbolo no se exige límite de palabra", () => {
    expect(titles("[F:ITM]")).toContain("Clase abierta");
    expect(titles("Read [F:ITM]")).toContain("Clase abierta");
    expect(titles("a = date$")).toContain("Fechas");
    expect(titles("xdate$")).not.toContain("Fechas"); // «d» es letra: no puede haber otra pegada por delante
    expect(titles("Call mess(1)")).toContain("Mensajes");
    expect(titles("ammess(1)")).not.toContain("Mensajes");
    expect(titles("clalev [F:ITM]")).toContain("Clase abierta");
  });
  it("las líneas que empiezan por «#» (comentarios) se ignoran", () => {
    expect(titles("# Trbegin\n   # Read\n#Commit\nx = 1")).toEqual(["Sintaxis básica"]);
    expect(titles("# Trbegin\nRead")).toEqual(["Sintaxis básica", "Lectura de tablas"]);
    expect(stripCommentLines("a\r\n#b\r\n c")).toBe("a\n c");
  });
});

describe("glosario.md: orden y límite", () => {
  it("primero «siempre», luego más claves distintas coincidentes, y a igualdad el orden del fichero", () => {
    // Lectura (3 claves distintas) > Transacciones (2) > Variable OK (1) > Clase abierta (1, aparece después)
    const code = "Read Readlock Filter\nTrbegin Commit\nOK\n[F:";
    expect(titles(code)).toEqual(["Sintaxis básica", "Lectura de tablas", "Transacciones", "Variable OK", "Clase abierta"]);
  });
  it("las claves repetidas cuentan una sola vez (distintas)", () => {
    const entries = [entry("Doble", "d", "Read", "read", "READ"), entry("Dos", "d", "Read", "Write")];
    expect(selectGlossaryEntries(entries, "Read Write", MAX).entries.map((e) => e.title)).toEqual(["Dos", "Doble"]);
  });
  it("respeta el máximo (cabecera incluida), no corta entradas y salta las que no caben probando las siguientes", () => {
    const a: GlossaryEntry = { title: "A", keys: [], always: true, body: "a".repeat(50) };
    const big = entry("Grande", "g".repeat(400), "x");
    const small = entry("Pequeña", "p".repeat(20), "x");
    const exact = selectGlossaryEntries([a, big, small], "x", MAX).entries;
    expect(exact.map((e) => e.title)).toEqual(["A", "Grande", "Pequeña"]);
    const need = formatGlossaryBlock([a, small]).length;
    const limited = selectGlossaryEntries([a, big, small], "x", need);
    expect(limited.entries.map((e) => e.title)).toEqual(["A", "Pequeña"]); // «Grande» se salta; «Pequeña» sí cabe
    expect(limited.block!.length).toBeLessThanOrEqual(need);
    expect(limited.block).not.toContain("gggg");
    // Un carácter menos y la última deja de caber (el límite incluye la cabecera)
    expect(selectGlossaryEntries([a, big, small], "x", need - 1).entries.map((e) => e.title)).toEqual(["A"]);
  });
  it("si no cabe ninguna entrada no se envía ni la cabecera", () => {
    const result = selectGlossaryEntries(parsed.entries, "Trbegin", GLOSSARY_HEADER.length + 5);
    expect(result.entries).toHaveLength(0);
    expect(result.block).toBeNull();
  });
  it("el máximo configurado se ajusta al rango válido", () => {
    expect(clampGlossaryMaxChars("abc")).toBe(GLOSSARY_DEFAULT_MAX_CHARS);
    expect(clampGlossaryMaxChars(10)).toBe(500);
    expect(clampGlossaryMaxChars(10 ** 7)).toBe(20000);
    expect(clampGlossaryMaxChars("3000")).toBe(3000);
  });
});

describe("glosario.md: bloque y mensaje enviado", () => {
  const sections = parsePromptsFile("## BASE\nb\n## EXPLAIN\ne\n## BUGS\nbu\n## OPTIMIZE\no\n## DOCS\nd\n");
  it("formato del bloque", () => {
    const block = selectGlossaryEntries(parsed.entries, "Trbegin", MAX).block!;
    expect(block).toBe(
      "GLOSARIO DE REFERENCIA\n\n(Referencia fiable de sintaxis y funcionamiento de Sage X3. Úsala solo si es relevante para el código.)\n\n" +
      "[Sintaxis básica]\n\nCUERPO-BASICO: marcador de la entrada que siempre se añade.\n\n" +
      "[Transacciones]\n\nCUERPO-TRANSACCIONES: marcador de transacciones."
    );
  });
  it("orden: BASE, glosario, acción; sin glosario es exactamente BASE + acción como antes", () => {
    expect(buildSystemPrompt(sections, "bugs", "GLOSARIO")).toBe("b\n\nGLOSARIO\n\nbu");
    expect(buildSystemPrompt(sections, "docs", null)).toBe("b\n\nd");
    expect(buildSystemPrompt(sections, "explain", undefined)).toBe("b\n\ne");
    expect(buildSystemPrompt(sections, "optimize", "")).toBe("b\n\no");
  });
});

describe("con el prompts.md real del proyecto", () => {
  it("el mensaje de sistema es BASE → glosario → acción, y sin glosario es idéntico al de antes", () => {
    const real = parsePromptsFile(DEFAULT_PROMPTS_MD);
    const block = selectGlossaryEntries(parsed.entries, "Trbegin\nRead [ITM]", MAX).block!;
    for (const action of ["explain", "bugs", "optimize", "docs"] as const) {
      const withGlossary = buildSystemPrompt(real, action, block);
      const section = real[{ explain: "EXPLAIN", bugs: "BUGS", optimize: "OPTIMIZE", docs: "DOCS" }[action] as "EXPLAIN"];
      const iBase = withGlossary.indexOf(real.BASE);
      const iBlock = withGlossary.indexOf("GLOSARIO DE REFERENCIA");
      const iAction = withGlossary.lastIndexOf(section);
      expect(iBase).toBe(0);
      expect(iBlock).toBe(real.BASE.length + 2);
      expect(iAction).toBe(iBlock + block.length + 2);
      expect(withGlossary.endsWith(section)).toBe(true);
      expect(buildSystemPrompt(real, action)).toBe(`${real.BASE}\n\n${section}`); // comportamiento anterior
    }
  });
  it("el glosario no se mezcla con prompts.md: ninguna sección lo contiene", () => {
    const real = parsePromptsFile(DEFAULT_PROMPTS_MD);
    for (const text of Object.values(real)) expect(text).not.toContain("GLOSARIO DE REFERENCIA");
  });
});

describe("glosario.default.md", () => {
  it("coincide con la constante embebida (si falla: pnpm sync:glosario) y no genera avisos", () => {
    const file = readFileSync("resources/glosario.default.md", "utf8");
    expect(file).toBe(DEFAULT_GLOSARIO_MD);
    const result = parseGlossary(file);
    expect(result.warnings).toEqual([]);
    expect(result.entries).toEqual([]); // solo lleva las dos entradas explicativas
  });
});
