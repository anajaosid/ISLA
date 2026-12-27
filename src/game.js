import * as THREE from 'three';
import fishData from './data/fish.json';
import itemData from './data/items.json';
import recipeData from './data/recipes.json';
import questData from './data/quests.json';
import islandData from './data/islands.json';
import enLoc from './data/localization/en.json';
import filLoc from './data/localization/fil.json';
import { buildWorld, waveHeightAt } from './world/WorldBuilder.js';
import { terrainHeight, terrainSlope, habitatsAt, locationNameKey, MUDFLAT_CENTER, ISLET_CENTER } from './world/Terrain.js';
import { tideHeightAt, tidePhaseAt, nextTideTransitionAt, formatGameTime, dayOf, timeBucketAt, waterDepthAt } from './logic/TideSystem.js';
import { weatherAt, WEATHER_MOD, isBagyoDay } from './logic/WeatherSystem.js';
import { rollCatch, biteDelaySeconds, rollSizeKg, gradeForSize, reelZoneFor } from './logic/FishingLogic.js';
import { rawFishPrice, dishPrice, canSell, dailyDemand } from './logic/EconomyLogic.js';
import { qualityForProgress, QUALITY_LABEL_KEY } from './logic/CookingLogic.js';
import { validatePlacement, trapReady, trapElapsedHours, rollTrapResult, MAX_TRAPS } from './logic/TrapLogic.js';
import { createNewState, starterInventory, validateAndMigrate, addStack, addInstance, countItem, removeItem, removeInstance, findInstance, transferInstance, containerWeightKg, findUsableFish, applyFreshnessDecay, addJournal, makeUid, CONTAINERS } from './core/GameState.js';
import { SaveManager } from './core/SaveManager.js';
import { loadSettings, saveSettings } from './core/Settings.js';
import { createLocalization } from './core/Localization.js';
import { audio } from './core/AudioManager.js';
import { PlayerController, PlayerCamera, deckHeightAt } from './player/PlayerController.js';
import { BoatController } from './boat/BoatController.js';
import { FishingSystem } from './fishing/FishingSystem.js';
import { TrapVisuals } from './fishing/TrapVisuals.js';
import { UI } from './ui/UI.js';
import { icon } from './ui/icons.js';
import { makeFishMesh, catchScale } from './world/FishVisuals.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** 8x8 Bayer ordered-dither threshold texture (values 0..63 scaled to bytes).
 *  Ordered patterns dither gradients the way pixel artists do — regular
 *  checker diamonds near band edges only — instead of white-noise speckle. */
function makeBayer8Texture() {
  let b = [[0, 2], [3, 1]];
  for (let s = 2; s < 8; s *= 2) {
    const n = s * 2, nb = Array.from({ length: n }, () => Array(n).fill(0));
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = b[y][x];
      nb[y][x] = 4 * v; nb[y][x + s] = 4 * v + 2; nb[y + s][x] = 4 * v + 3; nb[y + s][x + s] = 4 * v + 1;
    }
    b = nb;
  }
  const data = new Uint8Array(8 * 8 * 4);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const v = Math.round((b[y][x] / 64) * 255);
    const i = (y * 8 + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, 8, 8, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false; tex.needsUpdate = true;
  return tex;
}
const bayer8Texture = makeBayer8Texture();

/** Cast n Chill-style pixel grade: gentle saturation lift + soft palette
 *  posterize with 8x8 Bayer ordered dithering. Runs on the tonemapped sRGB
 *  image at the low internal resolution, so gradients band like painted
 *  pixel art instead of confetti-speckling (white-noise dither did that). */
const PixelGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBayer: { value: bayer8Texture },
    uLevels: { value: 18.0 },
    uSaturation: { value: 1.07 },
    uDither: { value: 0.2 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D uBayer;
    uniform float uLevels;
    uniform float uSaturation;
    uniform float uDither;
    varying vec2 vUv;
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0904));
      col = mix(vec3(luma), col, uSaturation);
      col *= vec3(1.02, 1.0, 0.97);
      float bayer = texture2D(uBayer, fract(gl_FragCoord.xy / 8.0)).r;
      float lv = uLevels;
      col = floor(clamp(col + (bayer - 0.5) * uDither / lv, 0.0, 1.0) * lv) / lv;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

const speciesById = new Map(fishData.map(f => [f.id, f]));
const itemById = new Map(itemData.map(i => [i.id, i]));
const recipeById = new Map(recipeData.map(r => [r.id, r]));
const dishRecipeByItem = new Map(recipeData.map(r => [r.dishItem, r]));
const questById = new Map(questData.map(q => [q.id, q]));
const BOAT_CAPACITY_KG = 35;
const PAINTS = [
  { color: '#2e6f8e', fil: 'Asul ng Dagat', en: 'Sea Blue' },
  { color: '#b5502e', fil: 'Pula ng Liwayway', en: 'Dawn Red' },
  { color: '#3f7d4f', fil: 'Berde ng Bakawan', en: 'Mangrove Green' },
  { color: '#e8e0cc', fil: 'Puti ng Buhangin', en: 'Sand White' },
  { color: '#d9a441', fil: 'Dilaw ng Araw', en: 'Sun Yellow' },
];
const AUTO_COMPLETE_QUESTS = new Set(['unang_huli', 'tanghalian', 'patibong_quest', 'lola_kuwento']);

function validateData() {
  const dup = (arr, label) => {
    const seen = new Set();
    for (const x of arr) { if (seen.has(x.id)) console.warn(`[ISLA data] duplicate ${label} id ${x.id}`); seen.add(x.id); }
  };
  dup(fishData, 'fish'); dup(itemData, 'items'); dup(recipeData, 'recipes'); dup(questData, 'quests');
  for (const r of recipeData) {
    for (const ing of r.ingredients) if (!itemById.has(ing.item)) console.warn(`[ISLA data] recipe ${r.id} missing item ${ing.item}`);
    for (const sp of r.fishSpecies) if (!speciesById.has(sp)) console.warn(`[ISLA data] recipe ${r.id} missing species ${sp}`);
  }
  const enKeys = Object.keys(enLoc), filKeys = new Set(Object.keys(filLoc));
  const missing = enKeys.filter(k => !filKeys.has(k));
  if (missing.length) console.warn('[ISLA data] missing FIL keys:', missing.slice(0, 10));
}

export class Game {
  constructor() {
    validateData();
    this.settings = loadSettings();
    this.loc = createLocalization(this.settings.language);
    this.saveManager = new SaveManager(fishData);
    this.state = createNewState();
    this.mode = 'menu'; // menu | playing
    this.keys = new Set();
    this.currentTool = 'handline';
    this._spearCd = 0; this._riding = false; this._gearKind = 'basket';
    this._swimHintShown = false; this._airWarned = false;
    this._race = null; this._chumCd = 0; this._lastDailyDay = undefined; this.ghostBanca = null;
    this._intro = null; this._photoMode = false; this._photoCam = null; this._netFx = null; this._netCd = 0; this._squidCd = 0; this._prevMins = undefined; this._gpPrev = {}; this._dogBarkCd = 0; this._dogPetCd = 0;
    this.fishingPending = null; // {species, ctx}
    this.cooking = null;
    this.tie = null;
    this.tSec = 0;
    this.autosaveTimer = 90;
    this.minimapTimer = 0;
    this.debugTimer = 0;
    this.fpsEMA = 60;
    this.lastWeather = null;
    this.lastPrompt = null;
    this.currentNpc = null;
    this.settingsReturn = null;
    this.confirmCb = null; this.confirmReturn = null;
    this.hasSave = false;
    this.lastFrameTs = performance.now();
    this.ui = new UI({
      mainContinue: () => this.startContinue(),
      mainNew: () => this.requestNewGame(),
      showHelp: () => this.openHelp(),
      showCredits: () => this.openCredits(),
      showSettings: from => this.openSettings(from),
      toggleLanguage: () => this.toggleLanguage(),
      castReel: () => this.onCastReel(),
      interact: () => this.onInteractKey(),
      openPause: () => { if (this.mode === 'playing') this.openPause(); },
      onHud: name => this.onHudButton(name),
      onAction: (act, ds) => this.onAction(act, ds),
      onSetting: (key, inputEl) => this.onSetting(key, inputEl),
      onPanelClosed: () => this.onPanelClosed(),
      playIntro: () => this._playIntroFromMenu(),
      introSkip: () => this._cineEnd(),
      introNext: () => this._cineAdvance(),
      photoShutter: () => { if (this._photoMode) this._photoCapture(); },
      touchDive: down => { if (down) this.keys.add('Space'); else this.keys.delete('Space'); },
      babaBoat: () => this._doDisembark(),
      toggleBoatSeat: () => this._toggleBoatSeat(),
      toggleEngine: () => this._toggleEngine(),
    });
    this.ui.loc = this.loc;
  }

  t(key, params) { return this.loc.t(key, params); }
  isFil() { return this.loc.isFil; }
  speciesName(sp) { return this.isFil() ? sp.fil : sp.en; }
  itemName(def) { return def ? (this.isFil() ? def.fil : def.en) : ''; }
  recipeName(r) { return this.isFil() ? r.fil : r.en; }
  questTitle(q) { return this.isFil() ? q.titleFil : q.titleEn; }
  questDesc(q) { return this.isFil() ? q.descFil : q.descEn; }
  peso(n) { return '₱' + Math.round(n).toLocaleString('en-US'); }

