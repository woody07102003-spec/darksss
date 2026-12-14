// Meta progression: ashes (meta currency), permanent upgrades, weapon unlocks, save schema.
// Pure functions over a plain meta object; no DOM / localStorage here.
import {
  PLAYER, WEAPONS, WEAPON_UNLOCK_COST, UPGRADES, UPGRADE_IDS, CARDS, BIOMES,
} from './data_core.js';

export const META_VERSION = 1;

export function defaultMeta() {
  return {
    version: META_VERSION,
    ashes: 0,
    upgrades: { hp: 0, stamina: 0, flask: 0, ember: 0, edge: 0 },
    unlockedWeapons: ['ember_blade'],
    selectedWeapon: 'ember_blade',
    stats: { runs: 0, wins: 0, bestBiome: 0, kills: 0, deaths: 0, totalSouls: 0, totalAshes: 0, bestTime: 0 },
    audio: { music: 0.55, sfx: 0.8 },
  };
}

function num(v, fallback, min, max) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

// Defensive load: unknown/invalid fields fall back to defaults; never throws.
export function sanitizeMeta(raw) {
  const def = defaultMeta();
  if (!raw || typeof raw !== 'object') return def;
  const meta = def;
  meta.ashes = Math.floor(num(raw.ashes, 0, 0, 1e9));
  const up = raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : {};
  for (const u of UPGRADES) {
    meta.upgrades[u.id] = Math.floor(num(up[u.id], 0, 0, u.max));
  }
  const unlocked = Array.isArray(raw.unlockedWeapons) ? raw.unlockedWeapons.filter((id) => WEAPONS[id]) : [];
  const set = new Set(['ember_blade', ...unlocked]);
  meta.unlockedWeapons = [...set];
  meta.selectedWeapon = typeof raw.selectedWeapon === 'string' && set.has(raw.selectedWeapon) ? raw.selectedWeapon : 'ember_blade';
  const st = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  meta.stats = {
    runs: Math.floor(num(st.runs, 0, 0, 1e9)),
    wins: Math.floor(num(st.wins, 0, 0, 1e9)),
    bestBiome: Math.floor(num(st.bestBiome, 0, 0, BIOMES.length - 1)),
    kills: Math.floor(num(st.kills, 0, 0, 1e9)),
    deaths: Math.floor(num(st.deaths, 0, 0, 1e9)),
    totalSouls: Math.floor(num(st.totalSouls, 0, 0, 1e12)),
    totalAshes: Math.floor(num(st.totalAshes, 0, 0, 1e12)),
    bestTime: num(st.bestTime, 0, 0, 1e9),
  };
  const au = raw.audio && typeof raw.audio === 'object' ? raw.audio : {};
  meta.audio = { music: num(au.music, def.audio.music, 0, 1), sfx: num(au.sfx, def.audio.sfx, 0, 1) };
  return meta;
}

export function upgradeCost(meta, id) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u) return null;
  const lvl = meta.upgrades[id] || 0;
  if (lvl >= u.max) return null;
  return u.cost(lvl);
}

export function buyUpgrade(meta, id) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u) return { ok: false, reason: 'unknown' };
  const lvl = meta.upgrades[id] || 0;
  if (lvl >= u.max) return { ok: false, reason: 'max' };
  const cost = u.cost(lvl);
  if (meta.ashes < cost) return { ok: false, reason: 'ashes', cost };
  meta.ashes -= cost;
  meta.upgrades[id] = lvl + 1;
  return { ok: true, cost, level: lvl + 1 };
}

export function unlockWeapon(meta, id) {
  if (!WEAPONS[id]) return { ok: false, reason: 'unknown' };
  if (meta.unlockedWeapons.includes(id)) return { ok: false, reason: 'owned' };
  const cost = WEAPON_UNLOCK_COST[id] ?? 0;
  if (meta.ashes < cost) return { ok: false, reason: 'ashes', cost };
  meta.ashes -= cost;
  meta.unlockedWeapons.push(id);
  return { ok: true, cost };
}

export function selectWeapon(meta, id) {
  if (!WEAPONS[id] || !meta.unlockedWeapons.includes(id)) return false;
  meta.selectedWeapon = id;
  return true;
}

// Build the run modifiers from purchased upgrades.
export function buildMods(meta) {
  const mods = { maxHp: 0, maxStamina: 0, flasks: 0, embers: 0, dmgMul: 0 };
  for (const u of UPGRADES) {
    const lvl = meta?.upgrades?.[u.id] || 0;
    if (lvl <= 0) continue;
    for (const [k, v] of Object.entries(u.effects)) {
      if (k in mods) mods[k] += v * lvl;
    }
  }
  return mods;
}

export function runConfig(meta) {
  const m = meta || defaultMeta();
  const mods = buildMods(m);
  const weaponId = WEAPONS[m.selectedWeapon] && m.unlockedWeapons.includes(m.selectedWeapon) ? m.selectedWeapon : 'ember_blade';
  const embers = PLAYER.embers + (mods.embers || 0);
  return { mods, weaponId, embers };
}

// Called when a run ends. Mutates meta, returns a summary of what was banked.
export function addRunRewards(meta, reward) {
  const r = reward || {};
  const ashes = Math.max(0, Math.floor(r.ashes || 0));
  meta.ashes += ashes;
  meta.stats.runs += 1;
  if (r.victory) meta.stats.wins += 1;
  meta.stats.bestBiome = Math.max(meta.stats.bestBiome, Math.min(BIOMES.length - 1, r.biomeReached || 0));
  meta.stats.kills += Math.max(0, Math.floor(r.kills || 0));
  meta.stats.deaths += Math.max(0, Math.floor(r.deaths || 0));
  meta.stats.totalSouls += Math.max(0, Math.floor(r.souls || 0));
  meta.stats.totalAshes += ashes;
  const t = Number.isFinite(r.time) ? r.time : 0;
  if (t > 0 && (!meta.stats.bestTime || t < meta.stats.bestTime)) meta.stats.bestTime = Math.round(t);
  return { ashes, totalAshes: meta.ashes };
}

export function upgradeById(id) {
  return UPGRADES.find((u) => u.id === id) || null;
}

export { UPGRADES, UPGRADE_IDS, CARDS };
