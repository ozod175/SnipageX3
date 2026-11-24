import { forwardRef, useEffect, useImperativeHandle, useRef, type JSX } from "react";
import { Code, FormatBold, FormatItalic, FormatListBulleted, FormatListNumbered, FormatQuote, FormatUnderlined, Image as ImageIcon, InsertLink, Title } from "@mui/icons-material";
import { Box, Divider, IconButton, Stack, Tooltip } from "@mui/material";
import { imageFileToDataUrl, sanitizeRichHtml } from "../utils/rich-text";

export interface RichTextEditorHandle { getHtml: () => string }

/**
 * Editor de texto enriquecido sin dependencias (contentEditable). Es NO controlado a propósito:
 * el HTML inicial se escribe una sola vez al montar y React no vuelve a tocarlo, así el cursor
 * nunca salta (mismo motivo por el que el editor Monaco es no controlado).
 */
export const RichTextEditor = forwardRef<RichTextEditorHandle, { initialHtml: string; onChange?: () => void; onMessage: (message: string) => void; minHeight?: number }>(
  function RichTextEditor({ initialHtml, onChange, onMessage, minHeight = 420 }, ref): JSX.Element {
    const area = useRef<HTMLDivElement | null>(null);
    const fileInput = useRef<HTMLInputElement | null>(null);

    useEffect(() => { if (area.current) area.current.innerHTML = initialHtml; }, []); // eslint-disable-line react-hooks/exhaustive-deps
    useImperativeHandle(ref, () => ({ getHtml: () => area.current?.innerHTML ?? "" }), []);

    const changed = () => onChange?.();
    const exec = (command: string, value?: string) => { area.current?.focus(); document.execCommand(command, false, value); changed(); };
    const insertHtml = (html: string) => { area.current?.focus(); document.execCommand("insertHTML", false, html); changed(); };

    const insertImages = async (files: File[]) => {
      for (const file of files) {
        try { insertHtml(`<img src="${await imageFileToDataUrl(file)}" alt="${file.name.replace(/[^\w .-]/g, "")}">`); }
        catch { onMessage("No se pudo insertar la imagen."); }
      }
    };

    const onPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
      const images = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
      if (images.length) { event.preventDefault(); void insertImages(images); return; }
      const html = event.clipboardData.getData("text/html");
      event.preventDefault();
      if (html) insertHtml(sanitizeRichHtml(html));
      else document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
      changed();
    };
    const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
      const images = Array.from(event.dataTransfer.files).filter((file) => file.type.startsWith("image/"));
      if (!images.length) return;
      event.preventDefault();
      void insertImages(images);
    };
    const link = () => {
      const url = window.prompt("Dirección del enlace (https://…)");
      if (url && /^(https?:|mailto:)/i.test(url.trim())) exec("createLink", url.trim());
      else if (url) onMessage("Solo se admiten enlaces http, https o mailto.");
    };

    const button = (title: string, icon: JSX.Element, action: () => void) => (
      <Tooltip title={title}><IconButton size="small" onMouseDown={(event) => event.preventDefault()} onClick={action}>{icon}</IconButton></Tooltip>
    );

    return <Box className="rich-editor-frame">
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={.25} className="rich-toolbar">
        {button("Negrita", <FormatBold fontSize="small" />, () => exec("bold"))}
        {button("Cursiva", <FormatItalic fontSize="small" />, () => exec("italic"))}
        {button("Subrayado", <FormatUnderlined fontSize="small" />, () => exec("underline"))}
        <Divider orientation="vertical" flexItem sx={{ mx: .5 }} />
        {button("Título", <Title fontSize="small" />, () => exec("formatBlock", "h2"))}
        {button("Párrafo normal", <Box component="span" sx={{ fontSize: 13, fontWeight: 700, px: .5 }}>P</Box>, () => exec("formatBlock", "p"))}
        {button("Lista con viñetas", <FormatListBulleted fontSize="small" />, () => exec("insertUnorderedList"))}
        {button("Lista numerada", <FormatListNumbered fontSize="small" />, () => exec("insertOrderedList"))}
        {button("Cita", <FormatQuote fontSize="small" />, () => exec("formatBlock", "blockquote"))}
        {button("Bloque de código", <Code fontSize="small" />, () => exec("formatBlock", "pre"))}
        <Divider orientation="vertical" flexItem sx={{ mx: .5 }} />
        {button("Enlace", <InsertLink fontSize="small" />, link)}
        {button("Insertar imagen (o pega una captura con Ctrl+V)", <ImageIcon fontSize="small" />, () => fileInput.current?.click())}
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={(event) => { void insertImages(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      </Stack>
      <Box ref={area} className="rich-content rich-editor-area" contentEditable suppressContentEditableWarning spellCheck onInput={changed} onPaste={onPaste} onDrop={onDrop} sx={{ minHeight }} />
    </Box>;
  }
);
