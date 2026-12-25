import { getStorage, setStorage } from "../core/storage.js";
import { STORAGE_KEYS, PAGE_SIZE } from "../core/constants.js";

const MEMORY_TTL = 5 * 60 * 1000;   // 5 min: validade na memória
const STORAGE_TTL = 60 * 60 * 1000; // 1 h: validade persistida

/** @typedef {{data: unknown, etag: string|null, ts: number}} CacheEntry */
/** @typedef {Record<string, CacheEntry>} CacheObject */

/** @type {Map<string, CacheEntry>} */
const memory = new Map();
let storageLoaded = false;

/** @param {string} path @param {number} page */
function cacheKey(path, page) {
  return `${path}?per_page=${PAGE_SIZE}&page=${page}`;
}

/** @returns {{data: unknown, etag: string|null} | null} */
/** @param {string} path @param {number} page */
export function get(path, page) {
  const entry = memory.get(cacheKey(path, page));
  if (entry && Date.now() - entry.ts < MEMORY_TTL) return { data: entry.data, etag: entry.etag };
  return null;
}

/** @param {string} path @param {number} page @param {unknown} data @param {string|null} etag */
export function set(path, page, data, etag) {
  memory.set(cacheKey(path, page), { data, etag: etag ?? null, ts: Date.now() });
}

export function clear() {
  memory.clear();
}

export async function loadFromStorage() {
  if (storageLoaded) return;
  try {
    const stored = await getStorage(STORAGE_KEYS.pageCache);
    if (stored && typeof stored === "object") {
      const now = Date.now();
      for (const [key, entry] of Object.entries(/** @type {CacheObject} */ (stored))) {
        if (now - entry.ts < STORAGE_TTL) {
          memory.set(key, entry);
        }
      }
    }
  } catch {
    // storage corrompido ou inacessível: ignora e segue em frente
  }
  storageLoaded = true;
}

export async function saveToStorage() {
  const now = Date.now();
  /** @type {CacheObject} */
  const obj = {};
  for (const [key, entry] of memory) {
    if (now - entry.ts < STORAGE_TTL) obj[key] = entry;
  }
  if (Object.keys(obj).length === 0) return;
  try {
    await setStorage(STORAGE_KEYS.pageCache, obj);
  } catch {
    // storage cheio: não é crítico, ignora
  }
}
