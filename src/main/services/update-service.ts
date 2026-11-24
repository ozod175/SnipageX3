import { app, BrowserWindow, safeStorage } from "electron";
import fs from "node:fs";
import path from "node:path";
import type { AppUpdater } from "electron-updater";
import {
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_FIRST_CHECK_DELAY_MS,
  checkToken,
  describeUpdateError,
  isPlaceholderRepo,
  readPublishRepo,
  readPublishRepoFromUpdateYml,
  redactSecrets,
  type PublishRepo,
  type UpdateState
} from "../../shared/updates";
import { db } from "./database";
import { logError, logInfo, logWarn } from "./logger";
import { getSettings } from "./settings-service";

/**
 * Actualización automática contra las «Releases» de un repositorio PRIVADO de GitHub.
 *
 * - Repositorio (propietario/nombre): se lee de package.json → build.publish (la misma fuente que usa
 *   electron-builder al publicar), así que hay un único sitio donde configurarlo.
 * - Token de solo lectura: lo introduce el usuario en Configuración → Actualizaciones y se guarda CIFRADO
 *   con safeStorage (DPAPI de Windows), igual que la API Key de Groq. NO va dentro del instalador.
 * - Flujo: comprueba (al abrir y cada 4 h) → si hay versión nueva la descarga en segundo plano → queda lista y
 *   se instala sola al cerrar la aplicación, o al pulsar «Reiniciar e instalar». Datos y configuración no se tocan
 *   (viven en %APPDATA%\snipage-x3) y las migraciones de esquema ya hacen su copia previa al arrancar.
 * - electron-updater se carga de forma perezosa y dentro de un try/catch: si faltase en el paquete, la app arranca
 *   igualmente y solo muestra el aviso en Configuración.
 */

const TOKEN_KEY = "updateToken";

let updater: AppUpdater | null = null;
let getWindow: () => BrowserWindow | null = () => null;
let schedulerStarted = false;
let busy = false;
let state: UpdateState = baseState();

// electron-updater usaría GH_TOKEN/GITHUB_TOKEN del entorno con prioridad sobre el token configurado. Un PC de
// desarrollo suele tener ahí un token de ESCRITURA (para `pnpm release`): la app instalada no debe usarlo nunca.
delete process.env.GH_TOKEN;
delete process.env.GITHUB_TOKEN;

function baseState(): UpdateState {
  return { phase: "idle", currentVersion: app.getVersion(), packaged: app.isPackaged, repo: null, tokenConfigured: false };
}

function publishRepo(): PublishRepo | null {
  try {
    let repo: PublishRepo | null = null;
    if (app.isPackaged) {
      // Dentro del paquete electron-builder quita el campo "build" del package.json y genera resources\app-update.yml
      // (a partir de "build.publish"), que es el fichero que electron-updater consume: ahí está la config real.
      const yml = fs.readFileSync(path.join(process.resourcesPath, "app-update.yml"), "utf8");
      repo = readPublishRepoFromUpdateYml(yml);
    } else {
      const pkg = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), "package.json"), "utf8")) as unknown;
      repo = readPublishRepo(pkg);
    }
    return repo && !isPlaceholderRepo(repo) ? repo : null;
  } catch {
    return null;
  }
}

async function readToken(): Promise<string> {
  const row = await db().setting.findUnique({ where: { key: TOKEN_KEY } });
  if (!row?.value) return "";
  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(row.value, "base64")) : "";
  } catch {
    return "";
  }
}

function broadcast(): void {
  const win = getWindow();
  if (win && !win.isDestroyed()) win.webContents.send("updates:state", state);
}

function setState(patch: Partial<UpdateState>): UpdateState {
  state = { ...state, ...patch };
  broadcast();
  return state;
}

