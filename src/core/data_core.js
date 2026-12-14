// Game data & tuning tables. Pure data, no DOM.
// All numbers live here so tests, bot and the renderer agree.

export const ENEMY_TYPES = ['husk', 'sentinel', 'spitter', 'hound'];

export const PLAYER = {
  maxHp: 100,
  maxStamina: 100,
  flasks: 2,
  embers: 2,
  speed: 165,
  staminaRegen: 42,
  staminaRegenOutOfCombat: 78,
  staminaDelay: 0.55,
  flaskHeal: 48,
  flaskWindup: 0.45,
  flaskHealAt: 0.35,
  flaskRecovery: 0.35,
  roll: { cost: 20, dur: 0.36, iframeStart: 0.03, iframeEnd: 0.23, dist: 132, recovery: 0.08 },
  hurtStun: 0.28,
  invulnAfterHit: 0.35,
  heavyMaxCharge: 0.9,
  heavyMinCharge: 0.08,
  bodyW: 30,
  bodyH: 66,
  outOfCombatDelay: 1.4,
  inputBuffer: 0.22,
};

export const WEAPONS = {
  ember_blade: {
    id: 'ember_blade',
    name: 'ТЛЕЮЩИЙ КЛИНОК',
    archetype: 'fast',
    desc: 'Быстрый клинок, комбо из трёх ударов. Ровный баланс.',
    reach: 74,
    heavyReach: 88,
    hitOffset: 8,
    comboWindow: 0.42,
    light: [
      { dmg: 12, windup: 0.10, active: 0.09, recovery: 0.20, cost: 12, lunge: 16, poise: 10, kb: 70 },
      { dmg: 12, windup: 0.10, active: 0.09, recovery: 0.20, cost: 12, lunge: 16, poise: 10, kb: 70 },
      { dmg: 18, windup: 0.13, active: 0.10, recovery: 0.32, cost: 15, lunge: 22, poise: 18, kb: 130 },
    ],
    heavy: { dmg: 24, chargeBonus: 22, windup: 0.22, active: 0.11, recovery: 0.38, cost: 24, lunge: 24, poise: 50, kb: 200, reach: 88 },
  },
  grave_cleaver: {
    id: 'grave_cleaver',
    name: 'МОГИЛЬНЫЙ ТЕСАК',
    archetype: 'heavy',
    desc: 'Двуручник. Медленнее, но дальше, больнее и ломает защиту.',
    reach: 94,
    heavyReach: 108,
    hitOffset: 10,
    comboWindow: 0.5,
    light: [
      { dmg: 20, windup: 0.17, active: 0.11, recovery: 0.30, cost: 18, lunge: 14, poise: 22, kb: 110 },
      { dmg: 22, windup: 0.17, active: 0.11, recovery: 0.30, cost: 18, lunge: 14, poise: 22, kb: 110 },
      { dmg: 32, windup: 0.22, active: 0.12, recovery: 0.45, cost: 24, lunge: 20, poise: 38, kb: 180 },
    ],
    heavy: { dmg: 40, chargeBonus: 32, windup: 0.32, active: 0.13, recovery: 0.50, cost: 36, lunge: 26, poise: 80, kb: 300, reach: 108 },
  },
  ash_repeater: {
    id: 'ash_repeater',
    name: 'ПЕПЕЛЬНЫЙ РЕПИТЕР',
    archetype: 'ranged',
    desc: 'Дальний бой. Заряженный выстрел пробивает насквозь.',
    reach: 0,
    heavyReach: 0,
    hitOffset: 0,
    comboWindow: 0.35,
    light: [
      { dmg: 9, windup: 0.12, active: 0.05, recovery: 0.18, cost: 10, lunge: 0, poise: 6, kb: 30, projectile: { speed: 620, range: 520, w: 22, h: 8, pierce: false } },
      { dmg: 9, windup: 0.12, active: 0.05, recovery: 0.18, cost: 10, lunge: 0, poise: 6, kb: 30, projectile: { speed: 620, range: 520, w: 22, h: 8, pierce: false } },
      { dmg: 13, windup: 0.14, active: 0.05, recovery: 0.30, cost: 13, lunge: 0, poise: 12, kb: 60, projectile: { speed: 680, range: 540, w: 26, h: 9, pierce: false } },
    ],
    heavy: { dmg: 22, chargeBonus: 18, windup: 0.20, active: 0.06, recovery: 0.34, cost: 20, lunge: 0, poise: 35, kb: 120, projectile: { speed: 760, range: 640, w: 34, h: 12, pierce: true } },
  },
};

export const WEAPON_IDS = Object.keys(WEAPONS);

export const WEAPON_UNLOCK_COST = { grave_cleaver: 150, ash_repeater: 180 };

