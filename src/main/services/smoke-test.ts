import { app, safeStorage } from "electron";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { LATEST_SCHEMA_VERSION, getSchemaVersion, verifySchema } from "./schema-migrations";
import { databasePath, db, lastMigrationReport } from "./database";
import { defaultPromptsPath, loadPromptSections } from "./prompts-service";
import { buildGlossaryBlock, getGlossaryStatus } from "./glossary-service";
import { loadGlossaryBlock } from "./glossary-loader";
import { getAttachmentsPath } from "../paths";
import { deleteSnippet, getSnippet, listSnippets, saveSnippet } from "./snippet-service";
import { SYSTEM_TAGS } from "../../shared/system-tags";
import { isPlaceholderRepo, readPublishRepo, readPublishRepoFromUpdateYml } from "../../shared/updates";

export interface SmokeCheck { name: string; ok: boolean; detail: string }
export interface SmokeReport { ok: boolean; appVersion: string; userData: string; databasePath: string; checks: SmokeCheck[] }

/**
 * Autocomprobación del primer arranque (se lanza con `--smoke-test`). Se ejecuta SIEMPRE sobre
 * una carpeta de datos temporal (nunca sobre los datos reales del usuario) y comprueba que una
 * instalación limpia crea la base de datos completa y puede leer/escribir.
 */
