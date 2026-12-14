// Documentation screenshots for DARKSSS: real browser, real renderer, real UI.
// Plays a whole run in-browser with the deterministic balance bot as input (window.__darksss.advanceBot),
// and takes real touch inputs for menus/cards/pause. Output: docs/screens/*.png (1266x585, downscaled by tools/resize_shots.py).
//   node tools/shoot_docs.mjs [--url http://127.0.0.1:8000/index.html?nosw=1] [--seed 2111] [--raw tmp/rawshots]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(import.meta.url);
const PW_PATHS = [
  path.join(os.homedir(), '.local/lib/node_modules/@playwright/cli/node_modules/playwright'),
  'playwright',
];
let pw = null;
for (const p of PW_PATHS) { try { pw = require(p); break; } catch (e) { /* next */ } }
if (!pw) { console.error('playwright module not found'); process.exit(2); }

const args = process.argv.slice(2);
const getArg = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const URL = getArg('--url', 'http://127.0.0.1:8000/index.html?nosw=1');
const SEED = getArg('--seed', '1001');
const RAW = path.resolve(getArg('--raw', 'tmp/rawshots'));
mkdirSync(RAW, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await pw.chromium.launch({ channel: 'chrome', headless: true, args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required'] }).catch(() => pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-gpu'] }));
const ctx = await browser.newContext({
  viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 },
  deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'ru-RU',
});
const page = await ctx.newPage();
// Seed a v1 meta save with some ashes so the meta/forge screenshots show prices and levels (migrated on load).
await page.addInitScript(() => {
  try {
    if (localStorage.getItem('darksss-meta-v1')) return;
    localStorage.setItem('darksss-meta-v1', JSON.stringify({
      version: 1, ashes: 480,
      upgrades: { hp: 0, stamina: 0, flask: 0, ember: 0, edge: 0 },
      unlockedWeapons: ['ember_blade'], selectedWeapon: 'ember_blade',
      stats: { runs: 0, wins: 0, bestBiome: 0, kills: 0, deaths: 0, totalSouls: 0, totalAshes: 0, bestTime: 0 },
      audio: { music: 0.55, sfx: 0.8 },
    }));
  } catch (e) { /* ignore */ }
});
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

let shotCount = 0;
const shot = async (name) => {
  // QA fast-forward skips per-frame canvas draws; paint the current frame on demand before capturing.
  await page.evaluate(() => { if (window.__darksss && window.__darksss.renderNow) window.__darksss.renderNow(); }).catch(() => {});
  await sleep(120);
  await page.screenshot({ path: path.join(RAW, `${name}.png`) });
  shotCount++;
  console.log('[shot]', name);
};
const tapSel = async (sel) => {
  const loc = page.locator(sel).first();
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const box = await loc.boundingBox();
  if (!box) throw new Error('no box for ' + sel);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
};
const st = () => page.evaluate(() => window.__darksss.state());
const adv = (n) => page.evaluate((k) => window.__darksss.advanceBot(k), n);

try {
  await page.goto(`${URL}&seed=${SEED}`, { waitUntil: 'load' });
  await sleep(2200);
  await shot('01-menu');
  await tapSel('[data-action="meta"]');
  await sleep(500);
  await shot('02-meta');
  await tapSel('[data-action="forge"]');
  await sleep(500);
  await shot('02-forge');
  await tapSel('[data-action="forge-back"]');
  await sleep(350);
  await tapSel('[data-action="back-menu"]');
  await sleep(400);
  // freeze the rAF world stepping BEFORE the run starts: the bot drives the world from step 0
  // through __darksss.advanceBot, so the in-browser run matches `node tools/bot_run.js` step for step.
  await page.evaluate(() => { window.__darksss.app.qaHold = true; });
  await tapSel('[data-action="new-run"]');
  await sleep(1400);
  await shot('03-run-start');

  // ---- play the whole run in-browser with the bot; capture milestones ----
  const want = {
    combat: true, cards: true, foundry: true, warden: true, boss1: true, boss2: true, core: true, victory: true,
  };
  let last = await st();
  let steps = 0;
  const t0 = Date.now();
  while (steps < 90000 && Date.now() - t0 < 860000) {
    let s;
    const scr = await page.evaluate(() => document.getElementById('screens').className || '');
    if (scr.includes('screen-card')) {
      if (want.cards) { await shot('05-cards'); want.cards = false; }
      const pick = await page.evaluate(() => window.__darksss.botCard());
      await tapSel(`[data-action="card"][data-arg="${pick}"]`);
      await sleep(350);
      continue;
    }
    if (scr.includes('screen-victory')) {
      await sleep(400);
      await shot('12-victory');
      want.victory = false;
      break;
    }
    if (scr.includes('screen-runEnd')) {
      console.log('[warn] bot run ended without victory at', JSON.stringify(await st()));
      await shot('12-runEnd');
      break;
    }
    if (want.combat && last.phase === 'combat' && last.kind === 'combat' && last.enemies >= 2 && last.enemyWindup) {
      // step a few frames so the telegraph is mid-swing, then shoot
      await adv(4);
      await shot('04-combat');
      want.combat = false;
    }
    if (want.foundry && last.biome === 1 && last.phase === 'explore' && last.arena % 2 === 0) {
      await adv(10);
      await shot('06-foundry');
      want.foundry = false;
    }
    if (want.warden && last.kind === 'miniboss' && last.boss && last.boss.awake && last.boss.hp < last.boss.max * 0.85) {
      await adv(3);
      await shot('07-warden');
      want.warden = false;
    }
    if (want.boss1 && last.kind === 'boss' && last.boss && last.boss.awake && last.boss.phase === 1 && last.boss.state === 'windup') {
      await adv(2);
      await shot('08-boss-phase1');
      want.boss1 = false;
    }
    if (want.boss2 && last.kind === 'boss' && last.boss && last.boss.phase === 2) {
      // wait for a windup in phase 2 so the shot shows the attack telegraph
      let k = 0;
      while (k < 60) { const t = await st(); if (t.boss && t.boss.state === 'windup' && t.boss.attack === 'rain') break; await adv(3); k++; }
      await adv(4);
      await shot('09-boss-phase2');
      want.boss2 = false;
    }
    if (want.core && last.biome === 2 && last.phase === 'combat' && last.kind === 'combat' && last.enemies >= 2) {
      await adv(6);
      await shot('10-core-biome');
      want.core = false;
    }
    const nearBoss = last.arena >= last.count || last.kind === 'boss' || last.kind === 'miniboss';
    const chunk = nearBoss ? 4 : 30;
    s = await adv(chunk);
    steps += chunk;
    if (s) last = s;
    if (steps % 2600 < 6) console.log('[progress]', JSON.stringify({ t: last.time, biome: last.biome, arena: last.arena, kind: last.kind, phase: last.phase, hp: last.hp, enemies: last.enemies, boss: last.boss }));
  }
  console.log('[done] steps', steps, 'wall', Math.round((Date.now() - t0) / 1000) + 's', 'shots', shotCount);
  console.log('[final]', JSON.stringify(await page.evaluate(() => ({ s: window.__darksss.state(), meta: window.__darksss.app.meta.ashes, stats: window.__darksss.app.meta.stats }))));
} catch (e) {
  errors.push('script: ' + e.message);
}

console.log('=== errors (' + errors.length + ') ===');
for (const e of errors.slice(0, 20)) console.log(e);
await browser.close();
process.exit(errors.length ? 1 : 0);
