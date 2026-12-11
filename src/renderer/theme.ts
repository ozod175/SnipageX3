import { CHROME_COLORS } from "../shared/appearance";
import { createTheme, type PaletteMode, type Theme } from "@mui/material";

/**
 * Design tokens — Snipage X3
 * ---------------------------------------------------------------
 * Signature idea: a muted "sage" green (a nod to Sage X3 itself) as the
 * one accent that carries the brand, set against a cool graphite-ink
 * canvas — instead of the generic violet-to-blue SaaS gradient the app
 * started with. Everything else (surfaces, text, semantic colors) is
 * built to stay quiet around that one signature color.
 */
const accent = {
  sage: "#7FA88F",
  sageDark: "#5E8A70",
  sageLight: "#A9C9B7",
  lavender: "#9B8AC4",
  amber: "#E3A548",
  coral: "#E2685C",
  sky: "#6FA0D6",
  emerald: "#4FBE8E"
} as const;

const surfaces = {
  dark: {
    canvas: "#12181D",
    sunken: "#0D1216",
    raised: "#1B2228",
    overlay: "#212A32",
    hairline: "rgba(233,238,242,0.09)",
    textPrimary: "#EDF1F5",
    textSecondary: "#98A5B1",
    textDisabled: "#5B646C"
  },
  light: {
    canvas: "#F4F6F5",
    sunken: "#E9EEEC",
    raised: "#FFFFFF",
    overlay: "#FFFFFF",
    hairline: "rgba(20,30,25,0.11)",
    textPrimary: "#151B17",
    textSecondary: "#4E5A53",
    textDisabled: "#8B948E"
  }
} as const;

export const fontUiStack = '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
export const fontMonoStack = '"Cascadia Code", "Cascadia Mono", Consolas, "JetBrains Mono", "Fira Code", monospace';

export function buildTheme(mode: PaletteMode): Theme {
  const surface = mode === "dark" ? surfaces.dark : surfaces.light;

  return createTheme({
    palette: {
      mode,
      background: { default: surface.canvas, paper: surface.raised },
      text: { primary: surface.textPrimary, secondary: surface.textSecondary, disabled: surface.textDisabled },
      divider: surface.hairline,
      primary: { main: accent.sage, dark: accent.sageDark, light: accent.sageLight, contrastText: "#0D1310" },
      secondary: { main: accent.lavender, contrastText: "#15111F" },
      warning: { main: accent.amber, contrastText: "#231703" },
      error: { main: accent.coral },
      success: { main: accent.emerald, contrastText: "#04150D" },
      info: { main: accent.sky, contrastText: "#031424" }
    },
    shape: { borderRadius: 8 },
    typography: {
      fontFamily: fontUiStack,
      h4: { fontWeight: 700, letterSpacing: "-0.02em" },
      h5: { fontWeight: 700, letterSpacing: "-0.01em" },
      h6: { fontWeight: 650 },
      subtitle2: { fontWeight: 650 },
      button: { fontWeight: 600, textTransform: "none" }
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          // Tokens para styles.css (así el CSS propio también sigue el tema claro/oscuro).
          ":root": {
            "--snx-chrome": CHROME_COLORS[mode].chrome,
            "--snx-canvas": surface.canvas,
            "--snx-raised": surface.raised,
            "--snx-hairline": surface.hairline,
            "--snx-hairline-strong": mode === "dark" ? "rgba(233,238,242,0.16)" : "rgba(20,30,25,0.20)",
            "--snx-text-muted": surface.textSecondary,
            "--snx-accent": mode === "dark" ? accent.sage : accent.sageDark,
            "--snx-accent-soft": mode === "dark" ? "rgba(127,168,143,0.16)" : "rgba(94,138,112,0.12)",
            "--snx-code-bg": mode === "dark" ? "rgba(0,0,0,0.22)" : "rgba(20,30,25,0.04)",
            "--snx-diff-add-bg": mode === "dark" ? "rgba(79,190,142,0.16)" : "rgba(79,190,142,0.18)",
            "--snx-diff-add-fg": mode === "dark" ? "#bdeed7" : "#0F5C3A",
            "--snx-diff-del-bg": mode === "dark" ? "rgba(226,104,92,0.16)" : "rgba(226,104,92,0.16)",
            "--snx-diff-del-fg": mode === "dark" ? "#f7d3ce" : "#8A2A20"
          },
          html: { colorScheme: mode },
          body: { backgroundColor: CHROME_COLORS[mode].canvas },
          "*:focus-visible": { outline: `2px solid ${accent.sage}`, outlineOffset: "2px" },
          "::selection": { backgroundColor: `${accent.sage}4D` },
          "::-webkit-scrollbar": { width: "11px", height: "11px" },
          "::-webkit-scrollbar-track": { background: "transparent" },
          "::-webkit-scrollbar-thumb": {
            backgroundColor: mode === "dark" ? "rgba(233,238,242,0.16)" : "rgba(20,30,25,0.22)",
            borderRadius: "999px",
            border: "3px solid transparent",
            backgroundClip: "content-box"
          },
          "::-webkit-scrollbar-thumb:hover": {
            backgroundColor: mode === "dark" ? "rgba(233,238,242,0.28)" : "rgba(20,30,25,0.34)"
          }
        }
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: "none" },
          outlined: { borderColor: surface.hairline }
        }
      },
      MuiAppBar: {
        styleOverrides: { root: { backgroundImage: "none" } }
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: { root: { borderRadius: 6 } }
      },
      MuiDialog: {
        styleOverrides: { paper: { borderRadius: 12, border: `1px solid ${surface.hairline}` } }
      },
      MuiMenu: {
        styleOverrides: { paper: { borderRadius: 8, border: `1px solid ${surface.hairline}`, boxShadow: mode === "dark" ? "0 8px 24px rgba(0,0,0,0.5)" : "0 8px 24px rgba(20,30,25,0.14)" } }
      },
      MuiTooltip: {
        styleOverrides: { tooltip: { fontSize: 12, borderRadius: 6 } }
      },
      MuiChip: {
        styleOverrides: { root: { borderRadius: 6, fontWeight: 550 } }
      },
      MuiTableCell: {
        styleOverrides: { root: { borderColor: surface.hairline } }
      },
      MuiDivider: {
        styleOverrides: { root: { borderColor: surface.hairline } }
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            position: "relative",
            "&.Mui-selected::before": { content: '""', position: "absolute", left: 0, top: 8, bottom: 8, width: 3, borderRadius: 3, backgroundColor: mode === "dark" ? accent.sage : accent.sageDark },
            "&.Mui-selected": {
              backgroundColor: mode === "dark" ? "rgba(127,168,143,0.16)" : "rgba(94,138,112,0.12)",
              color: mode === "dark" ? accent.sageLight : accent.sageDark,
              "& .MuiListItemIcon-root": { color: mode === "dark" ? accent.sageLight : accent.sageDark }
            },
            "&.Mui-selected:hover": {
              backgroundColor: mode === "dark" ? "rgba(127,168,143,0.22)" : "rgba(94,138,112,0.18)"
            }
          }
        }
      }
    }
  });
}

export const surfaceTokens = surfaces;
export const accentTokens = accent;
