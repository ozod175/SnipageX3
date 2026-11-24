import { app, dialog, shell, type BrowserWindow } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_GLOSARIO_MD } from "../../shared/default-glosario";
import { clampGlossaryMaxChars, GLOSSARY_DEFAULT_MAX_CHARS, GLOSSARY_FILE_NAME, parseGlossary } from "../../shared/glossary";
import type { GlossaryChooseResult, GlossaryFileStatus } from "../../shared/types";
import { db } from "./database";
import { loadGlossaryBlock, readGlossaryFile } from "./glossary-loader";
import { logWarn } from "./logger";
import { getPromptsPath } from "./prompts-service";

const PATH_KEY = "aiGlossaryPath";
const ENABLED_KEY = "aiGlossaryEnabled";
const MAX_CHARS_KEY = "aiGlossaryMaxChars";

interface ResolvedPath { path: string; mode: GlossaryFileStatus["mode"] }

const samePath = (a: string, b: string): boolean => {
  const norm = (value: string) => (process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value));
  return norm(a) === norm(b);
};

/** Ubicación predeterminada: la MISMA carpeta que prompts.md (por defecto, la carpeta de datos del usuario). */
async function siblingOfPrompts(): Promise<string> {
  return path.join(path.dirname(await getPromptsPath()), GLOSSARY_FILE_NAME);
}

/** Copia inicial editable en la carpeta de datos (la que se crea en la primera ejecución). */
export const seedGlossaryPath = (): string => path.join(app.getPath("userData"), GLOSSARY_FILE_NAME);

/**
 * Sin fila guardada → junto a prompts.md. Fila vacía → «ruta vacía»: la IA trabaja sin glosario.
 * Fila con ruta → fichero elegido por el usuario.
 */
async function resolveGlossaryPath(): Promise<ResolvedPath> {
  const row = await db().setting.findUnique({ where: { key: PATH_KEY } });
  if (!row) return { path: await siblingOfPrompts(), mode: "default" };
  const value = row.value.trim();
  return value ? { path: value, mode: "custom" } : { path: "", mode: "empty" };
}

/**
 * Primera ejecución: copia glosario.md en la carpeta de datos si todavía no existe (nunca sobrescribe).
 * Solo actúa cuando la ruta efectiva ES esa copia (si el usuario eligió otra ubicación o trabaja con un
 * prompts.md personalizado, no se escribe nada fuera de la carpeta de datos).
 */
export async function ensureDefaultGlossaryFile(): Promise<void> {
  const target = seedGlossaryPath();
  const resolved = await resolveGlossaryPath();
  if (!resolved.path || !samePath(resolved.path, target)) return;
  try {
    await fs.access(target);
  } catch {
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, DEFAULT_GLOSARIO_MD, "utf8");
  }
}

async function readGlossarySettings(): Promise<{ enabled: boolean; maxChars: number }> {
  const rows = await db().setting.findMany({ where: { key: { in: [ENABLED_KEY, MAX_CHARS_KEY] } } });
  const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return {
    enabled: stored[ENABLED_KEY] === undefined ? true : stored[ENABLED_KEY] === "true",
    maxChars: stored[MAX_CHARS_KEY] === undefined ? GLOSSARY_DEFAULT_MAX_CHARS : clampGlossaryMaxChars(stored[MAX_CHARS_KEY])
  };
}

// El fichero se lee en CADA petición: para no llenar el log con el mismo aviso una y otra vez, solo se
// registra cuando el conjunto de avisos cambia respecto a la petición anterior.
let lastWarningSignature = "";

/**
 * Bloque de glosario de UNA petición (null = sin glosario). NUNCA lanza: cualquier problema (casilla
 * desactivada, ruta vacía, fichero ausente o ilegible, error inesperado) deja la petición sin glosario y
 * queda como aviso en el log.
 */
