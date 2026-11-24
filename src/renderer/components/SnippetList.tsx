import { useEffect, useState, type JSX } from "react";
import { Code as CodeIcon, Delete, DeleteForever, DriveFileMove, NoteAlt, Restore, Search, Star, StarBorder } from "@mui/icons-material";
import {
  Autocomplete, Box, Button, Checkbox, Chip, ToggleButton, ToggleButtonGroup, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControl, IconButton, InputAdornment, MenuItem, Select,
  TablePagination, TextField, Tooltip, Typography
} from "@mui/material";
import type { ClienteDto, ModuleDto, Paginated, SnippetKind, SnippetSearch, SnippetSummary, TagDto } from "../../shared/types";
import { languageLabel } from "../../shared/languages";
import { useConfirm } from "../hooks/useConfirm";
import { accentTokens } from "../theme";

/** Recorta nombres largos de cliente/módulo para que nunca desborden su columna, sin importar el ancho disponible; el nombre completo se ve en el tooltip. */
const truncate = (text: string, max = 10): string => (text.length > max ? `${text.slice(0, max)}…` : text);

type ColKey = "titulo" | "tipo" | "cliente" | "modulo" | "etiquetas";
const DEFAULT_COLS: ColKey[] = ["titulo", "tipo", "cliente", "modulo", "etiquetas"];
const COL_LABEL: Record<ColKey, string> = { titulo: "Título", tipo: "Tipo", cliente: "Cliente", modulo: "Módulo", etiquetas: "Etiquetas" };
const COL_SX = {
  titulo: { flex: 1, minWidth: 40 },
  cliente: { width: 100, flexShrink: 0 },
  modulo: { width: 100, flexShrink: 0 },
  tipo: { width: 34, flexShrink: 0, display: "flex", alignItems: "center" },
  etiquetas: { width: 150, flexShrink: 0 }
} as const;
/** Deja solo columnas válidas, sin repetir, y añade al final las que falten. */
const normalizeCols = (saved?: string[]): ColKey[] => {
  const valid = (saved ?? []).filter((key, index, all): key is ColKey => (DEFAULT_COLS as string[]).includes(key) && all.indexOf(key) === index);
  const result = [...valid];
  for (const key of DEFAULT_COLS.filter((column) => !valid.includes(column))) {
    // La columna nueva "Tipo" aparece justo después del título en las disposiciones guardadas antes de existir.
    if (key === "tipo" && result.includes("titulo")) result.splice(result.indexOf("titulo") + 1, 0, key);
    else result.push(key);
  }
  return result;
};
// La lista se vuelve a montar al cambiar de vista; se recuerda el orden para no parpadear.
let cachedCols: ColKey[] | null = null;

