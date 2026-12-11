import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import {
  Add, Archive, AutoAwesome, Backup, Business, Code, DeleteOutline, Description, Folder, Home,
  Label, MenuBook, MoreVert, Restore, Search, Settings as SettingsIcon, Star,
  UploadFile
} from "@mui/icons-material";
import {
  Alert, AppBar, Box, Button, Chip, CircularProgress, CssBaseline, Divider, Drawer, IconButton,
  InputAdornment, List, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem,
  Paper, Snackbar, TextField, ThemeProvider, ToggleButton, ToggleButtonGroup, Toolbar, Tooltip, Typography, useMediaQuery
} from "@mui/material";
import type { AppSettings, ConexionDto, ModuleDto, NavigationView, NewContentPreset, SnippetDetail, SnippetKind, SnippetSearch, SnippetSummary, TagDto } from "../shared/types";
import { ClientesPanel } from "./components/ClientesPanel";
import { ConexionDetail } from "./components/ConexionDetail";
import { Dashboard } from "./components/Dashboard";
import { ModuleGroupsView } from "./components/ModuleGroupsView";
import { SnippetEditor } from "./components/SnippetEditor";
import { SnippetList } from "./components/SnippetList";
import { SnippetPreview, type SnippetTrailItem } from "./components/SnippetPreview";
import { SettingsPanel } from "./components/SettingsPanel";
import { ConfirmProvider } from "./hooks/useConfirm";
import { useUpdateState } from "./hooks/useUpdateState";
import { TitleBar } from "./components/TitleBar";
import { TaxonomyPanel } from "./components/TaxonomyPanel";
import { accentTokens, buildTheme } from "./theme";
/* AÑADIDO POR OZK */
import snipageLogo from "./assets/logo.jpeg";
/* AÑADIDO POR OZK */
const navigation: Array<{ view: NavigationView; label: string; icon: JSX.Element }> = [
  { view: "dashboard", label: "Dashboard", icon: <Home /> },
  { view: "all", label: "Snippets y notas", icon: <Code /> },
  { view: "favorites", label: "Favoritos", icon: <Star /> },
  { view: "recent", label: "Recientes", icon: <MenuBook /> },
  { view: "clientes", label: "Clientes", icon: <Business /> },
  { view: "modules", label: "Módulos", icon: <Folder /> },
  { view: "tags", label: "Etiquetas", icon: <Label /> },
  { view: "settings", label: "Configuración", icon: <SettingsIcon /> },
  { view: "trash", label: "Papelera", icon: <DeleteOutline /> }
];

export function App(): JSX.Element {
  return (
    <ConfirmProvider>
      <AppShell />
    </ConfirmProvider>
  );
}

