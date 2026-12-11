import { shell } from "electron";
import { spawn } from "node:child_process";
import type { ClienteDraft, ClienteDto, ConexionDraft, ConexionDto } from "../../shared/types";
import { db } from "./database";
import { decryptSecret, encryptSecret } from "./crypto-service";

export async function listClientes(): Promise<ClienteDto[]> {
  const rows = await db().cliente.findMany({
    include: { _count: { select: { modules: true } } },
    orderBy: [{ order: "asc" }, { nombre: "asc" }]
  });
  return rows.map(toClienteDto);
}

export async function saveCliente(input: ClienteDraft): Promise<ClienteDto> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new Error("El cliente necesita un nombre.");
  const data = {
    nombre,
    descripcion: input.descripcion ?? "",
    icono: input.icono ?? "business",
    color: input.color ?? "#7FA88F"
  };

  if (input.id) {
    const row = await db().cliente.update({ where: { id: input.id }, data });
    return toClienteDto(row);
  }

  // Al crear: si el usuario marcó módulos en la lista de checkboxes, se
  // crean automáticamente bajo el cliente nuevo (para no tener que
  // crearlos uno a uno a mano después).
  const row = await db().cliente.create({ data: { ...data, order: await nextClienteOrder() } });
  const moduleNames = [...new Set((input.moduleNames ?? []).map((name) => name.trim()).filter(Boolean))];
  if (moduleNames.length) {
    await Promise.all(
      moduleNames.map((name, index) =>
        db().module.upsert({
          where: { clienteId_name: { clienteId: row.id, name } },
          create: { clienteId: row.id, name, order: index },
          update: {}
        })
      )
    );
  }
  return toClienteDto(row);
}

// "General" es el cliente al que se migran los datos antiguos (ver
// ensureClientesMigration en database.ts); no tiene sentido borrarlo, ya
// que se recrearía solo en el siguiente arranque y se perdería la
// referencia estable a la que apuntan los datos heredados.
export async function deleteCliente(id: string): Promise<void> {
  const cliente = await db().cliente.findUnique({ where: { id }, select: { nombre: true } });
  if (cliente?.nombre === "General") {
    throw new Error('El cliente "General" no se puede eliminar (es el destino de los datos antiguos).');
  }
  await db().cliente.delete({ where: { id } });
}

// Orden pedido: primero los enlaces Syracuse (URL), después las VPN y por
// último los accesos por Escritorio remoto — en vez de alfabético.
const TIPO_ORDER: Record<ConexionDto["tipo"], number> = { SYRACUSE: 0, VPN: 1, RDP: 2 };

export async function listConexiones(clienteId: string): Promise<ConexionDto[]> {
  const rows = await db().conexion.findMany({ where: { clienteId }, orderBy: [{ nombre: "asc" }] });
  return rows
    .map(toConexionDto)
    .sort((a, b) => TIPO_ORDER[a.tipo] - TIPO_ORDER[b.tipo]);
}

export async function saveConexion(input: ConexionDraft): Promise<ConexionDto> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new Error("La conexión necesita un nombre.");
  if (!input.clienteId) throw new Error("Toda conexión debe pertenecer a un cliente.");

  const data: Record<string, unknown> = {
    clienteId: input.clienteId,
    tipo: input.tipo,
    nombre,
    url: input.tipo === "SYRACUSE" ? (input.url ?? "").trim() : "",
    servidor: input.tipo === "RDP" || input.tipo === "VPN" ? (input.servidor ?? "").trim() : "",
    usuario: (input.usuario ?? "").trim(),
    vpnTipo: input.tipo === "VPN" ? (input.vpnTipo ?? "").trim() : "",
    requiereToken: input.tipo === "VPN" ? Boolean(input.requiereToken) : false,
    observaciones: input.tipo === "VPN" ? (input.observaciones ?? "") : ""
  };

  // Dejar el campo de contraseña vacío al editar significa "no cambiar la
  // contraseña guardada". Solo se re-cifra si se ha escrito algo nuevo. Las
  // tres modalidades de conexión (Syracuse, RDP, VPN) pueden guardar usuario
  // y contraseña.
  if (input.password) data.passwordEncrypted = await encryptSecret(input.password);

  const row = input.id
    ? await db().conexion.update({ where: { id: input.id }, data })
    : await db().conexion.create({ data: { ...data, passwordEncrypted: (data.passwordEncrypted as string) ?? "" } as never });
  return toConexionDto(row);
}

export async function deleteConexion(id: string): Promise<void> {
  await db().conexion.delete({ where: { id } });
}

/** Revela la contraseña guardada (descifrada) solo cuando el usuario lo pide explícitamente. */
export async function revealConexionPassword(id: string): Promise<string> {
  const conexion = await db().conexion.findUnique({ where: { id } });
  if (!conexion) throw new Error("Conexión no encontrada.");
  return decryptSecret(conexion.passwordEncrypted);
}

