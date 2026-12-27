// Realistic-ish fish models built from a lathed body profile with
// countershaded vertex colours (dark back, pale belly, lateral stripe),
// forked tail, dorsal/pectoral/anal fins and glossy eyes. The same body
// geometry (merged, one mesh) is reused for the swimming schools.
// Crabs, squid, pufferfish and lionfish get their own silhouettes.
// Model convention: head at +X, tail at -X, up is +Y. Length ~1 unit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function mulberry(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const FISH_SPECS = {
  bangus:            { back: '#6d97a8', belly: '#eef2ec', stripe: '#b9cdd2' },
  galunggong:        { back: '#5b84a0', belly: '#e6ecec', stripe: '#cbbd6d', depth: 0.95 },
  tamban:            { back: '#93a8ad', belly: '#f2f4f0', stripe: '#c4d2d2', depth: 0.9 },
  dilis:             { back: '#8fae9d', belly: '#eef2ea', stripe: '#cfe0d2', depth: 0.8 },
  bisugo:            { back: '#c48a76', belly: '#efd9cf' },
  alumahan:          { back: '#4a6f8a', belly: '#dfe8ea', stripe: '#9fb8c4' },
  sapsap:            { back: '#a8ad97', belly: '#e8ead9', stripe: '#c9cdb4', depth: 1.5, chunk: 0.62 },
  'dalagang-bukid':  { back: '#b89a4e', belly: '#efe3bd', stripe: '#8a6f35' },
  'maya-maya':       { back: '#b45a48', belly: '#eec9bb', depth: 1.12 },
  'lapu-lapu':       { back: '#8a6a4a', belly: '#d9c3a2', depth: 1.05, chunk: 1.3 },
  talakitok:         { back: '#66727c', belly: '#e2e6e4', depth: 1.05 },
  tulingan:          { back: '#466b84', belly: '#d8e2e6', stripe: '#7d9db0' },
  tambakol:          { back: '#3c5f7a', belly: '#d4dee2', stripe: '#6d8fa8', chunk: 1.1 },
  stonefish:         { back: '#776a58', belly: '#a3947e', depth: 1.25, chunk: 1.55 },
  lionfish:          { back: '#b5533c', belly: '#e8d9c8', stripe: '#8a4636', depth: 1.15 },
  puffer:            { back: '#b3a877', belly: '#e3dcbd' },
  alimango:          { back: '#6d7a52', belly: '#8a9a68' },
  pusit:             { back: '#c9a3a8', belly: '#e6ccd2' },
  dangit:            { back: '#8f8552', belly: '#e8e2c8', stripe: '#6f6a45', depth: 1.1 },
  kitang:            { back: '#a3945e', belly: '#ece2bc', depth: 1.3, chunk: 0.8 },
  apahap:            { back: '#5f7f78', belly: '#e3ece8', stripe: '#9fb8ae', chunk: 1.15 },
  malasugi:          { back: '#33507e', belly: '#dfe8f0', stripe: '#7d9cc4', depth: 0.85, chunk: 1.3 },
  pusit:             { back: '#cf93ad', belly: '#e8c4d4', stripe: '#a86a86', depth: 0.5, chunk: 0.7 },
};
function specFor(id, fallbackColor) {
  return FISH_SPECS[id] || { back: fallbackColor || '#7d9db0', belly: '#e8ece7' };
}

function paintBody(geo, spec) {
  geo.computeVertexNormals();
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const back = new THREE.Color(spec.back), belly = new THREE.Color(spec.belly);
  const stripe = spec.stripe ? new THREE.Color(spec.stripe) : null;
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = nor.getY(i);
    c.copy(belly).lerp(back, smooth(-0.35, 0.75, ny));
    if (stripe) c.lerp(stripe, (1 - Math.min(1, Math.abs(ny) / 0.4)) * 0.5);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}
