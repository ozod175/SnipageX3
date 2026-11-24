import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadGlossaryBlock } from "./glossary-loader";

let dir: string;
let file: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "snipage-glosario-"));
  file = path.join(dir, "glosario.md");
  fs.copyFileSync("src/shared/fixtures/glosario.test.md", file);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const load = (code: string, over: Partial<Parameters<typeof loadGlossaryBlock>[0]> = {}) =>
  loadGlossaryBlock({ enabled: true, filePath: file, maxChars: 20000, code, ...over });

describe("carga del glosario en cada petición (sin Electron)", () => {
  it("con el fichero: devuelve el bloque con las entradas relevantes y avisa de las ignoradas", async () => {
    const result = await load("Trbegin\nRead [ITM]\nCommit");
    expect(result.block).toContain("[Transacciones]");
    expect(result.block).toContain("[Lectura de tablas]");
    expect(result.block).toContain("[Sintaxis básica]");
    expect(result.warnings).toHaveLength(2); // «Entrada sin claves» y «Entrada con claves vacías»
  });
  it("código sin palabras clave: solo «Sintaxis básica»", async () => {
    const result = await load("x = 1");
    expect(result.block).toContain("[Sintaxis básica]");
    expect(result.block).not.toContain("[Transacciones]");
  });
  it("«BOOK» no activa «OK»", async () => {
    expect((await load("BOOK = 1")).block).not.toContain("[Variable OK]");
  });
  it("los cambios del fichero se aplican en la siguiente petición, sin reiniciar", async () => {
    const tmp = path.join(dir, "cambiante.md");
    fs.writeFileSync(tmp, "## Uno\nclaves: alfa\ncuerpo uno\n", "utf8");
    expect((await load("alfa", { filePath: tmp })).block).toContain("[Uno]");
    fs.writeFileSync(tmp, "## Dos\nclaves: alfa\ncuerpo dos\n", "utf8");
    const second = (await load("alfa", { filePath: tmp })).block!;
    expect(second).toContain("[Dos]");
    expect(second).not.toContain("[Uno]");
  });
  it("glosario AUSENTE: la petición sigue sin glosario, sin fallar, con un aviso", async () => {
    const result = await load("Trbegin", { filePath: path.join(dir, "no-existe.md") });
    expect(result.block).toBeNull();
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("No se encuentra el glosario");
  });
  it("casilla desactivada o ruta vacía: sin glosario, sin fallar, con un aviso", async () => {
    const off = await load("Trbegin", { enabled: false });
    expect(off.block).toBeNull();
    expect(off.warnings[0]).toContain("desactivado");
    for (const filePath of ["", "   ", null]) {
      const empty = await load("Trbegin", { filePath });
      expect(empty.block).toBeNull();
      expect(empty.warnings[0]).toContain("No hay ruta");
    }
  });
  it("fichero ilegible (es una carpeta): sin glosario, sin fallar", async () => {
    const result = await load("Trbegin", { filePath: dir });
    expect(result.block).toBeNull();
    expect(result.warnings).toHaveLength(1);
  });
  it("glosario sin ninguna entrada seleccionable: block null (no se envía ni la cabecera)", async () => {
    const tmp = path.join(dir, "solo-claves.md");
    fs.writeFileSync(tmp, "## Solo si sale zeta\nclaves: zeta\ncuerpo\n", "utf8");
    expect((await load("x = 1", { filePath: tmp })).block).toBeNull();
  });
  it("aviso si el fichero no está en UTF-8", async () => {
    const tmp = path.join(dir, "ansi.md");
    fs.writeFileSync(tmp, Buffer.from("## T\nclaves: a\ncuerpo con acento \xe1\n", "latin1"));
    expect((await load("a", { filePath: tmp })).warnings.some((w) => w.includes("UTF-8"))).toBe(true);
  });
});
