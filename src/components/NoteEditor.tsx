import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  FileText,
  Image as ImageIcon,
  Layers,
  List,
  ListOrdered,
  Lock,
  MoreVertical,
  Palette,
  PenTool,
  PencilLine,
  PictureInPicture2,
  Pin,
  Plus,
  PlusCircle,
  Share,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  Type,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  FONT_OPTIONS,
  FONT_SIZE_MAP,
  MAX_LIST_ITEMS,
  MAX_PAGES_PER_NOTE,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  PAPER_THEMES,
  createBlankContentPage,
  createId,
  type ContentNotePage,
  type FontFamilyId,
  type FontSizeId,
  type ImageNotePage,
  type NotePage,
  type NoteType,
  type PaperColorId,
  type StickyNote,
  type UserSettings,
} from '../types/notes';
import { getEffectiveKeywordRules } from '../lib/keywords';
import {
  deleteImageDataUrl,
  getImageDataUrl,
  processImageBlob,
  readClipboardImage,
  saveImageDataUrl,
} from '../lib/imageStore';
import { KeywordInlineInput, KeywordTextarea } from './KeywordHighlightedInput';
import { ImageEditorModal } from './ImageEditorModal';
import { HandwritingPad } from './HandwritingPad';

export interface NoteEditorHandle {
  getPageIndex: () => number;
  setPageIndex: (index: number) => void;
  nextPage: () => void;
  prevPage: () => void;
  firstPage: () => void;
  lastPage: () => void;
  addPage: () => void;
  getCursorOffset: () => number | undefined;
  restoreCursorOffset: (offset: number) => void;
  insertSlashTrigger: () => void;
  executeSlashCommand: () => void;
}

