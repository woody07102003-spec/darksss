// DARKSSS — bootstrap, game loop, state machine (menu / game / card / pause / meta / runEnd / victory).
import { Run } from './core/run_core.js';
import { BIOMES } from './core/data_core.js';
import {
  defaultMeta, buyUpgrade, unlockWeapon, selectWeapon, addRunRewards, buyOrUpgrade, equipItem,
} from './core/meta_core.js';
import {
  loadMeta, saveMeta, loadRunSnapshot, saveRunSnapshot, clearRunSnapshot, restoreRun,
} from './core/save_core.js';
import { loadAtlas } from './sprites.js';
import { Renderer } from './render.js';
import { Fx } from './fx.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { AudioSys } from './audio.js';
import { getStorage } from './storage.js';

// --- diagnostics: show the first uncaught error/rejection on screen (on iOS there is no console to look at)
let __fatalShown = false;
function showFatal(msg) {
  if (__fatalShown) return;
  __fatalShown = true;
  try {
    const d = document.createElement('div');
    d.id = 'fatal';
    d.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:9999;background:#3a0a10;color:#ffd9d9;'
      + 'font:12px/1.35 monospace;padding:8px 10px;white-space:pre-wrap;word-break:break-word;pointer-events:none;';
    d.textContent = `ОШИБКА: ${msg}`;
    (document.body || document.documentElement).appendChild(d);
  } catch (e) { /* ignore */ }
}
window.addEventListener('error', (e) => {
  const where = e.filename ? `${String(e.filename).split('/').pop()}:${e.lineno}:${e.colno}` : '';
  const stack = e.error && e.error.stack ? `\n${String(e.error.stack).split('\n').slice(1, 4).join('\n')}` : '';
  showFatal(`${e.message || 'error'} ${where}${stack}`);
});
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason;
  showFatal(`promise: ${(r && (r.stack || r.message)) || r}`);
});

const app = {
  state: 'boot',
  storage: null,
  meta: defaultMeta(),
  sprites: null,
  renderer: null,
  fx: null,
  input: null,
  ui: null,
  audio: null,
  run: null,
  preview: null,
  time: 0,
  lastTs: 0,
  seed: '',
  emberTimer: 0,
  sfxGate: new Map(),
};

function newSeed() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function audioThrottle(name, ms = 120) {
  const now = performance.now();
  const last = app.sfxGate.get(name) || 0;
  if (now - last < ms) return false;
  app.sfxGate.set(name, now);
  return true;
}

// ----------------------------------------------------------------------------- save helpers
function persistMeta() {
  saveMeta(app.storage, app.meta);
}

function persistSnapshot() {
  if (!app.run) return false;
  if (!['explore', 'cleared', 'combat', 'card'].includes(app.run.phase)) return false;
  const snap = app.run.snapshot();
  return saveRunSnapshot(app.storage, snap);
}

// ----------------------------------------------------------------------------- screens
const FIXED_SEED = (() => {
  try { return new URLSearchParams(location.search).get('seed') || null; } catch (e) { return null; }
})();

function showMenu() {
  app.state = 'menu';
  app.run = null;
  app.fx.reset();
  app.input.reset();
  app.ui.setHudVisible(false);
  app.seed = FIXED_SEED || newSeed();
  app.ui.showScreen('menu', { meta: app.meta, hasRun: !!loadRunSnapshot(app.storage), seed: app.seed });
  if (app.audio.ctx) app.audio.setMode('menu');
}

function showMeta() {
  app.state = 'meta';
  app.ui.showScreen('meta', { meta: app.meta });
  if (app.audio.ctx) app.audio.setMode('menu');
}

function showForge() {
  app.state = 'forge';
  app.ui.showScreen('forge', { meta: app.meta });
  if (app.audio.ctx) app.audio.setMode('menu');
}

