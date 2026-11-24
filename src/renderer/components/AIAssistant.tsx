import { useEffect, useState, type JSX } from "react";
import { AutoAwesome, CheckCircle, Error as ErrorIcon, PlayArrow } from "@mui/icons-material";
import { Alert, Box, Button, CircularProgress, Divider, Stack, Typography } from "@mui/material";
import type { AiAction, AiStatus } from "../../shared/types";

const ACTIONS: Array<{ action: AiAction; label: string }> = [
  { action: "explain", label: "Explicar código" },
  { action: "bugs", label: "Detectar bugs" },
  { action: "optimize", label: "Optimizar" },
  { action: "docs", label: "Generar documentación" }
];

export function AIAssistant({ code, title, language }: { code: string; title?: string; language: string }): JSX.Element {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [running, setRunning] = useState<AiAction | null>(null);
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setChecking(true);
    window.snipage.ai.status()
      .then((value) => { if (alive) setStatus(value); })
      .catch(() => { if (alive) setStatus({ available: false, model: "", message: "No se pudo comprobar el estado del Asistente IA." }); })
      .finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, []);

  // El panel se reutiliza al cambiar de snippet (no se desmonta), así que hay
  // que limpiar a mano la respuesta anterior al cambiar de código; si no, se
  // queda mostrando la explicación del snippet anterior y confunde.
  useEffect(() => {
    setOutput(null);
    setError(null);
    setRunning(null);
  }, [code, title]);

  const run = async (action: AiAction) => {
    if (!code.trim()) { setError("Este snippet todavía no tiene código."); return; }
    setRunning(action);
    setError(null);
    setOutput(null);
    try {
      const result = await window.snipage.ai.run({ action, code, title, language });
      setOutput(result.output);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar la petición a la IA.");
    } finally {
      setRunning(null);
    }
  };

  return (
    <Box sx={{ p: 2.5, height: "auto" }}>
      <Stack direction="row" spacing={1} alignItems="center">
        <AutoAwesome color="secondary" />
        <Typography fontWeight={700} sx={{ flex: 1 }}>Asistente IA</Typography>
        {checking ? <CircularProgress size={16} /> : status?.available ? <CheckCircle fontSize="small" color="success" /> : <ErrorIcon fontSize="small" color="disabled" />}
      </Stack>
      <Divider sx={{ my: 2 }} />

      {!checking && status ? <Alert severity={status.available ? "success" : "warning"} sx={{ mb: 2 }}>{status.message}</Alert> : null}

      <Stack spacing={1} sx={{ mb: 2 }}>
        {ACTIONS.map(({ action, label }) => (
          <Button
            key={action}
            size="small"
            variant="outlined"
            startIcon={running === action ? <CircularProgress size={14} /> : <PlayArrow />}
            disabled={!status?.available || running !== null}
            onClick={() => void run(action)}
          >
            {label}
          </Button>
        ))}
      </Stack>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {output ? <Box sx={{ whiteSpace: "pre-wrap", fontSize: 13, lineHeight: 1.6, p: 1.5, border: "1px solid rgba(148,163,184,.18)", borderRadius: 1.5 }}>{output}</Box> : null}
    </Box>
  );
}