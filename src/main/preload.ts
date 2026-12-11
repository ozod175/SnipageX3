import { contextBridge, ipcRenderer } from "electron";
import type { SnipageApi } from "../shared/api";

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args) as Promise<T>;

const api: SnipageApi = {
  dashboard: () => invoke("dashboard:get"),
  snippets: {
    list: (search) => invoke("snippets:list", search),
    get: (id) => invoke("snippets:get", id),
    save: (draft) => invoke("snippets:save", draft),
    trash: (id) => invoke("snippets:trash", id),
    restore: (id) => invoke("snippets:restore", id),
    remove: (id) => invoke("snippets:remove", id),
    toggleFavorite: (id, favorite) => invoke("snippets:favorite", id, favorite),
    bulkTrash: (ids, deleted) => invoke("snippets:bulkTrash", ids, deleted),
    bulkMove: (ids, moduleId) => invoke("snippets:bulkMove", ids, moduleId),
    bulkRemove: (ids) => invoke("snippets:bulkRemove", ids),
    duplicate: (id) => invoke("snippets:duplicate", id),
    addAttachment: (id) => invoke("snippets:attachment", id),
    openAttachment: (attachmentId) => invoke("snippets:attachment:open", attachmentId),
    downloadAttachment: (attachmentId) => invoke("snippets:attachment:download", attachmentId),
    removeAttachment: (attachmentId) => invoke("snippets:attachment:remove", attachmentId),
    export: (id, format) => invoke("snippets:export", id, format),
    compare: (id, left, right) => invoke("snippets:compare", id, left, right),
    restoreVersion: (id, version) => invoke("snippets:restoreVersion", id, version)
  },
  modules: {
    list: (clienteId) => invoke("modules:list", clienteId),
    groups: () => invoke("modules:groups"),
    save: (value) => invoke("modules:save", value),
    remove: (id, force) => invoke("modules:remove", id, force),
    removeByName: (name, force) => invoke("modules:removeByName", name, force)
  },
  clientes: {
    list: () => invoke("clientes:list"),
    save: (value) => invoke("clientes:save", value),
    remove: (id) => invoke("clientes:remove", id),
    conexiones: {
      list: (clienteId) => invoke("clientes:conexiones:list", clienteId),
      save: (value) => invoke("clientes:conexiones:save", value),
      remove: (id) => invoke("clientes:conexiones:remove", id),
      openSyracuse: (id) => invoke("clientes:conexiones:openSyracuse", id),
      connectRdp: (id) => invoke("clientes:conexiones:connectRdp", id),
      forgetRdpCredential: (id) => invoke("clientes:conexiones:forgetRdpCredential", id),
      revealPassword: (id) => invoke("clientes:conexiones:revealPassword", id)
    }
  },
  tags: {
    list: () => invoke("tags:list"),
    save: (value) => invoke("tags:save", value),
    remove: (id) => invoke("tags:remove", id)
  },
  settings: {
    get: () => invoke("settings:get"),
    save: (settings) => invoke("settings:save", settings),
    chooseDirectory: (kind) => invoke("settings:chooseDirectory", kind)
  },
  state: {
    get: () => invoke("state:get"),
    save: (state) => invoke("state:save", state)
  },
  layout: {
    get: () => invoke("layout:get"),
    save: (layout) => invoke("layout:save", layout)
  },
  backups: { create: () => invoke("backups:create"), list: () => invoke("backups:list"), restore: (path) => invoke("backups:restore", path) },
  logs: () => invoke("logs:list"),
  prompts: {
    status: () => invoke("prompts:status"),
    choose: () => invoke("prompts:choose"),
    open: () => invoke("prompts:open"),
    restoreDefault: () => invoke("prompts:restoreDefault")
  },
  glossary: {
    status: () => invoke("glossary:status"),
    choose: () => invoke("glossary:choose"),
    open: () => invoke("glossary:open"),
    usePath: (mode) => invoke("glossary:usePath", mode)
  },
  updates: {
    state: () => invoke("updates:state"),
    check: () => invoke("updates:check"),
    install: () => invoke("updates:install"),
    setToken: (token) => invoke("updates:setToken", token),
    onState: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, state: Parameters<typeof listener>[0]) => listener(state);
      ipcRenderer.on("updates:state", handler);
      return () => { ipcRenderer.removeListener("updates:state", handler); };
    }
  },
  appearance: {
    apply: (theme) => invoke("appearance:apply", theme),
    onSystemChange: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, mode: Parameters<typeof listener>[0]) => listener(mode);
      ipcRenderer.on("appearance:system", handler);
      return () => { ipcRenderer.removeListener("appearance:system", handler); };
    }
  },
  window: {
    action: (action) => invoke("window:action", action),
    isMaximized: () => invoke("window:isMaximized"),
    onMaximizeChange: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, maximized: boolean) => listener(maximized);
      ipcRenderer.on("window:maximized", handler);
      return () => { ipcRenderer.removeListener("window:maximized", handler); };
    }
  },
  ai: {
    status: () => invoke("ai:status"),
    run: (input) => invoke("ai:run", input),
    models: () => invoke("ai:models")
  }
};

contextBridge.exposeInMainWorld("snipage", api);

