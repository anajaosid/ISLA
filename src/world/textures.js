// Procedural canvas textures: ground grain, wood planks and plaster.
// All painted with a seeded RNG so the world looks the same every load.
// Colours are kept near-white/desaturated so material.color tints them.
import * as THREE from 'three';

function mulberry(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function makeTex(w, h, draw, repeat = 1) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  return tex;
}

let _ground = null;
/** Mottled near-white grain tiled over the terrain (multiplies vertex colours). */
export function groundDetailTexture() {
  if (_ground) return _ground;
  const rng = mulberry(777);
  _ground = makeTex(512, 512, (g, w, h) => {
    g.fillStyle = '#f2efe8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 520; i++) { // soft blotches
      const x = rng() * w, y = rng() * h, r = 14 + rng() * 46;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = rng() > 0.5;
      grad.addColorStop(0, dark ? 'rgba(150,145,130,0.20)' : 'rgba(255,255,252,0.22)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    for (let i = 0; i < 5200; i++) { // grain speckle
      g.fillStyle = rng() > 0.5 ? 'rgba(120,115,100,0.16)' : 'rgba(255,255,255,0.18)';
      g.fillRect(rng() * w, rng() * h, 1.6, 1.6);
    }
  }, 70);
  return _ground;
}

let _wood = null;
/** Light desaturated planks with grain streaks and knots (tinted by material colour). */
export function woodTexture() {
  if (_wood) return _wood;
  const rng = mulberry(4242);
  _wood = makeTex(512, 256, (g, w, h) => {
    g.fillStyle = '#e3dccf'; g.fillRect(0, 0, w, h);
    const rows = 5, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      g.fillStyle = `rgba(${140 + rng() * 30 | 0},${125 + rng() * 25 | 0},${100 + rng() * 20 | 0},0.20)`;
      g.fillRect(0, y0, w, rh);
      for (let i = 0; i < 26; i++) { // grain streaks
        const gy = y0 + rng() * rh;
        g.strokeStyle = `rgba(110,95,70,${0.10 + rng() * 0.16})`;
        g.lineWidth = 1 + rng() * 1.6;
        g.beginPath(); g.moveTo(-10, gy);
        for (let x = 0; x <= w; x += 64) g.lineTo(x, gy + Math.sin(x * 0.02 + i) * 2.5 + (rng() - 0.5) * 2);
        g.stroke();
      }
      if (rng() > 0.45) { // knot
        const kx = rng() * w, ky = y0 + rh * (0.3 + rng() * 0.4);
        g.strokeStyle = 'rgba(105,88,60,0.5)'; g.lineWidth = 1.6;
        for (const kr of [3, 6, 10]) { g.beginPath(); g.ellipse(kx, ky, kr * 1.5, kr, 0.3, 0, 7); g.stroke(); }
      }
      g.fillStyle = 'rgba(80,66,44,0.85)'; g.fillRect(0, y0 + rh - 2, w, 2); // plank seam
      g.fillStyle = 'rgba(255,250,238,0.35)'; g.fillRect(0, y0 + rh - 4, w, 2); // top highlight
    }
  }, 2);
  return _wood;
}

let _plaster = null;
/** Subtle warm plaster mottling for house walls. */
export function plasterTexture() {
  if (_plaster) return _plaster;
  const rng = mulberry(99);
  _plaster = makeTex(256, 256, (g, w, h) => {
    g.fillStyle = '#f6f1e6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = rng() * w, y = rng() * h, r = 8 + rng() * 30;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, rng() > 0.5 ? 'rgba(170,155,130,0.13)' : 'rgba(255,255,255,0.16)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = 'rgba(140,125,100,0.12)';
      g.fillRect(rng() * w, rng() * h, 1.4, 1.4);
    }
  }, 2);
  return _plaster;
}

