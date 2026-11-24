/**
 * Lenguajes que se ofrecen en el selector. Las variantes SQL antiguas
 * ("oracle-sql", "plsql") se unifican en "sql"; Batch, HTML y CSS ya no se
 * ofrecen (los snippets antiguos con esos valores se siguen abriendo en modo
 * texto neutro, ver shared/languages.ts).
 */
export const LANGUAGES = [
  "sage-x3",
  "sql",
  "javascript",
  "typescript",
  "xml",
  "json",
  "powershell"
] as const;

export type SnippetLanguage = (typeof LANGUAGES)[number];
export type ExportFormat = "markdown" | "html" | "pdf" | "json";
/** Clasificación de un contenido: se materializa con las etiquetas de sistema "Snippet" y "Nota". */
export type SnippetKind = "snippet" | "note";

/** Valores iniciales al crear contenido nuevo desde el árbol (cliente/módulo y tipo). */
export interface NewContentPreset {
  clienteId: string;
  moduleId: string;
  kind?: SnippetKind;
}

export type NavigationView =
  | "dashboard"
  | "all"
  | "favorites"
  | "recent"
  | "clientes"
  | "modules"
  | "tags"
  | "settings"
  | "trash";

export type ConexionTipo = "SYRACUSE" | "RDP" | "VPN";

