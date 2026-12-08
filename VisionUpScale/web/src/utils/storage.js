/**
 * Local IndexedDB Persistence Store for VisionUpscale
 * ====================================================
 * Stores genuine user upscaling runs, metrics, and thumbnails locally in the
 * browser's IndexedDB so Dashboard, Gallery, History, and Analytics reflect
 * actual recorded runs with zero mock data.
 */

const DB_NAME = 'visionupscale_db';
const DB_VERSION = 1;
const STORE_ENHANCEMENTS = 'enhancements';
const SETTINGS_KEY = 'visionupscale_settings';

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_ENHANCEMENTS)) {
        const store = db.createObjectStore(STORE_ENHANCEMENTS, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveEnhancementRecord(record) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ENHANCEMENTS, 'readwrite');
    const store = tx.objectStore(STORE_ENHANCEMENTS);
    const entry = {
      id: record.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: record.createdAt || new Date().toISOString(),
      ...record,
    };
    const req = store.put(entry);
    req.onsuccess = () => resolve(entry);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllEnhancements() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ENHANCEMENTS, 'readonly');
    const store = tx.objectStore(STORE_ENHANCEMENTS);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result || []).sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteEnhancementRecord(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ENHANCEMENTS, 'readwrite');
    const store = tx.objectStore(STORE_ENHANCEMENTS);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllEnhancements() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ENHANCEMENTS, 'readwrite');
    const store = tx.objectStore(STORE_ENHANCEMENTS);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function computeDashboardStats() {
  const items = await getAllEnhancements();
  if (items.length === 0) {
    return {
      totalImages: 0,
      esrganCount: 0,
      classicalCount: 0,
      avgTimeSec: 0,
      totalOutputBytes: 0,
      avgPsnrY: null,
      avgSsimY: null,
      recent: [],
    };
  }

  let totalTimeMs = 0;
  let totalOutputBytes = 0;
  let esrganCount = 0;
  let psnrSum = 0;
  let ssimSum = 0;
  let metricCount = 0;

  for (const item of items) {
    totalTimeMs += item.processingTimeMs || 0;
    totalOutputBytes += item.outputSizeBytes || 0;
    if ((item.method || '').toLowerCase().includes('esrgan')) {
      esrganCount++;
    }
    if (item.metrics && typeof item.metrics.psnrY === 'number') {
      psnrSum += item.metrics.psnrY;
      ssimSum += item.metrics.ssimY;
      metricCount++;
    }
  }

  return {
    totalImages: items.length,
    esrganCount,
    classicalCount: items.length - esrganCount,
    avgTimeSec: Number((totalTimeMs / items.length / 1000).toFixed(2)),
    totalOutputBytes,
    avgPsnrY: metricCount > 0 ? Number((psnrSum / metricCount).toFixed(2)) : null,
    avgSsimY: metricCount > 0 ? Number((ssimSum / metricCount).toFixed(4)) : null,
    recent: items.slice(0, 5),
  };
}

export function loadAppSettings() {
  const defaults = {
    theme: localStorage.getItem('theme') || 'dark',
    defaultFormat: 'png',
    defaultMethod: 'esrgan',
    autoSaveHistory: true,
    tileSize: 96,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveAppSettings(next) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  if (next.theme) {
    const themeToApply = next.theme === 'auto'
      ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
      : next.theme;
    localStorage.setItem('theme', themeToApply);
    document.documentElement.setAttribute('data-theme', themeToApply);
  }
}
