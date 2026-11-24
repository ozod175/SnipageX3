import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import { AddPhotoAlternate, Attachment, Close, Code as CodeIcon, NoteAlt, Save, Star, StarBorder } from "@mui/icons-material";
import { Autocomplete, Box, Button, Chip, FormControl, IconButton, InputLabel, MenuItem, Paper, Select, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography, useTheme } from "@mui/material";
import type { Monaco } from "@monaco-editor/react";
import type { editor as MonacoEditorNs } from "monaco-editor";
import type { ClienteDto, ModuleDto, SnippetDetail, SnippetDraft, SnippetKind, SnippetSummary, TagDto } from "../../shared/types";
import { LANGUAGES } from "../../shared/types";
import { isOfferedLanguage, languageLabel, monacoLanguageFor, normalizeLanguage, TEXT_LANGUAGE } from "../../shared/languages";
import { isRichContent, plainTextToRichHtml, richHtmlToPlainText } from "../../shared/rich-text";
import { useConfirm } from "../hooks/useConfirm";
import { richHtmlForDisplay, richHtmlForStorage } from "../utils/rich-text";
import { ensureMonaco } from "../monaco-setup";
import { AIAssistant } from "./AIAssistant";
import { RichTextEditor, type RichTextEditorHandle } from "./RichTextEditor";

const emptyDraft = (presetClienteId?: string, presetModuleId?: string, kind: SnippetKind = "snippet"): SnippetDraft => ({ title: "", description: "", kind, clienteId: presetClienteId ?? null, moduleId: presetModuleId ?? null, language: kind === "note" ? TEXT_LANGUAGE : "sage-x3", code: "", notes: "", compatibility: "", author: "", favorite: false, difficulty: "intermedio", tagIds: [], relatedIds: [] });

