import { useEffect, useState, type JSX } from "react";
import { AutoAwesome, Backup, FolderOpen, OpenInNew, RestartAlt, Save, SystemUpdateAlt, WifiTethering } from "@mui/icons-material";
import {
  Alert, Autocomplete, Box, Button, Checkbox, Chip, Divider, FormControlLabel, LinearProgress, MenuItem,
  Paper, Stack, Switch, TextField, Typography
} from "@mui/material";
import type { AiModelInfo, AiStatus, AppSettings, BackupInfo, GlossaryFileStatus, PromptsFileStatus } from "../../shared/types";
import { GLOSSARY_DEFAULT_MAX_CHARS, GLOSSARY_MAX_MAX_CHARS, GLOSSARY_MIN_MAX_CHARS } from "../../shared/glossary";
import type { UpdateState } from "../../shared/updates";
import { useConfirm } from "../hooks/useConfirm";

export function SettingsPanel({ initial, updateState, onInstallUpdate, onSaved, onMessage, onThemePreview }: {
  initial: AppSettings; onSaved: (value: AppSettings) => void; onMessage: (message: string) => void;
  /** Estado de las actualizaciones automáticas (lo mantiene App para poder avisar en cualquier pantalla). */
  updateState: UpdateState | null; onInstallUpdate: () => void;
  /** Aplica el tema al instante (vista previa); `null` la descarta y vuelve al tema guardado. */
  onThemePreview?: (theme: AppSettings["theme"] | null) => void
}): JSX.Element {
  const confirm = useConfirm();
  const [settings, setSettings] = useState(initial);
  const [prompts, setPrompts] = useState<PromptsFileStatus | null>(null);
  const [glossary, setGlossary] = useState<GlossaryFileStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [saving, setSaving] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [checkingAi, setCheckingAi] = useState(false);
  const [models, setModels] = useState<AiModelInfo[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [updateToken, setUpdateToken] = useState("");
  const [savingToken, setSavingToken] = useState(false);

  const loadBackups = () => void window.snipage.backups.list().then(setBackups).catch((error: unknown) => onMessage(error instanceof Error ? error.message : "No se pudieron cargar los backups."));
  useEffect(loadBackups, []);

  const testAi = () => {
    setCheckingAi(true);
    window.snipage.ai.status().then(setAiStatus).finally(() => setCheckingAi(false));
  };
  useEffect(testAi, []);

  // Carga perezosa de los modelos disponibles en Groq: sólo se pide al abrir
  // el desplegable (o al pulsar "Actualizar"), nunca de forma automática al
  // montar el panel, para no disparar peticiones innecesarias.
  const loadModels = () => {
    if (loadingModels) return;
    setLoadingModels(true);
    setModelsError(null);
    window.snipage.ai.models()
      .then(setModels)
      .catch((error: unknown) => setModelsError(error instanceof Error ? error.message : "No se pudieron cargar los modelos de Groq."))
      .finally(() => setLoadingModels(false));
  };

  const errorText = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);
  const loadPrompts = () => void window.snipage.prompts.status().then(setPrompts).catch((error: unknown) => onMessage(errorText(error, "No se pudo comprobar el fichero de instrucciones de la IA.")));
  useEffect(loadPrompts, []);
  // La ruta se guarda en cuanto se elige un fichero válido (no hace falta pulsar «Guardar configuración»).
  const choosePrompts = async () => {
    try {
      const result = await window.snipage.prompts.choose();
      setPrompts(result.status);
      if (result.error) onMessage(`Fichero rechazado: ${result.error}`);
      else if (result.changed) onMessage("Fichero de instrucciones de la IA seleccionado.");
    } catch (error) { onMessage(errorText(error, "No se pudo seleccionar el fichero.")); }
  };
  const openPrompts = async () => {
    try { await window.snipage.prompts.open(); }
    catch (error) { onMessage(errorText(error, "No se pudo abrir el fichero.")); loadPrompts(); }
  };
  const restorePrompts = async () => {
    if (!(await confirm("Se volverá al fichero predeterminado de instrucciones de la IA (se sobrescribe prompts.md de la carpeta de datos; si ya existía, se guarda antes una copia prompts.backup-…md). ¿Continuar?"))) return;
    try { setPrompts(await window.snipage.prompts.restoreDefault()); onMessage("Instrucciones de la IA restauradas al fichero predeterminado."); }
    catch (error) { onMessage(errorText(error, "No se pudo restaurar el fichero predeterminado.")); }
  };

  const loadGlossary = () => void window.snipage.glossary.status().then(setGlossary).catch((error: unknown) => onMessage(errorText(error, "No se pudo comprobar el fichero de glosario de la IA.")));
  useEffect(loadGlossary, []);
  // Como prompts.md, la ruta se guarda en cuanto se elige un fichero legible (sin pulsar «Guardar configuración»).
  const chooseGlossary = async () => {
    try {
      const result = await window.snipage.glossary.choose();
      setGlossary(result.status);
      if (result.error) onMessage(`Fichero rechazado: ${result.error}`);
      else if (result.changed) onMessage("Fichero de glosario de la IA seleccionado.");
    } catch (error) { onMessage(errorText(error, "No se pudo seleccionar el fichero de glosario.")); }
  };
  const openGlossary = async () => {
    try { await window.snipage.glossary.open(); }
    catch (error) { onMessage(errorText(error, "No se pudo abrir el fichero de glosario.")); loadGlossary(); }
  };
  const useGlossaryPath = async (mode: "default" | "none") => {
    try { setGlossary(await window.snipage.glossary.usePath(mode)); }
    catch (error) { onMessage(errorText(error, "No se pudo cambiar la ruta del glosario.")); }
  };

  // Como las rutas de prompts/glosario, el token se guarda al momento (cifrado), sin pulsar «Guardar configuración».
  const saveUpdateToken = async (value: string) => {
    setSavingToken(true);
    try {
      await window.snipage.updates.setToken(value);
      setUpdateToken("");
      onMessage(value.trim() ? "Token guardado. Comprobando actualizaciones…" : "Token eliminado.");
    } catch (error) { onMessage(errorText(error, "No se pudo guardar el token.")); }
    finally { setSavingToken(false); }
  };
  const checkUpdates = async () => {
    try { await window.snipage.updates.check(); }
    catch (error) { onMessage(errorText(error, "No se pudo comprobar si hay actualizaciones.")); }
  };

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => setSettings((current) => ({ ...current, [key]: value }));
  // Si se sale de Configuración sin guardar, se descarta la vista previa del tema.
  useEffect(() => () => onThemePreview?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (kind: "backup" | "export") => {
    const value = await window.snipage.settings.chooseDirectory(kind);
    if (value) update(kind === "backup" ? "backupPath" : "exportPath", value);
  };

  const save = async () => {
    setSaving(true);
    try {
      const value = await window.snipage.settings.save({
        ...settings,
        aiApiKey: apiKey.trim() ? apiKey.trim() : undefined
      });
      onSaved(value);
      setSettings((current) => ({ ...current, aiGlossaryMaxChars: value.aiGlossaryMaxChars })); // el servidor lo ajusta al rango válido
      setApiKey("");
      testAi();
      if (settings.databasePath !== initial.databasePath) onMessage("Configuración guardada. Reinicia la aplicación para usar la nueva ruta de base de datos.");
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "No se pudo guardar la configuración.");
    } finally {
      setSaving(false);
    }
  };

  const backup = async () => {
    try {
      await window.snipage.backups.create();
      onMessage("Backup creado correctamente.");
      loadBackups();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "No se pudo crear el backup.");
    }
  };

  const restore = async (path: string) => {
    try {
      await window.snipage.backups.restore(path);
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "No se pudo restaurar el backup.");
    }
  };

  const modelOptions = models.length ? models.map((model) => model.id) : settings.aiModel ? [settings.aiModel] : [];

  return <Box sx={{ maxWidth: 920 }}>
    <Typography variant="h5" sx={{ mb: .5 }}>Configuración</Typography>
    <Typography color="text.secondary" sx={{ mb: 2.5 }}>Preferencias locales de Snipage X3.</Typography>
    <Paper variant="outlined" sx={{ p: 2.5 }}>
      <Typography fontWeight={700}>General</Typography>
      <Stack spacing={2} sx={{ mt: 2 }}>
        <Stack direction="row" spacing={2}>
          <TextField select fullWidth label="Tema" value={settings.theme} onChange={(event) => { const value = event.target.value as AppSettings["theme"]; update("theme", value); onThemePreview?.(value); }}>
            <MenuItem value="dark">Oscuro</MenuItem>
            <MenuItem value="light">Claro</MenuItem>
            <MenuItem value="system">Sistema</MenuItem>
          </TextField>
          <TextField
            select fullWidth label="Al iniciar" value={settings.startupBehavior}
            onChange={(event) => update("startupBehavior", event.target.value as AppSettings["startupBehavior"])}
            helperText="Qué mostrar al abrir la aplicación."
          >
            <MenuItem value="dashboard">Dashboard</MenuItem>
            <MenuItem value="lastClient">Último cliente</MenuItem>
            <MenuItem value="lastLocation">Última ubicación</MenuItem>
          </TextField>
        </Stack>
        <FormControlLabel
          control={<Switch checked={settings.restoreWindowBounds} onChange={(event) => update("restoreWindowBounds", event.target.checked)} />}
          label="Restaurar tamaño y posición de la ventana"
        />
        <TextField fullWidth label="Ruta de base de datos" helperText="Se aplicará después de reiniciar." value={settings.databasePath} onChange={(event) => update("databasePath", event.target.value)} />
      </Stack>

      <Divider sx={{ my: 3 }} />
      <Stack direction="row" spacing={1} alignItems="center"><AutoAwesome fontSize="small" /><Typography fontWeight={700}>Asistente IA (Groq)</Typography></Stack>

      <Alert severity="info" icon={<WifiTethering />} sx={{ mt: 1.5 }}>
        Para usar el asistente necesitas una cuenta gratuita en Groq. Créala en https://console.groq.com y genera una API Key.
      </Alert>

      <Stack spacing={2} sx={{ mt: 2 }}>
        <FormControlLabel control={<Switch checked={settings.aiEnabled} onChange={(event) => update("aiEnabled", event.target.checked)} />} label="Activar Asistente IA" />
        <Stack direction="row" spacing={2}>
          <TextField
            fullWidth
            label="URL del asistente"
            value={settings.aiBaseUrl}
            onChange={(event) => update("aiBaseUrl", event.target.value)}
            helperText="Por defecto https://api.groq.com/openai/v1"
          />
          <Autocomplete
            fullWidth
            freeSolo
            loading={loadingModels}
            options={modelOptions}
            value={settings.aiModel}
            onOpen={loadModels}
            onInputChange={(_, value) => update("aiModel", value)}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Modelo"
                helperText={modelsError ?? "Se cargan al abrir el desplegable desde tu cuenta de Groq"}
                error={Boolean(modelsError)}
              />
            )}
          />
        </Stack>

        <Stack direction="row" spacing={1.5} alignItems="center">
          <Button size="small" variant="outlined" disabled={checkingAi} onClick={testAi}>{checkingAi ? "Comprobando..." : "Probar conexión"}</Button>
          <Button size="small" variant="text" disabled={loadingModels} onClick={loadModels}>{loadingModels ? "Cargando modelos..." : "Actualizar modelos"}</Button>
          {aiStatus ? <Alert severity={aiStatus.available ? "success" : "warning"} sx={{ flex: 1, py: 0 }}>{aiStatus.message}</Alert> : null}
        </Stack>

        <TextField
          fullWidth
          label="API Key de Groq"
          type="password"
          placeholder={settings.aiConfigured ? "API Key configurada; deja en blanco para no cambiarla" : "Pegar API Key de Groq"}
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          helperText="Puedes definirla también en la variable GROQ_API_KEY del archivo .env"
        />

        <Box>
          <TextField
            fullWidth
            label="Fichero de instrucciones de la IA"
            value={prompts?.path ?? ""}
            InputProps={{ readOnly: true }}
            error={Boolean(prompts && !prompts.valid)}
            helperText={prompts ? (prompts.valid ? (prompts.isDefault ? "Fichero predeterminado. Edítalo con el Bloc de notas: los cambios se aplican en la siguiente petición." : "Fichero personalizado. Los cambios se aplican en la siguiente petición.") : undefined) : "Comprobando…"}
          />
          <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
            <Button size="small" startIcon={<FolderOpen />} onClick={() => void choosePrompts()}>Seleccionar fichero</Button>
            <Button size="small" startIcon={<OpenInNew />} onClick={() => void openPrompts()}>Abrir fichero</Button>
          </Stack>
          {prompts && !prompts.valid ? <Alert severity="warning" sx={{ mt: 1 }} action={<Button color="inherit" size="small" startIcon={<RestartAlt />} onClick={() => void restorePrompts()}>Restaurar predeterminado</Button>}>{prompts.error}</Alert> : null}
          {prompts?.valid && !prompts.isDefault ? <Button size="small" sx={{ mt: .5 }} startIcon={<RestartAlt />} onClick={() => void restorePrompts()}>Volver al fichero predeterminado</Button> : null}
        </Box>

        <Box>
          <FormControlLabel
            control={<Checkbox checked={settings.aiGlossaryEnabled} onChange={(event) => update("aiGlossaryEnabled", event.target.checked)} />}
            label="Usar glosario de referencia (glosario.md)"
          />
          <TextField
            fullWidth
            label="Fichero de glosario de la IA"
            value={glossary?.path ?? ""}
            placeholder="Sin ruta: la IA trabaja sin glosario"
            InputProps={{ readOnly: true }}
            error={Boolean(glossary?.error)}
            helperText={!glossary ? "Comprobando…" : glossary.mode === "empty"
              ? "Sin ruta: la IA trabaja sin glosario."
              : glossary.error ? undefined
              : `${glossary.mode === "default" ? "Junto a prompts.md. " : "Fichero personalizado. "}${glossary.entryCount} entradas válidas (${glossary.alwaysCount} siempre incluidas). Se lee en cada petición y solo se envían las entradas cuyas claves aparecen en el código.`}
          />
          <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
            <Button size="small" startIcon={<FolderOpen />} onClick={() => void chooseGlossary()}>Seleccionar fichero</Button>
            <Button size="small" startIcon={<OpenInNew />} disabled={glossary?.mode === "empty"} onClick={() => void openGlossary()}>Abrir fichero</Button>
            {glossary && glossary.mode !== "empty" ? <Button size="small" color="inherit" onClick={() => void useGlossaryPath("none")}>Quitar ruta</Button> : null}
            {glossary && glossary.mode !== "default" ? <Button size="small" startIcon={<RestartAlt />} onClick={() => void useGlossaryPath("default")}>Ubicación predeterminada</Button> : null}
          </Stack>
          {glossary?.error ? <Alert severity="warning" sx={{ mt: 1 }}>{glossary.error} La IA trabajará sin glosario hasta que se corrija.</Alert> : null}
          {glossary?.warnings.length ? <Alert severity="info" sx={{ mt: 1 }}>{glossary.warnings.slice(0, 5).map((warning) => <div key={warning}>{warning}</div>)}{glossary.warnings.length > 5 ? <div>… y {glossary.warnings.length - 5} más (consulta el registro).</div> : null}</Alert> : null}
          <TextField
            sx={{ mt: 1.5, maxWidth: 360 }}
            type="number"
            label="Máximo de caracteres del glosario"
            value={settings.aiGlossaryMaxChars}
            onChange={(event) => update("aiGlossaryMaxChars", Number(event.target.value))}
            inputProps={{ min: GLOSSARY_MIN_MAX_CHARS, max: GLOSSARY_MAX_MAX_CHARS, step: 100 }}
            helperText={`Entre ${GLOSSARY_MIN_MAX_CHARS} y ${GLOSSARY_MAX_MAX_CHARS} (por defecto ${GLOSSARY_DEFAULT_MAX_CHARS}). Cuenta el bloque completo, cabecera incluida.`}
          />
        </Box>
      </Stack>

      <Divider sx={{ my: 3 }} />
      <Stack direction="row" spacing={1} alignItems="center"><SystemUpdateAlt fontSize="small" /><Typography fontWeight={700}>Actualizaciones</Typography></Stack>
      <Stack spacing={2} sx={{ mt: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Versión instalada: <b>{updateState?.currentVersion ?? "…"}</b>{updateState?.repo ? <> · Repositorio: <b>{updateState.repo}</b></> : null}
        </Typography>
        <FormControlLabel
          control={<Switch checked={settings.updateAutoCheck} onChange={(event) => update("updateAutoCheck", event.target.checked)} />}
          label="Buscar actualizaciones automáticamente (al abrir y cada 4 horas)"
        />
        <TextField
          fullWidth type="password" autoComplete="off" label="Token de GitHub (solo lectura)"
          placeholder={updateState?.tokenConfigured ? "Token configurado; pega otro para cambiarlo" : "github_pat_…"}
          value={updateToken} onChange={(event) => setUpdateToken(event.target.value)}
          helperText="Token «fine-grained» limitado a este repositorio, con permiso Contents: Read-only. Se guarda cifrado con Windows (DPAPI) y solo se envía a api.github.com."
        />
        <Stack direction="row" spacing={1}>
          <Button size="small" variant="outlined" disabled={savingToken || !updateToken.trim()} onClick={() => void saveUpdateToken(updateToken)}>Guardar token</Button>
          {updateState?.tokenConfigured ? <Button size="small" color="inherit" disabled={savingToken} onClick={() => void saveUpdateToken("")}>Quitar token</Button> : null}
        </Stack>
        {updateState ? <UpdateStatus state={updateState} onCheck={() => void checkUpdates()} onInstall={onInstallUpdate} /> : null}
      </Stack>

      <Divider sx={{ my: 3 }} />
      <Typography fontWeight={700}>Archivos y backups</Typography>

      <Stack direction="row" spacing={2} sx={{ mt: 2 }}>
        <TextField fullWidth label="Carpeta de backups" value={settings.backupPath} onChange={(event) => update("backupPath", event.target.value)} />
        <Button startIcon={<FolderOpen />} onClick={() => void choose("backup")}>Cambiar</Button>
      </Stack>
      <Stack direction="row" spacing={2} sx={{ mt: 2 }}>
        <TextField fullWidth label="Carpeta de exportaciones" value={settings.exportPath} onChange={(event) => update("exportPath", event.target.value)} />
        <Button startIcon={<FolderOpen />} onClick={() => void choose("export")}>Cambiar</Button>
      </Stack>
      <Button sx={{ mt: 2 }} variant="outlined" startIcon={<Backup />} onClick={() => void backup()}>Crear backup ahora</Button>
      <Stack spacing={1} sx={{ mt: 1.5 }}>
        {backups.slice(0, 5).map((item) => (
          <Box key={item.path} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Chip size="small" label={new Date(item.createdAt).toLocaleString("es-ES")} />
            <Typography variant="caption" sx={{ flex: 1 }}>{(item.size / 1024).toFixed(1)}KB</Typography>
            <Button size="small" color="warning" onClick={() => void restore(item.path)}>Restaurar</Button>
          </Box>
        ))}
        {!backups.length ? <Typography variant="caption" color="text.secondary">No hay copias disponibles.</Typography> : null}
      </Stack>
      <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 3 }}>
        <Button variant="contained" startIcon={<Save />} disabled={saving} onClick={() => void save()}>Guardar configuración</Button>
      </Box>
    </Paper>
  </Box>;
}

