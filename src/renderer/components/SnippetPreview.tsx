import { Fragment, useState, type JSX } from "react";
import { ArrowBack, ChevronRight, Code as CodeIcon, ContentCopy, Delete, DeleteForever, Download, Edit, FileOpen, History, Link as LinkIcon, NoteAlt, Restore, Star } from "@mui/icons-material";
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, IconButton, Menu, MenuItem, Paper, Stack, Tooltip, Typography } from "@mui/material";
import type { DiffLine, ExportFormat, SnippetDetail } from "../../shared/types";
import { languageLabel } from "../../shared/languages";
import { isRichContent, richHtmlToPlainText } from "../../shared/rich-text";
import { useConfirm } from "../hooks/useConfirm";
import { richHtmlForDisplay } from "../utils/rich-text";
import { surfaceTokens } from "../theme";
import { AIAssistant } from "./AIAssistant";

/** Un paso del camino seguido al saltar entre snippets relacionados. */
export interface SnippetTrailItem { id: string; title: string }

const shorten = (text: string, max = 26): string => (text.length > max ? `${text.slice(0, max)}…` : text);

export function SnippetPreview({ snippet, onEdit, onUpdated, onRefresh, onOpenRelated, onMessage, trail = [], onBackTrail, onJumpTrail }: { snippet: SnippetDetail; onEdit: () => void; onUpdated: (snippet: SnippetDetail) => void; onRefresh: () => void; onOpenRelated: (id: string) => void; onMessage: (message: string) => void; trail?: SnippetTrailItem[]; onBackTrail?: () => void; onJumpTrail?: (index: number) => void }): JSX.Element {
  const confirm = useConfirm();
  const [exportAnchor, setExportAnchor] = useState<HTMLElement | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const isTrash = snippet.deleted;
  const isNote = snippet.kind === "note";
  const noteText = (): string => (isRichContent(snippet.code) ? richHtmlToPlainText(snippet.code) : snippet.code);
  const exportAs = async (format: ExportFormat) => { setExportAnchor(null); try { const target = await window.snipage.snippets.export(snippet.id, format); if (target) onMessage(`Exportado en ${target}`); } catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo exportar."); } };
  const changeTrash = async () => {
    try {
      if (isTrash) { await window.snipage.snippets.restore(snippet.id); onMessage("Snippet restaurado."); }
      else { await window.snipage.snippets.trash(snippet.id); onMessage("Snippet movido a la papelera."); }
      onRefresh();
    } catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo actualizar el snippet."); }
  };
  const remove = async () => { if (await confirm("¿Eliminar este snippet definitivamente? Esta acción no se puede deshacer.")) { try { await window.snipage.snippets.remove(snippet.id); onMessage("Snippet eliminado definitivamente."); onRefresh(); } catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo eliminar."); } } };
  const openAttachment = async (id: string) => { try { await window.snipage.snippets.openAttachment(id); } catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo abrir el adjunto."); } };
  const downloadAttachment = async (id: string) => { try { const target = await window.snipage.snippets.downloadAttachment(id); if (target) onMessage(`Guardado en ${target}`); } catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo descargar el adjunto."); } };
  const removeAttachment = async (id: string) => {
    if (!(await confirm("¿Eliminar este archivo adjunto?"))) return;
    try { await window.snipage.snippets.removeAttachment(id); onRefresh(); onMessage("Adjunto eliminado."); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo eliminar el adjunto."); }
  };
  return <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "flex-start" }}><Box sx={{ flex: "1 1 420px", minWidth: 0 }}>
    {trail.length ? <Stack direction="row" alignItems="center" flexWrap="wrap" gap={.5} sx={{ mb: 1.5 }}>
      <Button size="small" startIcon={<ArrowBack />} onClick={onBackTrail}>Volver a «{shorten(trail[trail.length - 1].title)}»</Button>
      {trail.map((item, index) => <Fragment key={`${item.id}-${index}`}><Chip size="small" variant="outlined" clickable label={shorten(item.title)} onClick={() => onJumpTrail?.(index)} /><ChevronRight fontSize="small" sx={{ opacity: .5 }} /></Fragment>)}
      <Chip size="small" color="primary" label={shorten(snippet.title)} />
    </Stack> : null}
    <Stack direction="row" flexWrap="wrap" rowGap={1} justifyContent="space-between" spacing={1} sx={{ mb: 2 }}><Box minWidth={0}><Stack direction="row" spacing={1} alignItems="center"><Typography variant="h5" noWrap>{snippet.title}</Typography><Chip size="small" icon={isNote ? <NoteAlt /> : <CodeIcon />} label={isNote ? "Nota" : "Snippet"} sx={{ bgcolor: isNote ? "rgba(224,164,88,.22)" : "rgba(127,168,143,.22)" }} />{snippet.favorite ? <Star color="warning" /> : null}</Stack><Typography color="text.secondary" variant="body2">{snippet.cliente?.nombre || "Sin cliente"} · {snippet.module?.name || "Sin módulo"}{isNote ? "" : ` · ${languageLabel(snippet.language)}`}</Typography></Box><Stack direction="row" flexWrap="wrap" rowGap={.5} spacing={.5}><Tooltip title={isNote ? "Copiar texto" : "Copiar código"}><IconButton onClick={() => { void navigator.clipboard.writeText(isNote ? noteText() : snippet.code); setCopied(true); }}><ContentCopy /></IconButton></Tooltip><Button size="small" startIcon={<History />} onClick={() => setHistoryOpen(true)}>Historial</Button><Button size="small" startIcon={<Download />} onClick={(event) => setExportAnchor(event.currentTarget)}>Exportar</Button><Button size="small" variant="contained" startIcon={<Edit />} onClick={onEdit}>Editar</Button></Stack></Stack>
    {copied ? <Typography variant="caption" color="success.main">{isNote ? "Texto copiado al portapapeles." : "Código copiado al portapapeles."}</Typography> : null}
    <Typography paragraph>{snippet.description || "Sin descripción."}</Typography><Stack direction="row" flexWrap="wrap" gap={.75} sx={{ mb: 2 }}>{snippet.tags.map((tag) => <Chip key={tag.id} size="small" label={tag.name} variant={tag.system ? "filled" : "outlined"} sx={{ borderLeft: `4px solid ${tag.color}` }} />)}{snippet.compatibility ? <Chip size="small" variant="outlined" label={snippet.compatibility} /> : null}</Stack>
    {isNote
      ? <Paper variant="outlined" sx={{ p: 2, minHeight: 80 }}>{snippet.code.trim() ? <Box className="rich-content" dangerouslySetInnerHTML={{ __html: richHtmlForDisplay(snippet.code) }} /> : <Typography color="text.secondary" variant="body2">Esta nota todavía no tiene contenido.</Typography>}</Paper>
      : <><Typography variant="subtitle2" sx={{ mb: .75 }}>Código</Typography><Box className="code-preview" sx={(theme) => { const surface = theme.palette.mode === "dark" ? surfaceTokens.dark : surfaceTokens.light; return { bgcolor: surface.sunken, color: surface.textPrimary }; }}>{snippet.code || "// Sin código"}</Box>
    <Typography variant="subtitle2" sx={{ mt: 2, mb: .75 }}>Notas y documentación</Typography><Paper variant="outlined" sx={{ p: 1.5, whiteSpace: "pre-wrap", minHeight: 52 }}>{snippet.notes || <Typography color="text.secondary" variant="body2">No hay notas adicionales.</Typography>}</Paper></>}
    {snippet.related.length ? <><Typography variant="subtitle2" sx={{ mt: 2, mb: .75 }}>Relaciones</Typography><Stack direction="row" flexWrap="wrap" gap={.75}>{snippet.related.map((item) => <Chip key={item.id} icon={item.kind === "note" ? <NoteAlt /> : <CodeIcon />} label={item.title} variant="outlined" clickable onClick={() => onOpenRelated(item.id)} />)}</Stack></> : null}
    {snippet.attachments.length ? <><Typography variant="subtitle2" sx={{ mt: 2, mb: .75 }}>Archivos adjuntos</Typography><Stack spacing={.5}>{snippet.attachments.map((item) => <Stack key={item.id} direction="row" alignItems="center" gap={1} sx={{ p: .75, border: "1px solid rgba(148,163,184,.18)", borderRadius: 1.5 }}><Typography variant="body2" sx={{ flex: 1 }} noWrap>{item.filename}</Typography><Tooltip title="Abrir con la aplicación por defecto"><IconButton size="small" onClick={() => void openAttachment(item.id)}><FileOpen fontSize="small" /></IconButton></Tooltip><Tooltip title="Descargar / guardar como…"><IconButton size="small" onClick={() => void downloadAttachment(item.id)}><Download fontSize="small" /></IconButton></Tooltip><Tooltip title="Eliminar adjunto"><IconButton size="small" color="error" onClick={() => void removeAttachment(item.id)}><DeleteForever fontSize="small" /></IconButton></Tooltip></Stack>)}</Stack></> : null}
    <Divider sx={{ my: 2 }} /><Stack direction="row" spacing={1}>{<Button color={isTrash ? "success" : "warning"} size="small" startIcon={isTrash ? <Restore /> : <Delete />} onClick={changeTrash}>{isTrash ? "Restaurar" : "Enviar a papelera"}</Button>}{isTrash ? <Button color="error" size="small" startIcon={<DeleteForever />} onClick={remove}>Eliminar definitivamente</Button> : null}</Stack>
    <Menu anchorEl={exportAnchor} open={Boolean(exportAnchor)} onClose={() => setExportAnchor(null)}>{(["markdown", "html", "pdf", "json"] as ExportFormat[]).map((format) => <MenuItem key={format} onClick={() => exportAs(format)}>{format.toUpperCase()}</MenuItem>)}</Menu>
    <VersionDialog snippet={snippet} open={historyOpen} onClose={() => setHistoryOpen(false)} onUpdated={onUpdated} onMessage={onMessage} />
  </Box>{isNote ? null : <Paper variant="outlined" sx={{ flex: "1 1 300px", maxWidth: 320 }}><AIAssistant code={snippet.code} title={snippet.title} language={snippet.language} /></Paper>}</Box>;
}

function VersionDialog({ snippet, open, onClose, onUpdated, onMessage }: { snippet: SnippetDetail; open: boolean; onClose: () => void; onUpdated: (snippet: SnippetDetail) => void; onMessage: (message: string) => void }): JSX.Element {
  const confirm = useConfirm();
  const [left, setLeft] = useState<number | undefined>(snippet.versions[1]?.version ?? snippet.versions[0]?.version);
  const [right, setRight] = useState<number | undefined>(snippet.versions[0]?.version);
  const [diff, setDiff] = useState<DiffLine[]>([]);
  const compare = async () => { if (left === undefined || right === undefined) return; try { setDiff(await window.snipage.snippets.compare(snippet.id, left, right)); } catch (error) { onMessage(error instanceof Error ? error.message : "No se pudieron comparar las versiones."); } };
  const restore = async (version: number) => { if (!(await confirm(`¿Restaurar la versión ${version}? Se creará una nueva versión.`))) return; try { const updated = await window.snipage.snippets.restoreVersion(snippet.id, version); onUpdated(updated); onMessage(`Versión ${version} restaurada.`); onClose(); } catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo restaurar."); } };
  return <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth><DialogTitle>Historial de versiones</DialogTitle><DialogContent dividers>{snippet.versions.length ? <Stack spacing={1}>{snippet.versions.map((version) => <Paper key={version.id} variant="outlined" sx={{ p: 1.25, display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}><Chip label={`v${version.version}`} color={version.version === snippet.versions[0]?.version ? "primary" : "default"} /><Box sx={{ flex: 1, minWidth: 160 }}><Typography variant="body2">{version.description || "Sin descripción"}</Typography><Typography variant="caption" color="text.secondary">{new Date(version.createdAt).toLocaleString("es-ES")}</Typography></Box><Button size="small" onClick={() => setLeft(version.version)}>Izquierda</Button><Button size="small" onClick={() => setRight(version.version)}>Derecha</Button><Button size="small" color="warning" onClick={() => restore(version.version)}>Restaurar</Button></Paper>)}</Stack> : <Typography color="text.secondary" variant="body2">Todavía no hay versiones guardadas de este snippet.</Typography>}{left !== undefined && right !== undefined ? <Box sx={{ mt: 2 }}><Button variant="outlined" onClick={compare}>Comparar v{left} con v{right}</Button>{diff.length ? <Box sx={{ mt: 1, border: "1px solid rgba(148,163,184,.2)", borderRadius: 1, maxHeight: 260, overflow: "auto" }}>{diff.map((line, index) => <Box key={`${index}-${line.value}`} className={`diff-line ${line.type === "added" ? "diff-added" : line.type === "removed" ? "diff-removed" : ""}`}>{line.type === "added" ? "+ " : line.type === "removed" ? "- " : "  "}{line.value}</Box>)}</Box> : null}</Box> : null}</DialogContent><DialogActions><Button onClick={onClose}>Cerrar</Button></DialogActions></Dialog>;
}