import { PrismaClient } from "@prisma/client";
import fs from "node:fs/promises";
import path from "node:path";
import { getDatabasePath } from "../paths";
import { runContentMigrations } from "./migrations";
import { applySchemaMigrations, verifySchema, type MigrationReport } from "./schema-migrations";

let prisma: PrismaClient | undefined;
let currentDatabasePath = "";
let lastMigration: MigrationReport | null = null;

const initialModules = [
  "Ventas", "Compras", "Producción", "Stock", "CRM", "Supervisor", "SQL",
  "Web Services", "Crystal Reports", "Desarrollos", "Interfaces"
];

export async function initializeDatabase(): Promise<PrismaClient> {
  if (prisma) return prisma;

  currentDatabasePath = await getDatabasePath();
  await fs.mkdir(path.dirname(currentDatabasePath), { recursive: true });
  process.env.DATABASE_URL = `file:${currentDatabasePath.replace(/\\/g, "/")}`;

  const client = new PrismaClient();
  prisma = client;
  await client.$connect();
  await client.$executeRawUnsafe("PRAGMA foreign_keys = ON");
  // Crea el esquema en una instalación nueva y aplica las migraciones pendientes en una existente
  // (con copia de seguridad previa). La app instalada no lleva la CLI de Prisma: lo hace ella sola.
  lastMigration = await applySchemaMigrations(client, currentDatabasePath);
  await verifySchema(client);
  await ensureFts(client);
  const { generalId, justCreated } = await ensureClientesMigration(client);
  await runContentMigrations(client);
  if (justCreated) {
    // Solo la primera vez que se crea "General" (base de datos nueva o
    // recién migrada) sembramos los módulos por defecto. Si esto se
    // ejecutara en cada arranque, un módulo que el usuario borrase
    // volvería a aparecer solo al reiniciar la app — que es justo el bug
    // que había antes.
    await Promise.all(
      initialModules.map((name, index) =>
        client.module.upsert({
          where: { clienteId_name: { clienteId: generalId, name } },
          create: { clienteId: generalId, name, order: index, color: moduleColor(index) },
          update: {}
        })
      )
    );
  }
  return client;
}

export function db(): PrismaClient {
  if (!prisma) throw new Error("La base de datos no está inicializada.");
  return prisma;
}

export function lastMigrationReport(): MigrationReport | null {
  return lastMigration;
}

export function databasePath(): string {
  return currentDatabasePath;
}

export async function closeDatabase(): Promise<void> {
  await prisma?.$disconnect();
  prisma = undefined;
}

/**
 * Migración automática a la nueva estructura por Clientes.
 *
 * Se ejecuta en cada arranque (es idempotente: si ya está todo migrado,
 * no hace nada). Garantiza que:
 *  - Existe un cliente "General" que sirve de destino para todo lo que
 *    existía antes de esta función.
 *  - Todo módulo sin cliente (datos antiguos, o una base de datos recién
 *    creada) pasa a pertenecer a "General".
 *  - Todo snippet sin módulo (no debería darse en el uso normal de la
 *    app, pero puede existir en datos muy antiguos) recibe un módulo
 *    "Sin clasificar" dentro de "General", para que ningún snippet quede
 *    sin cliente.
 *
 * Devuelve el id del cliente "General" y si se acaba de crear ahora mismo
 * (útil para saber si toca sembrar los módulos iniciales de una base de
 * datos totalmente nueva, solo la primera vez).
 */
async function ensureClientesMigration(client: PrismaClient): Promise<{ generalId: string; justCreated: boolean }> {
  const existing = await client.cliente.findUnique({ where: { nombre: "General" } });
  const general = existing ?? await client.cliente.create({
    data: {
      nombre: "General",
      descripcion: "Datos previos a la organización por clientes.",
      order: 0
    }
  });

  await client.module.updateMany({
    where: { clienteId: null },
    data: { clienteId: general.id }
  });

  const orphanSnippets = await client.snippet.count({ where: { moduleId: null } });
  if (orphanSnippets > 0) {
    const fallbackModule = await client.module.upsert({
      where: { clienteId_name: { clienteId: general.id, name: "Sin clasificar" } },
      create: { clienteId: general.id, name: "Sin clasificar", order: 999 },
      update: {}
    });
    await client.snippet.updateMany({
      where: { moduleId: null },
      data: { moduleId: fallbackModule.id }
    });
  }

  return { generalId: general.id, justCreated: !existing };
}

async function ensureFts(client: PrismaClient): Promise<void> {
  // El índice se reconstruye por completo solo si es nuevo o le faltaba algún disparador
  // (las notas con capturas pueden pesar mucho: reconstruirlo en cada arranque lo ralentizaría).
  const existing = await client.$queryRawUnsafe<Array<{ name: string }>>(
    "SELECT name FROM sqlite_master WHERE name IN ('snippets_fts', 'snippets_ai', 'snippets_ad', 'snippets_au')"
  );
  const needsRebuild = existing.length < 4;
  await client.$executeRawUnsafe(`
    CREATE VIRTUAL TABLE IF NOT EXISTS snippets_fts USING fts5(
      title, description, code, notes, compatibility,
      content='snippets', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2'
    )
  `);
  await client.$executeRawUnsafe(`
    CREATE TRIGGER IF NOT EXISTS snippets_ai AFTER INSERT ON snippets BEGIN
      INSERT INTO snippets_fts(rowid, title, description, code, notes, compatibility)
      VALUES (new.rowid, new.title, new.description, new.code, new.notes, new.compatibility);
    END
  `);
  await client.$executeRawUnsafe(`
    CREATE TRIGGER IF NOT EXISTS snippets_ad AFTER DELETE ON snippets BEGIN
      INSERT INTO snippets_fts(snippets_fts, rowid, title, description, code, notes, compatibility)
      VALUES ('delete', old.rowid, old.title, old.description, old.code, old.notes, old.compatibility);
    END
  `);
  await client.$executeRawUnsafe(`
    CREATE TRIGGER IF NOT EXISTS snippets_au AFTER UPDATE ON snippets BEGIN
      INSERT INTO snippets_fts(snippets_fts, rowid, title, description, code, notes, compatibility)
      VALUES ('delete', old.rowid, old.title, old.description, old.code, old.notes, old.compatibility);
      INSERT INTO snippets_fts(rowid, title, description, code, notes, compatibility)
      VALUES (new.rowid, new.title, new.description, new.code, new.notes, new.compatibility);
    END
  `);
  if (needsRebuild) await client.$executeRawUnsafe("INSERT INTO snippets_fts(snippets_fts) VALUES ('rebuild')");
}

function moduleColor(index: number): string {
  return ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6"][index % 6];
}

