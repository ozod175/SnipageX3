// Justo después de "prisma generate", guardamos una copia aparte del
// cliente generado (fuera de node_modules, en un sitio que nadie más
// toca). No podemos fiarnos de que exista un symlink en la raíz
// "node_modules/.prisma" — con pnpm, esa carpeta a veces solo existe
// dentro del almacén interno (.pnpm/...), y además el paso de
// @electron/rebuild que ejecuta electron-builder más tarde puede
// romper ese symlink de todos modos. Así que en vez de adivinar la
// ruta, le preguntamos a Node dónde vive de verdad el paquete
// @prisma/client (siguiendo su propia resolución de módulos) y
// buscamos ".prisma/client" justo al lado, en esa misma carpeta real.
const fs = require("fs");
const path = require("path");

const projectRoot = path.join(__dirname, "..");

let pkgJsonPath;
try {
  pkgJsonPath = require.resolve("@prisma/client/package.json", { paths: [projectRoot] });
} catch (err) {
  console.error("[stash-prisma-client] No se pudo localizar el paquete @prisma/client:", err.message);
  process.exit(1);
}

const prismaClientPkgDir = path.dirname(pkgJsonPath);                       // .../node_modules/@prisma/client
const realNodeModules = path.dirname(path.dirname(prismaClientPkgDir));     // .../node_modules (la que de verdad lo contiene)
const source = path.join(realNodeModules, ".prisma", "client");

if (!fs.existsSync(source)) {
  console.error(`[stash-prisma-client] No se encontró el cliente generado en: ${source}`);
  console.error("Revisa que 'prisma generate' haya terminado sin errores.");
  process.exit(1);
}

const snapshot = path.join(projectRoot, ".prisma-client-snapshot", "client");
fs.rmSync(path.join(projectRoot, ".prisma-client-snapshot"), { recursive: true, force: true });
fs.mkdirSync(snapshot, { recursive: true });
fs.cpSync(source, snapshot, { recursive: true, dereference: true });

console.log(`[stash-prisma-client] Copiado .prisma/client:\n  de:  ${source}\n  a:   ${snapshot}`);