export const CARDS = {
  vigor: { id: 'vigor', name: 'СТОЙКОСТЬ', desc: '+20 к макс. HP', effects: { maxHp: 20 }, heal: 20, weight: 10 },
  endurance: { id: 'endurance', name: 'ВЫНОСЛИВОСТЬ', desc: '+20 к макс. стамине', effects: { maxStamina: 20 }, weight: 10 },
  flask: { id: 'flask', name: 'ЛИШНЯЯ ФЛЯГА', desc: '+1 заряд фляги', effects: { flasks: 1 }, weight: 7 },
  sharp: { id: 'sharp', name: 'ЗАТОЧКА', desc: '+18% урона лёгких атак', effects: { lightDmgMul: 0.18 }, weight: 10 },
  heavy_hand: { id: 'heavy_hand', name: 'ТЯЖЁЛАЯ РУКА', desc: '+22% урона тяжёлых атак', effects: { heavyDmgMul: 0.22 }, weight: 9 },
  quick_roll: { id: 'quick_roll', name: 'ЛЁГКИЙ ШАГ', desc: '+0.04 с к i-frames рывка, −3 стамины', effects: { iframeBonus: 0.04, rollCost: -3 }, weight: 7 },
  blood_rite: { id: 'blood_rite', name: 'КРОВАВЫЙ ОБРЯД', desc: '+5 HP за каждое убийство', effects: { healOnKill: 5 }, weight: 8 },
  adrenaline: { id: 'adrenaline', name: 'АДРЕНАЛИН', desc: '+25% к восстановлению стамины', effects: { staminaRegenMul: 0.25 }, weight: 8 },
  thorns: { id: 'thorns', name: 'ТЕРНОВЫЙ ПЕПЕЛ', desc: '6 урона атакующему', effects: { thorns: 6 }, weight: 6 },
  executioner: { id: 'executioner', name: 'ПАЛАЧ', desc: '+20% урона врагам ниже 30% HP', effects: { execute: 0.20 }, weight: 8 },
  iron_skin: { id: 'iron_skin', name: 'ЖЕЛЕЗНАЯ КОЖА', desc: '−15% получаемого урона', effects: { armor: 15 }, weight: 8 },
  soul_harvest: { id: 'soul_harvest', name: 'ЖАТВА ДУШ', desc: '+25% душ', effects: { soulMul: 0.25 }, weight: 7 },
  momentum: { id: 'momentum', name: 'ИНЕРЦИЯ', desc: '+35% урона первой атаке после рывка', effects: { afterRoll: 0.35 }, weight: 6 },
  ember_blood: { id: 'ember_blood', name: 'ТЛЕЮЩАЯ КРОВЬ', desc: 'Вне боя HP восстанавливается (2/с)', effects: { regen: 2 }, weight: 7 },
};

export const CARD_IDS = Object.keys(CARDS);

export const MOD_KEYS = [
  'maxHp', 'maxStamina', 'flasks', 'embers', 'lightDmgMul', 'heavyDmgMul', 'iframeBonus',
  'rollCost', 'healOnKill', 'staminaRegenMul', 'thorns', 'execute', 'armor', 'soulMul',
  'afterRoll', 'regen', 'dmgMul',
];

export const UPGRADES = [
  { id: 'hp', name: 'ПЛОТЬ', desc: '+15 к макс. HP', max: 5, cost: (lvl) => 80 + lvl * 40, effects: { maxHp: 15 } },
  { id: 'stamina', name: 'ДЫХАНИЕ', desc: '+12 к макс. стамине', max: 5, cost: (lvl) => 80 + lvl * 35, effects: { maxStamina: 12 } },
  { id: 'flask', name: 'ФЛЯГА ПЕПЛА', desc: '+1 заряд фляги', max: 2, cost: (lvl) => 120 + lvl * 80, effects: { flasks: 1 } },
  { id: 'ember', name: 'УГОЛЬ', desc: '+1 возрождение за забег', max: 1, cost: () => 150, effects: { embers: 1 } },
  { id: 'edge', name: 'ТЛЕЮЩАЯ КРОМКА', desc: '+8% урона', max: 3, cost: (lvl) => 100 + lvl * 70, effects: { dmgMul: 8 } },
];

export const UPGRADE_IDS = UPGRADES.map((u) => u.id);

