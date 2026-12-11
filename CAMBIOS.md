# v1.3.8 — Barra de título con tema, mejoras visuales y correcciones

- **Bug del tema:** el tema nativo (`nativeTheme`) solo se fijaba al arrancar, así que al cambiarlo el menú «Archivo Edición Ver Ventana Ayuda» y los bordes seguían claros (y «Sistema» no reaccionaba hasta reiniciar). Ahora la ventana usa una barra de título propia (`titleBarStyle: "hidden"` + `titleBarOverlay`) con menú en español pintado con el tema, y el tema se aplica al instante (también en la vista previa de Configuración y cuando Windows cambia claro/oscuro).
- Nuevo: `src/shared/appearance.ts`, `src/main/services/appearance-service.ts`, `src/renderer/components/TitleBar.tsx`. Modificado: `main.ts`, `ipc.ts`, `preload.ts`, `api.ts`, `App.tsx`, `theme.ts`, `styles.css`.
- Visual: sidebar y barra superior como «marco» más oscuro/claro que el contenido, indicador lateral en el elemento activo, colores del CSS propio ahora siguen el tema (antes el diff y los enlaces de notas se leían mal en claro), menús/diálogos con radios y bordes coherentes, `prefers-reduced-motion`. Atajo Ctrl+N.
- Revisión de código: URL de Syracuse solo http(s); exportación PDF sin JavaScript y HTML exportado con CSP; mover snippets en bloque avisa del título duplicado en vez de error técnico; módulo sin nombre rechazado; restaurar backup guarda antes una copia de la base actual; código muerto en `listSnippets`.
- Sin cambios de esquema ni de datos. Versión 1.3.7 → 1.3.8.

---

# Actualización automática desde GitHub (repositorio privado) — v1.3.0

- La app instalada consulta las Releases del repositorio privado con un **token de solo lectura** (Configuración → Actualizaciones, guardado cifrado con `safeStorage`). Si hay versión mayor la descarga en segundo plano y la instala al cerrar la aplicación, o al pulsar «Reiniciar e instalar» (aviso inferior izquierdo en cualquier pantalla). Mismo instalador NSIS, misma carpeta, datos intactos.
- Comprobación al abrir (a los ~15 s) y cada 4 h (casilla «Buscar actualizaciones automáticamente»), y botón «Buscar actualizaciones ahora». Errores traducidos (401 token, 404 sin release/sin acceso, falta `latest.yml`, sin conexión…), sin exponer nunca el token. `GH_TOKEN`/`GITHUB_TOKEN` del entorno se ignoran a propósito.
- Repositorio (`owner`/`repo`) en `package.json` → `build.publish` (único sitio; **hay que cambiar `TU_USUARIO_GITHUB`**). Nuevos scripts: `pnpm release` (compila, crea la release y sube `.exe`, `.blockmap` y `latest.yml`; necesita `GH_TOKEN` de escritura) y `pnpm package` ahora usa `--publish never`. Versión 1.2.0 → 1.3.0.
- Nuevo: `src/shared/updates.ts` (+ `updates.test.ts`), `src/main/services/update-service.ts`, `src/renderer/hooks/useUpdateState.ts`. `electron-updater` se carga de forma perezosa: si faltase en el paquete la app arranca igual.
- Modificado: `package.json` (+ `pnpm-lock.yaml`), `main.ts`, `ipc.ts`, `preload.ts`, `api.ts`, `settings-service.ts` (`updateAutoCheck`), `types.ts`, `App.tsx`, `SettingsPanel.tsx`, `smoke-test.ts` (comprueba el módulo, `app-update.yml` y el repositorio), `verify-package.cjs` (comprueba `electron-updater` y dependencias, `app-update.yml`, `latest.yml`), `DISTRIBUCION.md` (sección 7).
- Primera vez: instalar 1.3.0 a mano sobre la versión actual y pegar el token; a partir de ahí, solo `pnpm release`.

---

# Glosario externo para la IA (`glosario.md`)

- `glosario.md` (UTF-8, editable sin recompilar, en la misma carpeta que `prompts.md`) con entradas `## TÍTULO` + línea `claves: a, b` (`*` = siempre) + cuerpo. Se lee en cada petición.
- Por petición solo se envían las entradas cuyas claves aparecen en el código (sin distinguir mayúsculas; espacios internos = espacios/tabuladores; límite de palabra si la clave empieza/termina en letra, número o `_`; líneas que empiezan por `#` ignoradas). Orden: `claves: *` primero, luego más claves distintas coincidentes, luego orden del fichero. Tope de caracteres configurable (el bloque completo, cabecera incluida); una entrada nunca se corta: si no cabe se salta.
- Mensaje de sistema: BASE + bloque del glosario (solo si hay entradas) + sección de la acción. El código sigue al final, en el mensaje de usuario. `prompts.md`, su validación y los parámetros de la llamada no cambian.
- Sin glosario (casilla desactivada, ruta vacía, fichero ausente/ilegible) la petición sigue y se registra un aviso `WARN` (una vez por cambio, no en cada petición).
- Nuevo: `src/shared/glossary.ts` (lógica pura), `src/main/services/glossary-loader.ts`, `glossary-service.ts`, `resources/glosario.default.md` + `src/shared/default-glosario.ts` (copia inicial; `pnpm sync:glosario`), tests (`glossary.test.ts`, `glossary-loader.test.ts`, `fixtures/glosario.test.md`).
- Modificado: `prompts.ts` (`buildSystemPrompt` acepta el bloque opcional), `ai-service.ts`, `logger.ts` (`logWarn`), `settings-service.ts`, `types.ts`, `api.ts`, `ipc.ts`, `preload.ts`, `main.ts`, `smoke-test.ts`, `SettingsPanel.tsx`, `verify-package.cjs`, `package.json`, `DISTRIBUCION.md`.

