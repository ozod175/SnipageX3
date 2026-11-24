import { safeStorage } from "electron";
import fs from "node:fs/promises";
import type { AppSettings, AppStartupState, StartupBehavior, UiLayout } from "../../shared/types";
import { db, databasePath } from "./database";
import { getDefaultBackupPath, getDefaultExportPath, saveRuntimeConfig } from "../paths";
import { clampGlossaryMaxChars, GLOSSARY_DEFAULT_MAX_CHARS } from "../../shared/glossary";

const SECRET_AI_API_KEY = "aiApiKey";
const STARTUP_STATE_KEY = "startupState";
const WINDOW_BOUNDS_KEY = "windowBounds";
const UI_LAYOUT_KEY = "uiLayout";

const DEFAULT_AI_BASE_URL = "https://api.groq.com/openai/v1";
const DEFAULT_AI_MODEL = "llama-3.3-70b-versatile";

const defaults = (): Omit<AppSettings, "databasePath" | "aiConfigured"> => ({
  theme: "dark",
  backupPath: getDefaultBackupPath(),
  exportPath: getDefaultExportPath(),
  aiEnabled: false,
  aiBaseUrl: process.env.GROQ_URL || DEFAULT_AI_BASE_URL,
  aiModel: process.env.GROQ_MODEL || DEFAULT_AI_MODEL,
  aiGlossaryEnabled: true,
  aiGlossaryMaxChars: GLOSSARY_DEFAULT_MAX_CHARS,
  startupBehavior: "dashboard",
  restoreWindowBounds: true,
  updateAutoCheck: true
});

export async function getSettings(): Promise<AppSettings> {
  const rows = await db().setting.findMany();
  const stored = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  const fallback = defaults();
  const apiKey = await getAiApiKey();
  return {
    theme: isTheme(stored.theme) ? stored.theme : fallback.theme,
    databasePath: databasePath(),
    backupPath: stored.backupPath || fallback.backupPath,
    exportPath: stored.exportPath || fallback.exportPath,
    aiEnabled: stored.aiEnabled === undefined ? fallback.aiEnabled : stored.aiEnabled === "true",
    aiBaseUrl: stored.aiBaseUrl || fallback.aiBaseUrl,
    aiModel: stored.aiModel || fallback.aiModel,
    aiConfigured: Boolean(apiKey),
    aiGlossaryEnabled: stored.aiGlossaryEnabled === undefined ? fallback.aiGlossaryEnabled : stored.aiGlossaryEnabled === "true",
    aiGlossaryMaxChars: stored.aiGlossaryMaxChars === undefined ? fallback.aiGlossaryMaxChars : clampGlossaryMaxChars(stored.aiGlossaryMaxChars),
    startupBehavior: isStartupBehavior(stored.startupBehavior) ? stored.startupBehavior : fallback.startupBehavior,
    restoreWindowBounds: stored.restoreWindowBounds === undefined ? fallback.restoreWindowBounds : stored.restoreWindowBounds === "true",
    updateAutoCheck: stored.updateAutoCheck === undefined ? fallback.updateAutoCheck : stored.updateAutoCheck === "true"
  };
}

export async function saveSettings(input: Partial<AppSettings> & { aiApiKey?: string }): Promise<AppSettings> {
  const allowed = ["theme", "backupPath", "exportPath", "aiEnabled", "aiBaseUrl", "aiModel", "aiGlossaryEnabled", "aiGlossaryMaxChars", "startupBehavior", "restoreWindowBounds", "updateAutoCheck"] as const;
  const values: Partial<AppSettings> = { ...input };
  if (input.aiGlossaryMaxChars !== undefined) values.aiGlossaryMaxChars = clampGlossaryMaxChars(input.aiGlossaryMaxChars);
  await db().$transaction(
    allowed
      .filter((key) => values[key] !== undefined)
      .map((key) => db().setting.upsert({ where: { key }, create: { key, value: String(values[key]) }, update: { value: String(values[key]) } }))
  );

  if (input.databasePath && input.databasePath !== databasePath()) {
    await saveRuntimeConfig({ databasePath: input.databasePath });
  }
  if (input.aiApiKey !== undefined) await setAiApiKey(input.aiApiKey);
  return getSettings();
}

export async function getAiApiKey(): Promise<string> {
  const envApiKey = process.env.GROQ_API_KEY;
  if (envApiKey) return envApiKey;
  const row = await db().setting.findUnique({ where: { key: SECRET_AI_API_KEY } });
  if (!row) return "";
  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(row.value, "base64")) : "";
  } catch {
    return "";
  }
}

async function setAiApiKey(token: string): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("El cifrado seguro de Windows no está disponible en este equipo, así que la API Key no se puede guardar de forma segura. Como alternativa, define la variable de entorno del sistema GROQ_API_KEY y reinicia Snipage X3.");
  }
  const value = token ? safeStorage.encryptString(token).toString("base64") : "";
  await db().setting.upsert({ where: { key: SECRET_AI_API_KEY }, create: { key: SECRET_AI_API_KEY, value }, update: { value } });
}

/** Recuerda la última pantalla/cliente/snippet visitados, para "Al iniciar" en Configuración. */
export async function getStartupState(): Promise<AppStartupState | null> {
  const row = await db().setting.findUnique({ where: { key: STARTUP_STATE_KEY } });
  if (!row) return null;
  try { return JSON.parse(row.value) as AppStartupState; } catch { return null; }
}

export async function saveStartupState(state: AppStartupState): Promise<void> {
  const value = JSON.stringify(state);
  await db().setting.upsert({ where: { key: STARTUP_STATE_KEY }, create: { key: STARTUP_STATE_KEY, value }, update: { value } });
}

/** Orden personalizado del menú lateral y de las columnas del listado de snippets. */
export async function getUiLayout(): Promise<UiLayout> {
  const row = await db().setting.findUnique({ where: { key: UI_LAYOUT_KEY } });
  if (!row) return {};
  try { return JSON.parse(row.value) as UiLayout; } catch { return {}; }
}

export async function saveUiLayout(patch: UiLayout): Promise<void> {
  const value = JSON.stringify({ ...(await getUiLayout()), ...patch });
  await db().setting.upsert({ where: { key: UI_LAYOUT_KEY }, create: { key: UI_LAYOUT_KEY, value }, update: { value } });
}

export interface WindowBoundsRecord {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}

/** Tamaño/posición de la ventana, usado solo desde main.ts (nunca cruza al renderer). */
export async function getWindowBounds(): Promise<WindowBoundsRecord | null> {
  const row = await db().setting.findUnique({ where: { key: WINDOW_BOUNDS_KEY } });
  if (!row) return null;
  try { return JSON.parse(row.value) as WindowBoundsRecord; } catch { return null; }
}

export async function saveWindowBounds(bounds: WindowBoundsRecord): Promise<void> {
  const value = JSON.stringify(bounds);
  await db().setting.upsert({ where: { key: WINDOW_BOUNDS_KEY }, create: { key: WINDOW_BOUNDS_KEY, value }, update: { value } });
}

export async function ensureConfiguredDirectories(): Promise<void> {
  const settings = await getSettings();
  await Promise.all([fs.mkdir(settings.backupPath, { recursive: true }), fs.mkdir(settings.exportPath, { recursive: true })]);
}

function isTheme(value: string | undefined): value is AppSettings["theme"] {
  return value === "dark" || value === "light" || value === "system";
}

function isStartupBehavior(value: string | undefined): value is StartupBehavior {
  return value === "dashboard" || value === "lastClient" || value === "lastLocation";
}
