import { createId, type ImageMeta } from '../types/notes';

const DB_NAME = 'inotes_media_db';
const STORE_NAME = 'images';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openMediaDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export async function saveImageDataUrl(id: string, dataUrl: string): Promise<void> {
  const db = await openMediaDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ id, dataUrl });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getImageDataUrl(id: string): Promise<string | null> {
  try {
    const db = await openMediaDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result?.dataUrl ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteImageDataUrl(id: string): Promise<void> {
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup failures
  }
}

export async function processImageBlob(
  blob: Blob,
  name = 'Clipboard Image'
): Promise<{ meta: ImageMeta; dataUrl: string }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image data'));
    reader.readAsDataURL(blob);
  });

  // Load into an Image element to measure dimensions, resize large photos,
  // and normalize WebP/GIF/BMP into PDF-compatible PNG/JPEG
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image format'));
    el.src = rawDataUrl;
  });

  const maxSide = 1400;
  let width = img.naturalWidth || 400;
  let height = img.naturalHeight || 300;
  const isNativePdfFormat =
    rawDataUrl.startsWith('data:image/png;') || rawDataUrl.startsWith('data:image/jpeg;');
  const needsResize = width > maxSide || height > maxSide;
  let finalDataUrl = rawDataUrl;

  if (needsResize || !isNativePdfFormat) {
    if (needsResize) {
      const scale = maxSide / Math.max(width, height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, width, height);
      const keepPng =
        blob.type === 'image/png' || blob.type === 'image/webp' || blob.type === 'image/gif';
      finalDataUrl = keepPng
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', 0.86);
    }
  }

  const id = createId('img');
  await saveImageDataUrl(id, finalDataUrl);

  return {
    meta: {
      id,
      name,
      width,
      height,
      createdAt: Date.now(),
    },
    dataUrl: finalDataUrl,
  };
}

/**
 * Attempts to read an image directly from the system clipboard via the Async Clipboard API.
 */
export async function readClipboardImage(): Promise<{ meta: ImageMeta; dataUrl: string } | null> {
  if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
    return null;
  }
  const items = await navigator.clipboard.read();
  for (const item of items) {
    const imageType = item.types.find((type) => type.startsWith('image/'));
    if (imageType) {
      const blob = await item.getType(imageType);
      const ext = imageType.split('/')[1] || 'png';
      return processImageBlob(blob, `Clipboard.${ext}`);
    }
  }
  return null;
}