---

# Cambios: etiquetas Nota/Snippet, lenguajes y prompts externos de IA

## 1. Nota / Snippet mediante etiquetas de sistema
- Sin cambios de esquema Prisma: las etiquetas de sistema `Snippet` y `Nota` tienen id fijo (`sys-tag-snippet`, `sys-tag-nota`) → no hace falta `prisma db push`.
- Migración automática al arrancar (idempotente, `src/main/services/migrations.ts`): crea las etiquetas, renombra a «Nota (etiqueta)» cualquier etiqueta de usuario que se llamara igual (conserva sus asociaciones) y pone «Snippet» a todo contenido sin clasificar.
- `saveSnippet` garantiza EXACTAMENTE una etiqueta de clasificación (por defecto Snippet; al editar sin indicar tipo se conserva). Las de sistema no se pueden borrar, renombrar ni asignar a mano; nombres reservados rechazados.
- Nota = texto enriquecido (HTML saneado con marcador `<!--snx-->` guardado en `code`, así reutiliza versiones/búsqueda/exportación). Sin lenguaje; cliente/módulo opcionales (si faltan → «Sin clasificar»).
- UI: selector Snippet/Nota en el editor, botones «Nueva nota», filtro Todos/Snippets/Notas + filtro por etiquetas en las listas (también en Favoritos/Recientes/Papelera y búsqueda), columna «Tipo», iconos en el árbol, métricas en Dashboard, etiquetas de sistema bloqueadas en «Etiquetas».

## 2. Lenguajes
- Selector: Sage X3 4GL, SQL, JavaScript, TypeScript, XML, JSON, PowerShell (`LANGUAGES` en `src/shared/types.ts`).
- `oracle-sql`/`plsql` → `sql` (migración + normalización al guardar). Batch/HTML/CSS: el valor y el contenido se conservan; se abren como texto neutro y se pueden editar/guardar, pero no se ofrecen en el selector.

## 3. Prompts de IA externos
- `prompts.md` con secciones `## BASE`, `## EXPLAIN`, `## BUGS`, `## OPTIMIZE`, `## DOCS`. Predeterminado en `resources/prompts.default.md` (embebido también en `src/shared/default-prompts.ts`, un test comprueba que coinciden).
- Primera ejecución: copia a `<userData>/prompts.md`. La ruta elegida se guarda en `Setting` (`aiPromptsPath`).
- Cada petición a Groq lee el fichero del disco → `BASE + sección de la acción` como mensaje de sistema; contexto y código como mensaje de usuario.
- Configuración → Asistente IA, justo bajo la API Key: ruta, «Seleccionar fichero», «Abrir fichero» (+ «Restaurar predeterminado», que guarda copia `prompts.backup-…md`). Errores (no existe, inaccesible, vacío, formato, secciones que faltan/duplicadas) con mensaje claro.
- Eliminado `base-ia.ts` (su contenido está ahora en el fichero).

## Otros
- `tsconfig*.json`: excluidos los ficheros `*_bckup.tsx` y `* - backup.ts` (siguen en el proyecto, no se compilan).
- `src/renderer/vite-env.d.ts` (tipos de imports de imagen).
- `main.ts`: los enlaces http(s) de las notas se abren en el navegador del sistema.

---

# Revisión para distribución (instalador NSIS) — ver DISTRIBUCION.md

**Problema encontrado:** en una instalación nueva la base de datos NO se creaba: la app nunca ejecutaba nada
que creara las tablas (dependía de haber hecho `prisma db push` en el PC de desarrollo), así que en un PC limpio
fallaba al arrancar. Además Monaco se descargaba de un CDN (no funcionaba sin Internet).

- `src/main/services/schema-migrations.ts` (nuevo): migraciones SQL versionadas (`PRAGMA user_version`), esquema completo
  como migración 1 (`IF NOT EXISTS`: crea todo en una instalación nueva, no toca una BD existente), transacción por
  migración, copia previa en `copias-migracion/`, rechazo de BD más nueva que la app y `verifySchema` al arrancar.
- `database.ts`: aplica migraciones + verificación en cada arranque; el índice FTS ya no se reconstruye entero en cada
  arranque (solo si es nuevo/incompleto: importante con notas con capturas).
- `main.ts`: modo `--smoke-test` (primer arranque en carpeta temporal, `services/smoke-test.ts`), instancia única.
- Monaco empaquetado localmente (`src/renderer/monaco-setup.ts`, workers incrustados): sin CDN.
- `settings-service.ts`: el mensaje de error de la API Key ya no remite a un `.env` inexistente.
- `package.json`: versión 1.2.0; `files` recortado a las dependencias de runtime (el paquete pasa de ~315 MB a ~80 MB
  de `node_modules`); `prisma/` y `extraResources` limitados a `schema.prisma` (no se empaqueta ninguna .db);
  bloque `nsis` (instalación por usuario, elegir carpeta, `deleteAppDataOnUninstall: false`, acceso directo, idioma es);
  scripts `package` (con verificación), `smoke`, `smoke:packaged`, `verify:package`.
- `build/installer.nsh` + `build/redist/`: comprueba el runtime Visual C++ x64 (lo necesita el motor de Prisma) y lo
  instala en silencio si has copiado `vc_redist.x64.exe`; si no, avisa con el enlace.
- `scripts/verify-package.cjs`, `scripts/smoke-test.cjs`: ver DISTRIBUCION.md.
