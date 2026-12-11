import { app, BrowserWindow, dialog, Menu, nativeTheme, shell } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerIpc } from "./ipc";
import { initialWindowColors, paintWindow, resolvedMode, watchMaximize, watchSystemTheme } from "./services/appearance-service";
import { createBackup } from "./services/backup-service";
import { initializeDatabase } from "./services/database";
import { logError, logInfo } from "./services/logger";
import { ensureDefaultPromptsFile } from "./services/prompts-service";
import { ensureDefaultGlossaryFile } from "./services/glossary-service";
import { runSmokeTest } from "./services/smoke-test";
import { startUpdateScheduler } from "./services/update-service";
import { ensureConfiguredDirectories, getSettings, getWindowBounds, saveWindowBounds, type WindowBoundsRecord } from "./services/settings-service";

// IMPORTANTE: fijamos el nombre explícitamente para que la carpeta de
// datos (app.getPath("userData")) sea SIEMPRE la misma, tanto en
// desarrollo ("pnpm dev", que por defecto usaría el campo "name" del
// package.json) como en la app ya instalada (que por defecto usaría
// "productName") — sin esto, cada una escribiría en una carpeta distinta
// y parecería que los datos "desaparecen" al cambiar de una a otra.
app.setName("snipage-x3");

// Autocomprobación del primer arranque: `"Snipage X3.exe" --smoke-test [--smoke-test-dir=<carpeta>]`.
// Trabaja SIEMPRE en una carpeta de datos temporal (nunca toca los datos reales) y escribe el
// resultado en smoke-test-result.json. Ver DISTRIBUCION.md.
const smokeMode = process.argv.includes("--smoke-test");
if (smokeMode) {
  const dirArg = process.argv.find((arg) => arg.startsWith("--smoke-test-dir="))?.split("=").slice(1).join("=");
  const dir = dirArg || fs.mkdtempSync(path.join(os.tmpdir(), "snipage-x3-smoke-"));
  fs.mkdirSync(dir, { recursive: true });
  app.setPath("userData", dir);
}

// Una sola instancia: dos ventanas escribiendo en el mismo fichero SQLite podrían corromper datos.
const isSecondInstance = !smokeMode && !app.requestSingleInstanceLock();
if (isSecondInstance) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
  });
}

app.disableHardwareAcceleration();

let mainWindow: BrowserWindow | null = null;

// Se guarda siempre que la ventana se mueve/redimensiona (con un pequeño
// debounce), independientemente de si "restoreWindowBounds" está activado:
// así, si el usuario lo activa más adelante, ya hay algo que restaurar.
let boundsSaveTimer: NodeJS.Timeout | null = null;
function scheduleBoundsSave(window: BrowserWindow): void {
  if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
  boundsSaveTimer = setTimeout(() => {
    if (window.isDestroyed()) return;
    const maximized = window.isMaximized();
    const bounds = maximized ? window.getNormalBounds() : window.getBounds();
    void saveWindowBounds({ ...bounds, maximized }).catch(() => {});
  }, 400);
}

async function createWindow(): Promise<void> {
  const settings = await getSettings();
  const savedBounds: WindowBoundsRecord | null = settings.restoreWindowBounds ? await getWindowBounds() : null;

  const colors = initialWindowColors();
  mainWindow = new BrowserWindow({
    width: savedBounds?.width ?? 1600,
    height: savedBounds?.height ?? 980,
    x: savedBounds?.x,
    y: savedBounds?.y,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: colors.backgroundColor,
    // Barra de título propia (menú en la interfaz) para que siga el tema; Windows dibuja solo los botones de ventana.
    titleBarStyle: "hidden",
    titleBarOverlay: colors.overlay,
    title: "Snipage X3",
    icon: path.join(__dirname, "../../build/icon.ico"),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  mainWindow.setMenuBarVisibility(false);
  watchMaximize(mainWindow);
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
    mainWindow?.focus();
    if (savedBounds?.maximized) mainWindow?.maximize();
  });
  // Red de seguridad: si por lo que sea "ready-to-show" nunca llega, mostramos
  // la ventana igualmente para poder ver qué está pasando (pantalla en blanco,
  // error, etc.) en vez de quedarnos con una ventana invisible para siempre.
  setTimeout(() => {
    if (mainWindow && !mainWindow.isVisible()) mainWindow.show();
  }, 4000);

  if (devUrl) mainWindow.webContents.openDevTools({ mode: "detach" });
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    void logError(`No se pudo cargar ${validatedURL}: ${errorDescription} (${errorCode})`);
  });
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    void logError(`El proceso de renderizado terminó inesperadamente: ${details.reason}`);
  });

  mainWindow.on("resize", () => { if (mainWindow) scheduleBoundsSave(mainWindow); });
  mainWindow.on("move", () => { if (mainWindow) scheduleBoundsSave(mainWindow); });
  mainWindow.on("close", () => {
    if (!mainWindow) return;
    const maximized = mainWindow.isMaximized();
    const bounds = maximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    void saveWindowBounds({ ...bounds, maximized }).catch(() => {});
  });
  mainWindow.on("closed", () => { mainWindow = null; });
}