function enterGame(run, toastText) {
  app.run = run;
  app.state = 'game';
  app.fx.reset();
  app.input.reset();
  app.ui.hideScreens();
  app.ui.setHudVisible(true);
  app.renderer.camInit = false;
  app.renderer.lastKey = null;
  app.ui.toast(toastText || `БИОМ ${run.biomeIndex + 1} · ${run.biome.name}`, '#cfe6ea', 2000);
  app.audio.ensure();
  app.audio.setVolumes(app.meta.audio.music, app.meta.audio.sfx);
  app.audio.setMode('explore');
}

function startNewRun() {
  app.audio.ensure();
  app.audio.sfx('confirm');
  const seed = app.seed || newSeed();
  let run;
  try {
    run = new Run({ seed, meta: app.meta });
  } catch (e) {
    app.ui.toast(`ОШИБКА СТАРТА: ${e.message}`, '#d96f6f', 3000);
    return;
  }
  clearRunSnapshot(app.storage);
  enterGame(run);
  persistSnapshot();
}

function continueRun() {
  app.audio.ensure();
  const snap = loadRunSnapshot(app.storage);
  if (!snap) { app.ui.toast('СОХРАНЕНИЕ НЕ НАЙДЕНО', '#ff8a8a'); showMenu(); return; }
  const run = restoreRun(snap, app.meta, Run);
  if (!run) { clearRunSnapshot(app.storage); app.ui.toast('СОХРАНЕНИЕ ПОВРЕЖДЕНО', '#d96f6f'); showMenu(); return; }
  app.audio.sfx('confirm');
  enterGame(run, `ПРОДОЛЖЕНИЕ · БИОМ ${run.biomeIndex + 1} · ${run.biome.name}`);
}

function pauseGame() {
  if (app.state !== 'game') return;
  app.state = 'pause';
  app.input.reset();
  app.audio.sfx('click');
  app.ui.showScreen('pause', { run: app.run });
}

function resumeGame() {
  if (app.state !== 'pause') return;
  app.state = 'game';
  app.ui.hideScreens();
  app.input.reset();
  app.audio.sfx('click');
  persistSnapshot();
}

function abandonRun() {
  persistSnapshot();
  app.audio.sfx('click');
  showMenu();
}

function showCards() {
  app.state = 'card';
  app.input.reset();
  app.ui.setHudVisible(false);
  app.ui.showScreen('card', { cards: app.run.cardOffer.cards });
  app.audio.sfx('chest');
}

function pickCard(i) {
  if (app.state !== 'card' || !app.run) return;
  const ok = app.run.chooseCard(i);
  if (!ok) return;
  app.audio.sfx('card');
  app.fx.handle({ type: 'cardChosen' }, app.run, app.run.biomeDef);
  app.state = 'game';
  app.ui.hideScreens();
  app.ui.setHudVisible(true);
  app.input.reset();
  persistSnapshot();
}

