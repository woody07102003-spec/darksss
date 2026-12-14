// Meta progression: ashes (meta currency), permanent upgrades, weapon unlocks,
// equipment (3 slots: weapon / armor / relic, each with forge levels), save schema + migration.
// Pure functions over a plain meta object; no DOM / localStorage here.
import {
  PLAYER, WEAPONS, UPGRADES, UPGRADE_IDS, CARDS, BIOMES,
  EQUIPMENT, EQUIP_SLOTS, EQUIP_IDS, DEFAULT_EQUIPMENT, STARTER_ITEMS,
} from './data_core.js';

export const META_VERSION = 2;

export function defaultMeta() {
  return {
    version: META_VERSION,
    ashes: 0,
    upgrades: { hp: 0, stamina: 0, flask: 0, ember: 0, edge: 0 },
    unlockedWeapons: ['ember_blade'],
    selectedWeapon: 'ember_blade',
    equipment: { ...DEFAULT_EQUIPMENT },
    equipmentLevels: Object.fromEntries(EQUIP_IDS.map((id) => [id, STARTER_ITEMS.includes(id) ? 1 : 0])),
    stats: { runs: 0, wins: 0, bestBiome: 0, kills: 0, deaths: 0, totalSouls: 0, totalAshes: 0, bestTime: 0 },
    audio: { music: 0.55, sfx: 0.8 },
  };
}

function num(v, fallback, min, max) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