export function SnippetEditor({ modules, tags, initial, presetClienteId, presetModuleId, presetKind, onSaved, onCancel, onMessage }: { modules: ModuleDto[]; tags: TagDto[]; initial: SnippetDetail | null; presetClienteId?: string; presetModuleId?: string; presetKind?: SnippetKind; onSaved: (snippet: SnippetDetail) => void; onCancel: () => void; onMessage: (message: string) => void }): JSX.Element {
  const confirm = useConfirm();
  const monacoTheme = useTheme().palette.mode === "dark" ? "snipage-dark" : "snipage-light";
  const [draft, setDraft] = useState<SnippetDraft>(() => initial ? detailToDraft(initial) : emptyDraft(presetClienteId, presetModuleId, presetKind));
  const [attachments, setAttachments] = useState(initial?.attachments ?? []);
  const [relatedOptions, setRelatedOptions] = useState<SnippetSummary[]>([]);
  const [clientes, setClientes] = useState<ClienteDto[]>([]);
  const [saving, setSaving] = useState(false);
  const editorRef = useRef<MonacoEditorNs.IStandaloneCodeEditor | null>(null);
  const richRef = useRef<RichTextEditorHandle | null>(null);
  // Lenguaje que tenía el contenido como snippet, para recuperarlo si se vuelve a cambiar de tipo.
  const lastCodeLanguage = useRef<string>(initial && initial.kind === "snippet" ? initial.language : "sage-x3");
  const handleEditorMount: OnMount = (editor) => { editorRef.current = editor; };
  const isNote = draft.kind === "note";
  // Monaco va incluido en la app (sin CDN); se carga la primera vez que hace falta el editor de código.
  const [monacoReady, setMonacoReady] = useState(false);
  useEffect(() => { if (!isNote && !monacoReady) void ensureMonaco().then(() => setMonacoReady(true)).catch(() => onMessage("No se pudo cargar el editor de código.")); }, [isNote, monacoReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void window.snipage.snippets.list({ pageSize: 100 }).then((value) => setRelatedOptions(value.data.filter((snippet) => snippet.id !== initial?.id))); }, [initial?.id]);
  useEffect(() => { void window.snipage.clientes.list().then(setClientes); }, []);

  const userTags = useMemo(() => tags.filter((tag) => !tag.system), [tags]);
  const selectedTags = useMemo(() => userTags.filter((tag) => draft.tagIds.includes(tag.id)), [draft.tagIds, userTags]);
  const selectedRelated = useMemo(() => relatedOptions.filter((snippet) => draft.relatedIds.includes(snippet.id)), [draft.relatedIds, relatedOptions]);
  const modulesForCliente = useMemo(() => modules.filter((module) => module.clienteId === draft.clienteId), [modules, draft.clienteId]);
  const update = <K extends keyof SnippetDraft>(key: K, value: SnippetDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const changeCliente = (clienteId: string) => setDraft((current) => ({
    ...current,
    clienteId: clienteId || null,
    moduleId: modules.some((module) => module.id === current.moduleId && module.clienteId === clienteId) ? current.moduleId : null
  }));

  // El selector solo ofrece LANGUAGES; si el registro es antiguo (batch/html/css) se muestra su valor como texto neutro.
  const currentLanguage = normalizeLanguage(draft.language);
  const legacyLanguage = !isNote && !isOfferedLanguage(currentLanguage) ? currentLanguage : null;

  /** Cambia la clasificación (Snippet ⇄ Nota) sin perder contenido; el servicio actualiza la etiqueta de sistema al guardar. */
  const changeKind = async (next: SnippetKind) => {
    if (next === draft.kind) return;
    if (next === "note") {
      const plain = editorRef.current?.getValue() ?? draft.code;
      lastCodeLanguage.current = normalizeLanguage(draft.language);
      setDraft((current) => ({ ...current, kind: "note", language: TEXT_LANGUAGE, code: isRichContent(plain) ? plain : plainTextToRichHtml(plain) }));
      return;
    }
    const html = richRef.current?.getHtml() ?? "";
    const rich = html || (isRichContent(draft.code) ? draft.code : "");
    const hasFormatting = /<(img|h[1-6]|ul|ol|table|blockquote|a|b|strong|i|em|u)\b/i.test(rich);
    if (hasFormatting && !(await confirm("Al convertir la nota en snippet se guardará su contenido como texto sin formato (se pierden el formato y las capturas). La versión anterior queda disponible en el Historial. ¿Continuar?"))) return;
    setDraft((current) => ({ ...current, kind: "snippet", language: lastCodeLanguage.current || "sage-x3", code: rich ? richHtmlToPlainText(rich) : "" }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const code = isNote ? richHtmlForStorage(richRef.current?.getHtml() ?? "") : editorRef.current?.getValue() ?? draft.code;
      const saved = await window.snipage.snippets.save({ ...draft, code, tagIds: draft.tagIds.filter((id) => userTags.some((tag) => tag.id === id)) });
      onSaved(saved);
      onMessage(isNote ? "Nota guardada." : "Snippet guardado.");
    }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo guardar."); }
    finally { setSaving(false); }
  };
  const addAttachment = async () => {
    if (!draft.id) { onMessage("Guarda el contenido antes de añadir archivos."); return; }
    try { const attachment = await window.snipage.snippets.addAttachment(draft.id); if (attachment) setAttachments((items) => [...items, attachment]); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo añadir el adjunto."); }
  };
  const removeAttachment = async (attachmentId: string) => {
    if (!(await confirm("¿Eliminar este archivo adjunto?"))) return;
    try { await window.snipage.snippets.removeAttachment(attachmentId); setAttachments((items) => items.filter((item) => item.id !== attachmentId)); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo eliminar el adjunto."); }
  };

  const tagsField = <Autocomplete multiple options={userTags} value={selectedTags} getOptionLabel={(tag) => tag.name} onChange={(_, value) => update("tagIds", value.map((tag) => tag.id))} renderInput={(params) => <TextField {...params} label="Etiquetas adicionales" />} renderTags={(value, getTagProps) => value.map((tag, index) => <Chip {...getTagProps({ index })} key={tag.id} size="small" label={tag.name} sx={{ borderLeft: `4px solid ${tag.color}` }} />)} />;
  const kindIcon = (kind: SnippetKind) => kind === "note" ? <NoteAlt fontSize="small" sx={{ color: "#E0A458" }} /> : <CodeIcon fontSize="small" sx={{ color: "#7FA88F" }} />;
  // Agrupado por tipo (Snippets / Notas) y con icono, para saber qué es cada elemento.
  const sortedRelated = [...relatedOptions].sort((a, b) => a.kind.localeCompare(b.kind) * -1 || a.title.localeCompare(b.title));
  const relatedField = <Autocomplete multiple options={sortedRelated} value={selectedRelated} groupBy={(item) => item.kind === "note" ? "Notas" : "Snippets"} getOptionLabel={(item) => item.title} isOptionEqualToValue={(option, value) => option.id === value.id} onChange={(_, value) => update("relatedIds", value.map((item) => item.id))} renderOption={(props, item) => <Box component="li" {...props} key={item.id} sx={{ display: "flex", gap: 1, alignItems: "center" }}>{kindIcon(item.kind)}<Box sx={{ minWidth: 0 }}><Typography variant="body2" noWrap>{item.title}</Typography>{item.module?.name ? <Typography variant="caption" color="text.secondary" noWrap>{item.cliente?.nombre ? `${item.cliente.nombre} › ` : ""}{item.module.name}</Typography> : null}</Box></Box>} renderTags={(value, getTagProps) => value.map((item, index) => <Chip {...getTagProps({ index })} key={item.id} size="small" icon={kindIcon(item.kind)} label={item.title} />)} renderInput={(params) => <TextField {...params} label="Relacionado con" />} />;

  return <Box sx={{ minWidth: 0 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" rowGap={1} sx={{ mb: 2 }}>
      <Stack direction="row" alignItems="center" spacing={2}>
        <Typography variant="h6">{draft.id ? (isNote ? "Editar nota" : "Editar snippet") : (isNote ? "Nueva nota" : "Nuevo snippet")}</Typography>
        <ToggleButtonGroup size="small" exclusive value={draft.kind ?? "snippet"} onChange={(_, value: SnippetKind | null) => { if (value) void changeKind(value); }}>
          <ToggleButton value="snippet"><CodeIcon fontSize="small" sx={{ mr: .5 }} />Snippet</ToggleButton>
          <ToggleButton value="note"><NoteAlt fontSize="small" sx={{ mr: .5 }} />Nota</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      <Stack direction="row" spacing={.5}><Tooltip title="Favorito"><IconButton color={draft.favorite ? "warning" : "default"} onClick={() => update("favorite", !draft.favorite)}>{draft.favorite ? <Star /> : <StarBorder />}</IconButton></Tooltip><Button size="small" onClick={onCancel}>Cancelar</Button><Button size="small" variant="contained" startIcon={<Save />} disabled={saving} onClick={save}>Guardar</Button></Stack>
    </Stack>

    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 1.75, mb: 2 }}>
      <TextField sx={{ gridColumn: "span 2" }} required label="Título" value={draft.title} onChange={(event) => update("title", event.target.value)} />
      <FormControl fullWidth required={!isNote}><InputLabel>Cliente</InputLabel><Select label="Cliente" value={draft.clienteId || ""} onChange={(event) => changeCliente(event.target.value)}>{isNote ? <MenuItem value=""><em>Sin cliente (General)</em></MenuItem> : null}{clientes.map((cliente) => <MenuItem key={cliente.id} value={cliente.id}>{cliente.nombre}</MenuItem>)}</Select></FormControl>
      <FormControl fullWidth required={!isNote} disabled={!draft.clienteId}><InputLabel>Módulo</InputLabel><Select label="Módulo" value={draft.moduleId || ""} onChange={(event) => update("moduleId", event.target.value || null)}>{isNote ? <MenuItem value=""><em>Sin módulo (Sin clasificar)</em></MenuItem> : null}{modulesForCliente.map((module) => <MenuItem key={module.id} value={module.id}>{module.name}</MenuItem>)}</Select></FormControl>

      <TextField sx={{ gridColumn: "span 2" }} label="Descripción" multiline minRows={2} value={draft.description} onChange={(event) => update("description", event.target.value)} />
      {isNote
        ? <Box sx={{ gridColumn: "span 2" }}>{tagsField}</Box>
        : <>
          <FormControl fullWidth><InputLabel>Lenguaje</InputLabel><Select label="Lenguaje" value={currentLanguage} onChange={(event) => update("language", event.target.value)}>{LANGUAGES.map((language) => <MenuItem key={language} value={language}>{languageLabel(language)}</MenuItem>)}{legacyLanguage ? <MenuItem value={legacyLanguage} disabled>{languageLabel(legacyLanguage)}</MenuItem> : null}</Select></FormControl>
          {tagsField}
        </>}

      {isNote ? <Box sx={{ gridColumn: "span 4" }}>{relatedField}</Box> : <>
        <FormControl fullWidth><InputLabel>Dificultad</InputLabel><Select label="Dificultad" value={draft.difficulty} onChange={(event) => update("difficulty", event.target.value)}><MenuItem value="básico">Básico</MenuItem><MenuItem value="intermedio">Intermedio</MenuItem><MenuItem value="avanzado">Avanzado</MenuItem></Select></FormControl>
        <TextField label="Compatibilidad" value={draft.compatibility} onChange={(event) => update("compatibility", event.target.value)} />
        <TextField label="Autor" value={draft.author} onChange={(event) => update("author", event.target.value)} />
        {relatedField}
      </>}
    </Box>

    {isNote
      ? <Box>
        <Typography variant="subtitle2" sx={{ mb: .75 }}>Contenido de la nota</Typography>
        <RichTextEditor ref={richRef} initialHtml={richHtmlForDisplay(draft.code)} onMessage={onMessage} />
      </Box>
      : <>
        <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 7fr) minmax(280px, 3fr)", gap: 2 }}>
          <Box>
            <Typography variant="subtitle2" sx={{ mb: .75 }}>Código</Typography>
            <Box className="editor-frame">{!monacoReady ? <Box sx={{ height: 520, display: "grid", placeItems: "center", color: "text.secondary" }}>Cargando editor…</Box> : <Editor height="520px" theme={monacoTheme} language={monacoLanguageFor(draft.language)} defaultValue={draft.code} beforeMount={configureMonaco} onMount={handleEditorMount} onChange={(value) => update("code", value ?? "")} options={{ minimap: { enabled: true }, fontSize: 13, lineNumbers: "on", automaticLayout: true, wordWrap: "on", find: { addExtraSpaceOnTop: false } }} />}</Box>
          </Box>
          <Paper variant="outlined" sx={{ height: 520 + 26, overflow: "auto" }}><AIAssistant code={draft.code} title={draft.title} language={draft.language} /></Paper>
        </Box>
        <TextField fullWidth label="Notas y documentación" multiline minRows={4} sx={{ mt: 2 }} value={draft.notes} onChange={(event) => update("notes", event.target.value)} />
      </>}

    <Paper variant="outlined" sx={{ mt: 2, p: 1.5 }}><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="subtitle2">Imágenes y archivos adjuntos</Typography><Button size="small" startIcon={<AddPhotoAlternate />} onClick={addAttachment}>Adjuntar</Button></Stack>{attachments.length ? <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1 }}>{attachments.map((item) => <Chip key={item.id} icon={<Attachment />} label={item.filename} onDelete={() => void removeAttachment(item.id)} deleteIcon={<Tooltip title="Eliminar adjunto"><Close fontSize="small" /></Tooltip>} />)}</Stack> : <Typography variant="caption" color="text.secondary">No hay adjuntos. Las imágenes se incorporan como archivos locales.</Typography>}</Paper>
  </Box>;
}

function detailToDraft(item: SnippetDetail): SnippetDraft { return { id: item.id, title: item.title, description: item.description, kind: item.kind, clienteId: item.cliente?.id ?? null, moduleId: item.moduleId, language: item.language, code: item.code, notes: item.notes, compatibility: item.compatibility, author: item.author, favorite: item.favorite, difficulty: item.difficulty, tagIds: item.tags.filter((tag) => !tag.system).map((tag) => tag.id), relatedIds: item.related.map((related) => related.id) }; }

const configureMonaco: BeforeMount = (monaco: Monaco) => {
  monaco.languages.register({ id: "sage-x3" });
  monaco.languages.setMonarchTokensProvider("sage-x3", { tokenizer: { root: [[/\*.*/, "comment"], [/^\s*\$[A-Za-z0-9_]+/, "type.identifier"], [/\b(Funprog|Subprog|Local|Global|If|Then|Else|Endif|For|Next|While|Wend|Return|Call|Gosub|Read|Write|Filter|Raz|Open|Close|Onerrgo|Case|When|Endcase)\b/, "keyword"], [/[A-Z][A-Z0-9_]+/, "variable"], [/[0-9]+/, "number"], [/"[^"\n]*"/, "string"]] } });
  monaco.editor.defineTheme("snipage-dark", { base: "vs-dark", inherit: true, rules: [{ token: "keyword", foreground: "C792EA" }, { token: "type.identifier", foreground: "82AAFF" }, { token: "variable", foreground: "C3E88D" }], colors: { "editor.background": "#0D1216" } });
  monaco.editor.defineTheme("snipage-light", { base: "vs", inherit: true, rules: [{ token: "keyword", foreground: "7B4FC9" }, { token: "type.identifier", foreground: "2F5FBF" }, { token: "variable", foreground: "3B7A3E" }], colors: { "editor.background": "#E9EEEC" } });
};