// ----------------------------------------------------------------------------- events
function handleEvents(events) {
  const run = app.run;
  if (!run) return;
  for (const ev of events) {
    app.fx.handle(ev, run, run.biomeDef);
    switch (ev.type) {
      case 'attackStart':
        if (ev.kind === 'heavy') app.audio.sfx('heavyCharge');
        break;
      case 'playerMelee':
        app.audio.sfx(ev.kind === 'heavy' ? 'heavy' : 'slash');
        break;
      case 'hitEnemy':
        if (ev.blocked) app.audio.sfx('block');
        else if (ev.guardBroken) { app.audio.sfx('guardbreak'); app.audio.sfx('hitHeavy'); }
        else if (ev.killed) app.audio.sfx(ev.heavy ? 'hitHeavy' : 'kill');
        else app.audio.sfx(ev.heavy ? 'hitHeavy' : 'hit');
        break;
      case 'enemyKilled':
        if (ev.enemyType === 'boss') app.audio.sfx('bossdie');
        break;
      case 'playerHurt':
        app.audio.sfx('hurt');
        break;
      case 'hazardHit':
        if (audioThrottle('hazard', 150)) app.audio.sfx('hazard');
        break;
      case 'projectileHitPlayer':
        app.audio.sfx('hurt');
        break;
      case 'roll':
        app.audio.sfx('roll');
        break;
      case 'healStart':
        app.audio.sfx('healStart');
        break;
      case 'heal':
        app.audio.sfx('heal');
        break;
      case 'noFlask':
        if (audioThrottle('noFlask', 300)) { app.audio.sfx('empty'); app.ui.toast('ФЛЯГИ ПУСТЫ', '#d98a8a', 900); }
        break;
      case 'noStamina':
        if (audioThrottle('noStamina', 350)) app.audio.sfx('noStamina');
        break;
      case 'playerDeath':
        app.audio.sfx('death');
        if (!ev.willRespawn) app.ui.toast('ПЕПЕЛ УГАС', '#d96f6f', 1600);
        break;
      case 'respawn':
        app.audio.sfx('respawn');
        app.renderer.camInit = false;
        app.ui.toast(`ВОЗРОЖДЕНИЕ У КОСТРА · УГЛЕЙ: ${ev.embersLeft}`, '#ffb347', 2200);
        persistSnapshot();
        break;
      case 'enemyWindup':
        if (audioThrottle('windup', 90)) app.audio.sfx(ev.enemyType === 'boss' || ev.enemyType === 'warden' ? 'bossWindup' : 'enemyWindup');
        break;
      case 'enemyAttackActive':
        if (ev.dash) app.audio.sfx('roll');
        else if (audioThrottle('enemyAct', 100)) app.audio.sfx(ev.enemyType === 'boss' ? 'slam' : 'enemyAct');
        break;
      case 'pressSlam':
        if (audioThrottle('press', 120)) app.audio.sfx('press');
        break;
      case 'enemyRain':
        app.audio.sfx('press');
        break;
      case 'bossPhase2':
        app.audio.sfx('roar');
        if (run.boss) run.boss.phase2AnimUntil = app.time + 0.5;
        app.ui.toast('ГНЕВ ПЕПЛА · ВТОРАЯ ФАЗА', '#ffb347', 2200);
        break;
      case 'combatStart':
        if (ev.kind === 'boss') {
          app.ui.toast(run.biome.boss.name, '#e8c9a0', 2400);
          app.audio.sfx('roar');
        } else if (ev.kind === 'miniboss') {
          app.ui.toast('НАДСМОТРЩИК', '#ffb347', 1600);
        }
        break;
      case 'arenaCleared':
        app.audio.sfx('gate');
        if (ev.kind !== 'boss') app.ui.toast(ev.kind === 'miniboss' ? 'НАДСМОТРЩИК ПОВЕРЖЕН' : 'ЯЧЕЙКА ЗАЧИЩЕНА', '#cfe6ea', 1500);
        persistSnapshot();
        break;
      case 'biomeCleared':
        app.ui.toast(`БИОМ ПРОЙДЕН · ${run.biome.name}`, '#e6d3a8', 2200);
        persistSnapshot();
        break;
      case 'biomeEntered':
        app.renderer.camInit = false;
        app.ui.toast(`БИОМ ${ev.biome + 1} · ${ev.name}`, '#cfe6ea', 2400);
        app.audio.setMode('explore');
        persistSnapshot();
        break;
      case 'arenaEntered':
        persistSnapshot();
        break;
      case 'bonfireRest':
        app.audio.sfx('rest');
        app.ui.toast('КОСТЁР · ОТДЫХ И ЧЕКПОИНТ', '#ffb347', 1600);
        persistSnapshot();
        break;
      case 'chestOpened':
        app.audio.sfx('chest');
        break;
      case 'cardOffer':
        break;
      case 'soulsReclaimed':
        app.audio.sfx('pickup');
        app.ui.toast(`ДУШИ ВОЗВРАЩЕНЫ +${ev.amount}`, '#c7d3d8', 1600);
        persistSnapshot();
        break;
      case 'soulsDropped':
        app.ui.toast('ДУШИ ОСТАЛИСЬ НА МЕСТЕ ГИБЕЛИ', '#b9c7cf', 1900);
        break;
      case 'weaponSwapped':
        app.audio.sfx('chest');
        app.ui.toast(`ОРУЖИЕ: ${ev.name}`, '#e6c9a0', 1900);
        break;
      case 'altarOffering':
        app.audio.sfx('pickup');
        app.ui.toast('ДАР ПРИНЯТ · +40 ДУШ', '#e6c9a0', 1500);
        break;
      case 'combo':
        break;
      case 'runEnded':
        handleRunEnd(ev);
        return;
      default:
        break;
    }
    if (ev.type === 'hitEnemy' && ev.staggered && ev.heavy) {
      app.fx.text(ev.x, 80, 'СТОЙКА СЛОМАНА', '#ffb347');
    }
    if (ev.type === 'hitEnemy' && !ev.blocked) {
      // combo hint on third light hit
      const p = run.player;
      if (p.state === 'attack' && p.attack && p.attack.kind === 'light' && p.attack.step === 2) {
        app.fx.text(p.x, 92, 'ФИНИШЕР', '#cfe6ea');
      }
    }
  }
  if (run.phase === 'card' && app.state === 'game' && run.cardOffer) {
    showCards();
  }
}

