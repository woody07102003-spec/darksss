// DOM UI: HUD, touch overlay, screens (menu / meta / cards / pause / death / victory), toasts.
import { CARDS, WEAPONS, UPGRADES, UPGRADE_IDS, PLAYER, WEAPON_UNLOCK_COST, EQUIPMENT, EQUIP_SLOTS } from './core/data_core.js';
import { upgradeCost, itemCost } from './core/meta_core.js';

const UNLOCK_COST = WEAPON_UNLOCK_COST;

const CARD_ICONS = {
  vigor: '❤', endurance: '⚡', flask: '✚', sharp: '⚔', heavy_hand: '✦', quick_roll: '➤',
  blood_rite: '☩', adrenaline: '≋', thorns: '✸', executioner: '☠', iron_skin: '⬢',
  soul_harvest: '◈', momentum: '»', ember_blood: '♨',
};
// Muted palette: cold steel, bone white, ember amber, dried blood — no neon.
const CARD_COLORS = {
  vigor: '#c96a6a', endurance: '#d8c08a', flask: '#d99a5b', sharp: '#a9d4de', heavy_hand: '#d99a5b',
  quick_roll: '#9fc4b4', blood_rite: '#b58a8a', adrenaline: '#9fc4b4', thorns: '#c98f7a',
  executioner: '#c96a6a', iron_skin: '#9fb4ba', soul_harvest: '#b9c7cc', momentum: '#a9d4de', ember_blood: '#d98a4a',
};

const SLOT_TITLES = { weapon: 'ОРУЖИЕ', armor: 'БРОНЯ', relic: 'РЕЛИКВИЯ' };

