import type { PrismaClient } from "@prisma/client";
import { LEGACY_SQL_LANGUAGES } from "../../shared/languages";
import { SYSTEM_TAGS } from "../../shared/system-tags";

/**
 * Migraciones de datos que se ejecutan en cada arranque. Todas son
 * idempotentes (ejecutarlas varias veces no duplica ni cambia nada más) y
 * ninguna borra snippets, código, etiquetas ni asociaciones existentes.
 */
export async function runContentMigrations(client: PrismaClient): Promise<void> {
  await ensureSystemTags(client);
  await migrateLanguages(client);
}

/**
 * Crea las etiquetas de sistema "Snippet" y "Nota" (id fijo) y garantiza que
 * todo contenido tenga EXACTAMENTE una de las dos:
 *  - si una etiqueta de usuario ya se llama igual, se renombra (conserva sus
 *    asociaciones) para dejar libre el nombre;
 *  - si algún contenido tuviera ambas, se conserva "Nota";
 *  - todo contenido sin clasificación pasa a "Snippet".
 */
export async function ensureSystemTags(client: PrismaClient): Promise<void> {
  for (const def of Object.values(SYSTEM_TAGS)) {
    const byId = await client.tag.findUnique({ where: { id: def.id } });
    if (!byId) {
      const clash = await client.tag.findUnique({ where: { name: def.name } });
      if (clash) await client.tag.update({ where: { id: clash.id }, data: { name: await freeName(client, `${def.name} (etiqueta)`) } });
      await client.tag.create({ data: { id: def.id, name: def.name, color: def.color } });
    } else if (byId.name !== def.name || byId.color !== def.color) {
      const clash = await client.tag.findUnique({ where: { name: def.name } });
      if (clash && clash.id !== def.id) await client.tag.update({ where: { id: clash.id }, data: { name: await freeName(client, `${def.name} (etiqueta)`) } });
      await client.tag.update({ where: { id: def.id }, data: { name: def.name, color: def.color } });
    }
  }

  const note = SYSTEM_TAGS.note.id;
  const snippet = SYSTEM_TAGS.snippet.id;
  await client.$transaction([
    client.$executeRawUnsafe(
      "DELETE FROM snippet_tags WHERE tagId = ? AND snippetId IN (SELECT snippetId FROM snippet_tags WHERE tagId = ?)",
      snippet, note
    ),
    client.$executeRawUnsafe(
      "INSERT INTO snippet_tags (snippetId, tagId) SELECT s.id, ? FROM snippets s WHERE NOT EXISTS (SELECT 1 FROM snippet_tags st WHERE st.snippetId = s.id AND st.tagId IN (?, ?))",
      snippet, snippet, note
    )
  ]);
}

async function freeName(client: PrismaClient, base: string): Promise<string> {
  let candidate = base;
  for (let n = 2; await client.tag.findUnique({ where: { name: candidate } }); n++) {
    candidate = base.replace(/\)$/, ` ${n})`);
  }
  return candidate;
}

/** Unifica las variantes SQL en "sql". Batch/HTML/CSS no se tocan: se abren como texto neutro. */
export async function migrateLanguages(client: PrismaClient): Promise<void> {
  const placeholders = LEGACY_SQL_LANGUAGES.map(() => "?").join(", ");
  await client.$executeRawUnsafe(
    `UPDATE snippets SET language = 'sql' WHERE lower(trim(language)) IN (${placeholders})`,
    ...LEGACY_SQL_LANGUAGES
  );
}