function handleRunEnd(ev) {
  const meta = app.meta;
  const reward = {
    ashes: ev.ashes, victory: ev.victory, biomeReached: ev.biome,
    kills: ev.kills, deaths: ev.deaths, souls: ev.souls, time: ev.time,
  };
  addRunRewards(meta, reward);
  persistMeta();
  clearRunSnapshot(app.storage);
  app.state = ev.victory ? 'victory' : 'runEnd';
  app.audio.stopMusic();
  app.audio.sfx(ev.victory ? 'victory' : 'death');
  app.input.reset();
  app.ui.setHudVisible(false);
  app.ui.showScreen(ev.victory ? 'victory' : 'runEnd', { ...ev, biomeReached: ev.biome });
  app.fx.reset();
}

// ----------------------------------------------------------------------------- UI action routing
function onAction(action, arg) {
  const ui = app.ui;
  if (app.audio.ctx) app.audio.ensure();
  switch (action) {
    case 'new-run':
      startNewRun();
      break;
    case 'continue':
      continueRun();
      break;
    case 'meta':
      app.audio.sfx('click');
      showMeta();
      break;
    case 'back-menu':
      app.audio.sfx('click');
      showMenu();
      break;
    case 'forge':
      app.audio.sfx('click');
      showForge();
      break;
    case 'forge-back':
      app.audio.sfx('click');
      showMeta();
      break;
    case 'forge-buy': {
      const res = buyOrUpgrade(app.meta, arg);
      app.audio.sfx(res.ok ? 'chest' : 'empty');
      if (res.ok) persistMeta();
      ui.showScreen('forge', { meta: app.meta });
      break;
    }
    case 'forge-equip': {
      if (equipItem(app.meta, arg)) { app.audio.sfx('confirm'); persistMeta(); }
      ui.showScreen('forge', { meta: app.meta });
      break;
    }
    case 'buy': {
      const res = buyUpgrade(app.meta, arg);
      app.audio.sfx(res.ok ? 'chest' : 'empty');
      if (res.ok) persistMeta();
      ui.showScreen('meta', { meta: app.meta });
      break;
    }
    case 'unlock': {
      const res = unlockWeapon(app.meta, arg);
      app.audio.sfx(res.ok ? 'chest' : 'empty');
      if (res.ok) persistMeta();
      ui.showScreen('meta', { meta: app.meta });
      break;
    }
    case 'select': {
      if (selectWeapon(app.meta, arg)) { app.audio.sfx('confirm'); persistMeta(); }
      ui.showScreen('meta', { meta: app.meta });
      break;
    }
    case 'vol': {
      const [kind, dir] = String(arg).split(':');
      const d = dir === '+' ? 0.1 : -0.1;
      if (kind === 'music') app.meta.audio.music = Math.max(0, Math.min(1, Math.round((app.meta.audio.music + d) * 10) / 10));
      else app.meta.audio.sfx = Math.max(0, Math.min(1, Math.round((app.meta.audio.sfx + d) * 10) / 10));
      app.audio.setVolumes(app.meta.audio.music, app.meta.audio.sfx);
      app.audio.sfx('click');
      persistMeta();
      ui.showScreen('meta', { meta: app.meta });
      break;
    }
    case 'card':
      pickCard(Number(arg));
      break;
    case 'resume':
      resumeGame();
      break;
    case 'abandon':
      abandonRun();
      break;
    case 'run-end-continue':
      app.audio.sfx('click');
      showMenu();
      break;
    default:
      break;
  }
}

