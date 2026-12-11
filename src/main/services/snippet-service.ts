import { dialog, shell } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { diffLines } from "../../shared/diff";
import { normalizeLanguage, TEXT_LANGUAGE } from "../../shared/languages";
import { snippetDraftSchema } from "../../shared/snippet-validation";
import { isSystemTagId, isSystemTagName, SYSTEM_TAG_IDS, SYSTEM_TAGS } from "../../shared/system-tags";
import type {
  AttachmentDto,
  DashboardData,
  DiffLine,
  ModuleDto,
  ModuleGroup,
  Paginated,
  SnippetDetail,
  SnippetDraft,
  SnippetKind,
  SnippetSearch,
  SnippetSummary,
  TagDto
} from "../../shared/types";
import { getAttachmentsPath } from "../paths";
import { db } from "./database";

const moduleSelect = {
  id: true,
  name: true,
  color: true,
  cliente: { select: { id: true, nombre: true, color: true } }
} as const satisfies Prisma.ModuleSelect;

const summaryInclude = {
  module: { select: moduleSelect },
  tags: { include: { tag: true } },
  versions: { select: { version: true }, orderBy: { version: "desc" as const }, take: 1 }
} as const satisfies Prisma.SnippetInclude;

const detailInclude = {
  ...summaryInclude,
  attachments: true,
  versions: { orderBy: { version: "desc" as const } },
  relationsFrom: {
    include: { relatedSnippet: { include: { module: { select: moduleSelect }, tags: { select: { tagId: true } } } } }
  }
} as const satisfies Prisma.SnippetInclude;

type SummaryRecord = Prisma.SnippetGetPayload<{ include: typeof summaryInclude }>;
type DetailRecord = Prisma.SnippetGetPayload<{ include: typeof detailInclude }>;

export async function listSnippets(search: SnippetSearch = {}): Promise<Paginated<SnippetSummary>> {
  const page = Math.max(0, search.page ?? 0);
  const pageSize = Math.min(100, Math.max(10, search.pageSize ?? 50));
  const where: Prisma.SnippetWhereInput = { deleted: search.deleted ?? false };
  const and: Prisma.SnippetWhereInput[] = [];

  if (search.moduleId) where.moduleId = search.moduleId;
  if (search.clienteId) where.module = { clienteId: search.clienteId };
  // Clasificación: "snippet" = todo lo que no es Nota (robusto aunque falte la etiqueta de sistema).
  if (search.kind === "note") and.push({ tags: { some: { tagId: SYSTEM_TAGS.note.id } } });
  if (search.kind === "snippet") and.push({ tags: { none: { tagId: SYSTEM_TAGS.note.id } } });
  for (const tagId of [...(search.tagId ? [search.tagId] : []), ...(search.tagIds ?? [])]) and.push({ tags: { some: { tagId } } });
  if (and.length) where.AND = and;
  if (search.favorite) where.favorite = true;

  if (search.query?.trim()) {
    const query = search.query.trim();
    const ids = await ftsIds(query);
    where.OR = [
      { id: { in: ids } },
      { tags: { some: { tag: { name: { contains: query } } } } }
    ];
  }

  const orderBy: Prisma.SnippetOrderByWithRelationInput = { updatedAt: "desc" };
  const [data, total] = await Promise.all([
    db().snippet.findMany({ where, include: summaryInclude, orderBy, skip: page * pageSize, take: pageSize }),
    db().snippet.count({ where })
  ]);
  return { data: data.map(toSummary), total, page, pageSize };
}

export async function getSnippet(id: string): Promise<SnippetDetail | null> {
  const item = await db().snippet.findUnique({ where: { id }, include: detailInclude });
  return item ? toDetail(item) : null;
}