let _plank = null;
/** Painted hull strakes: horizontal planks with seam shadows (near-white, tinted by material colour). */
export function plankTexture() {
  if (_plank) return _plank;
  const rng = mulberry(31337);
  _plank = makeTex(512, 512, (g, w, h) => {
    g.fillStyle = '#eae4d8'; g.fillRect(0, 0, w, h);
    const rows = 7, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      g.fillStyle = `rgba(${150 + rng() * 40 | 0},${135 + rng() * 30 | 0},${110 + rng() * 25 | 0},0.16)`;
      g.fillRect(0, y0, w, rh);
      for (let i = 0; i < 18; i++) { // grain streaks along the strake
        const gy = y0 + rng() * rh;
        g.strokeStyle = `rgba(105,90,65,${0.08 + rng() * 0.14})`;
        g.lineWidth = 1 + rng() * 1.5;
        g.beginPath(); g.moveTo(-10, gy);
        for (let x = 0; x <= w; x += 64) g.lineTo(x, gy + Math.sin(x * 0.015 + i * 1.7) * 2);
        g.stroke();
      }
      // butt joints: short vertical seams at staggered x positions
      const jx = ((r * 197) % 380) + 40 + rng() * 40;
      g.fillStyle = 'rgba(70,58,40,0.55)'; g.fillRect(jx, y0, 2, rh);
      g.fillStyle = 'rgba(60,48,32,0.9)'; g.fillRect(0, y0 + rh - 3, w, 3); // seam shadow
      g.fillStyle = 'rgba(255,252,240,0.4)'; g.fillRect(0, y0, w, 2);      // top edge light
      for (const nx of [26, w - 26]) { // nail heads
        g.fillStyle = 'rgba(52,44,34,0.8)';
        g.beginPath(); g.arc(nx, y0 + rh * 0.35, 2.2, 0, 7); g.fill();
        g.beginPath(); g.arc(nx, y0 + rh * 0.7, 2.2, 0, 7); g.fill();
      }
    }
  }, 1);
  _plank.repeat.set(3, 1);
  return _plank;
}

let _net = null;
/** Fishing-net alpha texture: knotted diamond mesh on transparency (for drying racks). */
export function netTexture() {
  if (_net) return _net;
  const rng = mulberry(555);
  _net = makeTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(214,202,168,0.92)';
    g.lineWidth = 2;
    const step = 22;
    for (let x = -h; x < w + h; x += step) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke();
      g.beginPath(); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke();
    }
    for (let i = 0; i < 60; i++) { // knots + worn shading
      g.fillStyle = 'rgba(120,105,75,0.5)';
      g.beginPath(); g.arc(rng() * w, rng() * h, 1.8, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(150,132,95,1)'; g.lineWidth = 7; // heavy selvedge ropes
    g.strokeRect(0, 0, w, h);
  }, 1);
  _net.repeat.set(3, 2);
  return _net;
}

let _cloud = null;
/** Soft painted cloud sprite (Cast n Chill-style cumulus masses): overlapping
 *  radial puffs with a dissolved base, tinted per-frame by the sky grade.
 *  White with alpha only — SpriteMaterial colour does the dawn/night work. */
export function cloudTexture() {
  if (_cloud) return _cloud;
  const rng = mulberry(90210);
  _cloud = makeTex(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const puff = (cx, cy, r, a, tint) => {
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, `rgba(${tint},${a + 0.12})`);
      grad.addColorStop(0.55, `rgba(${tint},${a})`);
      grad.addColorStop(1, `rgba(${tint},0)`);
      g.fillStyle = grad;
      g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    };
    for (let i = 0; i < 30; i++) { // bright main mass, domed top
      const cx = w * 0.08 + rng() * w * 0.84;
      const cy = h * 0.44 + (rng() - 0.5) * h * 0.26 - Math.sin((cx / w) * Math.PI) * h * 0.1;
      puff(cx, cy, 26 + rng() * 58, 0.1 + rng() * 0.12, '255,255,255');
    }
    for (let i = 0; i < 16; i++) { // cooler shaded underside puffs
      const cx = w * 0.12 + rng() * w * 0.76;
      const cy = h * 0.55 + (rng() - 0.5) * h * 0.16;
      puff(cx, cy, 22 + rng() * 44, 0.05 + rng() * 0.08, '214,224,238');
    }
    // dissolve the base so clouds hang like painted mist banks, not balls
    const fade = g.createLinearGradient(0, h * 0.55, 0, h);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = fade; g.fillRect(0, h * 0.55, w, h * 0.45);
    g.globalCompositeOperation = 'source-over';
  }, 1);
  _cloud.wrapS = _cloud.wrapT = THREE.ClampToEdgeWrapping;
  _cloud.repeat.set(1, 1);
  return _cloud;
}