  async init() {
    const app = document.getElementById('app');
    this.ui.build(app);
    this.applyLanguageStatic();
    this.ui.setLoading(0.15, this.t('loading'));
    await this._nextFrame();

    this.renderer = new THREE.WebGLRenderer({ antialias: this.settings.graphics !== 'low', powerPreference: 'high-performance' });
    if (!this.renderer.getContext()) throw new Error('webgl-unavailable');
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.getElementById('scene').appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#87c5d9');
    this.scene.fog = new THREE.FogExp2('#bcd8d6', 0.0052);
    // Image-based lighting from a tiny gradient sky+sun+sea sphere, so wet
    // fish, painted hulls and varnished wood pick up realistic sheen.
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      const envGeo = new THREE.SphereGeometry(10, 16, 12);
      const ep = envGeo.attributes.position;
      const ecol = new Float32Array(ep.count * 3);
      const cTop = new THREE.Color('#9fd0e8'), cHor = new THREE.Color('#e9f4ee'), cBot = new THREE.Color('#7a6a4e');
      const tc = new THREE.Color();
      for (let i = 0; i < ep.count; i++) {
        const y = ep.getY(i) / 10;
        tc.copy(cHor).lerp(y > 0 ? cTop : cBot, Math.abs(y));
        ecol[i * 3] = tc.r; ecol[i * 3 + 1] = tc.g; ecol[i * 3 + 2] = tc.b;
      }
      envGeo.setAttribute('color', new THREE.BufferAttribute(ecol, 3));
      envScene.add(new THREE.Mesh(envGeo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })));
      const sunBall = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff3cf' }));
      sunBall.position.set(4, 6, 2); envScene.add(sunBall);
      this.scene.environment = pmrem.fromScene(envScene, 0.05).texture;
      this.scene.environmentIntensity = 0.38;
      pmrem.dispose();
    } catch (e) { /* environment lighting is optional polish */ }
    this.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1800);
    this.camera.position.set(30, 18, 46);

    this.hemi = new THREE.HemisphereLight('#bfe3f2', '#6d7a52', 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff2d8', 2.4);
    this.sun.position.set(60, 90, 40);
    this.sun.castShadow = this.settings.graphics !== 'low';
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -95; this.sun.shadow.camera.right = 95;
    this.sun.shadow.camera.top = 95; this.sun.shadow.camera.bottom = -95;
    this.sun.shadow.camera.far = 320; this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    // gentle sky-bounce fill from the opposite side — no shadows, just depth
    this.fill = new THREE.DirectionalLight('#cfe6ff', 0.25);
    this.fill.position.set(-60, 50, -40);
    this.scene.add(this.fill);

    this.ui.setLoading(0.4, this.t('loading'));
    await this._nextFrame();
    this.world = buildWorld(this.scene, this.settings.graphics);
    this.ui.setLoading(0.65, this.t('loading'));
    await this._nextFrame();

    this.boatCtrl = new BoatController(this.scene);
    this.playerCtrl = new PlayerController(this.scene);
    this.cameraCtrl = new PlayerCamera(this.camera);
    this.fishing = new FishingSystem(this.scene);
    this.trapVisuals = new TrapVisuals(this.scene);
    this._buildRain();

    this.applyStateToWorld(this.state);
    this.applySettingsToDoc(false);

    addEventListener('resize', () => this.onResize());
    this.onResize();
    this._wireInput();

    this.ui.setLoading(0.85, this.t('loading'));
    const loaded = await this.saveManager.load();
    this.hasSave = !!loaded;
    this.ui.setLoading(1, this.t('loading'));
    await new Promise(r => setTimeout(r, 250));
    this.ui.hideLoading();
    this.ui.showMenu(this.hasSave);
    this.ui.setObjective('');
    requestAnimationFrame(() => this._loop());
  }

  _nextFrame() { return new Promise(r => requestAnimationFrame(r)); }

  _buildRain() {
    const N = 650;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 80;
      pos[i * 3 + 1] = Math.random() * 30;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 80;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#cfe8ff', size: 0.14, transparent: true, opacity: 0.65 }));
    this.rain.visible = false; this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  _effectivePixelRatio() {
    const dpr = devicePixelRatio || 1;
    if (!this.settings.pixelated) {
      return Math.min(dpr, this.settings.graphics === 'low' ? 1 : this.settings.graphics === 'medium' ? 1.6 : 2);
    }
    // Pixel-art presentation (Cast n Chill style): render into a small
    // fixed-size backing store and upscale with nearest neighbour so the
    // pixel size stays consistent on any screen. The graphics preset
    // picks the internal resolution (lower preset = chunkier pixels).
    const targetW = this.settings.graphics === 'low' ? 420 : this.settings.graphics === 'high' ? 760 : 560;
    return Math.max(0.14, Math.min(1, targetW / Math.max(1, innerWidth)));
  }

  _makePixelComposer() {
    try {
      const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.setPixelRatio(1);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new OutputPass());
      this.pixelPass = new ShaderPass(PixelGradeShader);
      this.pixelPass.uniforms.uBayer.value = bayer8Texture; // ShaderPass clones uniforms; rebind the shared Bayer tex
      this.composer.addPass(this.pixelPass);
    } catch (e) { this.composer = null; }
  }

  _syncPixelComposer() {
    if (!this.settings?.pixelated || !this.renderer) return;
    if (!this.composer) this._makePixelComposer();
    if (!this.composer) return;
    const sz = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.composer.setSize(Math.max(2, sz.x), Math.max(2, sz.y));
  }

  _renderFrame() {
    if (this.settings.pixelated) {
      if (!this.composer) this._syncPixelComposer();
      if (this.composer) { this.composer.render(); return; }
    }
    this.renderer.render(this.scene, this.camera);
  }

  onResize() {
    if (!this.renderer) return;
    const w = innerWidth, h = innerHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this._syncPixelComposer();
  }

  /* ================= state / save ================= */
  applyStateToWorld(state) {
    this.state = state;
    this.boatCtrl.syncFromState(state);
    if (state.boat.moored) {
      const m = this.world.moorings.find(x => x.id === state.boat.mooringId) || this.world.moorings[0];
      if (m) this.boatCtrl.tieTo(state, m);
    }
    this.playerCtrl.syncFromState(state);
    this.currentTool = (state.flags?.tool === 'rod' && state.toolsOwned?.includes('rod')) ? 'rod'
      : (state.flags?.tool === 'spear' && state.toolsOwned?.includes('spear')) ? 'spear' : 'handline';
    this.playerCtrl?.setSpearVisible(this.currentTool === 'spear');
    this.cooking = null; this.tie = null; this.fishingPending = null;
    this.fishing?.cancel();
    const focus = state.player.onBoat ? this.boatCtrl.group.position : this.playerCtrl.group.position;
    this.cameraCtrl.snapTo(focus);
    this.lastWeather = weatherAt(state.timeMinutes).type;
    this.updateObjective();
  }

  syncStateFromWorld() {
    const s = this.state;
    if (s.player.onBoat) {
      s.player.x = +this.boatCtrl.group.position.x.toFixed(2);
      s.player.z = +this.boatCtrl.group.position.z.toFixed(2);
    } else {
      s.player.x = +this.playerCtrl.group.position.x.toFixed(2);
      s.player.z = +this.playerCtrl.group.position.z.toFixed(2);
    }
    s.player.yaw = +this.playerCtrl.yaw.toFixed(3);
    s.flags = s.flags || {};
    s.flags.tool = this.currentTool;
  }

  async saveGame(manual = false) {
    if (this.mode !== 'playing' && !manual) return;
    this.syncStateFromWorld();
    this.state.settings = { ...this.settings };
    const res = await this.saveManager.save(this.state);
    if (res.ok) {
      this.hasSave = true;
      this.ui.setSaveIndicator(`${this.t('saved')} (${res.source === 'indexeddb' ? 'IndexedDB' : 'local'})`);
      if (manual) this.toast(this.t('saved'), 'good', 2200);
    } else {
      this.ui.setSaveIndicator(`${this.t('save_failed')}`);
      this.toast(this.t('save_failed'), 'bad');
    }
    return res;
  }

  async startContinue() {
    audio.ensure();
    const loaded = await this.saveManager.load();
    if (!loaded) { this.ui.showMenu(false); return; }
    this.applyStateToWorld(loaded.state);
    this.mode = 'playing';
    this.ui.hideMenu(); this.ui.showHUD(true);
    this.toast(this.t('loaded_game'), 'good');
    this.saveManager.load().then(r => { if (r) this._saveSource = r.source; });
  }

  requestNewGame() {
    audio.ensure();
    if (this.hasSave) {
      this.ui.hideMenu(); // confirm panel (z-35) must sit above the menu screen (z-40)
      this.openConfirm({
        text: this.t('new_game_confirm'),
        confirmLabel: this.t('new_game'),
        returnToMenu: true,
        onYes: () => this.startNewGame(),
      });
    } else this.startNewGame();
  }

  async startNewGame() {
    const st = starterInventory(createNewState());
    addJournal(st, 'story',
      'Ang bangka ni Lolo Berto na ‘Bituin’ ay sa iyo na ngayon. Ayusin ito nang dahan-dahan, matuto sa dagat, at alagaan ang barangay.',
      "Lolo Berto's banca 'Bituin' is yours now. Restore her gently, learn the sea, and care for the barangay.");
    this.applyStateToWorld(st);
    this.mode = 'playing';
    this.ui.hideMenu(); this.ui.showHUD(true);
    this.ui.closePanel();
    await this.saveGame(false);
    this._playIntro(() => {
      this.toast(`${this.t('start_village')}`, 'info', 7000);
      this.updateObjective();
    });
  }

  /* ================= language & settings ================= */
  applyLanguageStatic() {
    document.documentElement.lang = this.isFil() ? 'fil' : 'en';
    document.title = this.t('game_title');
    document.querySelectorAll('[data-l="fuel"]').forEach(n => n.textContent = this.t('fuel'));
    document.querySelectorAll('[data-l="hull"]').forEach(n => n.textContent = this.t('boat_condition'));
    const lt = this.elBtnText('btn-reel'); if (lt) lt.textContent = this.fishing?.state === 'bite' ? this.t('reel') : this.t('cast');
  }
  elBtnText(id) { return this.ui.el?.[id] || null; }

  toggleLanguage() {
    const next = this.isFil() ? 'en' : 'fil';
    this.setLanguage(next);
    this.ui.showMenu(this.hasSave);
  }
  setLanguage(lang) {
    this.loc.setLang(lang);
    this.settings.language = lang;
    saveSettings(this.settings);
    this.applyLanguageStatic();
    this.updateObjective();
    if (this.ui.panelOpen) this.renderCurrentPanel();
  }

  applySettingsToDoc(rebuildPanel = true) {
    const root = document.documentElement.style;
    root.setProperty('--text-scale', String(this.settings.textScale));
    root.setProperty('--ui-scale', String(this.settings.uiScale));
    audio.setVolumes({ music: this.settings.musicVolume, ambience: this.settings.ambienceVolume, sfx: this.settings.sfxVolume });
    // graphics (pixel style/resolution + shadows now; terrain/water tessellation fixed at build)
    if (this.renderer) {
      this.renderer.setPixelRatio(this._effectivePixelRatio());
      this.renderer.domElement?.classList.toggle('pixelated-canvas', !!this.settings.pixelated);
      const shadowOn = this.settings.graphics !== 'low';
      this.renderer.shadowMap.enabled = shadowOn;
      const shadowSize = 2048;
      if (this.sun) {
        this.sun.castShadow = shadowOn;
        if (this.sun.shadow.mapSize.x !== shadowSize) {
          this.sun.shadow.mapSize.set(shadowSize, shadowSize);
          if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
        }
      }
      if (this._shadowOn !== undefined && this._shadowOn !== shadowOn) {
        this.scene?.traverse(o => { if (o.isMesh && o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); } });
      }
      this._shadowOn = shadowOn;
      if (this.camera) this.onResize();
    }
    this.ui.setDebug(this.settings.showDebug ? this.ui.el['debug-panel']?.textContent || 'DEBUG' : null);
    if (rebuildPanel && this.ui.currentPanel === 'settings') this.renderSettings();
  }

  onSetting(key, inputEl) {
    let v;
    if (inputEl.type === 'checkbox') v = inputEl.checked;
    else if (inputEl.type === 'range') v = parseFloat(inputEl.value);
    else v = inputEl.value;
    if (key === 'language') { this.setLanguage(v); return; }
    this.settings[key] = v;
    saveSettings(this.settings);
    this.applySettingsToDoc(false);
    if (key === 'graphics' || key === 'pixelated') this.toast(this.t('graphics_note'), 'info', 2500);
  }

  /* ================= input ================= */
  _wireInput() {
    addEventListener('keydown', e => {
      audio.ensure();
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) { this.keys.add(e.code); return; }
      this.keys.add(e.code);
      if (this._cine) {
        if (e.code === 'Space' || e.code === 'Enter') this._cineAdvance();
        else if (e.code === 'Escape') this._cineEnd();
        return;
      }
      if (this.mode !== 'playing') return;
      if (e.code === 'Escape') this.onEscape();
      else if (e.code === 'KeyM') this.togglePanel('map');
      else if (e.code === 'KeyI') this.togglePanel('inventory');
      else if (e.code === 'KeyE' || e.code === 'Enter') this.onInteractKey();
      else if (e.code === 'KeyF') this.onCastReel();
      else if (e.code === 'Tab') this.cycleTool();
      else if (e.code === 'Digit1') this.selectTool('handline');
      else if (e.code === 'Digit2') this.selectTool('rod');
      else if (e.code === 'Digit3') this.selectTool('spear');
      else if (e.code === 'KeyG') this._chum();
      else if (e.code === 'KeyH') this._throwNet();
      else if (e.code === 'KeyP') this._togglePhotoMode();
      else if (e.code === 'KeyV' && this.state?.player?.onBoat) this._toggleBoatSeat();
      else if (e.code === 'KeyR' && this.state?.player?.onBoat) this._toggleEngine();
      else if (e.code === 'KeyB' && this.state?.player?.onBoat) audio.horn();
      else if (e.code === 'Backquote') {
        this.settings.showDebug = !this.settings.showDebug;
        saveSettings(this.settings);
        if (!this.settings.showDebug) this.ui.setDebug(null);
      }
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'playing') this.saveGame(false); });
    addEventListener('pagehide', () => { if (this.mode === 'playing') { this.syncStateFromWorld(); this.saveManager.save(this.state).catch(() => {}); } });

    const cv = this.renderer.domElement;
    let dragging = false, lastX = 0, lastY = 0, dragId = null;
    cv.addEventListener('pointerdown', e => {
      audio.ensure();
      dragging = true; dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY;
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      if (!dragging || e.pointerId !== dragId) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      this.cameraCtrl.addLook(dx, dy, this.settings.cameraSensitivity);
    });
    const up = e => { if (e.pointerId === dragId) { dragging = false; dragId = null; } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      this.cameraCtrl.dist = Math.min(15, Math.max(4.5, this.cameraCtrl.dist + Math.sign(e.deltaY) * 0.8));
    }, { passive: false });
    cv.addEventListener('contextmenu', e => e.preventDefault());
  }

  onEscape() {
    if (this._photoMode) { this._togglePhotoMode(false); return; }
    if (this.ui.dialogueOpen) { this.ui.hideDialogue(); this.currentNpc = null; return; }
    if (this.ui.panelOpen) { this.ui.closePanel(); return; }
    this.openPause();
  }

  togglePanel(name) {
    if (this.ui.currentPanel === name) this.ui.closePanel();
    else this.renderPanel(name);
  }

  onHudButton(name) {
    if (this.mode !== 'playing') return;
    audio.ensure();
    if (name === 'pause') this.openPause();
    else this.renderPanel(name);
  }

  cycleTool() {
    const owned = ['handline'];
    if (this.state.toolsOwned.includes('rod')) owned.push('rod');
    if (this.state.toolsOwned.includes('spear')) owned.push('spear');
    if (owned.length < 2) { this.toast(this.t('needs_rod'), 'bad'); return; }
    const i = Math.max(0, owned.indexOf(this.currentTool));
    this.selectTool(owned[(i + 1) % owned.length]);
  }
  selectTool(tool) {
    if (tool === 'rod' && !this.state.toolsOwned.includes('rod')) { this.toast(this.t('needs_rod'), 'bad'); return; }
    if (tool === 'spear' && !this.state.toolsOwned.includes('spear')) { this.toast(this.t('needs_spear'), 'bad'); return; }
    this.currentTool = tool;
    this.playerCtrl.setSpearVisible(tool === 'spear');
    const name = tool === 'rod' ? this.t('tool_rod') : tool === 'spear' ? this.t('tool_spear') : this.t('tool_handline');
    this.toast(this.t('tool_selected', { tool: name }), 'info', 1800);
  }

  /* ================= panels ================= */
  onPanelClosed() {
    // closing the cooking panel mid-cook finishes at the current progress
    if (this.cooking && this._cookingPanelWasOpen) this.finishCooking(this.cooking.progress);
    this._cookingPanelWasOpen = false;
    if (this.mode === 'menu') this.ui.showMenu(this.hasSave);
    this.updateObjective();
  }

  renderCurrentPanel() {
    const p = this.ui.currentPanel;
    if (p) this.renderPanel(p, true);
  }

  renderPanel(name, keepOpen = false) {
    if (this.mode !== 'playing' && !['settings', 'help', 'credits'].includes(name)) return;
    switch (name) {
      case 'inventory': return this.renderInventory();
      case 'map': return this.renderMap();
      case 'quests': return this.renderQuests();
      case 'encyclopedia': return this.renderEncyclopedia();
      case 'settings': return this.renderSettings();
      case 'help': return this.openHelp();
      case 'credits': return this.openCredits();
      case 'pause': return this.openPause();
      case 'market': return this.renderMarket();
      case 'shop': return this.renderShop();
      case 'cook': return this.renderCooking();
      case 'repair': return this.renderRepair();
      case 'radio': return this.renderRadio();
      default: return;
    }
  }

  openPause() {
    if (this.mode !== 'playing') return;
    const html = `
      <p style="margin-top:0">${this.t('day')} ${dayOf(this.state.timeMinutes)} • ${formatGameTime(this.state.timeMinutes)} • ${this.t('autosave_on')}</p>
      <div style="display:flex;flex-direction:column;gap:10px;max-width:360px">
        <button class="btn primary" data-act="pause-resume">${icon('play')}<span>${this.t('resume')}</span></button>
        <button class="btn" data-act="pause-save">${icon('save')}<span>${this.t('save')}</span></button>
        <button class="btn ghost" data-act="pause-settings">${icon('gear')}<span>${this.t('settings')}</span></button>
        <button class="btn ghost" data-act="pause-help">${icon('help')}<span>${this.t('how_to_play')}</span></button>
        <button class="btn ghost" data-act="pause-quit">${icon('home')}<span>${this.t('quit_to_menu')}</span></button>
        <button class="btn danger" data-act="pause-delete">${icon('trash')}<span>${this.hasSave ? this.t('delete_save_confirm') : ''}</span></button>
      </div>
      <p class="empty-note">${this.t('pause_hint')}</p>`;
    this.ui.openPanel('pause', this.t('pause'), html);
  }

  openHelp() {
    const wasMenu = this.mode === 'menu';
    if (wasMenu) this.ui.hideMenu();
    this.settingsReturn = wasMenu ? 'menu' : null;
    const html = `<div class="help-list">
      <p><strong>${this.t('goal')}</strong></p>
      <p>${this.t('controls_desktop')}</p>
      <p>${this.t('controls_mobile')}</p>
      <p>${this.t('cast')}: ${this.isFil() ? 'Gamitin ang F malapit sa tubig. Sa bangka, ang trolling ay gumagana habang umaandar nang mabagal na may pang-akit.' : 'Press F near water. On the banca, trolling works while moving slowly with a lure.'}</p>
      <p>${this.isFil() ? 'Bumili ng bubo, hintayin ang low tide sa kanlurang putikan, at ilagay gamit ang bag o E. Bumalik pagkalipas ng ilang oras.' : 'Buy a bubo, wait for low tide on the western mudflat, and set it from your bag or with E. Return after a few hours.'}</p>
      <p>${this.t('engine_start_hint')}</p>
      <p>${this.t('cook_station_hint')}</p>
    </div>`;
    this.ui.openPanel('help', this.t('help_title'), html);
  }

  openCredits() {
    const wasMenu = this.mode === 'menu';
    if (wasMenu) this.ui.hideMenu();
    this.settingsReturn = wasMenu ? 'menu' : null;
    const lines = this.isFil()
      ? ['Orihinal na prototype ng estudyante. Lahat ng sining, musika at tunog ay procedural/original — walang kinopyang assets ng ibang laro.',
         'Mga pangalan ng species ay pangkalahatang tawag sa rehiyon; ang may markang “covers/group” ay sumasakop sa ilang species. Tingnan ang README para sa research notes.',
         'MVP v0.1: Isla San Isidro, isang bangka, tide system, handline/rod/trolling, patibong, 5 recipe, palengke, encyclopedia, quest, FIL/EN, touch controls, IndexedDB save.',
         'Hindi pa kasama: net fishing, controller support, Puerto Maharlika bilang puwedeng bisitahin, mas maraming isla.']
      : ['An original student prototype. All art, music and sound are procedural/original — no assets copied from other games.',
         'Species names are regional common names; entries marked “covers/group” span several species. See the README research notes.',
         'MVP v0.1: Isla San Isidro, one banca, tide system, handline/rod/trolling, patibong trap, 5 recipes, market, encyclopedia, quests, FIL/EN, touch controls, IndexedDB save.',
         'Not yet included: net fishing, controller support, a visitable Puerto Maharlika, more islands.'];
    const html = `<p>${this.t('credits_text')}</p><ul style="line-height:1.7">${lines.map(l => `<li>${l}</li>`).join('')}</ul>`;
    this.ui.openPanel('credits', this.t('credits'), html);
  }

  openSettings() { this.renderSettings(); }

  renderSettings() {
    const s = this.settings;
    const wasMenu = this.mode === 'menu';
    if (wasMenu) this.ui.hideMenu();
    this.settingsReturn = wasMenu ? 'menu' : null;
    const opt = (val, cur, label) => `<option value="${val}" ${val === cur ? 'selected' : ''}>${label}</option>`;
    const html = `
      <div class="setting-row"><label>${this.t('language')}</label>
        <select data-setting="language">${opt('fil', s.language, 'Filipino')}${opt('en', s.language, 'English')}</select></div>
      <div class="setting-row"><label>${this.t('graphics')}</label>
        <select data-setting="graphics">${opt('low', s.graphics, this.t('low'))}${opt('medium', s.graphics, this.t('medium'))}${opt('high', s.graphics, this.t('high'))}</select></div>
      <div class="setting-row"><label>${this.t('pixelated_3d')}</label><input type="checkbox" data-setting="pixelated" ${s.pixelated ? 'checked' : ''}></div>
      <p class="empty-note">${this.t('graphics_note')}</p>
      <div class="setting-row"><label>${this.t('text_size')}: ${s.textScale.toFixed(2)}</label><input type="range" min="0.8" max="1.45" step="0.05" value="${s.textScale}" data-setting="textScale"></div>
      <div class="setting-row"><label>${this.t('ui_scale')}: ${s.uiScale.toFixed(2)}</label><input type="range" min="0.8" max="1.3" step="0.05" value="${s.uiScale}" data-setting="uiScale"></div>
      <div class="setting-row"><label>${this.t('camera_sensitivity')}: ${s.cameraSensitivity.toFixed(1)}</label><input type="range" min="0.4" max="2" step="0.1" value="${s.cameraSensitivity}" data-setting="cameraSensitivity"></div>
      <div class="setting-row"><label>${this.t('day_speed')}</label>
        <select data-setting="daySpeed">${[0.5, 1, 2, 4].map(v => opt(String(v), String(s.daySpeed), '×' + v)).join('')}</select></div>
      <div class="setting-row"><label>${this.t('music_volume')}</label><input type="range" min="0" max="1" step="0.05" value="${s.musicVolume}" data-setting="musicVolume"></div>
      <div class="setting-row"><label>${this.t('ambience_volume')}</label><input type="range" min="0" max="1" step="0.05" value="${s.ambienceVolume}" data-setting="ambienceVolume"></div>
      <div class="setting-row"><label>${this.t('effects_volume')}</label><input type="range" min="0" max="1" step="0.05" value="${s.sfxVolume}" data-setting="sfxVolume"></div>
      <div class="setting-row"><label>${this.t('reduced_shake')}</label><input type="checkbox" data-setting="reducedShake" ${s.reducedShake ? 'checked' : ''}></div>
      <div class="setting-row"><label>${this.t('narration')}</label><input type="checkbox" data-setting="narration" ${s.narration !== false ? 'checked' : ''}></div>
      <div class="setting-row"><label>${this.t('voice_volume')}</label><input type="range" min="0" max="1" step="0.05" value="${s.voiceVolume ?? 0.9}" data-setting="voiceVolume"></div>
      <div class="setting-row"><label>${this.t('narrator_voice')}</label>
        <select data-setting="narratorVoice">${opt('boses', s.narratorVoice ?? 'boses', this.t('voice_boses'))}${opt('classic', s.narratorVoice, this.t('voice_classic'))}</select></div>
      <div class="setting-row"><label>${this.t('show_debug')}</label><input type="checkbox" data-setting="showDebug" ${s.showDebug ? 'checked' : ''}></div>
      <p class="empty-note">${this.t('controls_desktop')}<br>${this.t('controls_mobile')}</p>`;
    this.ui.openPanel('settings', this.t('settings'), html);
  }

  openConfirm({ text, confirmLabel, danger = false, returnPanel = null, onYes, returnToMenu = false }) {
    this._returnToMenuAfterConfirm = returnToMenu;
    this.confirmReturn = returnPanel;
    this.confirmCb = onYes;
    const html = `<p style="font-size:1.05em;line-height:1.6">${text}</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn ${danger ? 'danger' : 'primary'} small" data-act="confirm-yes">${confirmLabel || this.t('confirm')}</button>
        <button class="btn ghost small" data-act="confirm-no">${this.t('cancel')}</button>
      </div>`;
    this.ui.openPanel('confirm', this.t('confirm'), html, { icon: 'warning' });
  }

  /* ================= inventory ================= */
  _nearBoat() {
    if (this.state.player.onBoat) return true;
    const p = this.playerCtrl.group.position, b = this.boatCtrl.group.position;
    return Math.hypot(p.x - b.x, p.z - b.z) < 7.5;
  }
  _nearHome() {
    if (this.state.player.onBoat) return false;
    const p = this.playerCtrl.group.position;
    return Math.hypot(p.x - (-5), p.z - (-10.5)) < 8;
  }

  _invRow(inst, from) {
    const actions = [];
    const isBoatDestNear = this._nearBoat(), isHomeNear = this._nearHome();
    const canToBoat = from !== 'boatCargo' && isBoatDestNear;
    const canToHome = from !== 'homeStorage' && isHomeNear;
    let title = '', desc = '', chip = null;
    if (inst.kind === 'fish') {
      const sp = speciesById.get(inst.speciesId);
      title = `${this.speciesName(sp)} · ${inst.sizeKg} ${this.t('lb_kg')}`;
      desc = `${sp.fil} / ${sp.en} — ${this.t(inst.caughtLocKey || 'location_open')}`;
      chip = inst.grade ? { cls: inst.grade.toLowerCase(), text: 'Grade ' + inst.grade } : null;
      if (sp.danger) chip = { cls: 'danger', text: this.isFil() ? 'Delikado' : 'Dangerous' };
    } else if (inst.kind === 'dish') {
      const rec = recipeById.get(inst.recipeId) || dishRecipeByItem.get(inst.itemId);
      title = rec ? this.recipeName(rec) : inst.itemId;
      desc = `${this.t('cook_' + inst.quality || 'good')}`;
      chip = { cls: inst.quality === 'perfect' ? 's' : inst.quality === 'burnt' ? 'danger' : 'b', text: inst.quality };
    } else {
      const def = itemById.get(inst.itemId);
      title = `${this.itemName(def)}${inst.kind === 'stack' && inst.qty > 1 ? ' ×' + inst.qty : ''}`;
      desc = def ? (this.isFil() ? def.descFil : def.descEn) : '';
    }
    if (from !== 'boatCargo') actions.push({ act: 'inv-move', label: this.isFil() ? '→ Bangka' : '→ Boat', uid: inst.uid, id: `boatCargo|${from}`, disabled: !canToBoat });
    if (from !== 'homeStorage') actions.push({ act: 'inv-move', label: this.isFil() ? '→ Bahay' : '→ Home', uid: inst.uid, id: `homeStorage|${from}`, disabled: !canToHome });
    if (from !== 'inventory') actions.push({ act: 'inv-move', label: this.isFil() ? '→ Bag' : '→ Bag', uid: inst.uid, id: `inventory|${from}` });
    if (inst.kind === 'stack' && inst.qty > 1 && from === 'inventory') {
      actions.push({ act: 'inv-move-one', label: this.isFil() ? 'Ilipat ang 1 (bangka)' : 'Move 1 (boat)', uid: inst.uid, id: `boatCargo|${from}`, disabled: !canToBoat });
    }
    if (inst.itemId === 'gasul_container') actions.push({ act: 'inv-use', label: this.t('refuel_boat'), uid: inst.uid, id: from, disabled: !(this._nearBoat()) });
    if (inst.itemId === 'bubo' && inst.kind === 'stack') actions.push({ act: 'place-trap', label: this.t('place_trap'), uid: inst.uid, id: from });
    const sp = inst.kind === 'fish' ? speciesById.get(inst.speciesId) : null;
    if (sp?.danger) actions.push({ act: 'release', label: this.t('release'), uid: inst.uid, id: from, kind: 'danger' });
    else actions.push({ act: 'discard', icon: 'trash', label: this.t('discard'), uid: inst.uid, id: from, kind: 'ghost' });
    const freshness = (inst.kind === 'fish' || inst.kind === 'dish') ? inst.freshness : undefined;
    if (freshness !== undefined && freshness < 10) desc += ` — ${this.t('spoiled')}`;
    return { title, desc, chip, freshness, actions };
  }

  renderInventory() {
    const s = this.state;
    const itemDb = Object.fromEntries(itemData.map(i => [i.id, i]));
    const wInv = containerWeightKg(s, 'inventory', itemDb);
    const wBoat = containerWeightKg(s, 'boatCargo', itemDb);
    const wHome = containerWeightKg(s, 'homeStorage', itemDb);
    const sec = (key, title) => {
      const rows = s[key].map(inst => this.ui.rowHTML(this._invRow(inst, key))).join('');
      return this.ui.sectionHTML(`${title} (${s[key].length})`, rows);
    };
    const hints = [];
    if (!this._nearBoat()) hints.push(this.t('transfer_boat_hint'));
    if (!this._nearHome()) hints.push(this.t('transfer_home_hint'));
    const toolTxt = `${this.t('current_tool')}: ${this.currentTool === 'rod' ? this.t('tool_rod') : this.currentTool === 'spear' ? this.t('tool_spear') : this.t('tool_handline')} (Tab)`;
    const html = `
      <div class="kv"><span>${toolTxt}</span><span>${this.t('weight')}: ${wInv} kg</span></div>
      <div class="kv"><span>${this.t('boat_cargo')}: ${wBoat}/${BOAT_CAPACITY_KG} kg</span><span>${this.t('home_storage')}: ${wHome} kg</span></div>
      ${hints.length ? `<p class="empty-note">${hints.join(' ')}</p>` : ''}
      ${sec('inventory', this.t('inventory'))}
      ${sec('boatCargo', this.t('boat_cargo'))}
      ${sec('homeStorage', this.t('home_storage'))}`;
    this.ui.openPanel('inventory', this.t('inventory'), html, { moneyText: this.peso(s.currency) });
  }

  /* ================= shops / market / repair ================= */
  renderShop() {
    const catalog = itemData.filter(i => ['pain', 'bubo', 'baril', 'lure', 'gasul_container', 'rice', 'calamansi', 'vinegar', 'toyo', 'garlic', 'onion', 'tomato', 'ginger', 'tamarind', 'coconut_milk', 'chili', 'salt'].includes(i.id));
    const creditLeft = this._utangLimit() - (this.state.flags.utang || 0);
    const rows = catalog.map(def => {
      const ownedTool = (def.id === 'baril' && this.state.toolsOwned.includes('rod')) || (def.id === 'lure' && this.state.toolsOwned.includes('lure'));
      const effPrice = Math.round(def.buyPrice * (this._friend('mila') >= 30 ? 0.9 : 1));
      return this.ui.rowHTML({
        title: this.itemName(def), desc: this.isFil() ? def.descFil : def.descEn,
        priceText: this.peso(effPrice),
        actions: [{ act: 'buy', id: def.id, label: ownedTool ? (this.isFil() ? 'Mayroon na' : 'Owned') : this.t('buy'), disabled: ownedTool || this.state.currency + creditLeft < effPrice }],
      });
    }).join('');
    const utangNow = this.state.flags.utang || 0;
    const utangHtml = utangNow > 0 ? this.ui.rowHTML({
      title: this.t('utang_title'), desc: this.t('utang_limit_line', { amt: utangNow, limit: this._utangLimit() }),
      priceText: this.peso(utangNow),
      actions: [{ act: 'pay-utang', label: this.t('utang_pay'), disabled: this.state.currency <= 0 }],
    }) : `<p class="empty-note">${this.t('utang_note', { limit: this._utangLimit() })}</p>`;
    const html = `<p class="empty-note">${this.t('buy_hint')}</p>` + this.ui.sectionHTML(this.t('utang_title'), utangHtml) + this.ui.sectionHTML(this.isFil() ? 'Paninda ng Sari-Sari Store' : 'Sari-Sari Store Goods', rows);
    this.ui.openPanel('shop', this.isFil() ? 'Sari-Sari Store' : 'Sari-Sari Store', html, { moneyText: this.peso(this.state.currency) });
  }

  _sellRows() {
    const rows = [];
    for (const from of ['inventory', 'boatCargo']) {
      for (const inst of this.state[from]) {
        if (inst.kind === 'fish') {
          const sp = speciesById.get(inst.speciesId);
          if (!sp || sp.protected || sp.type === 'observation') continue;
          const price = rawFishPrice(sp, inst, dailyDemand(dayOf(this.state.timeMinutes), 'village'), 1) * (inst.speciesId === this._cravingId() ? 2 : 1) * (inst.shiny ? 5 : 1) * (inst.legendary ? 10 : 1) * (this._friend('rosa') >= 30 ? 1.1 : 1);
          const blocked = price <= 0 || (inst.freshness ?? 100) < 10;
          rows.push(this.ui.rowHTML({
            title: `${this.speciesName(sp)} · ${inst.sizeKg} kg`, desc: `${from === 'boatCargo' ? this.t('boat_cargo') : this.t('inventory')} • ${this.t('freshness')} ${Math.round(inst.freshness)}%`,
            chip: sp.danger ? { cls: 'danger', text: this.isFil() ? 'Delikado' : 'Dangerous' } : (inst.grade ? { cls: inst.grade.toLowerCase(), text: 'Grade ' + inst.grade } : null),
            priceText: blocked ? '—' : this.peso(price), freshness: inst.freshness,
            actions: [{ act: 'sell-one', uid: inst.uid, id: from, label: this.t('sell'), disabled: blocked }],
          }));
        } else if (inst.kind === 'dish') {
          const rec = recipeById.get(inst.recipeId);
          const price = dishPrice(inst.basePrice || rec?.basePrice || 100, inst.quality, inst.freshness);
          const blocked = (inst.freshness ?? 100) < 10;
          rows.push(this.ui.rowHTML({
            title: rec ? this.recipeName(rec) : inst.itemId, desc: `${from === 'boatCargo' ? this.t('boat_cargo') : this.t('inventory')} • ${inst.quality}`,
            priceText: blocked ? '—' : this.peso(price), freshness: inst.freshness,
            actions: [{ act: 'sell-one', uid: inst.uid, id: from, label: this.t('sell'), disabled: blocked }],
          }));
        } else if (inst.kind === 'stack') {
          const def = itemById.get(inst.itemId);
          if (!def || !def.sellPrice) continue;
          rows.push(this.ui.rowHTML({
            title: `${this.itemName(def)} ×${inst.qty || 1}`, desc: `${from === 'boatCargo' ? this.t('boat_cargo') : this.t('inventory')}`,
            priceText: this.peso(def.sellPrice), freshness: 100,
            actions: [{ act: 'sell-one', uid: inst.uid, id: from, label: this.t('sell') }],
          }));
        }
      }
    }
    return rows;
  }

  renderMarket() {
    const sell = this._sellRows().join('');
    const cards = recipeData.filter(r => !this.state.learnedRecipes.includes(r.id)).map(r => this.ui.rowHTML({
      title: `${this.recipeName(r)}`, desc: `${this.t('recipe_card')} • ${this.isFil() ? r.descFil : r.descEn}`,
      priceText: this.peso(150), actions: [{ act: 'buy-recipe', id: r.id, label: this.t('buy'), disabled: this.state.currency < 150 }],
    })).join('');
    const cravingSp = speciesById.get(this._cravingId());
    const jobsHtml = (this.state.flags.dailyJobs || []).map((job, i) => this.ui.rowHTML({
      title: this._jobDesc(job), desc: `${job.have}/${job.need} • ₱${job.reward}`,
      priceText: job.claimed ? this.t('owned') : (job.have >= job.need ? this.peso(job.reward) : '—'),
      actions: [{ act: 'job-claim', id: String(i), label: this.t('job_claim'), disabled: job.claimed || job.have < job.need }],
    })).join('');
    const html = `<p class="empty-note">${this.t('sell_hint')} ${this.isFil() ? 'Demand ngayon:' : 'Demand today:'} ×${dailyDemand(dayOf(this.state.timeMinutes), 'village')}</p>
      <p class="empty-note">${this.t('craving_today', { name: cravingSp ? this.speciesName(cravingSp) : '' })}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="mini-btn" data-act="sell-all">${this.t('sell_all_fish')}</button></div>
      ${this.ui.sectionHTML(this.t('sell'), sell)}
      ${this.ui.sectionHTML(this.t('jobs_title'), jobsHtml)}
      ${this.ui.sectionHTML(this.t('recipe_card'), cards)}`;
    this.ui.openPanel('market', `${this.t('market')} — Aling Rosa`, html, { moneyText: this.peso(this.state.currency), icon: 'fish' });
  }

  renderRepair() {
    const b = this.state.boat;
    const discount = (this.state.flags.repairDiscount ? 0.85 : 1) * this._litoFactor();
    const repairCost = Math.max(0, Math.round((100 - b.condition) * 6 * discount));
    const refuel5 = Math.round(5 * 38 * this._litoFactor());
    const fuelMax = this._fuelMax();
    const fillNeeded = Math.max(0, fuelMax - b.fuel);
    const fillCost = Math.ceil(fillNeeded * 38 * this._litoFactor());
    const row = (title, desc, price, act, disabled, extra = '') => this.ui.rowHTML({ title, desc, priceText: price, actions: [{ act, label: this.isFil() ? 'Gawin' : 'Do', disabled: !!disabled, ...extra }] });
    const paints = PAINTS.map(p => `<button class="mini-btn secondary" data-act="paint" data-color="${p.color}" style="background:${p.color};color:#fff">${this.isFil() ? p.fil : p.en}</button>`).join(' ');
    const stranded = b.fuel <= 0;
    const towCost = this.state.flags.towedFreeUsed ? 150 : 0;
    const html = `
      <div class="detail-box">
        <div class="kv"><span>“Bituin” — ${this.t('fuel')}</span><b>${b.fuel.toFixed(1)} / ${fuelMax} L</b></div>
        <div class="kv"><span>${this.t('boat_condition')}</span><b>${Math.round(b.condition)}%</b></div>
      </div>
      ${this.ui.sectionHTML(this.t('repair'), [
        row(this.t('repair_full'), this.isFil() ? 'Ibalik ang katawan sa 100%.' : 'Restore the hull to 100%.', repairCost ? this.peso(repairCost) : '—', 'repair-full', repairCost <= 0 || this.state.currency < repairCost),
        row(this.t('refuel_boat'), '+5 L', this.peso(refuel5), 'refuel5', b.fuel >= fuelMax - 0.1 || this.state.currency < refuel5),
        row(this.isFil() ? 'Punuan ang gasolina' : 'Fill the tank', `+${fillNeeded.toFixed(1)} L`, fillCost ? this.peso(fillCost) : '—', 'refuel-fill', fillNeeded <= 0.05 || this.state.currency < fillCost),
        this.state.upgrades.iceBox ? '' : row(this.t('icebox_buy'), this.isFil() ? 'Pinababagal ang pagkasira ng sariwang huli.' : 'Slows down spoilage of fresh catch.', this.peso(600), 'buy-icebox', this.state.currency < 600),
        this.state.upgrades.bigTank ? '' : row(this.t('up_bigtank'), this.t('up_bigtank_desc'), this.peso(900), 'buy-bigtank', this.state.currency < 900),
        this.state.upgrades.engine ? '' : row(this.t('up_engine'), this.t('up_engine_desc'), this.peso(1400), 'buy-engine', this.state.currency < 1400),
        this.state.upgrades.lamp ? '' : row(this.t('up_lamp'), this.t('up_lamp_desc'), this.peso(650), 'buy-lamp', this.state.currency < 650),
      ].join(''))}
      ${this.ui.sectionHTML(this.t('paint'), `<p class="empty-note">${this.t('paint_cost')}</p><div style="display:flex;gap:8px;flex-wrap:wrap">${paints}</div>`)}
      ${stranded ? this.ui.sectionHTML('', `<button class="mini-btn danger" data-act="tow">${this.t('request_tow').replace('₱150', towCost ? '₱150' : (this.isFil() ? 'libre ang una' : 'first one free'))}</button>`) : ''}`;
    this.ui.openPanel('repair', `${this.t('repair_shed')} — Lito`, html, { moneyText: this.peso(this.state.currency), icon: 'wrench' });
  }

  /* ================= cooking ================= */
  _recipeStatus(r) {
    const fish = findUsableFish(this.state, 'inventory', r.fishSpecies, r.requiresFresh || 20);
    const missing = [];
    for (const ing of r.ingredients) {
      const have = countItem(this.state, 'inventory', ing.item);
      if (have < ing.qty) missing.push(`${this.itemName(itemById.get(ing.item))} (${have}/${ing.qty})`);
    }
    return { fish, missing, learned: this.state.learnedRecipes.includes(r.id) };
  }

  renderCooking() {
    this._cookingPanelWasOpen = true;
    const activeHtml = this.cooking ? (() => {
      const r = recipeById.get(this.cooking.recipeId);
      return `<div class="detail-box">
        <strong>${this.recipeName(r)}</strong> — ${this.t('cook_stop')}
        <div class="cook-track"><div class="cook-zone" style="left:55%;width:27%"></div><div class="cook-marker" id="cook-marker" style="left:${this.cooking.progress * 100}%"></div></div>
        <button class="mini-btn danger" data-act="cook-stop">${this.t('cook_stop')}</button>
      </div>`;
    })() : '';
    const rows = recipeData.map(r => {
      const st = this._recipeStatus(r);
      const fishNames = r.fishSpecies.map(id => this.speciesName(speciesById.get(id))).join(', ');
      const ings = r.ingredients.map(i => `${this.itemName(itemById.get(i.item))} ×${i.qty}`).join(' • ');
      const desc = `${this.isFil() ? r.descFil : r.descEn}<br><span style="opacity:.85">${fishNames} — ${ings}</span>`;
      let label = this.t('cook_start'), disabled = false;
      if (!st.learned) { label = ''; disabled = true; }
      else if (!st.fish) { label = this.isFil() ? 'Walang sariwang isda' : 'No fresh fish'; disabled = true; }
      else if (st.missing.length) { label = this.t('missing_ingredients'); disabled = true; }
      return this.ui.rowHTML({ title: this.recipeName(r), desc, priceText: this.peso(r.basePrice), actions: [{ act: 'cook-start', id: r.id, label, disabled: disabled || !!this.cooking }] });
    }).join('');
    const html = `<p class="empty-note">${this.t('not_learned_cook')}</p>${activeHtml}${this.ui.sectionHTML(this.t('cooking'), rows)}`;
    this.ui.openPanel('cook', `${this.isFil() ? 'Carinderia ni Ate Mila' : "Ate Mila's Carinderia"}`, html, { moneyText: this.peso(this.state.currency), icon: 'pot' });
    if (this.cooking) this.ui.updateCookMarker(this.cooking.progress);
  }

  startCooking(recipeId) {
    const r = recipeById.get(recipeId);
    if (!r || this.cooking) return;
    const st = this._recipeStatus(r);
    if (!st.learned) { this.toast(this.t('recipe_locked'), 'bad'); return; }
    if (!st.fish) { this.toast(this.isFil() ? 'Walang sariwang isda para sa recipe na ito.' : 'No fresh fish for this recipe.', 'bad'); return; }
    if (st.missing.length) { this.toast(`${this.t('missing_ingredients')} ${st.missing.join(', ')}`, 'bad'); return; }
    // consume exactly once, at start
    const fishInst = st.fish;
    if (!removeInstance(this.state, 'inventory', fishInst.uid)) return;
    for (const ing of r.ingredients) removeItem(this.state, 'inventory', ing.item, ing.qty);
    this.cooking = { recipeId, progress: 0, duration: r.cookSeconds, fishSpecies: fishInst.speciesId, fishSize: fishInst.sizeKg, preservedSeconds: 0 };
    audio.sizzle(true);
    this.renderCooking();
    this.toast(`${this.recipeName(r)}… ${this.t('cook_stop')}`, 'info', 2500);
  }

  finishCooking(progress) {
    if (!this.cooking) return;
    const c = this.cooking; this.cooking = null;
    audio.sizzle(false);
    const r = recipeById.get(c.recipeId);
    const quality = qualityForProgress(Math.min(1, progress));
    const inst = addInstance(this.state, 'inventory', {
      itemId: r.dishItem, kind: 'dish', recipeId: r.id, quality,
      basePrice: r.basePrice, preserved: !!r.preserved, freshness: 100,
    });
    void inst;
    this.state.stats.cookedCount++;
    const firstTime = !this.state.flags['cooked_' + r.id];
    if (firstTime) {
      this.state.flags['cooked_' + r.id] = true;
      addJournal(this.state, 'recipe', this.t('first_recipe_journal', { name: this.recipeName(r) }), this.t('first_recipe_journal', { name: r.en }));
    }
    this.toast(`${this.recipeName(r)} — ${this.t(QUALITY_LABEL_KEY[quality])} (${this.peso(dishPrice(r.basePrice, quality))})`, quality === 'perfect' ? 'good' : quality === 'burnt' ? 'bad' : 'info');
    this.progressQuest('cook', 1, r.id);
    this.saveGame(false);
    if (this.ui.currentPanel === 'cook') this.renderCooking();
  }

  /* ================= encyclopedia / quests / journal ================= */
  renderEncyclopedia() {
    const sel = this._encyclopediaSelected || Object.keys(this.state.discovered)[0] || fishData[0].id;
    this._encyclopediaSelected = sel;
    const sp = speciesById.get(sel);
    const disc = this.state.discovered[sel];
    const order = { catchable: 0, dangerous: 1, observation: 2 };
    const entries = [...fishData].sort((a, b) => {
      const da = this.state.discovered[a.id] ? 0 : 1, db = this.state.discovered[b.id] ? 0 : 1;
      return da - db || (order[a.type] ?? 3) - (order[b.type] ?? 3) || a.fil.localeCompare(b.fil);
    });
    const list = entries.map(e => {
      const found = !!this.state.discovered[e.id];
      const typeCls = e.type === 'dangerous' ? 'danger' : e.type === 'observation' ? 'obs' : 'a';
      const typeTxt = e.type === 'catchable' ? (this.isFil() ? 'Mahuhuli' : 'Catchable') : e.type === 'observation' ? (this.isFil() ? 'Obserbasyon' : 'Observation') : (this.isFil() ? 'Delikado' : 'Dangerous');
      return `<button class="mini-btn ${e.id === sel ? '' : 'secondary'}" data-act="ency-select" data-id="${e.id}" style="width:100%;text-align:left;margin-bottom:6px;justify-content:space-between;display:flex">
        <span>${found ? e.fil : '‘???’'}</span><span class="chip ${typeCls}" style="margin-left:auto">${typeTxt}</span></button>`;
    }).join('');
    let detail = '';
    if (sp) {
      if (!disc) {
        detail = `<p><strong>???</strong></p><p class="empty-note">${this.isFil() ? 'Hindi pa nadidiskubre. Hanapin ito sa dagat — sa bahura, putikan, o malalim na tubig ayon sa oras ng araw.' : 'Not yet discovered. Look for it on reefs, mudflats, or in deep water depending on the time of day.'}</p>`;
      } else {
        const typeTxt = sp.type === 'catchable' ? (this.isFil() ? 'Mahuhuli' : 'Catchable') : sp.type === 'observation' ? (this.isFil() ? 'Obserbasyon lamang' : 'Observation only') : (this.isFil() ? 'Delikado — obserbahan lamang' : 'Dangerous — observe only');
        detail = `
          <h3 style="margin-top:0">${sp.fil} <span style="font-weight:400">/ ${sp.en}</span></h3>
          <p><em>${sp.sci}${sp.sciNote ? ` (${sp.sciNote})` : ''}</em></p>
          <div class="kv"><span>${this.isFil() ? 'Uri' : 'Type'}</span><b>${typeTxt}${sp.protected ? ' • ' + (this.isFil() ? 'Protektado' : 'Protected') : ''}</b></div>
          ${sp.danger ? `<div class="kv"><span>${this.isFil() ? 'Babala' : 'Warning'}</span><b style="color:#c0392b">${sp.danger === 'venomous' ? (this.isFil() ? 'MAKAMANDAG (venomous)' : 'VENOMOUS') : (this.isFil() ? 'MAKALASON (poisonous)' : 'POISONOUS')}</b></div>` : ''}
          <div class="kv"><span>${this.isFil() ? 'Tirahan' : 'Habitat'}</span><b>${sp.habitats.join(', ')}</b></div>
          <div class="kv"><span>${this.t('depth')}</span><b>${sp.depthMin}–${sp.depthMax} m</b></div>
          <div class="kv"><span>${this.isFil() ? 'Laki' : 'Size'}</span><b>${sp.sizeMinKg}–${sp.sizeMaxKg} kg</b></div>
          <div class="kv"><span>${this.isFil() ? 'Natuklasan' : 'Discovered'}</span><b>${disc.count}× • ${this.isFil() ? 'pinakamalaki' : 'biggest'} ${disc.biggestKg} kg</b></div>
          <p style="line-height:1.6">${this.isFil() ? sp.noteFil : sp.noteEn}</p>`;
      }
    }
    const foundCount = Object.keys(this.state.discovered).length;
    const html = `<p class="empty-note">${foundCount}/${fishData.length} — ${this.t('encyclopedia')}</p>
      <div class="two-col"><div style="max-height:52vh;overflow:auto;padding-right:4px">${list}</div><div class="detail-box">${detail}</div></div>`;
    this.ui.openPanel('encyclopedia', `${this.t('encyclopedia')} (${foundCount}/${fishData.length})`, html, { icon: 'fish' });
  }

  _questState(id) { return this.state.quests[id] || { status: 'notstarted', progress: 0 }; }

  renderQuests() {
    const qrows = questData.map(q => {
      const st = this._questState(q.id);
      if (st.status === 'notstarted') return '';
      const statusTxt = st.status === 'done' ? '' : st.status === 'ready' ? `⭐ ${this.t('quest_ready_talk', { name: q.giver })}` : `${st.progress}/${q.objectiveCount}`;
      return this.ui.rowHTML({ title: this.questTitle(q), desc: this.questDesc(q), chip: { cls: st.status === 'done' ? 'a' : 's', text: statusTxt } });
    }).join('');
    const journal = this.state.journal.length ? this.state.journal.map(j => {
      const txt = this.isFil() ? (j.textFil || j.textEn) : (j.textEn || j.textFil);
      return `<div class="journal-item"><span class="when">${this.t('day')} ${dayOf(j.atMinutes)} ${formatGameTime(j.atMinutes)}</span><br>${txt}</div>`;
    }).join('') : `<div class="empty-note">${this.t('no_quest')}</div>`;
    const gal = this._gallery();
    const galHtml = gal.length ? `<div class="gallery-grid">${gal.map(p => `<figure><img src="${p.src}" alt=""><figcaption>${this.t('day')} ${dayOf(p.at)} • ${formatGameTime(p.at)}</figcaption></figure>`).join('')}</div>` : `<div class="empty-note">${this.t('gallery_empty')}</div>`;
    const html = `${this.ui.sectionHTML(this.t('quest_log'), qrows || `<div class="empty-note">${this.t('no_quest')}</div>`)}
      ${this.ui.sectionHTML(this.t('journal'), journal)}
      ${this.ui.sectionHTML(this.t('gallery'), galHtml)}`;
    this.ui.openPanel('quests', `${this.t('quests')}`, html, { icon: 'scroll' });
  }

  renderMap() {
    const s = this.state;
    const html = `<canvas id="map-canvas" width="940" height="720"></canvas>
      <p class="empty-note">${this.isFil() ? 'Pindutin ang M o isara para bumalik. Ang pulang tuldok ay patibong; ang kayumanggi ay mooring post.' : 'Press M or close to return. Red dots are traps; brown dots are mooring posts.'}</p>`;
    this.ui.openPanel('map', `${this.t('map')}`, html, { icon: 'map' });
    requestAnimationFrame(() => {
      const cv = document.getElementById('map-canvas');
      if (cv) this.ui.drawMap(cv, this._mapVM(), true);
    });
  }

  _mapVM() {
    const s = this.state;
    const p = this.playerCtrl.group.position;
    return {
      focus: s.player.onBoat ? { x: this.boatCtrl.group.position.x, z: this.boatCtrl.group.position.z } : { x: p.x, z: p.z },
      player: { x: p.x, z: p.z },
      boat: { x: s.boat.x, z: s.boat.z, yaw: s.boat.yaw },
      moorings: this.world.moorings,
      traps: s.traps,
      mudflat: { x: MUDFLAT_CENTER.x, z: MUDFLAT_CENTER.z, label: this.t('location_mudflat') },
      islands: islandData.filter(i => ['bato', 'verde_far', 'puerto_far'].includes(i.id)).map(i => ({ ...i, label: this.loc.pick(i), far: i.id.includes('far') })),
      marks: [
        { x: 58, z: 58, label: this.t('location_reef') },
        { x: 0, z: 14, label: this.loc.pick(islandData.find(i => i.id === 'san_isidro')) },
      ],
    };
  }

  renderRadio() {
    const mins = this.state.timeMinutes;
    const w = weatherAt(mins).type;
    const tideTxt = `${this.t('tide_' + tidePhaseAt(mins))} (${tideHeightAt(mins) >= 0 ? '+' : ''}${tideHeightAt(mins).toFixed(1)}m)`;
    const demand = dailyDemand(dayOf(mins), 'village');
    const tips = this.isFil()
      ? ['Sinabi ni Aling Rosa: ang sariwang bangus ay mahal ngayon.', 'Paalala ni Kapitan Elias: huwag abalahin ang mga pawikan.', 'Sabi ng radyo: ang papalayang tubig ang nagdadala ng maraming isda.', 'Si Lola Ising: ang daing ay tumatagal nang matagal sa bahay.']
      : ['Aling Rosa says: fresh bangus is in demand today.', 'Kapitan Elias reminds everyone: never disturb sea turtles.', 'Radio: a moving tide brings feeding fish.', 'Lola Ising: daing keeps a long time at home.'];
    const html = `<div class="detail-box" style="line-height:1.7">
      <p><b>${this.t('forecast', { weather: this.t('weather_' + w), tide: tideTxt, demand: '×' + demand })}</b></p>
      <p>${tips[dayOf(mins) % tips.length]}</p>
      ${w === 'bagyo' ? `<p class="empty-note">${this.t('radio_bagyo')}</p>` : w === 'rainy' ? `<p class="empty-note">${this.t('radio_rain_fish')}</p>` : ''}
      <p class="empty-note">${this.t('tide')}: ${tideTxt} • ${this.t('next_tide_change', { time: formatGameTime(nextTideTransitionAt(mins)) })}</p>
      ${this.state.boat.fuel <= 0 ? `<button class="mini-btn danger" data-act="tow">${this.t('request_tow')}</button>` : ''}
    </div>`;
    this.ui.openPanel('radio', `${this.t('radio')}`, html, { icon: 'radio' });
  }

  /* ================= quests ================= */
  updateObjective() {
    if (this.mode !== 'playing') { this.ui.setObjective(''); return; }
    const chain = [
      ['unang_huli', 'tonyo'], ['tanghalian', 'mila'], ['patibong_quest', 'tonyo'],
      ['ayos_bangka', 'lito'], ['pawikan_quest', 'Elias'], ['lola_kuwento', 'ising'],
    ];
    for (const [qid] of chain) {
      const st = this._questState(qid);
      if (st.status === 'done') continue;
      const q = questById.get(qid);
      let txt;
      if (st.status === 'notstarted') txt = `${this.t('objective')}: ${this.t('talk')} ${this._npcName(q.giver)}`;
      else if (st.status === 'ready') txt = `${this.t('objective')}: ${this.t('quest_ready_talk', { name: this._npcName(q.giver) })}`;
      else txt = `${this.t('objective')}: ${this.questTitle(q)} (${st.progress}/${q.objectiveCount})`;
      this.ui.setObjective(txt);
      return;
    }
    this.ui.setObjective(`${this.t('goal')}`);
  }

  _npcName(id) {
    const n = this.world?.npcs.find(x => x.id === id);
    return n ? n.name : id;
  }

  acceptQuest(id) {
    const q = questById.get(id);
    if (!q || this._questState(id).status !== 'notstarted') return;
    this.state.quests[id] = { status: 'active', progress: 0, baselineEarned: this.state.stats.earnedTotal };
    this.toast(`⭐ ${this.t('quest_accepted', { title: this.questTitle(q) })}`, 'good');
    this.updateObjective();
  }

  completeQuest(id) {
    const q = questById.get(id);
    const st = this._questState(id);
    if (!q || st.status === 'done') return;
    this.state.quests[id] = { ...st, status: 'done', progress: q.objectiveCount };
    if (q.rewardPhp) this.state.currency += q.rewardPhp;
    if (q.rewardItem) addStack(this.state, 'inventory', q.rewardItem, q.rewardQty || 1);
    if (q.unlockRecipe && !this.state.learnedRecipes.includes(q.unlockRecipe)) this.state.learnedRecipes.push(q.unlockRecipe);
    if (q.unlockFlag) this.state.flags[q.unlockFlag] = true;
    this.toast(`${this.t('quest_done', { title: this.questTitle(q), reward: this.peso(q.rewardPhp || 0) })}`, 'good', 6000);
    addJournal(this.state, 'quest', `Natapos: ${q.titleFil}`, `Completed: ${q.titleEn}`);
    audio.coin();
    this.updateObjective();
    this.saveGame(false);
  }

  progressQuest(type, amount = 1, refId = null) {
    for (const q of questData) {
      const st = this._questState(q.id);
      if (st.status !== 'active') continue;
      if (q.objectiveType !== type) continue;
      if (q.objectiveId && q.objectiveId !== refId) continue;
      if (type === 'earn') {
        const base = st.baselineEarned || 0;
        st.progress = Math.min(q.objectiveCount, Math.max(0, this.state.stats.earnedTotal - base));
      } else {
        st.progress = Math.min(q.objectiveCount, (st.progress || 0) + amount);
      }
      this.state.quests[q.id] = st;
      if (st.progress >= q.objectiveCount) {
        if (AUTO_COMPLETE_QUESTS.has(q.id)) this.completeQuest(q.id);
        else st.status = 'ready';
      }
      this.updateObjective();
    }
  }

  /* ================= dialogue ================= */
  _dialogueOptions(npcId) {
    const opts = [{ act: 'dialogue-opt', id: 'quest', icon: 'star', label: this.isFil() ? 'Tungkol sa pakikipagsapalaran' : 'About quests' }];
    opts.push({ act: 'dialogue-opt', id: 'weather', icon: 'cloud', label: this.t('ask_weather') });
    if (npcId === 'rosa') opts.push({ act: 'open-market', icon: 'fish', label: this.t('open_market') });
    if (npcId === 'mila') opts.push({ act: 'open-cook', icon: 'pot', label: this.t('open_cook_station') });
    if (npcId === 'lito') opts.push({ act: 'open-repair', icon: 'wrench', label: this.t('open_repair') });
    if (npcId === 'ising') opts.push({ act: 'dialogue-opt', id: 'recipe', icon: 'scroll', label: this.t('ask_recipe') });
    if (npcId === 'tonyo' || npcId === 'nico' || npcId === 'dario') opts.push({ act: 'dialogue-opt', id: 'tips', icon: 'cast', label: this.isFil() ? 'Mga tip sa pangingisda' : 'Fishing tips' });
    if (npcId === 'Elias') opts.push({ act: 'dialogue-opt', id: 'sustainability', icon: 'leaf', label: this.t('sustainability') });
    if (npcId === 'dario') {
      const today = dayOf(this.state.timeMinutes);
      if (this._darioWantsBaitToday()) opts.push({ act: 'dialogue-opt', id: 'give_bait', icon: 'basket', label: this.t('dario_give_bait') });
      const asked = this.state.flags.darioBaitAskedDay === today;
      opts.push({ act: 'dialogue-opt', id: 'ask_bait', icon: 'fish', label: asked ? this.t('dario_asked_bait') : this.t('dario_ask_bait') });
    }
    opts.push({ act: 'dialogue-opt', id: 'gift', icon: 'fish', label: this.t('gift_open') });
    opts.push({ act: 'dialogue-opt', id: 'close', label: this.t('dialogue_close') });
    return opts;
  }

  showNpcDialogue(npcId, customText = null) {
    const npc = this.world.npcs.find(n => n.id === npcId);
    if (!npc) return;
    this.currentNpc = npcId;
    const greetings = {
      tonyo: this.isFil() ? 'Kumusta. Ang bangka ni Lolo Berto ay naghihintay sa pantalan. Maingat sa lubid — itali lagi bago bumaba.' : "Hello. Lolo Berto's banca waits at the dock. Mind the rope — always tie up before stepping off.",
      rosa: this.isFil() ? 'Magandang araw! Sariwa ang bangus ngayong umaga. Ang presyo ay nakadepende sa sariwa, laki at demand ng araw.' : 'Good day! Bangus is fresh this morning. Prices depend on freshness, size and today\'s demand.',
      mila: this.isFil() ? 'Halika, malapit na ang tanghalian. Ang inihaw ay pinakamasarap kapag hindi nasunog — bantayan ang apoy!' : 'Come, lunch is near. Grilled fish is best not burnt — watch the fire!',
      lito: this.isFil() ? 'Ang “Bituin” ay matibay pa, pero kailangan ng pagmamahal. Puwede nating ayusin at kulayan.' : "The 'Bituin' is still sturdy, but she needs love. We can repair and repaint her.",
      Elias: this.isFil() ? 'Mabuhay ang barangay. Ang dagat ay nagbibigay sa atin — ingatan natin ito para sa mga bata.' : 'Welcome to the barangay. The sea provides for us — let us care for it for the children.',
      nico: this.isFil() ? 'Sana makahuli ka ng kahit singlaki ng sa akin. Sa bahura sa timog-silangan ang lapu-lapu!' : 'Hope you catch something half as big as mine. Groupers hang around the southeast reef!',
      dario: this._darioWantsBaitToday()
        ? (this.isFil() ? 'Kumusta, apo ng San Isidro! Ako si Mang Dario ng Puerto Maharlika. Naubusan ako ng pain — mahiram naman kahit isa? Malaking tulong sa laot.' : "Hello, young one of San Isidro! I'm Mang Dario from Puerto Maharlika. I've run out of bait — could I borrow just one? It would mean a lot out there.")
        : (this.isFil() ? 'Kumusta! Mang Dario ako, mula Puerto Maharlika. Dito ako nangangawil sa pantalan ninyo ngayon. Ang ayos ng nayon ninyo, nakakainggit.' : "Hello! I'm Mang Dario, from Puerto Maharlika. I'm fishing your pier today. Such a tidy nayon you have — makes me envious."),
      ising: this.isFil() ? 'Ikaw na pala. Ang lolo mo ay mahilig magtago ng mga kuwento sa dagat… at sa mga lumang notebook.' : 'So it is you. Your grandfather loved hiding stories in the sea… and in old notebooks.',
    };
    this._setPrompt(null);
    const frPts = this._friend(npcId);
    const filled = Math.min(5, Math.round(frPts / 20));
    const hearts = frPts > 0 ? ` ${'♥'.repeat(filled)}${'♡'.repeat(5 - filled)}` : '';
    this.ui.showDialogue({ name: npc.name + hearts, text: customText || greetings[npcId] || '', options: this._dialogueOptions(npcId) });
    if (!customText) {
      this._greetedSet ||= new Set();
      if (!this._greetedSet.has(npcId)) { this._greetedSet.add(npcId); this._playGreeting(npcId); }
    }
  }

  _playGreeting(npcId) {
    if (!this.settings.narration) return;
    const lang = this.isFil() ? 'fil' : 'en';
    const key = 'greet_' + npcId;
    const text = this.t(key);
    if (text && text !== key) this.ui.showSubtitle(text, 4600);
    if (npcId === 'dario') return; // no recorded greeting clip yet — subtitle only
    try {
      const a = new Audio(`audio/narr2/greet-${npcId}-${lang}.mp3`);
      a.addEventListener('error', () => { a.src = `audio/narr2/greet-${npcId}-fil.mp3`; a.play().catch(() => {}); }, { once: true });
      a.volume = this.settings.voiceVolume ?? 0.9;
      a.play().catch(() => {});
      this._greetAudio = a;
    } catch { /* audio optional */ }
  }

  _darioWantsBaitToday() {
    const s = this.state;
    if (!s) return false;
    const today = dayOf(s.timeMinutes);
    const f = (s.flags ||= {});
    if (f.darioBaitRequestDay !== today) {
      // deterministic per-day: Mang Dario is short on roughly 2 of 3 days
      const h = ((today * 2654435761) >>> 0) % 3;
      f.darioBaitRequestDay = today;
      f.darioWantsBait = h !== 0 && f.darioBaitDoneDay !== today;
    }
    return !!f.darioWantsBait && f.darioBaitDoneDay !== today;
  }

  _darioFriendBump(pts) {
    const f = (this.state.flags ||= {});
    f.friendship = f.friendship || {};
    f.friendship.dario = Math.min(100, (f.friendship.dario || 0) + pts);
  }

  _darioAskBait() {
    const s = this.state;
    const fil = this.isFil();
    const today = dayOf(s.timeMinutes);
    if (s.flags.darioBaitAskedDay === today) {
      this.showNpcDialogue('dario', fil ? 'Naibigay ko na ang pain ko ngayon, apo. Bumalik ka bukas — maagang hipon ang dala ko palagi.' : 'I have given out my bait for today, apo. Come back tomorrow — I always bring fresh shrimp early.');
      return;
    }
    s.flags.darioBaitAskedDay = today;
    addStack(s, 'inventory', 'pain', 2);
    this._darioFriendBump(3);
    if (audio.blip) { audio.blip(880, 0.12, 'sine', 0.3); setTimeout(() => audio.blip(1174, 0.1, 'sine', 0.25), 90); }
    addJournal(s, 'hint', 'Nagbigay si Mang Dario ng 2 pain.', 'Mang Dario gave you 2 bait.');
    this.showNpcDialogue('dario', fil ? 'Ay, sige! May sobra akong hipon sa balde. Heto — dalawang pain para sa iyo. Ingat sa laot, ha? Ang pakikisama ay yaman din.' : 'Ah, of course! I have extra shrimp in my bucket. Here — two baits for you. Take care out there, eh? Sharing is wealth too.');
    this.saveGame(false);
  }

  _darioGiveBait() {
    const s = this.state;
    const fil = this.isFil();
    if (countItem(s, 'inventory', 'pain') < 1) {
      this.showNpcDialogue('dario', fil ? 'Ay salamat sa alok, pero wala ka rin palang pain ngayon. Ayos lang — sa sari-sari store, mura lang iyon.' : "Thank you for offering, but you don't have any bait either right now. No worries — it's cheap at the sari-sari store.");
      return;
    }
    if (removeItem(s, 'inventory', 'pain', 1)) {
      s.flags.darioWantsBait = false;
      s.flags.darioBaitDoneDay = dayOf(s.timeMinutes);
      this._darioFriendBump(8);
      if (audio.blip) { audio.blip(784, 0.12, 'sine', 0.3); setTimeout(() => audio.blip(1046, 0.12, 'sine', 0.3), 100); }
      addJournal(s, 'social', 'Binigyan mo si Mang Dario ng 1 pain.', 'You gave Mang Dario 1 bait.');
      this.showNpcDialogue('dario', fil ? 'Maraming salamat, apo! Isang pain lang, pero malaking bagay na iyan sa laot. Pag may sobra ako, sa iyo agad.' : 'Thank you so much, apo! Just one bait, but that means a lot out at sea. When I have extra, you shall have it first.');
      this.saveGame(false);
    }
  }

  _forecastText() {
    const mins = this.state.timeMinutes;
    const w = this.t('weather_' + weatherAt(mins).type);
    const tideTxt = `${this.t('tide_' + tidePhaseAt(mins))} (${tideHeightAt(mins) >= 0 ? '+' : ''}${tideHeightAt(mins).toFixed(1)}m, ${this.t('next_tide_change', { time: formatGameTime(nextTideTransitionAt(mins)) })})`;
    return this.isFil()
      ? `Panahon ngayon: ${w}. Tubig: ${tideTxt}. Demand sa palengke: ×${dailyDemand(dayOf(mins), 'village')}. ${weatherAt(mins).type === 'bagyo' ? 'Bagyo ngayon — manatili sa lupa at maghintay.' : weatherAt(mins).type === 'rainy' ? 'Mag-ingat sa madulas na pantalan, at masigasig ang isda kapag umuulan.' : weatherAt(mins).type === 'windy' ? 'Mahangin sa laot — manatili sa mababaw kung maaari.' : 'Magandang araw para sa pangingisda.'}`
      : `Weather now: ${w}. Tide: ${tideTxt}. Market demand: ×${dailyDemand(dayOf(mins), 'village')}. ${weatherAt(mins).type === 'bagyo' ? 'A storm today — stay ashore and wait it out.' : weatherAt(mins).type === 'rainy' ? 'Careful on the slippery dock; fish feed well in rain.' : weatherAt(mins).type === 'windy' ? 'Windy offshore — stay in the shallows if you can.' : 'A fine day for fishing.'}`;
  }

  _questTalk(npcId) {
    const fil = this.isFil();
    const done = id => this._questState(id).status === 'done';
    const active = id => this._questState(id).status === 'active';
    if (npcId === 'tonyo') {
      if (!done('unang_huli') && !active('unang_huli')) {
        this.acceptQuest('unang_huli');
        return fil ? 'Hulihin mo ang una mong isda gamit ang handline (F) malapit sa pantalan o mula sa bangka. Kapag may kumagat, hatawin sa berdeng bahagi!' : 'Catch your first fish with the handline (F) near the dock or from the boat. When something bites, reel in the green zone!';
      }
      if (done('unang_huli') && !done('patibong_quest') && !active('patibong_quest')) {
        this.acceptQuest('patibong_quest');
        return fil ? 'Sa kanlurang tidal flat, kapag low tide, ilagay ang bubo. Bumalik pagkalipas ng ilang oras para sa alimango. Huwag ilagay sa tuyong lupa.' : 'On the western tidal flat at low tide, set a bubo. Return after a few hours for mud crabs. Never set it on permanently dry land.';
      }
      return fil ? 'Alam mo na ang mga dasar. Ang gumagalaw na tubig ay nagpapakain sa isda.' : 'You know the basics now. Moving water feeds the fish.';
    }
    if (npcId === 'mila') {
      if (!active('tanghalian') && !done('tanghalian')) {
        this.acceptQuest('tanghalian');
        return fil ? 'Magluto ng Inihaw na Isda sa carinderia. Kailangan ng sariwang isda, kalamansi, toyo at bawang. Ihinto sa ginintuang bahagi!' : 'Cook Inihaw na Isda at the carinderia. You need fresh fish, calamansi, soy sauce and garlic. Stop in the golden zone!';
      }
      return fil ? 'Amoy pa lang, alam kong ikaw ang nagluto. Salamat sa tanghalian!' : 'I can smell your cooking already. Thank you for lunch!';
    }
    if (npcId === 'lito') {
      if (!active('ayos_bangka') && !done('ayos_bangka')) {
        this.acceptQuest('ayos_bangka');
        return fil ? 'Kung kumita ka na ng ₱500 sa pagbebenta, kausapin ulit ako — bibigyan kita ng diskwento sa pagkukumpuni.' : 'Once you have earned ₱500 from selling, talk to me again — I will give you a repair discount.';
      }
      if (this._questState('ayos_bangka').status === 'ready') {
        this.completeQuest('ayos_bangka');
        return fil ? 'Naririnig ko ang tagumpay ng benta mo! Mula ngayon, 15% diskwento sa talyer. Ang Bituin ay maganda ulit.' : 'I hear your sales success! From now on, 15% off at the repair shed. The Bituin will look loved again.';
      }
      const st = this._questState('ayos_bangka');
      return fil ? `Kita mula sa benta: ₱${(st.progress || 0)}/500. Patuloy lang.` : `Sales earnings: ₱${st.progress || 0}/500. Keep going.`;
    }
    if (npcId === 'Elias') {
      if (!active('pawikan_quest') && !done('pawikan_quest')) {
        this.acceptQuest('pawikan_quest');
        return fil ? 'May pawikang dumadalaw sa laot sa silangan. Obserbahan mula sa malayo (E) nang hindi lumalapit. Hindi ito hulihin — iyan ang batas at asal.' : 'A sea turtle visits offshore to the east. Observe from a distance (E) without approaching. Never catch one — that is law and courtesy.';
      }
      if (this._questState('pawikan_quest').status === 'ready') {
        this.completeQuest('pawikan_quest');
        return fil ? 'Tama ang ginawa mo: tumingin nang tahimik. Ang barangay ay nagpapasalamat.' : 'You did right: watched quietly. The barangay thanks you.';
      }
      return fil ? 'Nakakita ka na ba ng pawikan? Sa laot sa silangan, malapit sa ibabaw.' : 'Have you seen the turtle? Offshore east, near the surface.';
    }
    if (npcId === 'ising') {
      if (!active('lola_kuwento') && !done('lola_kuwento')) {
        this.acceptQuest('lola_kuwento');
        return fil ? 'Itinago ng lolo mo ang kanyang notebook sa mabatong islet sa silangan. Dalhin ang bangka, basahin ang tubig, at hanapin ang maliit na baul.' : "Your grandfather hid his notebook on the rocky islet to the east. Take the boat, mind the water, and find the small chest.";
      }
      if (done('lola_kuwento')) return fil ? 'Sabi ng lolo mo: “Iwanang mas malinis ang dagat kaysa dinatnan mo.” Huwag kalimutan.' : "Your grandfather said: 'Leave the sea a little cleaner than you found it.' Remember that.";
      return fil ? 'Sa mabatong islet sa silangan… hanapin ang baul.' : 'On the rocky islet to the east… find the chest.';
    }
    if (npcId === 'dario') {
      return fil ? 'Sa Puerto Maharlika, ang pain ay hipon na buhay sa bakawan. Dito sa inyo, subukan mo ang maagang umaga sa pantalan — tahimik ang tubig at mabilis kumagat.' : 'In Puerto Maharlika, bait is live shrimp from the mangroves. Here, try the early morning at the pier — calm water, fast bites.';
    }
    return fil ? 'Tuloy lang sa tahimik na buhay sa dagat.' : 'Keep going with the quiet sea life.';
  }

  /* ================= actions ================= */
  toast(text, kind = 'info', ms) { this.ui.toast(text, kind, ms); }

  onAction(act, ds) {
    audio.ensure();
    switch (act) {
      case 'confirm-yes': {
        const cb = this.confirmCb; this.confirmCb = null;
        const ret = this.confirmReturn; const toMenu = this._returnToMenuAfterConfirm;
        if (toMenu) { this.ui.closePanel(); cb?.(); if (this.mode === 'menu') this.ui.showMenu(this.hasSave); }
        else if (ret) { cb?.(); this.renderPanel(ret); }
        else { this.ui.closePanel(); cb?.(); }
        this._returnToMenuAfterConfirm = false;
        break;
      }
      case 'confirm-no': {
        const ret = this.confirmReturn; this.confirmCb = null; this._returnToMenuAfterConfirm = false;
        if (ret && this.mode === 'playing') this.renderPanel(ret);
        else this.ui.closePanel();
        break;
      }
      case 'pause-resume': this.ui.closePanel(); break;
      case 'pause-save': this.saveGame(true); break;
      case 'pause-settings': this.renderSettings(); break;
      case 'pause-help': this.openHelp(); break;
      case 'pause-quit': this.quitToMenu(); break;
      case 'pause-delete':
        this.openConfirm({
          text: this.t('delete_save_confirm'), confirmLabel: this.t('yes'), danger: true, returnPanel: 'pause',
          onYes: async () => {
            await this.saveManager.deleteSave();
            this.hasSave = false;
            this.toast(this.isFil() ? 'Binura ang save.' : 'Save deleted.', 'bad');
            this.ui.closePanel(); this.ui.showMenu(false);
          },
        });
        break;
      case 'dialogue-opt': this.onDialogueOption(ds.id); break;
      case 'open-market': this.ui.hideDialogue(); this.renderMarket(); break;
      case 'open-cook': this.ui.hideDialogue(); this.renderCooking(); break;
      case 'open-repair': this.ui.hideDialogue(); this.renderRepair(); break;
      // inventory
      case 'inv-move': this.doInvMove(ds, false); break;
      case 'inv-move-one': this.doInvMove(ds, true); break;
      case 'inv-use': this.doInvUse(ds); break;
      case 'discard': {
        const from = ds.id, uid = ds.uid;
        this.openConfirm({
          text: this.isFil() ? 'Itapon ito? Hindi na ito maibabalik.' : 'Discard this item? It cannot be recovered.',
          confirmLabel: this.t('discard'), danger: true, returnPanel: 'inventory',
          onYes: () => { removeInstance(this.state, from, uid); this.renderInventory(); this.toast(this.t('discard'), 'info', 1500); },
        });
        break;
      }
      case 'release': this.doRelease(ds.id, ds.uid); break;
      case 'place-trap': this.placeTrap(ds.id); break;
      // shops
      case 'buy': this.buyItem(ds.id); break;
      case 'buy-recipe': this.buyRecipe(ds.id); break;
      case 'buy-icebox': this.buyIcebox(); break;
      case 'buy-bigtank': this.buyUpgrade('bigTank', 900); break;
      case 'buy-engine': this.buyUpgrade('engine', 1400); break;
      case 'buy-lamp': this.buyUpgrade('lamp', 650); break;
      // market
      case 'sell-one': this.sellOne(ds.id, ds.uid); break;
      case 'sell-all': this.sellAll(); break;
      case 'job-claim': this._claimJob(parseInt(ds.id, 10)); break;
      case 'dry-one': this._dryFish(ds.uid); break;
      case 'gift-one': this._giveGift(ds.npc, ds.uid); break;
      case 'pay-utang': this._payUtang(); break;
      // repair
      case 'repair-full': this.doRepairFull(); break;
      case 'refuel5': this.doRefuel(5); break;
      case 'refuel-fill': this.doRefuel(this._fuelMax()); break;
      case 'paint': this.doPaint(ds.color); break;
      case 'tow': this.doTow(); break;
      // cooking
      case 'cook-start': this.startCooking(ds.id); break;
      case 'cook-stop': this.finishCooking(this.cooking?.progress ?? 0); break;
      // traps
      case 'trap-retrieve': this.retrieveTrap(ds.id); break;
      case 'trap-pickup': this.pickupTrap(ds.id); break;
      // encyclopedia
      case 'ency-select': this._encyclopediaSelected = ds.id; this.renderEncyclopedia(); break;
    }
  }

  onDialogueOption(id) {
    const npcId = this.currentNpc;
    if (id === 'close') { this.ui.hideDialogue(); this.currentNpc = null; return; }
    if (!npcId) return;
    if (id === 'ask_bait') this._darioAskBait();
    else if (id === 'give_bait') this._darioGiveBait();
    else if (id === 'weather') this.showNpcDialogue(npcId, this._forecastText());
    else if (id === 'quest') this.showNpcDialogue(npcId, this._questTalk(npcId));
    else if (id === 'gift') this._openGift(npcId);
    else if (id === 'tips') {
      const tips = this.isFil()
        ? ['Sa kanlurang putikan tuwing low tide: doon ang bubo at alimango.', 'Ang bahura sa timog-silangan ay maraming lapu-lapu tuwing umaga.', 'Umuulan? Masigasig ang isda. Mahangin sa laot? Manatili sa mababaw.', 'Ang gumagalaw na tubig (parating o paatras) ay nagpapakain sa isda.']
        : ['Western mudflat at low tide: bubu traps and mud crabs.', 'The southeast reef holds groupers in the morning.', 'Rainy? Fish are hungry. Windy offshore? Stay shallow.', 'Moving water — rising or falling — feeds the fish.'];
      this.showNpcDialogue(npcId, tips[(dayOf(this.state.timeMinutes) + this.state.stats.catchCount) % tips.length]);
    } else if (id === 'recipe') {
      if (npcId === 'ising') {
        if (!this.state.learnedRecipes.includes('daing')) {
          this.state.learnedRecipes.push('daing');
          addJournal(this.state, 'recipe', 'Natutunan ang Daing kay Lola Ising.', 'Learned Daing from Lola Ising.');
          this.showNpcDialogue(npcId, this.isFil() ? 'Narito ang lumang recipe ng daing ng lolo mo: asnan, bilad sa araw, at huwag madaliin. Natutunan mo ang Daing!' : 'Here is your grandfather\'s old daing recipe: salt, sun-dry, and do not rush it. You learned Daing!');
          this.saveGame(false);
        } else this.showNpcDialogue(npcId, this.isFil() ? 'Ang daing ay tumatagal nang matagal. Mainam kapag walang sariwang huli.' : 'Daing keeps a long time. Handy when the catch is poor.');
      } else this.showNpcDialogue(npcId, this._forecastText());
    } else if (id === 'sustainability') {
      this.showNpcDialogue(npcId, this.isFil()
        ? `Ang iyong paggalang sa dagat: ${this.state.reputation} puntos. Pinakawalan: ${this.state.stats.released}. Ang protektadong species ay hindi kailanman huhulihin o ibebenta dito.`
        : `Your care for the sea: ${this.state.reputation} points. Released: ${this.state.stats.released}. Protected species are never caught or sold here.`);
    }
  }

  doInvMove(ds, oneOnly) {
    const [to, from] = String(ds.id || '').split('|');
    const uid = ds.uid;
    const inst = findInstance(this.state, from, uid);
    if (!inst || !to) return;
    const itemDb = Object.fromEntries(itemData.map(i => [i.id, i]));
    // capacity check for the boat
    if (to === 'boatCargo') {
      const w = inst.kind === 'fish' ? (inst.sizeKg || 0) : (itemDb[inst.itemId]?.weightKg || 0.3) * (oneOnly ? 1 : (inst.qty || 1));
      if (containerWeightKg(this.state, 'boatCargo', itemDb) + w > BOAT_CAPACITY_KG + 0.001) {
        this.toast(this.t('boat_cargo_full'), 'bad'); return;
      }
    }
    if (oneOnly && inst.kind === 'stack' && inst.qty > 1) {
      removeItem(this.state, from, inst.itemId, 1);
      addStack(this.state, to, inst.itemId, 1);
    } else {
      transferInstance(this.state, from, to, uid);
    }
    audio.click();
    this.renderInventory();
  }

  doInvUse(ds) {
    const from = ds.id, uid = ds.uid;
    const inst = findInstance(this.state, from, uid);
    if (!inst) return;
    if (inst.itemId === 'gasul_container') {
      if (!this._nearBoat()) { this.toast(this.isFil() ? 'Lumapit muna sa bangka.' : 'Go to the banca first.', 'bad'); return; }
      const space = 20 - this.state.boat.fuel;
      if (space <= 0.05) { this.toast(this.isFil() ? 'Puno na ang tangke.' : 'Tank is full.', 'bad'); return; }
      const add = Math.min(5, space);
      this.state.boat.fuel = +(this.state.boat.fuel + add).toFixed(1);
      removeInstance(this.state, from, uid);
      this.toast(this.t('refueled', { litres: add.toFixed(1), fuel: this.state.boat.fuel.toFixed(1) }), 'good');
      this.renderInventory(); this.saveGame(false);
    }
  }

  doRelease(from, uid) {
    const inst = findInstance(this.state, from, uid);
    if (!inst) return;
    const sp = speciesById.get(inst.speciesId);
    removeInstance(this.state, from, uid);
    this.state.reputation += 3; this.state.stats.released++;
    this.toast(`${this.t('released')} ${sp ? `(${this.speciesName(sp)})` : ''}`, 'good');
    audio.splash();
    if (this.ui.currentPanel === 'inventory') this.renderInventory();
    else if (this.ui.currentPanel) this.renderCurrentPanel();
    this.saveGame(false);
  }

  /* ---------- economy actions ---------- */
  buyItem(id) {
    const def = itemById.get(id);
    if (!def) return;
    const price = Math.round(def.buyPrice * (this._friend('mila') >= 30 ? 0.9 : 1));
    const f = this.state.flags;
    if (this.state.currency < price) {
      const need = price - this.state.currency;
      const owed = f.utang || 0;
      if (owed + need > this._utangLimit()) { this.toast(this.t('not_enough_money'), 'bad'); return; }
      f.utang = owed + need;
      this.state.currency = 0;
      this.toast(this.t('utang_used', { amount: need }), 'info', 3400);
    } else this.state.currency -= price;
    if (def.id === 'baril') {
      if (this.state.toolsOwned.includes('rod')) return;
      this.state.toolsOwned.push('rod');
      this.currentTool = 'rod';
      this.toast(`${this.t('bought', { name: this.itemName(def) })} ${this.t('tool_rod')}`, 'good');
    } else if (def.id === 'lure') {
      if (this.state.toolsOwned.includes('lure')) return;
      this.state.toolsOwned.push('lure');
      this.toast(`${this.t('bought', { name: this.itemName(def) })}`, 'good');
    } else if (def.id === 'sibat') {
      if (this.state.toolsOwned.includes('spear')) return;
      this.state.toolsOwned.push('spear');
      this.currentTool = 'spear';
      this.playerCtrl.setSpearVisible(true);
      this.toast(`${this.t('bought', { name: this.itemName(def) })} — ${this.t('tool_spear')}`, 'good');
    } else if (def.id === 'tangke') {
      if (this.state.toolsOwned.includes('tank')) return;
      this.state.toolsOwned.push('tank');
      this.toast(`${this.t('bought', { name: this.itemName(def) })}`, 'good');
    } else {
      addStack(this.state, 'inventory', id, 1);
      this.toast(this.t('bought', { name: this.itemName(def) }), 'good');
    }
    audio.coin();
    this.renderShop(); this.saveGame(false);
  }

  buyRecipe(id) {
    if (this.state.currency < 150 || this.state.learnedRecipes.includes(id)) return;
    this.state.currency -= 150;
    this.state.learnedRecipes.push(id);
    this.toast(`${this.recipeName(recipeById.get(id))}`, 'good');
    audio.coin();
    this.renderMarket(); this.saveGame(false);
  }

  buyIcebox() {
    if (this.state.upgrades.iceBox || this.state.currency < 600) { this.toast(this.t('not_enough_money'), 'bad'); return; }
    this.state.currency -= 600;
    this.state.upgrades.iceBox = true;
    this.toast('Ice box', 'good');
    audio.coin();
    this.renderRepair(); this.saveGame(false);
  }

  buyUpgrade(kind, price) {
    this.state.upgrades = this.state.upgrades || {};
    if (this.state.upgrades[kind] || this.state.currency < price) { this.toast(this.t('not_enough_money'), 'bad'); return; }
    this.state.currency -= price;
    this.state.upgrades[kind] = true;
    audio.coin();
    this.toast(`${this.t('bought', { name: this.t({ bigTank: 'up_bigtank', engine: 'up_engine', lamp: 'up_lamp' }[kind] || 'up_engine') })}`, 'good');
    this.renderRepair(); this.saveGame(false);
  }

  _sellInstance(from, uid) {
    const inst = findInstance(this.state, from, uid);
    if (!inst) return 0;
    let price = 0;
    if (inst.kind === 'fish') {
      const sp = speciesById.get(inst.speciesId);
      if (!canSell(sp)) return 0;
      if ((inst.freshness ?? 100) < 10) return 0;
      price = rawFishPrice(sp, inst, dailyDemand(dayOf(this.state.timeMinutes), 'village'), 1) * (inst.speciesId === this._cravingId() ? 2 : 1) * (inst.shiny ? 5 : 1) * (inst.legendary ? 10 : 1) * (this._friend('rosa') >= 30 ? 1.1 : 1);
    } else if (inst.kind === 'dish') {
      if ((inst.freshness ?? 100) < 10) return 0;
      price = dishPrice(inst.basePrice, inst.quality, inst.freshness);
    } else if (inst.kind === 'stack') {
      const def = itemById.get(inst.itemId);
      if (!def || !def.sellPrice) return 0;
      price = def.sellPrice;
      if ((inst.qty || 1) > 1) inst.qty -= 1;
      else removeInstance(this.state, from, uid);
      this.state.currency += price;
      this.state.stats.earnedTotal += price;
      this._jobEvent('sell');
      return price;
    } else return 0;
    if (price <= 0) return 0;
    removeInstance(this.state, from, uid);
    this.state.currency += price;
    this.state.stats.earnedTotal += price;
    return price;
  }

  sellOne(from, uid) {
    const inst = findInstance(this.state, from, uid);
    if (!inst) return;
    let price = 0, name = '';
    if (inst.kind === 'fish') {
      const sp = speciesById.get(inst.speciesId);
      name = this.speciesName(sp);
      if (sp.protected) { this.toast(this.t('protected_never'), 'bad'); return; }
      if (!canSell(sp)) { this.toast(this.t('dangerous_never'), 'bad'); return; }
      price = rawFishPrice(sp, inst, dailyDemand(dayOf(this.state.timeMinutes), 'village'), 1) * (inst.speciesId === this._cravingId() ? 2 : 1) * (inst.shiny ? 5 : 1) * (inst.legendary ? 10 : 1) * (this._friend('rosa') >= 30 ? 1.1 : 1);
      if ((inst.freshness ?? 100) < 10) { this.toast(this.t('spoiled'), 'bad'); return; }
      if (price >= 400 || inst.grade === 'S') {
        this.openConfirm({
          text: `${this.t('rare_confirm')} (${name}, ${this.peso(price)})`,
          confirmLabel: this.t('sell'), returnPanel: 'market',
          onYes: () => this._sellInstance(from, uid) && this._afterSell(price),
        });
        return;
      }
    } else if (inst.kind === 'dish') {
      const rec = recipeById.get(inst.recipeId);
      name = rec ? this.recipeName(rec) : inst.itemId;
      price = dishPrice(inst.basePrice, inst.quality, inst.freshness);
      if ((inst.freshness ?? 100) < 10) { this.toast(this.t('spoiled'), 'bad'); return; }
    } else if (inst.kind === 'stack') {
      const def = itemById.get(inst.itemId);
      name = def ? this.itemName(def) : inst.itemId;
      price = def?.sellPrice || 0;
    }
    if (this._sellInstance(from, uid) > 0) this._afterSell(price, name);
  }

  _afterSell(amount, name = '') {
    audio.coin();
    this.toast(`${this.t('earn_from_sell', { amount: Math.round(amount) })}${name ? ' — ' + name : ''}`, 'good');
    this.progressQuest('earn', amount);
    this._jobEvent('sell');
    this.renderMarket();
    this.saveGame(false);
  }

  sellAll() {
    const targets = [];
    for (const from of ['inventory', 'boatCargo']) {
      for (const inst of [...this.state[from]]) {
        if (inst.kind !== 'fish') continue;
        const sp = speciesById.get(inst.speciesId);
        if (canSell(sp) && (inst.freshness ?? 100) >= 10) targets.push([from, inst.uid]);
      }
    }
    if (!targets.length) { this.toast(this.isFil() ? 'Walang mabibiling sariwang isda.' : 'No fresh fish to sell.', 'bad'); return; }
    let total = 0;
    for (const [from, uid] of targets) total += this._sellInstance(from, uid);
    if (total > 0) this._afterSell(total);
  }

  doRepairFull() {
    const discount = (this.state.flags.repairDiscount ? 0.85 : 1) * this._litoFactor();
    const cost = Math.round((100 - this.state.boat.condition) * 6 * discount);
    if (cost <= 0 || this.state.currency < cost) { this.toast(this.t('not_enough_money'), 'bad'); return; }
    this.state.currency -= cost;
    this.state.boat.condition = 100;
    this.toast(this.t('paid_repair', { amount: cost, condition: 100 }), 'good');
    this.renderRepair(); this.saveGame(false);
  }

  doRefuel(targetTank) {
    const b = this.state.boat;
    const litres = Math.min(targetTank - b.fuel, this._fuelMax() - b.fuel);
    if (litres <= 0.05) return;
    const cost = Math.ceil(litres * 38 * this._litoFactor());
    if (this.state.currency < cost) { this.toast(this.t('not_enough_money'), 'bad'); return; }
    this.state.currency -= cost;
    b.fuel = +(b.fuel + litres).toFixed(1);
    this.toast(this.t('refueled', { litres: litres.toFixed(1), fuel: b.fuel.toFixed(1) }), 'good');
    this.renderRepair(); this.saveGame(false);
  }

  doPaint(color) {
    const cost = 150;
    if (this.state.currency < cost || this.state.boat.paint === color) return;
    this.state.currency -= cost;
    this.state.boat.paint = color;
    this.boatCtrl.applyPaint(color);
    this.toast(`${this.t('paint')} ${this.peso(cost)}`, 'good');
    this.renderRepair(); this.saveGame(false);
  }

  doTow() {
    const s = this.state;
    const free = !s.flags.towedFreeUsed || this._friend('Elias') >= 30;
    const cost = free ? 0 : 150;
    if (!free && s.currency < cost) s.currency = 0; else s.currency -= cost;
    s.flags.towedFreeUsed = true;
    s.boat.fuel = Math.max(s.boat.fuel, 2);
    const m = this.world.moorings[0];
    this.boatCtrl.towTo(s, m);
    if (s.player.onBoat) this.playerCtrl.group.position.copy(this.boatCtrl.deckWorld(new THREE.Vector3()));
    this.toast(`${this.t('tow_done')}${free ? '' : ' ' + this.peso(cost)}`, 'good');
    this.ui.closePanel();
    this.saveGame(false);
  }

  /* ================= traps ================= */
  placeTrap(from = 'inventory') {
    const s = this.state;
    if (s.player.onBoat) { this.toast(this.isFil() ? 'Bumaba sa bangka sa putikan para ilagay ang bubo.' : 'Step off the boat on the mudflat to set the bubo.', 'bad'); return; }
    const p = this.playerCtrl.group.position;
    const tideH = tideHeightAt(s.timeMinutes);
    const check = validatePlacement({
      terrainHeight: terrainHeight(p.x, p.z), tideHeight: tideH,
      slope: terrainSlope(p.x, p.z), habitats: habitatsAt(p.x, p.z, tideH), trapCount: s.traps.length,
    });
    if (!check.ok) { this.toast(this.t(check.reasonKey), 'bad', 3800); return; }
    if (countItem(s, from, 'bubo') < 1) { this.toast(this.t('need_trap_item'), 'bad'); return; }
    const baitUsed = countItem(s, 'inventory', 'pain') > 0;
    removeItem(s, from, 'bubo', 1);
    if (baitUsed) removeItem(s, 'inventory', 'pain', 1);
    const trap = {
      id: 'trap_' + makeUid(s), x: +p.x.toFixed(1), z: +p.z.toFixed(1), type: 'bubo',
      baitUsed, placedAtMinutes: Math.round(s.timeMinutes), retrieved: false, result: null,
    };
    s.traps.push(trap);
    s.stats.trapsSet++;
    this.toast(`${this.t('trap_placed')}${baitUsed ? ' • ' + this.t('bait_used') : ' • ' + this.t('bait_none')}`, 'good', 4200);
    audio.splash();
    if (this.ui.currentPanel === 'inventory') this.renderInventory();
    this.saveGame(false);
  }

  _trapById(id) { return this.state.traps.find(t => t.id === id); }

  openTrapPanel(trap) {
    const s = this.state;
    const elapsed = trapElapsedHours(trap.placedAtMinutes, s.timeMinutes);
    const ready = trapReady(trap.placedAtMinutes, s.timeMinutes);
    if (ready && !trap.result) {
      // roll ONCE and persist immediately — reloads can never re-roll or duplicate
      trap.result = rollTrapResult({ elapsedHours: elapsed, baitUsed: trap.baitUsed, tidePhase: tidePhaseAt(s.timeMinutes) });
      this.saveGame(false);
    }
    const status = ready ? this.t('trap_status_ready') : this.t('trap_status_waiting', { remain: Math.max(0, 2 - elapsed).toFixed(1) });
    let resultHtml = '';
    const acts = [];
    if (ready && trap.result) {
      if (trap.result.kind === 'catch') {
        const sp = speciesById.get(trap.result.speciesId);
        resultHtml = `<p>${this.t('trap_catch', { count: trap.result.count, name: this.speciesName(sp) })}</p>`;
      } else if (trap.result.kind === 'danger') {
        resultHtml = `<p style="color:#c0392b">${this.t('trap_danger')}</p>`;
      } else resultHtml = `<p>${this.t('empty_trap')}</p>`;
      acts.push(`<button class="mini-btn" data-act="trap-retrieve" data-id="${trap.id}">${this.t('retrieve_trap')}</button>`);
    } else {
      acts.push(`<button class="mini-btn secondary" data-act="trap-pickup" data-id="${trap.id}">${this.t('pickup_trap')}</button>`);
    }
    const html = `<div class="detail-box" style="line-height:1.7">
      <p><b>${this.t('trap_title')}</b> — ${status}</p>
      <p class="empty-note">${this.t('trap_placed')} (${formatGameTime(trap.placedAtMinutes)}) • ${trap.baitUsed ? this.t('bait_used') : this.t('bait_none')}</p>
      ${resultHtml}
      <div style="display:flex;gap:8px;flex-wrap:wrap">${acts.join('')}</div>
    </div>`;
    this.ui.openPanel('trap', this.t('trap_title'), html);
  }

  _removeTrap(trap) {
    this._jobEvent('trap');
    this.state.traps = this.state.traps.filter(t => t.id !== trap.id);
    addStack(this.state, 'inventory', 'bubo', 1); // trap itself is recovered
    this.trapVisuals.sync(this.state.traps, tideHeightAt(this.state.timeMinutes), this.tSec);
  }

  retrieveTrap(id) {
    const trap = this._trapById(id);
    if (!trap || !trap.result) return;
    const res = trap.result;
    const elapsed = trapElapsedHours(trap.placedAtMinutes, this.state.timeMinutes);
    if (res.kind === 'catch') {
      const sp = speciesById.get(res.speciesId);
      let biggest = 0;
      for (let i = 0; i < res.count; i++) {
        const size = rollSizeKg(sp);
        biggest = Math.max(biggest, size);
        addInstance(this.state, 'inventory', {
          itemId: sp.id, kind: 'fish', speciesId: sp.id, sizeKg: size,
          grade: gradeForSize(sp, size), freshness: Math.max(45, Math.round(94 - elapsed * 3)),
          caughtLocKey: 'location_mudflat', caughtAtMinutes: Math.round(this.state.timeMinutes),
        });
      }
      this._discover(sp, biggest);
      this._showCatchTrophy(sp, biggest);
      this.toast(`${this.t('trap_catch', { count: res.count, name: this.speciesName(sp) })}`, 'good', 5500);
    } else if (res.kind === 'danger') {
      this._discover(speciesById.get('stonefish'), 0.4);
      this.toast(`${this.t('trap_danger')}`, 'bad', 6000);
      this.state.reputation += 1;
    } else {
      this.toast(this.t('empty_trap'), 'info');
    }
    this.state.stats.trapsHarvested++;
    if (!this.state.flags.firstTrapHarvest) {
      this.state.flags.firstTrapHarvest = true;
      addJournal(this.state, 'trap', this.t('first_trap_journal'), this.t('first_trap_journal'));
    }
    this._removeTrap(trap);
    this.progressQuest('trapRetrieve', 1);
    audio.splash();
    this.ui.closePanel();
    this.saveGame(false);
  }

  pickupTrap(id) {
    const trap = this._trapById(id);
    if (!trap) return;
    this._removeTrap(trap);
    this.toast(this.t('trap_pickup_back'), 'info');
    this.ui.closePanel();
    this.saveGame(false);
  }

  /* ================= discovery ================= */
  _discover(sp, sizeKg = 0) {
    if (!sp) return false;
    const prev = this.state.discovered[sp.id];
    const isFirst = !prev;
    this.state.discovered[sp.id] = {
      count: (prev?.count || 0) + 1,
      biggestKg: Math.max(prev?.biggestKg || 0, sizeKg || 0),
      firstAtMinutes: prev?.firstAtMinutes ?? Math.round(this.state.timeMinutes),
    };
    if (isFirst) this.toast(`${this.t('first_discovery', { name: this.speciesName(sp) })}`, 'good', 5200);
    return isFirst;
  }

  /* ================= fishing ================= */
  _fishingCtx(method, targetPos) {
    const tideH = tideHeightAt(this.state.timeMinutes);
    return {
      terrainHeight: terrainHeight(targetPos.x, targetPos.z), tideHeight: tideH,
      habitats: habitatsAt(targetPos.x, targetPos.z, tideH),
      timeBucket: timeBucketAt(this.state.timeMinutes), method,
      weather: weatherAt(this.state.timeMinutes).type,
      tidePhase: tidePhaseAt(this.state.timeMinutes), baitUsed: method !== 'trolling',
    };
  }

  onCastReel() {
    if (this.mode !== 'playing' || this.ui.panelOpen || this.ui.dialogueOpen) return;
    audio.ensure();
    if (this.fishing.active) { this._tryReel(); return; }
    if (this.currentTool === 'spear') { this._spearStrike(); return; }
    if (this._squidActive()) { this._jigSquid(); return; }
    this._startCast();
  }

  _castOriginAndDir() {
    const s = this.state;
    if (s.player.onBoat) {
      const deck = this.boatCtrl.deckWorld(new THREE.Vector3());
      return { origin: deck, dir: this.cameraCtrl.forwardXZ(new THREE.Vector3()) };
    }
    const p = this.playerCtrl.group.position;
    return { origin: new THREE.Vector3(p.x, p.y + 1.35, p.z), dir: this.cameraCtrl.forwardXZ(new THREE.Vector3()) };
  }

  _startCast() {
    const s = this.state;
    if (!s.player.onBoat && this.playerCtrl.swimming) { this.toast(this.t('swim_cast'), 'bad', 3200); return; }
    const onBoat = s.player.onBoat;
    const speed = Math.abs(this.boatCtrl.speed);
    let method = this.currentTool;
    if (onBoat && speed >= 1.2) {
      if (!s.toolsOwned.includes('lure')) { this.toast(this.t('trolling_hint'), 'info', 4200); return; }
      method = 'trolling';
    } else if (onBoat && speed >= 1.2) { method = 'trolling'; }
    if (onBoat && method !== 'trolling' && speed >= 1.2) { this.toast(this.t('trolling_hint'), 'info'); return; }
    if (!onBoat && method !== 'trolling' && this.fishing.active) return;

    const { origin, dir } = this._castOriginAndDir();
    const reach = method === 'rod' ? 9 : method === 'trolling' ? 0 : 5.5;
    let target;
    if (method === 'trolling') {
      const stern = this.boatCtrl.sternWorld(new THREE.Vector3());
      const fwd = this.boatCtrl.forwardVec(new THREE.Vector3());
      target = stern.add(fwd.multiplyScalar(-2.5));
    } else {
      target = origin.clone().add(dir.clone().multiplyScalar(reach));
    }
    const tideH = tideHeightAt(s.timeMinutes);
    const depth = tideH - terrainHeight(target.x, target.z);
    if (method !== 'trolling' && depth < 0.35) { this.toast(this.t('cast_needs_water'), 'bad'); return; }
    if (method === 'trolling' && depth < 0.8) { this.toast(this.t('too_shallow'), 'bad'); return; }

    if (method !== 'trolling') {
      if (countItem(s, 'inventory', 'pain') < 1) { this.toast(this.t('needs_bait'), 'bad'); return; }
      removeItem(s, 'inventory', 'pain', 1);
    }
    const ctx = this._fishingCtx(method, target);
    const delay = biteDelaySeconds(ctx);
    const tip = origin.clone().add(new THREE.Vector3(0, method === 'rod' ? 0.7 : 0.1, 0));
    this.fishing.cast({ from: origin, tip, target: new THREE.Vector3(target.x, tideH, target.z), delaySeconds: delay, method });
    this.fishingPending = { ctx, method };
    this.playerCtrl.fishingPose = true;
    audio.splash();
    this.world.refs.birdDiveTarget = { x: target.x, z: target.z };
    this.ui.setPrompt(null);
    // show waiting state (button cancels)
    this.ui.showFishing({ text: method === 'trolling' ? (this.isFil() ? 'Trolling… hintayin ang kagat' : 'Trolling… wait for a bite') : (this.isFil() ? 'Naghihintay ng kagat… (F para kanselahin)' : 'Waiting for a bite… (F to cancel)'), waiting: true, buttonLabel: this.t('cancel') });
  }

  _tryReel() {
    if (this.fishing.state === 'waiting') {
      this._cancelFishing(this.t('cast_cancelled'));
      return;
    }
    if (this.fishing.state !== 'bite') return;
    const result = this.fishing.tryReel();
    if (result === 'success') this._completeCatch();
    else this._cancelFishing(this.t('escaped'), 'bad');
  }

  _cancelFishing(msg, kind = 'info') {
    this.fishing.cancel();
    this.fishingPending = null;
    this.playerCtrl.fishingPose = false;
    this.ui.hideFishing();
    if (msg) this.toast(msg, kind, 2800);
  }

  _completeCatch() {
    const pending = this.fishingPending;
    const sp = pending?.species;
    this.fishing.cancel();
    this.playerCtrl.fishingPose = false;
    this.ui.hideFishing();
    if (!sp) return;
    this.fishingPending = null;
    if (sp.danger) {
      const inst = addInstance(this.state, 'inventory', {
        itemId: sp.id, kind: 'fish', speciesId: sp.id, sizeKg: rollSizeKg(sp),
        grade: 'C', freshness: 100, caughtLocKey: locationNameKey(this.fishing.bobber.position.x, this.fishing.bobber.position.z),
        caughtAtMinutes: Math.round(this.state.timeMinutes),
      });
      this._discover(sp, inst.sizeKg);
      audio.blip(180, 0.3, 'sawtooth', 0.5);
      // educational confirmation panel
      this.openConfirm({
        text: `${this.t('dangerous_release')} — ${this.speciesName(sp)} (${sp.fil}). ${this.t('danger_held')}`,
        confirmLabel: this.t('release_now'), danger: true,
        onYes: () => { this.doRelease('inventory', inst.uid); this.ui.closePanel(); },
      });
      this.saveGame(false);
      return;
    }
    if (pending.ctx?.method !== 'trolling' && Math.random() < 0.07) {
      const junkId = Math.random() < 0.6 ? 'tsinelas' : 'sako';
      addStack(this.state, 'inventory', junkId, 1);
      audio.blip(220, 0.25, 'square', 0.4);
      this.toast(this.t('junk_found', { name: this.itemName(itemById.get(junkId)) }), 'bad', 4200);
      this.saveGame(false);
      return;
    }
    const legendary = this._maybeLegendary(sp, pending.ctx?.method, this.fishing.bobber.position);
    const size = legendary ? Math.round((165 + Math.random() * 95) * 10) / 10 : rollSizeKg(sp);
    const grade = legendary ? 'Legendary' : gradeForSize(sp, size);
    const shiny = !legendary && Math.random() < 0.02;
    const inst = addInstance(this.state, 'inventory', {
      itemId: sp.id, kind: 'fish', speciesId: sp.id, sizeKg: size, grade, shiny, legendary,
      freshness: 100, caughtLocKey: pending.ctxLocKey || locationNameKey(this.fishing.bobber.position.x, this.fishing.bobber.position.z),
      caughtAtMinutes: Math.round(this.state.timeMinutes),
    });
    void inst;
    const first = this._discover(sp, size);
    this.state.stats.catchCount++;
    if (this.state.stats.catchCount === 1) {
      addJournal(this.state, 'catch', this.t('first_catch_journal', { name: sp.fil }), this.t('first_catch_journal', { name: sp.en }));
    }
    if (first) addJournal(this.state, 'discovery', `Natuklasan: ${sp.fil}`, `Discovered: ${sp.en}`);
    audio.catchJingle();
    this._showCatchTrophy(sp, size, shiny || legendary);
    this.toast(`${this.t('caught', { name: this.speciesName(sp), size, grade })}${first ? '' : ''}`, 'good', 5200);
    if (shiny) this.toast(this.t('shiny_caught', { name: this.speciesName(sp) }), 'good', 5600);
    if (legendary) {
      this.toast(this.t('legendary_caught'), 'good', 7000);
      this._narrate('leg_catch', 5600);
      addJournal(this.state, 'legend', 'Nahuli mo ang dambuhalang malasugi ng Verde!', 'You landed the giant marlin of Verde!');
    }
    this.progressQuest('catch', 1, sp.id);
    this._jobEvent('catch', sp.id);
    if (this._isWet()) this._jobEvent('rain', sp.id);
    this.saveGame(false);
  }

  /* ================= spearfishing + swimming gear ================= */

  _spearStrike() {
    const s = this.state;
    if (this._spearCd > 0) return;
    if (!s.toolsOwned.includes('spear')) { this.selectTool('spear'); return; }
    this._spearCd = 0.95;
    this.playerCtrl.throwT = 0.4;
    const p = this.playerCtrl.group.position;
    const tideH = tideHeightAt(s.timeMinutes);
    const fwd = this.cameraCtrl.forwardXZ(new THREE.Vector3());
    const aimY = Math.min(tideH - 0.9, p.y + 1.25);
    const aim = new THREE.Vector3(p.x + fwd.x * 2.1, aimY, p.z + fwd.z * 2.1);
    let best = null, bestD = this.playerCtrl.diving ? 3.8 : 3.1;
    const tmp = new THREE.Vector3();
    for (const school of this.world.refs.fishSchools || []) {
      if (school.userData.shadow) continue;
      for (const f of school.userData.fishes || []) {
        if (f.userData.speared || !f.visible) continue;
        f.getWorldPosition(tmp);
        const d = tmp.distanceTo(aim);
        if (d < bestD) { bestD = d; best = f; }
      }
    }
    audio.splash();
    this.world.refs.birdDiveTarget = { x: aim.x, z: aim.z };
    if (!best) { this.toast(this.t('spear_no_fish'), 'info', 2600); return; }
    best.userData.speared = true;
    best.visible = false;
    setTimeout(() => { best.userData.speared = false; best.visible = true; }, 26000);
    const ctx = this._fishingCtx('spear', p);
    const sp = rollCatch(fishData, ctx);
    if (!sp) { this.toast(this.t('spear_missed'), 'info', 2400); return; }
    this._spearCaught(sp, p);
  }

  _spearCaught(sp, atPos) {
    const size = rollSizeKg(sp);
    const grade = gradeForSize(sp, size);
    const shiny = Math.random() < 0.02;
    const inst = addInstance(this.state, 'inventory', {
      itemId: sp.id, kind: 'fish', speciesId: sp.id, sizeKg: size, grade, shiny,
      freshness: 100, caughtLocKey: locationNameKey(atPos.x, atPos.z),
      caughtAtMinutes: Math.round(this.state.timeMinutes),
    });
    void inst;
    const first = this._discover(sp, size);
    this.state.stats.catchCount++;
    if (first) addJournal(this.state, 'discovery', `Natuklasan: ${sp.fil}`, `Discovered: ${sp.en}`);
    audio.catchJingle();
    this._showCatchTrophy(sp, size, shiny);
    this.toast(`${this.t('caught', { name: this.speciesName(sp), size, grade })}`, 'good', 5200);
    if (shiny) this.toast(this.t('shiny_caught', { name: this.speciesName(sp) }), 'good', 5600);
    this.progressQuest('catch', 1, sp.id);
    this._jobEvent('catch', sp.id);
    this._jobEvent('spear', sp.id);
    if (this._isWet()) this._jobEvent('rain', sp.id);
    this.saveGame(false);
  }

  /* Entering the water puts the basket aside (too heavy to swim with);
     with an air tank owned, the tank takes its place on the back. */
  _updateSwimGear(pres) {
    const inWater = !!(pres.swimming || pres.diving);
    const want = !inWater ? 'basket' : this.state.toolsOwned.includes('tank') ? 'tank' : 'none';
    if (want === this._gearKind) return;
    const wasBasket = this._gearKind === 'basket';
    this._gearKind = want;
    this.playerCtrl.setBackGear(want);
    if (want === 'tank') this.toast(this.t('tank_on'), 'info', 3400);
    else if (want === 'none') this.toast(this.t('basket_off'), 'info', 3400);
    else if (!wasBasket) this.toast(this.t('basket_back'), 'info', 1800);
    if (inWater && !this._swimHintShown) { this._swimHintShown = true; this.toast(this.t('swimming_hint'), 'info', 4800); }
  }

  _startRide() {
    this._riding = true;
    this.playerCtrl.riding = true;
    if (this.fishing.active) this._cancelFishing(null);
    audio.ensure();
    this.toast(this.t('ride_hint'), 'info', 3800);
  }

  _stopRide() {
    this._riding = false;
    this.playerCtrl.riding = false;
    this.toast(this.t('get_off_tricycle'), 'info', 1800);
  }

  /* ============ daily jobs, craving, chum, photos, race ============ */

  _fuelMax() { return this.state.upgrades?.bigTank ? 38 : 20; }

  _cravingId() {
    const f = this.state.flags;
    if (!f.cravingId || f.cravingDay !== dayOf(this.state.timeMinutes)) this._rollDaily(dayOf(this.state.timeMinutes));
    return f.cravingId;
  }

  _rollDaily(day) {
    const f = this.state.flags;
    f.cravingDay = day;
    let seed = (day * 2654435761) >>> 0;
    const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
    const pool = fishData.filter(x => x.type === 'catchable' && !x.danger && !x.protected);
    f.cravingId = pool[Math.floor(rnd() * pool.length)]?.id || 'bangus';
    const templates = [
      { kind: 'catch', need: 3, reward: 120 },
      { kind: 'spear', speciesId: 'lapu-lapu', need: 1, reward: 200 },
      { kind: 'spear', speciesId: 'dangit', need: 2, reward: 170 },
      { kind: 'rain', need: 1, reward: 150 },
      { kind: 'sell', need: 2, reward: 100 },
      { kind: 'trap', need: 1, reward: 130 },
      { kind: 'dive', need: 1, reward: 140 },
      { kind: 'clam', need: 2, reward: 190 },
      { kind: 'squid', need: 2, reward: 160 },
      { kind: 'dry', need: 2, reward: 120 },
      { kind: 'catchSpecies', speciesId: 'bangus', need: 2, reward: 130 },
      { kind: 'catchSpecies', speciesId: 'apahap', need: 1, reward: 260 },
    ];
    const picked = [];
    const used = new Set();
    while (picked.length < 3 && used.size < templates.length) {
      const i = Math.floor(rnd() * templates.length);
      if (used.has(i)) continue;
      used.add(i);
      picked.push({ ...templates[i], have: 0, claimed: false, noted: false });
    }
    f.dailyJobs = picked;
    f.jobsDay = day;
    for (const clam of this.world.refs.clams || []) { clam.taken = false; clam.group.visible = true; }
  }

  _dailyTick() {
    const s = this.state;
    const up = (s.upgrades = s.upgrades || {});
    up.iceBox ??= false; up.bigTank ??= false; up.engine ??= false; up.lamp ??= false;
    const day = dayOf(s.timeMinutes);
    const f = s.flags;
    if (this.world.refs.fiesta) this.world.refs.fiesta.visible = day % 7 === 0;
    const wk = this.world.refs.wreck;
    if (wk?.lidPivot && f.wreckLooted && wk.lidPivot.rotation.x > -0.1) wk.lidPivot.rotation.x = -1.85;
    if (f.jobsDay !== day) {
      const first = this._lastDailyDay !== undefined;
      this._rollDaily(day);
      if (first) {
        const sp = speciesById.get(f.cravingId);
        this.toast(this.t('craving_today', { name: sp ? this.speciesName(sp) : '' }), 'info', 5200);
        if (day % 7 === 0) { this.toast(this.t('fiesta_today'), 'good', 5600); this._narrate('fiesta'); }
      }
    }
    this._lastDailyDay = day;
    // bagyo watching: storm-day announcement, day-before warning, morning-after wash-up loot
    if (isBagyoDay(day) && f.bagyoDaySeen !== day) {
      f.bagyoDaySeen = day;
      this.toast(this.t('bagyo_today'), 'bad', 5800);
    }
    if (isBagyoDay(day + 1) && f.bagyoWarnDay !== day + 1) {
      f.bagyoWarnDay = day + 1;
      this.toast(this.t('bagyo_warn_toast'), 'bad', 6400);
      this._narrate('bagyo_warn', 5600);
    }
    if (isBagyoDay(day - 1) && f.lootDay !== day) {
      f.lootDay = day;
      let shown = 0;
      for (const w of this.world.refs.washLoot || []) { w.taken = false; w.group.visible = true; shown++; }
      if (shown) {
        this.toast(this.t('wash_loot_toast'), 'good', 5200);
        this._narrate('bagyo_loot');
      }
    }
    if (!s.player.onBoat && this.playerCtrl.diving) {
      const pp = this.playerCtrl.group.position;
      if (tideHeightAt(s.timeMinutes) - terrainHeight(pp.x, pp.z) > 5.2) this._jobEvent('dive');
    }
  }

  _jobEvent(kind, speciesId = null) {
    const f = this.state.flags;
    if (!f.dailyJobs || f.jobsDay !== dayOf(this.state.timeMinutes)) this._rollDaily(dayOf(this.state.timeMinutes));
    for (const job of f.dailyJobs) {
      if (job.claimed || job.have >= job.need) continue;
      let match = false;
      if (job.kind === 'catch') match = kind === 'catch';
      else if (job.kind === 'spear') match = kind === 'spear' && job.speciesId === speciesId;
      else if (job.kind === 'rain') match = kind === 'rain';
      else if (job.kind === 'catchSpecies') match = kind === 'catch' && job.speciesId === speciesId;
      else match = job.kind === kind;
      if (!match) continue;
      job.have++;
      if (job.have >= job.need && !job.noted) {
        job.noted = true;
        this.toast(this.t('job_done', { desc: this._jobDesc(job) }), 'good', 4600);
        audio.blip(880, 0.15, 'sine', 0.5);
      }
    }
  }

  _jobDesc(job) {
    const sp = job.speciesId ? speciesById.get(job.speciesId) : null;
    const name = sp ? this.speciesName(sp) : '';
    const k = { catch: 'job_catch', spear: 'job_spear', rain: 'job_rain', sell: 'job_sell', trap: 'job_trap', dive: 'job_dive', clam: 'job_clam', catchSpecies: 'job_catch_species', squid: 'job_squid', dry: 'job_dry' }[job.kind] || 'job_catch';
    return this.t(k, { name, n: job.need });
  }

  _claimJob(i) {
    const f = this.state.flags;
    const job = f.dailyJobs?.[i];
    if (!job || job.claimed || job.have < job.need) return;
    job.claimed = true;
    this.state.currency += job.reward;
    this.state.stats.earnedTotal += job.reward;
    audio.coin();
    this.toast(this.t('job_reward', { amount: job.reward }), 'good');
    this.progressQuest('earn', job.reward);
    this.renderMarket();
    this.saveGame(false);
  }

  _chum() {
    if (this.mode !== 'playing' || this.ui.panelOpen || this.ui.dialogueOpen || this.tie) return;
    if ((this._chumCd || 0) > 0) return;
    const s = this.state;
    if (countItem(s, 'inventory', 'pain') < 1) { this.toast(this.t('needs_bait'), 'bad'); return; }
    removeItem(s, 'inventory', 'pain', 1);
    this._chumCd = 3;
    const p = this.playerCtrl.group.position;
    const fwd = this.cameraCtrl.forwardXZ(new THREE.Vector3());
    const cx = p.x + fwd.x * 3.2, cz = p.z + fwd.z * 3.2;
    let best = null, bd = Infinity;
    for (const school of this.world.refs.fishSchools || []) {
      if (school.userData.shadow) continue;
      const d = Math.hypot(school.position.x - cx, school.position.z - cz);
      if (d < bd) { bd = d; best = school; }
    }
    if (best) best.userData.chum = { x: cx, z: cz, t: 45 };
    this.world.refs.birdDiveTarget = { x: cx, z: cz };
    audio.splash();
    this.toast(this.t('chum_done'), 'info', 2800);
  }

  _takePhoto(id) {
    const s = this.state;
    s.flags.photos = s.flags.photos || {};
    if (s.flags.photos[id]) return;
    s.flags.photos[id] = true;
    this.ui.flashPhoto();
    audio.blip(1400, 0.08, 'square', 0.5);
    const names = { pier: 'photo_pier', turtle: 'photo_turtle', islet: 'photo_islet', wreck: 'photo_wreck', verde: 'photo_verde' };
    const n = Object.keys(s.flags.photos).length;
    addJournal(s, 'photo', `Litratong kuha: ${this.t(names[id])}`, `Photo taken: ${this.t(names[id])}`);
    this.toast(this.t('photo_done', { name: this.t(names[id]), n, total: 5 }), 'good', 4600);
    if (n === 5) this._narrate('photos', 5600);
    this.saveGame(false);
  }

  _gatherClam(clam) {
    if (clam.taken) return;
    clam.taken = true;
    clam.group.visible = false;
    addStack(this.state, 'inventory', 'taklobo', 1);
    audio.splash();
    this.toast(`${this.t('clam_done')} — ${this.itemName(itemById.get('taklobo'))}`, 'good', 3600);
    this._jobEvent('clam');
    this.saveGame(false);
  }

  _lootWreck() {
    const s = this.state;
    if (s.flags.wreckLooted) return;
    s.flags.wreckLooted = true;
    const wk = this.world.refs.wreck;
    if (wk?.lidPivot) wk.lidPivot.rotation.x = -1.85;
    addStack(s, 'inventory', 'perlas', 1);
    s.currency += 700;
    s.stats.earnedTotal += 700;
    audio.coin();
    this.toast(this.t('wreck_loot_done'), 'good', 5600);
    addJournal(s, 'loot', 'Lumubog na bangka: natagpuan ang baul', 'Sunken banca: the chest was found');
    this.saveGame(false);
  }

  /* ================= buoy race vs Tonyo ================= */

  _startRace() {
    const s = this.state;
    if (this._race) return;
    if (s.boat.fuel < 3) { this.toast(this.t('race_need_fuel'), 'bad'); return; }
    this._ensureGhostBanca();
    const course = [1, 2, 3, 4, 5, 0];
    this._race = { course, step: 0, gstep: 0, t: 0, tonyoT: null, gx: 42, gz: 41, gyaw: s.boat.yaw, ghostMul: this._friend('tonyo') >= 30 ? 0.92 : 1 };
    this.world.refs.raceNext = course[0];
    if (this.ghostBanca) {
      this.ghostBanca.visible = true;
      this.ghostBanca.position.set(42, tideHeightAt(s.timeMinutes) + 0.1, 41);
      this.ghostBanca.rotation.y = s.boat.yaw;
    }
    audio.ensure();
    this.toast(this.t('race_go'), 'good', 4200);
  }

  _ensureGhostBanca() {
    if (this.ghostBanca) return;
    const scn = this.boatCtrl.group.parent || this.scene;
    if (!scn) return;
    const g = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: '#b5502e', roughness: 0.7, flatShading: true });
    const hullGeo = new THREE.BoxGeometry(1.9, 0.72, 6.6, 4, 1, 10);
    const hp = hullGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
      const tt = (z + 3.3) / 6.6;
      if (tt > 0.72) x *= 1 - Math.pow((tt - 0.72) / 0.28, 1.6) * 0.88;
      if (y < 0) x *= 0.62;
      hp.setXYZ(i, x, y, z);
    }
    hullGeo.computeVertexNormals();
    const hull = new THREE.Mesh(hullGeo, hullMat); hull.castShadow = true; g.add(hull);
    const woodM = new THREE.MeshStandardMaterial({ color: '#bd9868', roughness: 0.9 });
    const bambooM = new THREE.MeshStandardMaterial({ color: '#b5a06b', roughness: 0.9 });
    for (const sx of [-1, 1]) {
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 5.4, 6), bambooM);
      fl.rotation.x = Math.PI / 2; fl.position.set(sx * 1.7, 0.18, -0.2); g.add(fl);
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.07, 2.0), woodM);
    canopy.position.set(0, 1.75, -0.6); g.add(canopy);
    for (const [px, pz] of [[-0.8, -1.5], [0.8, -1.5], [-0.8, 0.3], [0.8, 0.3]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 5), woodM);
      post.position.set(px, 1.05, pz); g.add(post);
    }
    const fig = new THREE.Group(); fig.position.set(0, 0.55, -2.2); g.add(fig);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.62, 8),
      new THREE.MeshStandardMaterial({ color: '#3d5a80', roughness: 0.9, flatShading: true }));
    torso.position.y = 0.45; fig.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#c98a5e', roughness: 0.85, flatShading: true }));
    head.position.y = 0.95; fig.add(head);
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#9a938a', roughness: 1, flatShading: true }));
    beard.position.set(0, 0.82, 0.1); beard.scale.set(1, 0.8, 0.9); fig.add(beard);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.1, 10),
      new THREE.MeshStandardMaterial({ color: '#b5502e', roughness: 0.9, flatShading: true }));
    cap.position.y = 1.08; fig.add(cap);
    g.visible = false;
    scn.add(g);
    this.ghostBanca = g;
  }

  _raceTick(dt) {
    const r = this._race;
    if (!r) return;
    const s = this.state;
    if (!s.player.onBoat || s.boat.moored) { this._endRace(false); return; }
    const buoys = this.world.refs.buoys;
    const bp = this.boatCtrl.group.position;
    r.t += dt;
    if (r.tonyoT === null) {
      const tgt = buoys[r.course[r.gstep]];
      const dx = tgt.x - r.gx, dz = tgt.z - r.gz;
      const dist = Math.hypot(dx, dz);
      const gy = Math.atan2(dx, dz);
      let dy = gy - r.gyaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      r.gyaw += dy * Math.min(1, dt * 0.8);
      const spd = 8.4 * (r.ghostMul || 1) * Math.min(1, dist / 8) * Math.min(1, 0.4 + r.t / 8);
      r.gx += Math.sin(r.gyaw) * spd * dt;
      r.gz += Math.cos(r.gyaw) * spd * dt;
      if (dist < 13) { r.gstep++; if (r.gstep >= r.course.length) r.tonyoT = r.t; }
      if (this.ghostBanca) {
        this.ghostBanca.position.set(r.gx, tideHeightAt(s.timeMinutes) + waveHeightAt(r.gx, r.gz, this.tSec, 1) + 0.1, r.gz);
        this.ghostBanca.rotation.y = r.gyaw;
      }
    }
    const tgtB = buoys[r.course[r.step]];
    if (tgtB && Math.hypot(bp.x - tgtB.x, bp.z - tgtB.z) < 14) {
      r.step++;
      if (r.step >= r.course.length) { this._endRace(true); return; }
      this.world.refs.raceNext = r.course[r.step];
      this.toast(this.t('race_buoy', { a: r.step, b: r.course.length }), 'info', 2600);
      audio.blip(990, 0.12, 'sine', 0.5);
    }
  }

  _endRace(finished) {
    const r = this._race;
    if (!r) return;
    this._race = null;
    this.world.refs.raceNext = -1;
    if (this.ghostBanca) this.ghostBanca.visible = false;
    if (!finished) { this.toast(this.t('race_cancel'), 'bad', 3400); return; }
    const day = dayOf(this.state.timeMinutes);
    const firstToday = this.state.flags.raceDay !== day;
    const won = r.tonyoT === null || r.t <= r.tonyoT;
    let prize = 0;
    if (firstToday) { prize = won ? 500 : 150; this.state.flags.raceDay = day; }
    if (prize > 0 && this._friend('tonyo') >= 30) prize += 100;
    if (prize > 0) { this.state.currency += prize; this.state.stats.earnedTotal += prize; }
    this.toast(this.t(won ? 'race_win' : 'race_lose', { amount: prize, time: Math.round(r.t) }), 'good', 5600);
    addJournal(this.state, 'race', `Karera sa bangka: ${Math.round(r.t)}s — ${won ? 'panalo' : 'talo'}`, `Boat race: ${Math.round(r.t)}s — ${won ? 'won' : 'lost'}`);
    audio.catchJingle();
    this.saveGame(false);
  }

  /* ============ narration (Edge TTS) + intro story ============ */

  _isWet() { const w = weatherAt(this.state.timeMinutes).type; return w === 'rainy' || w === 'bagyo'; }
  _friend(id) { return this.state.flags.friendship?.[id] || 0; }

  _narrate(id, subtitleMs = 4800) {
    if (!this.settings.narration) return;
    const key = 'narr_' + id;
    const sub = this.t(key);
    if (sub && sub !== key) this.ui.showSubtitle(sub, subtitleMs);
    try {
      const lang = this.isFil() ? 'fil' : 'en';
      const pack = this.settings.narratorVoice === 'classic' ? 'narr' : 'narr2';
      const a = new Audio(`audio/${pack}/${id}-${lang}.mp3`);
      if (pack !== 'narr') a.addEventListener('error', () => {
        a.src = `audio/narr/${id}-${lang}.mp3`;
        a.play().catch(() => {});
      }, { once: true });
      a.volume = this.settings.voiceVolume ?? 0.9;
      a.play().catch(() => {});
      this._narrAudio = a;
    } catch { /* audio optional */ }
  }

  /* ============ coded intro cinematic (live 3D scenes, no pictures) ============
     Four shots in the real world: dawn walk to the pier, village morning,
     the Bituin sailing out to Verde, sunset run home. Actors are driven with
     the normal controllers; the camera is fully choreographed; a snapshot
     restores time/boat/player exactly when the film ends or is skipped. */
  _playIntro(onDone) {
    if (this._cine) return;
    const lang = this.isFil() ? 'fil' : 'en';
    const on = this.settings.narration !== false;
    const shots = this._cineShots().map(sh => ({
      ...sh,
      audio: on ? `audio/${this.settings.narratorVoice !== 'classic' ? 'narr2' : 'narr'}/${sh.audioId}-${lang}.mp3` : null,
    }));
    const s = this.state;
    this._cine = {
      shots, i: 0, t: 0, onDone, audio: new Audio(),
      dayBase: Math.floor(s.timeMinutes / 1440) * 1440,
      camPos: new THREE.Vector3(), camTgt: new THREE.Vector3(),
      walk: [], walkI: 0, boatPath: null, tideH: 0,
      snap: {
        timeMinutes: s.timeMinutes,
        boat: { x: s.boat.x, z: s.boat.z, yaw: s.boat.yaw, moored: s.boat.moored, mooringId: s.boat.mooringId, fuel: s.boat.fuel, condition: s.boat.condition },
        player: { x: this.playerCtrl.group.position.x, y: this.playerCtrl.group.position.y, z: this.playerCtrl.group.position.z, yaw: this.playerCtrl.yaw, onBoat: s.player.onBoat },
        mode: this.mode,
      },
    };
    this._cine.audio.volume = this.settings.voiceVolume ?? 0.9;
    if (this.mode === 'playing') this.ui.el['hud']?.classList.add('hidden');
    this._cineShow();
  }

  _playIntroFromMenu() {
    audio.ensure();
    this.ui.hideMenu();
    this._playIntro(() => this.ui.showMenu(this.hasSave));
  }

  _cineShots() {
    const th = terrainHeight;
    return [
      { // 1 — dawn: walk the shore path to the pier, Bituin bobbing at her mooring
        text: this.t('intro1'), audioId: 'intro1', t0: 363, t1: 398, dwell: 10,
        setup: () => this._cineSetupPier(),
        act: dt => this._cineWalk(dt),
        camKeys: {
          pos: [[13, th(13, 27) + 3.4, 27], [22, th(22, 31) + 2.4, 31], [30, th(30, 38) + 2.8, 38], [35, th(35, 47) + 4.6, 47]],
          tgt: [[24, 1.7, 21], [30, 1.6, 28], [36, 1.4, 34], [42, 1.2, 41]],
        },
      },
      { // 2 — village morning: past the carinderia to the sari-sari, Bantay by the door
        text: this.t('intro2'), audioId: 'intro2', t0: 440, t1: 472, dwell: 11,
        setup: () => this._cineSetupVillage(),
        act: dt => this._cineWalk(dt),
        camKeys: {
          pos: [[-19, th(-19, -17) + 10, -17], [-8, th(-8, 3) + 3.6, 3], [3, th(3, 13) + 2.4, 13], [17, th(17, 19) + 6, 19]],
          tgt: [[-8, 2, -14], [-2, 1.8, 0], [7, 1.6, 7], [10.5, 1.5, 11]],
        },
      },
      { // 3 — the Bituin underway; camera orbits from her stern quarter to a wide aerial
        text: this.t('intro3'), audioId: 'intro3', t0: 545, t1: 588, dwell: 11,
        setup: () => this._cineSetupSailOut(),
        act: dt => this._cineBoatDrive(dt),
        cam: (ek, c) => {
          const b = this.state.boat;
          const ang = b.yaw + Math.PI * (0.82 - 0.62 * ek);
          const dist = 11 + 23 * ek;
          c.camPos.set(b.x + Math.sin(ang) * dist, c.tideH + 4 + 19 * ek * ek, b.z + Math.cos(ang) * dist);
          const ahead = ek > 0.65 ? (ek - 0.65) / 0.35 : 0;
          c.camTgt.set(b.x + (128 - b.x) * 0.35 * ahead, 1.4, b.z + (98 - b.z) * 0.35 * ahead);
        },
      },
      { // 4 — sunset run home, player seated at the stern motor box
        text: this.t('intro4'), audioId: 'intro4', t0: 1055, t1: 1098, dwell: 10,
        setup: () => this._cineSetupSailHome(),
        act: dt => this._cineBoatDrive(dt),
        cam: (ek, c) => {
          const b = this.state.boat;
          const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
          const back = 13 + 17 * ek, side = Math.sin(this.tSec * 0.25) * 2.5 + 3.5;
          c.camPos.set(b.x - fx * back + fz * side, c.tideH + 2.8 + 6.5 * ek, b.z - fz * back - fx * side);
          c.camTgt.set(b.x + fx * 20, 1.2, b.z + fz * 20);
        },
      },
    ];
  }

  _cineSetupBoatAt(x, z, yaw, moored) {
    const b = this.state.boat;
    b.x = x; b.z = z; b.yaw = yaw; b.moored = moored;
    if (moored) b.mooringId = 'home_dock';
    this.boatCtrl.syncFromState(this.state);
  }
  _cineSetupPlayer(x, z, yaw, onBoat) {
    const p = this.playerCtrl.group.position;
    p.set(x, terrainHeight(x, z) + 0.5, z);
    this.playerCtrl.yaw = yaw;
    const s = this.state;
    s.player.x = x; s.player.z = z; s.player.yaw = yaw; s.player.onBoat = onBoat;
  }
  _cineSetupPier() {
    this._cineSetupBoatAt(42, 41, 0.82, true);
    this._cineSetupPlayer(24, 21, 0.785, false);
    this._cine.walk = [{ x: 31, z: 29 }, { x: 37, z: 35 }, { x: 40, z: 39 }]; this._cine.walkI = 0;
  }
  _cineSetupVillage() {
    this._cineSetupPlayer(-11, 5, Math.atan2(-4 + 11, -1 - 5), false);
    this._cine.walk = [{ x: -4, z: -1 }, { x: 3, z: 3 }, { x: 9, z: 6 }, { x: 13.5, z: 9 }]; this._cine.walkI = 0;
  }
  _cineSetupSailOut() {
    this._cineSetupBoatAt(72, 60, Math.atan2(98 - 72, 80 - 60), false);
    this._cine.boatPath = this._cineBoatPath([[72, 60], [98, 80], [118, 94]], 4.6);
    this.state.player.onBoat = true;
  }
  _cineSetupSailHome() {
    this._cineSetupBoatAt(112, 88, Math.atan2(92 - 112, 70 - 88), false);
    this._cine.boatPath = this._cineBoatPath([[112, 88], [92, 70], [68, 50]], 4.4);
    this.state.player.onBoat = true;
  }

  _angLerp(a, b, t) {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }
  _cr3(keys, k, out) { // Catmull-Rom through [x,y,z] keys at eased k 0..1
    const n = keys.length;
    const x = Math.min(Math.max(k, 0), 1) * (n - 1);
    const i = Math.min(Math.floor(x), n - 2);
    const t = x - i;
    const p0 = keys[Math.max(0, i - 1)], p1 = keys[i], p2 = keys[i + 1], p3 = keys[Math.min(n - 1, i + 2)];
    const cr = (a, b, c2, d) => 0.5 * (2 * b + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t * t + (-a + 3 * b - 3 * c2 + d) * t * t * t);
    return out.set(cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), cr(p0[2], p1[2], p2[2], p3[2]));
  }
  _cineBoatPath(pts, speed) {
    const seg = []; let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      seg.push({ x0: pts[i][0], z0: pts[i][1], x1: pts[i + 1][0], z1: pts[i + 1][1], len });
      total += len;
    }
    return { seg, total, dist: 0, speed };
  }

  _cineWalk(dt) {
    const c = this._cine;
    const pp = this.playerCtrl.group.position;
    const env = { tideHeight: c.tideH, colliders: this.world.colliders, boat: null, dockDeck: this.world.refs.dockDeck, airMax: 16 };
    let guard = 0;
    while (c.walkI < c.walk.length && guard++ < 4) {
      const wp = c.walk[c.walkI];
      if (Math.hypot(wp.x - pp.x, wp.z - pp.z) < 1.1) { c.walkI++; continue; }
      break;
    }
    if (c.walkI >= c.walk.length) { this.playerCtrl.update(dt, { x: 0, z: 0, mag: 0 }, env); return; }
    const wp = c.walk[c.walkI];
    const dx = wp.x - pp.x, dz = wp.z - pp.z, d = Math.hypot(dx, dz) || 1;
    this.playerCtrl.update(dt, { x: dx / d, z: dz / d, mag: 0.85, jog: false }, env);
  }

  _cineBoatDrive(dt) {
    const c = this._cine, b = this.state.boat, P = c.boatPath;
    if (!P) return false;
    P.dist = Math.min(P.total, P.dist + dt * P.speed);
    let rem = P.dist, i = 0;
    while (i < P.seg.length - 1 && rem > P.seg[i].len) { rem -= P.seg[i].len; i++; }
    const sg = P.seg[i], f = sg.len ? rem / sg.len : 0;
    b.x = sg.x0 + (sg.x1 - sg.x0) * f;
    b.z = sg.z0 + (sg.z1 - sg.z0) * f;
    b.yaw = this._angLerp(b.yaw, Math.atan2(sg.x1 - sg.x0, sg.z1 - sg.z0), Math.min(1, dt * 2.2));
    this.boatCtrl.update(dt, { steer: 0 }, { tideHeight: c.tideH, weatherAmp: 0.55, tSec: this.tSec, cargoKg: 0, nightFactor: 0 }, this.state);
    return true;
  }

  _cineFrame(dt, sky) {
    const c = this._cine, s = this.state, shot = c.shots[c.i];
    if (!shot) return;
    c.t += dt;
    const k = Math.min(1, c.t / (shot.dur || shot.dwell || 10));
    s.timeMinutes = c.dayBase + shot.t0 + (shot.t1 - shot.t0) * k;
    const tideH = tideHeightAt(s.timeMinutes);
    const wtype = weatherAt(s.timeMinutes).type;
    const wmod = WEATHER_MOD[wtype];
    c.tideH = tideH;
    const drove = shot.act ? shot.act(dt) : false;
    if (!drove) {
      this.boatCtrl.update(dt, { steer: 0 }, { tideHeight: tideH, weatherAmp: wmod.waveAmp, tSec: this.tSec, cargoKg: 0, nightFactor: sky.nightF }, s);
    }
    if (s.player.onBoat) {
      const bp = this.boatCtrl.group.position;
      this.playerCtrl.update(dt, { x: 0, z: 0, mag: 0 }, { tideHeight: tideH, colliders: [], boat: { x: s.boat.x, z: s.boat.z, yaw: s.boat.yaw, groupY: bp.y, seated: s.player.seatedOnBoat !== false, pullPhase: this.boatCtrl?._pullPhase || 0 } });
    }
    this.world.update(dt, tideH, wmod.waveAmp, sky.nightF, wtype, sky.hour);
    this._updateNPCs(dt, sky.hour);
    this._updateDog(dt);
    this.rain.visible = false;
    audio.update(dt, sky.dayF > 0.4);
    audio.setEngine(0, false);
    const ek = k * k * (3 - 2 * k);
    if (shot.cam) shot.cam(ek, c);
    else if (shot.camKeys) {
      this._cr3(shot.camKeys.pos, ek, c.camPos);
      this._cr3(shot.camKeys.tgt, ek, c.camTgt);
    }
    this.camera.position.copy(c.camPos);
    this.camera.lookAt(c.camTgt);
  }

  _cineShow() {
    const c = this._cine;
    if (!c) return;
    clearTimeout(c.timer);
    c.t = 0;
    const shot = c.shots[c.i];
    if (!shot) { this._cineEnd(); return; }
    shot.setup?.();
    this.state.timeMinutes = c.dayBase + shot.t0;
    this.ui.showCine(shot.text, c.i + 1, c.shots.length, this.t('intro_next'), this.t('intro_skip'));
    const a = c.audio;
    if (shot.audio) {
      a.onloadedmetadata = () => { clearTimeout(c.timer); shot.dur = Math.max(7, (a.duration || 8) + 1.8); c.timer = setTimeout(() => this._cineAdvance(), shot.dur * 1000); };
      a.onended = () => this._cineAdvance();
      a.onerror = () => { // new-pack clip not recorded yet: fall back to the classic pack
        if (shot.audio && shot.audio.includes('narr2/')) { a.src = shot.audio.replace('narr2/', 'narr/'); a.play().catch(() => {}); }
      };
      shot.dur = shot.dwell || 10;
      c.timer = setTimeout(() => this._cineAdvance(), 24000);
      a.src = shot.audio;
      a.play().catch(() => {});
    } else {
      a.onended = null; a.onloadedmetadata = null;
      shot.dur = shot.dwell || 10;
      c.timer = setTimeout(() => this._cineAdvance(), shot.dur * 1000);
    }
  }

  _cineAdvance() {
    const c = this._cine;
    if (!c) return;
    clearTimeout(c.timer);
    try { c.audio.pause(); } catch { /* noop */ }
    c.i++;
    if (c.i >= c.shots.length) this._cineEnd();
    else this._cineShow();
  }

  _cineEnd() {
    const c = this._cine;
    if (!c) return;
    clearTimeout(c.timer);
    c.audio.onended = null; c.audio.onerror = null; c.audio.onloadedmetadata = null;
    try { c.audio.pause(); c.audio.src = ''; } catch { /* noop */ }
    const fb = this.ui.el['fade-black'];
    if (fb) fb.style.opacity = '1';
    setTimeout(() => {
      const s = this.state, sn = c.snap;
      s.timeMinutes = sn.timeMinutes;
      Object.assign(s.boat, sn.boat);
      this.boatCtrl.syncFromState(s);
      this.boatCtrl.speed = 0; this.boatCtrl.throttle = 0;
      s.player.onBoat = sn.player.onBoat;
      s.player.x = sn.player.x; s.player.z = sn.player.z; s.player.yaw = sn.player.yaw;
      const pp = this.playerCtrl.group.position;
      const wasOnBoat = sn.player.onBoat;
      pp.set(sn.player.x, sn.player.y, sn.player.z);
      this.playerCtrl.yaw = sn.player.yaw;
      this.playerCtrl.air = 16;
      this.cameraCtrl.yaw = sn.player.yaw + Math.PI;
      this.cameraCtrl.pitch = 0.3;
      this.cameraCtrl.dist = 8;
      this.cameraCtrl.snapTo(pp);
      if (wasOnBoat) { const bp = this.boatCtrl.group.position; this.cameraCtrl.snapTo(bp); }
      this.ui.hideCine();
      if (sn.mode === 'playing') this.ui.showHUD(true);
      this._cine = null;
      if (fb) fb.style.opacity = '0';
      c.onDone?.();
    }, 760);
  }

  /* ============ photo mode (P) + gallery ============ */

  _togglePhotoMode(force) {
    const on = force !== undefined ? force : !this._photoMode;
    if (on === this._photoMode) return;
    if (on && (this.mode !== 'playing' || this.ui.panelOpen || this.ui.dialogueOpen || this.tie || this._cine)) return;
    this._photoMode = on;
    if (on) {
      this._photoCam = { focus: this.playerCtrl.group.position.clone() };
      this.ui.setPhotoMode(true, this.t('photo_hint'), this._gallery().length);
      audio.click();
    } else {
      this.ui.setPhotoMode(false);
      this._photoCam = null;
      this.cameraCtrl.snapTo(this.playerCtrl.group.position);
    }
  }

  _updatePhotoCam(dt) {
    const pc = this._photoCam;
    if (!pc) return;
    const fwd = this.cameraCtrl.forwardXZ(new THREE.Vector3());
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const sp = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 16 : 6) * dt;
    if (this.keys.has('KeyW')) pc.focus.addScaledVector(fwd, sp);
    if (this.keys.has('KeyS')) pc.focus.addScaledVector(fwd, -sp);
    if (this.keys.has('KeyA')) pc.focus.addScaledVector(right, -sp);
    if (this.keys.has('KeyD')) pc.focus.addScaledVector(right, sp);
    if (this.keys.has('Space')) pc.focus.y += sp * 0.7;
    if (this.keys.has('KeyC')) pc.focus.y -= sp * 0.7;
    pc.focus.y = Math.max(-8, Math.min(80, pc.focus.y));
  }

  _gallery() {
    try { return JSON.parse(localStorage.getItem('isla_gallery') || '[]'); } catch { return []; }
  }

  _saveGallery(gal) {
    try { localStorage.setItem('isla_gallery', JSON.stringify(gal)); }
    catch {
      try { localStorage.setItem('isla_gallery', JSON.stringify(gal.slice(-6))); } catch { /* full */ }
    }
  }

  _photoCapture() {
    audio.shutter();
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    const W = 640, H = Math.max(120, Math.round(640 * src.height / Math.max(1, src.width)));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    c.getContext('2d').drawImage(src, 0, 0, W, H);
    const gal = this._gallery();
    gal.push({ src: c.toDataURL('image/jpeg', 0.72), at: Math.round(this.state.timeMinutes) });
    while (gal.length > 12) gal.shift();
    this._saveGallery(gal);
    this.ui.setPhotoMode(true, this.t('photo_hint'), gal.length);
    this.toast(this.t('photo_taken', { n: gal.length, total: 12 }), 'good', 2800);
  }

  /* ============ gamepad ============ */

  _pollGamepad() {
    if (!navigator.getGamepads) return;
    let gp = null;
    for (const g of navigator.getGamepads()) if (g) { gp = g; break; }
    if (!gp) return;
    const dz = 0.32;
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    const setKey = (code, on) => { if (on) this.keys.add(code); else this.keys.delete(code); };
    setKey('KeyW', ay < -dz); setKey('KeyS', ay > dz);
    setKey('KeyA', ax < -dz); setKey('KeyD', ax > dz);
    const rx = gp.axes[2] || 0, ry = gp.axes[3] || 0;
    if (Math.abs(rx) > dz || Math.abs(ry) > dz)
      this.cameraCtrl.addLook(rx * 2.4, ry * 1.7, this.settings.cameraSensitivity);
    const edge = (name, idx, fn) => {
      const b = !!gp.buttons[idx]?.pressed;
      if (b && !this._gpPrev[name]) fn();
      this._gpPrev[name] = b;
    };
    edge('a', 0, () => this.onInteractKey());
    edge('x', 2, () => this.onCastReel());
    edge('b', 1, () => this.onEscape());
    edge('y', 3, () => this.cycleTool());
    edge('start', 9, () => this.onEscape());
  }

  /* ============ living-village clocks: Angelus bell + dawn rooster ============ */

  _ambientClocks() {
    const now = this.state.timeMinutes;
    if (this._prevMins === undefined) { this._prevMins = now; return; }
    const prev = this._prevMins;
    this._prevMins = now;
    if (now <= prev) return;
    const mile = off => Math.floor((prev - off) / 1440) * 1440 + off;
    const w = weatherAt(now).type;
    const bellT = mile(18 * 60);
    if (bellT > prev && bellT <= now && w !== 'bagyo') audio.bell(3);
    const roostT = mile(5 * 60 + 30);
    if (roostT > prev && roostT <= now && w !== 'bagyo' && w !== 'rainy') audio.rooster();
  }

  /* ============ per-frame round systems: squid anchor, net fx, sightings ============ */

  _roundTick(dt) {
    const s = this.state;
    this._netCd = Math.max(0, (this._netCd || 0) - dt);
    this._squidCd = Math.max(0, (this._squidCd || 0) - dt);
    this._dogBarkCd = Math.max(0, (this._dogBarkCd || 0) - dt);
    this._dogPetCd = Math.max(0, (this._dogPetCd || 0) - dt);
    // squid gather at the stern lamp light on lamp-lit nights aboard
    const refs = this.world.refs;
    const active = this._squidActive();
    if (refs.squidAnchor) {
      if (active) {
        const bp = this.boatCtrl.group.position;
        refs.squidAnchor.x = bp.x - Math.sin(s.boat.yaw) * 3.6;
        refs.squidAnchor.z = bp.z - Math.cos(s.boat.yaw) * 3.6;
        refs.squidAnchor.active = true;
        if (!s.flags.squidSeen) {
          s.flags.squidSeen = true;
          this.toast(this.t('squid_hint'), 'info', 5200);
          this._narrate('squid');
        }
      } else refs.squidAnchor.active = false;
    }
    // throw-net ripple
    if (this._netFx) {
      const fx = this._netFx;
      fx.t += dt;
      const k = Math.min(1, fx.t / 0.75);
      if (!this._netRing) {
        this._netRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.06, 28),
          new THREE.MeshBasicMaterial({ color: '#e8f4f0', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
        this._netRing.rotation.x = -Math.PI / 2;
        this.scene.add(this._netRing);
      }
      const ring = this._netRing;
      ring.visible = k < 1;
      ring.position.set(fx.x, tideHeightAt(s.timeMinutes) + 0.07, fx.z);
      const sc = 1 + k * 4.4;
      ring.scale.set(sc, sc, 1);
      ring.material.opacity = 0.9 * (1 - k);
      if (k >= 1) { ring.visible = false; this._netFx = null; }
    }
    // legendary marlin first sighting near Verde at dusk
    const hour = (s.timeMinutes / 60) % 24;
    const ref = s.player.onBoat ? this.boatCtrl.group.position : this.playerCtrl.group.position;
    if (!s.flags.legSeen && hour >= 16.3 && hour <= 19.3 && Math.hypot(ref.x - 150, ref.z - 95) < 85) {
      s.flags.legSeen = true;
      this._narrate('leg_see', 5600);
      addJournal(s, 'tale', 'Ang dambuhalang malasugi ng Verde ay tunay — nakita mo ito sa dapit-hapon.', 'The giant Verde marlin is real — you saw it at dusk.');
      this.toast(this.t('leg_seen'), 'info', 6000);
    }
    // sunken wreck first deep sighting
    if (!s.flags.wreckSeen && this.playerCtrl.diving) {
      const wk = refs.wreck;
      if (wk && Math.hypot(ref.x - wk.chestX, ref.z - wk.chestZ) < 13) {
        s.flags.wreckSeen = true;
        this._narrate('wreck');
      }
    }
  }

  /* ============ squid jigging, throw-net, legendary, drying, sleep, dog ============ */

  _maybeLegendary(sp, method, pos) {
    if (!sp || sp.id !== 'malasugi') return false;
    if (method !== 'rod' && method !== 'trolling') return false;
    const hour = (this.state.timeMinutes / 60) % 24;
    if (hour < 16.3 || hour > 19.3 || !pos) return false;
    return Math.hypot(pos.x - 150, pos.z - 95) < 80 && Math.random() < 0.45;
  }

  _grantCatch(sp, opts = {}) {
    const size = rollSizeKg(sp);
    const grade = gradeForSize(sp, size);
    const shiny = Math.random() < 0.02;
    const atPos = opts.atPos || this.playerCtrl.group.position;
    const inst = addInstance(this.state, 'inventory', {
      itemId: sp.id, kind: 'fish', speciesId: sp.id, sizeKg: size, grade, shiny,
      freshness: 100, caughtLocKey: locationNameKey(atPos.x, atPos.z),
      caughtAtMinutes: Math.round(this.state.timeMinutes),
    });
    void inst;
    const first = this._discover(sp, size);
    this.state.stats.catchCount++;
    if (!opts.silent) {
      audio.catchJingle();
      this._showCatchTrophy(sp, size, shiny);
      this.toast(`${this.t('caught', { name: this.speciesName(sp), size, grade })}`, 'good', 5200);
      if (shiny) this.toast(this.t('shiny_caught', { name: this.speciesName(sp) }), 'good', 5600);
    }
    if (first) addJournal(this.state, 'discovery', `Natuklasan: ${sp.fil}`, `Discovered: ${sp.en}`);
    this.progressQuest('catch', 1, sp.id);
    this._jobEvent('catch', sp.id);
    if (opts.jobKind) this._jobEvent(opts.jobKind, sp.id);
    if (this._isWet()) this._jobEvent('rain', sp.id);
    this.saveGame(false);
    return inst;
  }

  _squidActive() {
    const s = this.state;
    if (!s.player.onBoat || !s.upgrades?.lamp || this._photoMode) return false;
    const hour = (s.timeMinutes / 60) % 24;
    return hour >= 19 || hour < 5.5;
  }

  _jigSquid() {
    if ((this._squidCd || 0) > 0 || this.tie || this.fishing?.active || this.mode !== 'playing') return;
    this._squidCd = 2.6;
    const bp = this.boatCtrl.group.position;
    const sx = bp.x - Math.sin(this.state.boat.yaw) * 3.6, sz = bp.z - Math.cos(this.state.boat.yaw) * 3.6;
    audio.splash();
    audio.blip(1500, 0.09, 'sine', 0.35);
    this.world.refs.birdDiveTarget = { x: sx, z: sz };
    this.playerCtrl.fishingPose = true;
    setTimeout(() => {
      this.playerCtrl.fishingPose = false;
      if (this.mode !== 'playing' || !this.state.player.onBoat) return;
      const r = Math.random();
      if (r < 0.12) { this.toast(this.t('jig_miss'), 'info', 2600); return; }
      if (r < 0.26) {
        const ctx = this._fishingCtx('rod', new THREE.Vector3(sx, 0, sz));
        const sp = rollCatch(fishData, ctx) || speciesById.get('galunggong');
        this._grantCatch(sp, { method: 'jig', atPos: { x: sx, z: sz } });
        return;
      }
      const sp = speciesById.get('pusit');
      this._grantCatch(sp, { method: 'jig', atPos: { x: sx, z: sz }, jobKind: 'squid' });
      this._jobEvent('squid', 'pusit');
    }, 1150);
  }

  _throwNet() {
    if (this.mode !== 'playing' || this.ui.panelOpen || this.ui.dialogueOpen || this.tie || this.fishing?.active) return;
    if ((this._netCd || 0) > 0) return;
    if (this.currentTool === 'spear') { this.toast(this.t('net_tool'), 'info', 2600); return; }
    const s = this.state;
    const origin = s.player.onBoat ? this.boatCtrl.group.position : this.playerCtrl.group.position;
    let best = null, bd = Infinity;
    for (const sch of this.world.refs.fishSchools || []) {
      const d = Math.hypot(sch.position.x - origin.x, sch.position.z - origin.z);
      if (d < bd) { bd = d; best = sch; }
    }
    if (!best || bd > 11) { this.toast(this.t('net_no_school'), 'info', 2800); return; }
    this._netCd = 6;
    audio.netSplash();
    const tx = best.position.x, tz = best.position.z;
    this.world.refs.birdDiveTarget = { x: tx, z: tz };
    this._netFx = { x: tx, z: tz, t: 0 };
    best.userData.chum = { x: tx + 20, z: tz + 15, t: 5 }; // the school bolts away from the net
    setTimeout(() => {
      if (this.mode !== 'playing') return;
      const ctx = this._fishingCtx('net', new THREE.Vector3(tx, 0, tz));
      const n = 1 + (Math.random() < 0.55 ? 1 : 0) + (Math.random() < 0.3 ? 1 : 0);
      let got = 0;
      for (let i = 0; i < n; i++) {
        const sp = rollCatch(fishData, ctx);
        if (!sp) continue;
        this._grantCatch(sp, { method: 'net', atPos: { x: tx, z: tz }, silent: true });
        got++;
      }
      if (got > 0) {
        audio.catchJingle();
        this.toast(this.t('net_caught', { n: got }), 'good', 4200);
      } else this.toast(this.t('net_miss'), 'info', 2600);
    }, 700);
  }

  _makeSquidMesh() {
    const g = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: '#cf93ad', roughness: 0.45, flatShading: true });
    const skinD = new THREE.MeshStandardMaterial({ color: '#a86a86', roughness: 0.55, flatShading: true });
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.17, 0.85, 9), skin);
    mantle.rotation.z = Math.PI / 2;
    g.add(mantle);
    for (const sgn of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 4), skinD);
      fin.position.set(0.32, sgn * 0.16, 0);
      fin.rotation.set(sgn * 0.9, 0, -0.5);
      fin.scale.set(1, 1, 0.25);
      g.add(fin);
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skinD);
    head.position.set(-0.48, 0, 0);
    g.add(head);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const tn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.5, 5), skin);
      tn.position.set(-0.78, Math.sin(a) * 0.09, Math.cos(a) * 0.09);
      tn.rotation.z = Math.PI / 2 - 0.18;
      tn.rotation.y = Math.cos(a) * 0.25;
      g.add(tn);
    }
    return g;
  }

  renderDrying() {
    const rows = this.state.inventory.filter(i => i.kind === 'fish' && (i.freshness ?? 100) > 25).map(inst => {
      const sp = speciesById.get(inst.speciesId);
      if (!sp) return '';
      const product = inst.sizeKg < 1.5 ? 'tuyo' : 'daing';
      return this.ui.rowHTML({
        title: `${this.speciesName(sp)} · ${inst.sizeKg} kg`,
        desc: `${this.t('freshness')} ${Math.round(inst.freshness)}% → ${this.itemName(itemById.get(product))}`,
        priceText: this.peso(itemById.get(product).sellPrice),
        freshness: inst.freshness,
        actions: [{ act: 'dry-one', uid: inst.uid, label: this.t('dry') }],
      });
    }).join('');
    const html = `<p class="empty-note">${this.t('drying_hint')}</p>` + this.ui.sectionHTML(this.t('drying_title'), rows || `<div class="empty-note">${this.t('drying_none')}</div>`);
    this.ui.openPanel('drying', this.t('drying_title'), html);
  }

  _dryFish(uid) {
    const inst = this.state.inventory.find(i => i.uid === uid && i.kind === 'fish');
    if (!inst) return;
    removeInstance(this.state, 'inventory', uid);
    const product = inst.sizeKg < 1.5 ? 'tuyo' : 'daing';
    addStack(this.state, 'inventory', product, 1);
    this._jobEvent('dry');
    audio.blip(260, 0.14, 'sawtooth', 0.2);
    this.toast(`${this.t('dried')} — ${this.itemName(itemById.get(product))}`, 'good', 3200);
    this.renderDrying();
    this.saveGame(false);
  }

  async _sleep() {
    if (this.state.player.onBoat || this._photoMode || this.mode !== 'playing') return;
    this.ui.closePanel();
    await this.ui.fadeBlack(true, 750);
    const s = this.state;
    s.timeMinutes = (Math.floor(s.timeMinutes / 1440) + 1) * 1440 + 330;
    this._prevMins = s.timeMinutes - 90; // so the dawn rooster fires at wake-up
    this.syncStateFromWorld();
    await this.saveGame(false);
    await this.ui.fadeBlack(false, 750);
    this.toast(this.t('slept'), 'good', 4200);
    if (Math.random() < 0.55)
      setTimeout(() => this.toast(this.t('dream_tip_' + Math.floor(Math.random() * 3)), 'info', 5600), 4200);
  }

  _adoptDog() {
    const s = this.state;
    if (s.flags.dogAdopted) return;
    const fishes = s.inventory.filter(i => i.kind === 'fish').sort((a, b) => a.sizeKg - b.sizeKg);
    if (!fishes.length) { this.toast(this.t('dog_feed_need'), 'bad', 3400); return; }
    removeInstance(s, 'inventory', fishes[0].uid);
    s.flags.dogAdopted = true;
    const dog = this.world.refs.dog;
    if (dog) { dog.wag = 4; dog.mode = 'follow'; }
    audio.bark();
    this.toast(this.t('dog_adopted'), 'good', 5200);
    this._narrate('dog');
    addJournal(s, 'friend', 'Inampon mo si Bantay, ang asong-bayan.', 'You adopted Bantay, the village dog.');
    this.saveGame(false);
  }

  _petDog() {
    this._dogPetCd = 4;
    const dog = this.world.refs.dog;
    if (dog) dog.wag = 4;
    audio.bark();
    this.toast(this.t('dog_pet_' + Math.floor(Math.random() * 3)), 'good', 2800);
  }

  _updateDog(dt) {
    const dog = this.world.refs.dog;
    if (!dog) return;
    const s = this.state;
    dog.wag = Math.max(1, (dog.wag || 1) - dt * 0.45);
    const p = this.playerCtrl.group.position;
    const follow = s.flags.dogAdopted && !s.player.onBoat;
    let tx = dog.x, tz = dog.z;
    if (follow) {
      const d = Math.hypot(p.x - dog.x, p.z - dog.z);
      const wading = this.playerCtrl.swimming || this.playerCtrl.diving;
      if (d > 26) { dog.x = p.x - 1.3; dog.z = p.z + 1.1; }
      else if (d > 2.3 && !wading) { tx = p.x; tz = p.z; }
      if (d < 7 && d > 2.6 && (this._dogBarkCd || 0) <= 0 && !wading) {
        this._dogBarkCd = 9;
        audio.bark();
        if (dog) dog.wag = 3;
      }
    }
    const dx = tx - dog.x, dz = tz - dog.z, dd = Math.hypot(dx, dz);
    dog.moving = false;
    if (dd > 0.2) {
      const sp = Math.min(4.6, 1.3 + dd * 0.4) * dt;
      const mx = (dx / dd) * Math.min(sp, dd), mz = (dz / dd) * Math.min(sp, dd);
      const nx = dog.x + mx, nz = dog.z + mz;
      if (terrainHeight(nx, nz) > tideHeightAt(s.timeMinutes) - 0.55) {
        dog.x = nx; dog.z = nz; dog.moving = true;
        dog.yawTarget = Math.atan2(dx, dz);
      }
    }
    let diff = (dog.yawTarget ?? dog.yaw) - dog.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    dog.yaw += diff * Math.min(1, dt * 7);
    dog.trot += dt * (dog.moving ? 11 : 2);
    dog.group.position.set(dog.x, terrainHeight(dog.x, dog.z), dog.z);
    if (dog.col) { dog.col.x = dog.x; dog.col.z = dog.z; } // the player-collider follows Bantay
    dog.group.rotation.y = dog.yaw;
    const sw = dog.moving ? Math.sin(dog.trot) * 0.62 : 0;
    if (dog.legs?.length === 4) {
      dog.legs[0].rotation.x = sw; dog.legs[3].rotation.x = sw * 0.9;
      dog.legs[1].rotation.x = -sw; dog.legs[2].rotation.x = -sw * 0.9;
    }
    if (dog.head) dog.head.rotation.x = dog.moving ? Math.sin(dog.trot * 0.5) * 0.06 : Math.sin(this.tSec * 0.7) * 0.05;
  }

  _claimWash(w) {
    if (!w || w.taken) return;
    w.taken = true;
    w.group.visible = false;
    this.state.currency += w.amt;
    this.state.stats.earnedTotal += w.amt;
    audio.coin();
    this.toast(this.t('wash_found', { amount: w.amt }), 'good', 4200);
    this.saveGame(false);
  }

  /* ============ friendship & gifts, utang notebook, Lito prices ============ */

  _litoFactor() { return this._friend('lito') >= 30 ? 0.9 : 1; }

  _giftPrefs() {
    return {
      rosa: { love: ['sapsap', 'tuyo'], like: ['bangus', 'galunggong', 'daing'] },
      ising: { love: ['daing', 'tuyo'], like: ['bangus', 'sapsap'] },
      tonyo: { love: ['malasugi', 'alumahan'], like: ['galunggong', 'tamban'] },
      mila: { love: ['bangus', 'pusit'], like: ['tuyo', 'daing'] },
      lito: { love: ['kitang'], like: ['dangit', 'sapsap'] },
      Elias: { love: ['sapsap'], like: ['tamban', 'galunggong'] },
      nico: { love: ['pusit'], like: ['dangit', 'kitang', 'tuyo'] },
      dario: { love: ['galunggong'], like: ['tamban', 'dilis', 'bangus'] },
    };
  }

  _openGift(npcId) {
    const npc = this.world.npcs.find(n => n.id === npcId);
    const rows = [];
    for (const inst of this.state.inventory) {
      let title = null, desc = '';
      if (inst.kind === 'fish') {
        const sp = speciesById.get(inst.speciesId);
        if (!sp || sp.protected || sp.type === 'observation') continue;
        title = `${this.speciesName(sp)} · ${inst.sizeKg} kg`;
        desc = `${this.t('freshness')} ${Math.round(inst.freshness ?? 100)}%`;
      } else if (inst.kind === 'stack') {
        const def = itemById.get(inst.itemId);
        if (!def) continue;
        title = `${this.itemName(def)} ×${inst.qty || 1}`;
        desc = this.isFil() ? def.descFil : def.descEn;
      }
      if (!title) continue;
      rows.push(this.ui.rowHTML({
        title, desc,
        actions: [{ act: 'gift-one', uid: inst.uid, npc: npcId, label: this.t('gift_give') }],
      }));
    }
    const html = `<p class="empty-note">${this.t('gift_hint')}</p>` + this.ui.sectionHTML(`${this.t('gift_title')} — ${npc?.name || ''}`, rows.join('') || `<div class="empty-note">${this.t('gift_none')}</div>`);
    this.ui.openPanel('gift', this.t('gift_title'), html);
  }

  _giveGift(npcId, uid) {
    const s = this.state;
    const inst = s.inventory.find(i => i.uid === uid);
    if (!inst) return;
    const prefs = this._giftPrefs()[npcId] || {};
    const refId = inst.kind === 'fish' ? inst.speciesId : inst.itemId;
    this.ui.closePanel();
    if (inst.kind === 'fish' && (inst.freshness ?? 100) < 10) {
      this.showNpcDialogue(npcId, this.t('gift_spoiled'));
      return;
    }
    if (inst.kind === 'fish') removeInstance(s, 'inventory', uid);
    else if ((inst.qty || 1) > 1) inst.qty -= 1;
    else removeInstance(s, 'inventory', uid);
    const tier = (prefs.love || []).includes(refId) ? 'love' : (prefs.like || []).includes(refId) ? 'like' : 'neutral';
    const pts = tier === 'love' ? 12 : tier === 'like' ? 6 : 3;
    const f = s.flags;
    f.friendship = f.friendship || {};
    const prev = f.friendship[npcId] || 0;
    const total = Math.min(100, prev + pts);
    f.friendship[npcId] = total;
    audio.blip(880, 0.15, 'sine', 0.4);
    setTimeout(() => audio.blip(1174, 0.12, 'sine', 0.3), 90);
    const key = tier === 'love' ? `gift_love_${npcId}` : `gift_${tier}`;
    let line = this.t(key);
    if (line === key) line = this.t('gift_like');
    this.showNpcDialogue(npcId, line);
    this._friendPerks(npcId, prev, total);
    this.saveGame(false);
  }

  _friendPerks(npcId, prev, total) {
    const cross = th => prev < th && total >= th;
    const s = this.state, f = s.flags;
    if (cross(30)) {
      const keys = { rosa: 'perk_rosa', lito: 'perk_lito', mila: 'perk_mila', tonyo: 'perk_tonyo', Elias: 'perk_Elias' };
      if (keys[npcId]) setTimeout(() => this.toast(this.t(keys[npcId]), 'good', 5800), 700);
      if (npcId === 'nico') {
        setTimeout(() => this.toast(this.t('perk_nico'), 'good', 5800), 700);
        addJournal(s, 'hint', 'Sabi ni Nico: sa dapit-hapon malapit sa Isla Verde, may dambuhalang malasugi.', 'Nico says: at dusk near Isla Verde, a giant marlin lurks.');
      }
    }
    if (npcId === 'ising' && cross(50) && !f.perkIsing) {
      f.perkIsing = true;
      s.currency += 300;
      s.stats.earnedTotal += 300;
      setTimeout(() => this.toast(this.t('perk_ising', { amount: 300 }), 'good', 5800), 700);
    }
  }

  _utangLimit() {
    return 300 + Math.min(1200, Math.floor((this.state.flags.utangRepaid || 0) / 400) * 200);
  }

  _payUtang() {
    const s = this.state, f = s.flags;
    const owed = f.utang || 0;
    if (owed <= 0) return;
    const amt = Math.min(s.currency, owed);
    if (amt <= 0) { this.toast(this.t('not_enough_money'), 'bad'); return; }
    s.currency -= amt;
    f.utang = owed - amt;
    f.utangRepaid = (f.utangRepaid || 0) + amt;
    audio.coin();
    this.toast(this.t('utang_paid', { amount: amt }), 'good', 3600);
    this.renderShop();
    this.saveGame(false);
  }

  _showCatchTrophy(sp, sizeKg, shiny = false) {
    // hold the actual catch up in the right hand for a few seconds
    try {
      if (this._catchTrophy) {
        this._catchTrophy.removeFromParent();
        clearTimeout(this._catchTrophyTimer);
      }
      const fish = sp.id === 'pusit' ? this._makeSquidMesh() : makeFishMesh(sp.id, sp.color);
      fish.scale.setScalar(catchScale(sp.id, sizeKg) * (sp.id === 'pusit' ? 1.5 : 1));
      if (shiny) fish.traverse(o => { if (o.isMesh && o.material && 'emissive' in o.material) { o.material = o.material.clone(); o.material.emissive = new THREE.Color('#9a6a12'); o.material.emissiveIntensity = 0.75; } });
      fish.position.set(0, -0.72, 0.15);
      // orient in arm space so that once the trophy pose raises the arm, the
      // fish's head points up and its broad side faces forward (not edge-on)
      const V = (x, y, z) => new THREE.Vector3(x, y, z);
      let bx, by, bz;
      if (sp.id === 'alimango') { // crab: shell dome toward viewer, claws up
        bx = V(0, -0.25, 0.97); by = V(0, -0.97, -0.25); bz = V(1, 0, 0);
      } else if (sp.id === 'pusit') { // squid: held by the mantle, tentacles hanging down
        bx = V(0, 0.25, -0.97); by = V(-1, 0, 0); bz = V(0, 0.97, 0.25);
      } else { // fish: head up, broad side forward
        bx = V(0, -0.25, 0.97); by = V(-1, 0, 0); bz = V(0, -0.97, -0.25);
      }
      const basis = new THREE.Matrix4().makeBasis(bx, by, bz);
      fish.quaternion.setFromRotationMatrix(basis);
      this.playerCtrl.trophyT = 4.6;
      this.playerCtrl.person.armR.add(fish);
      this._catchTrophy = fish;
      this._catchTrophyTimer = setTimeout(() => { fish.removeFromParent(); if (this._catchTrophy === fish) this._catchTrophy = null; }, 4600);
    } catch (e) { /* trophy is cosmetic */ }
  }

  _onFishingBiteReady() {
    // roll species NOW from the live context at the bobber
    const bp = this.fishing.bobber.position;
    const method = this.fishing.method;
    const ctx = this._fishingCtx(method, bp);
    const sp = rollCatch(fishData, ctx);
    if (!sp) { this._cancelFishing(this.t('cast_needs_water'), 'bad'); return; }
    const zone = reelZoneFor(sp);
    this.fishingPending = { species: sp, ctx, ctxLocKey: locationNameKey(bp.x, bp.z) };
    this.fishing.triggerBite(zone);
    audio.blip(990, 0.12, 'sine', 0.6);
    this.ui.showFishing({ text: `${this.t('bite')}`, zone, waiting: false, buttonLabel: this.t('reel') });
  }

  /* ================= interaction ================= */
  onInteractKey() {
    if (this.mode !== 'playing') return;
    audio.ensure();
    if (this.fishing.state === 'bite' || this.fishing.state === 'waiting') { this._tryReel(); return; }
    if (this.ui.panelOpen || this.ui.dialogueOpen || this.tie) return;
    const c = this._currentCandidate;
    if (c) c.action();
  }

  _candidateList(tideH) {
    const s = this.state;
    const p = this.playerCtrl.group.position;
    const list = [];
    const boatPos = this.boatCtrl.group.position;
    const distP = (x, z) => Math.hypot(p.x - x, p.z - z);

    // placed traps (on foot)
    if (!s.player.onBoat) {
      for (const trap of s.traps) {
        const d = distP(trap.x, trap.z);
        if (d < 3.2) list.push({ pri: 1, d, prompt: `${this.t('trap_title')}`, action: () => this.openTrapPanel(trap) });
      }
    }

    // boat
    if (s.player.onBoat) {
      if (!s.boat.engineOn && s.boat.fuel > 0) {
        list.push({ pri: 1, d: 0, prompt: `${this.t('pull_start_prompt')}`, action: () => this._pullStartEngine() });
      }
      if (s.boat.moored) {
        list.push({ pri: 2, d: 0, prompt: `${this.t('untie_boat')}`, action: () => this._startTieWork('untie', null) });
      } else {
        const near = this.boatCtrl.nearestMooring(s, this.world.moorings, 11);
        if (near) {
          const check = this.boatCtrl.tieCheck(s, near.mooring);
          if (check.ok) list.push({ pri: 2, d: near.dist, prompt: `${this.t('tie_boat')}`, action: () => this._startTieWork('tie', near.mooring) });
          else list.push({ pri: 2, d: near.dist, prompt: `${this.t(check.reasonKey)}`, action: () => this.toast(this.t(check.reasonKey), 'bad') });
        }
        if (s.boat.fuel <= 0) list.push({ pri: 2, d: 0.5, prompt: `${this.t('request_tow')}`, action: () => this.renderRadio() });
        if (!this._race && Math.hypot(boatPos.x - 42, boatPos.z - 41) < 15)
          list.push({ pri: 2, d: 1, prompt: `${this.t('race_start')}`, action: () => this._startRace() });
        if (this._squidActive() && !this.fishing.active)
          list.push({ pri: 3, d: 1, prompt: `${this.t('jig_prompt')}`, action: () => this._jigSquid() });
        else if (Math.abs(this.boatCtrl.speed) < 0.5) {
          const canOut = this._disembarkSpot() !== null;
          list.push({ pri: 6, d: 0.5, prompt: `${canOut ? this.t('disembark') : this.t('too_deep_disembark')}`, action: () => this._doDisembark() });
        }
      }
    } else {
      const dBoat = distP(boatPos.x, boatPos.z);
      if (dBoat < 6.5) list.push({ pri: 2, d: dBoat, prompt: `${this.t('board_boat')}${s.boat.moored ? '' : ''}`, action: () => this._doBoard() });
    }

    // tricycle: ride it around the island (it waits where you park it)
    const tri = this.world.refs.tricycle;
    if (!s.player.onBoat && tri) {
      if (this._riding) {
        list.push({ pri: 1, d: 0, prompt: `${this.t('get_off_tricycle')}`, action: () => this._stopRide() });
      } else if (!this.playerCtrl.swimming) {
        const dTri = distP(tri.position.x, tri.position.z);
        if (dTri < 3.4) list.push({ pri: 2, d: dTri, prompt: `${this.t('ride_tricycle')}`, action: () => this._startRide() });
      }
    }

    // home yard: drying rack + hammock sleep, the dog, bagyo wash-up loot
    if (!s.player.onBoat) {
      const dr = this.world.refs.dryingRack;
      if (dr && distP(dr.x, dr.z) < 3.4) list.push({ pri: 5, d: 1, prompt: `${this.t('drying_title')}`, action: () => this.renderDrying() });
      const hm = this.world.refs.hammock;
      if (hm && distP(hm.x, hm.z) < 3.2) list.push({ pri: 5, d: 1, prompt: `${this.t('sleep')}`, action: () => this._sleep() });
      const dog = this.world.refs.dog;
      if (dog) {
        const dd = distP(dog.x, dog.z);
        if (dd < 2.8) {
          if (!s.flags.dogAdopted) list.push({ pri: 2, d: dd, prompt: `${this.t('dog_feed')}`, action: () => this._adoptDog() });
          else if ((this._dogPetCd || 0) <= 0) list.push({ pri: 2, d: dd, prompt: `${this.t('dog_pet')}`, action: () => this._petDog() });
        }
      }
      for (const w of this.world.refs.washLoot || []) {
        if (w.taken || !w.group.visible) continue;
        const d = distP(w.x, w.z);
        if (d < 2.6) list.push({ pri: 2, d, prompt: `${this.t('wash_loot')}`, action: () => this._claimWash(w) });
      }
    }

    // taklobo clams + sunken wreck chest (in the water)
    if (!s.player.onBoat && (this.playerCtrl.swimming || this.playerCtrl.diving)) {
      for (const clam of this.world.refs.clams || []) {
        if (clam.taken) continue;
        const d = distP(clam.x, clam.z);
        if (d < 2.4) list.push({ pri: 1, d, prompt: `${this.t('clam_gather')}`, action: () => this._gatherClam(clam) });
      }
      const wk = this.world.refs.wreck;
      if (wk && !s.flags.wreckLooted) {
        const d = distP(wk.chestX, wk.chestZ);
        if (d < 3.4) list.push({ pri: 1, d, prompt: `${this.t('wreck_loot')}`, action: () => this._lootWreck() });
      }
    }

    // photo stamps
    if (!s.player.onBoat) {
      const photos = (s.flags.photos ||= {});
      const hourNow = (s.timeMinutes / 60) % 24;
      if (!photos.pier && distP(37, 43) < 4.5 && hourNow >= 5 && hourNow < 7.4)
        list.push({ pri: 6, d: 1, prompt: `${this.t('photo_prompt')}`, action: () => this._takePhoto('pier') });
      const ks2 = this.world.refs.keepsake;
      if (!photos.islet && ks2 && distP(ks2.x, ks2.z) < 4)
        list.push({ pri: 6, d: 1, prompt: `${this.t('photo_prompt')}`, action: () => this._takePhoto('islet') });
      if (!photos.verde && Math.hypot(p.x - 150, p.z - 95) < 26 && terrainHeight(p.x, p.z) > tideH)
        list.push({ pri: 6, d: 1, prompt: `${this.t('photo_prompt')}`, action: () => this._takePhoto('verde') });
      const wk2 = this.world.refs.wreck;
      if (!photos.wreck && this.playerCtrl.swimming && wk2 && distP(wk2.x, wk2.z) < 7)
        list.push({ pri: 6, d: 1, prompt: `${this.t('photo_prompt')}`, action: () => this._takePhoto('wreck') });
      const tur = this.world.refs.turtle;
      if (!photos.turtle && tur?.curPos?.surfacing && Math.hypot(p.x - tur.curPos.x, p.z - tur.curPos.z) < 16)
        list.push({ pri: 6, d: 1, prompt: `${this.t('photo_prompt')}`, action: () => this._takePhoto('turtle') });
    }

    // keepsake chest
    const ks = this.world.refs.keepsake;
    if (!s.flags.keepsakeFound && !s.player.onBoat && distP(ks.x, ks.z) < 3.4) {
      list.push({ pri: 3, d: distP(ks.x, ks.z), prompt: `${this.isFil() ? 'Buksan ang lumang baul' : "Open grandfather's chest"}`, action: () => this._openKeepsake() });
    }

    // NPCs
    if (!this.ui.dialogueOpen) {
      for (const npc of this.world.npcs) {
        const d = distP(npc.group.position.x, npc.group.position.z);
        if (d < 3) {
          const baitAsk = npc.id === 'dario' && this._darioWantsBaitToday();
          const label = baitAsk ? (this.isFil() ? `${this.t('talk')} — ${npc.name} (nanghihingi ng pain)` : `${this.t('talk')} — ${npc.name} (asking for bait)`) : `${this.t('talk')} — ${npc.name}`;
          list.push({ pri: 4, d, prompt: label, action: () => this.showNpcDialogue(npc.id) });
        }
      }
    }

    // stations
    if (!s.player.onBoat) {
      const st = this.world.stations;
      const stationDefs = [
        [st.market, `${this.t('market')} — Aling Rosa`, () => this.renderMarket()],
        [st.cook, `${this.t('station_cook')}`, () => this.renderCooking()],
        [st.repair, `${this.t('repair_shed')}`, () => this.renderRepair()],
        [st.sari, `${this.isFil() ? 'Sari-Sari Store' : 'Sari-Sari Store'}`, () => this.renderShop()],
        [st.home, `${this.t('storage_near_home')}`, () => this.renderInventory()],
        [st.tideboard, `${this.t('radio')} / ${this.t('tide')}`, () => this.renderRadio()],
      ];
      for (const [pos, label, action] of stationDefs) {
        const d = distP(pos.x, pos.z);
        if (d < pos.r) list.push({ pri: 5, d, prompt: label, action });
      }
      // trap placement prompt on suitable mudflat while carrying a bubo
      if (countItem(s, 'inventory', 'bubo') > 0) {
        const hab = habitatsAt(p.x, p.z, tideH);
        if (hab.includes('mudflat')) list.push({ pri: 3, d: 0.5, prompt: `${this.t('place_trap')}`, action: () => this.placeTrap('inventory') });
      }
    }

    // turtle observation (from boat or shore, only when surfaced)
    const turtle = this.world.refs.turtle;
    if (turtle.curPos?.surfacing) {
      const ref = s.player.onBoat ? boatPos : p;
      const d = Math.hypot(ref.x - turtle.curPos.x, ref.z - turtle.curPos.z);
      const cooldown = (s.flags.turtleCooldownUntil || 0) > s.timeMinutes;
      if (d < 12 && !cooldown) list.push({ pri: 7, d, prompt: `${this.isFil() ? 'Obserbahan ang pawikan nang tahimik' : 'Quietly observe the sea turtle'}`, action: () => this._observeTurtle() });
    }
    return list.sort((a, b) => a.pri - b.pri || a.d - b.d);
  }

  _observeTurtle() {
    const s = this.state;
    s.flags.turtleCooldownUntil = s.timeMinutes + 45;
    this._discover(speciesById.get('pawikan'), 62);
    s.reputation += 2;
    this.toast(`${this.t('turtle_observed')}`, 'good', 5000);
    this.progressQuest('observeTurtle', 1);
    this.saveGame(false);
  }

  _disembarkSpot() {
    const s = this.state;
    const yaw = s.boat.yaw;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw); // local +X (right) in world
    const tideH = tideHeightAt(s.timeMinutes);
    const bx = this.boatCtrl.group.position.x, bz = this.boatCtrl.group.position.z;
    let best = null;
    for (const side of [1, -1]) {
      const x = bx + rx * side * 2.6, z = bz + rz * side * 2.6;
      const depth = tideH - terrainHeight(x, z);
      if (depth <= 1.25 && (!best || depth < best.depth)) best = { x, z, depth };
    }
    return best;
  }

  _doDisembark() {
    const s = this.state;
    if (Math.abs(this.boatCtrl.speed) > 1.2) { this.toast(this.isFil() ? 'Bumagal muna bago bumaba.' : 'Slow down before stepping off.', 'bad'); return; }
    let spot = this._disembarkSpot();
    if (!spot) {
      // no standing-depth spot: step off the side and swim (common sense)
      const yaw2 = s.boat.yaw, rx2 = Math.cos(yaw2), rz2 = -Math.sin(yaw2);
      const tideH2 = tideHeightAt(s.timeMinutes);
      let bestD = Infinity;
      for (const side of [1, -1]) {
        const x = this.boatCtrl.group.position.x + rx2 * side * 2.6;
        const z = this.boatCtrl.group.position.z + rz2 * side * 2.6;
        const d = tideH2 - terrainHeight(x, z);
        if (d < bestD) { bestD = d; spot = { x, z, depth: d }; }
      }
      if (!spot) { this.toast(this.t('too_deep_disembark'), 'bad', 3800); return; }
    }
    if (this.fishing.active) this._cancelFishing(null);
    this.boatCtrl.throttle = 0;
    s.boat.engineOn = false;
    s.player.onBoat = false;
    this.playerCtrl.group.position.set(spot.x, terrainHeight(spot.x, spot.z), spot.z);
    this.playerCtrl.yaw = s.boat.yaw + Math.PI;
    this.syncStateFromWorld();
    audio.splash();
    this.saveGame(false);
  }

  _doBoard() {
    const s = this.state;
    if (weatherAt(s.timeMinutes).type === 'bagyo') { this.toast(this.t('bagyo_no_sail'), 'bad', 4600); return; }
    if (Math.abs(this.boatCtrl.speed) > 1.6) { this.toast(this.isFil() ? 'Masyadong mabilis ang bangka para sumakay.' : 'The banca is moving too fast to board.', 'bad'); return; }
    if (this.fishing.active) this._cancelFishing(null);
    s.player.onBoat = true;
    s.boat.engineOn = false;
    this.playerCtrl.fishingPose = false;
    this.toast(this.t('engine_start_hint'), 'info', 5200);
    this.syncStateFromWorld();
    this.saveGame(false);
  }

  _startTieWork(mode, mooring) {
    this.tie = { mode, mooring, t: 0, dur: mode === 'tie' ? 2.0 : 1.4 };
    audio.ropeCreak();
  }

  _finishTieWork() {
    const s = this.state;
    const { mode, mooring } = this.tie;
    this.tie = null;
    this.ui.setTie(null);
    if (mode === 'tie' && mooring) {
      this.boatCtrl.tieTo(s, mooring);
      if (!s.flags.firstTied) {
        s.flags.firstTied = true;
        addJournal(s, 'boat', 'Naitali ang Bituin sa pantalan — hindi ito aanurin.', 'Tied the Bituin at the dock — she will not drift away.');
      }
      this.toast(`${this.t('moored')}`, 'good');
    } else {
      this.boatCtrl.untie(s);
      this.toast(`${this.t('unmoored')}`, 'good');
    }
    audio.ropeCreak();
    this.syncStateFromWorld();
    this.saveGame(false);
  }

  _openKeepsake() {
    const s = this.state;
    if (s.flags.keepsakeFound) return;
    s.flags.keepsakeFound = true;
    const lid = this.world.refs.keepsake.lidPivot;
    if (lid) lid.rotation.x = -1.9;
    addJournal(s, 'story', this.t('keepsake_found'), this.t('keepsake_found'));
    this.toast(`${this.t('keepsake_found')}`, 'good', 8000);
    audio.coin();
    this.progressQuest('keepsake', 1);
    this.syncStateFromWorld();
    this.saveGame(false);
  }

  /* ================= per-frame updates ================= */
  _simPaused() {
    return this.mode !== 'playing' || this.ui.panelOpen || this.ui.dialogueOpen;
  }

  _toggleBoatSeat() {
    const s = this.state;
    if (!s?.player?.onBoat) return;
    audio.ensure();
    s.player.seatedOnBoat = s.player.seatedOnBoat === false; // undefined defaults to seated
    if (this.playerCtrl) this.playerCtrl.boatSeatTarget = s.player.seatedOnBoat;
    if (audio.blip) audio.blip(660, 0.08, 'sine', 0.15);
    this.toast(this.t(s.player.seatedOnBoat ? 'boat_seated' : 'boat_standing'), 'info', 2200);
    this.saveGame(false);
  }

  /** Pull the recoil starter cord: the makina only catches after the yank. */
  _pullStartEngine() {
    const s = this.state;
    if (!s?.player?.onBoat || s.boat.engineOn || this._pullingEngine) return false;
    audio.ensure();
    if (s.boat.fuel <= 0) {
      audio.blip(120, 0.15, 'sawtooth', 0.25);
      this.toast(this.t('no_fuel'), 'bad', 3500);
      return false;
    }
    this._pullingEngine = true;
    // you have to sit at the helm and reach back to the engine to yank it
    s.player.seatedOnBoat = true;
    if (this.playerCtrl) this.playerCtrl.boatSeatTarget = true;
    if (!this.boatCtrl.beginPullStart()) { this._pullingEngine = false; return false; }
    audio.blip(240, 0.07, 'square', 0.22);
    setTimeout(() => audio.blip(430, 0.06, 'square', 0.18), 90);
    setTimeout(() => audio.blip(300, 0.06, 'square', 0.15), 190);
    return true;
  }

  _toggleEngine() {
    const s = this.state;
    if (!s?.player?.onBoat) return;
    audio.ensure();
    if (s.boat.engineOn) {
      s.boat.engineOn = false;
      this.boatCtrl.throttle = 0;
      this.boatCtrl.engineOn = false;
      audio.blip(140, 0.18, 'sawtooth', 0.25);
      this.toast(this.t('engine_stopped'), 'info', 2200);
      this.saveGame(false);
      return;
    }
    this._pullStartEngine();
  }

  _boatInput() {
    const k = this.keys;
    const joy = this.ui.joy;
    const tb = this.ui.touchBoat || {};
    let steer = 0, up = false, down = false, center = false;
    if (k.has('KeyW') || k.has('ArrowUp')) up = true;
    if (k.has('KeyS') || k.has('ArrowDown')) down = true;
    if (k.has('KeyA') || k.has('ArrowLeft')) steer -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) steer += 1;
    if (k.has('Space') || k.has('KeyX')) center = true;
    if (tb.up) up = true;
    if (tb.down) down = true;
    if (tb.left) steer -= 1;
    if (tb.right) steer += 1;
    if (joy.active && this.state.player.onBoat) {
      if (joy.y < -0.35) up = true;
      if (joy.y > 0.35) down = true;
      steer += joy.x;
    }
    return { throttleUp: up, throttleDown: down, steer: Math.max(-1, Math.min(1, steer)), centerThrottle: center };
  }

  _moveInput() {
    const k = this.keys;
    const joy = this.ui.joy;
    const fwd = this.cameraCtrl.forwardXZ(new THREE.Vector3());
    const right = this.cameraCtrl.rightXZ(new THREE.Vector3());
    let x = 0, z = 0, mag = 0, jog = false;
    if (k.has('KeyW') || k.has('ArrowUp')) { x += fwd.x; z += fwd.z; }
    if (k.has('KeyS') || k.has('ArrowDown')) { x -= fwd.x; z -= fwd.z; }
    if (k.has('KeyD') || k.has('ArrowRight')) { x += right.x; z += right.z; }
    if (k.has('KeyA') || k.has('ArrowLeft')) { x -= right.x; z -= right.z; }
    jog = k.has('ShiftLeft') || k.has('ShiftRight');
    if (joy.active) {
      x = fwd.x * -joy.y + right.x * joy.x;
      z = fwd.z * -joy.y + right.z * joy.x;
      mag = joy.mag;
      if (joy.mag > 0.92) jog = true;
    }
    const len = Math.hypot(x, z);
    if (len > 0.01) { x /= len; z /= len; mag = mag || 1; }
    return { x, z, mag, jog, dive: k.has('Space') };
  }

  _focusPos() {
    return this.state.player.onBoat ? this.boatCtrl.group.position : this.playerCtrl.group.position;
  }

  _updateSky(tideH) {
    const mins = this.state.timeMinutes;
    const hour = (mins / 60) % 24;
    const sunElev = Math.sin(((hour - 6) / 12) * Math.PI); // +day, −night
    const clamp01 = v => Math.max(0, Math.min(1, v));
    const dayF = clamp01((sunElev + 0.14) / 0.3);
    const nightF = 1 - dayF;
    const duskAmt = clamp01(1 - Math.abs(sunElev - 0.08) / 0.2);
    const weatherType = weatherAt(mins).type;
    const wmod = WEATHER_MOD[weatherType];
    const weatherDim = weatherType === 'rainy' ? 0.68 : weatherType === 'cloudy' ? 0.85 : 1;

    // --- sky palette: deep zenith → luminous horizon, ember-orange at golden hour
    const top = new THREE.Color('#0d2036').lerp(new THREE.Color('#2f83c6'), dayF);
    const horizon = new THREE.Color('#1d3a52').lerp(new THREE.Color('#8fd0d4'), dayF);
    const bottom = new THREE.Color('#12283a').lerp(new THREE.Color('#57a3b8'), dayF);
    if (duskAmt > 0) {
      top.lerp(new THREE.Color('#565084'), duskAmt * 0.75);
      horizon.lerp(new THREE.Color('#ffab5e'), duskAmt * 0.95);
      bottom.lerp(new THREE.Color('#8a9a8a'), duskAmt * 0.3);
    }
    if (hour < 11 && duskAmt > 0) horizon.lerp(new THREE.Color('#ffb9a3'), duskAmt * 0.5); // peach-pink dawn (Cast n Chill postcard sky)
    if (weatherType === 'rainy' || weatherType === 'cloudy') {
      const greyAmt = weatherType === 'rainy' ? 0.45 : 0.25;
      top.lerp(new THREE.Color('#5c7080'), greyAmt);
      horizon.lerp(new THREE.Color('#9db4b8'), greyAmt * 0.8);
    }
    this.scene.background.copy(horizon);
    this.scene.fog.color.copy(horizon).lerp(top, 0.25);
    const dawnMist = clamp01(1 - Math.abs(hour - 6.7) / 1.5) * (weatherType === 'calm' ? 1 : 0.35);
    this.scene.fog.density = wmod.fog * 0.92 * (1 + nightF * 0.3 + duskAmt * 0.1 + dawnMist * 0.65);
    this.renderer.toneMappingExposure = (1.16 - nightF * 0.12 + duskAmt * 0.04) * (weatherType === 'bagyo' ? 0.86 : weatherType === 'rainy' ? 0.97 : 1);

    // --- sun/moon light, crossfaded through twilight so shadows never snap
    const theta = ((hour - 6) / 12) * Math.PI;
    const dayLightF = clamp01((sunElev + 0.22) / 0.16);
    const sunPosDay = new THREE.Vector3(Math.cos(theta) * 150, Math.max(7, Math.sin(theta) * 135), 62);
    const sunPosMoon = new THREE.Vector3(-70, 95, -80);
    this.sun.position.lerpVectors(sunPosMoon, sunPosDay, dayLightF);
    const elevF = clamp01(sunElev * 1.4);
    const daySunColor = new THREE.Color('#ff9a3c').lerp(new THREE.Color('#fff3d6'), elevF);
    if (weatherType === 'rainy') daySunColor.lerp(new THREE.Color('#b9c4c4'), 0.4);
    this.sun.color.copy(new THREE.Color('#a9c2ff')).lerp(daySunColor, dayLightF);
    const dayIntensity = (0.45 + dayF * 1.95) * weatherDim;
    this.sun.intensity = 0.5 + (dayIntensity - 0.5) * dayLightF;
    const sunDir = this.sun.position.clone().normalize();

    // --- hemisphere + opposite sky-bounce fill
    this.hemi.color.set('#26395e').lerp(new THREE.Color('#bfe3f2'), dayF).lerp(new THREE.Color('#f7c489'), duskAmt * 0.35);
    this.hemi.groundColor.set('#1c2a20').lerp(new THREE.Color('#6d7a52'), dayF).lerp(new THREE.Color('#7a5a3a'), duskAmt * 0.3);
    this.hemi.intensity = 0.38 + dayF * 0.72 + duskAmt * 0.1;
    if (this.fill) {
      this.fill.position.set(-this.sun.position.x, 55, -this.sun.position.z);
      this.fill.color.set('#9fb6d9').lerp(new THREE.Color('#ffd9a8'), duskAmt * 0.6);
      this.fill.intensity = 0.06 + dayF * 0.14;
    }

    // --- sky dome uniforms
    const skyU = this.world.refs.sky?.uniforms;
    if (skyU) {
      skyU.uTopColor.value.copy(top);
      skyU.uHorizonColor.value.copy(horizon);
      skyU.uBottomColor.value.copy(bottom);
      skyU.uSunDirection.value.copy(sunDir);
      skyU.uSunColor.value.copy(this.sun.color);
      skyU.uSunIntensity.value = (0.5 + (dayF * 0.4 + duskAmt * 1.2) * dayLightF) * (weatherType === 'rainy' ? 0.55 : 1);
      skyU.uNight.value = Math.pow(Math.max(0, (nightF - 0.45) / 0.55), 2);
    }

    // --- water: deep/shallow/sky-reflection colours ride the same sun & mood
    const wU = this.world.water.uniforms;
    if (wU) {
      const deep = new THREE.Color('#0a2438').lerp(new THREE.Color('#0d6484'), dayF);
      const shallow = new THREE.Color('#1d4a5e').lerp(new THREE.Color('#33ab9c'), dayF);
      const skyRef = new THREE.Color('#2c4a63').lerp(new THREE.Color('#7fc4de'), dayF);
      if (duskAmt > 0) {
        deep.lerp(new THREE.Color('#1d3550'), duskAmt * 0.4);
        shallow.lerp(new THREE.Color('#e8a06a'), duskAmt * 0.35);
        skyRef.lerp(new THREE.Color('#ffb37a'), duskAmt * 0.55);
      }
      if (weatherType === 'rainy') {
        deep.lerp(new THREE.Color('#33565c'), 0.35);
        shallow.lerp(new THREE.Color('#5d8a84'), 0.35);
      }
      wU.uDeepColor.value.copy(deep);
      wU.uShallowColor.value.copy(shallow);
      wU.uSkyColor.value.copy(skyRef);
      wU.uSunDirection.value.copy(sunDir);
      wU.uSunColor.value.copy(this.sun.color);
      wU.uFogColor.value.copy(this.scene.fog.color);
      wU.uFogDensity.value = this.scene.fog.density;
    } else if (this.world.water.mat?.color) {
      this.world.water.mat.color.set('#2e7f96').lerp(new THREE.Color('#173f52'), nightF * 0.8);
    }

    // --- clouds catch the dusk and grey with weather
    const duskCloud = new THREE.Color('#ffb37a'), nightCloud = new THREE.Color('#22374d');
    for (const c of this.world.refs.clouds) {
      const grey = weatherType === 'rainy' ? 0.5 : weatherType === 'cloudy' ? 0.72 : 0.96;
      c.userData.mat.color.setScalar(grey);
      if (duskAmt > 0) c.userData.mat.color.lerp(duskCloud, duskAmt * 0.5);
      c.userData.mat.color.lerp(nightCloud, nightF * 0.78);
      c.userData.mat.opacity = weatherType === 'calm' ? 0.72 : weatherType === 'rainy' ? 0.9 : 0.86;
    }
    return { dayF, nightF, hour };
  }

  _updateNPCs(dt, hour) {
    const bagyo = weatherAt(this.state.timeMinutes).type === 'bagyo';
    const isDay = !bagyo && hour >= 6 && hour < 19;
    const p = this.playerCtrl.group.position;
    const colliders = this.world.colliders || [];
    const colByNpc = new Map();
    for (const c of colliders) if (c.npcId) colByNpc.set(c.npcId, c);
    const TAU = Math.PI * 2;
    for (const npc of this.world.npcs) {
      const pos = npc.group.position;
      const target = isDay ? npc : npc.night;
      const dx = target.x - pos.x, dz = target.z - pos.z;
      const d = Math.hypot(dx, dz);
      let moving = false;
      if (d > 0.4) {
        let vx = dx / d, vz = dz / d;
        let ax = vx, az = vz;
        const nearTarget = d < 1.4;
        // steer around buildings/trees instead of sliding straight through
        // them (the old line-walk clipped through houses and stalls)
        for (const c of colliders) {
          if (c.npcId === npc.id) continue;
          const ox = pos.x - c.x, oz = pos.z - c.z;
          const od = Math.hypot(ox, oz);
          const influence = (c.r || 0.5) + 1.5;
          if (od < influence && od > 0.001) {
            const strength = (1 - od / influence) * (nearTarget ? 0.25 : 1.5);
            let tx = -oz / od, tz = ox / od;
            if (tx * vx + tz * vz < 0) { tx = -tx; tz = -tz; }
            ax += (ox / od) * strength + tx * strength * 0.9;
            az += (oz / od) * strength + tz * strength * 0.9;
          }
        }
        // politely sidestep the player too
        if (!this.state.player.onBoat) {
          const px = pos.x - p.x, pz = pos.z - p.z;
          const pd0 = Math.hypot(px, pz);
          if (pd0 < 1.1 && pd0 > 0.001) { ax += (px / pd0) * 0.8; az += (pz / pd0) * 0.8; }
        }
        const al = Math.hypot(ax, az) || 1;
        ax /= al; az /= al;
        const speed = 1.12 * (bagyo ? 1.55 : 1) * (nearTarget ? Math.max(0.35, d / 1.4) : 1);
        const step = Math.min(speed * dt, d);
        pos.x += ax * step; pos.z += az * step;
        moving = step > 0.002;
        // hard-resolve any remaining penetration, unless the destination
        // itself sits inside that collider disc (a few night spots do)
        for (const c of colliders) {
          if (c.npcId === npc.id) continue;
          const minD = (c.r || 0.5) + 0.42;
          const ox = pos.x - c.x, oz = pos.z - c.z;
          const od = Math.hypot(ox, oz);
          const targetOd = Math.hypot(target.x - c.x, target.z - c.z);
          if (od < minD && od > 0.001 && targetOd > minD + 0.15) {
            pos.x = c.x + (ox / od) * minD;
            pos.z = c.z + (oz / od) * minD;
          }
        }
        npc._faceYaw = Math.atan2(ax, az);
      } else {
        const pd = Math.hypot(p.x - pos.x, p.z - pos.z);
        if (pd < 5 && !this.state.player.onBoat) {
          npc._faceYaw = Math.atan2(p.x - pos.x, p.z - pos.z);
        }
      }
      if (npc._faceYaw === undefined) npc._faceYaw = npc.group.rotation.y;
      let dyaw = (npc._faceYaw - npc.group.rotation.y) % TAU;
      if (dyaw > Math.PI) dyaw -= TAU; else if (dyaw < -Math.PI) dyaw += TAU;
      npc.group.rotation.y += dyaw * Math.min(1, dt * 8);
      // stand on the pier deck when crossing it, not under it
      const th = terrainHeight(pos.x, pos.z);
      const dh = deckHeightAt(pos.x, pos.z, this.world.refs.dockDeck);
      const gy = dh === null ? th : Math.max(th, dh);
      pos.y += (gy - pos.y) * Math.min(1, dt * 12);
      this._animateNpc(npc, dt, moving);
      const col = colByNpc.get(npc.id);
      if (col) { col.x = pos.x; col.z = pos.z; }
    }
  }

  /** Leg/arm swing + bob for NPCs: they used to glide stiff-legged. Fishers
   *  carrying a rod/bucket keep those arms posed and swing only the legs. */
  _animateNpc(npc, dt, moving) {
    npc._walkPhase = (npc._walkPhase ?? npc.phase ?? 0) + (moving ? dt * 5.4 : dt * 1.2);
    npc._moveAmt = ((npc._moveAmt ?? 0) + ((moving ? 1 : 0) - (npc._moveAmt ?? 0)) * Math.min(1, dt * 8));
    const a = npc._moveAmt, ph = npc._walkPhase;
    const swing = Math.sin(ph) * 0.55 * a;
    const setJ = (limbPivot, v) => { if (limbPivot?.userData?.joint && !limbPivot.userData.noKnee) limbPivot.userData.joint.rotation.x = v; };
    if (npc.legL && npc.legR) {
      npc.legL.rotation.x = swing; npc.legR.rotation.x = -swing;
      setJ(npc.legL, 0.08 + Math.max(0, -Math.sin(ph - 0.55)) * 0.8 * a);
      setJ(npc.legR, 0.08 + Math.max(0, -Math.sin(ph + Math.PI - 0.55)) * 0.8 * a);
    }
    const holders = npc.id === 'tonyo' || npc.id === 'dario';
    if (npc.armL && npc.armR) {
      if (!holders) {
        npc.armL.rotation.x = -swing * 0.8; npc.armR.rotation.x = swing * 0.8;
        setJ(npc.armL, -0.18 - 0.2 * a); setJ(npc.armR, -0.18 - 0.2 * a);
      } else {
        npc.armL.rotation.x = Math.sin(ph) * 0.03 * a;
        npc.armR.rotation.x = -Math.sin(ph) * 0.03 * a;
        setJ(npc.armL, 0); setJ(npc.armR, 0);
      }
      npc.armL.rotation.z = -0.06 * a; npc.armR.rotation.z = 0.06 * a;
    }
    if (npc.body) {
      npc.body.position.y = 0.78 + Math.abs(Math.sin(ph)) * 0.045 * a + Math.sin(ph * 0.23) * 0.008 * (1 - a);
      npc.body.rotation.z = Math.sin(ph) * 0.04 * a;
      npc.body.rotation.y = Math.sin(ph) * 0.05 * a;
      npc.body.rotation.x = 0.04 * a;
    }
    if (npc.head) {
      npc.head.rotation.y = Math.sin(ph * 0.5) * 0.05 * (1 - a);
      npc.head.rotation.z = -Math.sin(ph) * 0.02 * a;
    }
  }

  _updateHUD(tideH, sky) {
    const s = this.state;
    const mins = s.timeMinutes;
    const phase = tidePhaseAt(mins);
    const tideLabel = this.t('tide_' + phase);
    const weather = weatherAt(mins).type;
    const fwd = this.cameraCtrl.forwardXZ(new THREE.Vector3());
    const bearing = ((Math.atan2(fwd.x, -fwd.z) * 180 / Math.PI) + 360) % 360;
    const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const compass = points[Math.round(bearing / 45) % 8];
    const onBoat = s.player.onBoat;
    this.ui.updateHUD({
      clockText: formatGameTime(mins),
      dayText: `${this.isFil() ? 'Araw' : 'Day'} ${dayOf(mins)} • ${{ morning: this.isFil() ? 'Umaga' : 'Morning', day: this.isFil() ? 'Araw' : 'Daytime', evening: this.isFil() ? 'Hapon' : 'Evening', night: this.isFil() ? 'Gabi' : 'Night' }[timeBucketAt(mins)] || ''}`,
      weatherText: `${this.t('weather_' + weather)}`,
      tideText: `${tideH >= 0 ? '+' : ''}${tideH.toFixed(1)}m • ${tideLabel}`,
      nextText: this.t('next_tide_change', { time: formatGameTime(nextTideTransitionAt(mins)) }),
      tidePct: ((tideH / 0.9) + 1) / 2 * 100,
      moneyText: `${this.peso(s.currency)}`,
      compassText: `${compass} · ${Math.round(bearing)}°`,
      boat: {
        visible: onBoat,
        fuelText: `${s.boat.fuel.toFixed(1)} L`, fuelPct: s.boat.fuel / 20 * 100,
        conditionText: `${Math.round(s.boat.condition)}%`, conditionPct: s.boat.condition,
        speedText: `${(Math.abs(this.boatCtrl.speed) * 1.94).toFixed(1)} kn`,
        throttleText: `${this.t('throttle')} ${Math.round(this.boatCtrl.throttle * 100)}%`,
        mooredText: s.boat.moored ? `${this.t('moored')}` : '',
        seated: s.player.seatedOnBoat !== false,
        seatText: this.t(s.player.seatedOnBoat !== false ? 'boat_stand' : 'boat_sit'),
        engineOn: !!s.boat.engineOn,
        engineText: s.boat.engineOn ? this.t('engine_running') : (s.boat.fuel > 0 ? this.t('engine_off') : this.t('engine_off_nofuel')),
        engineButtonText: this.t(s.boat.engineOn ? 'engine_stop_btn' : 'engine_pull_btn'),
      },
    });
    void sky;
  }

  _updatePrompt(tideH) {
    // fishing overrides the prompt
    if (this.fishing.state === 'bite') { this._setPrompt(null); return; }
    if (this.tie) { this._setPrompt(null); return; }
    const list = this._candidateList(tideH);
    this._currentCandidate = list[0] || null;
    if (!this._currentCandidate) { this._setPrompt(null); return; }
    const keyCap = document.body.classList.contains('touch') ? icon('hand') : 'E';
    this._setPrompt(`<span class="key">${keyCap}</span>${this._currentCandidate.prompt}`);
  }

  _setPrompt(html) {
    if (html === this.lastPrompt) return;
    this.lastPrompt = html;
    this.ui.setPrompt(html);
  }

  _updateDebug(tideH) {
    const s = this.state;
    const fp = this._focusPos();
    const depth = waterDepthAt(terrainHeight(fp.x, fp.z), s.timeMinutes);
    const readyTraps = s.traps.filter(t => trapReady(t.placedAtMinutes, s.timeMinutes)).length;
    this.ui.setDebug([
      `${this.t('debug')} • ${this.fpsEMA.toFixed(0)} FPS`,
      `pos ${fp.x.toFixed(1)}, ${fp.z.toFixed(1)} • ${this.t(locationNameKey(fp.x, fp.z))}`,
      `tide ${tideH.toFixed(2)}m (${tidePhaseAt(s.timeMinutes)}) → ${formatGameTime(nextTideTransitionAt(s.timeMinutes))}`,
      `depth ${depth.toFixed(1)}m • weather ${weatherAt(s.timeMinutes).type}`,
      `boat ${this.boatCtrl.speed.toFixed(1)}m/s fuel ${s.boat.fuel.toFixed(1)}L cond ${s.boat.condition.toFixed(0)}% moored=${s.boat.moored}`,
      `traps ${s.traps.length} (ready ${readyTraps}) • save=${this._saveSource || '?'} mode=${this.mode}`,
    ].join('\n'));
  }

  _loop = () => {
    requestAnimationFrame(this._loop);
    const now = performance.now();
    let dt = Math.min(0.05, (now - this.lastFrameTs) / 1000);
    if (dt <= 0) dt = 0.016;
    this.lastFrameTs = now;
    this.fpsEMA += ((1 / dt) - this.fpsEMA) * 0.05;
    this.tSec += dt;

    const s = this.state;
    const tideH = tideHeightAt(s.timeMinutes);
    const weatherType = weatherAt(s.timeMinutes).type;
    const wmod = WEATHER_MOD[weatherType];
    const sky = this._updateSky(tideH);

    if (this._cine) {
      this._cineFrame(dt, sky);
      this._renderFrame();
      return;
    }

    if (this.mode === 'menu') {
      // gentle cinematic backdrop orbit
      const a = this.tSec * 0.05;
      this.camera.position.set(Math.cos(a) * 52, 19 + Math.sin(this.tSec * 0.11) * 3, Math.sin(a) * 52 + 8);
      this.camera.lookAt(4, 2, 6);
      this.world.update(dt, tideH, 0.7, 0.15);
      this.boatCtrl.update(dt, { steer: 0 }, { tideHeight: tideH, weatherAmp: 0.7, tSec: this.tSec, cargoKg: 0, nightFactor: 0.15 }, s);
      this._renderFrame();
      return;
    }

    // cooking timing runs in real time even while its panel pauses the world
    if (this.cooking) {
      this.cooking.progress += dt / this.cooking.duration;
      if (this.ui.currentPanel === 'cook') this.ui.updateCookMarker(Math.min(1, this.cooking.progress));
      if (this.cooking.progress >= 1) this.finishCooking(1);
    }

    const paused = this._simPaused() || this._photoMode || !!this._cine;

    if (!paused) {
      // --- time & freshness ---
      const gameMinutesDelta = dt * this.settings.daySpeed; // 1 real sec ≈ 1 game min at ×1
      s.timeMinutes += gameMinutesDelta;
      applyFreshnessDecay(s, gameMinutesDelta / 60);
      if (weatherType !== this.lastWeather) {
        const first = this.lastWeather === null;
        this.lastWeather = weatherType;
        if (!first) this.toast(`${this.t('weather_' + weatherType)}`, 'info', 3000);
      }
      audio.setWind(Math.max(0, wmod.waveAmp - 0.6));
      audio.update(dt, sky.dayF > 0.4);

      // --- daily roll: jobs, craving, fiesta, clam respawn ---
      this._dailyTick();
      this._ambientClocks();
      this._updateDog(Math.min(dt, 0.05));
      this._pollGamepad();
      this._roundTick(Math.min(dt, 0.05));

      // --- tie progress ---
      if (this.tie) {
        this.tie.t += dt;
        const frac = Math.min(1, this.tie.t / this.tie.dur);
        this.ui.setTie(this.tie.mode === 'tie' ? this.t('tying') : this.t('untying'), frac);
        if (frac >= 1) this._finishTieWork();
      }

      // --- boat ---
      const onBoat = s.player.onBoat;
      const itemDb = Object.fromEntries(itemData.map(i => [i.id, i]));
      const boatInput = onBoat && !this.tie ? this._boatInput() : { throttleUp: false, throttleDown: false, steer: 0, centerThrottle: false };
      const bev = this.boatCtrl.update(dt, boatInput, {
        tideHeight: tideH, weatherAmp: wmod.waveAmp, tSec: this.tSec,
        cargoKg: containerWeightKg(s, 'boatCargo', itemDb), nightFactor: sky.nightF,
      }, s);
      if (bev.grounded && Math.abs(this.boatCtrl.speed) > 0.4) this._groundToast();
      if (bev.scraping) this._groundToast(true);
      if (bev.fuelEmpty && onBoat && !s.boat.moored) this.toast(this.t('no_fuel'), 'bad', 4000);
      audio.setEngine(onBoat ? this.boatCtrl.engineLevel(s) : 0, onBoat && !s.boat.moored && s.boat.fuel > 0 && !!s.boat.engineOn);
      if (bev.engineStarted) {
        this._pullingEngine = false;
        audio.blip(72, 0.22, 'sawtooth', 0.3);
        setTimeout(() => audio.blip(58, 0.25, 'sawtooth', 0.28), 110);
        setTimeout(() => audio.blip(96, 0.18, 'triangle', 0.2), 240);
        this.toast(this.t('engine_started'), 'good', 3000);
        this.saveGame(false);
      } else if (this._pullingEngine && !bev.pulling && !s.boat.engineOn) {
        this._pullingEngine = false;
      }
      this._raceTick(dt);

      // --- player ---
      const move = this._moveInput();
      let pres = { blockedDeep: false };
      if (!onBoat) {
        const airMax = s.toolsOwned.includes('tank') ? 42 : 16;
        const liveColliders = this._riding
          ? this.world.colliders.filter(c => c !== this.world.refs.tricycleCollider)
          : this.world.colliders;
        pres = this.playerCtrl.update(dt, { ...move, mag: this.tie ? 0 : move.mag }, { tideHeight: tideH, colliders: liveColliders, boat: null, dockDeck: this.world.refs.dockDeck, airMax });
        if (pres?.bumped && performance.now() - (this._bumpT || 0) > 280) { this._bumpT = performance.now(); audio.blip(115, 0.09, 'sine', 0.22); }
        if (pres.blockedDeep && move.mag > 0.2) this._deepToast();
        this._spearCd = Math.max(0, this._spearCd - dt);
        this._chumCd = Math.max(0, (this._chumCd || 0) - dt);
        this._updateSwimGear(pres);
        if (pres.airOut) this.toast(this.t('air_out'), 'bad', 3600);
        if (pres.diving && pres.airFrac < 0.3 && !this._airWarned) { this.toast(this.t('air_low'), 'bad', 2600); this._airWarned = true; }
        if (pres.airFrac > 0.7) this._airWarned = false;
        this.ui.setAir(pres.airFrac, pres.swimming || pres.diving);
        if (this._riding && this.world.refs.tricycle) {
          const tg = this.world.refs.tricycle;
          const pp2 = this.playerCtrl.group.position;
          const fx = Math.sin(this.playerCtrl.yaw), fz = Math.cos(this.playerCtrl.yaw);
          tg.position.set(pp2.x - fx * 0.38, pp2.y - 0.32, pp2.z - fz * 0.38);
          tg.rotation.y = this.playerCtrl.yaw;
          const tc = this.world.refs.tricycleCollider;
          if (tc) { tc.x = pp2.x; tc.z = pp2.z; }
        }
        if (this.fishing.active && this.fishing.method !== 'trolling' && move.mag > 0.35) this._cancelFishing(this.t('cast_cancelled'));
      } else {
        const bp = this.boatCtrl.group.position;
        pres = this.playerCtrl.update(dt, { x: 0, z: 0, mag: 0 }, { tideHeight: tideH, colliders: [], boat: { x: bp.x, z: bp.z, yaw: s.boat.yaw, groupY: bp.y, seated: s.player.seatedOnBoat !== false, pullPhase: this.boatCtrl?._pullPhase || 0 } });
        this.ui.setAir(1, false);
        this._updateSwimGear({ swimming: false, diving: false });
      }

      // --- fishing visuals/events ---
      this.world.refs.dolphinFollow = null;
      if (this.fishing.active) {
        const bp = this.fishing.bobber.position;
        if (this.fishing.method === 'trolling' && onBoat) {
          if (Math.abs(this.boatCtrl.speed) < 0.7) this._cancelFishing(this.isFil() ? 'Huminto ang bangka — nakansela ang trolling.' : 'Boat stopped — trolling cancelled.');
          else {
            const stern = this.boatCtrl.sternWorld(new THREE.Vector3());
            const fwd = this.boatCtrl.forwardVec(new THREE.Vector3());
            const target = stern.add(fwd.multiplyScalar(-2.5));
            this.fishing.setTarget(new THREE.Vector3(target.x, tideH, target.z));
            this.fishing.setTip(stern);
            this.world.refs.dolphinFollow = { x: bp.x, z: bp.z, yaw: s.boat.yaw };
          }
        } else if (onBoat) {
          const deck = this.boatCtrl.deckWorld(new THREE.Vector3());
          this.fishing.setTip(deck.add(new THREE.Vector3(0, 0.9, 0)));
          if (Math.abs(this.boatCtrl.speed) > 1.6 && this.fishing.state === 'waiting') this._cancelFishing(this.t('cast_cancelled'));
        } else {
          const pp = this.playerCtrl.group.position;
          const tip = new THREE.Vector3(pp.x, pp.y + 1.35, pp.z);
          const fwd = new THREE.Vector3(Math.sin(this.playerCtrl.yaw), 0, Math.cos(this.playerCtrl.yaw));
          tip.add(fwd.multiplyScalar(0.45));
          this.fishing.setTip(tip);
        }
        void bp;
        const ev = this.fishing.update(dt, { tideHeight: tideH, weatherAmp: wmod.waveAmp, tSec: this.tSec });
        if (ev === 'bite') this._onFishingBiteReady();
        else if (ev === 'escaped') this._cancelFishing(this.t('escaped'), 'bad');
        if (this.fishing.state === 'bite' && this.ui.el['fishing-ui']?.classList.contains('hidden') === false) {
          this.ui.updateReel(this.fishing.reelProgress);
        }
      }

      // --- world life ---
      this.world.update(dt, tideH, wmod.waveAmp, sky.nightF, weatherAt(s.timeMinutes).type, sky.hour);
      this.trapVisuals.sync(s.traps, tideH, this.tSec);
      this._updateNPCs(dt, sky.hour);

      // rain
      this.rain.visible = weatherType === 'rainy';
      if (this.rain.visible) {
        const arr = this.rain.geometry.attributes.position.array;
        const fp = this._focusPos();
        for (let i = 0; i < arr.length; i += 3) {
          arr[i + 1] -= dt * 16;
          arr[i] += dt * 2.2;
          if (arr[i + 1] < tideH) {
            arr[i + 1] = tideH + 22 + Math.random() * 6;
            arr[i] = fp.x + (Math.random() - 0.5) * 80;
            arr[i + 2] = fp.z + (Math.random() - 0.5) * 80;
          }
        }
        this.rain.geometry.attributes.position.needsUpdate = true;
      }

      // passive discoveries & visits
      this._passiveChecks(dt);
      this._updatePrompt(tideH);
      this._updateHUD(tideH, sky);

      // autosave
      this.autosaveTimer -= dt;
      if (this.autosaveTimer <= 0) { this.autosaveTimer = 110; this.saveGame(false); }

      // minimap + debug (throttled)
      this.minimapTimer -= dt;
      if (this.minimapTimer <= 0) {
        this.minimapTimer = 0.22;
        const cv = this.ui.el['minimap'];
        if (cv) {
          const vm = this._mapVM();
          vm.focus = { x: (vm.player.x + vm.boat.x) / 2, z: (vm.player.z + vm.boat.z) / 2 };
          if (s.player.onBoat) vm.focus = { x: vm.boat.x, z: vm.boat.z };
          this.ui.drawMap(cv, vm, false);
        }
      }
      if (this.settings.showDebug) {
        this.debugTimer -= dt;
        if (this.debugTimer <= 0) { this.debugTimer = 0.25; this._updateDebug(tideH); }
      }
    } else {
      this._updateHUD(tideH, sky);
    }

    // camera always follows (even when panels pause the sim, view stays alive)
    if (this._photoMode) this._updatePhotoCam(Math.min(dt, 0.05));
    const focus = (this._photoMode && this._photoCam) ? this._photoCam.focus : this._focusPos();
    const dist = this._photoMode ? this.cameraCtrl.dist : (s.player.onBoat ? Math.max(this.settings.graphics === 'low' ? 10 : 11, this.cameraCtrl.dist) : this.cameraCtrl.dist);
    this.cameraCtrl.update(Math.min(dt, 0.05), focus, {
      tideHeight: tideH, dist, reducedShake: this.settings.reducedShake,
      tSec: this.tSec, shakeAmp: wmod.waveAmp,
    });
    this._renderFrame();
  }

  _groundToast(scrape = false) {
    const now = performance.now();
    if (now - (this._groundToastAt || 0) < 5000) return;
    this._groundToastAt = now;
    this.toast(`${this.t('too_shallow')}${scrape ? ` ${this.t('boat_condition')} -${''}` : ''}`, scrape ? 'bad' : 'info', 3000);
  }
  _deepToast() {
    const now = performance.now();
    if (now - (this._deepToastAt || 0) < 6000) return;
    this._deepToastAt = now;
    this.toast(this._riding ? this.t('trike_deep') : (this.isFil() ? 'Masyadong malalim — lumangoy na lang (SPACE para sumisid).' : 'Too deep to stand — just swim (hold SPACE to dive).'), 'info', 3200);
  }

  _passiveChecks(dt) {
    const s = this.state;
    this._passiveTimer = (this._passiveTimer || 0) - dt;
    if (this._passiveTimer > 0) return;
    this._passiveTimer = 2.5;
    const fp = this._focusPos();
    // reached the rocky islet
    if (!s.flags.visitedIslet && Math.hypot(fp.x - ISLET_CENTER.x, fp.z - ISLET_CENTER.z) < 26) {
      s.flags.visitedIslet = true;
      addJournal(s, 'explore', this.t('visit_islet_journal'), this.t('visit_islet_journal'));
      this.toast(`${this.t('visit_islet_journal')}`, 'info', 5000);
    }
    // dolphin sighting discovery (observed, never caught)
    const dolphin = this.world.refs.dolphin;
    if (dolphin.group.visible && !s.discovered['dolpin']) {
      const dp = dolphin.group.position;
      if (Math.hypot(fp.x - dp.x, fp.z - dp.z) < 30) {
        this._discover(speciesById.get('dolpin'), 70);
        this.saveGame(false);
      }
    }
  }

  async quitToMenu() {
    await this.saveGame(true);
    this.mode = 'menu';
    this.ui.closePanel();
    this.ui.hideDialogue();
    this.ui.hideFishing();
    this._cancelFishing(null);
    if (this.cooking) { audio.sizzle(false); this.cooking = null; }
    this.ui.showHUD(false);
    this.ui.setObjective('');
    const loaded = await this.saveManager.load();
    this.hasSave = !!loaded;
    this.ui.showMenu(this.hasSave);
  }
}

export { waveHeightAt };