export async function saveSnippet(input: SnippetDraft): Promise<SnippetDetail> {
  const draft = snippetDraftSchema.parse(input);
  if (draft.id && draft.relatedIds.includes(draft.id)) {
    throw new Error("Un snippet no puede relacionarse consigo mismo.");
  }
  // Clasificación: por defecto Snippet al crear; al editar sin indicarla se conserva la actual.
  const kind: SnippetKind = draft.kind ?? (draft.id ? await currentKind(draft.id) : "snippet");
  // Una nota puede ir sin módulo: se archiva en "Sin clasificar" del cliente elegido (o de "General").
  if (kind === "note" && !draft.moduleId) draft.moduleId = await fallbackModuleId(draft.clienteId);
  if (draft.moduleId) {
    const duplicate = await db().snippet.findFirst({
      where: { moduleId: draft.moduleId, title: draft.title, ...(draft.id ? { id: { not: draft.id } } : {}) },
      select: { id: true }
    });
    if (duplicate) throw new Error("Ya existe un snippet con ese mismo título en este cliente y módulo.");
  }

  const result = await db().$transaction(async (tx) => {
    const fields = {
      title: draft.title,
      description: draft.description,
      moduleId: draft.moduleId,
      language: kind === "note" ? TEXT_LANGUAGE : draft.language,
      code: draft.code,
      notes: draft.notes,
      compatibility: draft.compatibility,
      author: draft.author,
      favorite: draft.favorite,
      difficulty: draft.difficulty
    };
    // Exactamente una etiqueta de clasificación + las normales que haya elegido el usuario.
    const tagIds = [SYSTEM_TAGS[kind].id, ...draft.tagIds.filter((tagId) => !isSystemTagId(tagId))];
    const tags = tagIds.map((tagId) => ({ tag: { connect: { id: tagId } } }));
    const relations = draft.relatedIds.map((relatedSnippetId) => ({ relatedSnippet: { connect: { id: relatedSnippetId } } }));
    const previous = draft.id ? await tx.snippet.findUnique({ where: { id: draft.id }, select: { code: true } }) : null;
    let saved;
    try {
      saved = draft.id
        ? await tx.snippet.update({ where: { id: draft.id }, data: { ...fields, tags: { deleteMany: {}, create: tags }, relationsFrom: { deleteMany: {}, create: relations } } })
        : await tx.snippet.create({ data: { ...fields, tags: { create: tags }, relationsFrom: { create: relations } } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new Error("Ya existe un snippet con ese mismo título en este cliente y módulo.");
      }
      throw error;
    }

    // Solo se crea una nueva versión en el historial cuando el código ha
    // cambiado de verdad. Guardar cambios de título, descripción, etiquetas,
    // favorito, etc. sin tocar el código no debe generar una versión nueva.
    if (!previous || previous.code !== draft.code) {
      const max = await tx.version.aggregate({ where: { snippetId: saved.id }, _max: { version: true } });
      await tx.version.create({
        data: {
          snippetId: saved.id,
          version: (max._max.version ?? 0) + 1,
          description: draft.description,
          code: draft.code
        }
      });
    }
    return saved.id;
  });
  const detail = await getSnippet(result);
  if (!detail) throw new Error("No se pudo recuperar el snippet guardado.");
  return detail;
}

export async function setTrashed(id: string, deleted: boolean): Promise<void> {
  await db().snippet.update({ where: { id }, data: { deleted } });
}

/** Cambia el favorito de un snippet directamente desde la lista, sin pasar por el editor ni tocar el historial de versiones. */
export async function toggleFavorite(id: string, favorite: boolean): Promise<void> {
  await db().snippet.update({ where: { id }, data: { favorite } });
}

export async function bulkSetTrashed(ids: string[], deleted: boolean): Promise<void> {
  if (!ids.length) return;
  await db().snippet.updateMany({ where: { id: { in: ids } }, data: { deleted } });
}

export async function bulkMove(ids: string[], moduleId: string): Promise<void> {
  if (!ids.length) return;
  const clashes = await db().snippet.findMany({
    where: { moduleId, deleted: false, title: { in: (await db().snippet.findMany({ where: { id: { in: ids } }, select: { title: true } })).map((row) => row.title) } },
    select: { title: true }
  });
  if (clashes.length) throw new Error(`No se puede mover: el módulo de destino ya tiene snippets con el mismo título (${clashes.slice(0, 3).map((row) => `«${row.title}»`).join(", ")}).`);
  await db().snippet.updateMany({ where: { id: { in: ids } }, data: { moduleId } });
}

export async function bulkDelete(ids: string[]): Promise<void> {
  for (const id of ids) await deleteSnippet(id);
}

export async function deleteSnippet(id: string): Promise<void> {
  const item = await db().snippet.findUnique({ where: { id }, select: { id: true } });
  if (!item) return;
  await db().snippet.delete({ where: { id } });
  await fs.rm(path.join(getAttachmentsPath(), id), { recursive: true, force: true });
}

export async function duplicateSnippet(id: string): Promise<SnippetDetail> {
  const source = await getSnippet(id);
  if (!source) throw new Error("Snippet no encontrado.");
  return saveSnippet({
    ...toDraft(source),
    id: undefined,
    title: `${source.title} (copia)`
  });
}

export async function addAttachment(id: string): Promise<AttachmentDto | null> {
  const snippet = await db().snippet.findUnique({ where: { id }, select: { id: true } });
  if (!snippet) throw new Error("Snippet no encontrado.");
  const selected = await dialog.showOpenDialog({ properties: ["openFile"], title: "Adjuntar archivo" });
  if (selected.canceled || !selected.filePaths[0]) return null;

  const source = selected.filePaths[0];
  const filename = path.basename(source);
  const targetDir = path.join(getAttachmentsPath(), id);
  await fs.mkdir(targetDir, { recursive: true });
  const target = path.join(targetDir, `${Date.now()}-${filename}`);
  await fs.copyFile(source, target);
  const attachment = await db().attachment.create({
    data: { snippetId: id, filename, filepath: target, type: mimeType(filename) }
  });
  return attachment;
}

/** Abre el adjunto con la aplicación por defecto del sistema (visualizar). */
export async function openAttachment(attachmentId: string): Promise<void> {
  const attachment = await db().attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment) throw new Error("Adjunto no encontrado.");
  const errorMessage = await shell.openPath(attachment.filepath);
  if (errorMessage) throw new Error(`No se pudo abrir el adjunto: ${errorMessage}`);
}