// Defensive load + migration: v1 (no equipment) -> v2 (3 slots + levels).
// Unknown/invalid fields fall back to defaults; never throws.
export function sanitizeMeta(raw) {
  const def = defaultMeta();
  if (!raw || typeof raw !== 'object') return def;
  const meta = def;
  meta.ashes = Math.floor(num(raw.ashes, 0, 0, 1e9));
  const up = raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : {};
  for (const u of UPGRADES) {
    meta.upgrades[u.id] = Math.floor(num(up[u.id], 0, 0, u.max));
  }

  // --- equipment levels (v1 migration: unlocked weapons become level-1 items) ---
  const levels = {};
  const rawLevels = raw.equipmentLevels && typeof raw.equipmentLevels === 'object' ? raw.equipmentLevels : {};
  for (const id of EQUIP_IDS) {
    const item = EQUIPMENT[id];
    const stored = rawLevels[id];
    if (stored !== undefined) {
      levels[id] = Math.floor(num(stored, 0, 0, item.maxLevel));
    } else {
      levels[id] = 0;
    }
  }
  // v1: unlockedWeapons + selectedWeapon -> weapons at level 1
  if (Array.isArray(raw.unlockedWeapons)) {
    for (const id of raw.unlockedWeapons) {
      if (WEAPONS[id] && EQUIPMENT[id] && levels[id] < 1) levels[id] = 1;
    }
  }
  for (const id of STARTER_ITEMS) levels[id] = Math.max(1, levels[id] || 1);

  // --- equipped items ---
  const rawEq = raw.equipment && typeof raw.equipment === 'object' ? raw.equipment : {};
  const pick = (slot, fallback) => {
    const id = rawEq[slot];
    if (slot === 'weapon') {
      // legacy saves / call sites stored the chosen weapon only in selectedWeapon
      const legacy = raw.selectedWeapon;
      if (typeof legacy === 'string' && EQUIPMENT[legacy] && EQUIPMENT[legacy].slot === 'weapon' && levels[legacy] >= 1) return legacy;
    }
    if (typeof id === 'string' && EQUIPMENT[id] && EQUIPMENT[id].slot === slot && levels[id] >= 1) return id;
    return fallback;
  };
  meta.equipment = {
    weapon: pick('weapon', DEFAULT_EQUIPMENT.weapon),
    armor: pick('armor', DEFAULT_EQUIPMENT.armor),
    relic: pick('relic', DEFAULT_EQUIPMENT.relic),
  };
  meta.equipmentLevels = levels;

  // keep legacy weapon fields in sync for older call sites (altar, tests)
  meta.unlockedWeapons = EQUIP_IDS.filter((id) => EQUIPMENT[id].slot === 'weapon' && levels[id] >= 1);
  meta.selectedWeapon = meta.equipment.weapon;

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

// ---- permanent upgrades ------------------------------------------------------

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

// ---- equipment / forge -------------------------------------------------------

// Price for the next step of an item: buyCost (0 -> 1), then upBase + (level - 1) * upStep.
export function itemCost(meta, id) {
  const item = EQUIPMENT[id];
  if (!item) return null;
  const lvl = meta.equipmentLevels?.[id] || 0;
  if (lvl >= item.maxLevel) return null;
  if (lvl <= 0) return item.buyCost;
  return item.upBase + (lvl - 1) * item.upStep;
}

// Buy (0 -> 1) or upgrade (n -> n+1) an item with ashes. Does not equip it.
export function buyOrUpgrade(meta, id) {
  const item = EQUIPMENT[id];
  if (!item) return { ok: false, reason: 'unknown' };
  if (!meta.equipmentLevels) meta.equipmentLevels = {};
  const lvl = meta.equipmentLevels[id] || 0;
  if (lvl >= item.maxLevel) return { ok: false, reason: 'max' };
  const cost = lvl <= 0 ? item.buyCost : item.upBase + (lvl - 1) * item.upStep;
  if (meta.ashes < cost) return { ok: false, reason: 'ashes', cost };
  meta.ashes -= cost;
  meta.equipmentLevels[id] = lvl + 1;
  if (item.slot === 'weapon') syncWeaponFields(meta);
  return { ok: true, cost, level: lvl + 1 };
}

export const purchaseItem = buyOrUpgrade;

export function equipItem(meta, id) {
  const item = EQUIPMENT[id];
  if (!item) return false;
  if ((meta.equipmentLevels?.[id] || 0) < 1) return false;
  if (!meta.equipment) meta.equipment = { ...DEFAULT_EQUIPMENT };
  meta.equipment[item.slot] = id;
  if (item.slot === 'weapon') meta.selectedWeapon = id;
  return true;
}

function syncWeaponFields(meta) {
  const levels = meta.equipmentLevels || {};
  const list = EQUIP_IDS.filter((id) => EQUIPMENT[id].slot === 'weapon' && (levels[id] || 0) >= 1);
  meta.unlockedWeapons = list;
  if (!meta.equipment) meta.equipment = { ...DEFAULT_EQUIPMENT };
  if (!list.includes(meta.equipment.weapon)) {
    meta.equipment.weapon = 'ember_blade';
  }
  meta.selectedWeapon = meta.equipment.weapon;
}

// Total bonus dict of an item at a given level: base (level 1) + perLevel * (level - 1).
export function itemEffects(id, level = 1) {
  const item = EQUIPMENT[id];
  const out = {};
  if (!item || level < 1) return out;
  const lv = Math.min(level, item.maxLevel);
  for (const [k, v] of Object.entries(item.base || {})) out[k] = (out[k] || 0) + v;
  for (const [k, v] of Object.entries(item.perLevel || {})) out[k] = (out[k] || 0) + v * (lv - 1);
  return out;
}

// Bonuses of the currently equipped items only.
export function equipEffects(meta) {
  const out = {};
  const eq = meta?.equipment || {};
  for (const slot of EQUIP_SLOTS) {
    const id = eq[slot];
    if (!id || !EQUIPMENT[id] || EQUIPMENT[id].slot !== slot) continue;
    const lvl = meta?.equipmentLevels?.[id] || 0;
    const eff = itemEffects(id, lvl);
    for (const [k, v] of Object.entries(eff)) out[k] = (out[k] || 0) + v;
  }
  return out;
}

// Legacy weapon helpers kept for altars, UI and old tests (delegate to the forge model).
export function unlockWeapon(meta, id) {
  if (!WEAPONS[id] || !EQUIPMENT[id]) return { ok: false, reason: 'unknown' };
  const lvl = meta.equipmentLevels?.[id] || 0;
  if (lvl >= 1) return { ok: false, reason: 'owned' };
  return buyOrUpgrade(meta, id);
}

export function selectWeapon(meta, id) {
  if (!WEAPONS[id]) return false;
  return equipItem(meta, id);
}

// Build the run modifiers from purchased upgrades + equipped items.
export function buildMods(meta) {
  const mods = { maxHp: 0, maxStamina: 0, flasks: 0, embers: 0, dmgMul: 0 };
  for (const u of UPGRADES) {
    const lvl = meta?.upgrades?.[u.id] || 0;
    if (lvl <= 0) continue;
    for (const [k, v] of Object.entries(u.effects)) {
      if (k in mods) mods[k] += v * lvl;
    }
  }
  for (const [k, v] of Object.entries(equipEffects(meta))) {
    mods[k] = (mods[k] || 0) + v;
  }
  return mods;
}

export function runConfig(meta) {
  const m = meta || defaultMeta();
  const mods = buildMods(m);
  const owned = (id) => !!(WEAPONS[id] && EQUIPMENT[id]
    && ((m.equipmentLevels?.[id] || 0) >= 1 || (Array.isArray(m.unlockedWeapons) && m.unlockedWeapons.includes(id))));
  let weaponId = m.selectedWeapon && owned(m.selectedWeapon) ? m.selectedWeapon
    : (m.equipment?.weapon && owned(m.equipment.weapon) ? m.equipment.weapon : 'ember_blade');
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

export { UPGRADES, UPGRADE_IDS, CARDS, EQUIPMENT, EQUIP_SLOTS };