export async function buildGlossaryBlock(code: string): Promise<string | null> {
  try {
    const [{ enabled, maxChars }, resolved] = await Promise.all([readGlossarySettings(), resolveGlossaryPath()]);
    const { block, warnings } = await loadGlossaryBlock({ enabled, filePath: resolved.path, maxChars, code });
    const signature = warnings.join("\n");
    if (signature && signature !== lastWarningSignature) for (const warning of warnings) await logWarn(`Glosario: ${warning}`);
    lastWarningSignature = signature;
    return block;
  } catch (error) {
    // Ni siquiera se han podido leer los ajustes: seguir sin glosario.
    console.error("Glosario:", error);
    return null;
  }
}

async function statusFor(resolved: ResolvedPath): Promise<GlossaryFileStatus> {
  const base = { path: resolved.path, mode: resolved.mode, exists: false, entryCount: 0, alwaysCount: 0, warnings: [] as string[] };
  if (!resolved.path) return base;
  const read = await readGlossaryFile(resolved.path);
  if (!read.ok) return { ...base, exists: !read.missing, error: read.reason };
  const parsed = parseGlossary(read.text);
  return {
    ...base,
    exists: true,
    entryCount: parsed.entries.length,
    alwaysCount: parsed.entries.filter((entry) => entry.always).length,
    warnings: [...read.warnings, ...parsed.warnings]
  };
}

export async function getGlossaryStatus(): Promise<GlossaryFileStatus> {
  return statusFor(await resolveGlossaryPath());
}

export async function chooseGlossaryFile(win: BrowserWindow | null): Promise<GlossaryChooseResult> {
  const current = await resolveGlossaryPath();
  const options: Electron.OpenDialogOptions = {
    title: "Seleccionar fichero de glosario de la IA",
    defaultPath: current.path || (await siblingOfPrompts()),
    properties: ["openFile"],
    filters: [{ name: "Markdown / texto", extensions: ["md", "txt"] }, { name: "Todos los archivos", extensions: ["*"] }]
  };
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  const chosen = result.filePaths[0];
  if (result.canceled || !chosen) return { changed: false, status: await statusFor(current) };

  const read = await readGlossaryFile(chosen);
  if (!read.ok) return { changed: false, status: await statusFor(current), error: read.reason };
  // Si se elige la ubicación predeterminada, se guarda como «sin ruta personalizada».
  if (samePath(chosen, await siblingOfPrompts())) await db().setting.deleteMany({ where: { key: PATH_KEY } });
  else await db().setting.upsert({ where: { key: PATH_KEY }, create: { key: PATH_KEY, value: chosen }, update: { value: chosen } });
  const status = await getGlossaryStatus();
  return { changed: !current.path || !samePath(chosen, current.path), status };
}

/** "default": vuelve a la ubicación junto a prompts.md. "none": deja la ruta vacía (sin glosario). */
export async function useGlossaryPath(mode: "default" | "none"): Promise<GlossaryFileStatus> {
  if (mode === "default") {
    await db().setting.deleteMany({ where: { key: PATH_KEY } });
    await ensureDefaultGlossaryFile().catch(() => {});
  } else {
    await db().setting.upsert({ where: { key: PATH_KEY }, create: { key: PATH_KEY, value: "" }, update: { value: "" } });
  }
  return getGlossaryStatus();
}

export async function openGlossaryFile(): Promise<void> {
  const resolved = await resolveGlossaryPath();
  if (!resolved.path) throw new Error("No hay ruta de glosario configurada. Selecciona un fichero o vuelve a la ubicación predeterminada.");
  await ensureDefaultGlossaryFile().catch(() => {});
  try {
    await fs.access(resolved.path);
  } catch {
    throw new Error(`No se encuentra el glosario: ${resolved.path}.`);
  }
  const failure = await shell.openPath(resolved.path);
  if (failure) {
    shell.showItemInFolder(resolved.path);
    throw new Error(`No se pudo abrir el fichero con la aplicación por defecto (${failure}). Se ha mostrado en su carpeta.`);
  }
}
