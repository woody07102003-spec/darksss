// Seeded biome / arena generation. Pure data, deterministic.
import { Rng, hashSeed } from './rng_core.js';
import { BIOMES, ENEMY_TYPES } from './data_core.js';

const SPAWN_X = 120;
const TRIGGER_DELTA = 240;
const MIN_HAZARD_X = 360;
const ARENA_MARGIN = 120;

export function validateArena(a) {
  if (!a || typeof a !== 'object') return false;
  if (!['combat', 'miniboss', 'boss'].includes(a.kind)) return false;
  if (!(a.width >= 1000 && a.width <= 2000)) return false;
  if (a.spawnX !== SPAWN_X || a.triggerX !== SPAWN_X + TRIGGER_DELTA) return false;
  if (!Array.isArray(a.hazards) || !Array.isArray(a.spawns) || !Array.isArray(a.platforms)) return false;
  for (const h of a.hazards) {
    if (h.type === 'spikes') {
      if (!(h.x >= MIN_HAZARD_X && h.x + h.w <= a.width - ARENA_MARGIN && h.w >= 60 && h.w <= 140)) return false;
    } else if (h.type === 'saw') {
      if (!(h.x1 >= MIN_HAZARD_X && h.x2 <= a.width - ARENA_MARGIN && h.x2 > h.x1 && h.r >= 20 && h.r <= 34 && h.speed > 0)) return false;
    } else if (h.type === 'press') {
      if (!(h.x >= MIN_HAZARD_X && h.x + h.w <= a.width - ARENA_MARGIN && h.w >= 80 && h.w <= 110 && h.period >= 2 && h.period <= 3.2)) return false;
    } else return false;
  }
  for (const s of a.spawns) {
    if (!ENEMY_TYPES.includes(s.type) && s.type !== 'warden') return false;
    if (!(s.x >= 380 && s.x <= a.width - 60)) return false;
  }
  for (const p of a.platforms) {
    if (!(p.x >= 0 && p.x + p.w <= a.width && p.y > 40 && p.y < 200 && p.w > 40)) return false;
  }
  if (a.kind === 'boss') {
    if (a.hazards.length !== 0 || a.spawns.length !== 0) return false;
  }
  if (a.kind === 'miniboss') {
    if (a.spawns.length < 1 || a.spawns[0].type !== 'warden') return false;
    if (!(a.spawns[0].x >= 380 && a.spawns[0].x <= a.width - 60)) return false;
  }
  if (a.kind === 'combat') {
    if (a.spawns.length < 2 || a.spawns.length > 5) return false;
    if (a.hazards.length < 1 || a.hazards.length > 3) return false;
  }
  return true;
}

function weightedPick(rng, weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let roll = rng.next() * total;
  for (const [key, w] of entries) {
    roll -= w;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0];
}

function makeHazard(rng, type, x, arenaWidth) {
  const maxX = arenaWidth - ARENA_MARGIN;
  if (type === 'spikes') {
    const w = Math.min(rng.int(70, 130), maxX - x);
    if (w < 60) return null;
    return { type: 'spikes', x, w };
  }
  if (type === 'saw') {
    const span = Math.min(rng.int(140, 260), maxX - x);
    if (span < 120) return null;
    return {
      type: 'saw', x1: x, x2: x + span, r: rng.int(22, 30),
      speed: rng.int(95, 150), phase: Number(rng.range(0, 1).toFixed(3)),
    };
  }
  if (type === 'press') {
    const w = 96;
    if (x + w > maxX) return null;
    return { type: 'press', x, w, period: Number(rng.range(2.4, 3.0).toFixed(2)), phase: Number(rng.range(0, 1).toFixed(3)) };
  }
  return null;
}

function generatePlatforms(rng, width) {
  const count = rng.int(1, 3);
  const platforms = [];
  for (let i = 0; i < count; i++) {
    const w = rng.int(140, 260);
    const x = rng.int(140, Math.max(150, width - w - 140));
    const y = rng.int(86, 150);
    platforms.push({ x, y, w });
  }
  return platforms;
}

function generateHazards(rng, arenaWidth, weights, maxCount) {
  const hazards = [];
  const count = rng.int(1, maxCount);
  let cursor = rng.int(400, 560);
  for (let i = 0; i < count; i++) {
    if (cursor > arenaWidth - ARENA_MARGIN - 140) break;
    const type = weightedPick(rng, weights);
    const h = makeHazard(rng, type, cursor, arenaWidth);
    if (h) {
      hazards.push(h);
      const span = h.type === 'saw' ? h.x2 - h.x1 : h.w;
      cursor += span + rng.int(240, 380);
    } else {
      cursor += 260;
    }
  }
  // Guarantee at least one hazard (validation requires it). Pull one back near the trigger if needed.
  if (hazards.length === 0) {
    const fallback = makeHazard(rng, weightedPick(rng, weights), 400, arenaWidth);
    if (fallback) hazards.push(fallback);
  }
  return hazards;
}

