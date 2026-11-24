import { useEffect, useState, type JSX } from "react";
import { Add, DeleteOutline, Edit, Lock } from "@mui/icons-material";
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import type { ClienteDto, ModuleDto, TagDto } from "../../shared/types";
import { useConfirm } from "../hooks/useConfirm";

type Taxonomy = ModuleDto | TagDto;

export function TaxonomyPanel({ type, data, onChange, onMessage }: { type: "module" | "tag"; data: Taxonomy[]; onChange: () => void | Promise<void>; onMessage: (message: string) => void }): JSX.Element {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Taxonomy | null>(null);
  const [create, setCreate] = useState(false);
  const [clientes, setClientes] = useState<ClienteDto[]>([]);
  const label = type === "module" ? "Módulo" : "Etiqueta";
  useEffect(() => {
    if (type === "module") void window.snipage.clientes.list().then(setClientes);
  }, [type]);
  const clienteName = (module: ModuleDto): string => clientes.find((cliente) => cliente.id === module.clienteId)?.nombre ?? "Sin cliente";
  const remove = async (item: Taxonomy) => {
    if (!(await confirm(`¿Eliminar ${label.toLowerCase()} «${item.name}»?`))) return;
    try { type === "module" ? await window.snipage.modules.remove(item.id) : await window.snipage.tags.remove(item.id); await onChange(); onMessage(`${label} eliminado.`); }
    catch (error) { onMessage(error instanceof Error ? error.message : `No se pudo eliminar el ${label.toLowerCase()}.`); }
  };
  return <Box sx={{ maxWidth: 900 }}><Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}><Box><Typography variant="h5">{type === "module" ? "Módulos" : "Etiquetas"}</Typography><Typography color="text.secondary">Organiza tu base de conocimiento con {type === "module" ? "áreas funcionales" : "metadatos reutilizables"}.</Typography></Box><Button variant="contained" startIcon={<Add />} onClick={() => setCreate(true)}>Nuevo {label.toLowerCase()}</Button></Stack><Paper variant="outlined">{data.map((item) => <Box key={item.id} sx={{ p: 1.5, display: "flex", alignItems: "center", gap: 1.5, borderBottom: "1px solid rgba(148,163,184,.13)" }}><Box sx={{ width: 11, height: 11, borderRadius: "50%", bgcolor: item.color }} /><Box sx={{ flex: 1 }}><Typography fontWeight={600}>{item.name}</Typography>{"description" in item && item.description ? <Typography variant="caption" color="text.secondary">{item.description}</Typography> : null}{"system" in item && item.system ? <Typography variant="caption" color="text.secondary">Etiqueta de sistema: clasifica el contenido como {item.name === "Nota" ? "nota" : "snippet"}. No se puede renombrar ni eliminar.</Typography> : null}</Box>{type === "module" && "clienteId" in item ? <Chip size="small" variant="outlined" label={clienteName(item as ModuleDto)} sx={{ mr: 0.5 }} /> : null}{item._count ? <Chip size="small" label={`${item._count.snippets} elementos`} /> : null}{"system" in item && item.system ? <Chip size="small" variant="outlined" icon={<Lock fontSize="small" />} label="Sistema" /> : <><IconButton size="small" onClick={() => setEditing(item)}><Edit fontSize="small" /></IconButton><IconButton size="small" color="error" onClick={() => remove(item)}><DeleteOutline fontSize="small" /></IconButton></>}</Box>)}{!data.length ? <Box className="empty-state">No hay elementos todavía.</Box> : null}</Paper><TaxonomyDialog type={type} item={editing} clientes={clientes} open={Boolean(editing) || create} onClose={() => { setEditing(null); setCreate(false); }} onSaved={async () => { await onChange(); onMessage(`${label} guardado.`); setEditing(null); setCreate(false); }} /></Box>;
}

function TaxonomyDialog({ type, item, clientes, open, onClose, onSaved }: { type: "module" | "tag"; item: Taxonomy | null; clientes: ClienteDto[]; open: boolean; onClose: () => void; onSaved: () => void | Promise<void> }): JSX.Element {
  const [name, setName] = useState(item?.name || "");
  const [description, setDescription] = useState("description" in (item || {}) ? (item as ModuleDto).description : "");
  const [color, setColor] = useState(item?.color || "#6366f1");
  const [clienteId, setClienteId] = useState<string>("clienteId" in (item || {}) ? (item as ModuleDto).clienteId ?? "" : "");
  useEffect(() => {
    if (!open) return;
    setName(item?.name || "");
    setDescription("description" in (item || {}) ? (item as ModuleDto).description : "");
    setColor(item?.color || "#6366f1");
    setClienteId("clienteId" in (item || {}) ? (item as ModuleDto).clienteId ?? "" : (clientes[0]?.id ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);
  const save = async () => {
    try {
      if (type === "module") {
        if (!clienteId) { window.alert("Elige un cliente para el módulo."); return; }
        await window.snipage.modules.save({ id: item?.id || "", clienteId, name, description, color, icon: "folder", order: "order" in (item || {}) ? (item as ModuleDto).order : 999 });
      } else {
        await window.snipage.tags.save({ id: item?.id || "", name, color });
      }
      await onSaved();
    } catch (error) { window.alert(error instanceof Error ? error.message : "No se pudo guardar."); }
  };
  return <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs"><DialogTitle>{item ? "Editar" : "Nuevo"} {type === "module" ? "módulo" : "etiqueta"}</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}>{type === "module" ? <TextField select label="Cliente" value={clienteId} onChange={(event) => setClienteId(event.target.value)}><MenuItem value="" disabled>Selecciona un cliente</MenuItem>{clientes.map((cliente) => <MenuItem key={cliente.id} value={cliente.id}>{cliente.nombre}</MenuItem>)}</TextField> : null}<TextField autoFocus label="Nombre" value={name} onChange={(event) => setName(event.target.value)} /><TextField label="Color" type="color" value={color} onChange={(event) => setColor(event.target.value)} /><TextField label="Descripción" multiline minRows={2} value={description} onChange={(event) => setDescription(event.target.value)} sx={{ display: type === "module" ? "block" : "none" }} /></Stack></DialogContent><DialogActions><Button onClick={onClose}>Cancelar</Button><Button variant="contained" onClick={save}>Guardar</Button></DialogActions></Dialog>;
}