/** Botón "Abrir" de una conexión Syracuse: la abre con el navegador por defecto del sistema. */
export async function openSyracuseConexion(id: string): Promise<void> {
  const conexion = await db().conexion.findUnique({ where: { id } });
  if (!conexion || conexion.tipo !== "SYRACUSE") throw new Error("Conexión Syracuse no encontrada.");
  if (!conexion.url.trim()) throw new Error("Esta conexión no tiene una URL configurada.");
  const url = conexion.url.trim();
  // Solo http(s): openExternal con otros esquemas (file:, ms-*, etc.) podría lanzar programas del sistema.
  if (!/^https?:\/\//i.test(url)) throw new Error("La URL de Syracuse debe empezar por http:// o https://.");
  await shell.openExternal(url);
}

/**
 * Botón "Conectar" de una conexión de Escritorio Remoto: lanza "mstsc" con
 * el servidor indicado, sin pasar nunca la contraseña por línea de
 * comandos (mstsc no lo admite de forma segura).
 *
 * Para que Windows no pregunte la contraseña, la registramos justo antes
 * en el Administrador de Credenciales de Windows (asociada a este
 * servidor en concreto) mediante "cmdkey" — es el mismo mecanismo que
 * usa el propio Windows cuando marcas "Recordar credenciales" en mstsc.
 * La contraseña sigue sin guardarse nunca en texto plano en nuestra base
 * de datos (solo cifrada); "cmdkey" la entrega directamente a Windows,
 * que la protege con su propio cifrado (DPAPI) ligado al usuario actual.
 */
export async function connectRdpConexion(id: string): Promise<void> {
  const conexion = await db().conexion.findUnique({ where: { id } });
  if (!conexion || conexion.tipo !== "RDP") throw new Error("Conexión de Escritorio Remoto no encontrada.");
  const servidor = conexion.servidor.trim();
  if (!servidor) throw new Error("Esta conexión no tiene un servidor configurado.");

  const usuario = conexion.usuario.trim();
  const password = conexion.passwordEncrypted ? decryptSecret(conexion.passwordEncrypted) : "";
  if (usuario && password) {
    try {
      await runCommand("cmdkey", [`/generic:TERMSRV/${servidor}`, `/user:${usuario}`, `/pass:${password}`]);
    } catch {
      // Si por lo que sea no se puede registrar la credencial (p. ej. una
      // política de grupo que lo bloquee), seguimos igualmente: Windows
      // pedirá la contraseña como haría normalmente, en vez de fallar la
      // conexión entera por esto.
    }
  }

  spawn("mstsc", [`/v:${servidor}`], { detached: true, stdio: "ignore" }).unref();
}

/** Olvida la credencial de Windows guardada para esta conexión (si la hay). */
export async function forgetRdpCredential(id: string): Promise<void> {
  const conexion = await db().conexion.findUnique({ where: { id } });
  if (!conexion || conexion.tipo !== "RDP" || !conexion.servidor.trim()) return;
  try {
    await runCommand("cmdkey", [`/delete:TERMSRV/${conexion.servidor.trim()}`]);
  } catch {
    // No pasa nada si no había ninguna credencial guardada todavía.
  }
}

function runCommand(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${command} terminó con código ${code}`))));
  });
}

async function nextClienteOrder(): Promise<number> {
  const last = await db().cliente.aggregate({ _max: { order: true } });
  return (last._max.order ?? -1) + 1;
}

function toClienteDto(row: {
  id: string; nombre: string; descripcion: string; icono: string; color: string; order: number;
  createdAt: Date; updatedAt: Date; _count?: { modules: number };
}): ClienteDto {
  return {
    id: row.id,
    nombre: row.nombre,
    descripcion: row.descripcion,
    icono: row.icono,
    color: row.color,
    order: row.order,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    _count: row._count
  };
}

function toConexionDto(row: {
  id: string; clienteId: string; tipo: string; nombre: string; url: string; servidor: string;
  usuario: string; passwordEncrypted: string; vpnTipo: string; requiereToken: boolean; observaciones: string;
  order: number; createdAt: Date; updatedAt: Date;
}): ConexionDto {
  return {
    id: row.id,
    clienteId: row.clienteId,
    tipo: row.tipo as ConexionDto["tipo"],
    nombre: row.nombre,
    url: row.url,
    servidor: row.servidor,
    usuario: row.usuario,
    hasPassword: Boolean(row.passwordEncrypted),
    vpnTipo: row.vpnTipo,
    requiereToken: row.requiereToken,
    observaciones: row.observaciones,
    order: row.order,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}
