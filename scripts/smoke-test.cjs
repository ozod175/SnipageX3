// Prueba del PRIMER ARRANQUE: abre la app en modo --smoke-test con una carpeta de datos temporal
// (vacia, como en un PC nuevo), comprueba que se crea la base de datos completa y que se puede
// leer/escribir. Nunca toca los datos reales del usuario.
//   pnpm smoke             -> usa Electron del proyecto (desarrollo, tras pnpm build)
//   pnpm smoke:packaged    -> usa release/win-unpacked/Snipage X3.exe (lo que se instala)
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const root = path.join(__dirname, "..");
const packaged = process.argv.includes("--packaged");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "snipage-x3-smoke-"));
const flags = ["--smoke-test", `--smoke-test-dir=${dir}`];

let command, args;
if (packaged) {
  command = path.join(root, "release", "win-unpacked", "Snipage X3.exe");
  args = flags;
  if (!fs.existsSync(command)) { console.error(`No existe ${command}. Ejecuta antes "pnpm package".`); process.exit(2); }
} else {
  command = require("electron");
  args = [root, ...flags];
}

console.log(`Primer arranque simulado en: ${dir}\nEjecutando ${path.basename(command)} ...`);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_RENDERER_URL; delete env.DATABASE_URL; delete env.GROQ_API_KEY;
const run = spawnSync(command, args, { cwd: root, env, timeout: 180000, encoding: "utf8" });

const resultFile = path.join(dir, "smoke-test-result.json");
if (!fs.existsSync(resultFile)) {
  console.error("La aplicacion no genero resultado (se cerro antes de tiempo o no arranca).", run.error ? run.error.message : "", run.stderr || "");
  process.exit(1);
}
const report = JSON.parse(fs.readFileSync(resultFile, "utf8"));
if (report.startupError) { console.error("ERROR DE ARRANQUE:\n" + report.startupError); process.exit(1); }
for (const check of report.checks) console.log(`${check.ok ? "  OK  " : " FALLA "} ${check.name}\n         ${check.detail}`);
console.log(report.ok ? "\nPRIMER ARRANQUE CORRECTO." : "\nHAY COMPROBACIONES FALLIDAS.");
fs.rmSync(dir, { recursive: true, force: true });
process.exit(report.ok ? 0 : 1);
