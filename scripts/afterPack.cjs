// electron-builder no consigue incluir automáticamente la carpeta
// "node_modules/.prisma" que genera Prisma (por el punto inicial en el
// nombre, y porque no es un paquete npm real con su propio package.json).
// Copiamos aquí la instantánea que "stash-prisma-client.cjs" guardó
// justo después de "prisma generate", antes de que pnpm/electron-builder
// pudieran tocar nada.
const fs = require("fs");
const path = require("path");

module.exports = async function afterPack(context) {
  const { appOutDir, packager } = context;
  const projectDir = packager.info.projectDir;
  const snapshot = path.join(projectDir, ".prisma-client-snapshot", "client");

  if (!fs.existsSync(snapshot)) {
    console.warn(
      "[afterPack] No se encontró .prisma-client-snapshot/client — " +
      "¿se ejecutó 'pnpm build' (que genera este snapshot tras " +
      "'prisma generate') antes de empaquetar?"
    );
    return;
  }

  const dest = path.join(appOutDir, "resources", "app", "node_modules", ".prisma", "client");
  fs.rmSync(path.dirname(dest), { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(snapshot, dest, { recursive: true });

  console.log(`[afterPack] Copiado .prisma/client:\n  de:  ${snapshot}\n  a:   ${dest}`);
};
