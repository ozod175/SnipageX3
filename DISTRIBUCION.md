# Snipage X3 · Compilar, distribuir y actualizar

## 1. Compilar el instalador (en tu PC de desarrollo, Windows)

```powershell
pnpm install
pnpm package          # = pnpm build  +  electron-builder (NSIS)  +  verificación del paquete
pnpm smoke:packaged   # simula un PRIMER ARRANQUE de lo empaquetado (BD nueva en carpeta temporal)
```

Resultado: `release\Snipage-X3-Setup-1.3.0.exe` (un único instalador NSIS, x64).
Conserva tu carpeta `build\` con `icon.ico` e `icon.png` (el ZIP no los trae: ya los tienes tú).

* `pnpm package` ya NO da la compilación por buena solo porque exista el `.exe`: `scripts/verify-package.cjs`
  comprueba que dentro del paquete están el proceso principal, la interfaz, Monaco, `@prisma/client`, el
  cliente de Prisma generado y el **motor nativo de Prisma para Windows**, y que no se ha colado ningún
  `.env`, base de datos ni ruta absoluta de tu PC.
* Nota: electron-builder **quita el campo `build`** del `package.json` que viaja dentro del paquete, por eso la
  app (y el smoke test) leen el repositorio de actualización (`owner`/`repo` de `build.publish`) desde el
  fichero `resources\app-update.yml` que electron-builder genera en el paquete. `pnpm smoke:packaged` ya valida
  ese fichero. Si algún día cambias `build.publish`, el instalador se regenera solo con el nuevo repo.
* `pnpm smoke:packaged` ejecuta `release\win-unpacked\Snipage X3.exe --smoke-test` con una carpeta de datos
  **temporal y vacía** (igual que un PC nuevo) y comprueba: creación del `.db`, versión de esquema, todas las
  tablas/columnas, índices únicos, claves foráneas, índice de búsqueda (FTS), datos iniciales, escribir/leer/buscar,
  carpeta de adjuntos, `prompts.md`, `glosario.md` (copia inicial junto a `prompts.md` y petición sin glosario si
  falta) y cifrado del sistema. Nunca toca tus datos reales.
  Para probar antes de empaquetar: `pnpm build && pnpm smoke`.

### ¿Y si compilo en la misma carpeta donde ya compilé e instalé la versión anterior?
No pasa nada malo:
* `electron-builder` sobrescribe `release\win-unpacked` y genera el nuevo `.exe` (los instaladores de otras
  versiones que ya hubiera en `release\` se quedan; bórralos si quieres).
* La compilación **no toca** la aplicación instalada ni tus datos (`%APPDATA%\snipage-x3`).
* Al ejecutar el nuevo instalador sobre la versión instalada, se **actualiza en el sitio** (mismo `appId`,
  instalación por usuario como antes) y conserva base de datos, adjuntos, configuración y API Key. Cierra
  Snipage X3 antes. Desinstalar tampoco borra los datos (`deleteAppDataOnUninstall: false`).
* La versión está en **1.3.0** en `package.json` (primera con actualización automática); súbela en cada versión nueva que repartas: **la app solo se actualiza si la versión publicada es mayor que la instalada**.

## 2. Qué lleva el instalador y qué NO hace falta en el PC de destino
Electron, la interfaz React, **Monaco Editor (incluido, sin CDN: funciona sin Internet)**, Prisma (cliente +
motor nativo) y SQLite. No hace falta Node.js, pnpm, `.env` ni nada de desarrollo.

Único requisito del sistema: **Microsoft Visual C++ Redistributable 2015-2022 (x64)**, que usa el motor
nativo de Prisma. Windows 10/11 recién instalados a veces no lo traen:
* El instalador lo comprueba y, si falta, avisa con el enlace de descarga.
* Opcional, para un instalador «todo incluido»: copia `vc_redist.x64.exe` en `build\redist\` (ver `LEEME.txt`);
  se empaqueta y se instala en silencio solo en los PC que no lo tengan.

El instalador no está firmado: Windows SmartScreen puede mostrar «Windows protegió su PC» → *Más información →
Ejecutar de todas formas* (solo se evita con un certificado de firma de código).

## 3. Dónde se guardan los datos (todo en carpetas persistentes de Electron, nada junto al .exe)
| Qué | Dónde |
|---|---|
| Base de datos | `%APPDATA%\snipage-x3\snipage-x3.db` |
| Adjuntos | `%APPDATA%\snipage-x3\attachments\` |
| Fichero de instrucciones IA | `%APPDATA%\snipage-x3\prompts.md` (o la ruta elegida en Configuración) |
| Glosario de la IA | `%APPDATA%\snipage-x3\glosario.md`, **siempre en la misma carpeta que `prompts.md`** salvo que elijas otra ruta en Configuración |
| Backups | `%APPDATA%\snipage-x3\backups\` (configurable) |
| Copias previas a migrar | `%APPDATA%\snipage-x3\copias-migracion\` (las 5 últimas) |
| Configuración | tabla `settings` de la BD |
| API Key de Groq | tabla `settings`, **cifrada con `safeStorage`** (DPAPI de Windows, ligada al usuario de Windows) |

No se lee ningún `.env`. (Opcionalmente, la variable de entorno del sistema `GROQ_API_KEY` tiene prioridad.)
Una sola instancia: si abres la app dos veces, la segunda enfoca la primera (evita dos procesos sobre el mismo `.db`).

## 4. Base de datos: instalación nueva y actualizaciones del esquema
La app instalada no puede ejecutar `prisma db push` (no lleva la CLI), así que **ella misma crea y actualiza el
esquema al arrancar** (`src/main/services/schema-migrations.ts`):
* Instalación nueva → crea todas las tablas, índices y relaciones (migración 1) y siembra los datos iniciales.
* Base de datos existente (de `db push`) → la migración 1 usa `IF NOT EXISTS`: no toca nada, solo registra la versión
  en `PRAGMA user_version`. Antes de aplicar cualquier migración sobre datos se guarda una copia en
  `copias-migracion`; si no se puede copiar, no se migra.
* Cada migración va en una transacción junto con la subida de versión (todo o nada).
* Si el `.db` es de una versión más NUEVA que la app, se rechaza con un mensaje claro sin modificarlo.
* `verifySchema` comprueba al arrancar que existen todas las tablas/columnas que espera Prisma.

**Cuando cambies `prisma/schema.prisma`:** (1) `pnpm prisma:generate`; (2) añade una migración nueva al final
de `SCHEMA_MIGRATIONS` (p. ej. `{ version: 2, name: "…", statements: ["ALTER TABLE …"] }`) — nunca edites
las ya publicadas ni borres datos; (3) `pnpm test` + `pnpm smoke`. Si olvidas el paso 2, `verifySchema` y el smoke
test fallan con el nombre de la columna que falta. En desarrollo puedes seguir usando `pnpm prisma:push`.

## 5. Probar en otro PC (limpio)
1. Copia `Snipage-X3-Setup-1.3.0.exe` a un Windows 10/11 sin Node/pnpm (mejor una máquina virtual recién creada).
2. Ejecútalo (acepta el aviso de SmartScreen) → instala → abre «Snipage X3».
3. **Primer arranque:** debe abrirse sin errores con cliente «General» y sus módulos; comprueba que existe
   `%APPDATA%\snipage-x3\snipage-x3.db`, `prompts.md` y `glosario.md`.
4. Crea un snippet y una nota con captura (Ctrl+V); cierra y reabre: siguen ahí. Comprueba el editor de código
   **sin Internet** (desconecta la red) y búscalos con el buscador.
5. Configuración → guarda una API Key de Groq; reabre y comprueba que persiste.
6. Desinstala y vuelve a instalar: los datos siguen. Instala la versión nueva sobre la antigua: se actualiza en el sitio.
7. (Opcional) Con la app cerrada: `"%LOCALAPPDATA%\Programs\Snipage X3\Snipage X3.exe" --smoke-test` y mira el
   resultado en `smoke-test-result.json` (carpeta temporal indicada con `--smoke-test-dir=<carpeta>`).

## 6. Glosario de la IA (`glosario.md`)
* Igual que `prompts.md`: fichero externo, se lee en **cada petición**, se edita con el Bloc de notas (UTF-8) y los
  cambios se aplican en la siguiente petición sin reiniciar ni recompilar.
* **Misma ubicación que `prompts.md`**: en la primera ejecución la app copia `glosario.md` a `%APPDATA%\snipage-x3`
  si no existe (nunca sobrescribe el tuyo; también se crea al actualizar una instalación anterior que no lo tuviera).
  Si `prompts.md` está en otra carpeta, `glosario.md` se busca junto a él (allí NO se crea nada solo).
* Si el fichero falta, no se puede leer, la casilla está desactivada o la ruta está vacía, la petición va **sin
  glosario** y queda un aviso (`WARN`) en el registro. No hay error para el usuario.
* **Cómo cambiar el glosario que se reparte con el instalador:** edita `resources/glosario.default.md`, ejecuta
  `pnpm sync:glosario` (regenera `src/shared/default-glosario.ts`, que es lo que lleva el instalador porque los `.md`
  no se empaquetan) y `pnpm test` (comprueba que coinciden). Solo afecta a PC donde aún no exista `glosario.md`.
* Máximo de caracteres, casilla y ruta: Configuración → Asistente IA, justo bajo el fichero de instrucciones.

## 7. Actualización automática desde GitHub (repositorio privado)
La app instalada consulta las **Releases** de tu repositorio privado de GitHub con un **token de solo lectura**; si hay una
versión mayor, la descarga en segundo plano y la instala sola **al cerrar la aplicación** (o al pulsar «Reiniciar e
instalar»). No hay que desinstalar nada: es el mismo instalador NSIS, en la misma carpeta, y **los datos no se tocan**
(`%APPDATA%\snipage-x3`; además, si la versión nueva cambia el esquema de la BD, la app guarda antes una copia en
`copias-migracion`). Se busca al abrir la app (a los ~15 s) y cada 4 horas; también con el botón de Configuración.

### 7.1 Configuración una sola vez
1. En `package.json` → `build.publish[0]` pon tu **`owner`** (usuario u organización de GitHub) y **`repo`**
   (ahora hay `TU_USUARIO_GITHUB` / `SnipageX3`). Es lo único que hay que editar en el código; `pnpm package` /
   `pnpm release` lo avisan si sigue el valor de ejemplo.
2. **Token de lectura (el que usa la app, en cada PC):** GitHub → Settings → Developer settings → Personal access tokens →
   *Fine-grained tokens* → *Generate new token*. «Repository access»: **Only select repositories** → solo este repositorio.
   «Permissions → Repository permissions»: **Contents: Read-only** (Metadata: Read-only se añade solo). Pon una caducidad
   larga y apúntala (cuando caduque, la app avisa «GitHub rechaza el token (401)»; se cambia pegando uno nuevo).
3. **Token de escritura (solo en tu PC de desarrollo, para publicar):** otro token fine-grained del mismo repositorio con
   **Contents: Read and write**. Defínelo como variable de entorno de usuario `GH_TOKEN` (PowerShell:
   `setx GH_TOKEN "github_pat_..."`, y abre una consola nueva). **Nunca** pongas este en la app.
4. **Primera instalación (una vez):** instala `Snipage-X3-Setup-1.3.0.exe` encima de la versión actual (se actualiza en el
   sitio y conserva los datos). Abre **Configuración → Actualizaciones**, pega el token de lectura y pulsa «Guardar token»
   (se guarda cifrado con Windows/DPAPI, no va dentro del instalador ni sale del PC salvo hacia `api.github.com`).
   Repite el paso del token en cada PC donde la instales. Las versiones anteriores a 1.3.0 no traen actualizador: esta es la
   última vez que hay que instalar a mano.

### 7.2 Publicar una versión nueva (cada vez que cambies algo)
```powershell
# 1) sube "version" en package.json (p. ej. 1.3.0 -> 1.3.1): sin versión mayor, las apps instaladas no actualizan
# 2) compila, crea la Release en GitHub y sube los ficheros (necesita GH_TOKEN de escritura, paso 3 de arriba)
pnpm release
```
`pnpm release` = `pnpm build` + `electron-builder --publish always` + verificación. Crea la release `v1.3.1` (publicada, no
borrador) con `Snipage-X3-Setup-1.3.1.exe`, `Snipage-X3-Setup-1.3.1.exe.blockmap` y **`latest.yml`**.

Sin `GH_TOKEN`, también se puede **a mano**: `pnpm package`, y en GitHub → Releases → *Draft a new release* → tag `v1.3.1` →
sube desde `release\` **los tres ficheros** (`.exe`, `.exe.blockmap` y `latest.yml`) → **Publish release** (no «pre-release»).
Sin `latest.yml` la app muestra «La última versión publicada no incluye el fichero latest.yml».

Reglas que hay que respetar:
* La app mira la **última release publicada** (no borradores ni pre-releases). Con varias, vale la **más reciente** (la
  fecha de creación manda, no el número).
* El tag no importa para la app (usa `latest.yml`), pero conviene `v` + la versión de `package.json`.
* Si la app instalada sigue en la versión anterior tras publicar, mira **Configuración → Actualizaciones**: el mensaje dice
  si es el token (401/404/403), si no hay release publicada, si falta `latest.yml` o si no hay conexión. Los errores
  también quedan en el registro (`logs`).

### 7.3 Cómo probar el circuito completo
1. Instala 1.3.0 y configura el token (7.1).
2. Sube `version` a 1.3.1, `pnpm release`.
3. Abre la 1.3.0 (o pulsa «Buscar actualizaciones ahora»): aparece «Descargando la versión 1.3.1…» y, al acabar, el aviso
   «Snipage X3 1.3.1 está lista» con «Reiniciar e instalar». Al reiniciar, Configuración → Actualizaciones muestra 1.3.1 y
   tus snippets siguen ahí.
4. Las actualizaciones no funcionan con `pnpm dev` (solo en la app instalada); el mensaje lo indica.

### 7.4 Notas de seguridad y límites
* El instalador no está firmado (ver arriba). La app comprueba la **suma SHA-512** de lo descargado contra `latest.yml`,
  pero sin firma de código no se verifica el editor del instalador: protege el repositorio y el token de escritura.
* El token de lectura solo puede **leer** ese repositorio. Aun así es un dato sensible: se guarda cifrado y no se muestra
  ni se registra (los mensajes de error lo ocultan). Si lo pierdes, revócalo en GitHub y crea otro.
* Si la variable de entorno `GH_TOKEN`/`GITHUB_TOKEN` existe en el PC, la app la ignora a propósito.
* Detrás de un proxy de empresa que bloquee `api.github.com` o `*.githubusercontent.com` no podrá comprobar ni descargar.
