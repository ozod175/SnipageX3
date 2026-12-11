import { app, BrowserWindow, nativeTheme, shell, dialog } from "electron";
import {
  CHROME_COLORS, TITLEBAR_HEIGHT, WINDOW_ACTIONS,
  type ResolvedMode, type ThemeChoice, type WindowAction
} from "../../shared/appearance";

export function resolvedMode(): ResolvedMode {
  return nativeTheme.shouldUseDarkColors ? "dark" : "light";
}

/** Colores iniciales de la ventana (nativeTheme.themeSource ya debe estar fijado). */
export function initialWindowColors(): { backgroundColor: string; overlay: Electron.TitleBarOverlayOptions } {
  return { backgroundColor: CHROME_COLORS[resolvedMode()].canvas, overlay: overlayFor(resolvedMode()) };
}

function overlayFor(mode: ResolvedMode): Electron.TitleBarOverlayOptions {
  const c = CHROME_COLORS[mode];
  return { color: c.chrome, symbolColor: c.symbol, height: TITLEBAR_HEIGHT };
}

/** Pinta la parte nativa de la ventana (fondo y botones de ventana) con los colores del modo dado. */
export function paintWindow(win: BrowserWindow | null, mode: ResolvedMode): void {
  if (!win || win.isDestroyed()) return;
  win.setBackgroundColor(CHROME_COLORS[mode].canvas);
  // setTitleBarOverlay solo existe con titleBarStyle "hidden" en Windows/Linux.
  if (process.platform !== "darwin") {
    try { win.setTitleBarOverlay(overlayFor(mode)); } catch { /* ventana sin overlay */ }
  }
}

/** Cambia el tema nativo (barra de título, menús, prefers-color-scheme) y repinta la ventana. */
export function applyTheme(win: BrowserWindow | null, theme: ThemeChoice): ResolvedMode {
  if (theme !== "dark" && theme !== "light" && theme !== "system") throw new Error("Tema no válido.");
  nativeTheme.themeSource = theme;
  const mode = resolvedMode();
  paintWindow(win, mode);
  return mode;
}

/** Con tema «Sistema», repinta y avisa a la interfaz cuando Windows cambia entre claro y oscuro. */
export function watchSystemTheme(getWindow: () => BrowserWindow | null): void {
  nativeTheme.on("updated", () => {
    const win = getWindow();
    const mode = resolvedMode();
    paintWindow(win, mode);
    if (win && !win.isDestroyed()) win.webContents.send("appearance:system", mode);
  });
}

/** Avisa a la interfaz de maximizar/restaurar (para el icono del menú Ventana). */
export function watchMaximize(win: BrowserWindow): void {
  const send = () => { if (!win.isDestroyed()) win.webContents.send("window:maximized", win.isMaximized()); };
  win.on("maximize", send);
  win.on("unmaximize", send);
}

export async function runWindowAction(win: BrowserWindow | null, action: WindowAction): Promise<void> {
  if (!WINDOW_ACTIONS.includes(action)) throw new Error("Acción de ventana no válida.");
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  switch (action) {
    case "undo": wc.undo(); break;
    case "redo": wc.redo(); break;
    case "cut": wc.cut(); break;
    case "copy": wc.copy(); break;
    case "paste": wc.paste(); break;
    case "selectAll": wc.selectAll(); break;
    case "reload": wc.reload(); break;
    case "fullscreen": win.setFullScreen(!win.isFullScreen()); break;
    case "zoomIn": wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 3)); break;
    case "zoomOut": wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3)); break;
    case "zoomReset": wc.setZoomLevel(0); break;
    case "devtools": wc.toggleDevTools(); break;
    case "minimize": win.minimize(); break;
    case "toggleMaximize": if (win.isMaximized()) win.unmaximize(); else win.maximize(); break;
    case "close": win.close(); break;
    case "openDataFolder": await shell.openPath(app.getPath("userData")); break;
    case "about":
      await dialog.showMessageBox(win, {
        type: "info", title: "Acerca de Snipage X3", message: `Snipage X3 ${app.getVersion()}`,
        detail: "Base de conocimiento local para desarrollo Sage X3.", buttons: ["Cerrar"]
      });
      break;
  }
}