function paintSolid(geo, color) {
  const n = geo.attributes.position.count;
  const c = new THREE.Color(color);
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

const bodyGeoCache = new Map();
function bodyGeometry(spec) {
  const key = JSON.stringify(spec);
  if (bodyGeoCache.has(key)) return bodyGeoCache.get(key);
  const pts = [ // [radius, along] head at +Y end, tail peduncle at -Y
    [0.001, 0.48], [0.055, 0.42], [0.10, 0.30], [0.122, 0.12], [0.115, -0.05],
    [0.085, -0.22], [0.05, -0.34], [0.026, -0.43], [0.001, -0.48],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 16);
  geo.scale(spec.depth || 1, 1, 0.55 * (spec.chunk || 1)); // height vs thickness
  geo.rotateZ(-Math.PI / 2); // length onto X, head +X
  paintBody(geo, spec);
  bodyGeoCache.set(key, geo);
  return geo;
}
function tailGeometry(spec) {
  const parts = [];
  for (const s of [-1, 1]) { // forked tail: two flattened triangles
    const cone = new THREE.ConeGeometry(0.13, 0.34, 6);
    cone.scale(1, 1, 0.22);
    cone.translate(0, 0.17, 0); // pivot at base
    const m = new THREE.Matrix4().makeRotationZ(Math.PI / 2 + s * 0.45);
    m.setPosition(-0.44, s * 0.02, 0);
    cone.applyMatrix4(m);
    parts.push(paintSolid(cone, spec.back));
  }
  return parts;
}
function dorsalGeometry(spec) {
  const cone = new THREE.ConeGeometry(0.09, 0.26, 6);
  cone.scale(1.6, 1, 0.2);
  cone.translate(0.02, 0.16, 0);
  return paintSolid(cone, spec.back);
}
let schoolGeoCache = new Map();
export function schoolFishGeometry(spec) {
  const key = JSON.stringify(spec);
  if (!schoolGeoCache.has(key)) {
    const merged = mergeGeometries([bodyGeometry(spec), ...tailGeometry(spec), dorsalGeometry(spec)]);
    schoolGeoCache.set(key, merged);
  }
  return schoolGeoCache.get(key);
}
const fishMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.5, envMapIntensity: 1.25 });
const finMatCache = new Map();
function finMat(color) {
  if (!finMatCache.has(color)) finMatCache.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide, envMapIntensity: 1.1 }));
  return finMatCache.get(color);
}
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/** A single realistic fish (group), head +X. Unit length ~1 before scaling. */
export function makeFishMesh(speciesId, fallbackColor = null) {
  const spec = specFor(speciesId, fallbackColor);
  const g = new THREE.Group();
  if (speciesId === 'alimango') return makeCrab(g, spec);
  if (speciesId === 'pusit') return makeSquid(g, spec);
  if (speciesId === 'puffer') return makePuffer(g, spec);
  const body = mesh(schoolFishGeometry(spec), fishMat);
  g.add(body);
  const fm = finMat(spec.back);
  // pectoral fins
  for (const s of [-1, 1]) {
    const pf = mesh(new THREE.ConeGeometry(0.045, 0.17, 6), fm, 0.2, -0.05, s * 0.07);
    pf.scale.z = 0.3; pf.rotation.set(s * 0.55, 0, Math.PI / 2 + 0.55); // blade swept back against the flank
    g.add(pf);
  }
  // anal fin
  const af = mesh(new THREE.ConeGeometry(0.06, 0.18, 6), fm, -0.24, -0.13, 0);
  af.scale.z = 0.3; af.rotation.z = 2.6;
  g.add(af);
  // eyes
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#181008', roughness: 0.25, metalness: 0.1 });
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.SphereGeometry(0.027, 10, 8), eyeMat, 0.33, 0.035, s * 0.052));
    g.add(mesh(new THREE.SphereGeometry(0.009, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 0.345, 0.05, s * 0.072));
  }
  if (speciesId === 'lionfish') { // venomous dorsal spines fanned along the back
    const spineMat = finMat('#caa27e');
    for (let i = 0; i < 7; i++) {
      const sp = mesh(new THREE.ConeGeometry(0.012, 0.2, 5), spineMat, 0.22 - i * 0.07, 0.16, 0);
      sp.rotation.z = -0.35 - i * 0.06;
      g.add(sp);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const sp = mesh(new THREE.ConeGeometry(0.011, 0.16, 5), spineMat, 0.24 - i * 0.06, 0.06, s * 0.09);
      sp.rotation.set(s * 0.9, 0, -0.3);
      g.add(sp);
    }
  }
  if (speciesId === 'stonefish') { // warty bumps + short spines
    const bumpMat = finMat('#8a7a64');
    const rng = mulberry(5);
    for (let i = 0; i < 14; i++) {
      const bx = -0.3 + rng() * 0.6;
      g.add(mesh(new THREE.SphereGeometry(0.02 + rng() * 0.018, 6, 5), bumpMat, bx, 0.12 + rng() * 0.03, (rng() - 0.5) * 0.08));
    }
  }
  return g;
}

function makeCrab(g, spec) {
  const shellMat = new THREE.MeshStandardMaterial({ color: spec.back, roughness: 0.55, metalness: 0.15, envMapIntensity: 1.1 });
  const darkMat = finMat('#55663e');
  const body = mesh(new THREE.SphereGeometry(0.17, 14, 10), shellMat);
  body.scale.set(1.35, 0.42, 1.05); body.position.y = 0.02;
  g.add(body);
  for (const s of [-1, 1]) { // claws (alimango pincers) at the front corners
    const claw = mesh(new THREE.SphereGeometry(0.075, 10, 8), shellMat, 0.2, 0.0, s * 0.17);
    claw.scale.set(1.25, 0.75, 0.85); claw.rotation.y = -s * 0.5;
    g.add(claw);
    const pincer = mesh(new THREE.ConeGeometry(0.04, 0.14, 7), finMat('#c97e4a'), 0.29, 0.01, s * 0.19);
    pincer.scale.z = 0.55; pincer.rotation.set(0, 0, -1.9); pincer.rotation.y = -s * 0.4;
    g.add(pincer);
    for (let i = 0; i < 3; i++) { // walking legs
      const leg = mesh(new THREE.CylinderGeometry(0.014, 0.008, 0.3, 6), darkMat, -0.05 - i * 0.09, -0.05, s * 0.2);
      leg.rotation.set(s * 1.15, 0, 0.5 - i * 0.25);
      g.add(leg);
    }
    // eye stalks
    const stalk = mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.09, 6), darkMat, 0.19, 0.09, s * 0.05);
    stalk.rotation.z = -0.4; g.add(stalk);
    g.add(mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshStandardMaterial({ color: '#181008', roughness: 0.3 }), 0.215, 0.135, s * 0.055));
  }
  return g;
}