/** Descarga (copia) el adjunto a donde el usuario elija. */
export async function downloadAttachment(attachmentId: string): Promise<string | null> {
  const attachment = await db().attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment) throw new Error("Adjunto no encontrado.");
  const target = await dialog.showSaveDialog({ defaultPath: attachment.filename });
  if (target.canceled || !target.filePath) return null;
  await fs.copyFile(attachment.filepath, target.filePath);
  return target.filePath;
}

/** Elimina un adjunto: borra el registro y el archivo copiado en disco. */
export async function removeAttachment(attachmentId: string): Promise<void> {
  const attachment = await db().attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment) return;
  await db().attachment.delete({ where: { id: attachmentId } });
  await fs.rm(attachment.filepath, { force: true });
}

export async function compareVersions(id: string, leftVersion: number, rightVersion: number): Promise<DiffLine[]> {
  const versions = await db().version.findMany({
    where: { snippetId: id, version: { in: [leftVersion, rightVersion] } }, select: { version: true, code: true }
  });
  const left = versions.find((version) => version.version === leftVersion);
  const right = versions.find((version) => version.version === rightVersion);
  if (!left || !right) throw new Error("No se encontraron las versiones solicitadas.");
  return diffLines(left.code, right.code);
}

export async function restoreVersion(id: string, version: number): Promise<SnippetDetail> {
  const [snippet, target] = await Promise.all([
    getSnippet(id),
    db().version.findUnique({ where: { snippetId_version: { snippetId: id, version } } })
  ]);
  if (!snippet || !target) throw new Error("No se pudo restaurar la versión seleccionada.");
  return saveSnippet({ ...toDraft(snippet), code: target.code, description: target.description });
}

export async function getDashboard(): Promise<DashboardData> {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [totalSnippets, totalNotes, snippetsThisMonth, favorites, latest, tagUses, modules] = await Promise.all([
    db().snippet.count({ where: { deleted: false, tags: { none: { tagId: SYSTEM_TAGS.note.id } } } }),
    db().snippet.count({ where: { deleted: false, tags: { some: { tagId: SYSTEM_TAGS.note.id } } } }),
    db().snippet.count({ where: { deleted: false, createdAt: { gte: monthStart } } }),
    db().snippet.count({ where: { deleted: false, favorite: true } }),
    db().snippet.findMany({ where: { deleted: false }, include: summaryInclude, take: 6, orderBy: { updatedAt: "desc" } }),
    db().tag.findMany({ where: { id: { notIn: [...SYSTEM_TAG_IDS] } }, include: { _count: { select: { snippets: true } } }, take: 8, orderBy: { snippets: { _count: "desc" } } }),
    db().module.findMany({ include: { _count: { select: { snippets: { where: { deleted: false } } } } }, orderBy: { order: "asc" } })
  ]);
  return {
    totalSnippets,
    totalNotes,
    snippetsThisMonth,
    favorites,
    recent: latest.map(toSummary),
    topTags: tagUses.map((tag) => ({ id: tag.id, name: tag.name, color: tag.color, uses: tag._count.snippets })),
    byModule: groupModulesByName(modules)
  };
}

/** Cada cliente tiene sus propios módulos con el mismo nombre (p. ej. "Desarrollos"): para el gráfico se suman por nombre en una sola barra. */
function groupModulesByName(modules: Array<{ name: string; color: string; _count: { snippets: number } }>): DashboardData["byModule"] {
  const groups = new Map<string, { name: string; color: string; count: number }>();
  for (const module of modules) {
    const key = module.name.trim().toLowerCase();
    const existing = groups.get(key);
    if (existing) existing.count += module._count.snippets;
    else groups.set(key, { name: module.name, color: module.color, count: module._count.snippets });
  }
  return [...groups.values()];
}