interface NoteEditorProps {
  note: StickyNote;
  settings: UserSettings;
  onUpdate: (updater: (prev: StickyNote) => StickyNote) => void;
  onToggleStylusOnly: (next: boolean) => void;
  onCreateNewNote: (noteType?: NoteType) => void;
  onDelete: (noteId: string) => void;
  onOpenExport: (note: StickyNote) => void;
  onOpenNoteKeywords: (note: StickyNote) => void;
  onOpenPreferences: () => void;
  onOpenWindowSwitcher: () => void;
  onLockApp: () => void;
  onToast: (message: string) => void;
  onPopOutSticky?: (note: StickyNote, pageIndex: number) => void;
  compact?: boolean;
  /** Sticky Mode 2.0: hides all toolbars, page tabs, menus, and headers to show only the active note surface */
  stickyFrameless?: boolean;
  initialPageIndex?: number;
  onPageIndexChange?: (pageIndex: number) => void;
  actionRef?: React.MutableRefObject<NoteEditorHandle | null>;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  note,
  settings,
  onUpdate,
  onToggleStylusOnly,
  onCreateNewNote,
  onDelete,
  onOpenExport,
  onOpenNoteKeywords,
  onOpenPreferences,
  onOpenWindowSwitcher,
  onLockApp,
  onToast,
  onPopOutSticky,
  compact = false,
  stickyFrameless = false,
  initialPageIndex = 0,
  onPageIndexChange,
  actionRef,
}) => {
  const theme = PAPER_THEMES[note.paperColor] || PAPER_THEMES.butter;
  const fontOpt = FONT_OPTIONS.find((f) => f.id === note.fontFamily) || FONT_OPTIONS[0];
  const sizeSpec = FONT_SIZE_MAP[note.fontSize] || FONT_SIZE_MAP.md;
  const effectiveRules = getEffectiveKeywordRules(note, settings);

  const [activePageIndex, setActivePageIndexState] = useState<number>(() =>
    Math.max(0, Math.min(initialPageIndex, Math.max(0, note.pages.length - 1)))
  );
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const setActivePageIndex = (next: number | ((prev: number) => number)) => {
    setActivePageIndexState((prev) => {
      const raw = typeof next === 'function' ? next(prev) : next;
      const clamped = Math.max(0, Math.min(raw, Math.max(0, note.pages.length - 1)));
      if (clamped !== prev) {
        onPageIndexChange?.(clamped);
      }
      return clamped;
    });
  };
  const [showStyleDrawer, setShowStyleDrawer] = useState(false);
  const [showThreeDotMenu, setShowThreeDotMenu] = useState(false);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [lightboxImage, setLightboxImage] = useState<{
    pageId: string;
    imageId: string;
    title: string;
    url: string;
  } | null>(null);
  const [editingImage, setEditingImage] = useState<{
    pageId: string;
    imageId: string;
    title: string;
    url: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const prevNoteIdRef = useRef<string>(note.id);
  const titleFocusedRef = useRef<boolean>(false);
  const [localTitle, setLocalTitle] = useState<string>(() =>
    note.isAutoTitle && note.isDraft ? '' : note.title
  );

  // Sync localTitle whenever switching notes or when title changes externally (while not typing)
  useEffect(() => {
    if (!titleFocusedRef.current) {
      setLocalTitle(note.isAutoTitle && note.isDraft ? '' : note.title);
    }
  }, [note.id, note.title, note.isAutoTitle, note.isDraft]);

  // Reset to initialPageIndex (or 0) when switching to a different note; clamp if pages were deleted
  useEffect(() => {
    if (prevNoteIdRef.current !== note.id) {
      prevNoteIdRef.current = note.id;
      titleFocusedRef.current = false;
      setLocalTitle(note.isAutoTitle && note.isDraft ? '' : note.title);
      const clampedInitial = Math.max(
        0,
        Math.min(initialPageIndex, Math.max(0, note.pages.length - 1))
      );
      setActivePageIndexState(clampedInitial);
      setShowThreeDotMenu(false);
      setShowStyleDrawer(false);
    } else if (activePageIndex >= note.pages.length) {
      const clamped = Math.max(0, note.pages.length - 1);
      setActivePageIndexState(clamped);
      onPageIndexChange?.(clamped);
    }
  }, [
    note.id,
    note.pages.length,
    activePageIndex,
    note.title,
    note.isAutoTitle,
    note.isDraft,
    initialPageIndex,
    onPageIndexChange,
  ]);

  // Close three-dot menu on outside click
  useEffect(() => {
    if (!showThreeDotMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowThreeDotMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showThreeDotMenu]);

  // Stable key of image IDs so typing text never re-queries IndexedDB
  const imageIdsKey = note.pages
    .filter((p): p is ImageNotePage => p.kind === 'image')
    .map((p) => p.imageId)
    .join(',');

  // Hydrate all image pages from IndexedDB only when image list changes
  useEffect(() => {
    let active = true;
    const ids = imageIdsKey ? imageIdsKey.split(',') : [];
    if (ids.length === 0) {
      setImageUrls({});
      return;
    }
    const loadImages = async () => {
      const next: Record<string, string> = {};
      for (const imageId of ids) {
        const url = await getImageDataUrl(imageId);
        if (url) next[imageId] = url;
      }
      if (active) setImageUrls(next);
    };
    void loadImages();
    return () => {
      active = false;
    };
  }, [imageIdsKey]);

  const currentPage: NotePage =
    note.pages[activePageIndex] || note.pages[0] || createBlankContentPage('note');

  const updateCurrentContentPage = (updater: (page: ContentNotePage) => ContentNotePage) => {
    if (!currentPage || currentPage.kind !== 'content') return;
    const targetId = currentPage.id;
    onUpdate((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === targetId && p.kind === 'content' ? updater(p) : p
      ),
    }));
  };

  const updateCurrentImagePage = (updater: (page: ImageNotePage) => ImageNotePage) => {
    if (!currentPage || currentPage.kind !== 'image') return;
    const targetId = currentPage.id;
    onUpdate((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === targetId && p.kind === 'image' ? updater(p) : p
      ),
    }));
  };

  // Add a brand-new text/handwriting content page via the always-visible Plus-in-Circle icon
  const handleAddContentPage = () => {
    if (note.pages.length >= MAX_PAGES_PER_NOTE) {
      onToast(`Maximum ${MAX_PAGES_PER_NOTE} pages per note reached.`);
      return;
    }
    const defaultPageType: NoteType =
      settings.defaultInputMode === 'handwriting' ? 'handwriting' : 'note';
    const newPage = createBlankContentPage(defaultPageType);
    const nextIdx = note.pages.length;
    onUpdate((prev) => ({
      ...prev,
      pages: [...prev.pages, newPage],
    }));
    setActivePageIndexState(nextIdx);
    onPageIndexChange?.(nextIdx);
    onToast(`Added Page ${nextIdx + 1}`);
  };

  // Expose imperative navigation, cursor preservation, and slash-command trigger hooks
  useEffect(() => {
    if (!actionRef) return;
    actionRef.current = {
      getPageIndex: () => activePageIndex,
      setPageIndex: (index: number) => {
        const clamped = Math.max(0, Math.min(index, Math.max(0, note.pages.length - 1)));
        setActivePageIndexState(clamped);
        onPageIndexChange?.(clamped);
      },
      nextPage: () => {
        if (note.pages.length <= 1) return;
        const nextIdx = Math.min(note.pages.length - 1, activePageIndex + 1);
        if (nextIdx !== activePageIndex) {
          setActivePageIndexState(nextIdx);
          onPageIndexChange?.(nextIdx);
          if (stickyFrameless) onToast(`Page ${nextIdx + 1} of ${note.pages.length}`);
        }
      },
      prevPage: () => {
        if (note.pages.length <= 1) return;
        const prevIdx = Math.max(0, activePageIndex - 1);
        if (prevIdx !== activePageIndex) {
          setActivePageIndexState(prevIdx);
          onPageIndexChange?.(prevIdx);
          if (stickyFrameless) onToast(`Page ${prevIdx + 1} of ${note.pages.length}`);
        }
      },
      firstPage: () => {
        if (activePageIndex !== 0) {
          setActivePageIndexState(0);
          onPageIndexChange?.(0);
          if (stickyFrameless) onToast(`Page 1 of ${note.pages.length}`);
        }
      },
      lastPage: () => {
        const lastIdx = Math.max(0, note.pages.length - 1);
        if (activePageIndex !== lastIdx) {
          setActivePageIndexState(lastIdx);
          onPageIndexChange?.(lastIdx);
          if (stickyFrameless) onToast(`Page ${lastIdx + 1} of ${note.pages.length}`);
        }
      },
      addPage: () => {
        handleAddContentPage();
      },
      getCursorOffset: () => {
        const el = bodyTextareaRef.current;
        if (!el) return undefined;
        return typeof el.selectionStart === 'number' ? el.selectionStart : undefined;
      },
      restoreCursorOffset: (offset: number) => {
        requestAnimationFrame(() => {
          const el = bodyTextareaRef.current;
          if (!el) return;
          el.focus();
          const clamped = Math.max(0, Math.min(offset, el.value.length));
          el.setSelectionRange(clamped, clamped);
        });
      },
      insertSlashTrigger: () => {
        if (currentPage.kind !== 'content' || currentPage.noteType !== 'note') {
          onToast('Switch to a text note page to insert a "/" slash command.');
          return;
        }
        const el = bodyTextareaRef.current;
        const currentText = currentPage.body;
        const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : currentText.length;
        const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : start;
        const needsLeadingSpace = start > 0 && !/[\s\n]/.test(currentText[start - 1]);
        const insertion = needsLeadingSpace ? ' /' : '/';
        const nextBody = currentText.slice(0, start) + insertion + currentText.slice(end);
        updateCurrentContentPage((prev) => ({ ...prev, body: nextBody }));
        requestAnimationFrame(() => {
          const target = bodyTextareaRef.current;
          if (target) {
            target.focus();
            const caret = start + insertion.length;
            target.setSelectionRange(caret, caret);
          }
        });
      },
      executeSlashCommand: () => {
        if (currentPage.kind !== 'content' || currentPage.noteType !== 'note') {
          onToast('No slash command found on this page.');
          return;
        }
        const el = bodyTextareaRef.current;
        const text = currentPage.body;
        const cursor = el && typeof el.selectionStart === 'number' ? el.selectionStart : text.length;
        const lineStart = text.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
        const nextNl = text.indexOf('\n', cursor);
        const lineEnd = nextNl === -1 ? text.length : nextNl;
        const activeLine = text.slice(lineStart, lineEnd).trim();
        const match = activeLine.match(/^\/([a-zA-Z0-9_-]+)(?:\s+(.*))?$/);
        if (!match) {
          onToast('Place the cursor on a valid "/command" line to execute.');
          return;
        }
        const evt = new CustomEvent('nexus:execute-slash-command', {
          cancelable: true,
          detail: {
            noteId: note.id,
            pageId: currentPage.id,
            raw: activeLine,
            command: match[1],
            args: (match[2] || '').trim(),
          },
        });
        const handled = !window.dispatchEvent(evt);
        if (!handled) {
          onToast(`Slash command "/${match[1]}" dispatched.`);
        }
      },
    };
    return () => {
      if (actionRef) actionRef.current = null;
    };
  });

  // Attach a pasted image strictly onto its own brand-new Image Page (never mixed with text)
  const attachImageAsNewPage = async (blob: Blob, fallbackName?: string) => {
    if (note.pages.length >= MAX_PAGES_PER_NOTE) {
      onToast(`Maximum ${MAX_PAGES_PER_NOTE} pages per note reached.`);
      return;
    }
    try {
      const { meta, dataUrl } = await processImageBlob(blob, fallbackName || 'Clipboard Image');
      setImageUrls((prev) => ({ ...prev, [meta.id]: dataUrl }));

      const nextPageIdx = note.pages.length;
      const newPageId = createId('pg');
      const assignedNum = Math.max(1, note.nextImageNumber || 1);
      const createdAt = Date.now();
      onUpdate((prev) => {
        const num = Math.max(1, prev.nextImageNumber || 1);
        const imagePage: ImageNotePage = {
          id: newPageId,
          kind: 'image',
          imageId: meta.id,
          title: `Image ${num}`,
          isAutoTitle: true,
          imageNumber: num,
          width: meta.width,
          height: meta.height,
          createdAt,
        };
        return {
          ...prev,
          pages: [...prev.pages, imagePage],
          nextImageNumber: num + 1,
        };
      });
      setActivePageIndex(nextPageIdx);
      onToast(`Added new page: Image ${assignedNum}`);
    } catch {
      onToast('Could not read that image format.');
    }
  };

  const handlePasteEvent = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          e.stopPropagation();
          void attachImageAsNewPage(blob, blob.name || 'Clipboard Image');
          return;
        }
      }
    }
  };

  const handleClipboardButtonClick = async () => {
    try {
      const result = await readClipboardImage();
      if (result) {
        if (note.pages.length >= MAX_PAGES_PER_NOTE) {
          onToast(`Maximum ${MAX_PAGES_PER_NOTE} pages per note reached.`);
          return;
        }
        setImageUrls((prev) => ({ ...prev, [result.meta.id]: result.dataUrl }));
        const nextPageIdx = note.pages.length;
        const newPageId = createId('pg');
        const assignedNum = Math.max(1, note.nextImageNumber || 1);
        const createdAt = Date.now();
        onUpdate((prev) => {
          const num = Math.max(1, prev.nextImageNumber || 1);
          const imagePage: ImageNotePage = {
            id: newPageId,
            kind: 'image',
            imageId: result.meta.id,
            title: `Image ${num}`,
            isAutoTitle: true,
            imageNumber: num,
            width: result.meta.width,
            height: result.meta.height,
            createdAt,
          };
          return {
            ...prev,
            pages: [...prev.pages, imagePage],
            nextImageNumber: num + 1,
          };
        });
        setActivePageIndex(nextPageIdx);
        onToast(`Pasted image onto new page (Image ${assignedNum}).`);
        return;
      }
      onToast('No image in clipboard — pick an image or press Ctrl/⌘+V.');
      fileInputRef.current?.click();
    } catch {
      onToast('Press Ctrl/⌘+V to paste directly, or choose an image file.');
      fileInputRef.current?.click();
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void attachImageAsNewPage(file, file.name);
    }
    e.target.value = '';
  };

  const handleDeletePage = (pageIndex: number) => {
    if (note.pages.length <= 1) return;
    const target = note.pages[pageIndex];
    if (target.kind === 'image') {
      void deleteImageDataUrl(target.imageId);
    }
    onUpdate((prev) => ({
      ...prev,
      pages: prev.pages.filter((_, i) => i !== pageIndex),
    }));
    setActivePageIndex((prevIdx) =>
      prevIdx >= pageIndex ? Math.max(0, prevIdx - 1) : prevIdx
    );
    onToast('Page removed.');
  };

  const handleNoteTitleChange = (val: string) => {
    const sliced = val.slice(0, 140);
    setLocalTitle(sliced);
    if (sliced.trim().length === 0) {
      // While focused on a saved note, keep the field empty so the user can type a new title
      // without "INOTE N" immediately snapping back into the input. Restoration happens on blur.
      if (note.isDraft) {
        onUpdate((prev) => ({ ...prev, title: '', isAutoTitle: true }));
      }
      return;
    }
    onUpdate((prev) => ({ ...prev, title: sliced, isAutoTitle: false }));
  };

  const handleNoteTitleBlur = () => {
    titleFocusedRef.current = false;
    const trimmed = localTitle.trim();
    if (trimmed.length === 0) {
      if (note.isDraft) {
        setLocalTitle('');
        return;
      }
      onUpdate((prev) => ({ ...prev, title: '', isAutoTitle: true }));
      return;
    }
    if (trimmed !== localTitle) {
      setLocalTitle(trimmed);
      onUpdate((prev) => ({ ...prev, title: trimmed, isAutoTitle: false }));
    }
  };

  const handleImagePageTitleChange = (val: string) => {
    if (currentPage.kind !== 'image') return;
    const trimmed = val.trim();
    updateCurrentImagePage((p) => {
      if (trimmed.length === 0) {
        return {
          ...p,
          title: `Image ${p.imageNumber}`,
          isAutoTitle: true,
        };
      }
      return {
        ...p,
        title: val.slice(0, 120),
        isAutoTitle: false,
      };
    });
  };

  const switchPageNoteType = (nextType: NoteType) => {
    updateCurrentContentPage((prev) => {
      const updated = { ...prev, noteType: nextType };
      if (nextType === 'list' && prev.listItems.length === 0) {
        updated.listItems = [{ id: createId('li'), text: '' }];
      }
      if (nextType === 'todo' && prev.todoItems.length === 0) {
        updated.todoItems = [{ id: createId('td'), text: '', done: false }];
      }
      if (nextType === 'table') {
        updated.hasTable = true;
        if (prev.tableHeaders.length === 0) {
          updated.tableHeaders = ['Column 1', 'Column 2', 'Column 3'];
        }
        if (prev.tableRows.length === 0) {
          updated.tableRows = [
            { id: createId('row'), cells: new Array(updated.tableHeaders.length).fill('') },
            { id: createId('row'), cells: new Array(updated.tableHeaders.length).fill('') },
          ];
        }
      }
      return updated;
    });
  };

  // List helpers
  const addListItem = (afterIndex?: number) => {
    if (currentPage.kind !== 'content' || currentPage.listItems.length >= MAX_LIST_ITEMS) return;
    updateCurrentContentPage((prev) => {
      const next = [...prev.listItems];
      const item = { id: createId('li'), text: '' };
      if (typeof afterIndex === 'number') next.splice(afterIndex + 1, 0, item);
      else next.push(item);
      return { ...prev, listItems: next };
    });
  };

  const updateListItem = (id: string, text: string) => {
    updateCurrentContentPage((prev) => ({
      ...prev,
      listItems: prev.listItems.map((item) => (item.id === id ? { ...item, text } : item)),
    }));
  };

  const removeListItem = (id: string) => {
    updateCurrentContentPage((prev) => ({
      ...prev,
      listItems: prev.listItems.filter((item) => item.id !== id),
    }));
  };

  // To-Do helpers
  const addTodoItem = (afterIndex?: number) => {
    if (currentPage.kind !== 'content' || currentPage.todoItems.length >= MAX_LIST_ITEMS) return;
    updateCurrentContentPage((prev) => {
      const next = [...prev.todoItems];
      const item = { id: createId('td'), text: '', done: false };
      if (typeof afterIndex === 'number') next.splice(afterIndex + 1, 0, item);
      else next.push(item);
      return { ...prev, todoItems: next };
    });
  };

  const toggleTodoItem = (id: string) => {
    updateCurrentContentPage((prev) => ({
      ...prev,
      todoItems: prev.todoItems.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      ),
    }));
  };

  const updateTodoItem = (id: string, text: string) => {
    updateCurrentContentPage((prev) => ({
      ...prev,
      todoItems: prev.todoItems.map((item) => (item.id === id ? { ...item, text } : item)),
    }));
  };

  const removeTodoItem = (id: string) => {
    updateCurrentContentPage((prev) => ({
      ...prev,
      todoItems: prev.todoItems.filter((item) => item.id !== id),
    }));
  };

  // Table helpers (max 3 cols x 10 rows)
  const enableTable = () => {
    updateCurrentContentPage((prev) => {
      if (prev.hasTable) return { ...prev, hasTable: false };
      const headers =
        prev.tableHeaders.length > 0
          ? prev.tableHeaders.slice(0, MAX_TABLE_COLS)
          : ['Column 1', 'Column 2'];
      const rows =
        prev.tableRows.length > 0
          ? prev.tableRows.slice(0, MAX_TABLE_ROWS)
          : [
              { id: createId('row'), cells: new Array(headers.length).fill('') },
              { id: createId('row'), cells: new Array(headers.length).fill('') },
            ];
      return { ...prev, hasTable: true, tableHeaders: headers, tableRows: rows };
    });
  };

  const addTableColumn = () => {
    if (currentPage.kind !== 'content' || currentPage.tableHeaders.length >= MAX_TABLE_COLS) return;
    updateCurrentContentPage((prev) => {
      if (prev.tableHeaders.length >= MAX_TABLE_COLS) return prev;
      const nextHeaders = [...prev.tableHeaders, `Column ${prev.tableHeaders.length + 1}`];
      const nextRows = prev.tableRows.map((row) => ({
        ...row,
        cells: [...row.cells, ''].slice(0, MAX_TABLE_COLS),
      }));
      return { ...prev, tableHeaders: nextHeaders, tableRows: nextRows };
    });
  };

  const removeTableColumn = (colIndex: number) => {
    if (currentPage.kind !== 'content' || currentPage.tableHeaders.length <= 1) return;
    updateCurrentContentPage((prev) => {
      if (prev.tableHeaders.length <= 1) return prev;
      const nextHeaders = prev.tableHeaders.filter((_, i) => i !== colIndex);
      const nextRows = prev.tableRows.map((row) => ({
        ...row,
        cells: row.cells.filter((_, i) => i !== colIndex),
      }));
      return { ...prev, tableHeaders: nextHeaders, tableRows: nextRows };
    });
  };

  const addTableRow = () => {
    if (currentPage.kind !== 'content' || currentPage.tableRows.length >= MAX_TABLE_ROWS) return;
    updateCurrentContentPage((prev) => {
      if (prev.tableRows.length >= MAX_TABLE_ROWS) return prev;
      return {
        ...prev,
        tableRows: [
          ...prev.tableRows,
          { id: createId('row'), cells: new Array(prev.tableHeaders.length).fill('') },
        ],
      };
    });
  };

  const removeTableRow = (rowId: string) => {
    updateCurrentContentPage((prev) => ({
      ...prev,
      tableRows: prev.tableRows.filter((r) => r.id !== rowId),
    }));
  };

  const updateTableHeader = (colIndex: number, value: string) => {
    updateCurrentContentPage((prev) => {
      const next = [...prev.tableHeaders];
      next[colIndex] = value.slice(0, 120);
      return { ...prev, tableHeaders: next };
    });
  };

  const updateTableCell = (rowId: string, colIndex: number, value: string) => {
    updateCurrentContentPage((prev) => ({
      ...prev,
      tableRows: prev.tableRows.map((row) => {
        if (row.id !== rowId) return row;
        const cells = [...row.cells];
        cells[colIndex] = value.slice(0, 300);
        return { ...row, cells };
      }),
    }));
  };

  const placeholderNoteTitle = note.isDraft
    ? `Title (blank saves as NeXus ${Math.min(1000, settings.nextUntitledNumber)})`
    : `NeXus ${note.autoTitleNumber || Math.min(1000, settings.nextUntitledNumber)}`;

  const getPageTabLabel = (page: NotePage, index: number) => {
    if (page.kind === 'image') {
      return page.title.trim() || `Image ${page.imageNumber}`;
    }
    return `Page ${index + 1}`;
  };

  const doneCount =
    currentPage.kind === 'content'
      ? currentPage.todoItems.filter((t) => t.done && t.text.trim().length > 0).length
      : 0;
  const totalTodoCount =
    currentPage.kind === 'content'
      ? currentPage.todoItems.filter((t) => t.text.trim().length > 0).length
      : 0;

  return (
    <div
      onPaste={handlePasteEvent}
      className="flex flex-col h-full w-full overflow-hidden transition-colors duration-150 relative"
      style={{
        backgroundColor: theme.bg,
        color: theme.text,
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* === NOTE TOP CORNER BAR (Hidden completely in Sticky Mode 2.0) === */}
      {!stickyFrameless && (
      <div
        className={`flex items-center justify-between gap-2 border-b shrink-0 ${
          compact ? 'px-2.5 py-2' : 'px-4 py-2.5'
        }`}
        style={{
          backgroundColor: theme.headerBg,
          borderColor: theme.border,
        }}
      >
        {/* TOP-LEFT CORNER: Always-Visible Plus-in-Circle Add Page Icon */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleAddContentPage}
            title="Add new page to this note"
            aria-label="Add new page"
            className={`inline-flex items-center justify-center w-10 h-10 rounded-full transition-colors shrink-0 ${
              theme.isDark ? 'hover:bg-white/15' : 'hover:bg-black/10'
            }`}
          >
            <PlusCircle className="w-6 h-6 text-amber-600 stroke-[2]" />
          </button>

          <button
            type="button"
            onClick={handleClipboardButtonClick}
            title="Paste image from clipboard onto a new image page (or Ctrl/⌘+V)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors min-h-[36px] whitespace-nowrap shrink-0 ${
              theme.isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'
            }`}
          >
            <ClipboardPaste className="w-4 h-4" />
            {!compact && <span className="hidden sm:inline">Paste Image</span>}
          </button>
        </div>

        {/* CENTER: Content Format Tabs (only when on a Content Page) or Image Page Indicator */}
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="flex items-center overflow-x-auto min-w-0">
            {currentPage.kind === 'content' ? (
              <div
                className="inline-flex items-center p-0.5 rounded-lg border shrink-0"
                style={{
                  backgroundColor: theme.isDark
                    ? 'rgba(255,255,255,0.06)'
                    : 'rgba(255,255,255,0.55)',
                  borderColor: theme.border,
                }}
                role="tablist"
                aria-label="Page format"
              >
                {(
                  [
                    { id: 'note', label: 'Note', icon: FileText },
                    { id: 'handwriting', label: 'Handwrite', icon: PencilLine },
                    { id: 'list', label: 'List', icon: List },
                    { id: 'todo', label: 'To-Do', icon: CheckSquare },
                    { id: 'table', label: 'Table', icon: Table2 },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = currentPage.noteType === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchPageNoteType(id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 min-h-[34px] ${
                        active
                          ? theme.isDark
                            ? 'bg-neutral-100 text-neutral-900 shadow-xs'
                            : 'bg-neutral-900 text-white shadow-xs'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className={compact ? 'hidden sm:inline' : ''}>{label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 opacity-80 whitespace-nowrap">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Image Page</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowStyleDrawer((v) => !v)}
            title="Font & Paper Color"
            aria-label="Font and Paper Color"
            className={`inline-flex items-center justify-center w-9 h-9 rounded-lg transition-colors shrink-0 ${
              showStyleDrawer
                ? theme.isDark
                  ? 'bg-white/15'
                  : 'bg-black/10'
                : theme.isDark
                  ? 'hover:bg-white/10'
                  : 'hover:bg-black/5'
            }`}
          >
            <Palette className="w-4 h-4" />
          </button>
        </div>

        {/* OPPOSITE TOP-RIGHT CORNER: Three-Dot Menu (New Note, Settings, Preferences, Export, Lock) */}
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setShowThreeDotMenu((v) => !v)}
            aria-label="Note menu"
            aria-expanded={showThreeDotMenu}
            title="Menu (New Note, Settings, Preferences)"
            className={`inline-flex items-center justify-center w-10 h-10 rounded-full transition-colors ${
              showThreeDotMenu
                ? theme.isDark
                  ? 'bg-white/15'
                  : 'bg-black/10'
                : theme.isDark
                  ? 'hover:bg-white/10'
                  : 'hover:bg-black/5'
            }`}
          >
            <MoreVertical className="w-5 h-5" />
          </button>

          {showThreeDotMenu && (
            <div className="absolute right-0 mt-1.5 w-60 rounded-2xl bg-white text-neutral-900 shadow-xl border border-neutral-200 overflow-hidden z-[90] py-1.5">
              {/* Prominent plain button that simply says "New Note" */}
              <div className="px-2.5 pt-1 pb-2 border-b border-neutral-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowThreeDotMenu(false);
                    onCreateNewNote();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors text-center"
                >
                  New Note
                </button>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowThreeDotMenu(false);
                    onOpenNoteKeywords(note);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-neutral-800 hover:bg-neutral-50 transition-colors text-left"
                >
                  <Sparkles className="w-4 h-4 text-neutral-500" />
                  <span>Keyword Colors</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowThreeDotMenu(false);
                    onOpenPreferences();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-neutral-800 hover:bg-neutral-50 transition-colors text-left"
                >
                  <SlidersHorizontal className="w-4 h-4 text-neutral-500" />
                  <span>Settings &amp; Preferences</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowThreeDotMenu(false);
                    onOpenExport(note);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-neutral-800 hover:bg-neutral-50 transition-colors text-left"
                >
                  <Share className="w-4 h-4 text-neutral-500" />
                  <span>Export &amp; Share</span>
                </button>

                {onPopOutSticky && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowThreeDotMenu(false);
                      onPopOutSticky(note, activePageIndex);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-neutral-800 hover:bg-neutral-50 transition-colors text-left"
                  >
                    <PictureInPicture2 className="w-4 h-4 text-neutral-500" />
                    <span>Open in Sticky Mode</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowThreeDotMenu(false);
                    onOpenWindowSwitcher();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-neutral-800 hover:bg-neutral-50 transition-colors text-left"
                >
                  <Layers className="w-4 h-4 text-neutral-500" />
                  <span>Open Windows</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowThreeDotMenu(false);
                    onUpdate((prev) => ({ ...prev, pinned: !prev.pinned }));
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-neutral-800 hover:bg-neutral-50 transition-colors text-left"
                >
                  <Pin className={`w-4 h-4 ${note.pinned ? 'text-amber-600' : 'text-neutral-500'}`} />
                  <span>{note.pinned ? 'Unpin Note' : 'Pin Note to Top'}</span>
                </button>
              </div>

              <div className="border-t border-neutral-100 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowThreeDotMenu(false);
                    onLockApp();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-neutral-700 hover:bg-neutral-50 transition-colors text-left"
                >
                  <Lock className="w-4 h-4 text-neutral-500" />
                  <span>
                    {settings.biometricUnlockEnabled || settings.pinLockEnabled
                      ? 'Lock NeXus Now'
                      : 'App Lock (Settings)'}
                  </span>
                </button>

                {!note.isDraft && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowThreeDotMenu(false);
                      onDelete(note.id);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors text-left"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete Note</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Expandable Font & Paper Color Bar (Hidden in Sticky Mode 2.0) */}
      {!stickyFrameless && showStyleDrawer && (
        <div
          className={`border-b shrink-0 flex flex-wrap items-center gap-4 ${
            compact ? 'px-3 py-2.5' : 'px-5 py-3'
          }`}
          style={{
            backgroundColor: theme.isDark ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.45)',
            borderColor: theme.border,
          }}
        >
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium" style={{ color: theme.mutedText }}>
              Paper
            </span>
            <div className="flex items-center gap-1.5">
              {(Object.keys(PAPER_THEMES) as PaperColorId[]).map((colorId) => {
                const p = PAPER_THEMES[colorId];
                const selected = note.paperColor === colorId;
                return (
                  <button
                    key={colorId}
                    type="button"
                    title={p.label}
                    aria-label={`Paper color: ${p.label}`}
                    onClick={() => onUpdate((prev) => ({ ...prev, paperColor: colorId }))}
                    className={`w-7 h-7 rounded-full border transition-transform flex items-center justify-center ${
                      selected ? 'scale-110 ring-2 ring-amber-600 ring-offset-1' : 'hover:scale-105'
                    }`}
                    style={{
                      backgroundColor: p.swatch,
                      borderColor: p.isDark ? '#525866' : 'rgba(0,0,0,0.18)',
                    }}
                  >
                    {selected && (
                      <Check
                        className="w-3.5 h-3.5"
                        style={{ color: p.isDark ? '#FFFFFF' : '#171717' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Type className="w-3.5 h-3.5 shrink-0" style={{ color: theme.mutedText }} />
            <select
              aria-label="Note font"
              value={note.fontFamily}
              onChange={(e) =>
                onUpdate((prev) => ({
                  ...prev,
                  fontFamily: e.target.value as FontFamilyId,
                }))
              }
              className="text-xs font-medium rounded-lg px-2.5 py-1.5 border focus:outline-none focus:ring-2 focus:ring-amber-500 min-h-[34px]"
              style={{
                backgroundColor: theme.isDark ? '#1B1E23' : '#FFFFFF',
                color: theme.text,
                borderColor: theme.border,
              }}
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            {(['sm', 'md', 'lg', 'xl'] as FontSizeId[]).map((sz) => {
              const active = note.fontSize === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onUpdate((prev) => ({ ...prev, fontSize: sz }))}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors min-h-[32px] ${
                    active
                      ? theme.isDark
                        ? 'bg-neutral-100 text-neutral-900'
                        : 'bg-neutral-900 text-white'
                      : theme.isDark
                        ? 'hover:bg-white/10'
                        : 'hover:bg-black/5'
                  }`}
                >
                  {sz.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* === MULTI-PAGE NAVIGATION BAR (Hidden in Sticky Mode 2.0) === */}
      {!stickyFrameless && (
      <div
        className={`flex items-center justify-between gap-2 border-b shrink-0 ${
          compact ? 'px-3 py-1.5' : 'px-5 py-2'
        }`}
        style={{
          backgroundColor: theme.isDark ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.38)',
          borderColor: theme.border,
        }}
      >
        <div className="flex items-center gap-1 overflow-x-auto min-w-0 py-0.5">
          {note.pages.map((pg, idx) => {
            const active = idx === activePageIndex;
            const label = getPageTabLabel(pg, idx);
            return (
              <div
                key={pg.id}
                className={`inline-flex items-center gap-1 rounded-lg text-xs font-medium transition-colors shrink-0 ${
                  active
                    ? theme.isDark
                      ? 'bg-neutral-100 text-neutral-900'
                      : 'bg-neutral-900 text-white'
                    : theme.isDark
                      ? 'hover:bg-white/10 opacity-75'
                      : 'hover:bg-black/5 opacity-75'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActivePageIndex(idx)}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-2 py-1.5 max-w-[130px] whitespace-nowrap"
                >
                  {pg.kind === 'image' ? (
                    <ImageIcon className="w-3 h-3 shrink-0" />
                  ) : pg.noteType === 'handwriting' ? (
                    <PencilLine className="w-3 h-3 shrink-0" />
                  ) : (
                    <FileText className="w-3 h-3 shrink-0" />
                  )}
                  <span className="truncate">{label}</span>
                </button>
                {note.pages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeletePage(idx)}
                    title={`Delete ${label}`}
                    aria-label={`Delete ${label}`}
                    className="pr-1.5 py-1 opacity-60 hover:opacity-100"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Prev / Next Page Arrows & Page Counter */}
        <div
          className="flex items-center gap-1 text-xs font-mono tabular-nums shrink-0"
          style={{ color: theme.mutedText }}
        >
          <button
            type="button"
            disabled={activePageIndex === 0}
            onClick={() => setActivePageIndex((i) => Math.max(0, i - 1))}
            aria-label="Previous page"
            className="p-1 rounded-md hover:bg-black/5 disabled:opacity-30"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span>
            {activePageIndex + 1}/{note.pages.length}
          </span>
          <button
            type="button"
            disabled={activePageIndex >= note.pages.length - 1}
            onClick={() => setActivePageIndex((i) => Math.min(note.pages.length - 1, i + 1))}
            aria-label="Next page"
            className="p-1 rounded-md hover:bg-black/5 disabled:opacity-30"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
      )}

      {/* === MAIN SCROLLABLE PAPER BODY === */}
      <div
        className={`flex-1 overflow-y-auto ${
          stickyFrameless
            ? 'p-3.5'
            : compact
              ? 'p-4'
              : 'px-6 sm:px-9 py-6'
        }`}
      >
        {/* Note Title Header & Quiet Metadata Line (Hidden in Sticky Mode 2.0 so ONLY the note editing surface appears) */}
        {!stickyFrameless && (
          <>
            <input
              type="text"
              value={localTitle}
              onFocus={() => {
                titleFocusedRef.current = true;
              }}
              onBlur={handleNoteTitleBlur}
              onChange={(e) => handleNoteTitleChange(e.target.value)}
              placeholder={placeholderNoteTitle}
              maxLength={140}
              aria-label="Note title"
              className={`w-full bg-transparent font-bold tracking-tight focus:outline-none ${fontOpt.className} ${
                compact ? 'text-xl' : 'text-2xl sm:text-3xl'
              }`}
              style={{ color: theme.text }}
            />

            {/* Quiet Unboxed Metadata Line */}
            <div
              className="mt-1.5 mb-5 flex flex-wrap items-center gap-2 text-xs tabular-nums"
              style={{ color: theme.mutedText }}
            >
              <span>
                {note.isDraft
                  ? 'Unsaved blank draft'
                  : `Auto-saved ${new Date(note.updatedAtMs).toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Page {activePageIndex + 1} of {note.pages.length}
              </span>
              {currentPage.kind === 'content' && currentPage.noteType === 'todo' && totalTodoCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {doneCount}/{totalTodoCount} done
                  </span>
                </>
              )}
              {note.useCustomKeywords && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Per-note keyword colors active</span>
                </>
              )}
            </div>
          </>
        )}

        {/* ============================================================
            PAGE KIND A: IMAGE-ONLY PAGE (Strict separation from text!)
            ============================================================ */}
        {currentPage.kind === 'image' && (
          <div className="flex flex-col gap-4">
            {/* Optional Image Title Input (Hidden in Sticky Mode 2.0 so only the image surface shows) */}
            {!stickyFrameless && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[200px]">
                <label
                  htmlFor={`img-title-${currentPage.id}`}
                  className="block text-[11px] font-medium mb-1"
                  style={{ color: theme.mutedText }}
                >
                  Image Title (optional — defaults to Image {currentPage.imageNumber})
                </label>
                <input
                  id={`img-title-${currentPage.id}`}
                  type="text"
                  value={currentPage.isAutoTitle ? '' : currentPage.title}
                  onChange={(e) => handleImagePageTitleChange(e.target.value)}
                  placeholder={`Image ${currentPage.imageNumber}`}
                  maxLength={120}
                  className={`w-full bg-transparent text-lg font-semibold border-b pb-1 focus:outline-none ${fontOpt.className}`}
                  style={{
                    color: theme.text,
                    borderColor: theme.border,
                  }}
                />
              </div>

              <div className="flex items-center gap-2 pt-3 sm:pt-4">
                {imageUrls[currentPage.imageId] && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingImage({
                          pageId: currentPage.id,
                          imageId: currentPage.imageId,
                          title: currentPage.title,
                          url: imageUrls[currentPage.imageId],
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium transition-colors min-h-[38px]"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>Markup &amp; Crop</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          pageId: currentPage.id,
                          imageId: currentPage.imageId,
                          title: currentPage.title,
                          url: imageUrls[currentPage.imageId],
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors min-h-[38px]"
                      style={{ borderColor: theme.border }}
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Zoom</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            )}

            {/* Dedicated Full-Page Image Canvas */}
            <div
              className="rounded-2xl border overflow-hidden flex items-center justify-center p-4 min-h-[280px] bg-black/5"
              style={{ borderColor: theme.border }}
            >
              {imageUrls[currentPage.imageId] ? (
                <img
                  src={imageUrls[currentPage.imageId]}
                  alt={currentPage.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[55vh] max-w-full object-contain rounded-lg cursor-pointer"
                  onClick={() =>
                    setEditingImage({
                      pageId: currentPage.id,
                      imageId: currentPage.imageId,
                      title: currentPage.title,
                      url: imageUrls[currentPage.imageId],
                    })
                  }
                />
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center opacity-60">
                  <ImageIcon className="w-8 h-8 mb-2" />
                  <span className="text-sm">Loading image...</span>
                </div>
              )}
            </div>

            {!stickyFrameless && (
              <p className="text-xs" style={{ color: theme.mutedText }}>
                Images are kept on their own page separate from text. Tap the image to open red fountain pen markup, eraser, or edge/freehand/geometrical crop — or tap the + circle in the top-left corner to add a text page.
              </p>
            )}
          </div>
        )}

        {/* ============================================================
            PAGE KIND B: CONTENT PAGE (Regular Note / Handwrite / List / To-Do / Table)
            ============================================================ */}
        {currentPage.kind === 'content' && (
          <>
            {/* Regular Note (Keyboard Input) */}
            {currentPage.noteType === 'note' && (
              <div className={stickyFrameless ? 'min-h-full' : 'mb-6'}>
                <KeywordTextarea
                  value={currentPage.body}
                  onChange={(val) => updateCurrentContentPage((prev) => ({ ...prev, body: val }))}
                  rules={effectiveRules}
                  placeholder={
                    stickyFrameless
                      ? 'Write your note...'
                      : 'Start typing your sticky note... Tap Handwrite above to write with your finger or stylus instead of the keyboard.'
                  }
                  fontClassName={fontOpt.className}
                  fontSizePx={sizeSpec.px}
                  lineHeightPx={sizeSpec.leading}
                  textColor={theme.text}
                  mutedColor={theme.mutedText}
                  minHeightPx={stickyFrameless ? 220 : compact ? 170 : 260}
                  externalTextareaRef={bodyTextareaRef}
                />
              </div>
            )}

            {/* Handwriting Canvas (Finger / Stylus Input) */}
            {currentPage.noteType === 'handwriting' && (
              <HandwritingPad
                pageId={currentPage.id}
                strokes={currentPage.handwritingStrokes || []}
                guide={currentPage.handwritingGuide || 'lined'}
                canvasHeight={currentPage.handwritingCanvasHeight || 560}
                theme={theme}
                stylusOnly={Boolean(settings.handwritingStylusOnly)}
                compact={compact}
                onStrokesChange={(nextStrokes) =>
                  updateCurrentContentPage((prev) => ({
                    ...prev,
                    handwritingStrokes: nextStrokes,
                  }))
                }
                onGuideChange={(nextGuide) =>
                  updateCurrentContentPage((prev) => ({
                    ...prev,
                    handwritingGuide: nextGuide,
                  }))
                }
                onCanvasHeightChange={(nextHeight) =>
                  updateCurrentContentPage((prev) => ({
                    ...prev,
                    handwritingCanvasHeight: nextHeight,
                  }))
                }
                onToggleStylusOnly={onToggleStylusOnly}
                onSwitchToKeyboard={() => switchPageNoteType('note')}
              />
            )}

            {/* Bullet / Numbered List */}
            {currentPage.noteType === 'list' && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-3">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateCurrentContentPage((prev) => ({ ...prev, listStyle: 'bullet' }))
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                        currentPage.listStyle === 'bullet'
                          ? theme.isDark
                            ? 'bg-white/15'
                            : 'bg-black/10'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>Bulleted</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateCurrentContentPage((prev) => ({ ...prev, listStyle: 'numbered' }))
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                        currentPage.listStyle === 'numbered'
                          ? theme.isDark
                            ? 'bg-white/15'
                            : 'bg-black/10'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      <span>Numbered</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => addListItem()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg hover:bg-black/5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add item</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {currentPage.listItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className="group flex items-center gap-2.5 min-h-[40px] border-b border-transparent focus-within:border-current/15"
                    >
                      <span
                        className="w-6 text-right text-sm font-mono tabular-nums shrink-0 select-none"
                        style={{ color: theme.mutedText }}
                      >
                        {currentPage.listStyle === 'numbered' ? `${idx + 1}.` : '•'}
                      </span>
                      <KeywordInlineInput
                        value={item.text}
                        onChange={(val) => updateListItem(item.id, val)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addListItem(idx);
                          } else if (
                            e.key === 'Backspace' &&
                            item.text === '' &&
                            currentPage.listItems.length > 1
                          ) {
                            e.preventDefault();
                            removeListItem(item.id);
                          }
                        }}
                        rules={effectiveRules}
                        placeholder="List item..."
                        fontClassName={fontOpt.className}
                        fontSizePx={sizeSpec.px}
                        textColor={theme.text}
                        mutedColor={theme.mutedText}
                        ariaLabel={`List item ${idx + 1}`}
                      />
                      {currentPage.listItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeListItem(item.id)}
                          aria-label="Remove item"
                          className="opacity-40 group-hover:opacity-100 p-1.5 rounded-md hover:bg-black/5 transition-opacity shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* To-Do Checklist */}
            {currentPage.noteType === 'todo' && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-3">
                  <span
                    className="text-xs font-medium tabular-nums"
                    style={{ color: theme.mutedText }}
                  >
                    {doneCount} of {totalTodoCount} completed
                  </span>
                  <div className="flex items-center gap-2">
                    {doneCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateCurrentContentPage((prev) => {
                            const remaining = prev.todoItems.filter((t) => !t.done);
                            return {
                              ...prev,
                              todoItems:
                                remaining.length > 0
                                  ? remaining
                                  : [{ id: createId('td'), text: '', done: false }],
                            };
                          })
                        }
                        className="text-xs font-medium hover:underline"
                        style={{ color: theme.mutedText }}
                      >
                        Clear completed
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => addTodoItem()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg hover:bg-black/5 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add task</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  {currentPage.todoItems.map((item, idx) => (
                    <div key={item.id} className="group flex items-center gap-2 min-h-[44px]">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={item.done}
                        aria-label={item.done ? 'Mark incomplete' : 'Mark complete'}
                        onClick={() => toggleTodoItem(item.id)}
                        className="w-10 h-10 -ml-2 flex items-center justify-center shrink-0 rounded-lg"
                      >
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                            item.done ? 'bg-amber-600 border-amber-600 text-white' : ''
                          }`}
                          style={{
                            borderColor: item.done ? undefined : theme.mutedText,
                          }}
                        >
                          {item.done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                        </span>
                      </button>
                      <KeywordInlineInput
                        value={item.text}
                        onChange={(val) => updateTodoItem(item.id, val)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTodoItem(idx);
                          } else if (
                            e.key === 'Backspace' &&
                            item.text === '' &&
                            currentPage.todoItems.length > 1
                          ) {
                            e.preventDefault();
                            removeTodoItem(item.id);
                          }
                        }}
                        rules={effectiveRules}
                        placeholder="To-do item..."
                        fontClassName={fontOpt.className}
                        fontSizePx={sizeSpec.px}
                        textColor={theme.text}
                        mutedColor={theme.mutedText}
                        strikethrough={item.done}
                        ariaLabel={`To-do task ${idx + 1}`}
                      />
                      {currentPage.todoItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeTodoItem(item.id)}
                          aria-label="Remove task"
                          className="opacity-40 group-hover:opacity-100 p-1.5 rounded-md hover:bg-black/5 transition-opacity shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Small Table (Max 3 Columns x 10 Rows) */}
            {(currentPage.noteType === 'table' || currentPage.hasTable) && (
              <div className="mb-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div
                    className="flex items-center gap-2 text-xs font-mono tabular-nums"
                    style={{ color: theme.mutedText }}
                  >
                    <span className="font-sans font-semibold" style={{ color: theme.text }}>
                      Table
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {currentPage.tableHeaders.length}/{MAX_TABLE_COLS} cols
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {currentPage.tableRows.length}/{MAX_TABLE_ROWS} rows
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={addTableColumn}
                      disabled={currentPage.tableHeaders.length >= MAX_TABLE_COLS}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      style={{ borderColor: theme.tableBorder }}
                    >
                      <Plus className="w-3 h-3" />
                      <span>Column</span>
                    </button>
                    <button
                      type="button"
                      onClick={addTableRow}
                      disabled={currentPage.tableRows.length >= MAX_TABLE_ROWS}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      style={{ borderColor: theme.tableBorder }}
                    >
                      <Plus className="w-3 h-3" />
                      <span>Row</span>
                    </button>
                    {currentPage.noteType !== 'table' && (
                      <button
                        type="button"
                        onClick={enableTable}
                        className="p-1.5 rounded-lg opacity-65 hover:opacity-100"
                        title="Hide table block"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div
                  className="w-full overflow-x-auto rounded-xl border"
                  style={{ borderColor: theme.tableBorder }}
                >
                  <table className="w-full border-collapse table-fixed">
                    <thead>
                      <tr style={{ backgroundColor: theme.tableHeaderBg }}>
                        {currentPage.tableHeaders.map((header, colIdx) => (
                          <th
                            key={colIdx}
                            className="border-b border-r last:border-r-0 px-2.5 py-2 text-left align-middle"
                            style={{ borderColor: theme.tableBorder }}
                          >
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={header}
                                onChange={(e) => updateTableHeader(colIdx, e.target.value)}
                                placeholder={`Col ${colIdx + 1}`}
                                aria-label={`Column ${colIdx + 1} header`}
                                className={`w-full bg-transparent text-xs font-semibold focus:outline-none ${fontOpt.className}`}
                                style={{ color: theme.text }}
                              />
                              {currentPage.tableHeaders.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeTableColumn(colIdx)}
                                  title="Remove column"
                                  className="opacity-40 hover:opacity-100 p-0.5 shrink-0"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </th>
                        ))}
                        <th
                          className="w-9 border-b"
                          style={{ borderColor: theme.tableBorder }}
                          aria-label="Row actions"
                        />
                      </tr>
                    </thead>
                    <tbody>
                      {currentPage.tableRows.map((row, rowIdx) => (
                        <tr
                          key={row.id}
                          className="border-b last:border-b-0"
                          style={{ borderColor: theme.tableBorder }}
                        >
                          {currentPage.tableHeaders.map((_, colIdx) => (
                            <td
                              key={colIdx}
                              className="border-r px-2.5 py-1.5 align-middle"
                              style={{ borderColor: theme.tableBorder }}
                            >
                              <KeywordInlineInput
                                value={row.cells[colIdx] || ''}
                                onChange={(val) => updateTableCell(row.id, colIdx, val)}
                                rules={effectiveRules}
                                placeholder="—"
                                fontClassName={fontOpt.className}
                                fontSizePx={Math.max(13, sizeSpec.px - 2)}
                                textColor={theme.text}
                                mutedColor={theme.mutedText}
                                ariaLabel={`Row ${rowIdx + 1}, Column ${colIdx + 1}`}
                              />
                            </td>
                          ))}
                          <td className="w-9 text-center align-middle">
                            <button
                              type="button"
                              onClick={() => removeTableRow(row.id)}
                              title="Delete row"
                              className="opacity-35 hover:opacity-100 p-1 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Quick-Add Table & Handwriting Input toggle (Hidden in Sticky Mode 2.0) */}
            {!stickyFrameless && currentPage.noteType !== 'table' && (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {currentPage.noteType !== 'handwriting' && (
                  <button
                    type="button"
                    onClick={() => switchPageNoteType('handwriting')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-dashed transition-colors opacity-80 hover:opacity-100 min-h-[36px]"
                    style={{ borderColor: theme.tableBorder, color: theme.mutedText }}
                  >
                    <PencilLine className="w-3.5 h-3.5" />
                    <span>
                      {(currentPage.handwritingStrokes?.length || 0) > 0
                        ? `Open handwriting (${currentPage.handwritingStrokes.length} strokes)`
                        : 'Write with finger or stylus'}
                    </span>
                  </button>
                )}
                {!currentPage.hasTable && (
                  <button
                    type="button"
                    onClick={enableTable}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-dashed transition-colors opacity-75 hover:opacity-100 min-h-[36px]"
                    style={{ borderColor: theme.tableBorder, color: theme.mutedText }}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Attach small table (max 3×10)</span>
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Lightbox Modal for Zooming Image Page */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[88vh] flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="self-end mb-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = lightboxImage;
                  setLightboxImage(null);
                  setEditingImage(target);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-500"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>Markup &amp; Crop</span>
              </button>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/15 text-white text-xs font-medium hover:bg-white/25"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title}
              referrerPolicy="no-referrer"
              className="max-h-[80vh] max-w-full rounded-xl shadow-2xl object-contain"
            />
          </div>
        </div>
      )}

      {/* Image Markup (Red Fountain Pen / Eraser) & 3-Mode Crop Editor */}
      {editingImage && (
        <ImageEditorModal
          imageName={editingImage.title}
          initialDataUrl={editingImage.url}
          onClose={() => setEditingImage(null)}
          onSave={async (nextDataUrl, width, height) => {
            const { pageId, imageId } = editingImage;
            await saveImageDataUrl(imageId, nextDataUrl);
            setImageUrls((prev) => ({ ...prev, [imageId]: nextDataUrl }));
            onUpdate((prev) => ({
              ...prev,
              pages: prev.pages.map((p) =>
                p.id === pageId && p.kind === 'image' ? { ...p, width, height } : p
              ),
            }));
            setEditingImage(null);
            onToast('Image changes saved.');
          }}
        />
      )}
    </div>
  );
};
