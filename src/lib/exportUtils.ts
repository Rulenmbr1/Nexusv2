import { jsPDF } from 'jspdf';
import {
  FONT_OPTIONS,
  PAPER_THEMES,
  type KeywordRule,
  type StickyNote,
  type UserSettings,
} from '../types/notes';
import { getEffectiveKeywordRules, segmentTextWithKeywords } from './keywords';
import { renderHandwritingToDataUrl } from './handwriting';

export function formatNoteAsPlainText(note: StickyNote): string {
  const parts: string[] = [];
  const title =
    note.title.trim() || (note.autoTitleNumber > 0 ? `INOTE ${note.autoTitleNumber}` : 'Untitled INote');
  parts.push(title);
  parts.push('='.repeat(Math.min(40, title.length)));

  note.pages.forEach((page, idx) => {
    if (note.pages.length > 1) {
      parts.push(
        '',
        page.kind === 'image'
          ? `--- Page ${idx + 1}: ${page.title || `Image ${page.imageNumber}`} ---`
          : `--- Page ${idx + 1} ---`
      );
    }

    if (page.kind === 'image') {
      parts.push(`[Image: ${page.title || `Image ${page.imageNumber}`} — export as PDF to include image]`);
      return;
    }

    if (page.body.trim()) {
      parts.push(page.body.trim());
    }

    if (Array.isArray(page.handwritingStrokes) && page.handwritingStrokes.length > 0) {
      const count = page.handwritingStrokes.length;
      parts.push(
        `[Handwritten ink — ${count} ${count === 1 ? 'stroke' : 'strokes'} · export as PDF to view handwriting]`
      );
    }

    const nonEmptyList = page.listItems.filter((item) => item.text.trim().length > 0);
    if (nonEmptyList.length > 0) {
      parts.push('', 'List:');
      nonEmptyList.forEach((item, i) => {
        const prefix = page.listStyle === 'numbered' ? `${i + 1}. ` : '• ';
        parts.push(`${prefix}${item.text.trim()}`);
      });
    }

    const nonEmptyTodo = page.todoItems.filter((item) => item.text.trim().length > 0);
    if (nonEmptyTodo.length > 0) {
      parts.push('', 'To-Do:');
      nonEmptyTodo.forEach((item) => {
        parts.push(`${item.done ? '[x]' : '[ ]'} ${item.text.trim()}`);
      });
    }

    if (page.hasTable && page.tableHeaders.length > 0) {
      const colCount = page.tableHeaders.length;
      const rows = page.tableRows.filter((r) => r.cells.some((c) => c.trim().length > 0));
      if (rows.length > 0 || page.tableHeaders.some((h) => h.trim().length > 0)) {
        parts.push('', 'Table:');
        parts.push(page.tableHeaders.map((h) => h.trim() || '—').join(' | '));
        parts.push(page.tableHeaders.map(() => '---').join(' | '));
        rows.forEach((row) => {
          const line = Array.from(
            { length: colCount },
            (_, cIdx) => (row.cells[cIdx] || '').trim() || '—'
          ).join(' | ');
          parts.push(line);
        });
      }
    }
  });

  return parts.join('\n');
}

export function buildSmsHref(note: StickyNote): string {
  const body = formatNoteAsPlainText(note);
  const isIOS = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
  const sep = isIOS ? '&' : '?';
  return `sms:${sep}body=${encodeURIComponent(body)}`;
}

export function buildEmailHref(note: StickyNote): string {
  const subject =
    note.title.trim() || (note.autoTitleNumber > 0 ? `INOTE ${note.autoTitleNumber}` : 'INotes Note');
  const body = formatNoteAsPlainText(note);
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return [isNaN(r) ? 28 : r, isNaN(g) ? 25 : g, isNaN(b) ? 23 : b];
  }
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return [isNaN(r) ? 28 : r, isNaN(g) ? 25 : g, isNaN(b) ? 23 : b];
  }
  return [28, 25, 23];
}

