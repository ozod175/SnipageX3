import { Prisma, type PrismaClient } from "@prisma/client";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * MIGRACIONES DEL ESQUEMA SQLite
 * ------------------------------
 * La aplicación instalada NO lleva la CLI de Prisma (ni Node, ni pnpm), así que no puede
 * ejecutar `prisma db push`. En su lugar, el propio arranque aplica estas migraciones SQL,
 * numeradas, y guarda la versión aplicada en `PRAGMA user_version` del fichero .db.
 *
 * Reglas (para futuras actualizaciones del esquema):
 *  1. Nunca se edita una migración ya publicada: se AÑADE una nueva con el siguiente número.
 *  2. Cada migración se ejecuta dentro de una transacción junto con la subida de versión:
 *     o se aplica entera o no se aplica (la base de datos nunca queda a medias).
 *  3. Nunca borres tablas/columnas con datos. Para cambiar algo, crea la nueva estructura,
 *     copia los datos y deja la antigua.
 *  4. Antes de aplicar migraciones pendientes sobre una base de datos con datos, se guarda
 *     una copia automática (carpeta "copias-migracion" junto al .db).
 *  5. Después de cambiar prisma/schema.prisma ejecuta `pnpm prisma:generate`; si olvidas la
 *     migración, `verifySchema` lo detecta al arrancar (y en `pnpm test` / smoke test).
 */
export interface SchemaMigration {
  version: number;
  name: string;
  statements: string[];
}

/**
 * Migración 1 = esquema completo actual (prisma/schema.prisma). Usa IF NOT EXISTS: en una
 * instalación nueva crea todo; en una base de datos ya existente (creada antes con
 * `prisma db push`) no toca nada y solo registra la versión. El SQL sigue las convenciones
 * de Prisma (mismos nombres de tablas, columnas e índices), por eso `prisma db push` sigue
 * valiendo en desarrollo.
 */
const BASELINE: string[] = [
  `CREATE TABLE IF NOT EXISTS "clientes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "icono" TEXT NOT NULL DEFAULT 'business',
    "color" TEXT NOT NULL DEFAULT '#7FA88F',
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "clientes_nombre_key" ON "clientes"("nombre")`,

  `CREATE TABLE IF NOT EXISTS "conexiones" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clienteId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "url" TEXT NOT NULL DEFAULT '',
    "servidor" TEXT NOT NULL DEFAULT '',
    "usuario" TEXT NOT NULL DEFAULT '',
    "passwordEncrypted" TEXT NOT NULL DEFAULT '',
    "vpnTipo" TEXT NOT NULL DEFAULT '',
    "requiereToken" BOOLEAN NOT NULL DEFAULT false,
    "observaciones" TEXT NOT NULL DEFAULT '',
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "conexiones_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "conexiones_clienteId_idx" ON "conexiones"("clienteId")`,

  `CREATE TABLE IF NOT EXISTS "modules" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clienteId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "icon" TEXT NOT NULL DEFAULT 'folder',
    "color" TEXT NOT NULL DEFAULT '#4f46e5',
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "modules_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "modules_clienteId_idx" ON "modules"("clienteId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "modules_clienteId_name_key" ON "modules"("clienteId", "name")`,

  `CREATE TABLE IF NOT EXISTS "snippets" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "moduleId" TEXT,
    "language" TEXT NOT NULL DEFAULT 'sage-x3',
    "code" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "compatibility" TEXT NOT NULL DEFAULT '',
    "author" TEXT NOT NULL DEFAULT '',
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "difficulty" TEXT NOT NULL DEFAULT 'intermedio',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "snippets_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "modules" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "snippets_moduleId_idx" ON "snippets"("moduleId")`,
  `CREATE INDEX IF NOT EXISTS "snippets_favorite_idx" ON "snippets"("favorite")`,
  `CREATE INDEX IF NOT EXISTS "snippets_updatedAt_idx" ON "snippets"("updatedAt")`,
  `CREATE INDEX IF NOT EXISTS "snippets_deleted_idx" ON "snippets"("deleted")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "snippets_moduleId_title_key" ON "snippets"("moduleId", "title")`,

  `CREATE TABLE IF NOT EXISTS "tags" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#64748b'
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "tags_name_key" ON "tags"("name")`,

  `CREATE TABLE IF NOT EXISTS "snippet_tags" (
    "snippetId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    PRIMARY KEY ("snippetId", "tagId"),
    CONSTRAINT "snippet_tags_snippetId_fkey" FOREIGN KEY ("snippetId") REFERENCES "snippets" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "snippet_tags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "snippet_tags_tagId_idx" ON "snippet_tags"("tagId")`,

  `CREATE TABLE IF NOT EXISTS "versions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "snippetId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "code" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "versions_snippetId_fkey" FOREIGN KEY ("snippetId") REFERENCES "snippets" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "versions_snippetId_createdAt_idx" ON "versions"("snippetId", "createdAt")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "versions_snippetId_version_key" ON "versions"("snippetId", "version")`,

  `CREATE TABLE IF NOT EXISTS "attachments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "snippetId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "filepath" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    CONSTRAINT "attachments_snippetId_fkey" FOREIGN KEY ("snippetId") REFERENCES "snippets" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "attachments_snippetId_idx" ON "attachments"("snippetId")`,

  `CREATE TABLE IF NOT EXISTS "related_snippets" (
    "snippetId" TEXT NOT NULL,
    "relatedSnippetId" TEXT NOT NULL,
    PRIMARY KEY ("snippetId", "relatedSnippetId"),
    CONSTRAINT "related_snippets_snippetId_fkey" FOREIGN KEY ("snippetId") REFERENCES "snippets" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "related_snippets_relatedSnippetId_fkey" FOREIGN KEY ("relatedSnippetId") REFERENCES "snippets" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "related_snippets_relatedSnippetId_idx" ON "related_snippets"("relatedSnippetId")`,

  `CREATE TABLE IF NOT EXISTS "logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "stacktrace" TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS "logs_date_idx" ON "logs"("date")`,

  `CREATE TABLE IF NOT EXISTS "settings" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
  )`
];