function scheduleDailyBackups(): void {
  const schedule = () => {
    const now = new Date();
    const next = new Date(now);
    next.setHours(2, 0, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    setTimeout(async () => {
      try { await createBackup(); await logInfo("Backup diario creado."); }
      catch (error) { await logError("No se pudo crear el backup diario.", error); }
      setInterval(async () => {
        try { await createBackup(); await logInfo("Backup diario creado."); }
        catch (error) { await logError("No se pudo crear el backup diario.", error); }
      }, 24 * 60 * 60 * 1000);
    }, next.getTime() - now.getTime());
  };
  schedule();
}

let startupCompleted = false;

void app.whenReady().then(async () => {
  if (isSecondInstance) return;
  try {
    await initializeDatabase();
    await ensureConfiguredDirectories();
    if (smokeMode) {
      await ensureDefaultPromptsFile();
      await ensureDefaultGlossaryFile();
      const report = await runSmokeTest();
      const resultFile = path.join(app.getPath("userData"), "smoke-test-result.json");
      fs.writeFileSync(resultFile, JSON.stringify(report, null, 2), "utf8");
      console.log(JSON.stringify(report, null, 2));
      app.exit(report.ok ? 0 : 1);
      return;
    }
    // Primera ejecución: copia editable de prompts.md en la carpeta de datos (si falla, el asistente lo avisará al usarse).
    await ensureDefaultPromptsFile().catch((error) => logError("No se pudo crear el fichero de instrucciones de la IA.", error));
    // Igual para glosario.md (misma carpeta que prompts.md); si falta, la IA simplemente trabaja sin glosario.
    await ensureDefaultGlossaryFile().catch((error) => logError("No se pudo crear el fichero de glosario de la IA.", error));
    const settings = await getSettings();
    nativeTheme.themeSource = settings.theme;
    registerIpc(() => mainWindow);
    watchSystemTheme(() => mainWindow);
    await createWindow();
    paintWindow(mainWindow, resolvedMode());
    scheduleDailyBackups();
    // Actualizaciones automáticas desde GitHub (ver update-service.ts): no bloquean ni hacen fallar el arranque.
    startUpdateScheduler(() => mainWindow);
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) void createWindow(); });
    startupCompleted = true;
  } catch (error) {
    // Si algo falla aquí, antes se tragaba en silencio y la app se
    // quedaba sin abrir ninguna ventana, sin ningún aviso. Ahora se ve
    // un cuadro de error de verdad, y además queda registrado en el log.
    console.log("ERROR durante el arranque:", error);
    const message = error instanceof Error ? `${error.message}\n\n${error.stack ?? ""}` : String(error);
    if (smokeMode) {
      try { fs.writeFileSync(path.join(app.getPath("userData"), "smoke-test-result.json"), JSON.stringify({ ok: false, startupError: message }, null, 2), "utf8"); } catch { /* sin disco */ }
      app.exit(1);
      return;
    }
    dialog.showErrorBox("Snipage X3 no ha podido arrancar", message);
    void logError("Fallo durante el arranque de la aplicación.", error);
    app.quit();
  }
});

// Red de seguridad adicional: si 10 segundos después de arrancar Electron
// el bloque de arriba ni siquiera ha terminado (ni por éxito ni por
// error) — es decir, se ha quedado colgado esperando algo que nunca
// resuelve — avisamos con un cuadro de diálogo en vez de quedarnos con
// el proceso vivo pero sin ninguna ventana ni ningún mensaje.
setTimeout(() => {
  if (!startupCompleted && !smokeMode && !isSecondInstance) {
    dialog.showErrorBox(
      "Snipage X3 se ha quedado colgado al arrancar",
      "Han pasado 10 segundos y el arranque no ha terminado ni ha fallado con un error. Mira la consola/terminal para ver el último 'PasoN' que se imprimió — ese es el punto exacto donde se ha quedado bloqueado."
    );
  }
}, 10000);

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("web-contents-created", (_, contents) => {
  contents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file:") && !url.startsWith("http://127.0.0.1")) event.preventDefault();
  });
  // Los enlaces de las notas (target=_blank) se abren en el navegador del sistema; nada se abre dentro de la app.
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
});
process.on("uncaughtException", (error) => { void logError("Excepción no controlada.", error); });
process.on("unhandledRejection", (error) => { void logError("Promesa rechazada sin gestionar.", error); });

