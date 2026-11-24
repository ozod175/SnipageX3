import { useEffect, useMemo, useState, type JSX } from "react";
import Editor, { type BeforeMount } from "@monaco-editor/react";
import { AddPhotoAlternate, Attachment, Save, Star, StarBorder } from "@mui/icons-material";
import { Autocomplete, Box, Button, Chip, Divider, FormControl, IconButton, InputLabel, MenuItem, Paper, Select, Stack, TextField, Tooltip, Typography } from "@mui/material";
import type { Monaco } from "@monaco-editor/react";
import type { ClienteDto, ModuleDto, SnippetDetail, SnippetDraft, SnippetLanguage, SnippetSummary, TagDto } from "../../shared/types";
import { LANGUAGES } from "../../shared/types";
import { AIAssistant } from "./AIAssistant";

const emptyDraft = (): SnippetDraft => ({ title: "", description: "", clienteId: null, moduleId: null, language: "sage-x3", code: "", notes: "", compatibility: "", author: "", favorite: false, difficulty: "intermedio", tagIds: [], relatedIds: [] });

export function SnippetEditor({ modules, tags, initial, onSaved, onCancel, onMessage }: { modules: ModuleDto[]; tags: TagDto[]; initial: SnippetDetail | null; onSaved: (snippet: SnippetDetail) => void; onCancel: () => void; onMessage: (message: string) => void }): JSX.Element {
  const [draft, setDraft] = useState<SnippetDraft>(() => initial ? detailToDraft(initial) : emptyDraft());
  const [attachments, setAttachments] = useState(initial?.attachments ?? []);
  const [relatedOptions, setRelatedOptions] = useState<SnippetSummary[]>([]);
  const [clientes, setClientes] = useState<ClienteDto[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => { void window.snipage.snippets.list({ pageSize: 100 }).then((value) => setRelatedOptions(value.data.filter((snippet) => snippet.id !== initial?.id))); }, [initial?.id]);
  useEffect(() => { void window.snipage.clientes.list().then(setClientes); }, []);

  const selectedTags = useMemo(() => tags.filter((tag) => draft.tagIds.includes(tag.id)), [draft.tagIds, tags]);
  const selectedRelated = useMemo(() => relatedOptions.filter((snippet) => draft.relatedIds.includes(snippet.id)), [draft.relatedIds, relatedOptions]);
  const modulesForCliente = useMemo(() => modules.filter((module) => module.clienteId === draft.clienteId), [modules, draft.clienteId]);
  const update = <K extends keyof SnippetDraft>(key: K, value: SnippetDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const changeCliente = (clienteId: string) => setDraft((current) => ({
    ...current,
    clienteId: clienteId || null,
    moduleId: modules.some((module) => module.id === current.moduleId && module.clienteId === clienteId) ? current.moduleId : null
  }));
  const save = async () => {
    setSaving(true);
    try { onSaved(await window.snipage.snippets.save(draft)); onMessage("Snippet guardado y versión creada."); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo guardar el snippet."); }
    finally { setSaving(false); }
  };
  const addAttachment = async () => {
    if (!draft.id) { onMessage("Guarda el snippet antes de añadir archivos."); return; }
    try { const attachment = await window.snipage.snippets.addAttachment(draft.id); if (attachment) setAttachments((items) => [...items, attachment]); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo añadir el adjunto."); }
  };

  return <Box sx={{ minWidth: 0 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}><Box><Typography variant="h6">{draft.id ? "Editar snippet" : "Nuevo snippet"}</Typography><Typography variant="caption" color="text.secondary">Cada guardado conserva una versión del código.</Typography></Box><Stack direction="row" spacing={.5}><Tooltip title="Favorito"><IconButton color={draft.favorite ? "warning" : "default"} onClick={() => update("favorite", !draft.favorite)}>{draft.favorite ? <Star /> : <StarBorder />}</IconButton></Tooltip><Button size="small" onClick={onCancel}>Cancelar</Button><Button size="small" variant="contained" startIcon={<Save />} disabled={saving} onClick={save}>Guardar</Button></Stack></Stack>

    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 1.75, mb: 2 }}>
      <TextField sx={{ gridColumn: "span 2" }} required label="Título" value={draft.title} onChange={(event) => update("title", event.target.value)} />
      <FormControl fullWidth required><InputLabel>Cliente</InputLabel><Select label="Cliente" value={draft.clienteId || ""} onChange={(event) => changeCliente(event.target.value)}>{clientes.map((cliente) => <MenuItem key={cliente.id} value={cliente.id}>{cliente.nombre}</MenuItem>)}</Select></FormControl>
      <FormControl fullWidth required disabled={!draft.clienteId}><InputLabel>Módulo</InputLabel><Select label="Módulo" value={draft.moduleId || ""} onChange={(event) => update("moduleId", event.target.value || null)}>{modulesForCliente.map((module) => <MenuItem key={module.id} value={module.id}>{module.name}</MenuItem>)}</Select></FormControl>

      <TextField sx={{ gridColumn: "span 2" }} label="Descripción" multiline minRows={2} value={draft.description} onChange={(event) => update("description", event.target.value)} />
      <FormControl fullWidth><InputLabel>Lenguaje</InputLabel><Select label="Lenguaje" value={draft.language} onChange={(event) => update("language", event.target.value as SnippetLanguage)}>{LANGUAGES.map((language) => <MenuItem key={language} value={language}>{language}</MenuItem>)}</Select></FormControl>
      <Autocomplete multiple options={tags} value={selectedTags} getOptionLabel={(tag) => tag.name} onChange={(_, value) => update("tagIds", value.map((tag) => tag.id))} renderInput={(params) => <TextField {...params} label="Etiquetas" />} renderTags={(value, getTagProps) => value.map((tag, index) => <Chip {...getTagProps({ index })} key={tag.id} size="small" label={tag.name} sx={{ borderLeft: `4px solid ${tag.color}` }} />)} />

      <FormControl fullWidth><InputLabel>Dificultad</InputLabel><Select label="Dificultad" value={draft.difficulty} onChange={(event) => update("difficulty", event.target.value)}><MenuItem value="básico">Básico</MenuItem><MenuItem value="intermedio">Intermedio</MenuItem><MenuItem value="avanzado">Avanzado</MenuItem></Select></FormControl>
      <TextField label="Compatibilidad" value={draft.compatibility} onChange={(event) => update("compatibility", event.target.value)} />
      <TextField label="Autor" value={draft.author} onChange={(event) => update("author", event.target.value)} />
      <Autocomplete multiple options={relatedOptions} value={selectedRelated} getOptionLabel={(item) => item.title} onChange={(_, value) => update("relatedIds", value.map((item) => item.id))} renderInput={(params) => <TextField {...params} label="Snippet relacionado" />} />
    </Box>

    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(360px, 460px)", gap: 2 }}>
      <Box>
        <Typography variant="subtitle2" sx={{ mb: .75 }}>Código</Typography>
        <Box className="editor-frame"><Editor height="520px" theme="snipage-dark" language={monacoLanguage(draft.language)} value={draft.code} beforeMount={configureMonaco} onChange={(value) => update("code", value ?? "")} options={{ minimap: { enabled: true }, fontSize: 13, lineNumbers: "on", automaticLayout: true, wordWrap: "on", find: { addExtraSpaceOnTop: false } }} /></Box>
      </Box>
      <Paper variant="outlined" sx={{ height: 520 + 26, overflow: "auto" }}><AIAssistant /></Paper>
    </Box>

    <TextField fullWidth label="Notas y documentación" multiline minRows={4} sx={{ mt: 2 }} value={draft.notes} onChange={(event) => update("notes", event.target.value)} />
    <Paper variant="outlined" sx={{ mt: 2, p: 1.5 }}><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="subtitle2">Imágenes y archivos adjuntos</Typography><Button size="small" startIcon={<AddPhotoAlternate />} onClick={addAttachment}>Adjuntar</Button></Stack>{attachments.length ? <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1 }}>{attachments.map((item) => <Chip key={item.id} icon={<Attachment />} label={item.filename} />)}</Stack> : <Typography variant="caption" color="text.secondary">No hay adjuntos. Las imágenes se incorporan como archivos locales.</Typography>}</Paper>
  </Box>;
}