function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class UI {
  constructor() {
    this.hud = document.getElementById('hud');
    this.touch = document.getElementById('touch');
    this.screens = document.getElementById('screens');
    this.el = {
      hpFill: document.getElementById('hp-fill'),
      hpText: document.getElementById('hp-text'),
      stFill: document.getElementById('stamina-fill'),
      area: document.getElementById('area-label'),
      bossBar: document.getElementById('boss-bar'),
      bossName: document.getElementById('boss-name'),
      bossFill: document.getElementById('boss-fill'),
      souls: document.getElementById('souls-val'),
      embers: document.getElementById('embers-val'),
      flaskCount: document.getElementById('flask-count'),
      weapon: document.getElementById('weapon-name'),
      gear: document.getElementById('gear-line'),
      toast: document.getElementById('toast'),
      combo: document.getElementById('combo-label'),
      heavyCharge: document.getElementById('btn-heavy'),
    };
    this.on = {};
    this.lastScreen = null;
    this.toastTimer = null;
    this.screens.addEventListener('click', (e) => {
      const t = e.target.closest('[data-action]');
      if (!t) return;
      const action = t.dataset.action;
      const arg = t.dataset.arg;
      if (this.on.action) this.on.action(action, arg, t);
    });
    this.screens.addEventListener('pointerdown', () => {
      if (this.on.gesture) this.on.gesture();
    }, { passive: true });
  }

  setHudVisible(v) {
    this.hud.classList.toggle('hidden', !v);
    this.touch.classList.toggle('hidden', !v);
  }

  toast(text, color = '#ffe9a8', ms = 1800) {
    const el = this.el.toast;
    if (!el) return;
    el.textContent = text;
    el.style.color = color;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  combo(text) {
    const el = this.el.combo;
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._comboTimer);
    this._comboTimer = setTimeout(() => el.classList.remove('show'), 700);
  }

  updateHud(run) {
    const p = run.player;
    const hpR = Math.max(0, Math.min(1, p.hp / p.maxHp));
    const stR = Math.max(0, Math.min(1, p.stamina / p.maxStamina));
    if (this.el.hpFill) this.el.hpFill.style.width = `${(hpR * 100).toFixed(1)}%`;
    if (this.el.hpText) this.el.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    if (this.el.stFill) {
      this.el.stFill.style.width = `${(stR * 100).toFixed(1)}%`;
      this.el.stFill.classList.toggle('low', p.stamina < 20);
    }
    if (this.el.souls) this.el.souls.textContent = String(run.souls);
    if (this.el.embers) this.el.embers.textContent = String(run.embersLeft);
    if (this.el.flaskCount) this.el.flaskCount.textContent = String(p.flasks);
    if (this.el.weapon) this.el.weapon.textContent = p.weapon.name;
    if (this.el.gear) {
      const eq = run.meta?.equipment || {};
      const lv = run.meta?.equipmentLevels || {};
      const armor = EQUIPMENT[eq.armor];
      const relic = EQUIPMENT[eq.relic];
      const parts = [];
      if (armor) parts.push(`${armor.name} ${lv[eq.armor] || 1}`);
      if (relic) parts.push(`${relic.name} ${lv[eq.relic] || 1}`);
      this.el.gear.textContent = parts.join(' · ');
    }
    if (this.el.area) {
      const a = run.arena;
      const kind = a.kind === 'boss' ? 'БОСС' : a.kind === 'miniboss' ? 'МИНИ-БОСС' : 'ЯЧЕЙКА';
      this.el.area.textContent = `${run.biomeIndex + 1}-${run.arenaIndex + 1} · ${run.biome.name} · ${kind}`;
    }
    const b = run.boss;
    if (this.el.bossBar) {
      const show = !!b && b.awake && (b.alive || b.st < 2.2) && ['combat', 'cleared', 'dying', 'card'].includes(run.phase) === true && (b.alive || run.phase === 'combat' || run.phase === 'dying');
      this.el.bossBar.classList.toggle('hidden', !show);
      if (show) {
        this.el.bossName.textContent = b.isBoss ? `${run.biome.boss.name}${b.phase === 2 ? ' · ФАЗА II' : ''}` : b.def.name;
        const r = Math.max(0, b.hp / b.maxHp);
        this.el.bossFill.style.width = `${(r * 100).toFixed(1)}%`;
        this.el.bossFill.classList.toggle('phase2', b.phase === 2);
        this.el.bossBar.classList.toggle('phase2', b.phase === 2);
      }
    }
    if (this.el.heavyCharge) {
      const charging = p.state === 'heavyCharge';
      this.el.heavyCharge.classList.toggle('charging', charging);
      if (charging) this.el.heavyCharge.style.setProperty('--charge', `${Math.round((p.charge || 0) * 100)}%`);
    }
  }

  hideScreens() {
    this.screens.innerHTML = '';
    this.screens.className = '';
    this.lastScreen = null;
  }

  showScreen(name, data) {
    this.lastScreen = name;
    this.screens.className = `screen-${name}`;
    let html = '';
    if (name === 'menu') html = this.tplMenu(data);
    else if (name === 'meta') html = this.tplMeta(data);
    else if (name === 'forge') html = this.tplForge(data);
    else if (name === 'card') html = this.tplCards(data);
    else if (name === 'pause') html = this.tplPause(data);
    else if (name === 'runEnd') html = this.tplRunEnd(data, false);
    else if (name === 'victory') html = this.tplRunEnd(data, true);
    else if (name === 'loading') html = `<div class="panel center"><div class="loading">ПЕПЕЛ РАЗГОРАЕТСЯ…</div></div>`;
    else if (name === 'error') html = `<div class="panel center"><h2 class="neon-red">ОШИБКА ЗАГРУЗКИ</h2><p class="dim">${data?.message || ''}</p><p class="dim">Запустите через http-сервер: <code>python3 -m http.server 8000</code></p></div>`;
    this.screens.innerHTML = html;
  }

  tplMenu(data) {
    const m = data.meta;
    const hasRun = !!data.hasRun;
    const st = m.stats;
    return `
    <div class="menu-wrap">
      <div class="logo">
        <div class="logo-main">DARKSSS</div>
        <div class="logo-sub">ПЕПЕЛ И УГЛИ · SIDE-SCROLLING SOULSLIKE</div>
      </div>
      <div class="menu-buttons">
        <button class="btn primary" data-action="new-run">НОВЫЙ ЗАБЕГ</button>
        ${hasRun ? '<button class="btn" data-action="continue">ПРОДОЛЖИТЬ</button>' : ''}
        <button class="btn" data-action="meta">МЕТА-ПРОГРЕСС</button>
      </div>
      <div class="menu-foot">
        <span>◈ ПЕПЕЛ: <b>${m.ashes}</b></span>
        <span>ЗАБЕГОВ: ${st.runs} · ПОБЕД: ${st.wins} · ЛУЧШИЙ БИОМ: ${st.bestBiome + 1}</span>
        <span class="dim">СИД: ${data.seed}</span>
      </div>
      <div class="menu-hint dim">Касания: стик слева · атака · тяжёлая (держать) · рывок · фляга. Клавиатура: A/D, J, K, L, E, Esc</div>
    </div>`;
  }

  tplMeta(data) {
    const m = data.meta;
    const upRows = UPGRADES.map((u) => {
      const lvl = m.upgrades[u.id] || 0;
      const cost = upgradeCost(m, u.id);
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
      const label = cost === null ? 'МАКС' : `◈ ${cost}`;
      const dis = cost === null || m.ashes < cost ? 'disabled' : '';
      return `<div class="row">
        <div class="row-main"><div class="row-name">${u.name}</div><div class="row-desc">${u.desc}</div></div>
        <div class="pips">${pips}</div>
        <button class="btn small ${dis ? 'off' : ''}" data-action="buy" data-arg="${u.id}" ${dis}>${label}</button>
      </div>`;
    }).join('');
    const eq = m.equipment || {};
    const lv = m.equipmentLevels || {};
    const gearRows = EQUIP_SLOTS.map((slot) => {
      const item = EQUIPMENT[eq[slot]];
      if (!item) return '';
      return `<div class="row">
        <div class="row-main"><div class="row-name">${item.name}</div><div class="row-desc">${SLOT_TITLES[slot]} · ур. ${lv[item.id] || 1} · ${item.bonusText}</div></div>
      </div>`;
    }).join('');
    return `
    <div class="panel meta-panel">
      <div class="panel-head">
        <h2 class="title-gold">МЕТА-ПРОГРЕСС</h2>
        <div class="ashes">◈ ПЕПЕЛ: <b>${m.ashes}</b></div>
      </div>
      <div class="meta-cols">
        <div class="meta-col">
          <h3>ПОСТОЯННЫЕ УЛУЧШЕНИЯ</h3>
          ${upRows}
        </div>
        <div class="meta-col">
          <h3>ЭКИПИРОВКА</h3>
          ${gearRows}
          <div class="row">
            <button class="btn primary small" data-action="forge">КУЗНИЦА · ПОКУПКА И УЛУЧШЕНИЕ</button>
          </div>
          <h3 style="margin-top:10px">ЗВУК</h3>
          <div class="row">
            <div class="row-main"><div class="row-name">МУЗЫКА</div><div class="row-desc">${Math.round(m.audio.music * 100)}%</div></div>
            <button class="btn small" data-action="vol" data-arg="music:-">−</button>
            <button class="btn small" data-action="vol" data-arg="music:+">+</button>
          </div>
          <div class="row">
            <div class="row-main"><div class="row-name">ЭФФЕКТЫ</div><div class="row-desc">${Math.round(m.audio.sfx * 100)}%</div></div>
            <button class="btn small" data-action="vol" data-arg="sfx:-">−</button>
            <button class="btn small" data-action="vol" data-arg="sfx:+">+</button>
          </div>
          <div class="row stats-row">
            <div class="row-desc">Забегов: ${m.stats.runs} · Побед: ${m.stats.wins} · Убито: ${m.stats.kills} · Смертей: ${m.stats.deaths}<br>
            Всего пепла: ${m.stats.totalAshes} · Лучшее время победы: ${m.stats.bestTime ? fmtTime(m.stats.bestTime) : '—'}</div>
          </div>
        </div>
      </div>
      <div class="panel-foot">
        <button class="btn" data-action="back-menu">НАЗАД</button>
      </div>
    </div>`;
  }

  tplForge(data) {
    const m = data.meta;
    const eq = m.equipment || {};
    const lv = m.equipmentLevels || {};
    const cols = EQUIP_SLOTS.map((slot) => {
      const items = Object.values(EQUIPMENT).filter((it) => it.slot === slot);
      const rows = items.map((it) => {
        const level = lv[it.id] || 0;
        const owned = level >= 1;
        const equipped = eq[slot] === it.id;
        const cost = itemCost(m, it.id);
        const pips = Array.from({ length: it.maxLevel }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('');
        const canAfford = cost !== null && m.ashes >= cost;
        let buyBtn;
        if (!owned) {
          buyBtn = `<button class="btn small ${canAfford ? '' : 'off'}" data-action="forge-buy" data-arg="${it.id}" ${canAfford ? '' : 'disabled'}>КУПИТЬ ◈${it.buyCost}</button>`;
        } else {
          const up = cost === null
            ? '<span class="tag max">МАКС</span>'
            : `<button class="btn small ${canAfford ? '' : 'off'}" data-action="forge-buy" data-arg="${it.id}" ${canAfford ? '' : 'disabled'}>УЛУЧШИТЬ ◈${cost}</button>`;
          const wear = equipped
            ? '<span class="tag on">НАДЕТО</span>'
            : `<button class="btn small" data-action="forge-equip" data-arg="${it.id}">НАДЕТЬ</button>`;
          buyBtn = `${wear}${up}`;
        }
        return `<div class="forge-item ${equipped ? 'selected' : ''}">
          <div class="forge-item-head">
            <span class="row-name">${it.name}</span>
            <span class="pips">${pips}</span>
          </div>
          <div class="row-desc">${it.desc}</div>
          <div class="forge-bonus">${it.bonusText}${owned ? ` · ур. ${level}/${it.maxLevel}` : ' · не куплено'}</div>
          <div class="forge-actions">${buyBtn}</div>
        </div>`;
      }).join('');
      return `<div class="forge-col">
        <h3>${SLOT_TITLES[slot]}</h3>
        ${rows}
      </div>`;
    }).join('');
    return `
    <div class="panel forge-panel">
      <div class="panel-head">
        <h2 class="title-gold">КУЗНИЦА</h2>
        <div class="ashes">◈ ПЕПЕЛ: <b>${m.ashes}</b></div>
      </div>
      <div class="forge-cols">${cols}</div>
      <div class="panel-foot">
        <button class="btn" data-action="forge-back">НАЗАД</button>
      </div>
    </div>`;
  }

  tplCards(data) {
    const cards = data.cards;
    const inner = cards.map((id, i) => {
      const c = CARDS[id];
      const col = CARD_COLORS[id] || '#e6d3a8';
      return `<button class="card" data-action="card" data-arg="${i}" style="--card-col:${col}">
        <div class="card-icon">${CARD_ICONS[id] || '✦'}</div>
        <div class="card-name">${c.name}</div>
        <div class="card-desc">${c.desc}</div>
        <div class="card-take">ВЗЯТЬ</div>
      </button>`;
    }).join('');
    return `
    <div class="cards-wrap">
      <h2 class="neon-gold">ВЫБЕРИТЕ ОДНУ КАРТУ</h2>
      <div class="cards">${inner}</div>
    </div>`;
  }

  tplPause(data) {
    const run = data.run;
    return `
    <div class="panel pause-panel">
      <h2>ПАУЗА</h2>
      <div class="pause-stats">
        <div>${run.biome.name}</div>
        <div class="dim">${run.arenaIndex + 1} / ${run.biome.arenas.length} ячеек · ${fmtTime(run.time)} · ◈ ${run.souls}</div>
      </div>
      <div class="menu-buttons">
        <button class="btn primary" data-action="resume">ПРОДОЛЖИТЬ</button>
        <button class="btn" data-action="abandon">ВЫЙТИ В МЕНЮ (чекпоинт)</button>
      </div>
    </div>`;
  }

  tplRunEnd(s, victory) {
    const cards = (s.cards || []).map((id) => `<span class="mini-card">${CARD_ICONS[id] || '✦'} ${CARDS[id]?.name || id}</span>`).join(' ');
    return `
    <div class="panel end-panel ${victory ? 'win' : 'dead'}">
      <h1 class="${victory ? 'neon-gold' : 'neon-red'}">${victory ? 'ПЕПЕЛ ВНОВЬ ГОРИТ' : 'ПЕПЕЛ УГАС'}</h1>
      <div class="end-sub dim">${victory ? 'Пепельный Звонарь пал. Три биома пройдены.' : 'Угли иссякли. Забег окончен.'}</div>
      <div class="end-grid">
        <div><span>ВРЕМЯ</span><b>${fmtTime(s.time)}</b></div>
        <div><span>ДУШИ</span><b>${s.souls}</b></div>
        <div><span>УБИТО</span><b>${s.kills}</b></div>
        <div><span>СМЕРТЕЙ</span><b>${s.deaths}</b></div>
        <div><span>БИОМ</span><b>${s.biomeReached + 1} / 3</b></div>
        <div><span>КАРТЫ</span><b>${(s.cards || []).length}</b></div>
      </div>
      <div class="end-ashes">◈ НАЧИСЛЕНО ПЕПЛА: <b>${s.ashes}</b> <span class="dim">(души ${s.base} + биомы ${s.biomeBonus}${s.win ? ' + победа ' + s.win : ''})</span></div>
      <div class="end-cards">${cards}</div>
      <div class="panel-foot">
        <button class="btn primary" data-action="run-end-continue">К ПЕПЛУ</button>
      </div>
    </div>`;
  }
}

export { fmtTime, PLAYER, UPGRADE_IDS, WEAPONS };
