-- Borra la tabla de búsqueda instantánea (FTS5) y sus tablas internas de
-- forma segura (en bloque, a través de la tabla principal). No pasa nada:
-- la app la reconstruye entera, con todos los snippets, cada vez que
-- arranca (ver ensureFts() en src/main/services/database.ts).
--
-- Uso: pnpm exec prisma db execute --schema=prisma/schema.prisma --file=scripts/drop-fts-before-push.sql
DROP TABLE IF EXISTS snippets_fts;
