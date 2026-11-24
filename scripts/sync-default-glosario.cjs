// Regenera src/shared/default-glosario.ts (la copia EMBEBIDA que se instala en la primera ejecución) a partir de
// resources/glosario.default.md. Ejecútalo (pnpm sync:glosario) cada vez que cambies ese fichero; el test
// src/shared/glossary.test.ts comprueba que coinciden. Igual que prompts.default.md / default-prompts.ts.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const source = path.join(root, "resources", "glosario.default.md");
const target = path.join(root, "src", "shared", "default-glosario.ts");

const text = fs.readFileSync(source, "utf8");
const out =
  "/** GENERADO desde resources/glosario.default.md con `pnpm sync:glosario` (src/shared/glossary.test.ts comprueba que coinciden). */\n" +
  `export const DEFAULT_GLOSARIO_MD = ${JSON.stringify(text)};\n`;
fs.writeFileSync(target, out, "utf8");
console.log(`Generado ${path.relative(root, target)} (${text.length} caracteres) desde ${path.relative(root, source)}`);
