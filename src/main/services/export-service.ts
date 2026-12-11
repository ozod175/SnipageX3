import { BrowserWindow, dialog } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { isRichContent, plainTextToRichHtml, richHtmlToPlainText, stripUnsafeHtml } from "../../shared/rich-text";
import type { ExportFormat, SnippetDetail } from "../../shared/types";
import { getSettings } from "./settings-service";

const extensionByFormat: Record<ExportFormat, string> = {
  markdown: "md",
  html: "html",
  pdf: "pdf",
  json: "json"
};

export async function exportSnippet(snippet: SnippetDetail, format: ExportFormat): Promise<string | null> {
  const settings = await getSettings();
  const suggestedName = safeName(snippet.title) || "snippet";
  const result = await dialog.showSaveDialog({
    title: `Exportar ${snippet.title}`,
    defaultPath: path.join(settings.exportPath, `${suggestedName}.${extensionByFormat[format]}`),
    filters: [{ name: format.toUpperCase(), extensions: [extensionByFormat[format]] }]
  });
  if (result.canceled || !result.filePath) return null;
  await fs.mkdir(path.dirname(result.filePath), { recursive: true });

  if (format === "pdf") await writePdf(result.filePath, snippet);
  else if (format === "markdown") await fs.writeFile(result.filePath, toMarkdown(snippet), "utf8");
  else if (format === "html") await fs.writeFile(result.filePath, toHtml(snippet), "utf8");
  else await fs.writeFile(result.filePath, JSON.stringify(snippet, null, 2), "utf8");
  return result.filePath;
}

/** Cuerpo HTML de una nota (las notas antiguas sin marcador se tratan como texto). */
const noteHtml = (snippet: SnippetDetail): string => (isRichContent(snippet.code) ? stripUnsafeHtml(snippet.code) : plainTextToRichHtml(snippet.code));

export function toMarkdown(snippet: SnippetDetail): string {
  if (snippet.kind === "note") {
    const noteTags = snippet.tags.filter((tag) => !tag.system).map((tag) => `\`${tag.name}\``).join(" ");
    return `# ${snippet.title}\n\n${snippet.description}\n\n- **Tipo:** Nota\n- **Módulo:** ${snippet.module?.name || "Sin módulo"}\n- **Etiquetas:** ${noteTags || "—"}\n- **Actualizado:** ${new Date(snippet.updatedAt).toLocaleString("es-ES")}\n\n${richHtmlToPlainText(snippet.code) || "—"}\n${snippet.notes ? `\n## Notas\n\n${snippet.notes}\n` : ""}`;
  }
  const tags = snippet.tags.map((tag) => `\`${tag.name}\``).join(" ");
  return `# ${snippet.title}\n\n${snippet.description}\n\n- **Módulo:** ${snippet.module?.name || "Sin módulo"}\n- **Etiquetas:** ${tags || "—"}\n- **Compatibilidad:** ${snippet.compatibility || "—"}\n- **Versión:** ${snippet.version}\n- **Actualizado:** ${new Date(snippet.updatedAt).toLocaleString("es-ES")}\n\n## Código\n\n\`\`\`${snippet.language}\n${snippet.code}\n\`\`\`\n\n## Notas\n\n${snippet.notes || "—"}\n`;
}

export function toHtml(snippet: SnippetDetail): string {
  if (snippet.kind === "note") {
    const chips = snippet.tags.map((tag) => `<span class="tag">${escapeHtml(tag.name)}</span>`).join("");
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${escapeHtml(snippet.title)}</title><style>body{font:14px system-ui;margin:48px;color:#172033;line-height:1.55}img{max-width:100%}pre{background:#101827;color:#e6edf8;padding:16px;border-radius:8px;white-space:pre-wrap}.meta{color:#526077}.tag{display:inline-block;padding:3px 7px;border-radius:99px;background:#e8ebf4;margin-right:4px}</style></head><body><h1>${escapeHtml(snippet.title)}</h1><p>${escapeHtml(snippet.description)}</p><p class="meta">Nota · Módulo: ${escapeHtml(snippet.module?.name || "Sin módulo")}</p><p>${chips}</p>${noteHtml(snippet)}${snippet.notes ? `<h2>Notas</h2><p>${escapeHtml(snippet.notes).replaceAll("\n", "<br>")}</p>` : ""}</body></html>`;
  }
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${escapeHtml(snippet.title)}</title><style>body{font:14px system-ui;margin:48px;color:#172033}pre{background:#101827;color:#e6edf8;padding:20px;border-radius:8px;white-space:pre-wrap}code{font-family:Consolas,monospace}.meta{color:#526077}.tag{display:inline-block;padding:3px 7px;border-radius:99px;background:#e8ebf4;margin-right:4px}</style></head><body><h1>${escapeHtml(snippet.title)}</h1><p>${escapeHtml(snippet.description)}</p><p class="meta">Módulo: ${escapeHtml(snippet.module?.name || "Sin módulo")} · Compatibilidad: ${escapeHtml(snippet.compatibility || "—")} · Versión ${snippet.version}</p><p>${snippet.tags.map((tag) => `<span class="tag">${escapeHtml(tag.name)}</span>`).join("")}</p><h2>Código</h2><pre><code>${escapeHtml(snippet.code)}</code></pre><h2>Notas</h2><p>${escapeHtml(snippet.notes).replaceAll("\n", "<br>") || "—"}</p></body></html>`;
}

async function writePdf(filePath: string, snippet: SnippetDetail): Promise<void> {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(toHtml(snippet))}`);
    const pdf = await win.webContents.printToPDF({ printBackground: true, pageSize: "A4", margins: { marginType: "default" } });
    await fs.writeFile(filePath, pdf);
  } finally {
    win.destroy();
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] || character);
}

function safeName(value: string): string {
  return value.replace(/[<>:"/\\|?*]/g, "-").trim();
}

