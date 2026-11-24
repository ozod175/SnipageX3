import { isRichContent, plainTextToRichHtml, RICH_MARKER, stripRichMarker } from "../../shared/rich-text";

const ALLOWED_TAGS = new Set([
  "p", "br", "div", "span", "b", "strong", "i", "em", "u", "s", "strike", "h1", "h2", "h3", "h4",
  "ul", "ol", "li", "blockquote", "pre", "code", "a", "img", "hr", "table", "thead", "tbody", "tr", "th", "td"
]);
const DROP_WITH_CONTENT = new Set(["script", "style", "iframe", "object", "embed", "link", "meta", "svg", "math", "form", "textarea", "select", "button", "input"]);
const ALLOWED_ATTRS: Record<string, string[]> = { a: ["href"], img: ["src", "alt"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan"] };

/** Solo se admiten capturas incrustadas (data:image) — nunca imágenes remotas ni esquemas raros. */
const safeImageSrc = (value: string): boolean => /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(value);
const safeHref = (value: string): boolean => /^(https?:|mailto:)/i.test(value.trim());

/** Limpia el HTML de una nota con una lista blanca de etiquetas/atributos (sin estilos ni scripts). */
export function sanitizeRichHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${stripRichMarker(html)}</body>`, "text/html");
  const clean = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.COMMENT_NODE) { child.remove(); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (DROP_WITH_CONTENT.has(tag)) { el.remove(); continue; }
      clean(el);
      if (!ALLOWED_TAGS.has(tag)) { el.replaceWith(...Array.from(el.childNodes)); continue; }
      const allowed = ALLOWED_ATTRS[tag] ?? [];
      for (const attr of Array.from(el.attributes)) if (!allowed.includes(attr.name)) el.removeAttribute(attr.name);
      if (tag === "a") {
        const href = el.getAttribute("href") ?? "";
        if (!safeHref(href)) el.removeAttribute("href");
        else { el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); }
      }
      if (tag === "img" && !safeImageSrc(el.getAttribute("src") ?? "")) el.remove();
    }
  };
  clean(doc.body);
  return doc.body.innerHTML;
}

/** HTML listo para el editor/vista previa: admite notas con marcador y contenido plano antiguo. */
export function richHtmlForDisplay(code: string): string {
  return isRichContent(code) ? sanitizeRichHtml(code) : sanitizeRichHtml(plainTextToRichHtml(code));
}

/** Lo que se guarda en BD para una nota: HTML limpio + marcador (vacío si no hay contenido). */
export function richHtmlForStorage(html: string): string {
  const clean = sanitizeRichHtml(html).trim();
  const empty = !clean || clean === "<br>" || clean === "<p><br></p>";
  return empty ? "" : `${RICH_MARKER}${clean}`;
}

/** Redimensiona/comprime una captura para que la base de datos no crezca de más. */
export async function imageFileToDataUrl(file: Blob, maxSide = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo procesar la imagen.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const png = canvas.toDataURL("image/png"); // las capturas de pantalla se ven mejor sin pérdida
  if (png.length <= 1_200_000) return png;
  // Si pesa demasiado, JPEG sobre fondo blanco.
  const flat = document.createElement("canvas");
  flat.width = canvas.width; flat.height = canvas.height;
  const flatCtx = flat.getContext("2d")!;
  flatCtx.fillStyle = "#fff"; flatCtx.fillRect(0, 0, flat.width, flat.height); flatCtx.drawImage(canvas, 0, 0);
  return flat.toDataURL("image/jpeg", 0.85);
}
