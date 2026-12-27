import '../style.css';
import { Game } from './game.js';
import { icon } from './ui/icons.js';

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

async function boot() {
  const app = document.getElementById('app');
  if (!webglAvailable()) {
    app.innerHTML = `<div class="screen">
      <div class="spinner-boat">${icon('boat')}</div>
      <h1 class="game-logo">ISLA<small>BUHAY SA DAGAT</small></h1>
      <p class="tagline">WebGL is unavailable on this device/browser, so the 3D world cannot start.<br>
      Hindi available ang WebGL sa device/browser na ito. Subukan ang modernong browser na may hardware acceleration.</p>
    </div>`;
    return;
  }
  const game = new Game();
  window.__islaGame = game; // handy for debugging in devtools
  try {
    await game.init();
  } catch (err) {
    console.error('[ISLA] startup failed', err);
    app.innerHTML = `<div class="screen">
      <div class="spinner-boat">${icon('boat')}</div>
      <h1 class="game-logo">ISLA<small>BUHAY SA DAGAT</small></h1>
      <p class="tagline">Something failed to load (${String(err?.message || err)}).<br>Please reload the page. If it keeps failing, try a modern browser.<br>
      Mangyaring i-reload. Subukan ang modernong browser.</p>
    </div>`;
  }
}

boot();
