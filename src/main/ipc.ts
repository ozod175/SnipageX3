import { app, dialog, ipcMain } from "electron";
import { applyTheme, runWindowAction } from "./services/appearance-service";
import { getAiStatus, listAiModels, runAiAction } from "./services/ai-service";
import { createBackup, listBackups, restoreBackup, validateBackup } from "./services/backup-service";
import {
  connectRdpConexion,
  deleteCliente,
  deleteConexion,
  forgetRdpCredential,
  listClientes,
  listConexiones,
  openSyracuseConexion,
  revealConexionPassword,
  saveCliente,
  saveConexion
} from "./services/cliente-service";
import { closeDatabase, db } from "./services/database";
import { exportSnippet } from "./services/export-service";
import { chooseGlossaryFile, getGlossaryStatus, openGlossaryFile, useGlossaryPath } from "./services/glossary-service";
import { choosePromptsFile, getPromptsStatus, openPromptsFile, restoreDefaultPrompts } from "./services/prompts-service";
import { logError } from "./services/logger";
import { checkForUpdates, getUpdateState, installUpdate, setUpdateToken } from "./services/update-service";
import {
  addAttachment,
  bulkDelete,
  bulkMove,
  bulkSetTrashed,
  compareVersions,
  deleteModule,
  deleteModulesByName,
  deleteSnippet,
  deleteTag,
  downloadAttachment,
  duplicateSnippet,
  getDashboard,
  getSnippet,
  listModuleGroups,
  listModules,
  listSnippets,
  listTags,
  openAttachment,
  removeAttachment,
  restoreVersion,
  saveModule,
  saveSnippet,
  saveTag,
  setTrashed,
  toggleFavorite
} from "./services/snippet-service";
import { getSettings, getStartupState, getUiLayout, saveSettings, saveStartupState, saveUiLayout } from "./services/settings-service";