/** Por qué no se pueden comprobar actualizaciones (null = todo listo). Actualiza los campos fijos del estado. */
async function availability(): Promise<{ repo: PublishRepo; token: string } | { message: string }> {
  const repo = publishRepo();
  const token = await readToken();
  state = { ...state, currentVersion: app.getVersion(), packaged: app.isPackaged, repo: repo ? `${repo.owner}/${repo.repo}` : null, tokenConfigured: Boolean(token) };
  if (!app.isPackaged) return { message: "Las actualizaciones solo funcionan en la aplicación instalada (no en «pnpm dev»)." };
  if (!repo) return { message: "Falta indicar el repositorio de GitHub: edita build.publish (owner y repo) en package.json y vuelve a compilar el instalador." };
  if (!token) return { message: "Introduce el token de GitHub de solo lectura para activar las actualizaciones." };
  return { repo, token };
}

async function loadUpdater(): Promise<AppUpdater> {
  if (updater) return updater;
  const { autoUpdater } = await import("electron-updater");
  autoUpdater.autoDownload = true;           // descarga sola en segundo plano
  autoUpdater.autoInstallOnAppQuit = true;   // y se instala al cerrar la aplicación
  autoUpdater.autoRunAppAfterInstall = true;
  autoUpdater.allowPrerelease = false;       // solo releases «normales» (ni borradores ni pre-releases)
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = {
    info: () => {},
    debug: () => {},
    warn: (message?: unknown) => { void logWarn(`updater: ${redactSecrets(String(message))}`.slice(0, 600)); },
    error: () => {} // los errores llegan por el evento "error" (abajo), una sola vez y ya traducidos
  };

  autoUpdater.on("checking-for-update", () => setState({ phase: "checking", message: undefined }));
  autoUpdater.on("update-available", (info) => {
    void logInfo(`Actualización disponible: ${info.version} (instalada: ${app.getVersion()}). Descargando…`);
    setState({ phase: "downloading", availableVersion: info.version, progress: 0, message: undefined });
  });
  autoUpdater.on("update-not-available", () => {
    setState({ phase: "up-to-date", availableVersion: undefined, progress: undefined, lastCheckedAt: new Date().toISOString(), message: `Tienes la última versión (${app.getVersion()}).` });
  });
  autoUpdater.on("download-progress", (progress) => {
    // Se emite muchas veces por segundo: solo se avisa a la interfaz si cambia el porcentaje entero.
    const percent = Math.min(100, Math.max(0, Math.round(progress.percent)));
    if (state.phase !== "downloading" || state.progress !== percent) setState({ phase: "downloading", progress: percent });
  });
  autoUpdater.on("update-downloaded", (info) => {
    void logInfo(`Actualización ${info.version} descargada; se instalará al cerrar la aplicación.`);
    setState({ phase: "downloaded", availableVersion: info.version, progress: 100, lastCheckedAt: new Date().toISOString(), message: undefined });
  });
  autoUpdater.on("error", (error) => reportError(error));

  updater = autoUpdater;
  return autoUpdater;
}

function reportError(error: unknown): void {
  const message = describeUpdateError(error);
  // Un fallo de descarga con una versión ya descargada no debe ocultar que hay una lista para instalar.
  if (state.phase === "downloaded") return;
  void logError(`Actualizaciones: ${message}`, error instanceof Error ? new Error(redactSecrets(error.message)) : undefined);
  setState({ phase: "error", progress: undefined, message, lastCheckedAt: new Date().toISOString() });
}