export async function runSmokeTest(): Promise<SmokeReport> {
  const checks: SmokeCheck[] = [];
  const check = async (name: string, fn: () => Promise<string>) => {
    try { checks.push({ name, ok: true, detail: await fn() }); }
    catch (error) { checks.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) }); }
  };
  const expect = (condition: boolean, message: string) => { if (!condition) throw new Error(message); };

  await check("Fichero de base de datos creado en la carpeta de datos del usuario", async () => {
    const stat = await fs.stat(databasePath());
    expect(stat.size > 0, "El fichero .db está vacío");
    expect(databasePath().startsWith(app.getPath("userData")), `La BD no está en userData: ${databasePath()}`);
    return `${databasePath()} (${stat.size} bytes)`;
  });
  await check("Versión de esquema aplicada", async () => {
    const version = await getSchemaVersion(db());
    expect(version === LATEST_SCHEMA_VERSION, `user_version=${version}, esperado ${LATEST_SCHEMA_VERSION}`);
    const report = lastMigrationReport();
    return `v${version} (migración: ${report ? `${report.from}→${report.to}${report.fresh ? ", instalación nueva" : ""}` : "ninguna"})`;
  });
  await check("Todas las tablas y columnas del esquema existen", async () => { await verifySchema(db()); return "OK"; });
  await check("Índices únicos y claves foráneas", async () => {
    const indexes = await db().$queryRawUnsafe<Array<{ name: string }>>("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE '%\\_key' ESCAPE '\\'");
    expect(indexes.length >= 5, `Solo ${indexes.length} índices únicos (esperados 5)`);
    const fks = await db().$queryRawUnsafe<Array<{ table: string }>>("PRAGMA foreign_key_list(snippets)");
    expect(fks.length === 1, "Falta la clave foránea snippets→modules");
    const fts = await db().$queryRawUnsafe<Array<{ name: string }>>("SELECT name FROM sqlite_master WHERE name IN ('snippets_fts','snippets_ai','snippets_ad','snippets_au')");
    expect(fts.length === 4, "Falta el índice de búsqueda (FTS) o sus disparadores");
    return `${indexes.length} índices únicos, FK y FTS correctos`;
  });
  await check("Datos iniciales (cliente General, módulos y etiquetas de sistema)", async () => {
    const clientes = await db().cliente.count();
    const modules = await db().module.count();
    const tags = await db().tag.count({ where: { id: { in: [SYSTEM_TAGS.snippet.id, SYSTEM_TAGS.note.id] } } });
    expect(clientes >= 1 && modules >= 1, `clientes=${clientes}, módulos=${modules}`);
    expect(tags === 2, `Etiquetas de sistema: ${tags}/2`);
    return `${clientes} cliente(s), ${modules} módulos, 2 etiquetas de sistema`;
  });
  await check("Escritura y lectura (snippet, nota y búsqueda de texto)", async () => {
    const module = await db().module.findFirstOrThrow();
    const base = { description: "", clienteId: module.clienteId, moduleId: module.id, notes: "", compatibility: "", author: "", favorite: false, difficulty: "intermedio", tagIds: [], relatedIds: [] };
    const snippet = await saveSnippet({ ...base, title: "smoke-test snippet", language: "sql", code: "select 'smoke_unico' from dual" });
    const note = await saveSnippet({ ...base, title: "smoke-test nota", kind: "note", language: "text", code: "<!--snx--><p>nota smoke_unico</p>" });
    try {
      expect(snippet.kind === "snippet" && note.kind === "note", "Clasificación incorrecta");
      expect((await getSnippet(snippet.id))?.code.includes("smoke_unico") === true, "No se pudo leer el snippet");
      const found = await listSnippets({ query: "smoke_unico" });
      expect(found.total === 2, `La búsqueda FTS devolvió ${found.total} resultados (esperado 2)`);
    } finally {
      await deleteSnippet(snippet.id);
      await deleteSnippet(note.id);
    }
    return "OK (creado, leído, buscado y eliminado)";
  });
  await check("Carpeta de adjuntos escribible", async () => {
    const dir = getAttachmentsPath();
    await fs.mkdir(dir, { recursive: true });
    const probe = path.join(dir, ".smoke");
    await fs.writeFile(probe, "ok");
    await fs.rm(probe);
    return dir;
  });
  await check("Fichero de instrucciones de la IA (primera ejecución)", async () => {
    const sections = await loadPromptSections();
    expect(Object.keys(sections).length === 5, "Faltan secciones");
    return `${defaultPromptsPath()} (5 secciones)`;
  });
  await check("Glosario de la IA (copia inicial junto a prompts.md; su ausencia no rompe la petición)", async () => {
    const status = await getGlossaryStatus();
    expect(status.exists && !status.error, `glosario.md no se creó o no se puede leer: ${status.error ?? status.path}`);
    expect(path.dirname(status.path) === path.dirname(defaultPromptsPath()), `glosario.md no está junto a prompts.md: ${status.path}`);
    await buildGlossaryBlock("Trbegin"); // no debe lanzar (si lanza, esta comprobación falla)
    const missing = await loadGlossaryBlock({ enabled: true, filePath: path.join(app.getPath("userData"), "no-existe.md"), maxChars: 4000, code: "Trbegin" });
    expect(missing.block === null && missing.warnings.length === 1, "Un glosario ausente debe dar petición sin glosario y un aviso");
    return `${status.path} (${status.entryCount} entradas válidas)`;
  });
  await check("Actualizaciones automáticas (módulo electron-updater, app-update.yml y repositorio)", async () => {
    const mod = await import("electron-updater"); // si no está empaquetado, esta línea lanza
    expect(typeof mod.NsisUpdater === "function" || typeof mod.AppUpdater === "function", "electron-updater se cargó pero no expone el actualizador");
    if (app.isPackaged) {
      const yml = path.join(process.resourcesPath, "app-update.yml");
      expect(fsSync.existsSync(yml), `Falta ${yml}: electron-builder no generó la configuración de actualización (¿falta build.publish en package.json?)`);
      const repo = readPublishRepoFromUpdateYml(fsSync.readFileSync(yml, "utf8"));
      expect(repo !== null, `Falta el repositorio (owner/repo) en ${yml} (¿falta build.publish con provider github en package.json?)`);
      // Un owner de ejemplo no hace fallar la comprobación (se puede compilar sin publicar), pero se avisa en el detalle.
      return isPlaceholderRepo(repo) ? `módulo OK; ATENCIÓN: repositorio sin configurar (${repo?.owner}/${repo?.repo}) — edita build.publish en package.json` : `módulo OK; repositorio ${repo?.owner}/${repo?.repo}`;
    }
    const pkg = JSON.parse(fsSync.readFileSync(path.join(app.getAppPath(), "package.json"), "utf8")) as unknown;
    const repo = readPublishRepo(pkg);
    expect(repo !== null, "package.json no tiene build.publish con provider github (owner/repo)");
    // Un owner de ejemplo no hace fallar la comprobación (se puede compilar sin publicar), pero se avisa en el detalle.
    return isPlaceholderRepo(repo) ? `módulo OK; ATENCIÓN: repositorio sin configurar (${repo?.owner}/${repo?.repo}) — edita build.publish en package.json` : `módulo OK; repositorio ${repo?.owner}/${repo?.repo}`;
  });
  await check("Cifrado del sistema para la API Key (DPAPI en Windows)", async () => {
    expect(safeStorage.isEncryptionAvailable(), "safeStorage no está disponible (la API Key solo podría usarse vía variable de entorno GROQ_API_KEY)");
    return "disponible";
  });

  return { ok: checks.every((c) => c.ok), appVersion: app.getVersion(), userData: app.getPath("userData"), databasePath: databasePath(), checks };
}