export async function listModules(clienteId?: string): Promise<ModuleDto[]> {
  const rows = await db().module.findMany({
    where: clienteId ? { clienteId } : undefined,
    include: { _count: { select: { snippets: true } } },
    orderBy: [{ order: "asc" }, { name: "asc" }]
  });
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }));
}

export async function saveModule(input: Pick<ModuleDto, "id" | "clienteId" | "name" | "description" | "color" | "icon" | "order">): Promise<ModuleDto> {
  if (!input.clienteId) throw new Error("Todo módulo debe pertenecer a un cliente.");
  if (!input.name.trim()) throw new Error("El módulo necesita un nombre.");
  const data = {
    clienteId: input.clienteId,
    name: input.name.trim(),
    description: input.description,
    color: input.color,
    icon: input.icon,
    order: input.order
  };
  const row = input.id
    ? await db().module.update({ where: { id: input.id }, data })
    : await db().module.create({ data });
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

/**
 * Borra un módulo concreto (de un cliente concreto). Si tiene snippets y
 * no se ha pasado force=true, no borra nada y devuelve cuántos snippets
 * se perderían, para que la interfaz pueda avisar antes de confirmar.
 */
export async function deleteModule(id: string, force = false): Promise<{ deleted: boolean; snippetCount: number }> {
  const snippetCount = await db().snippet.count({ where: { moduleId: id } });
  if (snippetCount > 0 && !force) return { deleted: false, snippetCount };
  await db().module.delete({ where: { id } });
  return { deleted: true, snippetCount };
}

/**
 * Borra TODOS los módulos que compartan un mismo nombre, en todos los
 * clientes (caso "módulo sin expandir" de la vista Módulos → Clientes).
 */
export async function deleteModulesByName(name: string, force = false): Promise<{ deleted: boolean; snippetCount: number; clienteCount: number }> {
  const modules = await db().module.findMany({ where: { name }, select: { id: true } });
  const moduleIds = modules.map((module) => module.id);
  const snippetCount = await db().snippet.count({ where: { moduleId: { in: moduleIds } } });
  if (snippetCount > 0 && !force) return { deleted: false, snippetCount, clienteCount: modules.length };
  await db().module.deleteMany({ where: { id: { in: moduleIds } } });
  return { deleted: true, snippetCount, clienteCount: modules.length };
}

/** Vista alternativa "Módulos → Clientes": agrupa por nombre de módulo, mostrando qué clientes tienen cada uno. */
export async function listModuleGroups(): Promise<ModuleGroup[]> {
  const rows = await db().module.findMany({
    include: { _count: { select: { snippets: true } }, cliente: { select: { id: true, nombre: true } } },
    orderBy: [{ name: "asc" }]
  });
  const groups = new Map<string, ModuleGroup>();
  for (const row of rows) {
    const group: ModuleGroup = groups.get(row.name) ?? { name: row.name, instances: [] };
    group.instances.push({
      moduleId: row.id,
      clienteId: row.clienteId,
      clienteNombre: row.cliente?.nombre ?? "—",
      snippetCount: row._count.snippets,
      color: row.color
    });
    groups.set(row.name, group);
  }
  return [...groups.values()];
}

export async function listTags(): Promise<TagDto[]> {
  const rows = await db().tag.findMany({ include: { _count: { select: { snippets: true } } }, orderBy: { name: "asc" } });
  const dtos = rows.map((tag) => ({ id: tag.id, name: tag.name, color: tag.color, system: isSystemTagId(tag.id), _count: tag._count }));
  // Las etiquetas de sistema van primero.
  return [...dtos.filter((tag) => tag.system), ...dtos.filter((tag) => !tag.system)];
}

export async function saveTag(input: Pick<TagDto, "id" | "name" | "color">): Promise<TagDto> {
  if (input.id && isSystemTagId(input.id)) throw new Error("Las etiquetas «Snippet» y «Nota» son de sistema y no se pueden modificar.");
  const name = input.name.trim();
  if (!name) throw new Error("El nombre de la etiqueta es obligatorio.");
  if (isSystemTagName(name)) throw new Error(`«${name}» es un nombre reservado para las etiquetas de sistema. Elige otro nombre.`);
  const data = { name, color: input.color };
  const row = input.id ? await db().tag.update({ where: { id: input.id }, data }) : await db().tag.create({ data });
  return { id: row.id, name: row.name, color: row.color };
}

export async function deleteTag(id: string): Promise<void> {
  if (isSystemTagId(id)) throw new Error("Las etiquetas «Snippet» y «Nota» son de sistema y no se pueden eliminar.");
  await db().tag.delete({ where: { id } });
}

/** Clasificación actual de un contenido (Nota si tiene la etiqueta de sistema Nota). */
async function currentKind(id: string): Promise<SnippetKind> {
  const link = await db().snippetTag.findUnique({ where: { snippetId_tagId: { snippetId: id, tagId: SYSTEM_TAGS.note.id } } });
  return link ? "note" : "snippet";
}

/** Módulo "Sin clasificar" del cliente indicado (o de "General") para notas sin módulo. */
async function fallbackModuleId(clienteId: string | null): Promise<string> {
  const cliente = clienteId
    ? await db().cliente.findUnique({ where: { id: clienteId } })
    : await db().cliente.findUnique({ where: { nombre: "General" } }) ?? await db().cliente.create({ data: { nombre: "General", descripcion: "Datos previos a la organización por clientes.", order: 0 } });
  if (!cliente) throw new Error("El cliente seleccionado no existe.");
  const module = await db().module.upsert({
    where: { clienteId_name: { clienteId: cliente.id, name: "Sin clasificar" } },
    create: { clienteId: cliente.id, name: "Sin clasificar", order: 999 },
    update: {}
  });
  return module.id;
}

function toSummary(item: SummaryRecord): SnippetSummary {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    kind: item.tags.some(({ tagId }) => tagId === SYSTEM_TAGS.note.id) ? "note" : "snippet",
    language: item.language,
    favorite: item.favorite,
    difficulty: item.difficulty,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    version: item.versions[0]?.version ?? 0,
    module: item.module ? { id: item.module.id, name: item.module.name, color: item.module.color } : null,
    cliente: item.module?.cliente ?? null,
    tags: item.tags.map(({ tag }) => ({ id: tag.id, name: tag.name, color: tag.color, system: isSystemTagId(tag.id) }))
  };
}