/** Comprueba si hay versión nueva (la casilla de comprobación automática solo afecta al planificador, no a esta función). */
export async function checkForUpdates(): Promise<UpdateState> {
  if (busy) return state;
  if (state.phase === "downloading" || state.phase === "downloaded") return state; // ya hay una en camino o lista
  busy = true;
  try {
    const ready = await availability();
    if ("message" in ready) {
      setState({ phase: "disabled", message: ready.message, progress: undefined });
      return state;
    }
    let u: AppUpdater;
    try {
      u = await loadUpdater();
    } catch (error) {
      void logError("No se pudo cargar el módulo de actualizaciones (electron-updater).", error);
      setState({ phase: "error", message: "El módulo de actualizaciones no está incluido en esta instalación. Reinstala con el último instalador." });
      return state;
    }
    // Se reaplica en cada comprobación para que un token nuevo o cambiado se use sin reiniciar.
    u.setFeedURL({ provider: "github", owner: ready.repo.owner, repo: ready.repo.repo, private: true, token: ready.token, releaseType: "release" });
    setState({ phase: "checking", message: undefined });
    const result = await u.checkForUpdates();
    // Si descarga automática falla, el evento "error" ya lo notifica; aquí solo evitamos un rechazo sin gestionar.
    void result?.downloadPromise?.catch(() => {});
    if (!result && state.phase === "checking") setState({ phase: "idle" });
  } catch (error) {
    if (state.phase !== "error") reportError(error);
  } finally {
    busy = false;
  }
  return state;
}

export async function getUpdateState(): Promise<UpdateState> {
  const ready = await availability();
  if ("message" in ready && (state.phase === "idle" || state.phase === "disabled")) {
    state = { ...state, phase: "disabled", message: ready.message };
  } else if (!("message" in ready) && state.phase === "disabled") {
    state = { ...state, phase: "idle", message: undefined };
  }
  return state;
}

/** Guarda el token (cifrado) o lo borra si viene vacío, y comprueba enseguida con él. */
export async function setUpdateToken(raw: string): Promise<UpdateState> {
  const checked = checkToken(raw);
  if (!checked.ok) throw new Error(checked.error);
  if (checked.token && !safeStorage.isEncryptionAvailable()) {
    throw new Error("El cifrado seguro de Windows no está disponible en este equipo, así que el token no se puede guardar de forma segura.");
  }
  const value = checked.token ? safeStorage.encryptString(checked.token).toString("base64") : "";
  await db().setting.upsert({ where: { key: TOKEN_KEY }, create: { key: TOKEN_KEY, value }, update: { value } });
  await logInfo(checked.token ? "Token de actualizaciones guardado." : "Token de actualizaciones eliminado.");
  // Con otro token, un error anterior (p. ej. 401) ya no vale: se vuelve a evaluar desde cero.
  if (state.phase === "error" || state.phase === "disabled" || state.phase === "up-to-date") state = { ...state, phase: "idle", message: undefined };
  await getUpdateState();
  broadcast(); // la interfaz ve enseguida «token configurado / no configurado»
  if (checked.token) void checkForUpdates();
  return state;
}

/** Cierra la app, ejecuta el instalador descargado (silencioso, en la misma carpeta) y la vuelve a abrir. */
export async function installUpdate(): Promise<void> {
  if (state.phase !== "downloaded" || !updater) throw new Error("No hay ninguna actualización descargada todavía.");
  await logInfo(`Instalando la actualización ${state.availableVersion ?? ""}…`);
  const u = updater;
  // Un instante de margen para que la respuesta IPC llegue a la interfaz antes de que se cierre la ventana.
  setTimeout(() => u.quitAndInstall(true, true), 150);
}

/** Arranca las comprobaciones periódicas (una sola vez por ejecución). */
export function startUpdateScheduler(windowGetter: () => BrowserWindow | null): void {
  getWindow = windowGetter;
  if (schedulerStarted) return;
  schedulerStarted = true;
  const tick = async () => {
    try {
      const settings = await getSettings();
      if (settings.updateAutoCheck) await checkForUpdates();
      else await getUpdateState(); // mantiene al día versión/repositorio/token sin salir a internet
    } catch (error) {
      await logError("Fallo en la comprobación periódica de actualizaciones.", error);
    }
  };
  setTimeout(() => void tick(), UPDATE_FIRST_CHECK_DELAY_MS).unref?.();
  setInterval(() => void tick(), UPDATE_CHECK_INTERVAL_MS).unref?.();
}
