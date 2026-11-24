import { app } from "electron";
import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * Cifrado local de contraseñas (Escritorio Remoto / VPN).
 *
 * No es un gestor de credenciales de verdad ni sustituye a uno (la propia
 * especificación pide explícitamente NO implementar gestión de
 * credenciales todavía) — es simplemente "no guardar la contraseña en
 * texto plano dentro del archivo .db", que es el requisito concreto.
 *
 * La clave de cifrado se genera una vez (aleatoria, 256 bits) y se guarda
 * en un archivo dentro de la carpeta de datos de la app. Si ese archivo
 * se pierde o se borra, las contraseñas ya guardadas dejan de poder
 * descifrarse (habría que volver a introducirlas) — es una limitación
 * conocida y razonable para este alcance.
 */

let cachedKey: Buffer | null = null;

function keyPath(): string {
  return path.join(app.getPath("userData"), "secret.key");
}

async function getKey(): Promise<Buffer> {
  if (cachedKey) return cachedKey;
  const keyFile = keyPath();
  try {
    cachedKey = await fs.readFile(keyFile);
    return cachedKey;
  } catch {
    const key = crypto.randomBytes(32);
    await fs.mkdir(path.dirname(keyFile), { recursive: true });
    await fs.writeFile(keyFile, key, { mode: 0o600 });
    cachedKey = key;
    return key;
  }
}

/** Versión síncrona usada solo si hiciera falta cifrar antes de que el resto de la app haya arrancado; en la práctica siempre se usa la versión async. */
function getKeySync(): Buffer {
  if (cachedKey) return cachedKey;
  const keyFile = keyPath();
  if (fsSync.existsSync(keyFile)) {
    cachedKey = fsSync.readFileSync(keyFile);
    return cachedKey;
  }
  const key = crypto.randomBytes(32);
  fsSync.mkdirSync(path.dirname(keyFile), { recursive: true });
  fsSync.writeFileSync(keyFile, key, { mode: 0o600 });
  cachedKey = key;
  return key;
}

export async function encryptSecret(plain: string): Promise<string> {
  if (!plain) return "";
  const key = await getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString("base64");
}

export function decryptSecret(encrypted: string): string {
  if (!encrypted) return "";
  try {
    const key = getKeySync();
    const raw = Buffer.from(encrypted, "base64");
    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