function toDetail(item: DetailRecord): SnippetDetail {
  return {
    ...toSummary(item),
    moduleId: item.moduleId,
    code: item.code,
    notes: item.notes,
    compatibility: item.compatibility,
    author: item.author,
    deleted: item.deleted,
    attachments: item.attachments.map((attachment) => ({ id: attachment.id, filename: attachment.filename, filepath: attachment.filepath, type: attachment.type })),
    versions: item.versions.map((version) => ({ id: version.id, version: version.version, description: version.description, code: version.code, createdAt: version.createdAt.toISOString() })),
    related: item.relationsFrom.map(({ relatedSnippet }) => ({
      id: relatedSnippet.id,
      title: relatedSnippet.title,
      kind: relatedSnippet.tags.some(({ tagId }) => tagId === SYSTEM_TAGS.note.id) ? "note" : "snippet",
      language: relatedSnippet.language,
      module: relatedSnippet.module ? { id: relatedSnippet.module.id, name: relatedSnippet.module.name, color: relatedSnippet.module.color } : null,
      cliente: relatedSnippet.module?.cliente ?? null
    }))
  };
}

function toDraft(item: SnippetDetail): SnippetDraft {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    clienteId: item.cliente?.id ?? null,
    moduleId: item.moduleId,
    kind: item.kind,
    language: item.language,
    code: item.code,
    notes: item.notes,
    compatibility: item.compatibility,
    author: item.author,
    favorite: item.favorite,
    difficulty: item.difficulty,
    tagIds: item.tags.filter((tag) => !tag.system).map((tag) => tag.id),
    relatedIds: item.related.map((related) => related.id)
  };
}

async function ftsIds(query: string): Promise<string[]> {
  const tokens = query.match(/[\p{L}\p{N}_-]+/gu) ?? [];
  if (!tokens.length) return [];
  const ftsQuery = tokens.map((token) => `\"${token.replaceAll("\"", "\"\"")}\"*`).join(" AND ");
  const rows = await db().$queryRawUnsafe<Array<{ id: string }>>(
    "SELECT id FROM snippets WHERE rowid IN (SELECT rowid FROM snippets_fts WHERE snippets_fts MATCH ?)",
    ftsQuery
  );
  return rows.map((row) => row.id);
}

function mimeType(filename: string): string {
  const extension = path.extname(filename).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".gif", ".webp"].includes(extension)) return "image";
  if ([".pdf"].includes(extension)) return "pdf";
  return "file";
}