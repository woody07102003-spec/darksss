// Touch (floating left stick + right hex buttons) and keyboard input → per-frame input snapshot.
// Edge flags (attack/heavy/roll/heal) stay latched until endFrame() so presses during hit-stop are never lost.
export class Input {
  constructor() {
    this.state = { move: 0, attack: false, attackHeld: false, heavy: false, heavyHeld: false, roll: false, heal: false, jump: false };
    this.stick = { id: null, ox: 0, oy: 0, hold: 0 };
    this.keys = { left: false, right: false };
    this.kb = { attack: false, heavy: false };
    this.onPause = null;
    this._lastDx = 0;
    this.zone = document.getElementById('stick-zone');
    this.base = document.getElementById('stick-base');
    this.knob = document.getElementById('stick-knob');
    this._bindStick();
    this._bindButtons();
    this._bindKeyboard();
  }

  _bindStick() {
    const zone = this.zone;
    if (!zone) return;
    const radius = 46;
    const place = (x, y) => {
      const r = zone.getBoundingClientRect();
      const pad = 52;
      this.stick.ox = Math.max(r.left + pad, Math.min(r.left + r.width - pad, x));
      this.stick.oy = Math.max(r.top + pad, Math.min(r.top + r.height - pad, y));
      if (this.base) {
        this.base.style.left = `${this.stick.ox - r.left}px`;
        this.base.style.top = `${this.stick.oy - r.top}px`;
        this.base.classList.add('active');
      }
      this._moveKnob(0);
    };
    zone.addEventListener('pointerdown', (e) => {
      if (this.stick.id !== null) return;
      e.preventDefault();
      this.stick.id = e.pointerId;
      try { zone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      place(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stick.id) return;
      e.preventDefault();
      const dx = e.clientX - this.stick.ox;
      const dy = e.clientY - this.stick.oy;
      const len = Math.hypot(dx, dy) || 1;
      const cl = Math.min(radius, len);
      this.stick.hold = cl / radius;
      this._lastDx = dx;
      this._moveKnob((dx / len) * cl, (dy / len) * cl);
    });
    const end = (e) => {
      if (e.pointerId !== this.stick.id) return;
      this.stick.id = null;
      this.stick.hold = 0;
      this._lastDx = 0;
      if (this.base) this.base.classList.remove('active');
      this._moveKnob(0, 0);
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
  }

  _moveKnob(x, y) {
    if (!this.knob) return;
    this.knob.style.transform = `translate(calc(-50% + ${(x || 0).toFixed(1)}px), calc(-50% + ${(y || 0).toFixed(1)}px))`;
  }

  _bindButtons() {
    const bind = (id, edgeKey, heldKey) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.add('down');
        this.state[edgeKey] = true;
        if (heldKey) this.state[heldKey] = true;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      });
      const up = (e) => {
        el.classList.remove('down');
        if (heldKey) this.state[heldKey] = false;
        void e;
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    bind('btn-attack', 'attack', 'attackHeld');
    bind('btn-heavy', 'heavy', 'heavyHeld');
    bind('btn-roll', 'roll', null);
    bind('btn-jump', 'jump', null);
    bind('btn-flask', 'heal', null);
    const pause = document.getElementById('btn-pause');
    if (pause) pause.addEventListener('click', (e) => { e.preventDefault(); if (this.onPause) this.onPause(); });
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'a' || k === 'arrowleft') this.keys.left = true;
      else if (k === 'd' || k === 'arrowright') this.keys.right = true;
      else if (k === 'j' || k === 'z' || k === ' ') { if (!this.kb.attack) this.state.attack = true; this.kb.attack = true; this.state.attackHeld = true; }
      else if (k === 'k' || k === 'x') { if (!this.kb.heavy) this.state.heavy = true; this.kb.heavy = true; this.state.heavyHeld = true; }
      else if (k === 'l' || k === 'shift') { if (!e.repeat) this.state.roll = true; }
      else if (k === 'w' || k === 'arrowup') { if (!e.repeat) this.state.jump = true; }
      else if (k === 'e' || k === 'q') { if (!e.repeat) this.state.heal = true; }
      else if (k === 'escape' || k === 'p') { if (!e.repeat && this.onPause) this.onPause(); }
      if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'a' || k === 'arrowleft') this.keys.left = false;
      else if (k === 'd' || k === 'arrowright') this.keys.right = false;
      else if (k === 'j' || k === 'z' || k === ' ') { this.kb.attack = false; this.state.attackHeld = false; }
      else if (k === 'k' || k === 'x') { this.kb.heavy = false; this.state.heavyHeld = false; }
    });
    window.addEventListener('blur', () => this.reset());
  }

  get() {
    let move = 0;
    if (this.stick.hold > 0.28) move = Math.sign(this._lastDx || 0);
    if (move === 0) move = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    return { ...this.state, move };
  }

  endFrame() {
    this.state.attack = false;
    this.state.heavy = false;
    this.state.roll = false;
    this.state.heal = false;
    this.state.jump = false;
  }

  reset() {
    this.state = { move: 0, attack: false, attackHeld: false, heavy: false, heavyHeld: false, roll: false, heal: false, jump: false };
    this.keys.left = false;
    this.keys.right = false;
    this.kb.attack = false;
    this.kb.heavy = false;
    this.stick.id = null;
    this.stick.hold = 0;
    this._lastDx = 0;
    if (this.base) this.base.classList.remove('active');
    this._moveKnob(0, 0);
    document.querySelectorAll('.touch-btn.down').forEach((b) => b.classList.remove('down'));
  }
}
