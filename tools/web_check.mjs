// Headless browser verification for DARKSSS (Playwright, Chromium via installed Chrome).
//   node tools/web_check.mjs [--url http://127.0.0.1:8000/index.html?nosw=1] [--out tmp/shots]
// Drives a real session with touch events: menu → new run → walk → combat → attack/roll/flask → pause → meta → etc.
// Captures screenshots into --out and prints console errors / page errors.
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
for (const p of PW_PATHS) {
  try { pw = require(p); break; } catch (e) { /* next */ }
}
if (!pw) { console.error('playwright module not found'); process.exit(2); }

const args = process.argv.slice(2);
const getArg = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const URL = getArg('--url', 'http://127.0.0.1:8000/index.html?nosw=1');
const OUT = path.resolve(getArg('--out', 'tmp/shots'));
const ONLY = getArg('--only', '');
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const consoleMsgs = [];

async function launch() {
  try {
    return await pw.chromium.launch({ channel: 'chrome', headless: true, args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required'] });
  } catch (e) {
    return await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-gpu'] });
  }
}

const browser = await launch();
const ctx = await browser.newContext({
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
});
const page = await ctx.newPage();
// Seed a v1 meta save before the app boots: proves the localStorage migration and gives the forge some ashes.
await page.addInitScript(() => {
  try {
    if (localStorage.getItem('darksss-meta-v1')) return;
    localStorage.setItem('darksss-meta-v1', JSON.stringify({
      version: 1, ashes: 400,
      upgrades: { hp: 1, stamina: 0, flask: 0, ember: 0, edge: 0 },
      unlockedWeapons: ['ember_blade', 'grave_cleaver'], selectedWeapon: 'ember_blade',
      stats: { runs: 3, wins: 1, bestBiome: 1, kills: 20, deaths: 1, totalSouls: 400, totalAshes: 220, bestTime: 420 },
      audio: { music: 0.55, sfx: 0.8 },
    }));
  } catch (e) { /* ignore */ }
});
page.on('console', (m) => {
  const t = `${m.type()}: ${m.text()}`;
  consoleMsgs.push(t);
  if (m.type() === 'error') errors.push(t);
});
page.on('pageerror', (e) => { errors.push(`pageerror: ${e.message}\n${e.stack || ''}`); });
page.on('requestfailed', (r) => { errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`); });

const shot = async (name) => {
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log('[shot]', name);
};
const state = async () => page.evaluate(() => ({
  screen: document.getElementById('screens').className || '(empty)',
  area: document.getElementById('area-label')?.textContent || '',
  hp: document.getElementById('hp-text')?.textContent || '',
  souls: document.getElementById('souls-val')?.textContent || '',
  embers: document.getElementById('embers-val')?.textContent || '',
  flask: document.getElementById('flask-count')?.textContent || '',
  bossVisible: !document.getElementById('boss-bar')?.classList.contains('hidden'),
  bossName: document.getElementById('boss-name')?.textContent || '',
  bossW: document.getElementById('boss-fill')?.style.width || '',
  hudHidden: document.getElementById('hud')?.classList.contains('hidden'),
  title: document.title,
}));

// helpers to drive input via the same DOM the touch UI uses
const tapEl = async (selector) => {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const box = await loc.boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
};
const holdEl = async (selector, ms) => {
  const box = await page.locator(selector).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.evaluate(({ x, y, sel }) => {
    const el = document.querySelector(sel);
    const opts = { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
  }, { x, y, sel: selector });
  await sleep(ms);
  await page.evaluate(({ x, y, sel }) => {
    const el = document.querySelector(sel);
    const opts = { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y };
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new PointerEvent('lostpointercapture', opts));
  }, { x, y, sel: selector });
};
// hold the stick to the right for ms (uses the zone pointer events)
const walk = async (dir, ms) => {
  const zone = await page.locator('#stick-zone').boundingBox();
  const ox = zone.x + 90;
  const oy = zone.y + zone.height * 0.6;
  await page.evaluate(({ ox, oy, dir }) => {
    const z = document.getElementById('stick-zone');
    const mk = (type, cx, cy) => new PointerEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: cx, clientY: cy });
    z.dispatchEvent(mk('pointerdown', ox, oy));
    z.dispatchEvent(mk('pointermove', ox + 44 * dir, oy));
  }, { ox, oy, dir });
  await sleep(ms);
  await page.evaluate(({ ox, oy, dir }) => {
    const z = document.getElementById('stick-zone');
    z.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: ox + 44 * dir, clientY: oy }));
  }, { ox, oy, dir });
};
const walkRight = async (ms) => walk(1, ms);

try {
  await page.goto(URL, { waitUntil: 'load' });
  await sleep(1800);
  console.log('[state] menu', JSON.stringify(await state()));
  await shot('01-menu');

  if (!ONLY || ONLY === 'menu') {
    // meta screen
    await tapEl('[data-action="meta"]');
    await sleep(500);
    await shot('02-meta');
    const migrated = await page.evaluate(() => ({
      version: window.__darksss.app.meta.version,
      ashes: window.__darksss.app.meta.ashes,
      weapon: window.__darksss.app.meta.equipment.weapon,
      armor: window.__darksss.app.meta.equipment.armor,
      relic: window.__darksss.app.meta.equipment.relic,
      unlocked: window.__darksss.app.meta.unlockedWeapons,
    }));
    console.log('[check] meta migrated to v2:', JSON.stringify(migrated));
    // forge: buy + equip an armour item through the real UI buttons
    await tapEl('[data-action="forge"]');
    await sleep(400);
    await shot('02b-forge');
    const before = await page.evaluate(() => ({ ashes: window.__darksss.app.meta.ashes, armorLvl: window.__darksss.app.meta.equipmentLevels.iron_plate }));
    await tapEl('[data-action="forge-buy"][data-arg="iron_plate"]');
    await sleep(300);
    await tapEl('[data-action="forge-equip"][data-arg="iron_plate"]');
    await sleep(300);
    const after = await page.evaluate(() => ({
      ashes: window.__darksss.app.meta.ashes,
      armorLvl: window.__darksss.app.meta.equipmentLevels.iron_plate,
      armor: window.__darksss.app.meta.equipment.armor,
      saved: JSON.parse(localStorage.getItem('darksss-meta-v1') || '{}').equipment,
    }));
    console.log('[check] forge buy+equip:', JSON.stringify({ before, after }));
    await shot('02c-forge-bought');
    await tapEl('[data-action="forge-back"]');
    await sleep(300);
    await tapEl('[data-action="back-menu"]');
    await sleep(400);
  }

  // new run
  await tapEl('[data-action="new-run"]');
  await sleep(1200);
  console.log('[state] run start', JSON.stringify(await state()));
  await shot('03-run-start');

  // regression: iOS Safari fires `resize` after the first frames (address bar collapse / rotation).
  // resize() drops the cached backgrounds; the next draw must rebuild them at the new size.
  // Used to pass the biome KEY (string) into buildBackground(def) → TypeError → black world forever.
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await sleep(500);
  const afterResize = await page.evaluate(() => {
    const r = window.__darksss.app.renderer;
    const c = r.canvas;
    const g = c.getContext('2d');
    let maxSum = 0;
    for (const fx of [0.25, 0.5, 0.75]) {
      const d = g.getImageData(Math.round(c.width * fx), Math.round(c.height * 0.45), 1, 1).data;
      maxSum = Math.max(maxSum, d[0] + d[1] + d[2]);
    }
    return { biome: r.lastBiome, bgs: r.bg.size, maxSum };
  });
  console.log('[check] resize after first draw:', JSON.stringify(afterResize));
  if (afterResize.bgs < 1 || afterResize.maxSum < 30) {
    errors.push(`resize after first draw: world not redrawn ${JSON.stringify(afterResize)}`);
  }
  await shot('03b-after-resize');

  // walk to the right to trigger combat
  await walkRight(950);
  await sleep(250);
  await walkRight(900);
  await sleep(500);
  console.log('[state] after walking', JSON.stringify(await state()));
  await shot('04-combat');

  // fight: light attacks, dodge, flask when hurt, a charged heavy
  const fightLoop = async (maxSteps) => {
    for (let i = 0; i < maxSteps; i++) {
      const s = await state();
      if (s.hudHidden) return s;
      await tapEl('#btn-attack');
      await sleep(210);
      if (i === 3) { await shot('05-fight'); }
      if (i === 4) { await holdEl('#btn-heavy', 380); await sleep(420); await shot('06-heavy'); }
      const hpNow = parseInt((s.hp || '0').split('/')[0], 10);
      if (hpNow < 55 && s.flask !== '0') {
        await walk(-1, 380);
        await tapEl('#btn-flask');
        await sleep(950);
      } else if (i % 4 === 3) {
        // kite back a little so we do not stand in spikes
        await walk(-1, 240);
        await sleep(120);
      }
      if (i % 7 === 6) { await tapEl('#btn-roll'); await sleep(240); }
    }
    return state();
  };
  let stAfter = await fightLoop(34);
  if (stAfter.screen.includes('card')) {
    await shot('07-card');
    await tapEl('[data-action="card"][data-arg="0"]');
    await sleep(600);
    await shot('08-card-picked');
    stAfter = await state();
  }
  console.log('[state] after fight', JSON.stringify(stAfter));
  if (!stAfter.hudHidden) await shot('07-after-fight');
  if (stAfter.screen.includes('runEnd') || stAfter.screen.includes('victory')) {
    console.log('[info] run ended during scripted fight');
    await shot('08-run-end');
  } else {
    // pause → resume → pause → abandon (snapshot)
    var hasContinue = false;
    await tapEl('#btn-pause');
    await sleep(400);
    console.log('[state] pause', JSON.stringify(await state()));
    await shot('09-pause');
    await tapEl('[data-action="resume"]');
    await sleep(300);
    await tapEl('#btn-pause');
    await sleep(300);
    await tapEl('[data-action="abandon"]');
    await sleep(700);
    console.log('[state] menu after abandon', JSON.stringify(await state()));
    await shot('10-menu-continue');
    hasContinue = await page.evaluate(() => !!document.querySelector('[data-action="continue"]'));
    console.log('[check] continue button present after abandon:', hasContinue);
  }
  if (hasContinue) {
    // reload the page: menu must still offer ПРОДОЛЖИТЬ (localStorage persistence)
    await page.reload({ waitUntil: 'load' });
    await sleep(1600);
    const stillHas = await page.evaluate(() => !!document.querySelector('[data-action="continue"]'));
    console.log('[check] continue after reload:', stillHas);
    await shot('11-menu-after-reload');
    await tapEl('[data-action="continue"]');
    await sleep(1000);
    console.log('[state] continued run', JSON.stringify(await state()));
    await shot('12-continued');
    await walkRight(450);
    await sleep(400);
    await shot('13-continued-walk');
  }


} catch (e) {
  errors.push('script: ' + e.message);
}

console.log('\n=== console errors (' + errors.length + ') ===');
for (const e of errors.slice(0, 30)) console.log(e);
console.log('=== console log tail ===');
for (const m of consoleMsgs.slice(-6)) console.log(m);
await browser.close();
process.exit(errors.length ? 1 : 0);