function AppShell(): JSX.Element {
  const [view, setView] = useState<NavigationView>("dashboard");
  const [modules, setModules] = useState<ModuleDto[]>([]);
  const [tags, setTags] = useState<TagDto[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [selected, setSelected] = useState<SnippetDetail | null>(null);
  const [creating, setCreating] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [message, setMessage] = useState<string>("");
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [newKind, setNewKind] = useState<SnippetKind>("snippet");
  const [presetForNew, setPresetForNew] = useState<NewContentPreset | null>(null);
  const [lastClienteId, setLastClienteId] = useState<string | undefined>(undefined);
  const [initialClienteId, setInitialClienteId] = useState<string | undefined>(undefined);
  const [startupApplied, setStartupApplied] = useState(false);
  // Camino de navegación entre snippets relacionados (para poder volver al original).
  const [trail, setTrail] = useState<SnippetTrailItem[]>([]);
  // Orden personalizado del menú lateral (arrastrando) y estado del arrastre.
  const [navOrder, setNavOrder] = useState<NavigationView[]>([]);
  const [dragView, setDragView] = useState<NavigationView | null>(null);
  const [overView, setOverView] = useState<NavigationView | null>(null);
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  // Vista previa del tema mientras se está en Configuración (antes de pulsar Guardar).
  const [themePreview, setThemePreview] = useState<AppSettings["theme"] | null>(null);
  // Actualizaciones automáticas: aviso cuando hay una versión descargada y lista para instalar.
  const updateState = useUpdateState();
  const [dismissedUpdate, setDismissedUpdate] = useState<string | null>(null);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const installUpdate = () => {
    setInstallingUpdate(true);
    window.snipage.updates.install().catch((error: unknown) => {
      setInstallingUpdate(false);
      setMessage(error instanceof Error ? error.message : "No se pudo instalar la actualización.");
    });
  };
  const activeTheme = themePreview ?? settings?.theme;
  const mode = activeTheme === "light" ? "light" : activeTheme === "system" ? (prefersDark ? "dark" : "light") : "dark";
  const theme = useMemo(() => buildTheme(mode), [mode]);

  // Mantiene sincronizada la ventana nativa (barra de título, bordes, prefers-color-scheme) con el tema:
  // antes solo se fijaba al arrancar, por eso al cambiarlo quedaban claros el menú y los bordes.
  useEffect(() => {
    if (!activeTheme) return;
    void window.snipage.appearance.apply(activeTheme).catch(() => {});
  }, [activeTheme]);

  const reloadTaxonomy = useCallback(async () => {
    const [nextModules, nextTags] = await Promise.all([window.snipage.modules.list(), window.snipage.tags.list()]);
    setModules(nextModules);
    setTags(nextTags);
  }, []);

  const showError = (error: unknown) => setMessage(error instanceof Error ? error.message : "Se produjo un error inesperado.");
  const openSnippet = async (id: string, nextTrail: SnippetTrailItem[] = []) => {
    try { const detail = await window.snipage.snippets.get(id); setSelected(detail); setTrail(nextTrail); setCreating(false); if (detail?.cliente?.id) setLastClienteId(detail.cliente.id); }
    catch (error) { showError(error); }
  };
  // Abrir un snippet relacionado: se apila el actual para poder volver. Si el relacionado es justo el anterior, equivale a "Volver".
  const openRelated = (id: string) => {
    const last = trail[trail.length - 1];
    if (last && last.id === id) { void openSnippet(id, trail.slice(0, -1)); return; }
    const next = selected && selected.id !== id ? [...trail, { id: selected.id, title: selected.title }] : trail;
    void openSnippet(id, next);
  };
  const backTrail = () => { const last = trail[trail.length - 1]; if (last) void openSnippet(last.id, trail.slice(0, -1)); };
  const jumpTrail = (index: number) => { const target = trail[index]; if (target) void openSnippet(target.id, trail.slice(0, index)); };
  const navProps = { trail, onOpenRelated: openRelated, onBackTrail: backTrail, onJumpTrail: jumpTrail };

  // Menú lateral: se aplica el orden guardado; lo que falte (vistas nuevas) va al final.
  const orderedNav = useMemo(() => {
    const known = navigation.map((item) => item.view);
    const saved = navOrder.filter((value, index) => known.includes(value) && navOrder.indexOf(value) === index);
    return [...saved, ...known.filter((value) => !saved.includes(value))].map((value) => navigation.find((item) => item.view === value)!);
  }, [navOrder]);
  const moveNav = (from: NavigationView, to: NavigationView) => {
    const list = orderedNav.map((item) => item.view);
    list.splice(list.indexOf(from), 1);
    list.splice(list.indexOf(to) + (orderedNav.findIndex((item) => item.view === from) < orderedNav.findIndex((item) => item.view === to) ? 1 : 0), 0, from);
    setNavOrder(list);
    void window.snipage.layout.save({ navOrder: list }).catch(() => {});
  };
  useEffect(() => { void window.snipage.layout.get().then((layout) => { if (layout.navOrder) setNavOrder(layout.navOrder); }).catch(() => {}); }, []);

  // Al arrancar: aplica "Al iniciar" de Configuración (Dashboard / Último
  // cliente / Última ubicación) una sola vez, después de cargar los ajustes.
  useEffect(() => {
    void Promise.all([reloadTaxonomy(), window.snipage.settings.get()]).then(([, nextSettings]) => setSettings(nextSettings)).catch(showError);
  }, [reloadTaxonomy]);

  useEffect(() => {
    if (!settings || startupApplied) return;
    setStartupApplied(true);
    if (settings.startupBehavior === "dashboard") return;
    void window.snipage.state.get().then((state) => {
      if (!state) return;
      if (settings.startupBehavior === "lastClient") {
        if (state.clienteId) { setView("clientes"); setInitialClienteId(state.clienteId); setLastClienteId(state.clienteId); }
      } else if (settings.startupBehavior === "lastLocation") {
        if (state.view) setView(state.view);
        if (state.clienteId) { setInitialClienteId(state.clienteId); setLastClienteId(state.clienteId); }
        if (state.snippetId) void openSnippet(state.snippetId);
      }
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, startupApplied]);

  // Recuerda dónde estabas (para "Última ubicación" / "Último cliente"),
  // con un pequeño debounce para no escribir en cada render.
  useEffect(() => {
    if (!startupApplied) return;
    const timer = setTimeout(() => {
      void window.snipage.state.save({ view, clienteId: lastClienteId, snippetId: selected?.id }).catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
  }, [view, lastClienteId, selected?.id, startupApplied]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "n") { event.preventDefault(); createSnippet(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const refreshAll = () => { setRefresh((value) => value + 1); void reloadTaxonomy(); };
  const createSnippet = (preset?: NewContentPreset, kind?: SnippetKind) => {
    setSelected(null);
    setNewKind(kind ?? preset?.kind ?? "snippet");
    setPresetForNew(preset ?? null);
    setCreating(true);
    if (!["all", "favorites", "recent", "trash", "clientes", "modules"].includes(view)) setView("all");
  };
  const isWorkspace = ["all", "favorites", "recent", "trash"].includes(view);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box className="app-shell">
      <TitleBar
        onNew={() => createSnippet()}
        onSettings={() => { setView("settings"); setCreating(false); setSelected(null); setTrail([]); }}
        onBackup={() => { void window.snipage.backups.create().then(() => setMessage("Backup creado.")).catch(showError); }}
        onCheckUpdates={() => { setView("settings"); setCreating(false); setSelected(null); setTrail([]); void window.snipage.updates.check().catch(showError); }}
      />
      <Box className="app-layout">
      <Box component="nav" className="sidebar">
        <Box className="side-brand">
		<Box component="img" src={snipageLogo} className="side-brand-mark" alt="Snipage X3"/><Box className="side-brand-text"><Typography fontWeight={700}>Snipage X3</Typography><Typography variant="caption" color="text.secondary">Knowledge base local</Typography></Box></Box>
		<Divider />
        <List dense sx={{ px: 1, pt: 1 }}>
          {orderedNav.map((item) => {
            const fromIndex = dragView ? orderedNav.findIndex((entry) => entry.view === dragView) : -1;
            const toIndex = orderedNav.findIndex((entry) => entry.view === item.view);
            const dropHere = Boolean(dragView) && overView === item.view && dragView !== item.view;
            return <ListItemButton
              key={item.view}
              draggable
              title="Arrastra para cambiar el orden"
              selected={view === item.view}
              onClick={() => { setView(item.view); setCreating(false); setSelected(null); setTrail([]); }}
              onDragStart={(event) => { setDragView(item.view); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.view); }}
              onDragOver={(event) => { if (!dragView) return; event.preventDefault(); event.dataTransfer.dropEffect = "move"; if (overView !== item.view) setOverView(item.view); }}
              onDrop={(event) => { event.preventDefault(); if (dragView && dragView !== item.view) moveNav(dragView, item.view); setDragView(null); setOverView(null); }}
              onDragEnd={() => { setDragView(null); setOverView(null); }}
              sx={{ borderRadius: 1.5, mb: .5, opacity: dragView === item.view ? .4 : 1, boxShadow: dropHere ? (fromIndex > toIndex ? `inset 0 2px 0 0 ${accentTokens.sage}` : `inset 0 -2px 0 0 ${accentTokens.sage}`) : "none" }}
            ><ListItemIcon sx={{ minWidth: 38 }}>{item.icon}</ListItemIcon><ListItemText className="side-label" primary={item.label} /></ListItemButton>;
          })}
        </List>
        <Box sx={{ px: 2, mt: 1 }}><Button fullWidth variant="contained" startIcon={<Add />} onClick={() => createSnippet()}>Nuevo snippet</Button></Box>
        <Box className="sidebar-footer">Local · SQLite</Box>
      </Box>
      <Box className="content">
        <AppBar position="static" color="transparent" elevation={0} className="topbar">
          <Toolbar disableGutters sx={{ width: "100%", minHeight: "64px !important", gap: 1.5 }}>
            <Typography variant="h6" sx={{ flex: 1, fontWeight: 650 }}>{navigation.find((item) => item.view === view)?.label}</Typography>
            <Button variant="outlined" startIcon={<Add />} onClick={() => createSnippet()}>Nuevo</Button>
            <IconButton onClick={(event) => setAnchor(event.currentTarget)}><MoreVert /></IconButton>
            <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}><MenuItem onClick={() => { setAnchor(null); setView("settings"); }}><ListItemIcon><SettingsIcon fontSize="small" /></ListItemIcon>Configuración</MenuItem><MenuItem onClick={() => { setAnchor(null); void window.snipage.backups.create().then(() => setMessage("Backup creado.")).catch(showError); }}><ListItemIcon><Backup fontSize="small" /></ListItemIcon>Crear backup</MenuItem></Menu>
          </Toolbar>
        </AppBar>
        {isWorkspace ? <Workspace view={view} modules={modules} tags={tags} selected={selected} creating={creating} presetForNew={presetForNew} newKind={newKind} refresh={refresh} {...navProps} onOpen={openSnippet} onCreate={createSnippet} onSaved={(snippet) => { setSelected(snippet); setCreating(false); refreshAll(); }} onCancel={() => setCreating(false)} onRefresh={refreshAll} onMessage={setMessage} /> : null}
        {view === "dashboard" ? <Box className="main-scroll"><Dashboard refresh={refresh} onOpen={(id) => { setView("all"); void openSnippet(id); }} onNavigate={setView} /></Box> : null}
        {view === "clientes" ? <ClientesWorkspace modules={modules} tags={tags} selected={selected} creating={creating} presetForNew={presetForNew} newKind={newKind} refresh={refresh} {...navProps} initialClienteId={initialClienteId} onExpandCliente={(id) => setLastClienteId(id ?? undefined)} onOpen={openSnippet} onCreate={createSnippet} onSaved={(snippet) => { setSelected(snippet); setCreating(false); refreshAll(); }} onCancel={() => setCreating(false)} onRefresh={refreshAll} onMessage={setMessage} /> : null}
        {view === "modules" ? <ModulesView modules={modules} tags={tags} selected={selected} creating={creating} presetForNew={presetForNew} newKind={newKind} refresh={refresh} {...navProps} onOpen={openSnippet} onCreate={createSnippet} onSaved={(snippet) => { setSelected(snippet); setCreating(false); refreshAll(); }} onCancel={() => setCreating(false)} onRefresh={refreshAll} onChangeTaxonomy={reloadTaxonomy} onMessage={setMessage} /> : null}
        {view === "tags" ? <Box className="main-scroll"><TaxonomyPanel type="tag" data={tags} onChange={reloadTaxonomy} onMessage={setMessage} /></Box> : null}
        {view === "settings" && settings ? <Box className="main-scroll"><SettingsPanel initial={settings} updateState={updateState} onInstallUpdate={installUpdate} onThemePreview={setThemePreview} onSaved={(value) => { setSettings(value); setThemePreview(null); setMessage("Configuración guardada."); }} onMessage={setMessage} /></Box> : null}
      </Box>
      <Snackbar open={Boolean(message)} autoHideDuration={4500} onClose={() => setMessage("")}><Alert severity="info" variant="filled" onClose={() => setMessage("")}>{message}</Alert></Snackbar>
      <Snackbar
        open={updateState?.phase === "downloaded" && dismissedUpdate !== updateState.availableVersion}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      >
        <Alert
          severity="success" variant="filled"
          action={<>
            <Button color="inherit" size="small" disabled={installingUpdate} onClick={installUpdate}>{installingUpdate ? "Instalando…" : "Reiniciar e instalar"}</Button>
            <Button color="inherit" size="small" disabled={installingUpdate} onClick={() => setDismissedUpdate(updateState?.availableVersion ?? null)}>Más tarde</Button>
          </>}
        >
          Snipage X3 {updateState?.availableVersion} está lista. Se instalará sola al cerrar la aplicación.
        </Alert>
      </Snackbar>
      </Box>
      </Box>
    </ThemeProvider>
  );
}

interface WorkspaceProps {
  view?: NavigationView;
  modules: ModuleDto[];
  tags: TagDto[];
  selected: SnippetDetail | null;
  creating: boolean;
  presetForNew: NewContentPreset | null;
  newKind: SnippetKind;
  refresh: number;
  trail: SnippetTrailItem[];
  onOpenRelated: (id: string) => void;
  onBackTrail: () => void;
  onJumpTrail: (index: number) => void;
  onOpen: (id: string) => void;
  onCreate: (preset?: NewContentPreset, kind?: SnippetKind) => void;
  onSaved: (snippet: SnippetDetail) => void;
  onCancel: () => void;
  onRefresh: () => void;
  onMessage: (message: string) => void;
}

function Workspace(props: WorkspaceProps): JSX.Element {
  const search = useMemo<SnippetSearch>(() => ({ favorite: props.view === "favorites" || undefined, recent: props.view === "recent" || undefined, deleted: props.view === "trash" }), [props.view]);
  const [editing, setEditing] = useState(props.creating);
  useEffect(() => { if (props.creating) setEditing(true); }, [props.creating]);
  const open = (id: string) => { setEditing(false); props.onOpen(id); };
  const save = (snippet: SnippetDetail) => { setEditing(false); props.onSaved(snippet); };
  const cancel = () => { setEditing(false); props.onCancel(); };
  return <Box className={editing ? "workspace workspace-fullscreen" : "workspace"}>
    {!editing ? <Box className="workspace-left workspace-left-list"><SnippetList key={`${props.view}-${props.refresh}`} baseSearch={search} onOpen={open} onNew={() => { setEditing(true); props.onCreate(); }} selectedId={props.selected?.id} onMessage={props.onMessage} /></Box> : null}
    <Box className="workspace-right">{editing ? <SnippetEditor key={props.creating ? "new" : props.selected?.id} modules={props.modules} tags={props.tags} initial={props.creating ? null : props.selected} presetClienteId={props.creating ? props.presetForNew?.clienteId : undefined} presetModuleId={props.creating ? props.presetForNew?.moduleId : undefined} presetKind={props.creating ? props.newKind : undefined} onSaved={save} onCancel={cancel} onMessage={props.onMessage} /> : props.selected ? <SnippetPreview snippet={props.selected} onEdit={() => setEditing(true)} onUpdated={save} onRefresh={props.onRefresh} onOpenRelated={props.onOpenRelated} trail={props.trail} onBackTrail={props.onBackTrail} onJumpTrail={props.onJumpTrail} onMessage={props.onMessage} /> : <Box className="empty-state"><Description sx={{ fontSize: 42, mb: 1 }} /><Typography variant="h6">Selecciona un snippet o una nota</Typography><Typography variant="body2">O crea uno nuevo para empezar a construir tu base de conocimiento.</Typography></Box>}</Box>
  </Box>;
}

function ClientesWorkspace(props: WorkspaceProps & { initialClienteId?: string; onExpandCliente?: (clienteId: string | null) => void }): JSX.Element {
  const [editing, setEditing] = useState(props.creating);
  const [selectedConexion, setSelectedConexion] = useState<ConexionDto | null>(null);
  useEffect(() => { if (props.creating) { setEditing(true); setSelectedConexion(null); } }, [props.creating]);
  const open = (id: string) => { setEditing(false); setSelectedConexion(null); props.onOpen(id); };
  const selectConexion = (conexion: ConexionDto) => { setEditing(false); setSelectedConexion(conexion); };
  const save = (snippet: SnippetDetail) => { setEditing(false); props.onSaved(snippet); };
  const cancel = () => { setEditing(false); props.onCancel(); };
  return <Box className={editing ? "workspace workspace-clientes workspace-fullscreen" : "workspace workspace-clientes"}>
    {!editing ? <Box className="workspace-left"><ClientesPanel key={props.refresh} selectedSnippetId={props.selected?.id} selectedConexionId={selectedConexion?.id} initialClienteId={props.initialClienteId} onExpandCliente={props.onExpandCliente} onOpenSnippet={open} onSelectConexion={selectConexion} onNewSnippet={(preset) => { setEditing(true); props.onCreate(preset); }} onMessage={props.onMessage} /></Box> : null}
    <Box className="workspace-right">{editing ? <SnippetEditor key={props.creating ? "new" : props.selected?.id} modules={props.modules} tags={props.tags} initial={props.creating ? null : props.selected} presetClienteId={props.creating ? props.presetForNew?.clienteId : undefined} presetModuleId={props.creating ? props.presetForNew?.moduleId : undefined} presetKind={props.creating ? props.newKind : undefined} onSaved={save} onCancel={cancel} onMessage={props.onMessage} /> : selectedConexion ? <ConexionDetail conexion={selectedConexion} onMessage={props.onMessage} /> : props.selected ? <SnippetPreview snippet={props.selected} onEdit={() => setEditing(true)} onUpdated={save} onRefresh={props.onRefresh} onOpenRelated={props.onOpenRelated} trail={props.trail} onBackTrail={props.onBackTrail} onJumpTrail={props.onJumpTrail} onMessage={props.onMessage} /> : <Box className="empty-state"><Description sx={{ fontSize: 42, mb: 1 }} /><Typography variant="h6">Selecciona un snippet, una nota o una conexión</Typography><Typography variant="body2">O elige un cliente y un módulo del árbol para crear contenido nuevo.</Typography></Box>}</Box>
  </Box>;
}

function ModulesView(props: WorkspaceProps & { onChangeTaxonomy: () => void | Promise<void> }): JSX.Element {
  const [mode, setMode] = useState<"cliente" | "modulo">("cliente");
  const [editing, setEditing] = useState(props.creating);
  useEffect(() => { if (props.creating) setEditing(true); }, [props.creating]);
  const open = (id: string) => { setEditing(false); props.onOpen(id); };
  const save = (snippet: SnippetDetail) => { setEditing(false); props.onSaved(snippet); };
  const cancel = () => { setEditing(false); props.onCancel(); };

  //const toggle = <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, value) => value && setMode(value)} sx={{ mb: 2 }}>
    //<ToggleButton value="cliente">Por cliente</ToggleButton>
    //<ToggleButton value="modulo">Por módulo</ToggleButton>
  //</ToggleButtonGroup>;

  //if (mode === "cliente") {
    //return <Box className="main-scroll"><Box sx={{ maxWidth: 900 }}>{toggle}<TaxonomyPanel type="module" data={props.modules} onChange={props.onChangeTaxonomy} onMessage={props.onMessage} /></Box></Box>;
  //}

  return <Box className={editing ? "workspace workspace-fullscreen" : "workspace"}>
    {!editing ? <Box className="workspace-left"><ModuleGroupsView key={props.refresh} selectedSnippetId={props.selected?.id} onOpenSnippet={open} onNewSnippet={(preset) => { setEditing(true); props.onCreate(preset); }} onChanged={props.onChangeTaxonomy} onMessage={props.onMessage} /></Box> : null}
    <Box className="workspace-right">{editing ? <SnippetEditor key={props.creating ? "new" : props.selected?.id} modules={props.modules} tags={props.tags} initial={props.creating ? null : props.selected} presetClienteId={props.creating ? props.presetForNew?.clienteId : undefined} presetModuleId={props.creating ? props.presetForNew?.moduleId : undefined} presetKind={props.creating ? props.newKind : undefined} onSaved={save} onCancel={cancel} onMessage={props.onMessage} /> : props.selected ? <SnippetPreview snippet={props.selected} onEdit={() => setEditing(true)} onUpdated={save} onRefresh={props.onRefresh} onOpenRelated={props.onOpenRelated} trail={props.trail} onBackTrail={props.onBackTrail} onJumpTrail={props.onJumpTrail} onMessage={props.onMessage} /> : <Box className="empty-state"><Description sx={{ fontSize: 42, mb: 1 }} /><Typography variant="h6">Selecciona un snippet</Typography></Box>}</Box>
  </Box>;
}