function drawKeywordTextLine(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  rules: KeywordRule[],
  defaultRgb: [number, number, number],
  addPageIfNeeded: (neededHeight: number) => number
): number {
  const paragraphs = text.split('\n');
  let cursorY = y;

  for (const para of paragraphs) {
    if (!para) {
      cursorY += lineHeight * 0.7;
      cursorY = addPageIfNeeded(lineHeight);
      continue;
    }

    const segments = segmentTextWithKeywords(para, rules);
    const tokens: { text: string; color?: string }[] = [];
    for (const seg of segments) {
      const parts = seg.text.split(/(\s+)/);
      for (const part of parts) {
        if (part.length > 0) {
          tokens.push({ text: part, color: seg.color });
        }
      }
    }

    let cursorX = x;
    for (const token of tokens) {
      const tokenWidth = doc.getTextWidth(token.text);
      if (cursorX + tokenWidth > x + maxWidth && cursorX > x && token.text.trim().length > 0) {
        cursorY += lineHeight;
        cursorY = addPageIfNeeded(lineHeight);
        cursorX = x;
      }
      if (token.color) {
        const [r, g, b] = hexToRgb(token.color);
        doc.setTextColor(r, g, b);
      } else {
        doc.setTextColor(defaultRgb[0], defaultRgb[1], defaultRgb[2]);
      }
      doc.text(token.text, cursorX, cursorY);
      cursorX += tokenWidth;
    }

    cursorY += lineHeight;
    cursorY = addPageIfNeeded(lineHeight);
  }

  return cursorY;
}