function UpdateStatus({ state, onCheck, onInstall }: { state: UpdateState; onCheck: () => void; onInstall: () => void }): JSX.Element {
  const busy = state.phase === "checking" || state.phase === "downloading";
  const checkedAt = state.lastCheckedAt ? ` Última comprobación: ${new Date(state.lastCheckedAt).toLocaleString("es-ES")}.` : "";
  return <Box>
    {state.phase === "disabled" ? <Alert severity="info">{state.message}</Alert> : null}
    {state.phase === "idle" ? <Alert severity="info">Todo listo. Pulsa «Buscar actualizaciones ahora» o espera a la próxima comprobación automática.</Alert> : null}
    {state.phase === "checking" ? <Alert severity="info">Buscando actualizaciones…</Alert> : null}
    {state.phase === "up-to-date" ? <Alert severity="success">{state.message}{checkedAt}</Alert> : null}
    {state.phase === "error" ? <Alert severity="warning">{state.message}{checkedAt}</Alert> : null}
    {state.phase === "downloading" ? <Alert severity="info">
      Descargando la versión {state.availableVersion}… {state.progress ?? 0}%
      <LinearProgress variant="determinate" value={state.progress ?? 0} sx={{ mt: 1 }} />
    </Alert> : null}
    {state.phase === "downloaded" ? <Alert severity="success">
      La versión {state.availableVersion} está descargada. Se instalará sola al cerrar Snipage X3, o ahora mismo con el botón (la aplicación se reinicia y tus datos se conservan).
    </Alert> : null}
    <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
      <Button size="small" variant="outlined" disabled={busy || state.phase === "disabled" || state.phase === "downloaded"} onClick={onCheck}>Buscar actualizaciones ahora</Button>
      {state.phase === "downloaded" ? <Button size="small" variant="contained" onClick={onInstall}>Reiniciar e instalar {state.availableVersion}</Button> : null}
    </Stack>
  </Box>;
}
