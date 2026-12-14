// Save data: run snapshots & meta load/validate. Storage itself is injected (localStorage in browser,
// memory in node).
import { sanitizeMeta } from './meta_core.js';
import { BIOMES, WEAPONS, CARD_IDS } from './data_core.js';

export const META_KEY = 'darksss-meta-v1';
export const RUN_KEY = 'darksss-run-v1';
export const SNAPSHOT_VERSION = 1;

export function serializeRun(run) {
  return run.snapshot();
}

export function validateRunSnapshot(snap) {
  if (!snap || typeof snap !== 'object') return false;
  if (snap.version !== SNAPSHOT_VERSION) return false;
  if (typeof snap.seed !== 'string' || !snap.seed.length) return false;
  if (!Number.isInteger(snap.biome) || snap.biome < 0 || snap.biome >= BIOMES.length) return false;
  if (!Number.isInteger(snap.arena) || snap.arena < 0 || snap.arena > 8) return false;
  if (typeof snap.hp !== 'number' || !(snap.hp > 0)) return false;
  if (typeof snap.embersLeft !== 'number' || snap.embersLeft < 0) return false;
  if (snap.weaponId && !WEAPONS[snap.weaponId]) return false;
  if (snap.cardsTaken && (!Array.isArray(snap.cardsTaken) || snap.cardsTaken.some((c) => !CARD_IDS.includes(c)))) return false;
  if (snap.stain) {
    if (typeof snap.stain !== 'object') return false;
    if (!Number.isInteger(snap.stain.arena) || !Number.isInteger(snap.stain.biome)) return false;
    if (typeof snap.stain.amount !== 'number' || typeof snap.stain.x !== 'number') return false;
  }
  return true;
}

export function restoreRun(snap, meta, RunClass) {
  if (!validateRunSnapshot(snap)) return null;
  return new RunClass({ seed: snap.seed, meta, snapshot: snap });
}

// --- storage helpers (adapter = { getItem, setItem, removeItem }) ---

export function loadMeta(storage) {
  try {
    const raw = storage?.getItem(META_KEY);
    if (!raw) return sanitizeMeta(null);
    return sanitizeMeta(JSON.parse(raw));
  } catch (e) {
    return sanitizeMeta(null);
  }
}

export function saveMeta(storage, meta) {
  try {
    storage?.setItem(META_KEY, JSON.stringify(meta));
    return true;
  } catch (e) {
    return false;
  }
}

export function loadRunSnapshot(storage) {
  try {
    const raw = storage?.getItem(RUN_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    return validateRunSnapshot(snap) ? snap : null;
  } catch (e) {
    return null;
  }
}

export function saveRunSnapshot(storage, snap) {
  try {
    if (!validateRunSnapshot(snap)) return false;
    storage?.setItem(RUN_KEY, JSON.stringify(snap));
    return true;
  } catch (e) {
    return false;
  }
}

export function clearRunSnapshot(storage) {
  try {
    storage?.removeItem(RUN_KEY);
    return true;
  } catch (e) {
    return false;
  }
}

// In-memory storage adapter (private mode fallback, node tests).
export function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    dump: () => Object.fromEntries(map.entries()),
  };
}