export interface ConexionDto {
  id: string;
  clienteId: string;
  tipo: ConexionTipo;
  nombre: string;
  // Syracuse
  url: string;
  // Escritorio remoto / VPN
  servidor: string;
  usuario: string;
  hasPassword: boolean; // nunca se envía la contraseña en claro, solo si hay una guardada
  // VPN
  vpnTipo: string;
  requiereToken: boolean;
  observaciones: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConexionDraft {
  id?: string;
  clienteId: string;
  tipo: ConexionTipo;
  nombre: string;
  url?: string;
  servidor?: string;
  usuario?: string;
  password?: string; // dejar vacío al editar = no cambiar la contraseña guardada
  vpnTipo?: string;
  requiereToken?: boolean;
  observaciones?: string;
}

export interface ClienteDto {
  id: string;
  nombre: string;
  descripcion: string;
  icono: string;
  color: string;
  order: number;
  createdAt: string;
  updatedAt: string;
  _count?: { modules: number };
}

export interface ClienteDraft {
  id?: string;
  nombre: string;
  descripcion?: string;
  icono?: string;
  color?: string;
  moduleNames?: string[]; // solo se usa al CREAR: crea estos módulos automáticamente bajo el cliente nuevo
}

export interface ModuleDto {
  id: string;
  clienteId: string | null;
  name: string;
  description: string;
  icon: string;
  color: string;
  order: number;
  createdAt: string;
  updatedAt: string;
  _count?: { snippets: number };
}

export interface ModuleGroupInstance {
  moduleId: string;
  clienteId: string | null;
  clienteNombre: string;
  snippetCount: number;
  color: string;
}

export interface ModuleGroup {
  name: string;
  instances: ModuleGroupInstance[];
}

export interface TagDto {
  id: string;
  name: string;
  color: string;
  /** Etiqueta de sistema ("Snippet" / "Nota"): no se puede renombrar ni borrar. */
  system?: boolean;
  _count?: { snippets: number };
}

export interface AttachmentDto {
  id: string;
  filename: string;
  filepath: string;
  type: string;
}

export interface VersionDto {
  id: string;
  version: number;
  description: string;
  code: string;
  createdAt: string;
}

export interface RelatedSnippetDto {
  id: string;
  title: string;
  kind: SnippetKind;
  language: string;
  module?: Pick<ModuleDto, "id" | "name" | "color"> | null;
  cliente?: Pick<ClienteDto, "id" | "nombre" | "color"> | null;
}

export interface SnippetSummary {
  id: string;
  title: string;
  description: string;
  kind: SnippetKind;
  language: string;
  favorite: boolean;
  difficulty: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  module: Pick<ModuleDto, "id" | "name" | "color"> | null;
  cliente: Pick<ClienteDto, "id" | "nombre" | "color"> | null;
  tags: TagDto[];
}

export interface SnippetDetail extends SnippetSummary {
  moduleId: string | null;
  code: string;
  notes: string;
  compatibility: string;
  author: string;
  deleted: boolean;
  attachments: AttachmentDto[];
  versions: VersionDto[];
  related: RelatedSnippetDto[];
}

export interface SnippetDraft {
  id?: string;
  title: string;
  description: string;
  clienteId: string | null; // usado por el formulario para filtrar el desplegable de módulos; el dato que se guarda de verdad es moduleId
  moduleId: string | null;
  /** Clasificación. Si no se indica: se conserva la actual al editar y es "snippet" al crear. */
  kind?: SnippetKind;
  /** Para notas el lenguaje no se usa (se guarda "text"). Admite valores antiguos (batch/html/css). */
  language: string;
  /** Snippet: código. Nota: HTML enriquecido (con marcador, ver shared/rich-text.ts). */
  code: string;
  notes: string;
  compatibility: string;
  author: string;
  favorite: boolean;
  difficulty: string;
  /** Solo etiquetas normales: las de clasificación las gestiona el servicio según `kind`. */
  tagIds: string[];
  relatedIds: string[];
}

export interface SnippetSearch {
  query?: string;
  clienteId?: string; // sin definir = buscar en todos los clientes (comportamiento por defecto)
  moduleId?: string;
  tagId?: string;
  tagIds?: string[]; // el contenido debe tener TODAS las etiquetas indicadas
  kind?: SnippetKind;
  favorite?: boolean;
  deleted?: boolean;
  recent?: boolean;
  page?: number;
  pageSize?: number;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DashboardData {
  totalSnippets: number; // solo contenido clasificado como Snippet
  totalNotes: number; // solo contenido clasificado como Nota
  snippetsThisMonth: number;
  favorites: number;
  recent: SnippetSummary[];
  topTags: Array<TagDto & { uses: number }>;
  byModule: Array<{ name: string; color: string; count: number }>;
}

export type StartupBehavior = "dashboard" | "lastClient" | "lastLocation";

export interface AppSettings {
  theme: "dark" | "light" | "system";
  databasePath: string;
  backupPath: string;
  exportPath: string;
  aiEnabled: boolean;
  aiBaseUrl: string;
  aiModel: string;
  aiConfigured: boolean;
  /** Casilla «Usar glosario»: si está desactivada la IA trabaja sin glosario. */
  aiGlossaryEnabled: boolean;
  /** Máximo de caracteres del bloque de glosario que se añade a cada petición (cabecera incluida). */
  aiGlossaryMaxChars: number;
  startupBehavior: StartupBehavior;
  restoreWindowBounds: boolean;
  /** Buscar actualizaciones en GitHub al abrir y cada 4 horas (el botón «Buscar ahora» funciona siempre). */
  updateAutoCheck: boolean;
}

/** Preferencias de disposición de la interfaz (orden del menú lateral y de las columnas del listado). */
export interface UiLayout {
  navOrder?: NavigationView[];
  snippetColumns?: string[];
}

/** Última ubicación de navegación, para "Al iniciar: Última ubicación / Último cliente". */
export interface AppStartupState {
  view: NavigationView;
  clienteId?: string;
  snippetId?: string;
}

export type AiAction = "explain" | "bugs" | "optimize" | "docs";

export interface AiRunInput {
  action: AiAction;
  code: string;
  title?: string;
  language: string;
}

export interface PromptsFileStatus {
  path: string;
  isDefault: boolean;
  exists: boolean;
  valid: boolean;
  /** Mensaje comprensible si el fichero no existe, no se puede leer o su formato no es válido. */
  error?: string;
}

export interface PromptsChooseResult {
  changed: boolean;
  status: PromptsFileStatus;
  /** Motivo por el que el fichero elegido se ha rechazado (la ruta anterior se conserva). */
  error?: string;
}

/** Estado del fichero glosario.md para Configuración. */
export interface GlossaryFileStatus {
  /** Ruta efectiva ("" si no hay ruta configurada). */
  path: string;
  /** "default" = junto a prompts.md; "custom" = elegida a mano; "empty" = sin ruta (sin glosario). */
  mode: "default" | "custom" | "empty";
  exists: boolean;
  /** Entradas válidas encontradas (incluye las "claves: *"). */
  entryCount: number;
  alwaysCount: number;
  /** Avisos: entradas ignoradas, codificación sospechosa, etc. */
  warnings: string[];
  /** Mensaje comprensible si el fichero no existe o no se puede leer. */
  error?: string;
}

export interface GlossaryChooseResult {
  changed: boolean;
  status: GlossaryFileStatus;
  error?: string;
}

export interface AiRunResult {
  output: string;
}

export interface AiStatus {
  available: boolean;
  model: string;
  message: string;
}

/** Modelo disponible en la cuenta de Groq del usuario (GET /openai/v1/models). */
export interface AiModelInfo {
  id: string;
  ownedBy?: string;
  contextWindow?: number;
}

export interface BackupInfo {
  filename: string;
  path: string;
  createdAt: string;
  size: number;
}

export interface LogDto {
  id: string;
  date: string;
  type: string;
  message: string;
  stacktrace: string;
}

export interface DiffLine {
  type: "same" | "added" | "removed";
  value: string;
}

