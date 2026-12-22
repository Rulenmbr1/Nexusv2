import {
  FONT_OPTIONS,
  FONT_SIZE_MAP,
  PAPER_THEMES,
  type ContentNotePage,
  type StickyNote,
  type UserSettings,
} from '../types/notes';
import { getEffectiveKeywordRules, segmentTextWithKeywords } from './keywords';
import { renderHandwritingToDataUrl } from './handwriting';

interface DocumentPiPApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
}

function getDocumentPiP(): DocumentPiPApi | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { documentPictureInPicture?: DocumentPiPApi })
    .documentPictureInPicture;
  return candidate && typeof candidate.requestWindow === 'function' ? candidate : null;
}

export function isDocumentPiPSupported(): boolean {
  return getDocumentPiP() !== null;
}

const activePiPWindows = new Set<Window>();

export function closeAllPiPWindows(): void {
  for (const win of Array.from(activePiPWindows)) {
    try {
      if (!win.closed) win.close();
    } catch {
      // ignore
    }
    activePiPWindows.delete(win);
  }
}

/**
 * Opens a genuine OS-level always-on-top floating window using Document Picture-in-Picture.
 * Stays above all other applications on desktop while syncing edits back to INotes in real time.
 */
export async function openAlwaysOnTopPiPWindow(
  note: StickyNote,
  settings: UserSettings,
  onBodyChange: (noteId: string, pageId: string, nextBody: string) => void
): Promise<boolean> {
  const pipApi = getDocumentPiP();
  if (!pipApi) {
    return false;
  }

  const pipWin = await pipApi.requestWindow({
    width: 400,
    height: 460,
  });

  activePiPWindows.add(pipWin);
  pipWin.addEventListener('pagehide', () => {
    activePiPWindows.delete(pipWin);
  });

  const theme = PAPER_THEMES[note.paperColor] || PAPER_THEMES.butter;
  const fontOpt = FONT_OPTIONS.find((f) => f.id === note.fontFamily) || FONT_OPTIONS[0];
  const sizeSpec = FONT_SIZE_MAP[note.fontSize] || FONT_SIZE_MAP.md;
  const rules = getEffectiveKeywordRules(note, settings);
  const title =
    note.title.trim() || (note.autoTitleNumber > 0 ? `INOTE ${note.autoTitleNumber}` : 'INOTE');

  pipWin.document.title = `${title} — INotes`;

  const style = pipWin.document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      height: 100%;
      width: 100%;
      background: ${theme.bg};
      color: ${theme.text};
      font-family: ${fontOpt.cssFamily};
      overflow: hidden;
    }
    .wrap { display: flex; flex-direction: column; height: 100%; }
    .hdr {
      padding: 10px 14px;
      background: ${theme.headerBg};
      border-bottom: 1px solid ${theme.border};
      font-weight: 700;
      font-size: 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .badge { font-size: 11px; opacity: 0.7; font-weight: 500; white-space: nowrap; }
    .body {
      flex: 1;
      overflow-y: auto;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .page-label {
      font-size: 11px;
      font-weight: 600;
      color: ${theme.mutedText};
      border-bottom: 1px solid ${theme.border};
      padding-bottom: 4px;
      margin-bottom: 4px;
    }
    textarea {
      width: 100%;
      min-height: 140px;
      border: none;
      outline: none;
      resize: vertical;
      background: transparent;
      color: ${theme.text};
      font-family: ${fontOpt.cssFamily};
      font-size: ${sizeSpec.px}px;
      line-height: ${sizeSpec.leading}px;
    }
    .list-item {
      display: flex;
      gap: 8px;
      font-size: ${sizeSpec.px}px;
      line-height: 1.45;
      margin-bottom: 4px;
    }
    .img-banner {
      padding: 10px 12px;
      border: 1px dashed ${theme.border};
      border-radius: 8px;
      font-size: 12px;
      color: ${theme.mutedText};
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th, td {
      border: 1px solid ${theme.tableBorder};
      padding: 5px 8px;
      text-align: left;
    }
    th { background: ${theme.tableHeaderBg}; font-weight: 600; }
  `;
  pipWin.document.head.appendChild(style);

  const wrap = pipWin.document.createElement('div');
  wrap.className = 'wrap';

  const hdr = pipWin.document.createElement('div');
  hdr.className = 'hdr';
  const titleSpan = pipWin.document.createElement('span');
  titleSpan.textContent = title;
  const tagSpan = pipWin.document.createElement('span');
  tagSpan.className = 'badge';
  tagSpan.textContent = 'Always on Top';
  hdr.appendChild(titleSpan);
  hdr.appendChild(tagSpan);

  const body = pipWin.document.createElement('div');
  body.className = 'body';

  const appendHighlighted = (parent: HTMLElement, text: string) => {
    const segs = segmentTextWithKeywords(text, rules);
    for (const seg of segs) {
      const span = pipWin.document.createElement('span');
      span.textContent = seg.text;
      if (seg.color) {
        span.style.color = seg.color;
        span.style.fontWeight = '600';
      }
      parent.appendChild(span);
    }
  };

  note.pages.forEach((page, pageIdx) => {
    if (note.pages.length > 1) {
      const lbl = pipWin.document.createElement('div');
      lbl.className = 'page-label';
      lbl.textContent =
        page.kind === 'image'
          ? `Page ${pageIdx + 1} · ${page.title || `Image ${page.imageNumber}`}`
          : `Page ${pageIdx + 1}`;
      body.appendChild(lbl);
    }

    if (page.kind === 'image') {
      const banner = pipWin.document.createElement('div');
      banner.className = 'img-banner';
      banner.textContent = `Image Page: ${page.title || `Image ${page.imageNumber}`} (view & mark up in main INotes window)`;
      body.appendChild(banner);
      return;
    }

    const contentPage: ContentNotePage = page;
    if (contentPage.noteType === 'handwriting') {
      const rendered = renderHandwritingToDataUrl(contentPage.handwritingStrokes || [], {
        logicalHeight: contentPage.handwritingCanvasHeight || 560,
        guide: contentPage.handwritingGuide || 'lined',
        paperBg: theme.bg,
        isDarkPaper: theme.isDark,
        pixelWidth: 900,
      });
      if (rendered) {
        const img = pipWin.document.createElement('img');
        img.src = rendered.dataUrl;
        img.alt = 'Handwritten note';
        img.style.width = '100%';
        img.style.height = 'auto';
        img.style.borderRadius = '8px';
        img.style.border = `1px solid ${theme.border}`;
        body.appendChild(img);
      } else {
        const banner = pipWin.document.createElement('div');
        banner.className = 'img-banner';
        banner.textContent = 'Blank handwriting page — write in main INotes window.';
        body.appendChild(banner);
      }
    } else if (contentPage.noteType === 'note') {
      const ta = pipWin.document.createElement('textarea');
      ta.value = contentPage.body;
      ta.placeholder = 'Write on your always-on-top sticky note...';
      ta.addEventListener('input', () => {
        onBodyChange(note.id, contentPage.id, ta.value);
      });
      body.appendChild(ta);
    } else if (contentPage.noteType === 'list') {
      contentPage.listItems
        .filter((i) => i.text.trim())
        .forEach((item, idx) => {
          const row = pipWin.document.createElement('div');
          row.className = 'list-item';
          const bullet = pipWin.document.createElement('span');
          bullet.textContent = contentPage.listStyle === 'numbered' ? `${idx + 1}.` : '•';
          const txt = pipWin.document.createElement('span');
          appendHighlighted(txt, item.text);
          row.appendChild(bullet);
          row.appendChild(txt);
          body.appendChild(row);
        });
    } else if (contentPage.noteType === 'todo') {
      contentPage.todoItems
        .filter((i) => i.text.trim())
        .forEach((item) => {
          const row = pipWin.document.createElement('div');
          row.className = 'list-item';
          const box = pipWin.document.createElement('span');
          box.textContent = item.done ? '☑' : '☐';
          const txt = pipWin.document.createElement('span');
          if (item.done) {
            txt.style.textDecoration = 'line-through';
            txt.style.opacity = '0.6';
          }
          appendHighlighted(txt, item.text);
          row.appendChild(box);
          row.appendChild(txt);
          body.appendChild(row);
        });
    }

    if (contentPage.hasTable && contentPage.tableHeaders.length > 0) {
      const tbl = pipWin.document.createElement('table');
      const thead = pipWin.document.createElement('thead');
      const trH = pipWin.document.createElement('tr');
      contentPage.tableHeaders.forEach((h) => {
        const th = pipWin.document.createElement('th');
        th.textContent = h;
        trH.appendChild(th);
      });
      thead.appendChild(trH);
      tbl.appendChild(thead);

      const tbody = pipWin.document.createElement('tbody');
      contentPage.tableRows.forEach((r) => {
        const tr = pipWin.document.createElement('tr');
        contentPage.tableHeaders.forEach((_, idx) => {
          const td = pipWin.document.createElement('td');
          appendHighlighted(td, r.cells[idx] || '');
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      body.appendChild(tbl);
    }
  });

  wrap.appendChild(hdr);
  wrap.appendChild(body);
  pipWin.document.body.appendChild(wrap);
  return true;
}
