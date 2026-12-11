import fs from "node:fs/promises";
import path from "node:path";
import type { BackupInfo } from "../../shared/types";
import { databasePath, db } from "./database";
import { getSettings } from "./settings-service";

const MAX_BACKUPS = 30;

export async function createBackup(): Promise<BackupInfo> {
  const settings = await getSettings();
  const backupPath = settings.backupPath;
  await fs.mkdir(backupPath, { recursive: true });
  await db().$executeRawUnsafe("PRAGMA wal_checkpoint(FULL)");
  const filename = `snipage-x3-${new Date().toISOString().replace(/[:.]/g, "-")}.db`;
  const destination = path.join(backupPath, filename);
  await fs.copyFile(databasePath(), destination);
  await pruneBackups(backupPath);
  const stat = await fs.stat(destination);
  return { filename, path: destination, createdAt: stat.birthtime.toISOString(), size: stat.size };
}

export async function listBackups(): Promise<BackupInfo[]> {
  const settings = await getSettings();
  try {
    const names = (await fs.readdir(settings.backupPath)).filter((name) => name.endsWith(".db"));
    const rows = await Promise.all(names.map(async (filename) => {
      const filePath = path.join(settings.backupPath, filename);
      const stat = await fs.stat(filePath);
      return { filename, path: filePath, createdAt: stat.birthtime.toISOString(), size: stat.size };
    }));
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function validateBackup(source: string): Promise<void> {
  const stat = await fs.stat(source);
  if (!stat.isFile() || path.extname(source).toLowerCase() !== ".db") throw new Error("El archivo de backup no es válido.");
}

export async function restoreBackup(source: string): Promise<void> {
  await validateBackup(source);
  // Copia de seguridad de la base actual antes de sustituirla (por si el backup elegido no era el que se quería).
  const settings = await getSettings();
  await fs.mkdir(settings.backupPath, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await fs.copyFile(databasePath(), path.join(settings.backupPath, `snipage-x3-antes-de-restaurar-${stamp}.db`)).catch(() => {});
  await fs.copyFile(source, databasePath());
}

async function pruneBackups(backupPath: string): Promise<void> {
  const backups = await listFiles(backupPath);
  await Promise.all(backups.slice(MAX_BACKUPS).map(({ path: filePath }) => fs.rm(filePath, { force: true })));
}

async function listFiles(directory: string): Promise<BackupInfo[]> {
  const names = (await fs.readdir(directory)).filter((name) => name.endsWith(".db"));
  const values = await Promise.all(names.map(async (filename) => {
    const filePath = path.join(directory, filename);
    const stat = await fs.stat(filePath);
    return { filename, path: filePath, createdAt: stat.birthtime.toISOString(), size: stat.size };
  }));
  return values.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