function detailToDraft(item: SnippetDetail): SnippetDraft { return { id: item.id, title: item.title, description: item.description, clienteId: item.cliente?.id ?? null, moduleId: item.moduleId, language: item.language as SnippetLanguage, code: item.code, notes: item.notes, compatibility: item.compatibility, author: item.author, favorite: item.favorite, difficulty: item.difficulty, tagIds: item.tags.map((tag) => tag.id), relatedIds: item.related.map((related) => related.id) }; }

function monacoLanguage(language: SnippetLanguage): string { return ({ "sage-x3": "sage-x3", "oracle-sql": "sql", plsql: "sql", batch: "bat" } as Partial<Record<SnippetLanguage, string>>)[language] || language; }

const configureMonaco: BeforeMount = (monaco: Monaco) => {
  monaco.languages.register({ id: "sage-x3" });
  monaco.languages.setMonarchTokensProvider("sage-x3", { tokenizer: { root: [[/\*.*/, "comment"], [/^\s*\$[A-Za-z0-9_]+/, "type.identifier"], [/\b(Funprog|Subprog|Local|Global|If|Then|Else|Endif|For|Next|While|Wend|Return|Call|Gosub|Read|Write|Filter|Raz|Open|Close|Onerrgo|Case|When|Endcase)\b/, "keyword"], [/[A-Z][A-Z0-9_]+/, "variable"], [/[0-9]+/, "number"], [/"[^"\n]*"/, "string"]] } });
  monaco.editor.defineTheme("snipage-dark", { base: "vs-dark", inherit: true, rules: [{ token: "keyword", foreground: "C792EA" }, { token: "type.identifier", foreground: "82AAFF" }, { token: "variable", foreground: "C3E88D" }], colors: { "editor.background": "#0D1216" } });
};

