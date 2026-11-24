// Lógica PURA (sin Electron) de las actualizaciones automáticas: tipos compartidos entre proceso
// principal e interfaz, lectura del repositorio configurado en package.json, validación del token y
// traducción de errores a mensajes claros en español. Tiene tests (updates.test.ts).

/** Valor de ejemplo de `build.publish[0].owner` en package.json: mientras siga así, las actualizaciones no están configuradas. */
export const PLACEHOLDER_OWNER = "TU_USUARIO_GITHUB";

/** Primera comprobación a los 15 s de arrancar (para no competir con el arranque) y después cada 4 horas. */
export const UPDATE_FIRST_CHECK_DELAY_MS = 15_000;
export const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

export type UpdatePhase =
  | "disabled"     // no se puede comprobar (modo desarrollo, sin repositorio o sin token): ver `message`
  | "idle"         // configurado, aún sin comprobar en esta sesión
  | "checking"
  | "downloading"  // hay versión nueva y se está descargando en segundo plano
  | "downloaded"   // lista: se instala al cerrar la aplicación o al pulsar «Reiniciar e instalar»
  | "up-to-date"
  | "error";

export interface UpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  /** false en `pnpm dev`: las actualizaciones solo funcionan en la aplicación instalada. */
  packaged: boolean;
  /** «propietario/repositorio» leído de package.json (build.publish), o null si no está configurado. */
  repo: string | null;
  /** Solo indica SI hay token; el token en sí nunca llega a la interfaz. */
  tokenConfigured: boolean;
  availableVersion?: string;
  /** 0–100 mientras `phase === "downloading"`. */
  progress?: number;
  message?: string;
  lastCheckedAt?: string;
}

export interface PublishRepo { owner: string; repo: string }

/** Lee `build.publish` (objeto o lista) de package.json y devuelve el primer destino de tipo GitHub. */
export function readPublishRepo(pkg: unknown): PublishRepo | null {
  const build = (pkg as { build?: { publish?: unknown } } | null)?.build;
  const publish = build?.publish;
  const entries = Array.isArray(publish) ? publish : publish ? [publish] : [];
  for (const entry of entries) {
    const item = entry as { provider?: unknown; owner?: unknown; repo?: unknown } | null;
    if (item?.provider === "github" && typeof item.owner === "string" && typeof item.repo === "string") {
      const owner = item.owner.trim();
      const repo = item.repo.trim();
      if (owner && repo) return { owner, repo };
    }
  }
  return null;
}

/** Lee el repositorio de `app-update.yml` (fichero que electron-builder genera dentro del paquete a partir
 *  de `build.publish`, y que electron-updater también consume) y devuelve el primer destino github válido. */
export function readPublishRepoFromUpdateYml(text: string): PublishRepo | null {
  const fields: Record<string, string> = {};
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (match) fields[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
  const entries = [{ provider: fields.provider, owner: fields.owner, repo: fields.repo }];
  return readPublishRepo({ build: { publish: entries } });
}

/** true si el repositorio sigue siendo el valor de ejemplo (o no tiene forma válida de nombre de GitHub). */
export function isPlaceholderRepo(repo: PublishRepo | null): boolean {
  if (!repo) return true;
  if (repo.owner === PLACEHOLDER_OWNER) return true;
  return !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(repo.owner) || !/^[A-Za-z0-9._-]{1,100}$/.test(repo.repo);
}

export type TokenCheck = { ok: true; token: string } | { ok: false; error: string };

/**
 * Normaliza lo que el usuario pega: quita espacios, saltos de línea y prefijos habituales
 * («token …», «Bearer …»), y comprueba que tiene aspecto de token de GitHub. Cadena vacía = quitar el token.
 */
export function checkToken(raw: string): TokenCheck {
  const value = String(raw ?? "").trim().replace(/^(?:bearer|token)\s+/i, "").trim();
  if (!value) return { ok: true, token: "" };
  if (/\s/.test(value)) return { ok: false, error: "El token no puede contener espacios ni saltos de línea. Cópialo de nuevo entero." };
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return { ok: false, error: "El token tiene caracteres no válidos. Cópialo de nuevo desde GitHub." };
  if (value.length < 20 || value.length > 255) return { ok: false, error: "El token no tiene una longitud válida. Cópialo de nuevo entero desde GitHub." };
  return { ok: true, token: value };
}

/** Oculta cualquier token de GitHub (y cabeceras Authorization) que pudiera aparecer en un texto antes de mostrarlo o registrarlo. */
export function redactSecrets(text: string): string {
  return text
    .replace(/\b(?:github_pat|ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{10,}/g, "***")
    .replace(/(authorization["']?\s*[:=]\s*["']?)(?:token|bearer)\s+[^\s"',}]+/gi, "$1***")
    .replace(/\b[a-f0-9]{40}\b/gi, "***");
}

/** Mensaje comprensible para el usuario a partir del error técnico de electron-updater / de red. */
export function describeUpdateError(error: unknown): string {
  const raw = redactSecrets(error instanceof Error ? `${error.message}\n${(error as { code?: string }).code ?? ""}` : String(error ?? ""));
  const has = (pattern: RegExp) => pattern.test(raw);

  if (has(/\b401\b|Bad credentials/i)) return "GitHub rechaza el token (401): es incorrecto, ha caducado o fue revocado. Genera uno nuevo y pégalo en Configuración → Actualizaciones.";
  if (has(/rate limit/i)) return "GitHub ha limitado temporalmente las peticiones. Se volverá a intentar más tarde.";
  if (has(/ERR_UPDATER_CHANNEL_FILE_NOT_FOUND/)) return "La última versión publicada en GitHub no incluye el fichero latest.yml. Súbelo a la release junto al instalador (.exe) y su .blockmap.";
  if (has(/ERR_UPDATER_ASSET_NOT_FOUND/)) return "La release de GitHub no contiene el instalador indicado en latest.yml. Puede que se esté subiendo todavía; se reintentará más tarde.";
  if (has(/ERR_UPDATER_LATEST_VERSION_NOT_FOUND/) || has(/\b404\b/)) {
    return "No se encuentra ninguna release publicada, o el token no tiene acceso al repositorio (GitHub responde 404 en ambos casos). Comprueba que existe una release (no borrador ni pre-release) y que el token es de ese repositorio con permiso «Contents: Read-only».";
  }
  if (has(/\b403\b/)) return "GitHub deniega el acceso (403). Comprueba que el token tiene permiso «Contents: Read-only» sobre el repositorio.";
  if (has(/sha512 checksum mismatch|sha512 .*mismatch/i)) return "La descarga llegó dañada (la suma de comprobación no coincide). Se reintentará en la próxima comprobación.";
  if (has(/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED|net::ERR|socket hang up/i)) {
    return "No se pudo contactar con GitHub (¿sin conexión o proxy de empresa?). Se reintentará más tarde.";
  }
  const firstLine = raw.split("\n").map((line) => line.trim()).find(Boolean) ?? "error desconocido";
  return `No se pudieron comprobar las actualizaciones: ${firstLine.slice(0, 220)}`;
}