export function SnippetList({ baseSearch, onOpen, onNew, selectedId, onMessage }: {
  baseSearch: SnippetSearch; onOpen: (id: string) => void; onNew: () => void; selectedId?: string; onMessage: (message: string) => void
}): JSX.Element {
  const confirm = useConfirm();
  const [query, setQuery] = useState("");
  const [clienteScope, setClienteScope] = useState(""); // "" = Todos los clientes (comportamiento por defecto, según la especificación)
  const [clientes, setClientes] = useState<ClienteDto[]>([]);
  const [kindFilter, setKindFilter] = useState<"all" | SnippetKind>("all");
  const [allTags, setAllTags] = useState<TagDto[]>([]);
  const [tagFilter, setTagFilter] = useState<TagDto[]>([]);
  const [result, setResult] = useState<Paginated<SnippetSummary> | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveOpen, setMoveOpen] = useState(false);
  const isTrashView = Boolean(baseSearch.deleted);
  const [cols, setCols] = useState<ColKey[]>(cachedCols ?? DEFAULT_COLS);
  const [dragCol, setDragCol] = useState<ColKey | null>(null);
  const [overCol, setOverCol] = useState<ColKey | null>(null);
  useEffect(() => { void window.snipage.layout.get().then((layout) => { cachedCols = normalizeCols(layout.snippetColumns); setCols(cachedCols); }).catch(() => {}); }, []);
  const moveCol = (from: ColKey, to: ColKey) => {
    const next = [...cols];
    const movingDown = next.indexOf(from) < next.indexOf(to);
    next.splice(next.indexOf(from), 1);
    next.splice(next.indexOf(to) + (movingDown ? 1 : 0), 0, from);
    cachedCols = next;
    setCols(next);
    void window.snipage.layout.save({ snippetColumns: next }).catch(() => {});
  };

  useEffect(() => { void window.snipage.clientes.list().then(setClientes); void window.snipage.tags.list().then((list) => setAllTags(list.filter((tag) => !tag.system))).catch(() => {}); }, []);
  useEffect(() => { setPage(0); setQuery(""); setSelected(new Set()); }, [baseSearch.deleted, baseSearch.favorite, baseSearch.recent]);
  useEffect(() => { setPage(0); }, [clienteScope, pageSize, kindFilter, tagFilter]);

  const reload = () => {
    let alive = true;
    setLoading(true);
    void window.snipage.snippets.list({ ...baseSearch, query, clienteId: clienteScope || undefined, kind: kindFilter === "all" ? undefined : kindFilter, tagIds: tagFilter.length ? tagFilter.map((tag) => tag.id) : undefined, page, pageSize }).then((data) => { if (alive) setResult(data); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  };
  useEffect(reload, [baseSearch, page, pageSize, query, clienteScope, kindFilter, tagFilter]);

  const toggleOne = (id: string) => setSelected((current) => { const next = new Set(current); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const toggleAll = () => setSelected((current) => current.size === result?.data.length ? new Set() : new Set(result?.data.map((item) => item.id)));

  const toggleFavorite = async (snippet: SnippetSummary) => {
    try { await window.snipage.snippets.toggleFavorite(snippet.id, !snippet.favorite); reload(); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo actualizar el favorito."); }
  };

  const runBulk = async (action: Promise<void>, okMessage: string) => {
    try { await action; setSelected(new Set()); reload(); onMessage(okMessage); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo completar la acción."); }
  };
  const bulkTrash = () => void runBulk(window.snipage.snippets.bulkTrash([...selected], true), "Enviados a la papelera.");
  const bulkRestore = () => void runBulk(window.snipage.snippets.bulkTrash([...selected], false), "Snippets restaurados.");
  const bulkDelete = async () => {
    if (!(await confirm(`¿Eliminar definitivamente ${selected.size} snippet(s)? Esta acción no se puede deshacer.`))) return;
    void runBulk(window.snipage.snippets.bulkRemove([...selected]), "Snippets eliminados definitivamente.");
  };

  const renderCell = (key: ColKey, snippet: SnippetSummary): JSX.Element => {
    if (key === "titulo") return <Box key={key} sx={{ ...COL_SX.titulo, py: 1, cursor: "pointer" }} onClick={() => onOpen(snippet.id)}>
      <Typography variant="body2" noWrap fontWeight={600}>{snippet.title}</Typography>
      <Typography variant="caption" color="text.secondary" noWrap display="block">{snippet.description || (snippet.kind === "note" ? "" : languageLabel(snippet.language))}</Typography>
    </Box>;
    if (key === "tipo") return <Box key={key} sx={{ ...COL_SX.tipo, cursor: "pointer" }} onClick={() => onOpen(snippet.id)}><Tooltip title={snippet.kind === "note" ? "Nota" : "Snippet"}>{snippet.kind === "note" ? <NoteAlt fontSize="small" sx={{ color: "#E0A458" }} /> : <CodeIcon fontSize="small" sx={{ color: "#7FA88F" }} />}</Tooltip></Box>;
    if (key === "cliente") return <Box key={key} sx={{ ...COL_SX.cliente, cursor: "pointer" }} onClick={() => onOpen(snippet.id)}>{snippet.cliente?.nombre ? <Tooltip title={snippet.cliente.nombre}><Chip size="small" variant="outlined" label={truncate(snippet.cliente.nombre)} /></Tooltip> : "—"}</Box>;
    if (key === "modulo") return <Box key={key} sx={{ ...COL_SX.modulo, cursor: "pointer" }} onClick={() => onOpen(snippet.id)}>{snippet.module?.name ? <Tooltip title={snippet.module.name}><Chip size="small" label={truncate(snippet.module.name)} /></Tooltip> : "—"}</Box>;
    return <Box key={key} sx={{ ...COL_SX.etiquetas, cursor: "pointer", display: "flex", gap: .5 }} onClick={() => onOpen(snippet.id)}>{snippet.tags.filter((tag) => !tag.system).slice(0, 2).map((tag) => <Tooltip key={tag.id} title={tag.name}><Chip size="small" variant="outlined" label={truncate(tag.name, 9)} sx={{ borderLeft: `4px solid ${tag.color}` }} /></Tooltip>)}{snippet.tags.filter((tag) => !tag.system).length > 2 ? <Tooltip title={snippet.tags.filter((tag) => !tag.system).slice(2).map((tag) => tag.name).join(", ")}><Chip size="small" label={`+${snippet.tags.filter((tag) => !tag.system).length - 2}`} /></Tooltip> : null}</Box>;
  };

  return <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, minWidth: 0 }}>
    <Box sx={{ flexShrink: 0 }}>
      <TextField
        fullWidth
        placeholder="Buscar en snippets y notas (título, contenido, etiquetas)…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        sx={{ mb: 1.5, "& .MuiInputBase-input": { py: 1.4 } }}
        InputProps={{ startAdornment: <InputAdornment position="start"><Search /></InputAdornment> }}
      />
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
        <Typography variant="caption" color="text.secondary">Buscar en:</Typography>
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <Select value={clienteScope} onChange={(event) => setClienteScope(event.target.value)} displayEmpty>
            <MenuItem value="">Todos los clientes</MenuItem>
            {clientes.map((cliente) => <MenuItem key={cliente.id} value={cliente.id}>{cliente.nombre}</MenuItem>)}
          </Select>
        </FormControl>
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2, flexWrap: "wrap" }}>
        <ToggleButtonGroup size="small" exclusive value={kindFilter} onChange={(_, value: "all" | SnippetKind | null) => { if (value) setKindFilter(value); }}>
          <ToggleButton value="all">Todos</ToggleButton>
          <ToggleButton value="snippet"><CodeIcon fontSize="small" sx={{ mr: .5 }} />Snippets</ToggleButton>
          <ToggleButton value="note"><NoteAlt fontSize="small" sx={{ mr: .5 }} />Notas</ToggleButton>
        </ToggleButtonGroup>
        <Autocomplete multiple size="small" sx={{ minWidth: 220, flex: 1 }} options={allTags} value={tagFilter} getOptionLabel={(tag) => tag.name} onChange={(_, value) => setTagFilter(value)} renderInput={(params) => <TextField {...params} placeholder={tagFilter.length ? "" : "Filtrar por etiquetas…"} />} renderTags={(value, getTagProps) => value.map((tag, index) => <Chip {...getTagProps({ index })} key={tag.id} size="small" label={tag.name} sx={{ borderLeft: `4px solid ${tag.color}` }} />)} />
      </Box>

      {selected.size ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5, p: 1, borderRadius: 1.5, bgcolor: "action.selected" }}>
          <Typography variant="body2" sx={{ flex: 1 }}>{selected.size} seleccionado(s)</Typography>
          {!isTrashView ? <>
            <Button size="small" startIcon={<DriveFileMove />} onClick={() => setMoveOpen(true)}>Mover a…</Button>
            <Button size="small" color="warning" startIcon={<Delete />} onClick={bulkTrash}>Enviar a papelera</Button>
          </> : <>
            <Button size="small" color="success" startIcon={<Restore />} onClick={bulkRestore}>Restaurar</Button>
            <Button size="small" color="error" startIcon={<DeleteForever />} onClick={() => void bulkDelete()}>Eliminar definitivamente</Button>
          </>}
        </Box>
      ) : null}

      <Typography variant="caption" color="text.secondary">{result ? `${result.total.toLocaleString("es-ES")} resultados` : "Cargando…"}</Typography>
    </Box>

    <Box sx={{ flex: 1, minHeight: 0, overflow: "auto", mt: 1 }}>
      {loading && !result ? <Box className="empty-state"><CircularProgress /></Box> : <Box sx={{ minWidth: 580 }}>
        <Box sx={{ display: "flex", alignItems: "center", position: "sticky", top: 0, zIndex: 1, bgcolor: "background.paper", borderBottom: "1px solid rgba(148,163,184,.18)", py: .75 }}>
          <Box sx={{ width: 56, flexShrink: 0, pr: 1 }}><Checkbox size="small" indeterminate={selected.size > 0 && selected.size < (result?.data.length ?? 0)} checked={Boolean(result?.data.length) && selected.size === result?.data.length} onChange={toggleAll} /></Box>
          {cols.map((key) => {
            const dropHere = Boolean(dragCol) && overCol === key && dragCol !== key;
            const movingLeft = dragCol ? cols.indexOf(dragCol) > cols.indexOf(key) : false;
            return <Box
              key={key}
              draggable
              title="Arrastra para mover la columna"
              onDragStart={(event) => { setDragCol(key); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", key); }}
              onDragOver={(event) => { if (!dragCol) return; event.preventDefault(); event.dataTransfer.dropEffect = "move"; if (overCol !== key) setOverCol(key); }}
              onDrop={(event) => { event.preventDefault(); if (dragCol && dragCol !== key) moveCol(dragCol, key); setDragCol(null); setOverCol(null); }}
              onDragEnd={() => { setDragCol(null); setOverCol(null); }}
              sx={{ ...COL_SX[key], cursor: "grab", userSelect: "none", opacity: dragCol === key ? .4 : 1, boxShadow: dropHere ? (movingLeft ? `inset 2px 0 0 0 ${accentTokens.sage}` : `inset -2px 0 0 0 ${accentTokens.sage}`) : "none" }}
            ><Typography variant="caption" fontWeight={700} color="text.secondary">{COL_LABEL[key]}</Typography></Box>;
          })}
          <Box sx={{ width: 40, flexShrink: 0 }} />
        </Box>
        {result?.data.map((snippet) => (
          <Box key={snippet.id} className="snippet-row" sx={{ display: "flex", alignItems: "center", borderBottom: "1px solid rgba(148,163,184,.1)", bgcolor: selectedId === snippet.id ? "action.selected" : undefined, "&:hover": { bgcolor: "action.hover" } }}>
            <Box sx={{ width: 56, flexShrink: 0, pr: 1 }} onClick={(event) => event.stopPropagation()}><Checkbox size="small" checked={selected.has(snippet.id)} onChange={() => toggleOne(snippet.id)} /></Box>
            {cols.map((key) => renderCell(key, snippet))}
            <Box sx={{ width: 40, flexShrink: 0, textAlign: "center" }}><Tooltip title={snippet.favorite ? "Quitar de favoritos" : "Marcar como favorito"}><IconButton size="small" onClick={() => void toggleFavorite(snippet)}>{snippet.favorite ? <Star color="warning" fontSize="small" /> : <StarBorder fontSize="small" color="disabled" />}</IconButton></Tooltip></Box>
          </Box>
        ))}
      </Box>}
      {!loading && result?.data.length === 0 ? <Box className="empty-state"><Typography>No se ha encontrado ningún snippet ni nota.</Typography></Box> : null}
    </Box>

    <Box sx={{ flexShrink: 0, minWidth: 0, overflow: "hidden" }}>
      <TablePagination component="div" sx={{ "& .MuiTablePagination-toolbar": { flexWrap: "wrap", justifyContent: "center", minHeight: 0, px: 0, py: .5, rowGap: 0 }, "& .MuiTablePagination-spacer": { display: "none" }, "& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows": { m: 0 } }} count={result?.total ?? 0} page={page} rowsPerPage={pageSize} rowsPerPageOptions={[10, 20, 50, 100]} onPageChange={(_, value) => setPage(value)} onRowsPerPageChange={(event) => setPageSize(Number(event.target.value))} labelRowsPerPage="Mostrar" labelDisplayedRows={({ from, to, count }) => `${from}-${to} de ${count}`} />
    </Box>

    <MoveDialog
      open={moveOpen}
      clientes={clientes}
      onClose={() => setMoveOpen(false)}
      onMove={(moduleId) => { setMoveOpen(false); void runBulk(window.snipage.snippets.bulkMove([...selected], moduleId), "Snippets movidos."); }}
    />
  </Box>;
}

function MoveDialog({ open, clientes, onClose, onMove }: { open: boolean; clientes: ClienteDto[]; onClose: () => void; onMove: (moduleId: string) => void }): JSX.Element {
  const [clienteId, setClienteId] = useState("");
  const [modules, setModules] = useState<ModuleDto[]>([]);
  const [moduleId, setModuleId] = useState("");
  useEffect(() => { if (!open) { setClienteId(""); setModuleId(""); setModules([]); } }, [open]);
  useEffect(() => { if (clienteId) void window.snipage.modules.list(clienteId).then(setModules); else setModules([]); setModuleId(""); }, [clienteId]);

  return <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
    <DialogTitle>Mover snippets seleccionados</DialogTitle>
    <DialogContent>
      <FormControl fullWidth sx={{ mt: 1.5 }}><Select value={clienteId} displayEmpty onChange={(event) => setClienteId(event.target.value)}><MenuItem value="" disabled>Elige un cliente</MenuItem>{clientes.map((cliente) => <MenuItem key={cliente.id} value={cliente.id}>{cliente.nombre}</MenuItem>)}</Select></FormControl>
      <FormControl fullWidth sx={{ mt: 2 }} disabled={!clienteId}><Select value={moduleId} displayEmpty onChange={(event) => setModuleId(event.target.value)}><MenuItem value="" disabled>Elige un módulo</MenuItem>{modules.map((module) => <MenuItem key={module.id} value={module.id}>{module.name}</MenuItem>)}</Select></FormControl>
    </DialogContent>
    <DialogActions><Button onClick={onClose}>Cancelar</Button><Button variant="contained" disabled={!moduleId} onClick={() => onMove(moduleId)}>Mover</Button></DialogActions>
  </Dialog>;
}