function generateSpawns(rng, arenaWidth, pool, count, arenaIndex, biomeIndex) {
  const spawns = [];
  const regionStart = 620;
  const regionEnd = arenaWidth - 140;
  const weights = { husk: 4, sentinel: 2, spitter: 2, hound: 2 };
  const available = pool.filter((t) => weights[t]);
  const slots = Math.max(1, count);
  for (let i = 0; i < count; i++) {
    let type = weightedPick(rng, Object.fromEntries(available.map((t) => [t, weights[t]])));
    // Force variety: the second enemy must differ from the first when the pool allows it.
    if (i === 1 && spawns.length === 1 && available.length > 1 && type === spawns[0].type) {
      const others = available.filter((t) => t !== spawns[0].type);
      type = rng.pick(others);
    }
    const t = (i + 0.5) / slots;
    const x = Math.round(regionStart + (regionEnd - regionStart) * t + rng.range(-50, 50) * (slots > 1 ? 1 : 0));
    spawns.push({ type, x: Math.min(regionEnd, Math.max(regionStart, x)) });
  }
  // Keep unique x positions ordered but jittered.
  spawns.sort((a, b) => a.x - b.x);
  return spawns;
}

function generateArena(rng, biomeIndex, biomeDef, index, arenaCount, kind) {
  const width = kind === 'boss' ? 1100 : kind === 'miniboss' ? 1500 : 1500 + rng.int(0, 4) * 80;
  const arena = {
    index,
    kind,
    width,
    spawnX: SPAWN_X,
    triggerX: SPAWN_X + TRIGGER_DELTA,
    platforms: generatePlatforms(rng, width),
    hazards: [],
    spawns: [],
    hasAltar: false,
    hasChest: kind === 'combat',
  };

  if (kind === 'combat') {
    arena.hazards = generateHazards(rng, width, biomeDef.hazardWeights, 3);
    const count = Math.min(5, 2 + (index >= 2 ? 1 : 0) + (biomeIndex >= 1 ? 1 : 0) + rng.int(0, 1));
    arena.spawns = generateSpawns(rng, width, biomeDef.pool, count, index, biomeIndex);
    arena.hasAltar = (biomeIndex === 0 && index === 2) || (biomeIndex > 0 && index === 0);
  } else if (kind === 'miniboss') {
    arena.hazards = generateHazards(rng, width, biomeDef.hazardWeights, 1);
    arena.spawns = [
      { type: 'warden', x: width - 420 },
      { type: rng.pick(biomeDef.pool), x: width - 680 },
    ].sort((a, b) => a.x - b.x);
    // warden must be first in the list per validator
    arena.spawns = arena.spawns.filter((s) => s.type === 'warden').concat(arena.spawns.filter((s) => s.type !== 'warden'));
  } else {
    arena.hazards = [];
    arena.spawns = [];
  }
  return arena;
}

export function generateBiome(seed, biomeIndex) {
  const def = BIOMES[biomeIndex];
  if (!def) throw new Error(`Unknown biome index: ${biomeIndex}`);
  const rng = new Rng(hashSeed(seed)).fork(`biome:${biomeIndex}`);
  const base = def.arenaCount;
  const arenaCount = biomeIndex === 2 ? Math.min(6, base + rng.int(0, 1)) : Math.min(6, base + rng.int(0, 2));

  const arenas = [];
  for (let i = 0; i < arenaCount; i++) {
    const arenaRng = rng.fork(`arena:${i}`);
    arenas.push(generateArena(arenaRng, biomeIndex, def, i, arenaCount, 'combat'));
  }
  arenas.push(generateArena(rng.fork('arena:miniboss'), biomeIndex, def, arenaCount, arenaCount, 'miniboss'));
  arenas.push(generateArena(rng.fork('arena:boss'), biomeIndex, def, arenaCount + 1, arenaCount, 'boss'));

  return {
    seed: String(seed),
    index: biomeIndex,
    key: def.key,
    name: def.name,
    arenaCount,
    arenas,
    boss: { name: def.bossName, hp: def.bossHp, key: def.key },
  };
}