// ----------------------------------------------------------------------------- main loop
function frame(ts) {
  requestAnimationFrame(frame);
  const now = ts / 1000;
  if (!app.lastTs) app.lastTs = now;
  let dtReal = now - app.lastTs;
  app.lastTs = now;
  if (!(dtReal > 0)) dtReal = 0.016;
  if (dtReal > 0.05) dtReal = 0.05;
  app.time += dtReal;

  const st = app.state;
  if (st === 'game' && app.run) {
    const run = app.run;
    let events = [];
    if (app.qaHold) {
      // QA fast-forward: world stepping is driven by __darksss.advanceBot, the loop only renders
    } else if (app.fx.hitstop > 0) {
      // hit-stop: world frozen, input edges stay latched
    } else {
      try {
        events = run.step(dtReal, app.input.get());
      } catch (e) {
        console.error('step error', e);
        app.ui.toast(`ОШИБКА: ${e.message}`, '#d96f6f', 3000);
      }
      app.input.endFrame();
    }
    if (events.length) handleEvents(events);
    if (app.state === 'game' && app.run) {
      app.fx.update(dtReal);
      // QA fast-forward: skip per-frame canvas draws (they dominate headless wall time); renderNow() draws on demand.
      if (!app.qaHold) app.renderer.draw(run, app.fx, app.time, dtReal);
      app.ui.updateHud(run);
      // bonfire embers
      app.emberTimer += dtReal;
      if (app.emberTimer > 0.09) {
        app.emberTimer = 0;
        const arena = run.arena;
        app.fx.embers(arena.spawnX, 22, 1, '#ffb347', 10);
        if (run.phase === 'combat' && run.biomeDef.key === 'foundry' && Math.random() < 0.6) {
          app.fx.embers(run.player.x + (Math.random() - 0.5) * app.renderer.W, 0, 1, '#ff7a2a', 60);
        }
      }
    }
  } else if (st === 'card' || st === 'pause') {
    if (app.run) {
      app.fx.update(dtReal * 0.35);
      app.renderer.draw(app.run, app.fx, app.time, dtReal * 0.25);
      app.ui.updateHud(app.run);
    }
  } else if (st === 'runEnd' || st === 'victory') {
    if (app.run) {
      app.fx.update(dtReal * 0.35);
      app.renderer.draw(app.run, app.fx, app.time, dtReal * 0.25);
    }
  } else {
    // menu / meta / boot: slow ambient preview of the game world
    if (app.preview) {
      const pv = app.preview;
      pv.arenaTime += dtReal * 0.5;
      pv.time += dtReal * 0.5;
      app.fx.update(dtReal);
      app.fx.trauma = 0;
      app.fx.flash = 0;
      app.renderer.draw(pv, app.fx, app.time, dtReal * 0.5);
      app.emberTimer += dtReal;
      if (app.emberTimer > 0.1) { app.emberTimer = 0; app.fx.embers(pv.arena.spawnX, 22, 1, '#ffb347', 12); }
    }
  }
}

