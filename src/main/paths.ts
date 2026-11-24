import { app } from "electron";
import fs from "node:fs/promises";
import path from "node:path";

interface RuntimeConfig {
  databasePath?: string;
}

const configPath = () => path.join(app.getPath("userData"), "runtime2-config.json");

export async function getRuntimeConfig(): Promise<RuntimeConfig> {
  try {
    return JSON.parse(await fs.readFile(configPath(), "utf8")) as RuntimeConfig;
  } catch {
    return {};
  }
}

export async function saveRuntimeConfig(config: RuntimeConfig): Promise<void> {
  await fs.mkdir(app.getPath("userData"), { recursive: true });
  await fs.writeFile(configPath(), JSON.stringify(config, null, 2), "utf8");
}

export async function getDatabasePath(): Promise<string> {
  const config = await getRuntimeConfig();
  return config.databasePath || path.join(app.getPath("userData"), "snipage-x3.db");
}

export function getAttachmentsPath(): string {
  return path.join(app.getPath("userData"), "attachments");
}

export function getDefaultBackupPath(): string {
  return path.join(app.getPath("userData"), "backups");
}

export function getDefaultExportPath(): string {
  return path.join(app.getPath("documents"), "Snipage X3 Exports");
}

