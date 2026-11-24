import { useEffect, useState, type JSX } from "react";
import {
  Add, Business, Code as CodeIcon, ContentCopy, NoteAlt as NoteAltIcon, DeleteOutline, DesktopWindows, Edit, ExpandMore,
  Folder, Launch, Link as LinkIcon, VisibilityOff, VpnKey, VpnLock
} from "@mui/icons-material";
import {
  Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  IconButton, InputAdornment, MenuItem, Stack, TextField, Tooltip, Typography
} from "@mui/material";
import type { ClienteDto, ConexionDto, ConexionTipo, ModuleDto, NewContentPreset, SnippetSummary } from "../../shared/types";
import { useConfirm } from "../hooks/useConfirm";

const MODULOS_SUGERIDOS = ["Compras", "Ventas", "Stock", "Producción", "CRM", "Supervisor", "SQL", "Web Services", "Crystal Reports", "Desarrollos", "Interfaces"];

export function ClientesPanel({ selectedSnippetId, selectedConexionId, initialClienteId, onExpandCliente, onOpenSnippet, onSelectConexion, onNewSnippet, onMessage }: {
  selectedSnippetId?: string;
  selectedConexionId?: string;
  initialClienteId?: string;
  onExpandCliente?: (clienteId: string | null) => void;
  onOpenSnippet: (id: string) => void;
  onSelectConexion: (conexion: ConexionDto) => void;
  onNewSnippet: (preset?: NewContentPreset) => void;
  onMessage: (message: string) => void;
}): JSX.Element {
  const [clientes, setClientes] = useState<ClienteDto[]>([]);
  const [expanded, setExpandedState] = useState<string | null>(initialClienteId ?? null);
  const setExpanded = (value: string | null) => { setExpandedState(value); onExpandCliente?.(value); };
  const [editingCliente, setEditingCliente] = useState<ClienteDto | null>(null);
  const [creatingCliente, setCreatingCliente] = useState(false);
  const confirm = useConfirm();

  const reload = async () => setClientes(await window.snipage.clientes.list());
  useEffect(() => { void reload(); }, []);

  const removeCliente = async (cliente: ClienteDto) => {
    if (!(await confirm(`¿Eliminar el cliente «${cliente.nombre}» y todos sus módulos y conexiones?`))) return;
    try {
      await window.snipage.clientes.remove(cliente.id);
      await reload();
      onMessage("Cliente eliminado.");
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "No se pudo eliminar el cliente.");
    }
  };

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
        <Typography variant="subtitle1" fontWeight={700}>Clientes</Typography>
        <Button size="small" variant="contained" startIcon={<Add />} onClick={() => setCreatingCliente(true)}>Nuevo</Button>
      </Stack>

      {clientes.map((cliente) => {
        const isOpen = expanded === cliente.id;
        return (
          <Box key={cliente.id} sx={{ border: "1px solid rgba(148,163,184,.18)", borderRadius: 2, mb: 1, overflow: "hidden" }}>
            <Box
              onClick={() => setExpanded(isOpen ? null : cliente.id)}
              sx={{ display: "flex", alignItems: "center", gap: 1, p: 1, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
            >
              <ExpandMore fontSize="small" sx={{ transition: "transform .15s", transform: isOpen ? "rotate(180deg)" : "none" }} />
              <Business fontSize="small" sx={{ color: cliente.color }} />
              <Typography sx={{ flex: 1 }} fontWeight={600} noWrap>{cliente.nombre}</Typography>
              {cliente._count ? <Chip size="small" label={`${cliente._count.modules} módulos`} /> : null}
              <IconButton size="small" onClick={(event) => { event.stopPropagation(); setEditingCliente(cliente); }}><Edit fontSize="small" /></IconButton>
              <IconButton size="small" color="error" onClick={(event) => { event.stopPropagation(); void removeCliente(cliente); }}><DeleteOutline fontSize="small" /></IconButton>
            </Box>
            {isOpen ? (
              <Box sx={{ px: 2, pb: 2, pl: 4 }}>
                <ConexionesSection clienteId={cliente.id} selectedId={selectedConexionId} onSelect={onSelectConexion} onMessage={onMessage} />
                <ModulosSection clienteId={cliente.id} onMessage={onMessage} selectedSnippetId={selectedSnippetId} onOpenSnippet={onOpenSnippet} onNewSnippet={onNewSnippet} />
              </Box>
            ) : null}
          </Box>
        );
      })}
      {!clientes.length ? <Box className="empty-state">Todavía no hay clientes. Crea el primero para empezar.</Box> : null}

      <ClienteDialog
        item={editingCliente}
        open={Boolean(editingCliente) || creatingCliente}
        onClose={() => { setEditingCliente(null); setCreatingCliente(false); }}
        onSaved={async () => { await reload(); onMessage("Cliente guardado."); setEditingCliente(null); setCreatingCliente(false); }}
      />
    </Box>
  );
}