// ----------------------------------------------------------------------------- boot
async function boot() {
  app.ui = new UI();
  app.ui.on = { action: onAction, gesture: () => { if (app.audio) app.audio.ensure(); } };
  app.storage = getStorage();
  app.meta = loadMeta(app.storage);
  app.fx = new Fx();
  app.audio = new AudioSys();
  app.audio.setVolumes(app.meta.audio.music, app.meta.audio.sfx);
  app.input = new Input();
  app.input.onPause = () => {
    if (app.state === 'game') pauseGame();
    else if (app.state === 'pause') resumeGame();
  };
  app.ui.showScreen('loading');
  app.state = 'boot';

  const canvas = document.getElementById('game');
  try {
    app.sprites = await loadAtlas();
  } catch (e) {
    console.error(e);
    app.ui.showScreen('error', { message: e.message });
    return;
  }
  app.renderer = new Renderer(canvas, app.sprites);
  window.addEventListener('resize', () => { app.renderer.resize(); });
  window.addEventListener('orientationchange', () => setTimeout(() => app.renderer.resize(), 120));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && app.state === 'game') pauseGame();
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  // menu background: a frozen preview of biome 1 at the bonfire
  try {
    app.preview = new Run({ seed: '777001', meta: defaultMeta() });
    app.preview.player.x = app.preview.arena.spawnX + 86;
    app.preview.player.state = 'idle';
    app.preview.player.facing = 1;
  } catch (e) {
    console.warn('preview failed', e);
  }

  showMenu();
  requestAnimationFrame(frame);

  // QA / docs hook (used by tools/web_check.mjs & tools/shoot_docs.mjs; not needed for gameplay)
  window.__darksss = {
    app,
    _bot: null,
    state() {
      const r = app.run;
      const b = r && r.boss;
      return {
        state: app.state, screen: app.ui.lastScreen,
        biome: r ? r.biomeIndex : null, arena: r ? r.arenaIndex : null, kind: r ? r.arena.kind : null, count: r ? r.biome.arenaCount : 0,
        phase: r ? r.phase : null, hp: r ? Math.round(r.player.hp) : null, time: r ? Math.round(r.time * 10) / 10 : null,
        enemies: r ? r.enemies.filter((e) => e.alive).length : 0,
        enemyWindup: r ? r.enemies.some((e) => e.alive && e.state === 'windup') : false,
        enemyActive: r ? r.enemies.some((e) => e.alive && e.state === 'active') : false,
        souls: r ? r.souls : 0,
        cards: r ? r.cardsTaken.slice() : [],
        boss: b ? { hp: Math.round(b.hp), max: b.maxHp, phase: b.phase, state: b.state, attack: b.attack ? b.attack.id : null, isBoss: !!b.isBoss, awake: !!b.awake } : null,
      };
    },
    renderNow() {
      const r = app.run;
      if (!r) return;
      app.renderer.draw(r, app.fx, app.time, 1 / 60);
      app.ui.updateHud(r);
    },
    async botCard() {
      if (!this._bot) {
        const m = await import('./core/bot_core.js');
        this._bot = new m.Bot();
      }
      return this._bot.chooseCard(app.run);
    },
    // Fast-forward the real game loop with the deterministic balance bot as the input source
    // (events, fx, HUD, cards, rewards all go through the normal handlers). QA/docs only.
    async advanceBot(steps) {
      if (!this._bot) {
        const m = await import('./core/bot_core.js');
        this._bot = new m.Bot();
      }
      const run = app.run;
      if (!run) return null;
      const dt = 1 / 60;
      for (let i = 0; i < steps; i++) {
        if (app.state !== 'game' || app.run !== run) break;
        if (run.phase === 'card' || run.phase === 'runOver' || run.phase === 'victory') break;
        let events = [];
        try {
          events = run.step(dt, this._bot.think(run, dt));
        } catch (e) {
          console.error('advanceBot step error', e);
          break;
        }
        if (events.length) handleEvents(events);
        app.fx.update(dt);
      }
      return this.state();
    },
  };

  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol) && !location.search.includes('nosw')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
  }
}

boot().catch((e) => {
  console.error(e);
  const el = document.getElementById('screens');
  if (el) el.innerHTML = `<div class="panel center"><h2 class="neon-red">ОШИБКА</h2><p class="dim">${String(e && e.message || e)}</p></div>`;
});
