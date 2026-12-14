// DOM UI: HUD, touch overlay, screens (menu / meta / cards / pause / death / victory), toasts.
import { CARDS, WEAPONS, UPGRADES, UPGRADE_IDS, PLAYER, WEAPON_UNLOCK_COST } from './core/data_core.js';
import { upgradeCost } from './core/meta_core.js';

const UNLOCK_COST = WEAPON_UNLOCK_COST;

const CARD_ICONS = {
  vigor: '❤', endurance: '⚡', flask: '✚', sharp: '⚔', heavy_hand: '✦', quick_roll: '➤',
  blood_rite: '☩', adrenaline: '≋', thorns: '✸', executioner: '☠', iron_skin: '⬢',
  soul_harvest: '◈', momentum: '»', ember_blood: '♨',
};
const CARD_COLORS = {
  vigor: '#ff5570', endurance: '#ffd84a', flask: '#ff9b3d', sharp: '#4de3ff', heavy_hand: '#ff8a3c',
  quick_roll: '#35ff9a', blood_rite: '#c06bff', adrenaline: '#35ff9a', thorns: '#ff6b6b',
  executioner: '#ff3b5c', iron_skin: '#9fb4c8', soul_harvest: '#c9a1ff', momentum: '#19d9ff', ember_blood: '#ff7a1a',
};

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
      <div class="menu-hint dim">Касания: стик слева · ⚔ лёгкая · 🔥 тяжёлая (держать) · ➤ рывок · ✚ фляга. Клавиатура: A/D, J, K, L, E, Esc</div>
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
    const wRows = Object.values(WEAPONS).map((w) => {
      const owned = m.unlockedWeapons.includes(w.id);
      const selected = m.selectedWeapon === w.id;
      let btn;
      if (!owned) {
        const cost = UNLOCK_COST[w.id] ?? 0;
        btn = `<button class="btn small ${m.ashes < cost ? 'off' : ''}" data-action="unlock" data-arg="${w.id}" ${m.ashes < cost ? 'disabled' : ''}>◈ ${cost}</button>`;
      } else if (selected) {
        btn = '<span class="tag on">ВЫБРАНО</span>';
      } else {
        btn = `<button class="btn small" data-action="select" data-arg="${w.id}">ВЫБРАТЬ</button>`;
      }
      return `<div class="row ${selected ? 'selected' : ''}">
        <div class="row-main"><div class="row-name">${w.name}</div><div class="row-desc">${w.desc}${owned ? '' : ' · не открыто'}</div></div>
        ${btn}
      </div>`;
    }).join('');
    return `
    <div class="panel meta-panel">
      <div class="panel-head">
        <h2 class="neon-gold">МЕТА-ПРОГРЕСС</h2>
        <div class="ashes">◈ ПЕПЕЛ: <b>${m.ashes}</b></div>
      </div>
      <div class="meta-cols">
        <div class="meta-col">
          <h3>ПОСТОЯННЫЕ УЛУЧШЕНИЯ</h3>
          ${upRows}
        </div>
        <div class="meta-col">
          <h3>ОРУЖИЕ</h3>
          ${wRows}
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

  tplCards(data) {
    const cards = data.cards;
    const inner = cards.map((id, i) => {
      const c = CARDS[id];
      const col = CARD_COLORS[id] || '#ffd84a';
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