export function buildNotePdfDocument(
  note: StickyNote,
  settings: UserSettings,
  imageMap: Record<string, string>
): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const contentWidth = pageWidth - margin * 2;

  const theme = PAPER_THEMES[note.paperColor] || PAPER_THEMES.butter;
  const fontOption = FONT_OPTIONS.find((f) => f.id === note.fontFamily) || FONT_OPTIONS[0];
  const rules = getEffectiveKeywordRules(note, settings);
  const mutedRgb = theme.isDark ? [156, 163, 175] : [115, 110, 95];
  const noteTitle =
    note.title.trim() || (note.autoTitleNumber > 0 ? `INOTE ${note.autoTitleNumber}` : 'INOTE');

  const paintPageBg = () => {
    doc.setFillColor(theme.pdfRgb[0], theme.pdfRgb[1], theme.pdfRgb[2]);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');
  };

  note.pages.forEach((page, pageIdx) => {
    if (pageIdx > 0) {
      doc.addPage();
    }
    paintPageBg();

    let y = 58;
    const addPageIfNeeded = (neededHeight: number): number => {
      if (y + neededHeight > pageHeight - 54) {
        doc.addPage();
        paintPageBg();
        y = 58;
      }
      return y;
    };

    // Note Title + Page Header
    doc.setFont(fontOption.pdfFont, 'bold');
    doc.setFontSize(pageIdx === 0 ? 22 : 16);
    doc.setTextColor(theme.pdfTextRgb[0], theme.pdfTextRgb[1], theme.pdfTextRgb[2]);
    const titleLines = doc.splitTextToSize(noteTitle, contentWidth) as string[];
    for (const line of titleLines) {
      doc.text(line, margin, y);
      y += pageIdx === 0 ? 26 : 20;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
    const updatedStr = new Date(note.updatedAtMs).toLocaleString();
    doc.text(
      `INotes  ·  Page ${pageIdx + 1} of ${note.pages.length}  ·  Updated ${updatedStr}`,
      margin,
      y
    );
    y += 14;

    doc.setDrawColor(theme.isDark ? 70 : 210, theme.isDark ? 75 : 200, theme.isDark ? 85 : 175);
    doc.setLineWidth(0.75);
    doc.line(margin, y, pageWidth - margin, y);
    y += 24;

    if (page.kind === 'image') {
      // Dedicated Image Page in PDF
      const imgTitle = page.title.trim() || `Image ${page.imageNumber}`;
      doc.setFont(fontOption.pdfFont, 'bold');
      doc.setFontSize(15);
      doc.setTextColor(theme.pdfTextRgb[0], theme.pdfTextRgb[1], theme.pdfTextRgb[2]);
      doc.text(imgTitle, margin, y);
      y += 22;

      const dataUrl = imageMap[page.imageId];
      if (dataUrl) {
        const aspect = Math.max(0.1, page.width / Math.max(1, page.height));
        const maxW = contentWidth;
        const maxH = Math.max(80, pageHeight - y - 64);
        let drawW = maxW;
        let drawH = drawW / aspect;
        if (drawH > maxH) {
          drawH = maxH;
          drawW = drawH * aspect;
        }
        if (drawW > maxW) {
          drawW = maxW;
          drawH = drawW / aspect;
        }
        try {
          const format = dataUrl.startsWith('data:image/png')
            ? 'PNG'
            : dataUrl.startsWith('data:image/webp')
              ? 'WEBP'
              : 'JPEG';
          doc.addImage(dataUrl, format, margin, y, drawW, drawH);
        } catch {
          // skip unrenderable format
        }
      }
      return;
    }

    // Content Page: Body, List, To-Do, Table
    doc.setFont(fontOption.pdfFont, 'normal');
    doc.setFontSize(12);
    if (page.body.trim().length > 0) {
      y = drawKeywordTextLine(
        doc,
        page.body,
        margin,
        y,
        contentWidth,
        19,
        rules,
        theme.pdfTextRgb,
        (needed) => {
          y = addPageIfNeeded(needed);
          return y;
        }
      );
      y += 10;
    }

    if (Array.isArray(page.handwritingStrokes) && page.handwritingStrokes.length > 0) {
      const rendered = renderHandwritingToDataUrl(page.handwritingStrokes, {
        logicalHeight: page.handwritingCanvasHeight || 560,
        guide: page.handwritingGuide || 'lined',
        paperBg: theme.bg,
        isDarkPaper: theme.isDark,
        pixelWidth: 1400,
      });
      if (rendered) {
        const aspect = Math.max(0.2, rendered.width / Math.max(1, rendered.height));
        const maxW = contentWidth;
        const maxH = Math.max(120, pageHeight - 140);
        let drawW = maxW;
        let drawH = drawW / aspect;
        if (drawH > maxH) {
          drawH = maxH;
          drawW = drawH * aspect;
        }
        y = addPageIfNeeded(drawH + 14);
        try {
          doc.addImage(rendered.dataUrl, 'PNG', margin, y, drawW, drawH);
          y += drawH + 14;
        } catch {
          // skip unrenderable canvas image
        }
      }
    }

    const listItems = page.listItems.filter((item) => item.text.trim().length > 0);
    if (listItems.length > 0) {
      y = addPageIfNeeded(28);
      doc.setFont(fontOption.pdfFont, 'bold');
      doc.setFontSize(11);
      doc.setTextColor(theme.pdfTextRgb[0], theme.pdfTextRgb[1], theme.pdfTextRgb[2]);
      doc.text(page.listStyle === 'numbered' ? 'Numbered List' : 'List', margin, y);
      y += 18;

      doc.setFont(fontOption.pdfFont, 'normal');
      doc.setFontSize(11.5);
      listItems.forEach((item, idx) => {
        y = addPageIfNeeded(20);
        const bullet = page.listStyle === 'numbered' ? `${idx + 1}.` : '•';
        doc.setTextColor(theme.pdfTextRgb[0], theme.pdfTextRgb[1], theme.pdfTextRgb[2]);
        doc.text(bullet, margin + 4, y);
        y = drawKeywordTextLine(
          doc,
          item.text.trim(),
          margin + 22,
          y,
          contentWidth - 22,
          18,
          rules,
          theme.pdfTextRgb,
          (needed) => {
            y = addPageIfNeeded(needed);
            return y;
          }
        );
      });
      y += 10;
    }

    const todoItems = page.todoItems.filter((item) => item.text.trim().length > 0);
    if (todoItems.length > 0) {
      y = addPageIfNeeded(28);
      doc.setFont(fontOption.pdfFont, 'bold');
      doc.setFontSize(11);
      doc.setTextColor(theme.pdfTextRgb[0], theme.pdfTextRgb[1], theme.pdfTextRgb[2]);
      const doneCount = todoItems.filter((t) => t.done).length;
      doc.text(`To-Do (${doneCount}/${todoItems.length} completed)`, margin, y);
      y += 18;

      doc.setFont(fontOption.pdfFont, 'normal');
      doc.setFontSize(11.5);
      todoItems.forEach((item) => {
        y = addPageIfNeeded(20);
        doc.setDrawColor(theme.pdfTextRgb[0], theme.pdfTextRgb[1], theme.pdfTextRgb[2]);
        doc.setLineWidth(0.9);
        doc.rect(margin + 2, y - 9, 10, 10);
        if (item.done) {
          doc.setLineWidth(1.3);
          doc.line(margin + 4, y - 4, margin + 6.5, y - 1.5);
          doc.line(margin + 6.5, y - 1.5, margin + 10.5, y - 7.5);
        }
        const itemRgb: [number, number, number] = item.done
          ? [mutedRgb[0], mutedRgb[1], mutedRgb[2]]
          : theme.pdfTextRgb;
        const startY = y;
        y = drawKeywordTextLine(
          doc,
          item.text.trim(),
          margin + 20,
          y,
          contentWidth - 20,
          18,
          rules,
          itemRgb,
          (needed) => {
            y = addPageIfNeeded(needed);
            return y;
          }
        );
        if (item.done) {
          const w = Math.min(contentWidth - 20, doc.getTextWidth(item.text.trim()));
          doc.setDrawColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
          doc.setLineWidth(0.6);
          doc.line(margin + 20, startY - 3.5, margin + 20 + w, startY - 3.5);
        }
      });
      y += 10;
    }

    if (page.hasTable && page.tableHeaders.length > 0) {
      const colCount = Math.min(3, page.tableHeaders.length);
      const colWidth = contentWidth / colCount;
      const rowHeight = 24;

      y = addPageIfNeeded(rowHeight * 2 + 20);
      doc.setFont(fontOption.pdfFont, 'bold');
      doc.setFontSize(10.5);

      const headerBg = hexToRgb(theme.tableHeaderBg);
      const borderRgb = hexToRgb(theme.tableBorder);
      doc.setFillColor(headerBg[0], headerBg[1], headerBg[2]);
      doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
      doc.setLineWidth(0.7);
      doc.rect(margin, y, contentWidth, rowHeight, 'FD');

      const clipToWidth = (str: string, maxW: number): string => {
        if (doc.getTextWidth(str) <= maxW) return str;
        let clipped = str;
        while (clipped.length > 1 && doc.getTextWidth(`${clipped}…`) > maxW) {
          clipped = clipped.slice(0, -1);
        }
        return `${clipped}…`;
      };

      for (let c = 0; c < colCount; c++) {
        const cellX = margin + c * colWidth;
        if (c > 0) doc.line(cellX, y, cellX, y + rowHeight);
        doc.setTextColor(theme.pdfTextRgb[0], theme.pdfTextRgb[1], theme.pdfTextRgb[2]);
        const headerText = clipToWidth((page.tableHeaders[c] || `Col ${c + 1}`).trim(), colWidth - 14);
        doc.text(headerText, cellX + 8, y + 16);
      }
      y += rowHeight;

      doc.setFont(fontOption.pdfFont, 'normal');
      doc.setFontSize(10);
      for (const row of page.tableRows.slice(0, 10)) {
        y = addPageIfNeeded(rowHeight + 6);
        doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
        doc.rect(margin, y, contentWidth, rowHeight, 'S');
        for (let c = 0; c < colCount; c++) {
          const cellX = margin + c * colWidth;
          if (c > 0) doc.line(cellX, y, cellX, y + rowHeight);
          const rawVal = (row.cells[c] || '').replace(/\s+/g, ' ').trim();
          const val = rawVal ? clipToWidth(rawVal, colWidth - 14) : '';
          if (val) {
            const segs = segmentTextWithKeywords(val, rules);
            let cx = cellX + 8;
            for (const seg of segs) {
              if (seg.color) {
                const [r, g, b] = hexToRgb(seg.color);
                doc.setTextColor(r, g, b);
              } else {
                doc.setTextColor(theme.pdfTextRgb[0], theme.pdfTextRgb[1], theme.pdfTextRgb[2]);
              }
              doc.text(seg.text, cx, y + 15.5);
              cx += doc.getTextWidth(seg.text);
            }
          }
        }
        y += rowHeight;
      }
    }
  });

  const safeName = noteTitle.replace(/[^a-zA-Z0-9_\- ]+/g, '').trim() || 'INote';
  return { doc, filename: `${safeName}.pdf` };
}

export function downloadNoteAsPDF(
  note: StickyNote,
  settings: UserSettings,
  imageMap: Record<string, string>
): string {
  const { doc, filename } = buildNotePdfDocument(note, settings, imageMap);
  doc.save(filename);
  return filename;
}

export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to legacy execCommand copy below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function shareNoteViaSystemSheet(
  note: StickyNote,
  settings: UserSettings,
  imageMap: Record<string, string>,
  mode: 'text' | 'pdf'
): Promise<'shared' | 'fallback-downloaded' | 'fallback-copied' | 'cancelled' | 'failed'> {
  const title =
    note.title.trim() || (note.autoTitleNumber > 0 ? `INOTE ${note.autoTitleNumber}` : 'INotes');

  if (mode === 'pdf') {
    const { doc, filename } = buildNotePdfDocument(note, settings, imageMap);
    const blob = doc.output('blob');
    const file = new File([blob], filename, { type: 'application/pdf' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({ title, files: [file] });
        return 'shared';
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'cancelled';
        }
      }
    }
    doc.save(filename);
    return 'fallback-downloaded';
  }

  const text = formatNoteAsPlainText(note);
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  const copied = await copyTextSafely(text);
  return copied ? 'fallback-copied' : 'failed';
}