export const SCHEMA_MIGRATIONS: SchemaMigration[] = [
  { version: 1, name: "esquema inicial", statements: BASELINE }
  // { version: 2, name: "…", statements: ["ALTER TABLE …"] },
];

export const LATEST_SCHEMA_VERSION = SCHEMA_MIGRATIONS[SCHEMA_MIGRATIONS.length - 1].version;

export interface MigrationReport {
  from: number;
  to: number;
  /** Ruta de la copia de seguridad previa (solo si había datos y se aplicó algo). */
  backup?: string;
  /** La base de datos no existía/estaba vacía: instalación nueva. */
  fresh: boolean;
}

export async function getSchemaVersion(client: PrismaClient): Promise<number> {
  const rows = await client.$queryRawUnsafe<Array<{ user_version: number | bigint }>>("PRAGMA user_version");
  return Number(rows[0]?.user_version ?? 0);
}

async function hasUserTables(client: PrismaClient): Promise<boolean> {
  const rows = await client.$queryRawUnsafe<Array<{ n: number | bigint }>>(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'snippets'"
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

/**
 * Aplica las migraciones pendientes. Seguro para instalaciones nuevas (crea todo), para
 * bases de datos antiguas (no borra nada) y para reinicios (si no hay nada pendiente, no hace nada).
 */
export async function applySchemaMigrations(client: PrismaClient, databaseFile: string): Promise<MigrationReport> {
  const from = await getSchemaVersion(client);
  if (from > LATEST_SCHEMA_VERSION) {
    throw new Error(
      `La base de datos (versión de esquema ${from}) es más reciente que esta versión de Snipage X3 (admite hasta la ${LATEST_SCHEMA_VERSION}). ` +
      "Instala la última versión de la aplicación; no se ha modificado nada."
    );
  }
  const pending = SCHEMA_MIGRATIONS.filter((migration) => migration.version > from);
  const withData = await hasUserTables(client);
  if (!pending.length) return { from, to: from, fresh: false };

  let backup: string | undefined;
  if (withData) backup = await backupBeforeMigration(databaseFile, from);

  for (const migration of pending) {
    // Todo o nada: las sentencias y la subida de versión van en la misma transacción.
    await client.$transaction([
      ...migration.statements.map((sql) => client.$executeRawUnsafe(sql)),
      client.$executeRawUnsafe(`PRAGMA user_version = ${migration.version}`)
    ]);
  }
  return { from, to: LATEST_SCHEMA_VERSION, backup, fresh: !withData };
}

async function backupBeforeMigration(databaseFile: string, fromVersion: number): Promise<string | undefined> {
  try {
    const dir = path.join(path.dirname(databaseFile), "copias-migracion");
    await fs.mkdir(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const target = path.join(dir, `${path.basename(databaseFile, ".db")}-antes-de-migrar-v${fromVersion}-${stamp}.db`);
    await fs.copyFile(databaseFile, target);
    // Se conservan solo las 5 últimas para no llenar el disco.
    const old = (await fs.readdir(dir)).filter((name) => name.endsWith(".db")).sort().slice(0, -5);
    await Promise.all(old.map((name) => fs.rm(path.join(dir, name), { force: true })));
    return target;
  } catch (error) {
    // Si no se puede copiar (disco lleno, permisos…) NO se migra a ciegas.
    throw new Error(`No se pudo crear la copia de seguridad previa a la migración de la base de datos: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Comprueba que la base de datos tiene todas las tablas y columnas que espera el cliente de
 * Prisma (el esquema generado). Si alguien cambia schema.prisma y olvida la migración, falla
 * aquí con un mensaje claro en vez de con errores sueltos de Prisma más tarde.
 */
export async function verifySchema(client: PrismaClient): Promise<void> {
  const problems: string[] = [];
  for (const model of Prisma.dmmf.datamodel.models) {
    const table = model.dbName ?? model.name;
    const columns = await client.$queryRawUnsafe<Array<{ name: string }>>(`PRAGMA table_info("${table}")`);
    if (!columns.length) { problems.push(`falta la tabla ${table}`); continue; }
    const present = new Set(columns.map((column) => column.name));
    for (const field of model.fields) {
      if (field.kind === "object") continue;
      const column = field.dbName ?? field.name;
      if (!present.has(column)) problems.push(`falta la columna ${table}.${column}`);
    }
  }
  if (problems.length) {
    throw new Error(`El esquema de la base de datos no coincide con el de la aplicación: ${problems.join("; ")}. Falta añadir una migración en schema-migrations.ts o la base de datos está dañada.`);
  }
}
