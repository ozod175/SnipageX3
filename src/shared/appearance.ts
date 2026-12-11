/**
 * Colores del "marco" de la ventana (barra de título, menú, botones de ventana y fondo del
 * redimensionado). Única fuente de verdad: la usan el proceso principal (Electron) y el tema de MUI.
 */
export type ResolvedMode = "dark" | "light";
export type ThemeChoice = "dark" | "light" | "system";

export const CHROME_COLORS: Record<ResolvedMode, { chrome: string; canvas: string; symbol: string }> = {
  dark: { chrome: "#0D1216", canvas: "#12181D", symbol: "#C9D3DC" },
  light: { chrome: "#E9EEEC", canvas: "#F4F6F5", symbol: "#2B3630" }
};

export const TITLEBAR_HEIGHT = 40;

/** Acciones de la ventana que puede pedir la barra de menú propia (lista cerrada). */
export type WindowAction =
  | "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll"
  | "reload" | "fullscreen" | "zoomIn" | "zoomOut" | "zoomReset" | "devtools"
  | "minimize" | "toggleMaximize" | "close" | "openDataFolder" | "about";

export const WINDOW_ACTIONS: readonly WindowAction[] = [
  "undo", "redo", "cut", "copy", "paste", "selectAll", "reload", "fullscreen", "zoomIn", "zoomOut", "zoomReset",
  "devtools", "minimize", "toggleMaximize", "close", "openDataFolder", "about"
];
