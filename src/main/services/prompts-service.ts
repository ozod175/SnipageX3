import { app, dialog, shell, type BrowserWindow } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_PROMPTS_MD } from "../../shared/default-prompts";
import { parsePromptsFile, PromptsError, type PromptSections } from "../../shared/prompts";
import type { PromptsChooseResult, PromptsFileStatus } from "../../shared/types";
import { db } from "./database";

const PATH_KEY = "aiPromptsPath";
const MAX_BYTES = 1024 * 1024;

/** Copia editable y persistente (fuera de los recursos de instalación). */
export const defaultPromptsPath = (): string => path.join(app.getPath("userData"), "prompts.md");

export async function getPromptsPath(): Promise<string> {
  const row = await db().setting.findUnique({ where: { key: PATH_KEY } });
  return row?.value?.trim() || defaultPromptsPath();
}

async function setPromptsPath(value: string | null): Promise<void> {
  if (!value) {
    await db().setting.deleteMany({ where: { key: PATH_KEY } });
    return;
  }
  await db().setting.upsert({ where: { key: PATH_KEY }, create: { key: PATH_KEY, value }, update: { value } });
}

/** Primera ejecución: crea la copia predeterminada si todavía no existe (nunca sobrescribe). */
export async function ensureDefaultPromptsFile(): Promise<void> {
  const target = defaultPromptsPath();
  try {
    await fs.access(target);
  } catch {
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, DEFAULT_PROMPTS_MD, "utf8");
  }
}

/** Lee el fichero (siempre del disco: los cambios externos se aplican en la siguiente petición). */
async function readPromptsText(file: string): Promise<string> {
  let stat;
  try {
    stat = await fs.stat(file);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") throw new PromptsError("NOT_FOUND", `No se encuentra el fichero de instrucciones de la IA: ${file}.`);
    throw new PromptsError("NOT_ACCESSIBLE", `No se puede acceder al fichero de instrucciones de la IA (${file}): ${describe(error)}.`);
  }
  if (!stat.isFile()) throw new PromptsError("NOT_ACCESSIBLE", `La ruta de instrucciones de la IA no es un fichero: ${file}.`);
  if (stat.size > MAX_BYTES) throw new PromptsError("TOO_LARGE", "El fichero de instrucciones de la IA es demasiado grande (máximo 1 MB).");
  try {
    return await fs.readFile(file, "utf8");
  } catch (error) {
    throw new PromptsError("NOT_ACCESSIBLE", `No se puede leer el fichero de instrucciones de la IA (${file}): ${describe(error)}.`);
  }
}

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Secciones listas para usar en cada petición a la IA. Lanza PromptsError con mensaje comprensible. */
export async function loadPromptSections(): Promise<PromptSections> {
  const file = await getPromptsPath();
  if (file === defaultPromptsPath()) await ensureDefaultPromptsFile().catch(() => {});
  return parsePromptsFile(await readPromptsText(file));
}

async function statusFor(file: string): Promise<PromptsFileStatus> {
  const isDefault = file === defaultPromptsPath();
  try {
    parsePromptsFile(await readPromptsText(file));
    return { path: file, isDefault, exists: true, valid: true };
  } catch (error) {
    const exists = !(error instanceof PromptsError && error.code === "NOT_FOUND");
    return { path: file, isDefault, exists, valid: false, error: describe(error) };
  }
}

export async function getPromptsStatus(): Promise<PromptsFileStatus> {
  return statusFor(await getPromptsPath());
}

export async function choosePromptsFile(win: BrowserWindow | null): Promise<PromptsChooseResult> {
  const current = await getPromptsPath();
  const options: Electron.OpenDialogOptions = {
    title: "Seleccionar fichero de instrucciones de la IA",
    defaultPath: current,
    properties: ["openFile"],
    filters: [{ name: "Markdown / texto", extensions: ["md", "txt"] }, { name: "Todos los archivos", extensions: ["*"] }]
  };
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  const chosen = result.filePaths[0];
  if (result.canceled || !chosen) return { changed: false, status: await statusFor(current) };

  const status = await statusFor(chosen);
  if (!status.valid) return { changed: false, status: await statusFor(current), error: status.error };
  // Si se elige el predeterminado, se guarda como "sin ruta personalizada".
  await setPromptsPath(chosen === defaultPromptsPath() ? null : chosen);
  return { changed: chosen !== current, status };
}

export async function openPromptsFile(): Promise<void> {
  const file = await getPromptsPath();
  if (file === defaultPromptsPath()) await ensureDefaultPromptsFile().catch(() => {});
  try {
    await fs.access(file);
  } catch {
    throw new PromptsError("NOT_FOUND", `No se encuentra el fichero de instrucciones de la IA: ${file}.`);
  }
  const failure = await shell.openPath(file);
  if (failure) {
    shell.showItemInFolder(file);
    throw new Error(`No se pudo abrir el fichero con la aplicación por defecto (${failure}). Se ha mostrado en su carpeta.`);
  }
}

/** Vuelve al fichero predeterminado de la carpeta de datos; si ya existía, guarda antes una copia de seguridad. */
export async function restoreDefaultPrompts(): Promise<PromptsFileStatus> {
  const target = defaultPromptsPath();
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.access(target);
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    await fs.copyFile(target, path.join(path.dirname(target), `prompts.backup-${stamp}.md`));
  } catch { /* no existía: no hay nada que guardar */ }
  await fs.writeFile(target, DEFAULT_PROMPTS_MD, "utf8");
  await setPromptsPath(null);
  return statusFor(target);
}