export const ENEMIES = {
  husk: {
    key: 'husk', name: 'ПЕПЕЛЬНИК', hp: 46, speed: 72, dmg: 12, reach: 58,
    windup: 0.42, active: 0.10, recovery: 0.55, cooldown: 0.50, poise: 20, aggro: 460,
    souls: 12, bodyW: 24, bodyH: 58, guard: false, ranged: false, lunge: 14,
  },
  sentinel: {
    key: 'sentinel', name: 'СТРАЖНИК', hp: 78, speed: 46, dmg: 16, reach: 66,
    windup: 0.58, active: 0.12, recovery: 0.75, cooldown: 0.60, poise: 45, aggro: 420,
    souls: 20, bodyW: 28, bodyH: 66, guard: true, ranged: false, lunge: 12,
  },
  spitter: {
    key: 'spitter', name: 'ШЛАКОМЁТ', hp: 34, speed: 55, dmg: 11, reach: 0,
    windup: 0.55, active: 0.05, recovery: 0.90, cooldown: 0.70, poise: 12, aggro: 640,
    souls: 16, bodyW: 22, bodyH: 56, guard: false, ranged: true, lunge: 0,
    keepMin: 240, keepMax: 330, projSpeed: 300, projRange: 620,
  },
  hound: {
    key: 'hound', name: 'ГОНЧАЯ', hp: 30, speed: 150, dmg: 12, reach: 34,
    windup: 0.38, active: 0.22, recovery: 0.65, cooldown: 0.45, poise: 10, aggro: 540,
    souls: 14, bodyW: 30, bodyH: 38, guard: false, ranged: false,
    lunge: 0, lungeSpeed: 420, lungeRange: 190,
  },
  warden: {
    key: 'warden', name: 'НАДСМОТРЩИК', hp: 240, speed: 60, dmg: 18, reach: 92,
    windup: 0.55, active: 0.12, recovery: 0.70, cooldown: 0.60, poise: 90, aggro: 900,
    souls: 70, bodyW: 46, bodyH: 96, guard: false, ranged: false, mini: true,
    attacks: [
      { id: 'slash', windup: 0.55, active: 0.12, recovery: 0.70, dmg: 18, reach: 96, lunge: 20 },
      { id: 'charge', windup: 0.60, active: 0.30, recovery: 0.85, dmg: 22, reach: 54, lunge: 0, dash: 460 },
    ],
  },
  boss: {
    key: 'boss', name: 'ПЕПЕЛЬНЫЙ ЗВОНАРЬ', hp: 520, speed: 70, poise: 160, aggro: 3000,
    souls: 200, bodyW: 92, bodyH: 190, guard: false, ranged: false,
    phase2At: 0.5, phase2TimeMul: 0.82, phase2SpeedMul: 1.25,
    attacks: {
      sweep: { id: 'sweep', windup: 0.55, active: 0.16, recovery: 0.62, dmg: 24, reach: 150, lunge: 24 },
      slam: { id: 'slam', windup: 0.72, active: 0.14, recovery: 0.80, dmg: 30, reach: 100, lunge: 10, shockwave: { dmg: 20, speed: 340, range: 560, h: 44 } },
      sweep2: { id: 'sweep2', windup: 0.42, active: 0.14, recovery: 0.42, dmg: 22, reach: 150, lunge: 20 },
      rain: { id: 'rain', windup: 0.65, active: 0.10, recovery: 0.55, dmg: 20, reach: 0, lunge: 0, rain: { count: 3, radius: 34 } },
    },
  },
};

export const BIOMES = [
  {
    key: 'workshop', name: 'ХОЛОДНЫЙ ЦЕХ', arenaCount: 4,
    pool: ['husk', 'sentinel'], hazardWeights: { spikes: 3, saw: 2, press: 1 },
    accent: '#19d9ff', accent2: '#ff2bd6', glow: '#8fe9ff',
    bg: ['#06121a', '#10242e', '#213743'], fog: '#1c3e4c',
    bossName: 'ПЕПЕЛЬНЫЙ ЗВОНАРЬ · ХОЛОДНЫЙ ЦЕХ', bossHp: 520,
  },
  {
    key: 'foundry', name: 'РЖАВАЯ ПЛАВИЛЬНЯ', arenaCount: 5,
    pool: ['husk', 'sentinel', 'spitter'], hazardWeights: { spikes: 2, saw: 3, press: 2 },
    accent: '#ff7a1a', accent2: '#ffd84a', glow: '#ffb066',
    bg: ['#140c08', '#2a1710', '#452416'], fog: '#5a2c14',
    bossName: 'ПЕПЕЛЬНЫЙ ЗВОНАРЬ · ПЛАВИЛЬНЯ', bossHp: 640,
  },
  {
    key: 'core', name: 'НЕОНОВЫЙ ХРАМ-ЯДРО', arenaCount: 5,
    pool: ['husk', 'sentinel', 'spitter', 'hound'], hazardWeights: { spikes: 2, saw: 2, press: 3 },
    accent: '#b24bff', accent2: '#35ff6b', glow: '#d9a6ff',
    bg: ['#0c0716', '#1d1133', '#33205a'], fog: '#3a2266',
    bossName: 'ПЕПЕЛЬНЫЙ ЗВОНАРЬ · ХРАМ-ЯДРО', bossHp: 780,
  },
];

export const ASHES_PER_SOUL = 0.35;
export const ASHES_BIOME_BONUS = 50;
export const ASHES_WIN_BONUS = 150;
