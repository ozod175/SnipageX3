import { describe, expect, it } from "vitest";
import { diffLines } from "./diff";
import { snippetDraftSchema } from "./snippet-validation";

describe("diffLines", () => {
  it("identifica inserciones y eliminaciones conservando las líneas comunes", () => {
    expect(diffLines("A\nB\nC", "A\nX\nC")).toEqual([
      { type: "same", value: "A" },
      { type: "removed", value: "B" },
      { type: "added", value: "X" },
      { type: "same", value: "C" }
    ]);
  });
});

describe("snippetDraftSchema", () => {
  it("rechaza títulos vacíos y elimina etiquetas repetidas", () => {
    const base = { title: "Prueba", description: "", clienteId: "cliente-1", moduleId: "modulo-1", language: "sage-x3", code: "", notes: "", compatibility: "", author: "", favorite: false, difficulty: "intermedio", tagIds: ["tag", "tag"], relatedIds: [] };
    expect(snippetDraftSchema.parse(base).tagIds).toEqual(["tag"]);
    expect(() => snippetDraftSchema.parse({ ...base, title: " " })).toThrow("El título es obligatorio");
  });

  it("no permite guardar un snippet sin cliente/módulo", () => {
    const base = { title: "Prueba", description: "", clienteId: "cliente-1", moduleId: null, language: "sage-x3", code: "", notes: "", compatibility: "", author: "", favorite: false, difficulty: "intermedio", tagIds: [], relatedIds: [] };
    expect(() => snippetDraftSchema.parse(base)).toThrow();
  });
});
