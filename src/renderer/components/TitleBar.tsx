import { useEffect, useState, type JSX, type MouseEvent } from "react";
import { Box, Divider, ListItemText, Menu, MenuItem, Typography } from "@mui/material";
import type { WindowAction } from "../../shared/appearance";

type Entry = { label: string; hint?: string; action?: WindowAction; run?: () => void } | "-";

/**
 * Barra superior propia: menú (Archivo, Edición, Ver, Ventana, Ayuda) pintado con el tema de la app.
 * Windows dibuja encima, a la derecha, solo los botones minimizar/maximizar/cerrar (titleBarOverlay).
 */
export function TitleBar({ onNew, onSettings, onBackup, onCheckUpdates }: {
  onNew: () => void; onSettings: () => void; onBackup: () => void; onCheckUpdates: () => void;
}): JSX.Element {
  const [open, setOpen] = useState<{ index: number; anchor: HTMLElement } | null>(null);
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    void window.snipage.window.isMaximized().then(setMaximized).catch(() => {});
    return window.snipage.window.onMaximizeChange(setMaximized);
  }, []);

    const menus: Array<{ label: string; items: Entry[] }> = [
    { label: "Archivo", items: [
      { label: "Nuevo snippet", hint: "Ctrl+N", run: onNew },
      { label: "Crear backup", run: onBackup },
      "-",
      { label: "Configuración", run: onSettings },
      "-",
      { label: "Salir", action: "close" }
    ] },
    { label: "Edición", items: [
      { label: "Deshacer", hint: "Ctrl+Z", action: "undo" },
      { label: "Rehacer", hint: "Ctrl+Y", action: "redo" },
      "-",
      { label: "Cortar", hint: "Ctrl+X", action: "cut" },
      { label: "Copiar", hint: "Ctrl+C", action: "copy" },
      { label: "Pegar", hint: "Ctrl+V", action: "paste" },
      { label: "Seleccionar todo", hint: "Ctrl+A", action: "selectAll" }
    ] },
    { label: "Ver", items: [
      { label: "Recargar", hint: "Ctrl+R", action: "reload" },
      { label: "Pantalla completa", hint: "F11", action: "fullscreen" },
      "-",
      { label: "Acercar", hint: "Ctrl++", action: "zoomIn" },
      { label: "Alejar", hint: "Ctrl+-", action: "zoomOut" },
      { label: "Tamaño normal", hint: "Ctrl+0", action: "zoomReset" },
      "-",
      { label: "Herramientas de desarrollo", hint: "Ctrl+Shift+I", action: "devtools" }
    ] },
    { label: "Ventana", items: [
      { label: "Minimizar", action: "minimize" },
      { label: maximized ? "Restaurar" : "Maximizar", action: "toggleMaximize" },
      { label: "Cerrar", action: "close" }
    ] },
    { label: "Ayuda", items: [
      { label: "Buscar actualizaciones", run: onCheckUpdates },
      { label: "Abrir carpeta de datos", action: "openDataFolder" },
      "-",
      { label: "Acerca de Snipage X3", action: "about" }
    ] }
  ];
  const current = open ? menus[open.index] : null;

  return <Box className="titlebar" component="header">
    <Box className="titlebar-menus" role="menubar">
      {menus.map((menu, index) => (
        <Box
          key={menu.label} component="button" type="button" role="menuitem" className="titlebar-menu"
          aria-haspopup="true" aria-expanded={open?.index === index}
          data-open={open?.index === index || undefined}
          onClick={(event: MouseEvent<HTMLElement>) => setOpen(open?.index === index ? null : { index, anchor: event.currentTarget })}
          onMouseEnter={(event: MouseEvent<HTMLElement>) => { if (open && open.index !== index) setOpen({ index, anchor: event.currentTarget }); }}
        >{menu.label}</Box>
      ))}
    </Box>
    <Menu
      anchorEl={open?.anchor} open={Boolean(open)} onClose={() => setOpen(null)}
      slotProps={{ list: { dense: true, sx: { minWidth: 230 } } }} disableAutoFocusItem={false}
    >
      {current?.items.map((entry, i) => entry === "-"
        ? <Divider key={`d${i}`} />
        : <MenuItem key={entry.label} onClick={() => { setOpen(null); if (entry.run) entry.run(); else if (entry.action) void window.snipage.window.action(entry.action); }}>
            <ListItemText primary={entry.label} />
            {entry.hint ? <Typography variant="caption" color="text.secondary" sx={{ ml: 3 }}>{entry.hint}</Typography> : null}
          </MenuItem>)}
    </Menu>
  </Box>;
}
