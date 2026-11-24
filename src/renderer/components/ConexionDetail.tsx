import { useState, type JSX } from "react";
import { DesktopWindows, Launch, Link as LinkIcon, VisibilityOff, VpnKey, VpnLock } from "@mui/icons-material";
import { Box, Button, Chip, Divider, Stack, Typography } from "@mui/material";
import type { ConexionDto } from "../../shared/types";

function Field({ label, value, action }: { label: string; value: string; action?: JSX.Element }): JSX.Element {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Stack direction="row" alignItems="center" gap={1}>
        <Typography sx={{ whiteSpace: "pre-wrap", flex: 1 }}>{value}</Typography>
        {action}
      </Stack>
    </Box>
  );
}

export function ConexionDetail({ conexion, onMessage }: { conexion: ConexionDto; onMessage: (message: string) => void }): JSX.Element {
  const [revealed, setRevealed] = useState<string | null>(null);

  const run = async (action: Promise<void>, okMessage: string) => {
    try { await action; onMessage(okMessage); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo completar la acción."); }
  };

  const reveal = async () => {
    try { setRevealed(await window.snipage.clientes.conexiones.revealPassword(conexion.id)); }
    catch (error) { onMessage(error instanceof Error ? error.message : "No se pudo recuperar la contraseña."); }
  };

  const icon = conexion.tipo === "SYRACUSE" ? <LinkIcon color="info" /> : conexion.tipo === "RDP" ? <DesktopWindows color="secondary" /> : <VpnLock color="warning" />;
  const tipoLabel = conexion.tipo === "SYRACUSE" ? "Syracuse" : conexion.tipo === "RDP" ? "Escritorio remoto" : "VPN";

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center">{icon}<Typography variant="h5">{conexion.nombre}</Typography></Stack>
        <Chip label={tipoLabel} />
      </Stack>

      <Stack spacing={2}>
        {conexion.tipo === "SYRACUSE" ? <Field label="URL" value={conexion.url || "—"} /> : null}

        {conexion.tipo !== "SYRACUSE" ? <Field label="Servidor" value={conexion.servidor || "—"} /> : null}
        <Field label="Usuario" value={conexion.usuario || "—"} />
        <Field
          label="Contraseña"
          value={revealed !== null ? revealed : conexion.hasPassword ? "•••••••• (guardada)" : "No guardada"}
          action={
            conexion.hasPassword
              ? (revealed === null
                ? <Button size="small" startIcon={<VpnKey />} onClick={reveal}>Ver</Button>
                : <Button size="small" startIcon={<VisibilityOff />} onClick={() => setRevealed(null)}>Ocultar</Button>)
              : undefined
          }
        />

        {conexion.tipo === "VPN" ? <Field label="Tipo de VPN" value={conexion.vpnTipo || "—"} /> : null}
        {conexion.tipo === "VPN" ? <Field label="Requiere token" value={conexion.requiereToken ? "Sí" : "No"} /> : null}
        {conexion.tipo === "VPN" && conexion.observaciones ? <Field label="Observaciones" value={conexion.observaciones} /> : null}
      </Stack>

      <Divider sx={{ my: 2 }} />
      <Stack direction="row" spacing={1}>
        {conexion.tipo === "SYRACUSE" ? <Button variant="contained" startIcon={<Launch />} onClick={() => run(window.snipage.clientes.conexiones.openSyracuse(conexion.id), "Abriendo en el navegador...")}>Abrir</Button> : null}
        {conexion.tipo === "RDP" ? <Button variant="contained" startIcon={<DesktopWindows />} onClick={() => run(window.snipage.clientes.conexiones.connectRdp(conexion.id), "Lanzando Escritorio Remoto...")}>Conectar</Button> : null}
      </Stack>
    </Box>
  );
}
