// All DOM/UI rendering. Game logic lives in game.js; this class turns view
// models into DOM and forwards every button via one delegated handler:
//   handlers.onAction(action, dataset, element)
// View-model text is already localized by the Game (loc.t), keeping this
// file free of gameplay text except labelled structure passed in by Game.

import { icon } from './icons.js';

export function stripEmoji(s) {
  return String(s ?? '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export class UI {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.loc = null;
    this.joy = { active: false, x: 0, y: 0, mag: 0 };
    this.touchBoat = { up: false, down: false, left: false, right: false };
    this._panelOpen = false;
    this._currentPanel = null;
  }

  t(key, params) { return this.loc ? this.loc.t(key, params) : key; }

  build(root) {
    root.insertAdjacentHTML('beforeend', `
    <div id="scene"></div>
    <div id="color-grade" aria-hidden="true"></div>

    <div id="hud" class="hidden">
      <div id="hud-topleft" class="hud-card">
        <div class="clock" id="hud-clock">07:00</div>
        <div class="sub" id="hud-day">Day 1</div>
        <div class="sub" id="hud-weather">—</div>
        <div class="sub"><span id="hud-tide-label">Tide</span>: <span id="hud-tide">—</span></div>
        <div class="tide-bar"><div id="hud-tide-fill" style="left:5%;width:50%"></div></div>
        <div class="sub" id="hud-tide-next"></div>
      </div>
      <div id="hud-topcenter" class="hud-card">
        <div id="compass">N</div>
        <div id="hud-objective"></div>
      </div>
      <div id="save-indicator" class="hud-card">${icon('check')}</div>
      <div id="hud-topright">
        <div id="hud-money" class="hud-card">₱0</div>
        <div class="hud-btn-row">
          <button class="icon-btn" data-hud="quests" title="Quests/Journal" aria-label="Quests">${icon('book')}</button>
          <button class="icon-btn" data-hud="encyclopedia" title="Encyclopedia" aria-label="Encyclopedia">${icon('fish')}</button>
          <button class="icon-btn" data-hud="map" title="Map (M)" aria-label="Map">${icon('map')}</button>
          <button class="icon-btn" data-hud="inventory" title="Inventory (I)" aria-label="Inventory">${icon('bag')}</button>
          <button class="icon-btn" data-hud="pause" title="Pause (Esc)" aria-label="Pause">${icon('pause')}</button>
        </div>
        <div id="minimap-wrap" class="hud-card"><canvas id="minimap" width="296" height="296"></canvas></div>
      </div>
      <div id="hud-air" class="hidden"><span>AIR</span><div class="hud-air-track"><div id="hud-air-fill"></div></div></div>
      <div id="hud-boat" class="hud-card hidden">
        <div class="row"><span data-l="fuel">Fuel</span><span id="boat-fuel-text">12.0L</span></div>
        <div class="gauge"><div id="boat-fuel-fill" style="width:60%"></div></div>
        <div class="row"><span data-l="hull">Hull</span><span id="boat-hull-text">78%</span></div>
        <div class="gauge hull"><div id="boat-hull-fill" style="width:78%"></div></div>
        <div class="row"><span id="boat-speed">0 kn</span><span id="boat-throttle"></span></div>
        <div class="row"><span>Makina</span><span id="boat-engine-text">—</span></div>
        <div id="boat-moored" style="color:#ffd98a;font-weight:800"></div>
        <div class="boat-actions">
          <button id="btn-engine" class="btn small engine-btn" type="button">Pull-start engine (R)</button>
          <button id="btn-seat" class="btn small seat-btn" type="button">Sit at helm</button>
          <button id="btn-baba" class="btn small primary baba-btn" data-l="baba_boat" type="button">Baba sa bangka</button>
        </div>
      </div>
      <div id="photo-flash"></div>
      <div id="debug-panel" class="hidden"></div>
      <div id="fishing-ui" class="hud-card hidden">
        <div class="fish-text" id="fishing-text"></div>
        <div class="reel-track" id="reel-track"><div class="reel-zone" id="reel-zone"></div><div class="reel-marker" id="reel-marker"></div></div>
        <button class="btn small primary" id="btn-reel" style="margin-top:10px">REEL</button>
      </div>
      <div id="tie-ui" class="hidden">
        <div class="hud-card">
          <div id="tie-text" style="font-weight:800;margin-bottom:6px"></div>
          <div class="progress-track"><div id="tie-fill" style="width:0%"></div></div>
        </div>
      </div>
      <div id="hud-prompt" class="hud-card hidden"></div>
      <div id="toasts"></div>
    </div>

    <div id="touch-controls">
      <div id="joy-base"><div id="joy-knob"></div></div>
      <div id="touch-boat">
        <div class="touch-boat-col">
          <button class="touch-btn secondary boat-btn" id="touch-seat" aria-label="Sit or stand at the helm">${icon('seat')}<small>UPO</small></button>
          <button class="touch-btn secondary boat-btn" id="touch-throttle-down" aria-label="Throttle down">${icon('chev-down')}<small>GAS−</small></button>
        </div>
        <div class="touch-boat-col">
          <button class="touch-btn secondary boat-btn" id="touch-pull" aria-label="Pull-start the engine">${icon('engine')}<small>HATAK</small></button>
          <button class="touch-btn boat-btn" id="touch-throttle-up" aria-label="Throttle up">${icon('chev-up')}<small>GAS+</small></button>
          <div class="touch-boat-row">
            <button class="touch-btn secondary boat-btn" id="touch-steer-left" aria-label="Steer left">${icon('chev-left')}<small>A</small></button>
            <button class="touch-btn secondary boat-btn" id="touch-steer-right" aria-label="Steer right">${icon('chev-right')}<small>D</small></button>
          </div>
        </div>
      </div>
      <div class="touch-btns">
        <button class="touch-btn" id="touch-interact" aria-label="Interact">${icon('hand')}<small>E</small></button>
        <button class="touch-btn secondary" id="touch-cast" aria-label="Cast or reel">${icon('cast')}<small>F</small></button>
        <button class="touch-btn secondary" id="touch-menu" aria-label="Menu">${icon('menu')}<small>MENU</small></button>
        <button class="touch-btn secondary" id="touch-dive" aria-label="Dive">${icon('fish')}<small>SISID</small></button>
      </div>
    </div>

    <div id="dialogue" class="hidden">
      <div class="dialogue-card">
        <div class="dialogue-name" id="dialogue-name"></div>
        <div class="dialogue-text" id="dialogue-text"></div>
        <div class="dialogue-options" id="dialogue-options"></div>
      </div>
    </div>

    <div id="narr-sub" class="hidden"></div>

    <div id="photo-ui" class="hidden">
      <span class="pf-corner tl"></span><span class="pf-corner tr"></span><span class="pf-corner bl"></span><span class="pf-corner br"></span>
      <div class="photo-bar">
        <span id="photo-hint"></span>
        <button id="photo-shutter" class="photo-shutter" aria-label="Shutter"></button>
        <span id="photo-count"></span>
      </div>
    </div>

    <div id="fade-black"></div>

    <div id="cine-ui" class="hidden">
      <div id="cine-text-wrap">
        <p id="cine-text"></p>
        <div class="cine-row">
          <span id="cine-next-hint"></span>
          <span id="intro-dots"></span>
          <button id="cine-skip" class="btn ghost small"></button>
        </div>
      </div>
    </div>

    <div id="panel-overlay" class="hidden">
      <div class="panel" role="dialog" aria-modal="true">
        <div class="panel-head">
          <h2 id="panel-title"></h2>
          <span class="money hidden" id="panel-money"></span>
          <button class="close-btn" id="panel-close" aria-label="Close">${icon('close')}</button>
        </div>
        <div class="panel-body" id="panel-body"></div>
      </div>
    </div>

    <div id="loading" class="screen">
      <div class="spinner-boat">${icon('boat')}</div>
      <h1 class="game-logo">ISLA<small>BUHAY SA DAGAT</small></h1>
      <div class="tagline" id="loading-text">Loading…</div>
      <div class="loading-bar"><div id="loading-fill"></div></div>
    </div>

    <div id="menu" class="screen hidden">
      <h1 class="game-logo">ISLA<small>BUHAY SA DAGAT</small></h1>
      <div class="tagline" id="menu-tagline"></div>
      <div class="menu-buttons">
        <button class="btn primary hidden" id="menu-continue"></button>
        <button class="btn" id="menu-new"></button>
        <button class="btn ghost" id="menu-intro"></button>
        <button class="btn ghost" id="menu-how"></button>
        <button class="btn ghost" id="menu-settings"></button>
        <button class="btn ghost" id="menu-credits"></button>
        <button class="btn ghost" id="menu-lang"></button>
      </div>
      <div class="version-note">ISLA MVP v0.1 — Isla San Isidro • banca “Bituin”</div>
    </div>
    `);
    this.el = {};
    root.querySelectorAll('[id]').forEach(n => { this.el[n.id] = n; });
    this._wire(root);
  }

  _wire(root) {
    const on = (id, ev, fn) => this.el[id]?.addEventListener(ev, fn);
    on('menu-continue', 'click', () => this.handlers.mainContinue?.());
    on('menu-new', 'click', () => this.handlers.mainNew?.());
    on('menu-how', 'click', () => this.handlers.showHelp?.());
    on('menu-settings', 'click', () => this.handlers.showSettings?.('menu'));
    on('menu-credits', 'click', () => this.handlers.showCredits?.());
    on('menu-lang', 'click', () => this.handlers.toggleLanguage?.());
    on('panel-close', 'click', () => this.closePanel());
    on('btn-reel', 'click', () => this.handlers.castReel?.());
    on('btn-baba', 'click', () => this.handlers.babaBoat?.());
    on('btn-seat', 'click', () => this.handlers.toggleBoatSeat?.());
    on('btn-engine', 'click', () => this.handlers.toggleEngine?.());
    const holdBoat = (id, key) => {
      const set = v => e => { e.preventDefault(); document.body.classList.add('touch'); this.touchBoat[key] = v; };
      on(id, 'pointerdown', set(true));
      on(id, 'pointerup', set(false));
      on(id, 'pointercancel', set(false));
      on(id, 'pointerleave', set(false));
      on(id, 'contextmenu', e => e.preventDefault());
    };
    holdBoat('touch-throttle-up', 'up');
    holdBoat('touch-throttle-down', 'down');
    holdBoat('touch-steer-left', 'left');
    holdBoat('touch-steer-right', 'right');
    on('touch-seat', 'pointerdown', e => { e.preventDefault(); this.handlers.toggleBoatSeat?.(); });
    on('touch-pull', 'pointerdown', e => { e.preventDefault(); this.handlers.toggleEngine?.(); });
    on('touch-interact', 'pointerdown', e => { e.preventDefault(); this.handlers.interact?.(); });
    on('touch-cast', 'pointerdown', e => { e.preventDefault(); this.handlers.castReel?.(); });
    on('touch-menu', 'pointerdown', e => { e.preventDefault(); this.handlers.openPause?.(); });
    on('menu-intro', 'click', () => this.handlers.playIntro?.());
    on('touch-dive', 'pointerdown', e => { e.preventDefault(); this.handlers.touchDive?.(true); });
    on('touch-dive', 'pointerup', e => { e.preventDefault(); this.handlers.touchDive?.(false); });
    on('touch-dive', 'pointerleave', e => { this.handlers.touchDive?.(false); });
    on('photo-shutter', 'click', () => this.handlers.photoShutter?.());
    on('cine-skip', 'click', () => this.handlers.introSkip?.());
    on('cine-ui', 'click', e => { if (e.target.id !== 'cine-skip') this.handlers.introNext?.(); });

    root.querySelectorAll('[data-hud]').forEach(b => {
      b.addEventListener('click', () => this.handlers.onHud?.(b.dataset.hud));
    });

    // delegated actions inside panels & dialogue
    const dispatch = (el) => {
      const node = el.closest('[data-act]');
      if (!node) return false;
      this.handlers.onAction?.(node.dataset.act, { ...node.dataset }, node);
      return true;
    };
    this.el['panel-body'].addEventListener('click', e => { dispatch(e.target); });
    this.el['dialogue-options'].addEventListener('click', e => { dispatch(e.target); });
    this.el['panel-body'].addEventListener('input', e => {
      const s = e.target.closest('[data-setting]');
      if (s) this.handlers.onSetting?.(s.dataset.setting, s, e.target);
    });
    this.el['panel-body'].addEventListener('change', e => {
      const s = e.target.closest('[data-setting]');
      if (s) this.handlers.onSetting?.(s.dataset.setting, s, e.target);
    });

    // joystick
    const base = this.el['joy-base'], knob = this.el['joy-knob'];
    let joyId = null;
    const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
    base.addEventListener('pointerdown', e => {
      joyId = e.pointerId; base.setPointerCapture(e.pointerId);
      document.body.classList.add('touch');
    });
    base.addEventListener('pointermove', e => {
      if (e.pointerId !== joyId) return;
      const r = base.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const len = Math.hypot(dx, dy), max = 42;
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      setKnob(dx, dy);
      this.joy.active = true; this.joy.x = dx / max; this.joy.y = dy / max;
      this.joy.mag = Math.min(1, Math.hypot(dx, dy) / max);
    });
    const endJoy = e => {
      if (e.pointerId !== joyId) return;
      joyId = null; this.joy = { active: false, x: 0, y: 0, mag: 0 }; setKnob(0, 0);
    };
    base.addEventListener('pointerup', endJoy);
    base.addEventListener('pointercancel', endJoy);
    window.addEventListener('touchstart', () => document.body.classList.add('touch'), { passive: true });
    // show touch controls immediately on phones/tablets (fine pointers keep mouse UI)
    if (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window) {
      document.body.classList.add('touch');
    }
    window.addEventListener('blur', () => { this.touchBoat = { up: false, down: false, left: false, right: false }; });
  }

  /* ----- screens ----- */
  setLoading(pct, text) {
    if (this.el['loading-fill']) this.el['loading-fill'].style.width = `${Math.round(pct * 100)}%`;
    if (text && this.el['loading-text']) this.el['loading-text'].textContent = text;
  }
  hideLoading() { this.el['loading']?.classList.add('hidden'); }
  showCine(text, idx, total, nextHint, skipLabel) {
    const scr = this.el['cine-ui'];
    if (!scr) return;
    scr.classList.remove('hidden');
    const t = this.el['cine-text'];
    t.textContent = text;
    t.classList.remove('play'); void t.offsetWidth; t.classList.add('play');
    this.el['cine-next-hint'].textContent = nextHint || '';
    this.el['cine-skip'].textContent = skipLabel || 'Skip';
    const dots = this.el['intro-dots'];
    if (dots) dots.innerHTML = Array.from({ length: total }, (_, i) => `<span class="intro-dot${i === idx - 1 ? ' on' : ''}"></span>`).join('');
  }
  hideCine() { this.el['cine-ui']?.classList.add('hidden'); }
  showSubtitle(text, ms = 4200) {
    const el = this.el['narr-sub'];
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this._subTimer);
    this._subTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }
  hideSubtitle() { this.el['narr-sub']?.classList.add('hidden'); }
  setPhotoMode(on, hint = '', count = 0) {
    document.body.classList.toggle('photo-mode', on);
    const ui = this.el['photo-ui'];
    if (ui) ui.classList.toggle('hidden', !on);
    if (on) {
      this.el['photo-hint'].textContent = hint;
      this.el['photo-count'].textContent = count ? `${count}` : '';
    }
  }
  fadeBlack(on, ms = 700) {
    const f = this.el['fade-black'];
    if (!f) return Promise.resolve();
    f.style.transitionDuration = ms + 'ms';
    f.style.opacity = on ? '1' : '0';
    return new Promise(r => setTimeout(r, on ? ms : 0));
  }

  showMenu(hasSave) {
    this.el['menu-tagline'].textContent = this.t('tagline');
    this.el['menu-continue'].innerHTML = `${icon('play')}<span>${esc(this.t('continue'))}</span>`;
    this.el['menu-continue'].classList.toggle('hidden', !hasSave);
    this.el['menu-new'].innerHTML = `${icon('sparkle')}<span>${esc(this.t('new_game'))}</span>`;
    if (this.el['menu-intro']) this.el['menu-intro'].innerHTML = `${icon('scroll')}<span>${esc(this.t('intro_replay'))}</span>`;
    this.el['menu-how'].innerHTML = `${icon('help')}<span>${esc(this.t('how_to_play'))}</span>`;
    this.el['menu-settings'].innerHTML = `${icon('gear')}<span>${esc(this.t('settings'))}</span>`;
    this.el['menu-credits'].innerHTML = `${icon('info')}<span>${esc(this.t('credits'))}</span>`;
    this.el['menu-lang'].innerHTML = `${icon('globe')}<span>${this.loc?.isFil ? 'English' : 'Filipino'}</span>`;
    this.el['menu']?.classList.remove('hidden');
  }
  hideMenu() { this.el['menu']?.classList.add('hidden'); }
  showHUD(v) { this.el['hud']?.classList.toggle('hidden', !v); }
  get hudVisible() { return this.el['hud'] && !this.el['hud'].classList.contains('hidden'); }

  /* ----- HUD ----- */
  updateHUD(vm) {
    const e = this.el;
    if (e['hud-clock']) e['hud-clock'].textContent = stripEmoji(vm.clockText);
    if (e['hud-day']) e['hud-day'].textContent = stripEmoji(vm.dayText);
    if (e['hud-weather']) e['hud-weather'].textContent = stripEmoji(vm.weatherText);
    if (e['hud-tide']) e['hud-tide'].textContent = stripEmoji(vm.tideText);
    if (e['hud-tide-next']) e['hud-tide-next'].textContent = vm.nextText;
    if (e['hud-tide-fill']) {
      const pct = Math.max(4, Math.min(96, vm.tidePct));
      e['hud-tide-fill'].style.left = `${(pct - 4) / 2}%`;
      e['hud-tide-fill'].style.width = `${Math.max(6, pct / 2)}%`;
    }
    if (e['hud-money']) e['hud-money'].innerHTML = `${icon('coin')}<span>${esc(stripEmoji(vm.moneyText))}</span>`;
    if (e['compass']) e['compass'].textContent = stripEmoji(vm.compassText);
    const boat = e['hud-boat'];
    if (boat) {
      boat.classList.toggle('hidden', !vm.boat?.visible);
      if (vm.boat?.visible) {
        e['boat-fuel-text'].textContent = vm.boat.fuelText;
        e['boat-fuel-fill'].style.width = `${vm.boat.fuelPct}%`;
        e['boat-fuel-fill'].style.background = vm.boat.fuelPct < 18 ? '#c0392b' : '';
        e['boat-hull-text'].textContent = vm.boat.conditionText;
        e['boat-hull-fill'].style.width = `${vm.boat.conditionPct}%`;
        e['boat-speed'].textContent = vm.boat.speedText;
        e['boat-throttle'].textContent = vm.boat.throttleText;
        e['boat-moored'].textContent = stripEmoji(vm.boat.mooredText || '');
        if (e['btn-seat']) {
          e['btn-seat'].textContent = vm.boat.seatText || e['btn-seat'].textContent;
          e['btn-seat'].classList.toggle('is-seated', !!vm.boat.seated);
        }
        if (e['boat-engine-text']) {
          e['boat-engine-text'].textContent = vm.boat.engineText || '';
          e['boat-engine-text'].classList.toggle('is-on', !!vm.boat.engineOn);
        }
        if (e['btn-engine']) {
          e['btn-engine'].textContent = vm.boat.engineButtonText || e['btn-engine'].textContent;
          e['btn-engine'].classList.toggle('is-on', !!vm.boat.engineOn);
        }
        if (e['touch-pull']) {
          e['touch-pull'].classList.toggle('is-off', !vm.boat.engineOn);
          const sm = e['touch-pull'].querySelector('small');
          if (sm) sm.textContent = vm.boat.engineOn ? 'OFF' : 'HATAK';
        }
      }
    }
    document.body.classList.toggle('on-boat', !!vm.boat?.visible);
    if (e['hud-tide-label']) e['hud-tide-label'].textContent = this.t('tide');
  }

  setObjective(text) { if (this.el['hud-objective']) this.el['hud-objective'].textContent = stripEmoji(text || ''); }
  setSaveIndicator(text) {
    const n = this.el['save-indicator'];
    if (!n) return;
    const failed = /fail|na-save|error|warning/i.test(String(text || ''));
    n.innerHTML = `${icon(failed ? 'warning' : 'check')}<span>${esc(stripEmoji(text))}</span>`; n.classList.add('show');
    clearTimeout(this._saveT); this._saveT = setTimeout(() => n.classList.remove('show'), 1600);
  }
  setDebug(text) {
    const n = this.el['debug-panel'];
    if (!n) return;
    n.classList.toggle('hidden', !text);
    if (text) n.textContent = text;
  }

  setPrompt(html) {
    const n = this.el['hud-prompt'];
    if (!n) return;
    if (!html) { n.classList.add('hidden'); return; }
    n.innerHTML = stripEmoji(html); n.classList.remove('hidden');
  }

  setAir(frac, visible) {
    const n = this.el['hud-air']; if (!n) return;
    n.classList.toggle('hidden', !visible);
    if (!visible) return;
    const f = Math.max(0, Math.min(1, frac || 0));
    const fill = this.el['hud-air-fill'];
    if (fill) fill.style.width = `${Math.round(f * 100)}%`;
    n.classList.toggle('low', f < 0.3);
  }

  toast(text, kind = 'info', ms = 4600) {
    const wrap = this.el['toasts']; if (!wrap) return;
    // merge duplicates: same message refreshes instead of stacking
    for (const child of [...wrap.children]) {
      if (child.dataset.txt === text) child.remove();
    }
    while (wrap.children.length >= 2) wrap.firstChild.remove();
    const div = document.createElement('div');
    div.className = `toast ${kind}`; div.innerHTML = stripEmoji(text);
    div.dataset.txt = text;
    wrap.appendChild(div);
    // hand-nailed signs are never perfectly straight
    setTimeout(() => { div.style.transform = `rotate(${(Math.random() * 1.8 - 0.9).toFixed(2)}deg)`; }, 260);
    setTimeout(() => { div.style.opacity = '0'; div.style.transition = 'opacity .4s'; setTimeout(() => div.remove(), 420); }, ms);
  }

  flashPhoto() {
    const n = this.el['photo-flash']; if (!n) return;
    n.classList.remove('go'); void n.offsetWidth; n.classList.add('go');
  }

  /* ----- fishing / tie ----- */
  showFishing({ text, zone = null, buttonLabel = 'REEL', waiting = false }) {
    const n = this.el['fishing-ui']; if (!n) return;
    n.classList.remove('hidden'); n.classList.toggle('waiting', waiting);
    this.el['fishing-text'].textContent = stripEmoji(text);
    this.el['btn-reel'].textContent = buttonLabel;
    if (zone) {
      this.el['reel-zone'].style.left = `${zone.start * 100}%`;
      this.el['reel-zone'].style.width = `${(zone.end - zone.start) * 100}%`;
    }
  }
  updateReel(progress) {
    if (this.el['reel-marker']) this.el['reel-marker'].style.left = `${progress * 100}%`;
  }
  hideFishing() { this.el['fishing-ui']?.classList.add('hidden'); }

  setTie(text, fraction) {
    const n = this.el['tie-ui']; if (!n) return;
    if (!text) { n.classList.add('hidden'); return; }
    n.classList.remove('hidden');
    this.el['tie-text'].textContent = text;
    this.el['tie-fill'].style.width = `${Math.round((fraction || 0) * 100)}%`;
  }

  /* ----- panels ----- */
  get panelOpen() { return this._panelOpen; }
  get currentPanel() { return this._currentPanel; }

  openPanel(id, title, bodyHTML, { moneyText = null, icon: iconName = null } = {}) {
    this._panelOpen = true; this._currentPanel = id;
    this.el['panel-title'].innerHTML = `${iconName ? icon(iconName) : ''}${esc(stripEmoji(title))}`;
    const money = this.el['panel-money'];
    if (moneyText) { money.textContent = moneyText; money.classList.remove('hidden'); }
    else money.classList.add('hidden');
    this.el['panel-body'].innerHTML = stripEmoji(bodyHTML);
    this.el['panel-body'].scrollTop = 0;
    this.el['panel-overlay'].classList.remove('hidden');
  }
  closePanel() {
    this._panelOpen = false; this._currentPanel = null;
    this.el['panel-overlay']?.classList.add('hidden');
    this.handlers.onPanelClosed?.();
  }
  refreshPanelBody(html) { if (this._panelOpen) this.el['panel-body'].innerHTML = stripEmoji(html); }

  updateCookMarker(progress) {
    const m = document.getElementById('cook-marker');
    if (m) m.style.left = `${progress * 100}%`;
  }

  /* ----- dialogue ----- */
  showDialogue({ name, text, options }) {
    this.el['dialogue-name'].textContent = name;
    this.el['dialogue-text'].textContent = text;
    this.el['dialogue-options'].innerHTML = options.map(o =>
      `<button class="mini-btn ${o.kind || ''}" data-act="${esc(o.act)}" ${o.id ? `data-id="${esc(o.id)}"` : ''}>${o.icon ? icon(o.icon) : ''}${esc(stripEmoji(o.label))}</button>`).join('');
    this.el['dialogue'].classList.remove('hidden');
  }
  hideDialogue() { this.el['dialogue']?.classList.add('hidden'); }
  get dialogueOpen() { return this.el['dialogue'] && !this.el['dialogue'].classList.contains('hidden'); }

  /* ----- shared fragments ----- */
  rowHTML(r) {
    const chip = r.chip ? `<span class="chip ${esc(r.chip.cls)}">${esc(stripEmoji(r.chip.text))}</span>` : '';
    const acts = (r.actions || []).map(a =>
      `<button class="mini-btn ${a.kind || ''}" data-act="${esc(a.act)}" ${a.uid ? `data-uid="${esc(a.uid)}"` : ''} ${a.id ? `data-id="${esc(a.id)}"` : ''} ${a.color ? `data-color="${esc(a.color)}"` : ''} ${a.disabled ? 'disabled' : ''}>${a.icon ? icon(a.icon) : ''}${esc(stripEmoji(a.label))}</button>`).join(' ');
    const fresh = r.freshness !== undefined && r.freshness !== null
      ? `<div class="fresh-bar"><div style="width:${Math.max(0, Math.min(100, r.freshness))}%;background:${r.freshness > 55 ? '#4c9a5b' : r.freshness > 25 ? '#d9a441' : '#c0392b'}"></div></div>` : '';
    return `<div class="row-item"><div class="grow"><div class="t">${esc(stripEmoji(r.title))}${chip}</div>${r.desc ? `<div class="d">${r.desc}</div>` : ''}${fresh}</div>
      ${r.priceText ? `<div class="price">${esc(r.priceText)}</div>` : ''}<div style="display:flex;gap:6px;flex-wrap:wrap">${acts}</div></div>`;
  }
  sectionHTML(title, rowsHTML) {
    return `<h3>${esc(title)}</h3>${rowsHTML || `<div class="empty-note">${esc(this.t('empty'))}</div>`}`;
  }

  /* ----- maps ----- */
  drawMap(canvas, vm, big = false) {
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const world = big ? 400 : 420; // world units across
    const cx = vm.focus.x, cz = vm.focus.z;
    const scale = W / world;
    const X = wx => W / 2 + (wx - cx) * scale;
    const Y = wz => H / 2 + (wz - cz) * scale;
    g.fillStyle = '#9fd0de'; g.fillRect(0, 0, W, H);
    // water depth tint rings
    g.fillStyle = '#b7dee9';
    g.beginPath(); g.ellipse(X(0), Y(0), 88 * scale, 88 * scale, 0, 0, 7); g.fill();
    // mudflat
    g.fillStyle = '#c9ad7e';
    g.beginPath(); g.ellipse(X(vm.mudflat.x), Y(vm.mudflat.z), 30 * scale, 20 * scale, 0.3, 0, 7); g.fill();
    // main island
    g.fillStyle = '#8fbf6f';
    g.beginPath(); g.ellipse(X(0), Y(0), 52 * scale, 48 * scale, 0, 0, 7); g.fill();
    g.fillStyle = '#e8d5a8';
    g.beginPath(); g.ellipse(X(0), Y(0), 58 * scale, 54 * scale, 0, 0, 7); g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1;
    // islet + distant islands
    for (const isl of vm.islands) {
      g.fillStyle = isl.far ? '#7d9b84' : '#93a87e';
      g.beginPath(); g.ellipse(X(isl.x), Y(isl.z), isl.radius * scale, isl.radius * 0.8 * scale, 0.4, 0, 7); g.fill();
    }
    if (big) {
      g.fillStyle = '#2d5a3d'; g.font = `bold ${Math.max(13, W * 0.018)}px Georgia, serif`; g.textAlign = 'center';
      for (const isl of vm.islands) g.fillText(isl.label, X(isl.x), Y(isl.z) - isl.radius * scale - 6);
      g.fillText(vm.mudflat.label, X(vm.mudflat.x), Y(vm.mudflat.z) + 34 * scale);
      if (vm.marks) for (const mk of vm.marks) {
        const mx = X(mk.x), mz = Y(mk.z);
        g.strokeStyle = '#274b57'; g.lineWidth = Math.max(2, W * 0.004);
        g.beginPath(); g.arc(mx, mz - 7, 4, 0, 7); g.stroke();
        g.beginPath(); g.moveTo(mx, mz - 3); g.lineTo(mx, mz + 10);
        g.moveTo(mx - 8, mz + 4); g.lineTo(mx + 8, mz + 4);
        g.moveTo(mx - 8, mz + 4); g.lineTo(mx - 5, mz); g.moveTo(mx + 8, mz + 4); g.lineTo(mx + 5, mz); g.stroke();
        g.fillText(mk.label, mx, mz + 24);
      }
    }
    // moorings
    g.fillStyle = '#8a5a33';
    for (const m of vm.moorings) { g.beginPath(); g.arc(X(m.x), Y(m.z), big ? 5 : 3.5, 0, 7); g.fill(); }
    // traps
    g.fillStyle = '#d94f38';
    for (const t of vm.traps) { g.beginPath(); g.arc(X(t.x), Y(t.z), big ? 4 : 3, 0, 7); g.fill(); }
    // boat
    if (vm.boat) {
      g.save(); g.translate(X(vm.boat.x), Y(vm.boat.z)); g.rotate(Math.atan2(Math.sin(vm.boat.yaw), -Math.cos(vm.boat.yaw)));
      g.fillStyle = '#20303a';
      g.beginPath(); g.moveTo(0, -8); g.lineTo(4.5, 5); g.lineTo(-4.5, 5); g.closePath(); g.fill();
      g.restore();
    }
    // player
    g.fillStyle = '#e0653a'; g.strokeStyle = '#fff3da'; g.lineWidth = 2;
    g.beginPath(); g.arc(X(vm.player.x), Y(vm.player.z), big ? 6 : 4.5, 0, 7); g.fill(); g.stroke();
    // north
    g.fillStyle = '#17303a'; g.font = 'bold 15px Georgia'; g.textAlign = 'left';
    g.beginPath(); g.moveTo(16, 6); g.lineTo(21, 18); g.lineTo(11, 18); g.closePath(); g.fill();
    g.fillText('N', 10, 32);
  }
}