export function registerIpc(mainWindow: () => Electron.BrowserWindow | null): void {
  handle("dashboard:get", () => getDashboard());
  handle("snippets:list", (_, search) => listSnippets(search));
  handle("snippets:get", (_, id: string) => getSnippet(id));
  handle("snippets:save", (_, draft) => saveSnippet(draft));
  handle("snippets:trash", (_, id: string) => setTrashed(id, true));
  handle("snippets:restore", (_, id: string) => setTrashed(id, false));
  handle("snippets:remove", (_, id: string) => deleteSnippet(id));
  handle("snippets:favorite", (_, id: string, favorite: boolean) => toggleFavorite(id, favorite));
  handle("snippets:bulkTrash", (_, ids: string[], deleted: boolean) => bulkSetTrashed(ids, deleted));
  handle("snippets:bulkMove", (_, ids: string[], moduleId: string) => bulkMove(ids, moduleId));
  handle("snippets:bulkRemove", (_, ids: string[]) => bulkDelete(ids));
  handle("snippets:duplicate", (_, id: string) => duplicateSnippet(id));
  handle("snippets:attachment", (_, id: string) => addAttachment(id));
  handle("snippets:attachment:open", (_, attachmentId: string) => openAttachment(attachmentId));
  handle("snippets:attachment:download", (_, attachmentId: string) => downloadAttachment(attachmentId));
  handle("snippets:attachment:remove", (_, attachmentId: string) => removeAttachment(attachmentId));
  handle("snippets:compare", (_, id: string, left: number, right: number) => compareVersions(id, left, right));
  handle("snippets:restoreVersion", (_, id: string, version: number) => restoreVersion(id, version));
  handle("snippets:export", async (_, id: string, format) => {
    const snippet = await getSnippet(id);
    if (!snippet) throw new Error("Snippet no encontrado.");
    return exportSnippet(snippet, format);
  });

  handle("modules:list", (_, clienteId?: string) => listModules(clienteId));
  handle("modules:groups", () => listModuleGroups());
  handle("modules:save", (_, value) => saveModule(value));
  handle("modules:remove", (_, id: string, force?: boolean) => deleteModule(id, force));
  handle("modules:removeByName", (_, name: string, force?: boolean) => deleteModulesByName(name, force));
  handle("tags:list", () => listTags());
  handle("tags:save", (_, value) => saveTag(value));
  handle("tags:remove", (_, id: string) => deleteTag(id));

  handle("clientes:list", () => listClientes());
  handle("clientes:save", (_, value) => saveCliente(value));
  handle("clientes:remove", (_, id: string) => deleteCliente(id));
  handle("clientes:conexiones:list", (_, clienteId: string) => listConexiones(clienteId));
  handle("clientes:conexiones:save", (_, value) => saveConexion(value));
  handle("clientes:conexiones:remove", (_, id: string) => deleteConexion(id));
  handle("clientes:conexiones:openSyracuse", (_, id: string) => openSyracuseConexion(id));
  handle("clientes:conexiones:connectRdp", (_, id: string) => connectRdpConexion(id));
  handle("clientes:conexiones:forgetRdpCredential", (_, id: string) => forgetRdpCredential(id));
  handle("clientes:conexiones:revealPassword", (_, id: string) => revealConexionPassword(id));

  handle("settings:get", () => getSettings());
  handle("settings:save", (_, settings) => saveSettings(settings));
  handle("state:get", () => getStartupState());
  handle("state:save", (_, state) => saveStartupState(state));
  handle("layout:get", () => getUiLayout());
  handle("layout:save", (_, layout) => saveUiLayout(layout));
  handle("settings:chooseDirectory", async (_, kind: "backup" | "export") => {
    const dialogOptions: Electron.OpenDialogOptions = {
      title: kind === "backup" ? "Seleccionar carpeta de backups" : "Seleccionar carpeta de exportaciones",
      properties: ["openDirectory", "createDirectory"]
    };
    const win = mainWindow();
    const result = win ? await dialog.showOpenDialog(win, dialogOptions) : await dialog.showOpenDialog(dialogOptions);
    return result.canceled ? null : result.filePaths[0] ?? null;
  });

  handle("backups:create", () => createBackup());
  handle("backups:list", () => listBackups());
  handle("backups:restore", async (_, source: string) => {
    await validateBackup(source);
    const messageOptions: Electron.MessageBoxOptions = {
      type: "warning",
      title: "Restaurar copia de seguridad",
      message: "Se reemplazará la base de datos actual y la aplicación se reiniciará.",
      detail: "Los cambios no guardados se perderán.",
      buttons: ["Cancelar", "Restaurar"],
      defaultId: 0,
      cancelId: 0
    };
    const win = mainWindow();
    const confirmation = win ? await dialog.showMessageBox(win, messageOptions) : await dialog.showMessageBox(messageOptions);
    if (confirmation.response !== 1) return;
    await db().$executeRawUnsafe("PRAGMA wal_checkpoint(FULL)");
    await closeDatabase();
    await restoreBackup(source);
    app.relaunch();
    app.exit(0);
  });
  handle("logs:list", () => db().log.findMany({ take: 200, orderBy: { date: "desc" } }).then((rows) => rows.map((row) => ({ ...row, date: row.date.toISOString() }))));
  handle("prompts:status", () => getPromptsStatus());
  handle("prompts:choose", () => choosePromptsFile(mainWindow()));
  handle("prompts:open", () => openPromptsFile());
  handle("prompts:restoreDefault", () => restoreDefaultPrompts());
  handle("glossary:status", () => getGlossaryStatus());
  handle("glossary:choose", () => chooseGlossaryFile(mainWindow()));
  handle("glossary:open", () => openGlossaryFile());
  handle("glossary:usePath", (_, mode: "default" | "none") => useGlossaryPath(mode));
  handle("updates:state", () => getUpdateState());
  handle("updates:check", () => checkForUpdates());
  handle("updates:install", () => installUpdate());
  handle("updates:setToken", (_, token: string) => setUpdateToken(String(token ?? "")));
  handle("appearance:apply", (_, theme) => applyTheme(mainWindow(), theme));
  handle("window:action", (_, action) => runWindowAction(mainWindow(), action));
  handle("window:isMaximized", () => mainWindow()?.isMaximized() ?? false);
  handle("ai:status", () => getAiStatus());
  handle("ai:run", (_, input) => runAiAction(input));
  handle("ai:models", () => listAiModels());
}

function handle(channel: string, listener: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown): void {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return await listener(event, ...args);
    } catch (error) {
      await logError(`IPC ${channel}: ${error instanceof Error ? error.message : String(error)}`, error);
      throw new Error(error instanceof Error ? error.message : "Se produjo un error inesperado.");
    }
  });
}