function ClienteDialog({ item, open, onClose, onSaved }: { item: ClienteDto | null; open: boolean; onClose: () => void; onSaved: () => void | Promise<void> }): JSX.Element {
  const [nombre, setNombre] = useState(item?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(item?.descripcion ?? "");
  const [color, setColor] = useState(item?.color ?? "#7FA88F");
  const [moduleNames, setModuleNames] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    setNombre(item?.nombre ?? "");
    setDescripcion(item?.descripcion ?? "");
    setColor(item?.color ?? "#7FA88F");
    setModuleNames([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);
  const toggleModule = (name: string) => setModuleNames((current) => current.includes(name) ? current.filter((value) => value !== name) : [...current, name]);
  const save = async () => {
    try {
      await window.snipage.clientes.save({ id: item?.id, nombre, descripcion, color, moduleNames });
      await onSaved();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo guardar el cliente.");
    }
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{item ? "Editar" : "Nuevo"} cliente</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField autoFocus label="Nombre" value={nombre} onChange={(event) => setNombre(event.target.value)} />
          <TextField label="Descripción" multiline minRows={2} value={descripcion} onChange={(event) => setDescripcion(event.target.value)} />
          <TextField label="Color" type="color" value={color} onChange={(event) => setColor(event.target.value)} />
          {!item ? (
            <Box>
              <Typography variant="caption" color="text.secondary">Crear estos módulos automáticamente:</Typography>
              <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 0 }}>
                {MODULOS_SUGERIDOS.map((name) => (
                  <FormControlLabel key={name} sx={{ mr: 0 }} control={<Checkbox size="small" checked={moduleNames.includes(name)} onChange={() => toggleModule(name)} />} label={<Typography variant="body2">{name}</Typography>} />
                ))}
              </Box>
            </Box>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" onClick={save}>Guardar</Button>
      </DialogActions>
    </Dialog>
  );
}

function ConexionesSection({ clienteId, selectedId, onSelect, onMessage }: { clienteId: string; selectedId?: string; onSelect: (conexion: ConexionDto) => void; onMessage: (message: string) => void }): JSX.Element {
  const confirm = useConfirm();
  const [conexiones, setConexiones] = useState<ConexionDto[]>([]);
  const [editing, setEditing] = useState<ConexionDto | null>(null);
  const [creating, setCreating] = useState(false);

  const reload = async () => setConexiones(await window.snipage.clientes.conexiones.list(clienteId));
  useEffect(() => { void reload(); }, [clienteId]);

  const run = async (action: Promise<void>, okMessage: string) => {
    try { await action; onMessage(okMessage); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo completar la acción."); }
  };

  const remove = async (conexion: ConexionDto) => {
    if (!(await confirm(`¿Eliminar la conexión «${conexion.nombre}»?`))) return;
    await run(window.snipage.clientes.conexiones.remove(conexion.id).then(reload), "Conexión eliminada.");
  };

  const icon = (tipo: ConexionTipo) => tipo === "SYRACUSE" ? <LinkIcon fontSize="small" color="info" /> : tipo === "RDP" ? <DesktopWindows fontSize="small" color="secondary" /> : <VpnLock fontSize="small" color="warning" />;

  return (
    <Box sx={{ mt: 1 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="subtitle2" color="text.secondary">Conexión</Typography>
        <Button size="small" startIcon={<Add />} onClick={() => setCreating(true)}>Añadir conexión</Button>
      </Stack>
      <Stack spacing={1}>
        {conexiones.map((conexion) => (
          <Stack key={conexion.id} className="snippet-row" spacing={.25} onClick={() => onSelect(conexion)} sx={{ p: 1, border: "1px solid rgba(148,163,184,.18)", borderRadius: 2, cursor: "pointer", bgcolor: selectedId === conexion.id ? "action.selected" : undefined }}>
            <Stack direction="row" alignItems="center" gap={1}>
              {icon(conexion.tipo)}
              <Typography fontWeight={600} noWrap sx={{ flex: 1, minWidth: 0 }}>{conexion.nombre}</Typography>
              <Stack direction="row" sx={{ flexShrink: 0 }}>
                {conexion.tipo === "SYRACUSE"
                  ? <Tooltip title="Abrir en el navegador"><IconButton size="small" color="primary" onClick={(event) => { event.stopPropagation(); void run(window.snipage.clientes.conexiones.openSyracuse(conexion.id), "Abriendo en el navegador..."); }}><Launch fontSize="small" /></IconButton></Tooltip>
                  : conexion.tipo === "RDP"
                    ? <>
                      <Tooltip title="Conectar (Escritorio Remoto)"><IconButton size="small" color="primary" onClick={(event) => { event.stopPropagation(); void run(window.snipage.clientes.conexiones.connectRdp(conexion.id), "Lanzando Escritorio Remoto..."); }}><DesktopWindows fontSize="small" /></IconButton></Tooltip>
                      <Tooltip title="Olvidar la credencial guardada en Windows para este servidor"><IconButton size="small" onClick={(event) => { event.stopPropagation(); void run(window.snipage.clientes.conexiones.forgetRdpCredential(conexion.id), "Credencial de Windows olvidada."); }}><VpnKey fontSize="small" sx={{ opacity: .5 }} /></IconButton></Tooltip>
                    </>
                    : null}
                <Tooltip title="Editar"><IconButton size="small" onClick={(event) => { event.stopPropagation(); setEditing(conexion); }}><Edit fontSize="small" /></IconButton></Tooltip>
                <Tooltip title="Eliminar"><IconButton size="small" color="error" onClick={(event) => { event.stopPropagation(); void remove(conexion); }}><DeleteOutline fontSize="small" /></IconButton></Tooltip>
              </Stack>
            </Stack>
            {/* La dirección va en su propia línea, a todo el ancho, y se parte en varias líneas antes que cortarse: así la IP/URL siempre se ve completa. */}
            <Typography variant="caption" color="text.secondary" sx={{ pl: 4, wordBreak: "break-all" }}>
              {conexion.tipo === "SYRACUSE" ? conexion.url : conexion.tipo === "RDP" ? `${conexion.servidor}${conexion.usuario ? ` · ${conexion.usuario}` : ""}` : `VPN ${conexion.vpnTipo || ""} · ${conexion.servidor}`}
            </Typography>
          </Stack>
        ))}
        {!conexiones.length ? <Typography variant="body2" color="text.secondary">Sin conexiones todavía.</Typography> : null}
      </Stack>

      <ConexionDialog
        clienteId={clienteId}
        item={editing}
        open={Boolean(editing) || creating}
        onClose={() => { setEditing(null); setCreating(false); }}
        onSaved={async () => { await reload(); onMessage("Conexión guardada."); setEditing(null); setCreating(false); }}
      />
    </Box>
  );
}

function ConexionDialog({ clienteId, item, open, onClose, onSaved }: {
  clienteId: string; item: ConexionDto | null; open: boolean; onClose: () => void; onSaved: () => void | Promise<void>;
}): JSX.Element {
  const [tipo, setTipo] = useState<ConexionTipo>(item?.tipo ?? "SYRACUSE");
  const [nombre, setNombre] = useState(item?.nombre ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [servidor, setServidor] = useState(item?.servidor ?? "");
  const [usuario, setUsuario] = useState(item?.usuario ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [vpnTipo, setVpnTipo] = useState(item?.vpnTipo ?? "");
  const [requiereToken, setRequiereToken] = useState(item?.requiereToken ?? false);
  const [observaciones, setObservaciones] = useState(item?.observaciones ?? "");
  useEffect(() => {
    if (!open) return;
    setTipo(item?.tipo ?? "SYRACUSE");
    setNombre(item?.nombre ?? "");
    setUrl(item?.url ?? "");
    setServidor(item?.servidor ?? "");
    setUsuario(item?.usuario ?? "");
    setPassword("");
    setShowPassword(false);
    setVpnTipo(item?.vpnTipo ?? "");
    setRequiereToken(item?.requiereToken ?? false);
    setObservaciones(item?.observaciones ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);

  const revealPassword = async () => {
    if (!item) return;
    if (showPassword) { setShowPassword(false); return; }
    try { setPassword(await window.snipage.clientes.conexiones.revealPassword(item.id)); setShowPassword(true); }
    catch (error) { window.alert(error instanceof Error ? error.message : "No se pudo recuperar la contraseña."); }
  };

  const save = async () => {
    try {
      await window.snipage.clientes.conexiones.save({ id: item?.id, clienteId, tipo, nombre, url, servidor, usuario, password: password || undefined, vpnTipo, requiereToken, observaciones });
      await onSaved();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo guardar la conexión.");
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{item ? "Editar" : "Nueva"} conexión</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField select label="Tipo" value={tipo} onChange={(event) => setTipo(event.target.value as ConexionTipo)}>
            <MenuItem value="SYRACUSE">Syracuse (enlace web)</MenuItem>
            <MenuItem value="RDP">Escritorio remoto</MenuItem>
            <MenuItem value="VPN">VPN</MenuItem>
          </TextField>
          <TextField autoFocus label="Nombre" value={nombre} onChange={(event) => setNombre(event.target.value)} placeholder="p. ej. Producción" />

          {tipo === "SYRACUSE" ? (
            <>
              <TextField label="URL" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://cliente.sagex3.com" />
              <TextField label="Usuario" value={usuario} onChange={(event) => setUsuario(event.target.value)} placeholder="usuario" />
              <TextField
                label="Contraseña" type={showPassword ? "text" : "password"} value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={item?.hasPassword ? "•••••••• (dejar vacío para no cambiarla)" : ""}
                InputProps={{ endAdornment: item ? <InputAdornment position="end"><Tooltip title={showPassword ? "Ocultar contraseña" : "Ver contraseña guardada"}><IconButton size="small" onClick={revealPassword}>{showPassword ? <VisibilityOff fontSize="small" /> : <VpnKey fontSize="small" />}</IconButton></Tooltip></InputAdornment> : undefined }}
              />
            </>
          ) : null}

          {tipo === "RDP" ? (
            <>
              <TextField label="Servidor" value={servidor} onChange={(event) => setServidor(event.target.value)} placeholder="srv-rdp01" />
              <TextField label="Usuario" value={usuario} onChange={(event) => setUsuario(event.target.value)} placeholder="PKF\\usuario" />
              <TextField
                label="Contraseña" type={showPassword ? "text" : "password"} value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={item?.hasPassword ? "•••••••• (dejar vacío para no cambiarla)" : ""}
                helperText="Con usuario y contraseña guardados, Windows se conectará sin preguntar nada al pulsar «Conectar»."
                InputProps={{ endAdornment: item ? <InputAdornment position="end"><Tooltip title={showPassword ? "Ocultar contraseña" : "Ver contraseña guardada"}><IconButton size="small" onClick={revealPassword}>{showPassword ? <VisibilityOff fontSize="small" /> : <VpnKey fontSize="small" />}</IconButton></Tooltip></InputAdornment> : undefined }}
              />
            </>
          ) : null}

          {tipo === "VPN" ? (
            <>
              <TextField label="Tipo de VPN" value={vpnTipo} onChange={(event) => setVpnTipo(event.target.value)} placeholder="OpenVPN, IPSec, WireGuard…" />
              <TextField label="Servidor (opcional)" value={servidor} onChange={(event) => setServidor(event.target.value)} />
              <TextField label="Usuario" value={usuario} onChange={(event) => setUsuario(event.target.value)} />
              <TextField
                label="Contraseña" type={showPassword ? "text" : "password"} value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={item?.hasPassword ? "•••••••• (dejar vacío para no cambiarla)" : ""}
                InputProps={{ endAdornment: item ? <InputAdornment position="end"><Tooltip title={showPassword ? "Ocultar contraseña" : "Ver contraseña guardada"}><IconButton size="small" onClick={revealPassword}>{showPassword ? <VisibilityOff fontSize="small" /> : <VpnKey fontSize="small" />}</IconButton></Tooltip></InputAdornment> : undefined }}
              />
              <FormControlLabel control={<Checkbox checked={requiereToken} onChange={(event) => setRequiereToken(event.target.checked)} />} label="Requiere token" />
              <TextField label="Observaciones" multiline minRows={2} value={observaciones} onChange={(event) => setObservaciones(event.target.value)} />
            </>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" onClick={save}>Guardar</Button>
      </DialogActions>
    </Dialog>
  );
}

function ModulosSection({ clienteId, onMessage, selectedSnippetId, onOpenSnippet, onNewSnippet }: {
  clienteId: string; onMessage: (message: string) => void; selectedSnippetId?: string; onOpenSnippet: (id: string) => void; onNewSnippet: (preset?: NewContentPreset) => void;
}): JSX.Element {
  const [modules, setModules] = useState<ModuleDto[]>([]);
  const [expandedModule, setExpandedModule] = useState<string | null>(null);
  const [editing, setEditing] = useState<ModuleDto | null>(null);
  const [creating, setCreating] = useState(false);
  const confirm = useConfirm();

  const reload = async () => setModules(await window.snipage.modules.list(clienteId));
  useEffect(() => { void reload(); }, [clienteId]);

  const removeModule = async (module: ModuleDto) => {
    try {
      const result = await window.snipage.modules.remove(module.id);
      if (!result.deleted) {
        if (!(await confirm(`Este módulo tiene ${result.snippetCount} snippet(s). ¿Eliminarlo junto con todos ellos? Esta acción no se puede deshacer.`))) return;
        await window.snipage.modules.remove(module.id, true);
      }
      await reload();
      onMessage("Módulo eliminado.");
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "No se pudo eliminar el módulo.");
    }
  };

  return (
    <Box sx={{ mt: 2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="subtitle2" color="text.secondary">Módulos</Typography>
        <Button size="small" startIcon={<Add />} onClick={() => setCreating(true)}>Nuevo módulo</Button>
      </Stack>
      <Stack spacing={0.5}>
        {modules.map((module) => {
          const isOpen = expandedModule === module.id;
          return (
            <Box key={module.id}>
              <Box
                onClick={() => setExpandedModule(isOpen ? null : module.id)}
                sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.5, cursor: "pointer", "&:hover": { bgcolor: "action.hover" }, borderRadius: 1 }}
              >
                <ExpandMore fontSize="small" sx={{ transition: "transform .15s", transform: isOpen ? "rotate(180deg)" : "none" }} />
                <Folder fontSize="small" sx={{ color: module.color }} />
                <Typography sx={{ flex: 1 }} noWrap>{module.name}</Typography>
                {module._count ? <Chip size="small" label={module._count.snippets} /> : null}
                <IconButton size="small" onClick={(event) => { event.stopPropagation(); setEditing(module); }}><Edit fontSize="small" /></IconButton>
                <IconButton size="small" color="error" onClick={(event) => { event.stopPropagation(); void removeModule(module); }}><DeleteOutline fontSize="small" /></IconButton>
              </Box>
              {isOpen ? <SnippetsUnderModule clienteId={clienteId} moduleId={module.id} selectedSnippetId={selectedSnippetId} onOpenSnippet={onOpenSnippet} onNewSnippet={onNewSnippet} /> : null}
            </Box>
          );
        })}
        {!modules.length ? <Typography variant="body2" color="text.secondary">Sin módulos todavía.</Typography> : null}
      </Stack>

      <ModuleDialog clienteId={clienteId} item={editing} open={Boolean(editing) || creating} onClose={() => { setEditing(null); setCreating(false); }} onSaved={async () => { await reload(); onMessage("Módulo guardado."); setEditing(null); setCreating(false); }} />
    </Box>
  );
}

function ModuleDialog({ clienteId, item, open, onClose, onSaved }: { clienteId: string; item: ModuleDto | null; open: boolean; onClose: () => void; onSaved: () => void | Promise<void> }): JSX.Element {
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [color, setColor] = useState(item?.color ?? "#4f46e5");
  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? "");
    setDescription(item?.description ?? "");
    setColor(item?.color ?? "#4f46e5");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);
  const save = async () => {
    try {
      await window.snipage.modules.save({ id: item?.id ?? "", clienteId, name, description, color, icon: "folder", order: item?.order ?? 999 });
      await onSaved();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo guardar el módulo.");
    }
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{item ? "Editar" : "Nuevo"} módulo</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField autoFocus label="Nombre" value={name} onChange={(event) => setName(event.target.value)} />
          <TextField label="Descripción" multiline minRows={2} value={description} onChange={(event) => setDescription(event.target.value)} />
          <TextField label="Color" type="color" value={color} onChange={(event) => setColor(event.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" onClick={save}>Guardar</Button>
      </DialogActions>
    </Dialog>
  );
}

export function SnippetsUnderModule({ clienteId, moduleId, selectedSnippetId, onOpenSnippet, onNewSnippet }: {
  clienteId: string; moduleId: string; selectedSnippetId?: string; onOpenSnippet: (id: string) => void; onNewSnippet: (preset?: NewContentPreset) => void;
}): JSX.Element {
  const [snippets, setSnippets] = useState<SnippetSummary[]>([]);
  useEffect(() => { void window.snipage.snippets.list({ moduleId, pageSize: 100 }).then((result) => setSnippets(result.data)); }, [moduleId]);
  return (
    <Box sx={{ pl: 4, pb: 1 }}>
      {snippets.map((snippet) => (
        <Box
          key={snippet.id}
          className="snippet-row"
          onClick={() => onOpenSnippet(snippet.id)}
          sx={{ display: "flex", alignItems: "center", gap: 1, p: 0.5, borderRadius: 1, bgcolor: selectedSnippetId === snippet.id ? "action.selected" : undefined }}
        >
          {snippet.kind === "note" ? <NoteAltIcon fontSize="inherit" sx={{ color: "#E0A458" }} /> : <CodeIcon fontSize="inherit" sx={{ opacity: 0.6 }} />}
          <Typography variant="body2" noWrap>{snippet.title}</Typography>
        </Box>
      ))}
      {!snippets.length ? <Typography variant="caption" color="text.secondary">Sin snippets ni notas en este módulo.</Typography> : null}
      <Button size="small" startIcon={<Add />} onClick={() => onNewSnippet({ clienteId, moduleId })} sx={{ mt: 0.5 }}>Nuevo snippet</Button>
    </Box>
  );
}