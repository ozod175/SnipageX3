// Comprueba que la carpeta empaquetada (release/win-unpacked) lleva TODO lo necesario para ejecutarse
// en un PC sin entorno de desarrollo. Se ejecuta automaticamente al final de "pnpm package".
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const unpacked = path.join(root, "release", "win-unpacked");
const app = path.join(unpacked, "resources", "app");
const problems = [];
const ok = [];

const must = (rel, why, base = app) => {
  const full = path.join(base, rel);
  (fs.existsSync(full) ? ok : problems).push(fs.existsSync(full) ? `OK   ${rel}` : `FALTA ${rel}  -> ${why}`);
};
const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    entry.isDirectory() ? walk(full, out) : out.push(full);
  }
  return out;
};

if (!fs.existsSync(unpacked)) {
  console.error(`No existe ${unpacked}. Ejecuta antes "pnpm package".`);
  process.exit(1);
}

must("Snipage X3.exe", "ejecutable de Electron", unpacked);
must("package.json", "package.json de la app");
must(path.join("dist", "main", "main.js"), "proceso principal compilado (pnpm build)");
must(path.join("dist", "main", "preload.js"), "preload compilado");
must(path.join("dist", "main", "services", "schema-migrations.js"), "migraciones del esquema SQLite");
must(path.join("dist", "main", "services", "glossary-service.js"), "servicio del glosario de la IA");
must(path.join("dist", "renderer", "index.html"), "interfaz React compilada (vite build)");
must(path.join("node_modules", "@prisma", "client", "package.json"), "@prisma/client");
must(path.join("node_modules", ".prisma", "client", "index.js"), "cliente de Prisma generado (afterPack/stash-prisma-client)");
must(path.join("node_modules", "zod", "package.json"), "zod");
// Actualizaciones automaticas: electron-updater y sus dependencias tienen que ir dentro del paquete (la app NO las
// instala en el PC de destino) y electron-builder tiene que haber generado app-update.yml.
for (const dep of ["electron-updater", "builder-util-runtime", "fs-extra", "js-yaml", "lazy-val", "lodash.escaperegexp", "lodash.isequal", "semver", "tiny-typed-emitter"]) {
  must(path.join("node_modules", dep, "package.json"), `${dep} (dependencia de electron-updater; sin el, no hay actualizaciones automaticas)`);
}
must("app-update.yml", "configuracion de actualizacion (electron-builder la genera a partir de build.publish en package.json)", path.join(unpacked, "resources"));
must(path.join("build", "icon.ico"), "icono de la ventana");

// Motor nativo de Prisma para Windows
const engines = walk(path.join(app, "node_modules", ".prisma", "client")).filter((f) => /query_engine.*windows.*\.dll\.node$/i.test(f));
if (engines.length) ok.push(`OK   motor de Prisma para Windows: ${path.basename(engines[0])}`);
else problems.push("FALTA motor nativo de Prisma para Windows (query_engine-windows.dll.node). Compila en Windows o añade binaryTargets = [\"native\", \"windows\"] al generator de schema.prisma.");

// Monaco: debe ir dentro de la interfaz compilada (no desde CDN)
const assets = walk(path.join(app, "dist", "renderer", "assets"));
if (assets.some((f) => /editor\.main.*\.js$/.test(f)) && assets.some((f) => /codicon.*\.ttf$/.test(f))) ok.push("OK   Monaco Editor incluido en la aplicacion (sin CDN)");
else problems.push("FALTA Monaco Editor dentro de dist/renderer/assets (revisa src/renderer/monaco-setup.ts).");

// Nada del equipo del desarrollador
const leaked = walk(path.join(app, "dist", "main")).filter((f) => f.endsWith(".js")).filter((f) => /[A-Za-z]:\\\\Users\\\\|\/home\/[a-z]/i.test(fs.readFileSync(f, "utf8")));
if (leaked.length) problems.push(`Rutas absolutas del PC de desarrollo en: ${leaked.map((f) => path.relative(app, f)).join(", ")}`);
else ok.push("OK   sin rutas absolutas del PC de desarrollo en dist/main");
for (const secret of [".env", ".env.local", "snipage-x3.db"]) {
  if (fs.existsSync(path.join(app, secret))) problems.push(`NO debe empaquetarse: ${secret}`);
}

// Repositorio de actualizaciones y fichero latest.yml (lo que lee la app instalada para saber si hay version nueva)
const pkgJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const publish = [].concat(pkgJson.build && pkgJson.build.publish ? pkgJson.build.publish : []).find((entry) => entry && entry.provider === "github");
const warnings = [];
if (!publish) problems.push("package.json no tiene build.publish con provider github: la app no podra buscar actualizaciones.");
else if (publish.owner === "TU_USUARIO_GITHUB") warnings.push("build.publish.owner sigue siendo TU_USUARIO_GITHUB en package.json: pon tu usuario/organizacion de GitHub o la app no podra actualizarse.");
else ok.push(`OK   repositorio de actualizaciones: ${publish.owner}/${publish.repo}`);
const latestYml = path.join(root, "release", "latest.yml");
if (!fs.existsSync(latestYml)) warnings.push("No se encuentra release/latest.yml. Si publicas con \"pnpm release\" lo sube electron-builder solo; si subes la release a mano, sin ese fichero la app no detecta la version nueva.");
else if (!new RegExp("^version:\\s*['\"]?" + pkgJson.version.replace(/\./g, "\\.") + "['\"]?\\s*$", "m").test(fs.readFileSync(latestYml, "utf8"))) problems.push(`release/latest.yml no es de la version ${pkgJson.version} de package.json (compila de nuevo).`);
else ok.push(`OK   release/latest.yml (version ${pkgJson.version})`);

console.log(ok.join("\n"));
if (warnings.length) console.warn("\nAVISOS:\n" + warnings.map((w) => " - " + w).join("\n"));
if (problems.length) {
  console.error("\nPROBLEMAS:\n" + problems.map((p) => " - " + p).join("\n"));
  process.exit(1);
}
const installers = fs.existsSync(path.join(root, "release")) ? fs.readdirSync(path.join(root, "release")).filter((f) => f.endsWith(".exe")) : [];
console.log(`\nPaquete verificado. Instalador(es): ${installers.join(", ") || "(no encontrado)"}`);
console.log("Siguiente paso: pnpm smoke:packaged  (primer arranque + creacion de la base de datos)");
