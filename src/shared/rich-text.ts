/**
 * El contenido de una Nota se guarda como HTML en la columna `code` del
 * snippet (así reutiliza versiones, búsqueda y exportación). El marcador
 * identifica que el valor es HTML y no código plano.
 */
export const RICH_MARKER = "<!--snx-->";

export const isRichContent = (value: string): boolean => value.startsWith(RICH_MARKER);
export const stripRichMarker = (value: string): string => (isRichContent(value) ? value.slice(RICH_MARKER.length) : value);

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/** Texto/código plano → HTML de nota (el código se conserva en un bloque <pre>). */
export function plainTextToRichHtml(text: string): string {
  if (!text.trim()) return "";
  return `<pre><code>${escapeHtml(text)}</code></pre>`;
}

/** HTML de nota → texto plano (sin DOM: sirve igual en main y renderer). */
export function richHtmlToPlainText(value: string): string {
  return stripRichMarker(value)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|pre|blockquote)>/gi, "\n")
    .replace(/<img[^>]*>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Quita lo peligroso del HTML de una nota sin necesidad de DOM (uso: exportaciones en main). */
export function stripUnsafeHtml(value: string): string {
  return stripRichMarker(value)
    .replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed)[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "$1=\"#\"");
}
