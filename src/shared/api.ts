import type {
  AiAction,
  AiModelInfo,
  AiRunInput,
  AiRunResult,
  AiStatus,
  AppSettings,
  AppStartupState,
  UiLayout,
  AttachmentDto,
  BackupInfo,
  ClienteDraft,
  ClienteDto,
  ConexionDraft,
  ConexionDto,
  DashboardData,
  DiffLine,
  ExportFormat,
  GlossaryChooseResult,
  GlossaryFileStatus,
  LogDto,
  PromptsChooseResult,
  PromptsFileStatus,
  ModuleDto,
  ModuleGroup,
  Paginated,
  SnippetDetail,
  SnippetDraft,
  SnippetSearch,
  SnippetSummary,
  TagDto
} from "./types";
import type { UpdateState } from "./updates";
import type { ResolvedMode, ThemeChoice, WindowAction } from "./appearance";

export interface SnipageApi {
  dashboard(): Promise<DashboardData>;
  snippets: {
    list(search: SnippetSearch): Promise<Paginated<SnippetSummary>>;
    get(id: string): Promise<SnippetDetail | null>;
    save(draft: SnippetDraft): Promise<SnippetDetail>;
    trash(id: string): Promise<void>;
    restore(id: string): Promise<void>;
    remove(id: string): Promise<void>;
    toggleFavorite(id: string, favorite: boolean): Promise<void>;
    bulkTrash(ids: string[], deleted: boolean): Promise<void>;
    bulkMove(ids: string[], moduleId: string): Promise<void>;
    bulkRemove(ids: string[]): Promise<void>;
    duplicate(id: string): Promise<SnippetDetail>;
    addAttachment(id: string): Promise<AttachmentDto | null>;
    openAttachment(attachmentId: string): Promise<void>;
    downloadAttachment(attachmentId: string): Promise<string | null>;
    removeAttachment(attachmentId: string): Promise<void>;
    export(id: string, format: ExportFormat): Promise<string | null>;
    compare(id: string, leftVersion: number, rightVersion: number): Promise<DiffLine[]>;
    restoreVersion(id: string, version: number): Promise<SnippetDetail>;
  };
  clientes: {
    list(): Promise<ClienteDto[]>;
    save(cliente: ClienteDraft): Promise<ClienteDto>;
    remove(id: string): Promise<void>;
    conexiones: {
      list(clienteId: string): Promise<ConexionDto[]>;
      save(conexion: ConexionDraft): Promise<ConexionDto>;
      remove(id: string): Promise<void>;
      openSyracuse(id: string): Promise<void>;
      connectRdp(id: string): Promise<void>;
      forgetRdpCredential(id: string): Promise<void>;
      revealPassword(id: string): Promise<string>;
    };
  };
  modules: {
    list(clienteId?: string): Promise<ModuleDto[]>;
    groups(): Promise<ModuleGroup[]>;
    save(module: Pick<ModuleDto, "id" | "clienteId" | "name" | "description" | "color" | "icon" | "order">): Promise<ModuleDto>;
    remove(id: string, force?: boolean): Promise<{ deleted: boolean; snippetCount: number }>;
    removeByName(name: string, force?: boolean): Promise<{ deleted: boolean; snippetCount: number; clienteCount: number }>;
  };
  tags: {
    list(): Promise<TagDto[]>;
    save(tag: Pick<TagDto, "id" | "name" | "color">): Promise<TagDto>;
    remove(id: string): Promise<void>;
  };
  settings: {
    get(): Promise<AppSettings>;
    save(settings: Partial<AppSettings> & { aiApiKey?: string }): Promise<AppSettings>;
    chooseDirectory(kind: "backup" | "export"): Promise<string | null>;
  };
  state: {
    get(): Promise<AppStartupState | null>;
    save(state: AppStartupState): Promise<void>;
  };
  layout: {
    get(): Promise<UiLayout>;
    /** Guarda solo las claves indicadas; el resto de la disposición se conserva. */
    save(layout: UiLayout): Promise<void>;
  };
  backups: {
    create(): Promise<BackupInfo>;
    list(): Promise<BackupInfo[]>;
    restore(path: string): Promise<void>;
  };
  logs(): Promise<LogDto[]>;
  prompts: {
    status(): Promise<PromptsFileStatus>;
    /** Abre el selector de ficheros; solo acepta un fichero con formato válido. */
    choose(): Promise<PromptsChooseResult>;
    /** Abre el fichero de instrucciones con la aplicación por defecto (Bloc de notas, etc.). */
    open(): Promise<void>;
    /** Vuelve al fichero predeterminado (en la carpeta de datos), guardando una copia del anterior. */
    restoreDefault(): Promise<PromptsFileStatus>;
  };
  glossary: {
    status(): Promise<GlossaryFileStatus>;
    /** Abre el selector de ficheros; la ruta se guarda en cuanto se elige un fichero legible. */
    choose(): Promise<GlossaryChooseResult>;
    /** Abre glosario.md con la aplicación por defecto (Bloc de notas, etc.). */
    open(): Promise<void>;
    /** "default": junto a prompts.md. "none": sin ruta (la IA trabaja sin glosario). */
    usePath(mode: "default" | "none"): Promise<GlossaryFileStatus>;
  };
  updates: {
    state(): Promise<UpdateState>;
    /** Comprueba ahora (manual). Si hay versión nueva empieza a descargarla; el progreso llega por `onState`. */
    check(): Promise<UpdateState>;
    /** Cierra la aplicación, instala la versión descargada y la vuelve a abrir. */
    install(): Promise<void>;
    /** Guarda (cifrado) el token de GitHub de solo lectura. Cadena vacía = quitarlo. Nunca se devuelve. */
    setToken(token: string): Promise<UpdateState>;
    /** Cambios de estado emitidos por el proceso principal. Devuelve la función para dejar de escuchar. */
    onState(listener: (state: UpdateState) => void): () => void;
  };
  appearance: {
    /** Aplica el tema a la ventana nativa (barra de título, bordes, fondo). Devuelve el modo resuelto. */
    apply(theme: ThemeChoice): Promise<ResolvedMode>;
    /** Avisa cuando cambia el tema del sistema (solo relevante con tema «Sistema»). */
    onSystemChange(listener: (mode: ResolvedMode) => void): () => void;
  };
  window: {
    action(action: WindowAction): Promise<void>;
    isMaximized(): Promise<boolean>;
    onMaximizeChange(listener: (maximized: boolean) => void): () => void;
  };
  ai: {
    status(): Promise<AiStatus>;
    run(input: AiRunInput): Promise<AiRunResult>;
    /** Consulta GET {aiBaseUrl}/models con la API key configurada para listar los modelos disponibles en Groq. */
    models(): Promise<AiModelInfo[]>;
  };
}

declare global {
  interface Window {
    snipage: SnipageApi;
  }
}

