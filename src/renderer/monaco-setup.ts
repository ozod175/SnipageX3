import { loader } from "@monaco-editor/react";

/**
 * Monaco se empaqueta DENTRO de la aplicación (no se descarga de ningún CDN), así que el editor
 * funciona sin Internet y en un PC limpio. Se carga de forma perezosa la primera vez que se
 * necesita un editor de código. Los "workers" van incrustados (blob), sin depender de rutas de fichero.
 */
let ready: Promise<void> | null = null;

export function ensureMonaco(): Promise<void> {
  ready ??= (async () => {
    const [monaco, editorWorker, jsonWorker, tsWorker] = await Promise.all([
      import("monaco-editor"),
      import("monaco-editor/esm/vs/editor/editor.worker?worker&inline"),
      import("monaco-editor/esm/vs/language/json/json.worker?worker&inline"),
      import("monaco-editor/esm/vs/language/typescript/ts.worker?worker&inline")
    ]);
    (self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
      getWorker(_workerId: string, label: string): Worker {
        if (label === "json") return new jsonWorker.default();
        if (label === "typescript" || label === "javascript") return new tsWorker.default();
        return new editorWorker.default();
      }
    };
    loader.config({ monaco });
  })();
  return ready;
}
