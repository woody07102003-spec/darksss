// Safe localStorage wrapper (darksss- prefix enforced by save_core keys). Falls back to memory.
export const KEYS = { meta: 'darksss-meta-v1', run: 'darksss-run-v1' };

function makeMemory() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

export function getStorage() {
  try {
    const s = window.localStorage;
    const probe = '__darksss_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch (e) {
    return makeMemory();
  }
}