function makeSquid(g, spec) {
  const mat = new THREE.MeshStandardMaterial({ color: spec.back, roughness: 0.32, metalness: 0.3, transparent: true, opacity: 0.92, envMapIntensity: 1.3 });
  const mantle = mesh(new THREE.SphereGeometry(0.15, 14, 12), mat, -0.12, 0, 0);
  mantle.scale.set(2.1, 0.85, 0.85); mantle.rotation.z = 0.06;
  g.add(mantle);
  const head = mesh(new THREE.SphereGeometry(0.105, 12, 9), mat, 0.2, 0, 0);
  head.scale.set(0.9, 0.95, 0.95);
  g.add(head);
  for (const s of [-1, 1]) { // fins at the mantle tip
    const fin = mesh(new THREE.ConeGeometry(0.09, 0.22, 6), mat, -0.42, 0, s * 0.05);
    fin.scale.z = 0.25; fin.rotation.set(s * 0.5, 0, 1.2);
    g.add(fin);
    g.add(mesh(new THREE.SphereGeometry(0.026, 10, 8), new THREE.MeshStandardMaterial({ color: '#181008', roughness: 0.25 }), 0.24, 0.03, s * 0.085));
  }
  const tentMat = finMat('#d9b3ba');
  for (let i = 0; i < 7; i++) { // trailing tentacles from the head (+X end... arms point forward-down)
    const a = (i / 7) * Math.PI * 2;
    const t = mesh(new THREE.ConeGeometry(0.016, 0.42, 5), tentMat, 0.34, Math.cos(a) * 0.05, Math.sin(a) * 0.05);
    t.rotation.z = -Math.PI / 2 + (i % 2 ? 0.18 : -0.12); // tip pointing forward, away from head
    t.rotation.x = Math.sin(a) * 0.25;
    g.add(t);
  }
  return g;
}

function makePuffer(g, spec) {
  const bodyMat = new THREE.MeshStandardMaterial({ color: spec.back, roughness: 0.7, metalness: 0.05 });
  const body = mesh(new THREE.SphereGeometry(0.17, 16, 12), bodyMat);
  body.scale.set(1.15, 0.95, 0.95);
  g.add(body);
  const belly = mesh(new THREE.SphereGeometry(0.155, 14, 10), finMat(spec.belly), 0.01, -0.035, 0);
  belly.scale.set(1.1, 0.9, 0.9);
  g.add(belly);
  const spineMat = finMat('#8a7f52');
  const rng = mulberry(11);
  for (let i = 0; i < 16; i++) { // short spines over the back
    const th = rng() * Math.PI * 2, ph = rng() * 1.1;
    const sx = Math.sin(ph) * Math.cos(th) * 0.17, sy = Math.cos(ph) * 0.16 + 0.02, sz = Math.sin(ph) * Math.sin(th) * 0.16;
    const sp = mesh(new THREE.ConeGeometry(0.014, 0.055, 5), spineMat, sx, sy, sz);
    sp.lookAt(new THREE.Vector3(sx * 2, sy * 2 + 0.02, sz * 2));
    sp.rotateX(Math.PI / 2);
    g.add(sp);
  }
  const beak = mesh(new THREE.ConeGeometry(0.045, 0.09, 8), finMat('#6d6238'), 0.2, -0.01, 0);
  beak.rotation.z = -Math.PI / 2; beak.scale.z = 0.8;
  g.add(beak);
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.SphereGeometry(0.032, 10, 8), new THREE.MeshStandardMaterial({ color: '#181008', roughness: 0.25 }), 0.13, 0.06, s * 0.13));
    const pf = mesh(new THREE.ConeGeometry(0.05, 0.16, 6), finMat(spec.back), 0.05, -0.06, s * 0.17);
    pf.scale.z = 0.3; pf.rotation.set(s * 1.1, 0, 0.4);
    g.add(pf);
  }
  const tail = mesh(new THREE.ConeGeometry(0.1, 0.2, 7), finMat(spec.back), -0.22, 0, 0);
  tail.scale.z = 0.3; tail.rotation.z = Math.PI / 2;
  g.add(tail);
  return g;
}

/** Trophy scale for a caught fish: readable at arm's length, true to size class. */
export function catchScale(speciesId, sizeKg) {
  if (speciesId === 'alimango') return 0.9 + Math.min(0.5, sizeKg * 0.3);
  if (speciesId === 'pusit') return 0.85 + Math.min(0.5, sizeKg * 0.4);
  return Math.max(0.34, Math.min(1.45, 0.3 + sizeKg * 0.3));
}
