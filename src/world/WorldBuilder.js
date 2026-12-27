import * as THREE from 'three';
import { terrainHeight, MUDFLAT_CENTER, REEF_CENTER, ISLET_CENTER, MANGROVE_CENTER, RIVER_POINTS } from './Terrain.js';
import { makePerson } from './People.js';
import { groundDetailTexture, woodTexture, plasterTexture, plankTexture, netTexture, cloudTexture } from './textures.js';
import { makeFishMesh, schoolFishGeometry, FISH_SPECS } from './FishVisuals.js';

function mulberry(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rng = mulberry(20261226);
const matCache = new Map();
function C(color, rough = 0.9) {
  const k = color + '/' + rough;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 }));
  return matCache.get(k);
}
function box(parent, w, h, d, color, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), C(color));
  m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
function cyl(parent, r1, r2, h, color, x, y, z, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), C(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
export function signTexture(text, bg = '#7a4a26', fg = '#ffe9c4', sub = '') {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = sub ? 192 : 128;
  const g = cv.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
  g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(10, 10, cv.width - 20, cv.height - 20);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 54px Georgia, serif';
  g.fillText(text, cv.width / 2, sub ? 70 : cv.height / 2);
  if (sub) { g.font = '34px Georgia, serif'; g.fillText(sub, cv.width / 2, 138); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}
function sign(parent, text, w, h, x, y, z, ry, bg, fg, sub) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: signTexture(text, bg, fg, sub), roughness: 0.85 }));
  m.position.set(x, y, z); m.rotation.y = ry; parent.add(m); return m;
}
function labelSprite(text) {
  const cv = document.createElement('canvas'); cv.width = 384; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(74,56,38,0.68)';
  g.beginPath(); g.roundRect(14, 24, 356, 48, 16); g.fill();
  g.strokeStyle = 'rgba(255,240,200,0.55)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#fff6df'; g.font = 'bold 34px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 192, 50);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(1.38, 0.35, 1); sp.position.y = 2.02;
  return sp;
}

export function waveHeightAt(x, z, tSec, amp = 1) {
  const a = 0.085 * amp;
  return Math.sin(x * 0.075 + tSec * 1.25) * a + Math.sin(z * 0.058 - tSec * 0.9) * a * 0.75 + Math.sin((x + z) * 0.04 + tSec * 0.55) * a * 0.6;
}

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z) {
  return 0.55 * smoothNoise(x, z) + 0.3 * smoothNoise(x * 2.13 + 7.3, z * 2.13 - 3.1) + 0.15 * smoothNoise(x * 4.41 - 11.7, z * 4.41 + 5.9);
}
const clamp01 = v => Math.max(0, Math.min(1, v));

function buildTerrain(scene, graphics) {
  const seg = graphics === 'low' ? 96 : graphics === 'high' ? 176 : 128;
  const size = 520;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color('#74b45e'), cGrassLush = new THREE.Color('#4c8f46'), cGrassDry = new THREE.Color('#b3bd7d');
  const cSand = new THREE.Color('#f0d9a3'), cWetSand = new THREE.Color('#cfa877');
  const cMud = new THREE.Color('#a3805c'), cMudDark = new THREE.Color('#7d6444');
  const cSeaFloor = new THREE.Color('#6f9a72'), cDeep = new THREE.Color('#38687c');
  const cRock = new THREE.Color('#9a8b7a'), cRockDark = new THREE.Color('#71665a'), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const dFlat = Math.hypot((x - MUDFLAT_CENTER.x) / 30, (z - MUDFLAT_CENTER.z) / 20);
    const dReef = Math.hypot(x - REEF_CENTER.x, z - REEF_CENTER.z);
    const dIslet = Math.hypot(x - ISLET_CENTER.x, z - ISLET_CENTER.z);
    const e = 1.35;
    const slope = Math.hypot(
      (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e),
      (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e));
    const n = fbm(x * 0.055, z * 0.055);
    const patch = fbm(x * 0.11 + 31.7, z * 0.11 - 17.3);
    const grain = hash2(x * 2.7, z * 2.7);
    if (h > 1.35) {
      tmp.copy(cGrass).lerp(cGrassDry, clamp01((n - 0.58) * 1.4) * 0.55).lerp(cGrassLush, clamp01((n - 0.42) * 1.5) * 0.45);
    } else if (h > 0.55) {
      tmp.copy(cGrassDry).lerp(cSand, 1 - (h - 0.55) / 0.8).lerp(cGrass, n * 0.22);
    } else if (h > -0.25) {
      if (dFlat < 1.3) tmp.copy(cMud).lerp(cMudDark, patch * 0.6);
      else tmp.copy(cSand).lerp(cWetSand, clamp01((0.3 - h) / 0.55) * 0.45 + patch * 0.12);
    } else if (h > -2.2) {
      tmp.copy(cSand).lerp(dReef < 32 ? cSeaFloor : cMud, dFlat < 1.3 ? 0.8 : 0.35);
      if (dReef < 32) tmp.lerp(cSeaFloor, patch * 0.3);
      if (dFlat < 1.3) tmp.lerp(cMudDark, patch * 0.35);
    } else {
      tmp.copy(cSeaFloor).lerp(cDeep, Math.min(1, (-h - 2.2) / 4)).lerp(cDeep, patch * 0.12);
    }
    // steep ground and the rocky islet read as exposed stone
    const rockAmt = Math.max(clamp01((slope - 0.5) / 0.75) * 0.8, dIslet < 26 ? 0.15 + 0.5 * (1 - dIslet / 26) : 0);
    if (rockAmt > 0.01) tmp.lerp(slope > 0.9 ? cRockDark : cRock, rockAmt);
    // damp band near the mean waterline
    if (h < 0.45 && h > -1.1) tmp.lerp(cWetSand, clamp01((0.45 - h) / 1.1) * 0.34 * (1 - rockAmt));
    const jitter = 0.93 + grain * 0.12 + (n - 0.5) * 0.06;
    colors[i * 3] = tmp.r * jitter; colors[i * 3 + 1] = tmp.g * jitter; colors[i * 3 + 2] = tmp.b * jitter;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const detailTex = groundDetailTexture();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTex, bumpMap: detailTex, bumpScale: 0.4, roughness: 1, metalness: 0 }));
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function buildSkyDome(scene) {
  const uniforms = {
    uTopColor: { value: new THREE.Color('#2f7fc0') },
    uHorizonColor: { value: new THREE.Color('#cfe9e4') },
    uBottomColor: { value: new THREE.Color('#7fb4bf') },
    uSunDirection: { value: new THREE.Vector3(0.5, 0.75, 0.4).normalize() },
    uSunColor: { value: new THREE.Color('#fff1cf') },
    uSunIntensity: { value: 1.0 },
    uNight: { value: 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform float uSunIntensity;
      uniform float uNight;
      varying vec3 vDir;
      float hash3(vec3 p) {
        return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.55));
        col = mix(col, uBottomColor, pow(clamp(-h, 0.0, 1.0), 0.65) * 0.75);
        float sunDot = max(dot(d, normalize(uSunDirection)), 0.0);
        col += uSunColor * (pow(sunDot, 260.0) * 2.1 + pow(sunDot, 36.0) * 0.4 + pow(sunDot, 6.0) * 0.22) * uSunIntensity;
        vec3 cell = floor(d * 170.0);
        float star = step(0.9975, hash3(cell)) * uNight * smoothstep(0.04, 0.3, h);
        col += vec3(0.75, 0.85, 1.0) * star * 0.8;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(850, 28, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  scene.add(mesh);
  return { mesh, mat, uniforms };
}

function buildWater(scene, graphics) {
  const seg = graphics === 'low' ? 44 : graphics === 'high' ? 110 : 72;
  const geo = new THREE.PlaneGeometry(760, 760, seg, seg);
  geo.rotateX(-Math.PI / 2);
  // seabed height per vertex → the shader tints shallows turquoise and
  // laps foam where the surface meets the shore, at the live tide line
  const posA = geo.attributes.position;
  const floors = new Float32Array(posA.count);
  for (let i = 0; i < posA.count; i++) floors[i] = terrainHeight(posA.getX(i), posA.getZ(i));
  geo.setAttribute('aFloor', new THREE.BufferAttribute(floors, 1));
  const uniforms = {
    uTime: { value: 0 },
    uWaveAmp: { value: 0.55 },
    uDeepColor: { value: new THREE.Color('#0b4f68') },
    uShallowColor: { value: new THREE.Color('#57b7ad') },
    uSkyColor: { value: new THREE.Color('#bfe6ef') },
    uSunDirection: { value: new THREE.Vector3(0.5, 0.75, 0.4).normalize() },
    uSunColor: { value: new THREE.Color('#fff1cf') },
    uFoamColor: { value: new THREE.Color('#eafcff') },
    uFogColor: { value: new THREE.Color('#a8cfd8') },
    uFogDensity: { value: 0.0055 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: true,
    vertexShader: `
      attribute float aFloor;
      varying vec3 vWorldPos;
      varying float vFloor;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vFloor = aFloor;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uWaveAmp;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uFoamColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying float vFloor;
      float hash21(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
                   mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float wheight(vec2 p) {
        float t = uTime;
        return sin(p.x * 0.32 + t * 1.35) * 0.45
             + sin(p.y * 0.27 - t * 1.05) * 0.35
             + sin((p.x + p.y) * 0.16 + t * 0.7) * 0.3
             + sin(length(p * 0.08) - t * 0.8) * 0.2
             + sin(p.x * 1.3 + t * 2.2) * 0.12
             + sin(p.y * 1.1 - t * 1.8) * 0.1;
      }
      void main() {
        vec3 wp = vWorldPos;
        float depth = clamp(wp.y - vFloor, 0.0, 14.0);
        vec2 p = wp.xz;
        float e = 0.45;
        float hx = wheight(p + vec2(e, 0.0)) - wheight(p - vec2(e, 0.0));
        float hz = wheight(p + vec2(0.0, e)) - wheight(p - vec2(0.0, e));
        float strength = 0.4 * clamp(uWaveAmp, 0.4, 1.6);
        vec3 n = normalize(vec3(-hx * strength, 1.0, -hz * strength));
        // scrolling value-noise detail: broad swell chop + fine sparkle grain,
        // the fine layer fades with distance so the far sea stays smooth
        float camDist0 = length(cameraPosition - wp);
        float distFade = exp(-camDist0 * 0.014);
        float ampN = clamp(uWaveAmp, 0.4, 1.6);
        float gn1 = vnoise(p * 0.33 + vec2(uTime * 0.34, uTime * 0.21));
        float gn2 = vnoise(p * 0.33 - vec2(uTime * 0.26, -uTime * 0.3) + 7.3);
        float gn3 = vnoise(p * 1.45 + vec2(-uTime * 0.85, uTime * 0.62));
        float gn4 = vnoise(p * 1.45 + vec2(uTime * 0.55, -uTime * 0.78) + 3.1);
        n.xz += vec2(gn1 - 0.5, gn2 - 0.5) * 0.36 * ampN;
        n.xz += vec2(gn3 - 0.5, gn4 - 0.5) * 0.2 * distFade * ampN;
        float gn0a = vnoise(p * 0.09 + vec2(uTime * 0.07, uTime * 0.045));
        float gn0b = vnoise(p * 0.07 - vec2(uTime * 0.05, -uTime * 0.06) + 4.7);
        n.xz += vec2(gn0a - 0.5, gn0b - 0.5) * 0.3 * ampN;
        n = normalize(n);
        vec3 viewDir = normalize(cameraPosition - wp);
        vec3 sunDir = normalize(uSunDirection);
        float cosT = max(dot(n, viewDir), 0.0);
        float fres = 0.028 + 0.972 * pow(1.0 - cosT, 5.0); // Schlick fresnel
        vec3 col = mix(uShallowColor, uDeepColor, smoothstep(0.15, 5.0, depth));
        float band = 0.5 + 0.5 * sin(p.x * 0.08 + p.y * 0.06 - uTime * 0.65);
        col *= 0.97 + band * 0.05;
        col = mix(col, uSkyColor, clamp(0.05 + fres * 0.6, 0.0, 0.72));
        // sun shining through the wave faces toward the camera (translucency)
        vec2 viewXZ = normalize(viewDir.xz + vec2(1e-4));
        vec2 sunXZ = normalize(-sunDir.xz + vec2(1e-4));
        float through = pow(max(dot(viewXZ, sunXZ), 0.0), 3.0) * clamp(0.45 - sunDir.y, 0.0, 0.45);
        col += uShallowColor * through * 0.35 * (0.7 + 0.3 * sin(uTime * 0.8 + p.x * 0.3 + p.y * 0.22));
        vec3 r = reflect(-sunDir, n);
        float rdv = max(dot(r, viewDir), 0.0);
        float sparkle = 0.25 + 1.7 * pow(vnoise(p * 2.4 + vec2(uTime * 1.25, -uTime * 1.05)), 2.0);
        float spec = (pow(rdv, 420.0) * 3.4 + pow(rdv, 90.0) * 0.6 + pow(rdv, 24.0) * 0.17) * sparkle;
        col += uSunColor * spec * mix(0.5, 1.2, clamp(uWaveAmp, 0.0, 1.6));
        float foamZone = 1.0 - smoothstep(0.12, 1.05, depth);
        float lap = 0.5 + 0.5 * sin(depth * 11.0 - uTime * 2.1 + sin(p.x * 0.22) * 1.7 + cos(p.y * 0.19) * 1.4);
        float foamBreak = 0.35 + 0.65 * vnoise(p * 3.1 + vec2(uTime * 0.5, -uTime * 0.42));
        float foam = foamZone * smoothstep(0.55, 0.97, lap) * foamBreak;
        col = mix(col, uFoamColor, clamp(foam, 0.0, 0.6));
        float alpha = clamp(mix(0.6, 0.97, smoothstep(0.05, 4.5, depth)) + fres * 0.08, 0.0, 0.98);
        float dist = length(cameraPosition - wp);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0; scene.add(mesh);
  const base = geo.attributes.position.array.slice();
  const sky = buildSkyDome(scene);
  return { mesh, geo, mat, base, sky, uniforms };
}

function palm(parent, x, z, s = 1, tilt = 0.12) {
  const g = new THREE.Group();
  const y = terrainHeight(x, z);
  g.position.set(x, y, z); g.rotation.z = tilt * (rng() - 0.2); g.rotation.y = rng() * Math.PI * 2;
  const trunkMat = C('#8a6b45');
  let px = 0, py = 0;
  for (let i = 0; i < 4; i++) {
    const segm = new THREE.Mesh(new THREE.CylinderGeometry(0.16 - i * 0.015, 0.19 - i * 0.015, 1.15, 7), trunkMat);
    segm.position.set(px, py + 0.55, 0); segm.rotation.z = -tilt * i * 0.6; segm.castShadow = true;
    g.add(segm); px += Math.sin(tilt * i * 0.6) * 1.05; py += Math.cos(tilt * i * 0.6) * 1.05;
  }
  const top = new THREE.Group(); top.position.set(px, py + 0.5, 0); g.add(top);
  // Curved frond: a tapered, mid-ribbed leaf strip following a quadratic
  // bezier that rises from the crown then droops at the tip (extends +X).
  const frondGeo = (() => {
    const SEGS = 7, pos = [], idx = [];
    for (let i = 0; i <= SEGS; i++) {
      const t = i / SEGS;
      const x = 2 * (1 - t) * t * 0.2 + t * t * 2.05;
      const y = 2 * (1 - t) * t * 1.5 + t * t * -0.32;
      const w = 0.3 * (1 - t * 0.8) + 0.012;
      pos.push(x, y - 0.05 * (1 - t), -w, x, y + 0.02 * (1 - t), 0, x, y - 0.05 * (1 - t), w); // folded edge, rib, edge
    }
    for (let i = 0; i < SEGS; i++) {
      const a = i * 3;
      idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  })();
  const frondMats = ['#3d7a31', '#4c913f', '#5fa34b'].map(c =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, side: THREE.DoubleSide }));
  for (let i = 0; i < 13; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 13) * Math.PI * 2 + rng() * 0.35;
    const frond = new THREE.Mesh(frondGeo, frondMats[i % 3]);
    const len = 0.95 + rng() * 0.5;
    frond.scale.set(len, len, 1);
    frond.rotation.z = -0.32 + rng() * 0.5; // varied lift/droop so the crown reads organic
    frond.rotation.x = (rng() - 0.5) * 0.55; // slight twist so blades catch light at angles
    frond.castShadow = true;
    pivot.add(frond); top.add(pivot);
  }
  for (let i = 0; i < 4; i++) { // younger upright fronds
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 4) * Math.PI * 2 + 0.4;
    const frond = new THREE.Mesh(frondGeo, frondMats[2]);
    frond.scale.set(0.62, 0.62, 0.9);
    frond.rotation.z = 0.55 + rng() * 0.3;
    frond.castShadow = true;
    pivot.add(frond); top.add(pivot);
  }
  for (let i = 0; i < 5; i++) {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), C('#6d7a3f'));
    nut.position.set((rng() - 0.5) * 0.4, -0.1, (rng() - 0.5) * 0.4); top.add(nut);
  }
  g.scale.setScalar(s);
  parent.add(g);
  return g;
}

function roofPrism(parent, w, d, h, color, x, y, z, ry = 0) {
  // Triangular prism: ridge along local X, cross-section triangle in ZY plane.
  // Hand-built triangles (winding checked) so slopes face outward/up.
  const hw = w / 2, hd = d / 2;
  const A = [-hw, 0, -hd], B = [-hw, 0, hd], Cc = [-hw, h, 0];
  const D = [hw, 0, -hd], E = [hw, 0, hd], F = [hw, h, 0];
  const tris = [
    A, F, Cc, A, D, F,       // back slope (−Z)
    B, E, F, B, F, Cc,       // front slope (+Z)
    A, B, Cc,                // left gable (−X)
    D, F, E,                 // right gable (+X)
    A, E, B, A, D, E,        // underside
  ];
  const positions = new Float32Array(tris.flat());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.y = ry;
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}

function makeHouse(scene, colliders, { x, z, ry = 0, wall = '#b98d5f', roof = '#8a5a33', w = 4.4, d = 3.4, hgt = 2.2, label = null, porch = false }) {
  const g = new THREE.Group();
  const y = terrainHeight(x, z);
  g.position.set(x, y, z); g.rotation.y = ry;
  const mainWall = box(g, w, hgt, d, wall, 0, hgt / 2 + 0.25, 0);
  mainWall.material = new THREE.MeshStandardMaterial({ color: wall, map: plasterTexture(), roughness: 0.95 });
  // stilt hints
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(g, 0.09, 0.09, 0.6, '#6d4c2c', sx * (w / 2 - 0.3), 0.2, sz * (d / 2 - 0.3), 6);
  roofPrism(g, w + 0.9, d + 0.9, 1.7, roof, 0, hgt + 0.18, 0);
  // foundation skirt, corner posts and a chunky ridge beam
  box(g, w + 0.25, 0.35, d + 0.25, '#a08b74', 0, 0.32, 0);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, 0.16, hgt + 0.1, 0.16, '#8a6b45', sx * (w / 2 - 0.02), hgt / 2 + 0.25, sz * (d / 2 - 0.02));
  const ridge = cyl(g, 0.09, 0.09, w + 0.7, '#6d4c2c', 0, hgt + 1.82, 0, 8); ridge.rotation.z = Math.PI / 2;
  // window + door (front +Z local): framed panes, shutters, flower boxes
  box(g, 0.95, 1.55, 0.08, '#7a5230', 0, 1.05, d / 2 + 0.03);
  box(g, 0.78, 1.38, 0.09, '#8a5f36', 0, 1.05, d / 2 + 0.035);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), C('#e8c56a', 0.45));
  knob.position.set(0.32, 1.05, d / 2 + 0.1); g.add(knob);
  box(g, 1.1, 0.14, 0.5, '#b3a284', 0, 0.32, d / 2 + 0.3); // doorstep stone
  for (const sx of [-1, 1]) {
    box(g, 0.86, 0.86, 0.07, '#6d4c2c', sx * w / 4, 1.52, d / 2 + 0.03);
    box(g, 0.68, 0.68, 0.08, '#cfeef2', sx * w / 4, 1.52, d / 2 + 0.035);
    box(g, 0.07, 0.68, 0.08, '#6d4c2c', sx * w / 4, 1.52, d / 2 + 0.05);
    box(g, 0.22, 0.8, 0.05, roof, sx * w / 4 - 0.56, 1.52, d / 2 + 0.04);
    box(g, 0.22, 0.8, 0.05, roof, sx * w / 4 + 0.56, 1.52, d / 2 + 0.04);
    box(g, 0.8, 0.16, 0.2, '#8a5f36', sx * w / 4, 1.02, d / 2 + 0.12); // flower box
    for (let fi = 0; fi < 3; fi++) {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 6), C(['#e88bb0', '#f2b04a', '#e8e3da'][fi]));
      fl.position.set(sx * w / 4 - 0.22 + fi * 0.22, 1.16, d / 2 + 0.14); fl.castShadow = true; g.add(fl);
    }
  }
  if (porch) {
    box(g, w * 0.8, 0.12, 1.4, '#8a6b45', 0, 0.42, d / 2 + 0.8);
    cyl(g, 0.06, 0.06, 1.9, '#6d4c2c', -w * 0.35, 1.3, d / 2 + 1.4, 6);
    cyl(g, 0.06, 0.06, 1.9, '#6d4c2c', w * 0.35, 1.3, d / 2 + 1.4, 6);
    box(g, w * 0.85, 0.08, 1.7, roof, 0, 2.35, d / 2 + 0.85);
  }
  if (label) sign(g, label, 2.2, 0.55, 0, 2.15, d / 2 + 0.07, 0);
  scene.add(g);
  colliders.push({ x, z, r: Math.max(w, d) * 0.62 });
  return g;
}

function makeOpenHut(scene, colliders, { x, z, ry = 0, label, sub = '' }) {
  const g = new THREE.Group();
  const y = terrainHeight(x, z);
  g.position.set(x, y, z); g.rotation.y = ry;
  box(g, 5, 0.15, 3.6, '#9a7b52', 0, 0.35, 0); // raised floor
  for (const [sx, sz] of [[-2.2, -1.5], [2.2, -1.5], [-2.2, 1.5], [2.2, 1.5]]) cyl(g, 0.09, 0.11, 2.6, '#6d4c2c', sx, 1.4, sz, 7);
  roofPrism(g, 6, 4.6, 1.5, '#7c5a36', 0, 2.6, 0);
  box(g, 5, 0.7, 0.08, '#a9835a', 0, 0.9, -1.75); // back half-wall
  box(g, 1.6, 0.8, 0.8, '#5d5d5d', -1.2, 0.85, 0.6); // counter
  if (label) sign(g, label, 3, 0.8, 0, 2.45, 1.85, 0, '#5d4030', '#ffe9c4', sub);
  scene.add(g);
  colliders.push({ x, z, r: 2.4 });
  return g;
}

/** A moored neighbour's banca: tapered plank hull, benches, engine, katig
 *  outriggers with bamboo poles and log floats, hanging buoys. Bobs at anchor. */
function staticBanca(parent, colliders, refs, { x, z, yaw = 0, color = '#2e6f8e' }) {
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = yaw;
  const hullGeo = new THREE.BoxGeometry(1.55, 0.72, 6.6, 4, 1, 12);
  const hpos = hullGeo.attributes.position;
  for (let i = 0; i < hpos.count; i++) {
    let hx = hpos.getX(i), hy = hpos.getY(i), hz = hpos.getZ(i);
    const tt = (hz + 3.3) / 6.6;
    let ws = 1;
    if (tt > 0.7) ws = 1 - Math.pow((tt - 0.7) / 0.3, 1.5) * 0.92;
    if (tt < 0.1) ws = 0.78 + (tt / 0.1) * 0.22;
    if (tt < 0.06) ws = 0.82;
    hx *= ws;
    if (hy < 0) hx *= 0.62;
    if (hy < 0 && tt > 0.8) hy += (tt - 0.8) * 0.8;
    hpos.setXYZ(i, hx, hy, hz);
  }
  hullGeo.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ color, map: plankTexture(), roughness: 0.55, metalness: 0.05, envMapIntensity: 1.0 }));
  hull.castShadow = true; hull.receiveShadow = true; g.add(hull);
  const woodM = new THREE.MeshStandardMaterial({ color: '#b08b5a', map: woodTexture(), roughness: 0.9 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 5.2), woodM);
  deck.position.set(0, 0.32, -0.2); deck.receiveShadow = true; g.add(deck);
  const trimM = C('#ece4d0', 0.55);
  for (const sx of [-1, 1]) { // gunwale side rails + angled bow rails
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 5.2), trimM);
    rail.position.set(sx * 0.72, 0.39, -0.55); rail.castShadow = true; g.add(rail);
    const bowRail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 1.7), trimM);
    bowRail.position.set(sx * 0.47, 0.42, 2.55); bowRail.rotation.y = -sx * 0.5; bowRail.castShadow = true; g.add(bowRail);
  }
  const sternRail = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.09, 0.13), trimM);
  sternRail.position.set(0, 0.39, -3.15); g.add(sternRail);
  for (const bz of [1.6, 0.1]) { // thwart benches
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.07, 0.42), woodM);
    bench.position.set(0, 0.36, bz); bench.castShadow = true; g.add(bench);
  }
  // engine block amidships-aft on a wooden mount + long shaft astern,
  // matching the working motorbancas at the dock
  const mount = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 0.9), woodM);
  mount.position.set(0, 0.5, -1.6); mount.castShadow = true; g.add(mount);
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.62), C('#3a4046', 0.5));
  engine.position.set(0, 0.88, -1.6); engine.castShadow = true; g.add(engine);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 9), C('#b5502e', 0.5));
  tank.rotation.z = Math.PI / 2; tank.position.set(0, 1.22, -1.68); g.add(tank);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.95, 7), C('#6a7076', 0.45));
  shaft.position.set(0, 0.22, -2.72); shaft.rotation.x = 1.05; g.add(shaft);
  const rudderBlade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, 0.34), woodM);
  rudderBlade.position.set(0.3, -0.35, -3.5); g.add(rudderBlade);
  const bambooM = C('#b5a06b', 0.9);
  const poleBetween = (a, b, r, mat) => {
    const d = b.clone().sub(a); const len = d.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 7), mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    m.castShadow = true; g.add(m); return m;
  };
  for (const sx of [-1, 1]) { // katig: two poles lashed out to a log float
    poleBetween(new THREE.Vector3(sx * 0.85, 0.32, 0.7), new THREE.Vector3(sx * 3.05, 0.1, -1.5), 0.045, bambooM);
    poleBetween(new THREE.Vector3(sx * 0.85, 0.32, -2.4), new THREE.Vector3(sx * 3.05, 0.1, -1.5), 0.045, bambooM);
    const floatLog = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 2.7, 4, 8), bambooM);
    floatLog.rotation.x = Math.PI / 2;
    floatLog.position.set(sx * 3.1, 0.02, -1.5); floatLog.castShadow = true; g.add(floatLog);
  }
  for (const [bx3, bz3, bc3] of [[1.0, 0.7, '#e86a3c'], [-1.0, -0.4, '#f2ede2']]) { // hanging buoys
    const buoy = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), C(bc3, 0.5));
    buoy.position.set(bx3, 0.12, bz3); buoy.castShadow = true; g.add(buoy);
  }
  g.userData = { x, z, phase: rng() * 9 };
  parent.add(g);
  refs.mooredBoats.push(g);
  colliders.push({ x, z, r: 2.0 });
  return g;
}

function makeDock(scene, colliders, moorings) {
  const g = new THREE.Group();
  const start = new THREE.Vector2(23, 30), end = new THREE.Vector2(38, 44);
  const dir = end.clone().sub(start).normalize();
  const yaw = Math.atan2(dir.x, dir.y);
  const len = start.distanceTo(end);
  const mid = start.clone().add(end).multiplyScalar(0.5);
  const deckY = 1.15; // above typical high tide (0.9) with margin, fixed piles
  const deck = box(g, 2.4, 0.18, len, '#8a6b45', mid.x, deckY, mid.y, yaw);
  deck.material = new THREE.MeshStandardMaterial({ color: '#a9835c', map: woodTexture(), roughness: 0.92 });
  deck.receiveShadow = true;
  for (let i = 0; i <= 6; i++) {
    const p = start.clone().add(dir.clone().multiplyScalar((i / 6) * len));
    for (const side of [-1, 1]) {
      const px = p.x + Math.cos(yaw) * side * 1.05, pz = p.y - Math.sin(yaw) * side * 1.05;
      const gy = terrainHeight(px, pz);
      const postH = deckY - Math.min(gy, -0.5) + 0.4;
      cyl(g, 0.11, 0.13, postH, '#6d4c2c', px, deckY - postH / 2 + 0.35, pz, 7);
    }
  }
  // cleat/post at the end — the mooring point the rope ties to
  cyl(g, 0.13, 0.15, 1.5, '#5d3d20', 38, deckY + 0.3, 44.6, 8);
  box(g, 0.5, 0.12, 0.12, '#3d3d3d', 38, deckY + 0.95, 44.6);
  // lived-in pier dressing: crates, a rope coil, tire fenders, hanging buoys
  {
    const woodM2 = new THREE.MeshStandardMaterial({ color: '#a9835c', map: woodTexture(), roughness: 0.92 });
    const sideOff = (along, side) => {
      const pp = start.clone().add(dir.clone().multiplyScalar(along));
      return [pp.x + Math.cos(yaw) * side, pp.y - Math.sin(yaw) * side];
    };
    const crateAt = (along, side, ry, dy = 0, sc = 1) => {
      const [cx2, cz2] = sideOff(along, side);
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.72), woodM2);
      crate.position.set(cx2, deckY + 0.45 + dy, cz2); crate.rotation.y = ry;
      crate.scale.setScalar(sc); crate.castShadow = true; crate.receiveShadow = true; g.add(crate);
    };
    crateAt(3.2, 0.62, yaw + 0.15);
    crateAt(3.2, 0.62, yaw - 0.12, 0.68, 0.85);
    crateAt(7.6, -0.6, yaw + 0.4);
    for (let i = 0; i < 3; i++) { // coiled rope
      const [rx2, rz2] = sideOff(5.4, -0.55);
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.3 - i * 0.045, 0.075, 8, 18), C('#b39a6d', 0.95));
      coil.position.set(rx2, deckY + 0.14 + i * 0.13, rz2);
      coil.rotation.x = Math.PI / 2; coil.castShadow = true; g.add(coil);
    }
    for (const along of [6, 11, 16]) { // tire fenders on the east side
      const [fx2, fz2] = sideOff(along, 1.3);
      const fender = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.09, 8, 16), C('#2e2e2e', 0.9));
      fender.position.set(fx2, deckY - 0.28, fz2);
      fender.rotation.y = yaw; fender.castShadow = true; g.add(fender);
    }
    ['#e86a3c', '#f2ede2', '#d94f3d'].forEach((bc, i) => { // buoy cluster at the cleat
      const buoy = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), C(bc, 0.5));
      buoy.position.set(37.65 + i * 0.3, deckY + 0.66 - (i % 2) * 0.24, 44.3 + i * 0.07);
      buoy.castShadow = true; g.add(buoy);
    });
  }
  scene.add(g);
  moorings.push({ id: 'home_dock', x: 42, z: 41, postX: 38, postY: deckY + 0.9, postZ: 44.6, yaw: 0.82, deckY });
  // islet mooring post
  const ig = new THREE.Group(); scene.add(ig);
  const iy = terrainHeight(142, -112);
  cyl(ig, 0.13, 0.16, 1.8, '#5d3d20', 142, iy + 0.6, -112, 8);
  moorings.push({ id: 'islet_post', x: 138, z: -107, postX: 142, postY: iy + 1.3, postZ: -112, yaw: 2.4, deckY: iy + 0.8 });
  colliders.push({ x: 38, z: 44.6, r: 0.4 });
  return g;
}

function makeLamp(parent, x, z, lampMats) {
  const y = terrainHeight(x, z);
  cyl(parent, 0.05, 0.07, 2.6, '#4a3b28', x, y + 1.3, z, 6);
  const bulbMat = new THREE.MeshStandardMaterial({ color: '#ffd98a', emissive: '#ffb84d', emissiveIntensity: 0 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 7), bulbMat);
  bulb.position.set(x, y + 2.65, z); parent.add(bulb);
  lampMats.push(bulbMat);
}

function makeNPC(scene, def, colliders) {
  const person = makePerson(def.look);
  const y = terrainHeight(def.x, def.z);
  person.group.position.set(def.x, y, def.z);
  person.group.rotation.y = def.yaw || 0;
  person.group.add(labelSprite(def.name));
  scene.add(person.group);
  if (def.id === 'tonyo') {
    // the old fisher at the pier: rod in his right hand, today's catch in his left
    const rodG = new THREE.Group();
    rodG.position.set(0, -0.58, 0.03);
    rodG.rotation.set(-0.42, 0, -0.16);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.03, 2.15, 8), C('#5d4630', 0.7));
    rod.position.y = 1.07; rod.castShadow = true; rodG.add(rod);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.04, 0.34, 8), C('#3d2c1c', 0.8));
    handle.position.y = 0.14; rodG.add(handle);
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.045, 12), C('#8a8f94', 0.4));
    reel.rotation.z = Math.PI / 2; reel.position.set(0.055, 0.38, 0); reel.castShadow = true; rodG.add(reel);
    for (const gy of [0.85, 1.35, 1.85]) {
      const guide = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 12), C('#3d3d3d', 0.5));
      guide.rotation.x = Math.PI / 2; guide.position.y = gy; rodG.add(guide);
    }
    person.armR.add(rodG);
    // today's catch: a proper bangus model hanging head-down by the tail
    const fishG = new THREE.Group();
    fishG.position.set(0, -0.62, 0.13); fishG.rotation.set(0, 0.55, -Math.PI / 2 + 0.18); // head (+X) pointing down, broad side angled out
    const catchFish = makeFishMesh('bangus');
    catchFish.scale.setScalar(0.82);
    catchFish.position.x = 0.3; // tail end at the hand
    fishG.add(catchFish);
    person.armL.add(fishG);
  }
  if (def.id === 'dario') {
    // visiting fisher from Puerto Maharlika: rod in right hand, bait bucket + hipon in the left
    const rodG = new THREE.Group();
    rodG.position.set(0, -0.58, 0.03);
    rodG.rotation.set(-0.5, 0, -0.12);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.026, 1.8, 8), C('#6b4a2c', 0.7));
    rod.position.y = 0.9; rod.castShadow = true; rodG.add(rod);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.3, 8), C('#3d2c1c', 0.8));
    handle.position.y = 0.12; rodG.add(handle);
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12), C('#8a8f94', 0.4));
    reel.rotation.z = Math.PI / 2; reel.position.set(0.05, 0.32, 0); rodG.add(reel);
    person.armR.add(rodG);
    const bucketG = new THREE.Group();
    bucketG.position.set(0, -0.6, 0.06);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.3, 10), C('#7a8a94', 0.55));
    bucket.position.y = -0.14; bucket.castShadow = true; bucketG.add(bucket);
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.02, 6, 14), C('#5d6a72', 0.55));
    brim.rotation.x = Math.PI / 2; brim.position.y = 0.01; bucketG.add(brim);
    for (const [bx2, bz2, rz2] of [[-0.05, 0.02, 0.45], [0.06, -0.03, -0.4]]) { // hipon/shrimp tails peeking out
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 6), C('#e08a5a', 0.6));
      tail.position.set(bx2, 0.08, bz2); tail.rotation.z = rz2; tail.scale.z = 0.5; bucketG.add(tail);
    }
    person.armL.add(bucketG);
  }
  colliders.push({ x: def.x, z: def.z, r: 0.45, npcId: def.id });
  return { ...def, ...person, homeX: def.x, homeZ: def.z, yaw: def.yaw || 0, phase: rng() * 6 };
}

/** Displace a sphere-ish geometry's vertices by smooth hash noise — organic lumps instead of perfect balls. */
function jitterGeo(geo, amt, seed = 1) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const h = Math.sin(v.x * 9.1 + seed * 17.3) * Math.cos(v.y * 7.7 + v.z * 8.3 + seed * 5.1) + 0.5 * Math.sin(v.z * 15.7 + seed * 3.7);
    const d = v.clone().normalize();
    v.addScaledVector(d, h * amt);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function bush(parent, x, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, terrainHeight(x, z), z);
  const cols = ['#4c8a3e', '#5d9c4b', '#3f7a36'];
  const n = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const r = (0.32 + rng() * 0.3) * s;
    const b = new THREE.Mesh(jitterGeo(new THREE.SphereGeometry(r, 12, 9), r * 0.16, i * 7 + x), C(cols[i % 3]));
    b.position.set((rng() - 0.5) * 0.7 * s, r * 0.62, (rng() - 0.5) * 0.7 * s);
    b.scale.y = 0.72; b.castShadow = true; b.receiveShadow = true;
    g.add(b);
  }
  for (let i = 0; i < 5; i++) { // tiny blossom dots
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.045 * s, 6, 5), C(['#f2a7c3', '#ffd98a', '#ffffff'][i % 3]));
    const a = rng() * Math.PI * 2;
    f.position.set(Math.cos(a) * 0.45 * s, (0.45 + rng() * 0.4) * s, Math.sin(a) * 0.45 * s);
    g.add(f);
  }
  parent.add(g);
  return g;
}

function tree(parent, x, z, s = 1) {
  const g = new THREE.Group();
  const y = terrainHeight(x, z);
  g.position.set(x, y, z);
  g.rotation.y = rng() * Math.PI * 2;
  let px = 0, py = 0;
  for (let i = 0; i < 3; i++) {
    const segm = cyl(g, 0.17 - i * 0.03, 0.2 - i * 0.03, 1.15, '#7a5a3a', px, py + 0.55, 0, 8);
    segm.rotation.z = -0.14 * i;
    px += Math.sin(0.14 * i) * 1.05; py += Math.cos(0.14 * i) * 1.05;
  }
  for (const [bx, bz, br] of [[-0.8, 0.2, 0.7], [0.7, -0.3, 0.8], [0.1, 0.6, -0.6]]) {
    const brm = cyl(g, 0.045, 0.08, 1.15, '#7a5a3a', px + bx * 0.5, py + 0.45, bz * 0.5, 6);
    brm.rotation.set(bz * 0.7, 0, -bx * 0.85);
  }
  const top = new THREE.Group(); top.position.set(px, py + 0.9, 0); g.add(top);
  const cols = ['#43763a', '#528a44', '#38682f', '#63985a'];
  for (let i = 0; i < 7; i++) {
    const r = (0.62 + rng() * 0.42) * s;
    const c = new THREE.Mesh(jitterGeo(new THREE.SphereGeometry(r, 14, 10), r * 0.17, i * 11 + x * 0.3), C(cols[i % 4]));
    const a = (i / 7) * Math.PI * 2 + rng() * 0.5;
    c.position.set(Math.cos(a) * 0.75 * s, (i === 0 ? 0.55 : 0.1 + rng() * 0.4) * s, Math.sin(a) * 0.75 * s);
    c.scale.y = 0.78; c.castShadow = true; c.receiveShadow = true;
    top.add(c);
  }
  for (let i = 0; i < 7; i++) { // mango-like fruit dots
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.085 * s, 7, 6), C('#f2a65a'));
    const a = rng() * Math.PI * 2;
    f.position.set(Math.cos(a) * 1.15 * s, (0.1 + rng() * 0.7) * s, Math.sin(a) * 1.15 * s);
    top.add(f);
  }
  g.scale.setScalar(s);
  parent.add(g);
  return g;
}

function fenceRun(parent, x1, z1, x2, z2) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const steps = Math.max(2, Math.round(len / 1.6));
  let prev = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
    const y = terrainHeight(x, z);
    cyl(parent, 0.055, 0.065, 0.9, '#8a6b45', x, y + 0.45, z, 6);
    if (prev) {
      const mx = (x + prev.x) / 2, mz = (z + prev.z) / 2, my = (y + prev.y) / 2;
      const segLen = Math.hypot(x - prev.x, z - prev.z);
      const ry = Math.atan2(x - prev.x, z - prev.z);
      box(parent, 0.07, 0.1, segLen + 0.1, '#9a7b52', mx, my + 0.62, mz, ry);
      box(parent, 0.07, 0.09, segLen + 0.1, '#9a7b52', mx, my + 0.32, mz, ry);
    }
    prev = { x, z, y };
  }
}

const pathDiscGeo = (() => { const geo = new THREE.CircleGeometry(1, 20); geo.rotateX(-Math.PI / 2); return geo; })();
const pathMat = new THREE.MeshStandardMaterial({ color: '#e3c896', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
function pathAlong(parent, points, width = 1.7) {
  for (let s = 0; s < points.length - 1; s++) {
    const [x1, z1] = points[s], [x2, z2] = points[s + 1];
    const len = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.ceil(len / 1.5));
    const ry = Math.atan2(x2 - x1, z2 - z1);
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
      const m = new THREE.Mesh(pathDiscGeo, pathMat);
      m.position.set(x, terrainHeight(x, z) + 0.045, z);
      m.rotation.y = ry;
      const w = width * (0.85 + rng() * 0.3);
      m.scale.set(w, 1, (len / steps) * 1.45);
      m.receiveShadow = true;
      parent.add(m);
    }
  }
}

export function buildWorld(scene, graphics = 'medium') {
  const colliders = [];
  const moorings = [];
  const lampMats = [];
  const refs = { lampMats, smoke: [], birds: [], clouds: [], fishSchools: [], foam: [], mooredBoats: [], buoys: [], clams: [], rainbowMats: [], birdDiveTarget: null, dolphinFollow: null, raceNext: -1 };

  buildTerrain(scene, graphics);
  const water = buildWater(scene, graphics);
  refs.water = water;
  refs.sky = water.sky;

  // --- sky furniture: stars + sun/moon handled by Game lighting; clouds here
  {
    const starGeo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 500; i++) {
      const th = rng() * Math.PI * 2, ph = Math.acos(rng() * 0.95);
      const R = 420;
      pts.push(Math.sin(ph) * Math.cos(th) * R, Math.cos(ph) * R * 0.8 + 40, Math.sin(ph) * Math.sin(th) * R);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const starMat = new THREE.PointsMaterial({ color: '#dfe9ff', size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, fog: false });
    const stars = new THREE.Points(starGeo, starMat); scene.add(stars);
    refs.starMat = starMat;
  }
  const cloudTex = cloudTexture();
  for (let i = 0; i < 22; i++) {
    // Soft painted sprite clouds (Cast n Chill sky masses) instead of solid
    // sphere clusters — alpha puffs tinted by time of day in Game._updateSky.
    const m = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.72, fog: false, depthWrite: false, rotation: (rng() - 0.5) * 0.1 });
    const cloud = new THREE.Sprite(m);
    cloud.scale.set(52 + rng() * 56, 16 + rng() * 11, 1);
    cloud.position.set((rng() - 0.5) * 480, 40 + rng() * 28, (rng() - 0.5) * 480);
    cloud.userData.speed = 0.7 + rng() * 0.9; cloud.userData.mat = m;
    scene.add(cloud); refs.clouds.push(cloud);
  }

  // --- village buildings
  makeHouse(scene, colliders, { x: -8, z: -14, ry: 0.5, wall: '#f0cf9f', roof: '#b06a42', porch: true, label: 'BAHAY NI LOLO' });
  makeHouse(scene, colliders, { x: 13, z: -12, ry: -0.3, wall: '#bce3cf', roof: '#7a5a3f' });
  makeHouse(scene, colliders, { x: -17, z: 1, ry: 1.2, wall: '#f7e3c8', roof: '#a85f4a' });
  makeHouse(scene, colliders, { x: 7, z: -19, ry: 0.15, wall: '#f9e2ae', roof: '#8a5a33', w: 5.2, d: 4, porch: true, label: 'BARANGAY' });
  makeOpenHut(scene, colliders, { x: 16, z: 4, ry: -0.5, label: 'PALENGKE', sub: 'sariwang isda' });       // market
  makeOpenHut(scene, colliders, { x: 0, z: -3, ry: 0.9, label: 'CARINDERIA', sub: 'ni Ate Mila' });        // carinderia
  makeHouse(scene, colliders, { x: 10, z: 12, ry: 2.6, wall: '#ffd9a8', roof: '#5f8f9e', label: 'SARI-SARI' });
  makeHouse(scene, colliders, { x: -21, z: 15, ry: 2.2, wall: '#d3e6dc', roof: '#71806e', label: 'TALYER' });

  // carinderia grill + smoke anchor
  {
    const gy = terrainHeight(2.6, -0.6);
    box(scene, 1.6, 0.7, 0.9, '#4a4a4a', 2.6, gy + 0.75, -0.6, 0.9);
    box(scene, 1.3, 0.1, 0.6, '#2b2b2b', 2.6, gy + 1.15, -0.6, 0.9);
    const pot = cyl(scene, 0.42, 0.38, 0.5, '#777777', 1.2, gy + 0.7, 0.6, 12);
    pot.castShadow = true;
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 6), new THREE.MeshStandardMaterial({ color: '#e8e4da', transparent: true, opacity: 0.35, roughness: 1 }));
      puff.position.set(2.4, gy + 1.4 + i * 0.55, -0.4);
      puff.userData = { baseY: gy + 1.4, phase: i / 6, x: 2.4, z: -0.4 };
      scene.add(puff); refs.smoke.push(puff);
    }
  }

  // repair shed: old banca hull on blocks + engine parts
  {
    const y = terrainHeight(-19, 20);
    box(scene, 3.4, 0.6, 1.2, '#6d4c2c', -19, y + 0.5, 20, 0.7);
    box(scene, 0.8, 0.7, 0.8, '#3f4a4d', -21.5, y + 0.4, 22, 0.4);
    cyl(scene, 0.3, 0.3, 0.9, '#8c3b2e', -17.5, y + 0.45, 17.5, 10);
    colliders.push({ x: -19, z: 20, r: 1.8 });
  }

  // market crates, fish-drying rack, ice boxes
  {
    for (const [x, z, c] of [[13.5, 6.5, '#a56a3c'], [18.5, 7, '#7c8a4d'], [14, 2, '#8a6b45']]) {
      const y = terrainHeight(x, z);
      box(scene, 0.9, 0.55, 0.9, c, x, y + 0.3, z, rng());
      if (rng() > 0.4) box(scene, 0.7, 0.4, 0.7, '#dfe6e3', x + 0.2, y + 0.75, z, rng());
    }
    const ry = terrainHeight(19, 1);
    for (const dx of [-1.6, 1.6]) cyl(scene, 0.06, 0.06, 1.8, '#6d4c2c', 19 + dx, ry + 0.9, 1, 6);
    box(scene, 3.6, 0.07, 0.07, '#6d4c2c', 19, ry + 1.7, 1);
    for (let i = 0; i < 5; i++) box(scene, 0.34, 0.5, 0.05, '#c9a878', 17.8 + i * 0.6, ry + 1.35, 1, 0.1);
    colliders.push({ x: 19, z: 1, r: 0.8 });
  }

  // tricycle: motorcycle front + enclosed passenger sidecar cab, modelled
  // after real Filipino tricycles (spoked wheels, fenders, windshield,
  // bench seat, roof sign board, rear entry step, painted body number)
  {
    const g = new THREE.Group(); const y = terrainHeight(6, 8);
    g.position.set(6, y, 8); g.rotation.y = 0.8; scene.add(g);
    const TEAL = '#2e8f86', CREAM = '#f2e4c4', RED = '#c94f38';
    const chrome = new THREE.MeshStandardMaterial({ color: '#cfd6da', roughness: 0.35, metalness: 0.8 });
    const glass = new THREE.MeshStandardMaterial({ color: '#bfe3ea', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.35 });
    const tireM = C('#26262b', 0.9);
    const wheel = (x, yy, z, r) => {
      const w = new THREE.Group(); w.position.set(x, yy, z); g.add(w);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(r * 0.88, r * 0.18, 8, 20), tireM);
      tire.rotation.y = Math.PI / 2; tire.castShadow = true; w.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.16, 0.09, 10), chrome);
      hub.rotation.z = Math.PI / 2; w.add(hub);
      for (let i = 0; i < 3; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.02, r * 1.7, 0.02), chrome);
        spoke.rotation.x = i * Math.PI / 3; w.add(spoke);
      }
      return w;
    };
    const fender = (x, yy, z, r) => { // three flat segments hugging the tyre top
      for (const a of [-0.5, 0, 0.5]) {
        const seg = box(g, 0.16, 0.035, r * 0.62, TEAL, x, yy + Math.cos(a) * r * 1.08, z + Math.sin(a) * r * 1.08);
        seg.rotation.x = -a;
      }
    };
    // floor + sidecar cab body (rear two-thirds)
    box(g, 1.18, 0.09, 2.1, '#3a4448', 0, 0.34, 0.05);
    box(g, 1.18, 0.55, 1.45, TEAL, 0, 0.66, -0.38);                    // lower body tub
    box(g, 1.24, 0.07, 1.5, CREAM, 0, 0.97, -0.38);                    // cream rub-rail trim
    for (const sx of [-1, 1]) {                                       // corner posts + side window frames
      box(g, 0.07, 0.72, 0.07, TEAL, sx * 0.55, 1.32, -1.05);
      box(g, 0.07, 0.72, 0.07, TEAL, sx * 0.55, 1.32, 0.3);
      box(g, 0.06, 0.09, 1.42, TEAL, sx * 0.56, 1.66, -0.38);          // side header rail
    }
    box(g, 1.18, 0.2, 0.06, TEAL, 0, 1.6, -1.06);                     // rear header over the entry
    box(g, 1.18, 0.3, 0.06, TEAL, 0, 1.18, 0.36);                     // cab front bulkhead
    const shield = box(g, 1.02, 0.52, 0.03, '#bfe3ea', 0, 1.42, 0.42);
    shield.material = glass; shield.rotation.x = -0.14; shield.castShadow = false;
    box(g, 1.3, 0.06, 1.62, CREAM, 0, 1.76, -0.36);                   // roof
    const signM = new THREE.MeshStandardMaterial({ map: signTexture('ISLA', '#b33a26', '#ffe9c4'), roughness: 0.8 });
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.26, 0.05), signM);
    signBoard.position.set(0, 1.88, 0.42); signBoard.castShadow = true; g.add(signBoard);
    box(g, 1.0, 0.1, 0.42, '#2b3a67', 0, 0.82, -0.72);                 // bench seat cushion
    const benchBack = box(g, 1.0, 0.52, 0.09, '#2b3a67', 0, 1.12, -0.96);
    benchBack.rotation.x = 0.1;                                       // bench backrest
    box(g, 0.72, 0.04, 0.3, '#4a545a', 0, 0.3, -1.18);                 // rear entry step
    const numM = new THREE.MeshStandardMaterial({ map: signTexture('T-0980', TEAL, '#ffe9c4'), roughness: 0.8 });
    const numP = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.2), numM);
    numP.position.set(0.6, 0.72, -0.4); numP.rotation.y = Math.PI / 2; g.add(numP);
    // motorcycle front: tank, engine, saddle, forks, bars, lamp, exhaust
    const tank = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 9), C(RED, 0.5));
    tank.scale.set(0.85, 0.72, 1.45); tank.position.set(0, 0.98, 0.62); tank.castShadow = true; g.add(tank);
    box(g, 0.44, 0.34, 0.5, '#3a4448', 0, 0.55, 0.62);                 // engine block
    const saddle = box(g, 0.34, 0.09, 0.42, '#26262b', 0, 1.02, 0.18);
    saddle.rotation.x = 0.06;
    for (const sx of [-1, 1]) {                                       // front forks
      const fork = cyl(g, 0.028, 0.028, 1.05, '#cfd6da', sx * 0.07, 0.78, 1.08, 8);
      fork.rotation.x = -0.55;
    }
    const bars = cyl(g, 0.022, 0.022, 0.58, '#8a939a', 0, 1.34, 0.76, 8);
    bars.rotation.z = Math.PI / 2;
    for (const sx of [-1, 1]) box(g, 0.12, 0.05, 0.05, '#26262b', sx * 0.3, 1.34, 0.76); // grips
    const mirrorArm = cyl(g, 0.012, 0.012, 0.22, '#8a939a', -0.3, 1.46, 0.74, 6);
    mirrorArm.rotation.z = 0.5;
    const mirror = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), chrome);
    mirror.position.set(-0.36, 1.55, 0.72); mirror.rotation.y = Math.PI; g.add(mirror);
    const headlamp = cyl(g, 0.085, 0.07, 0.12, '#ffe9b0', 0, 1.12, 0.98, 10);
    headlamp.rotation.x = Math.PI / 2 - 0.2;
    const exhaust = cyl(g, 0.032, 0.032, 0.85, '#cfd6da', 0.26, 0.34, 0.25, 8);
    exhaust.rotation.x = Math.PI / 2;
    const muffler = cyl(g, 0.06, 0.05, 0.38, '#b9c2c8', 0.26, 0.34, -0.28, 10);
    muffler.rotation.x = Math.PI / 2;
    // wheels: spoked front + two sidecar rears, with fenders
    wheel(0, 0.32, 1.42, 0.32); fender(0, 0.32, 1.42, 0.32);
    wheel(-0.62, 0.3, -0.78, 0.3); fender(-0.62, 0.3, -0.78, 0.3);
    wheel(0.62, 0.3, -0.78, 0.3); fender(0.62, 0.3, -0.78, 0.3);
    const triCol = { x: 6, z: 8, r: 1.35 }; colliders.push(triCol); refs.tricycle = g; refs.tricycleCollider = triCol;
  }

  // laundry lines + slippers-scale village dressing
  for (const [x1, z1, x2, z2] of [[-14, -8, -11, -6], [14, -6, 17, -4]]) {
    const y1 = terrainHeight(x1, z1), y2 = terrainHeight(x2, z2);
    cyl(scene, 0.05, 0.05, 2.2, '#6d4c2c', x1, y1 + 1.1, z1, 6);
    cyl(scene, 0.05, 0.05, 2.2, '#6d4c2c', x2, y2 + 1.1, z2, 6);
    const cols = ['#d96a5a', '#5a8fd9', '#e8d44d', '#7ac74f'];
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4;
      const cloth = box(scene, 0.7, 0.6, 0.04, cols[i], x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + 1.8, z1 + (z2 - z1) * t, Math.atan2(x2 - x1, z2 - z1));
      cloth.castShadow = false;
    }
  }

  // forecast / tide board at the dock
  {
    const y = terrainHeight(24.5, 31.5);
    cyl(scene, 0.09, 0.11, 2.2, '#6d4c2c', 24.5, y + 1.1, 31.5, 7);
    sign(scene, 'TIDE BOARD', 2.2, 0.85, 24.5, y + 2.1, 31.85, 0.7, '#274d5a', '#ffe9c4', 'tubig • panahon');
    colliders.push({ x: 24.5, z: 31.5, r: 0.45 });
  }

  makeDock(scene, colliders, moorings);

  // neighbours' bancas riding at anchor around the bay
  staticBanca(scene, colliders, refs, { x: 28.5, z: 39, yaw: 2.6, color: '#b5502e' });
  staticBanca(scene, colliders, refs, { x: 46.5, z: 47.5, yaw: 0.45, color: '#3f7a52' });
  staticBanca(scene, colliders, refs, { x: 15, z: 33, yaw: 1.85, color: '#c9a227' });

  // fishing-net drying rack on the shore path + crates/barrels by the carinderia
  {
    const rack = new THREE.Group();
    rack.position.set(18.5, terrainHeight(18.5, 24.5), 24.5); rack.rotation.y = -0.7;
    const poleM = C('#7a5a3a', 0.9);
    for (const sx of [-1.7, 1.7]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.5, 7), poleM);
      pole.position.set(sx, 1.2, 0); pole.rotation.z = sx * 0.06; pole.castShadow = true; rack.add(pole);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.8, 7), poleM);
    bar.rotation.z = Math.PI / 2; bar.position.y = 2.35; rack.add(bar);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.7, 12, 6),
      new THREE.MeshStandardMaterial({ map: netTexture(), transparent: true, alphaTest: 0.15, side: THREE.DoubleSide, roughness: 1, color: '#d8cdb2' }));
    const np = net.geometry.attributes.position;
    for (let i = 0; i < np.count; i++) {
      const nx = np.getX(i), ny = np.getY(i);
      const sag = Math.sin((nx / 3.4 + 0.5) * Math.PI) * (0.5 - ny / 1.7);
      np.setZ(i, sag * -0.16);
      np.setY(i, ny - sag * 0.14);
    }
    net.geometry.computeVertexNormals();
    net.position.y = 1.45; net.castShadow = true; rack.add(net);
    scene.add(rack);
    colliders.push({ x: 18.5, z: 24.5, r: 0.9 });
    const woodM3 = new THREE.MeshStandardMaterial({ color: '#a9835c', map: woodTexture(), roughness: 0.92 });
    const cy = terrainHeight(3.8, 1.2);
    box(scene, 0.75, 0.75, 0.75, '#a9835c', 3.8, cy + 0.38, 1.2, 0.4).material = woodM3;
    box(scene, 0.62, 0.62, 0.62, '#a9835c', 3.85, cy + 1.06, 1.15, 0.9).material = woodM3;
    for (const [bx2, bz2] of [[-3.1, -0.8], [-3.85, -0.2]]) {
      const by2 = terrainHeight(bx2, bz2);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.95, 12), woodM3);
      barrel.position.set(bx2, by2 + 0.48, bz2); barrel.castShadow = true; barrel.receiveShadow = true; scene.add(barrel);
      for (const hy of [0.25, 0.72]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.025, 6, 18), C('#3a3a3a', 0.6));
        band.rotation.x = Math.PI / 2; band.position.set(bx2, by2 + hy, bz2); scene.add(band);
      }
    }
  }

  // lamps
  for (const [x, z] of [[-4, -10], [12, -8], [16, 9], [2, 2], [24, 29], [-17, 12], [10, 15]]) makeLamp(scene, x, z, lampMats);
  const nightLight1 = new THREE.PointLight('#ffb45e', 0, 26, 1.6); nightLight1.position.set(16, 4, 5); scene.add(nightLight1);
  const nightLight2 = new THREE.PointLight('#ffb45e', 0, 24, 1.6); nightLight2.position.set(1, 4, -2); scene.add(nightLight2);
  refs.nightLights = [nightLight1, nightLight2];

  // --- cozy village dressing: shade trees, bushes, footpaths, fences
  for (const [tx, tz, ts] of [[-13, -18, 1.05], [18, -18, 0.95], [21, -3, 0.9], [-14, -6, 1.0], [-25, 9, 0.95], [28, 22, 1.0], [-2, -24, 1.1], [24, -14, 0.9], [-30, -20, 1.05], [34, 4, 0.95]]) {
    tree(scene, tx, tz, ts);
    colliders.push({ x: tx, z: tz, r: 0.55 * ts });
  }
  for (const [bx, bz, bs] of [[-4, -16, 1.1], [-11, -10, 0.9], [10, -16, 1.0], [16, -9, 0.85], [-20, 4, 1.1], [-14, 3, 0.9], [13, 15, 1.2], [7, 9, 0.85], [19, 10, 1.0], [-24, 19, 0.9], [24, 27, 1.15], [-7, -2, 0.8], [3, -13, 0.9], [-16, -16, 1.0]]) {
    bush(scene, bx, bz, bs);
    if (bs >= 1.1) colliders.push({ x: bx, z: bz, r: 0.5 });
  }
  {
    let bn = 0, bg = 0;
    while (bn < 16 && bg++ < 400) {
      const x = (rng() - 0.5) * 130, z = (rng() - 0.5) * 130;
      const h = terrainHeight(x, z);
      if (h < 0.8 || h > 2.6 || Math.hypot(x, z) < 16) continue;
      bush(scene, x, z, 0.8 + rng() * 0.7);
      bn++;
    }
  }
  pathAlong(scene, [[-6, -9], [-1, -4], [6, 0], [14, 4], [18, 8], [22, 16], [24, 26], [28, 34], [34, 41]], 1.8);
  pathAlong(scene, [[-1, -4], [-8, 4], [-14, 10], [-18, 16]], 1.4);
  pathAlong(scene, [[6, -2], [7, -10], [7, -16]], 1.4);
  fenceRun(scene, -13, -9, -6, -6);
  fenceRun(scene, 12, -1, 20, -2);
  fenceRun(scene, 27, 25, 32, 33);
  fenceRun(scene, -22, 22, -26, 28);

  // --- vegetation & rocks (deterministic scatter)
  let planted = 0, guard = 0;
  while (planted < 30 && guard++ < 600) {
    const x = (rng() - 0.5) * 190, z = (rng() - 0.5) * 190;
    const h = terrainHeight(x, z);
    if (h < 0.7 || h > 2.6) continue;
    if (Math.hypot(x, z) < 24) continue; // keep village centre open-ish
    palm(scene, x, z, 0.9 + rng() * 0.5, (rng() - 0.5) * 0.35);
    colliders.push({ x, z, r: 0.45 });
    planted++;
  }
  palm(scene, ISLET_CENTER.x + 3, ISLET_CENTER.z - 2, 1, 0.15);
  palm(scene, 148, 92, 1.1, -0.1); palm(scene, 154, 99, 0.95, 0.2);
  palm(scene, 143, 101, 0.9, 0.25); palm(scene, 158, 90, 1.05, -0.22); palm(scene, 151, 108, 0.85, 0.1);
  for (const [rx3, rz3, rs3] of [[140, 94, 1.1], [157, 104, 0.85], [146, 88, 0.6], [161, 96, 1.3], [150, 114, 0.75]]) {
    const rock3 = new THREE.Mesh(jitterGeo(new THREE.DodecahedronGeometry(rs3, 0), rs3 * 0.14, rx3 * 0.7), C('#8d8578'));
    rock3.position.set(rx3, terrainHeight(rx3, rz3) + rs3 * 0.25, rz3);
    rock3.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    rock3.castShadow = true; rock3.receiveShadow = true; scene.add(rock3);
  }
  bush(scene, 149, 97, 1.3); bush(scene, 155, 103, 1.1);
  palm(scene, -152, -132, 1.15, 0.1); palm(scene, -158, -138, 1, -0.15);

  // mangroves: stilt roots + canopy
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rng() * 0.4;
    const x = MANGROVE_CENTER.x + Math.cos(a) * (9 + rng() * 10), z = MANGROVE_CENTER.z + Math.sin(a) * (9 + rng() * 10);
    const h = terrainHeight(x, z);
    if (h > 0.4 || h < -2.2) continue;
    const g = new THREE.Group(); g.position.set(x, h, z); scene.add(g);
    for (let j = 0; j < 5; j++) {
      const leg = cyl(g, 0.05, 0.07, 1.7, '#6d4c2c', Math.cos(j / 5 * 6.28) * 0.55, 0.7, Math.sin(j / 5 * 6.28) * 0.55, 6);
      leg.rotation.set(Math.sin(j / 5 * 6.28) * 0.5, 0, -Math.cos(j / 5 * 6.28) * 0.5);
    }
    const canopy = new THREE.Mesh(jitterGeo(new THREE.SphereGeometry(1.9, 12, 9), 0.28, x * 0.2), C('#3e6b3a'));
    canopy.position.y = 2.1; canopy.scale.y = 0.65; canopy.castShadow = true; g.add(canopy);
    const canopy2 = new THREE.Mesh(jitterGeo(new THREE.SphereGeometry(1.3, 10, 8), 0.2, z * 0.2), C('#4c7d44'));
    canopy2.position.set(1, 1.7, 0.5); canopy2.scale.y = 0.6; canopy2.castShadow = true; g.add(canopy2);
    colliders.push({ x, z, r: 0.7 });
  }

  // rocks
  for (let i = 0; i < 26; i++) {
    const onIslet = i > 17;
    const x = onIslet ? ISLET_CENTER.x + (rng() - 0.5) * 30 : (rng() - 0.5) * 170;
    const z = onIslet ? ISLET_CENTER.z + (rng() - 0.5) * 30 : (rng() - 0.5) * 170;
    const h = terrainHeight(x, z);
    if (h > 2.8) continue;
    const s = 0.5 + rng() * 1.5;
    const rock = new THREE.Mesh(jitterGeo(new THREE.DodecahedronGeometry(s, 0), s * 0.14, i * 4.7), C('#8d8578'));
    rock.position.set(x, h + s * 0.3, z); rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    rock.castShadow = true; rock.receiveShadow = true; scene.add(rock);
    if (h > -0.3) colliders.push({ x, z, r: s * 0.9 });
  }

  // seagrass (instanced blade tufts) on the reef + mudflat edges
  {
    const positions = [], colors = [], indices = [];
    const cBase = new THREE.Color('#2f6b4f'), cTip = new THREE.Color('#8fbc8d');
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * Math.PI * 2 + rng() * 0.6;
      const dx = Math.sin(a), dz = Math.cos(a), px = Math.cos(a), pz = -Math.sin(a);
      const lean = 0.25 + rng() * 0.3, hgt = 0.65 + rng() * 0.45;
      const startI = positions.length / 3;
      for (const [tt, w] of [[0, 0.045], [0.4, 0.034], [0.75, 0.02], [1, 0.002]]) {
        const y = hgt * tt, lx = dx * lean * tt * tt, lz = dz * lean * tt * tt;
        positions.push(lx - px * w, y, lz - pz * w, lx + px * w, y, lz + pz * w);
        const c = cBase.clone().lerp(cTip, tt);
        colors.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
      for (let r = 0; r < 3; r++) { const i0 = startI + r * 2; indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices); geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    const COUNT = 280;
    const inst = new THREE.InstancedMesh(geo, mat, COUNT);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    let n = 0, guard = 0;
    while (n < COUNT && guard++ < 6000) {
      const inReef = n < 190;
      const cx = inReef ? REEF_CENTER.x : MUDFLAT_CENTER.x, cz = inReef ? REEF_CENTER.z : MUDFLAT_CENTER.z;
      const x = cx + (rng() - 0.5) * 52, z = cz + (rng() - 0.5) * 40;
      const h = terrainHeight(x, z);
      if (h < -6 || h > 0.35) continue;
      e.set((rng() - 0.5) * 0.35, rng() * 3, (rng() - 0.5) * 0.35); q.setFromEuler(e);
      v.set(x, h - 0.03, z); const s = 0.8 + rng() * 0.9; sc.set(s, s * (0.8 + rng() * 0.5), s);
      m4.compose(v, q, sc); inst.setMatrixAt(n++, m4);
    }
    inst.count = n; scene.add(inst);
  }
  // grass tufts: instanced crossed-blade geometry (7 bent blades per tuft),
  // vertex-colour gradient from deep base to sunlit tip, per-instance tint
  {
    const positions = [], colors = [], indices = [];
    const cBase = new THREE.Color('#55924c'), cTip = new THREE.Color('#9ccb7d');
    const BLADES = 9;
    for (let b = 0; b < BLADES; b++) {
      const a = (b / BLADES) * Math.PI * 2 + rng() * 0.5;
      const dx = Math.sin(a), dz = Math.cos(a), px = Math.cos(a), pz = -Math.sin(a);
      const lean = 0.1 + rng() * 0.16, hgt = 0.3 + rng() * 0.22;
      const start = positions.length / 3;
      for (const [t, w] of [[0, 0.034], [0.35, 0.027], [0.7, 0.016], [1, 0.002]]) {
        const y = hgt * t, lx = dx * lean * t, lz = dz * lean * t;
        positions.push(lx - px * w, y, lz - pz * w, lx + px * w, y, lz + pz * w);
        const c = cBase.clone().lerp(cTip, t);
        colors.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
      for (let r = 0; r < 3; r++) {
        const i0 = start + r * 2;
        indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    const COUNT = 1350;
    const inst = new THREE.InstancedMesh(geo, mat, COUNT);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const tint = new THREE.Color();
    let n = 0, g2 = 0;
    while (n < COUNT && g2++ < 9000) {
      const x = (rng() - 0.5) * 210, z = (rng() - 0.5) * 210;
      const h = terrainHeight(x, z);
      if (h < 0.62 || h > 2.9) continue;
      if (Math.hypot(x, z) < 8 && rng() < 0.75) continue; // keep the plaza mostly clear
      e.set((rng() - 0.5) * 0.2, rng() * Math.PI * 2, (rng() - 0.5) * 0.2); q.setFromEuler(e);
      v.set(x, h - 0.03, z);
      const s = 0.55 + rng() * 0.4;
      sc.set(s, s * (0.8 + rng() * 0.3), s);
      m4.compose(v, q, sc);
      inst.setMatrixAt(n, m4);
      const patch = 0.5 + 0.5 * Math.sin(x * 0.055 + 2.7) * Math.cos(z * 0.047 - 1.3) + 0.25 * Math.sin(x * 0.21) * Math.sin(z * 0.19);
      inst.setColorAt(n, tint.setHSL(0.21 + patch * 0.07 + rng() * 0.03, 0.58, 0.6 + patch * 0.2 + rng() * 0.08));
      n++;
    }
    inst.count = n;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    scene.add(inst);
  }
  // wildflower dots nestled low in the grass tufts
  {
    const geo = new THREE.SphereGeometry(0.042, 7, 6);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
    const COUNT = 240;
    const inst = new THREE.InstancedMesh(geo, mat, COUNT);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const cols = ['#f28bb4', '#ffd166', '#ffffff', '#ff8a5c', '#c39bf0'].map(c => new THREE.Color(c));
    let n = 0, g2 = 0;
    while (n < COUNT && g2++ < 4000) {
      const x = (rng() - 0.5) * 170, z = (rng() - 0.5) * 170;
      const h = terrainHeight(x, z);
      if (h < 0.7 || h > 2.8) continue;
      v.set(x, h + 0.07 + rng() * 0.07, z);
      const s = 0.6 + rng() * 0.55;
      sc.set(s, s * 0.75, s);
      m4.compose(v, q, sc);
      inst.setMatrixAt(n, m4);
      inst.setColorAt(n, cols[Math.floor(rng() * cols.length)]);
      n++;
    }
    inst.count = n;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    scene.add(inst);
  }
  // coral heads on the reef
  const coralCols = ['#d96a5a', '#e8956d', '#c97bb5', '#e8c44d'];
  for (let i = 0; i < 30; i++) {
    const x = REEF_CENTER.x + (rng() - 0.5) * 48, z = REEF_CENTER.z + (rng() - 0.5) * 42;
    const h = terrainHeight(x, z);
    const cGeo = rng() > 0.5 ? new THREE.ConeGeometry(0.5, 1.1, 6) : new THREE.SphereGeometry(0.55, 9, 7);
    const c = new THREE.Mesh(jitterGeo(cGeo, 0.09, i * 3.1), C(coralCols[i % 4]));
    c.position.set(x, h + 0.4, z); c.scale.y = 0.7 + rng() * 0.6; scene.add(c);
  }

  // shoreline foam discs following the tide
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2;
    let found = null;
    for (let r = 20; r < 90; r += 2) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(terrainHeight(x, z)) < 0.35) { found = { x, z }; break; }
    }
    if (!found) continue;
    const foam = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.5, 18), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false }));
    foam.rotation.x = -Math.PI / 2; foam.position.set(found.x, 0, found.z);
    foam.scale.setScalar(1.6 + rng() * 1.6);
    scene.add(foam); refs.foam.push(foam);
  }

  // --- grandfather keepsake chest on the islet
  const chest = new THREE.Group();
  {
    const cx = ISLET_CENTER.x + 2, cz = ISLET_CENTER.z + 3;
    const y = terrainHeight(cx, cz);
    chest.position.set(cx, y, cz); chest.rotation.y = 0.7;
    box(chest, 1.1, 0.6, 0.7, '#7a4a26', 0, 0.3, 0);
    const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.6, -0.35); chest.add(lidPivot);
    const lid = box(lidPivot, 1.1, 0.18, 0.72, '#93683f', 0, 0.09, 0.36);
    lid.castShadow = true;
    box(chest, 0.18, 0.22, 0.06, '#d9b23c', 0, 0.5, 0.36);
    chest.userData.lidPivot = lidPivot;
    scene.add(chest);
    colliders.push({ x: cx, z: cz, r: 0.8 });
  }
  refs.keepsake = { group: chest, x: ISLET_CENTER.x + 2, z: ISLET_CENTER.z + 3, lidPivot: chest.userData.lidPivot };

  // --- NPCs
  const npcDefs = [
    { id: 'tonyo', name: 'Mang Tonyo', x: 20.5, z: 26.5, yaw: 2.4, look: { skin: '#c98a5e', shirt: '#3d5a80', pants: '#6b7f4f', hat: 'cap', hatColor: '#b5502e', hairColor: '#8a8378', beard: '#9a938a', vest: '#d8c49a', boots: '#46677d', shoes: '#46677d' }, night: { x: -14, z: -3 } },
    { id: 'rosa', name: 'Aling Rosa', x: 15, z: 6.5, yaw: -0.6, look: { skin: '#a8744c', shirt: '#e07a9a', pants: '#8a5a72', hat: 'bun', hair: 'bun', hatColor: '#e07a9a', skirt: true, apron: true, shoes: '#7a4a3a', scale: 0.97 }, night: { x: 12, z: -9 } },
    { id: 'mila', name: 'Ate Mila', x: 1.5, z: -0.5, yaw: 1.2, look: { skin: '#96684a', shirt: '#f2b04a', pants: '#9a6b52', hat: 'cap', hatColor: '#d95f43', hair: 'long', skirt: true, apron: true, shoes: '#7a4a3a' }, night: { x: -15, z: -1 } },
    { id: 'lito', name: 'Lito', x: -18, z: 17.5, yaw: 2.2, look: { skin: '#7f5236', shirt: '#4fae94', pants: '#4a4f57', hat: 'helmet', beard: '#2e2018', vest: '#b8a888', boots: '#4a4a42', shoes: '#4a4a42' }, night: { x: -19, z: 13 } },
    { id: 'Elias', name: 'Kapitan Elias', x: 7, z: -15.5, yaw: 0.3, look: { skin: '#a5714d', shirt: '#f6ecd2', pants: '#6d6252', hat: 'none', hairColor: '#9a958c', beard: '#a8a29a', glasses: true, shoes: '#5d4630', scale: 1.03 }, night: { x: 7, z: -16 } },
    { id: 'nico', name: 'Nico', x: 20, z: 24, yaw: -1.2, look: { skin: '#96684a', shirt: '#3d5a80', pants: '#6b7f4f', hat: 'cap', hatColor: '#e8c56a', hairColor: '#2a1c12', vest: '#cbb488', boots: '#46677d', shoes: '#46677d', scale: 0.94 }, night: { x: -16, z: 2 } },
    { id: 'dario', name: 'Mang Dario', x: 31, z: 37, yaw: 1.0, look: { skin: '#8a5a3b', shirt: '#2f7f7a', pants: '#5c4a33', hat: 'salakot', hairColor: '#241812', beard: '#241812', vest: '#c96a3c', boots: true, shoes: '#46677d', bag: true }, night: { x: 29.5, z: 35.5 } },
    { id: 'ising', name: 'Lola Ising', x: -5.5, z: -10.5, yaw: 0.9, look: { skin: '#b57f57', shirt: '#a58ad9', pants: '#77649c', hat: 'bun', hair: 'bun', hairColor: '#b9b2a4', hatColor: '#a58ad9', skirt: true, glasses: true, shoes: '#6d4c5a', scale: 0.92 }, night: { x: -7, z: -11 } },
  ];
  const npcs = npcDefs.map(d => makeNPC(scene, d, colliders));
  refs.npcs = npcs;

  // --- wildlife: birds, fish schools, turtle, dolphin
  for (let i = 0; i < 11; i++) {
    const bird = new THREE.Group();
    const wingGeo = new THREE.BoxGeometry(1.15, 0.05, 0.34); wingGeo.translate(0.57, 0, 0);
    const wl = new THREE.Mesh(wingGeo, C('#3d4a55')); wl.position.x = 0;
    const wr = new THREE.Mesh(wingGeo, C('#3d4a55')); wr.scale.x = -1;
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 7, 6), C('#4a5864')); body.scale.z = 1.8;
    const headB = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 6), C('#4a5864'));
    headB.position.set(0, 0.04, 0.32); bird.add(headB);
    const tailF = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.2), C('#3d4a55'));
    tailF.position.set(0, 0.01, -0.34); bird.add(tailF);
    bird.add(wl, wr, body);
    bird.scale.setScalar(1.7);
    // wandering flight loop: a big closed route over village, pier and open
    // sea, so birds travel across the map instead of circling one spot
    const pts = [];
    const bcx = 8 + (rng() - 0.5) * 40, bcz = 14 + (rng() - 0.5) * 40;
    const brx = 55 + rng() * 45, brz = 42 + rng() * 36, bh = 17 + rng() * 13, bph = rng() * Math.PI * 2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + bph;
      const rad = 0.82 + rng() * 0.36;
      pts.push(new THREE.Vector3(bcx + Math.cos(a) * brx * rad, bh + (rng() - 0.5) * 9, bcz + Math.sin(a) * brz * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.6);
    bird.userData = { wl, wr, curve, speed: 0.007 + rng() * 0.007, phase: rng() };
    scene.add(bird); refs.birds.push(bird);
  }
  for (let s = 0; s < 5; s++) {
    const school = new THREE.Group();
    const spec = s % 2 ? FISH_SPECS.tamban : FISH_SPECS.galunggong;
    const fishGeo = schoolFishGeometry(spec);
    const fishMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.55, envMapIntensity: 1.4 });
    const fishes = [];
    for (let i = 0; i < 11; i++) {
      const f = new THREE.Mesh(fishGeo, fishMaterial);
      f.position.set((rng() - 0.5) * 4, (rng() - 0.5) * 0.8, (rng() - 0.5) * 4);
      f.rotation.y = -Math.PI / 2; // head (+X) along the orbit tangent
      f.userData.baseY = f.position.y;
      f.scale.setScalar(0.55 + rng() * 0.4);
      school.add(f); fishes.push(f);
    }
    const cx = s < 2 ? REEF_CENTER.x : 30 + s * 12, cz = s < 2 ? REEF_CENTER.z : -20 - s * 8;
    school.userData = { cx, cz, hx: cx, hz: cz, pool: s < 2 ? 'reef' : 'shore', mig: s < 2 ? { x: -52, z: -52 } : { x: 16, z: 10 }, r: 8 + rng() * 10, speed: 0.12 + rng() * 0.12, phase: rng() * 9, depth: 2.2 + rng() * 1.6, fishes };
    scene.add(school); refs.fishSchools.push(school);
  }
  // shadow schools gliding just under the surface in the shallows, visible
  // through the clear water from the pier and shore (Cast n Chill style)
  for (const [scx, scz, sr] of [[36, 40, 5], [-70, 28, 7]]) {
    const school = new THREE.Group();
    const sGeo = schoolFishGeometry(FISH_SPECS.tamban);
    const sMat = new THREE.MeshBasicMaterial({ color: '#14343e', transparent: true, opacity: 0.65 });
    const fishes = [];
    for (let i = 0; i < 9; i++) {
      const f = new THREE.Mesh(sGeo, sMat);
      f.position.set((rng() - 0.5) * 3.4, (rng() - 0.5) * 0.3, (rng() - 0.5) * 3.4);
      f.rotation.y = -Math.PI / 2;
      f.userData.baseY = f.position.y;
      const ss = 1.05 + rng() * 0.6;
      f.scale.set(ss, ss * 0.4, ss);
      school.add(f); fishes.push(f);
    }
    school.userData = { cx: scx, cz: scz, hx: scx, hz: scz, pool: 'shore', mig: scx < 0 ? { x: -52, z: -52 } : { x: scx, z: scz }, r: sr, speed: 0.1 + rng() * 0.06, phase: rng() * 9, depth: 0.4, fishes, shadow: true };
    scene.add(school); refs.fishSchools.push(school);
  }
  { // turtle (pawikan): domed scuted shell, head with eyes, tapered flippers
    const g = new THREE.Group();
    const shellMat = C('#67784a', 0.75);
    const shell = new THREE.Mesh(jitterGeo(new THREE.SphereGeometry(0.85, 18, 12), 0.03, 4.2), shellMat);
    shell.scale.set(1, 0.46, 1.25); shell.castShadow = true; g.add(shell);
    const scuteMat = C('#55663c', 0.8);
    for (let ring = 0; ring < 3; ring++) { // raised scute plates over the carapace
      const rr = 0.3 + ring * 0.33, yy = 0.36 - ring * 0.09;
      const count = 5 + ring * 2;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + ring * 0.5;
        const sc = new THREE.Mesh(new THREE.SphereGeometry(0.17 - ring * 0.02, 8, 6), scuteMat);
        sc.position.set(Math.cos(a) * rr * 0.85, yy, Math.sin(a) * rr * 1.12);
        sc.scale.set(1, 0.32, 1.25); sc.rotation.y = -a;
        g.add(sc);
      }
    }
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.78, 14, 9), C('#b9bfa0', 0.85));
    belly.scale.set(0.95, 0.3, 1.18); belly.position.y = -0.14; g.add(belly);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.4, 8), C('#8a9a63', 0.8));
    neck.rotation.x = Math.PI / 2 - 0.25; neck.position.set(0, 0.02, 1.0); g.add(neck);
    const head = new THREE.Mesh(jitterGeo(new THREE.SphereGeometry(0.21, 12, 9), 0.015, 8.8), C('#8a9a63', 0.8));
    head.scale.set(0.9, 0.82, 1.15); head.position.set(0, 0.08, 1.28); g.add(head);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), C('#181008', 0.35));
      eye.position.set(sx * 0.15, 0.13, 1.38); g.add(eye);
    }
    for (const [fx, fz] of [[-0.82, 0.62], [0.82, 0.62], [-0.82, -0.62], [0.82, -0.62]]) {
      const fl = new THREE.Mesh(jitterGeo(new THREE.SphereGeometry(0.3, 10, 7), 0.03, fx * 3 + fz), C('#7d8f5c', 0.85));
      fl.scale.set(1.25, 0.22, 0.62);
      fl.position.set(fx, -0.08, fz); fl.rotation.y = fz > 0 ? fx * 0.55 : -fx * 0.55; fl.rotation.z = -fx * 0.12;
      fl.castShadow = true; g.add(fl);
    }
    scene.add(g);
    refs.turtle = { group: g, cx: 46, cz: -38, r: 26, phase: 0 };
  }
  { // dolphin (dolpin): lathed torpedo body, beak, dorsal fin, flukes, leap cycle
    const g = new THREE.Group();
    const inner = new THREE.Group();
    inner.rotation.y = -Math.PI / 2; // fish space (head +X) -> group space (forward +Z)
    const dSpec = { back: '#74828c', belly: '#d8dee2', depth: 1.05, chunk: 1.15 };
    const body = new THREE.Mesh(schoolFishGeometry(dSpec), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25, envMapIntensity: 1.3 }));
    body.scale.setScalar(2.3); body.castShadow = true;
    inner.add(body);
    const dolMat = C('#74828c', 0.4);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.42, 8), dolMat);
    beak.scale.set(1, 1, 0.7); beak.rotation.z = -Math.PI / 2; beak.position.set(1.18, -0.03, 0); inner.add(beak);
    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 7), dolMat);
    dorsal.scale.set(1.5, 1, 0.22); dorsal.rotation.z = 0.35; dorsal.position.set(-0.35, 0.34, 0); inner.add(dorsal);
    for (const sx of [-1, 1]) {
      const pec = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 6), dolMat);
      pec.scale.z = 0.3; pec.rotation.set(sx * 1.15, 0, 0.5); pec.position.set(0.55, -0.18, sx * 0.22); inner.add(pec);
      const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 7), dolMat);
      fluke.scale.z = 0.22; fluke.rotation.set(0, sx * 0.85, 1.85); fluke.position.set(-1.55, 0, sx * 0.2); inner.add(fluke);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), C('#101418', 0.3));
      eye.position.set(0.92, 0.08, sx * 0.17); inner.add(eye);
    }
    g.add(inner);
    scene.add(g);
    refs.dolphin = { group: g, cx: 70, cz: -20, r: 34, phase: 2 };
  }

  refs.dockDeck = { x1: 23, z1: 30, x2: 38, z2: 44, y: 1.24, width: 1.5 };
  const stations = {
    market: { id: 'market', x: 16, z: 7.5, r: 3.4 },
    cook: { id: 'cook', x: 2.6, z: 0.6, r: 3.2 },
    repair: { id: 'repair', x: -18.5, z: 17.5, r: 3.4 },
    sari: { id: 'sari', x: 10, z: 13.5, r: 3.2 },
    home: { id: 'home', x: -5, z: -10.5, r: 3.2 },
    tideboard: { id: 'tideboard', x: 24.5, z: 31.5, r: 3 },
  };

  let animT = 0;
  let animTframe = 0;
  function update(dt, tideH, weatherAmp, nightFactor, weatherType = 'calm', hour = 10) {
    animT += dt;
    const t = animT;
    // water vertices ride the shared wave field; the shader derives its own
    // normals/glitter, so no CPU normal recompute is needed any more
    {
      animTframe++;
      const pos = water.geo.attributes.position;
      const arr = pos.array, base = water.base;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3], z = base[i * 3 + 2];
        arr[i * 3 + 1] = waveHeightAt(x, z, t, weatherAmp);
      }
      pos.needsUpdate = true;
      water.uniforms.uTime.value = t;
      water.uniforms.uWaveAmp.value = weatherAmp;
      water.mesh.position.y = tideH;
    }
    for (const foam of refs.foam) {
      foam.position.y = tideH + 0.07;
      const s = foam.scale.x;
      foam.material.opacity = 0.22 + 0.14 * Math.sin(t * 1.4 + foam.position.x);
      foam.scale.setScalar(s * (1 + Math.sin(t * 0.9 + foam.position.z) * 0.001));
    }
    for (const puff of refs.smoke) {
      const life = (t * 0.14 + puff.userData.phase) % 1;
      puff.position.y = puff.userData.baseY + life * 2.6;
      puff.position.x = puff.userData.x + life * 1.1;
      puff.scale.setScalar(0.5 + life * 1.6);
      puff.material.opacity = 0.32 * (1 - life);
    }
    for (const cloud of refs.clouds) {
      cloud.position.x += cloud.userData.speed * dt * (0.7 + weatherAmp * 0.5);
      if (cloud.position.x > 280) cloud.position.x = -280;
    }
    // a bird may dive-bomb a bait splash (cast or chum) — game sets refs.birdDiveTarget
    if (refs.birdDiveTarget && !refs._birdDive && refs.birds.length) {
      let bi = 0, bd = Infinity;
      refs.birds.forEach((b, i) => { const d = (b.position.x - refs.birdDiveTarget.x) ** 2 + (b.position.z - refs.birdDiveTarget.z) ** 2; if (d < bd) { bd = d; bi = i; } });
      refs._birdDive = { idx: bi, x: refs.birdDiveTarget.x, z: refs.birdDiveTarget.z, t: 0 };
      refs.birdDiveTarget = null;
    }
    if (refs._birdDive) {
      refs._birdDive.t += dt;
      if (refs._birdDive.t > 1.7) refs._birdDive = null;
    }
    for (let bi = 0; bi < refs.birds.length; bi++) {
      const bird = refs.birds[bi];
      const u = bird.userData;
      const uu = (((t * u.speed + u.phase) % 1) + 1) % 1;
      u.curve.getPointAt(uu, bird.position);
      const tan = u.curve.getTangentAt(uu);
      bird.rotation.y = Math.atan2(tan.x, tan.z);
      bird.rotation.z = Math.sin(uu * Math.PI * 4 + u.phase * 9) * 0.16;
      const flapAmp = 0.32 + 0.28 * Math.sin(t * 0.4 + u.phase * 20);
      const flap = Math.sin(t * 7 + u.phase * 40) * flapAmp;
      u.wl.rotation.z = flap; u.wr.rotation.z = -flap;
      if (refs._birdDive && refs._birdDive.idx === bi) {
        const dv = refs._birdDive;
        const k = Math.sin(Math.min(1, dv.t / 1.7) * Math.PI);
        bird.position.x += (dv.x - bird.position.x) * k;
        bird.position.z += (dv.z - bird.position.z) * k;
        bird.position.y = bird.position.y * (1 - k) + (tideH + 0.35) * k;
        const df = Math.sin(t * 16) * 0.15;
        u.wl.rotation.z = df; u.wr.rotation.z = -df;
      }
    }
    for (const mb of refs.mooredBoats) {
      const u = mb.userData;
      const floorY = terrainHeight(u.x, u.z);
      const floatY = tideH - 0.5 + Math.sin(t * 0.9 + u.phase) * 0.07 + Math.sin(t * 0.53 + u.phase * 1.7) * 0.04;
      mb.position.y = Math.max(floorY + 0.28, floatY);
      mb.rotation.z = Math.sin(t * 0.7 + u.phase) * 0.02;
      mb.rotation.x = Math.sin(t * 0.55 + u.phase * 1.3) * 0.015;
    }
    for (const school of refs.fishSchools) {
      const u = school.userData;
      // chum override: drift to the tossed bait, then resume migration/home
      if (u.chum) {
        u.chum.t -= dt;
        if (u.chum.t > 0) {
          u.cx += (u.chum.x - u.cx) * Math.min(1, dt * 0.6);
          u.cz += (u.chum.z - u.cz) * Math.min(1, dt * 0.6);
        } else u.chum = null;
      }
      if (!u.chum && u.hx !== undefined) {
        // rainy-day migration toward sheltered water, home again when it clears
        const mig = (weatherType === 'rainy' || weatherType === 'bagyo') && u.mig ? u.mig : { x: u.hx, z: u.hz };
        u.cx += (mig.x - u.cx) * Math.min(1, dt * 0.025);
        u.cz += (mig.z - u.cz) * Math.min(1, dt * 0.025);
      }
      const a = t * u.speed + u.phase;
      const x = u.cx + Math.cos(a) * u.r, z = u.cz + Math.sin(a) * u.r;
      const floor = terrainHeight(x, z);
      const sy = u.shadow ? Math.max(tideH - 0.32, floor + 0.3) : Math.max(floor + 0.7, tideH - u.depth);
      school.position.set(x, sy, z);
      school.rotation.y = -a;
      if (u.fishes) for (let i = 0; i < u.fishes.length; i++) {
        const f = u.fishes[i];
        f.rotation.y = -Math.PI / 2 + Math.sin(t * 5.2 + i * 1.7 + u.phase) * 0.16; // tail-wiggle swim
        f.position.y = f.userData.baseY + Math.sin(t * 2.1 + i * 2.3) * 0.05;
        if (u.shadow) {
          // occasional joyful breach among the shallows
          const jp = ((t * 0.07 + i * 0.618 + u.phase) % 1 + 1) % 1;
          if (jp < 0.05) {
            const jk = jp / 0.05;
            f.position.y += Math.sin(jk * Math.PI) * 0.55;
            f.rotation.z = Math.cos(jk * Math.PI) * 0.7;
          } else f.rotation.z = 0;
        }
      }
      const visible = tideH - school.position.y > -0.2;
      school.visible = visible && school.position.y < tideH - 0.1;
    }
    { // turtle ellipse, surfaces periodically
      const u = refs.turtle;
      const a = t * 0.045 + u.phase;
      const x = u.cx + Math.cos(a) * u.r, z = u.cz + Math.sin(a) * u.r * 0.7;
      const surf = 0.5 + 0.5 * Math.sin(t * 0.21);
      const y = tideH - 1.5 + surf * 1.45;
      u.group.position.set(x, y, z);
      u.group.rotation.y = -a + Math.PI / 2;
      u.group.rotation.x = (surf - 0.5) * 0.25;
      u.curPos = { x, z, surfacing: surf > 0.72 };
    }
    { // dolphin leap cycle — follows astern while the player trolls
      const u = refs.dolphin;
      const cycle = (t * 0.06 + u.phase) % 1;
      const a = t * 0.05 + u.phase;
      let x = u.cx + Math.cos(a) * u.r, z = u.cz + Math.sin(a) * u.r;
      let yaw = -a;
      if (refs.dolphinFollow) {
        const f = refs.dolphinFollow;
        x = f.x - Math.sin(f.yaw) * 7 + Math.cos(t * 0.7) * 2.5;
        z = f.z - Math.cos(f.yaw) * 7 + Math.sin(t * 0.7) * 2.5;
        yaw = f.yaw + Math.PI / 2 + Math.sin(t * 0.7) * 0.4;
      }
      if (cycle < 0.18) {
        const k = cycle / 0.18;
        u.group.position.set(x, tideH - 0.4 + Math.sin(k * Math.PI) * 1.8, z);
        u.group.rotation.set(Math.cos(k * Math.PI) * 0.7 - 0.2, yaw, 0);
        u.group.visible = true;
      } else {
        u.group.position.set(x, tideH - 1.6, z);
        u.group.visible = false;
      }
    }
    // NPC idle sway
    for (const npc of refs.npcs) {
      npc.armL.rotation.x = Math.sin(t * 0.9 + npc.phase) * 0.12;
      npc.armR.rotation.x = Math.sin(t * 0.9 + npc.phase + 1) * 0.12;
      npc.head.rotation.y = Math.sin(t * 0.4 + npc.phase) * 0.25;
    }
    // night lamps
    const lampI = nightFactor * 1.6;
    for (const m of lampMats) m.emissiveIntensity = lampI;
    if (refs.nightLights) for (const L of refs.nightLights) L.intensity = nightFactor * 14;
    const starF = Math.max(0, (nightFactor - 0.45) / 0.55);
    refs.starMat.opacity = starF * starF * 0.95;
    for (const b of refs.buoys) {
      b.group.position.y = tideH + waveHeightAt(b.x, b.z, t, weatherAmp) - 0.15;
      b.group.rotation.z = Math.sin(t * 1.3 + b.x * 0.3) * 0.08;
      b.group.rotation.x = Math.cos(t * 1.1 + b.z * 0.3) * 0.06;
      if (b.beam) b.beam.visible = refs.raceNext === b.i;
    }
    if (weatherType === 'rainy' || weatherType === 'bagyo') refs._lastRainT = t;
    if (refs.rainbow) {
      const sinceRain = refs._lastRainT === undefined ? 9999 : t - refs._lastRainT;
      const rbTarget = sinceRain < 900 && nightFactor < 0.85 ? 0.55 * (1 - sinceRain / 900) : 0;
      const rbX = hour >= 12 ? 480 : -480;
      refs.rainbow.position.x += (rbX - refs.rainbow.position.x) * Math.min(1, dt * 0.06);
      for (const m of refs.rainbowMats) m.opacity += (rbTarget - m.opacity) * Math.min(1, dt * 0.8);
      refs.rainbow.visible = rbTarget > 0.012;
    }
    if (refs.fireflies) {
      const fp = refs.fireflyPos, fb = refs.fireflyBase;
      for (let i = 0; i < fb.count; i++) {
        fp[i * 3] = fb.pos[i * 3] + Math.sin(t * 0.6 + i * 1.7) * 0.8;
        fp[i * 3 + 1] = fb.pos[i * 3 + 1] + Math.sin(t * 0.9 + i * 2.3) * 0.35;
        fp[i * 3 + 2] = fb.pos[i * 3 + 2] + Math.cos(t * 0.5 + i * 1.3) * 0.8;
      }
      refs.fireflyGeo.attributes.position.needsUpdate = true;
      refs.fireflyMat.opacity = Math.max(0, nightFactor) * (0.65 + 0.3 * Math.sin(t * 2.2));
      refs.fireflies.visible = nightFactor > 0.18;
    }

    // --- round extras: squid at the lamp, legendary marlin, patintero kids, dog tail ---
    for (const bird of refs.birds) bird.visible = weatherType !== 'bagyo';
    if (refs.squidGroup) {
      const sa = refs.squidAnchor;
      const on = !!(sa && sa.active);
      refs.squidGroup.visible = on;
      if (refs.squidMats) for (const m of refs.squidMats) m.emissiveIntensity = on ? 0.5 + Math.sin(t * 2.4) * 0.12 : 0.1;
      if (on) {
        refs.squidGroup.position.set(sa.x, tideH - 0.55 + Math.sin(t * 0.8) * 0.06, sa.z);
        for (const it of refs.squidItems || []) {
          const a = t * it.spd + it.ph;
          it.g.position.set(Math.cos(a) * it.rad, it.yo + Math.sin(t * 1.6 + it.ph) * 0.16, Math.sin(a) * it.rad);
          it.g.rotation.y = -a + (it.spd > 0 ? 0 : Math.PI);
          it.g.rotation.z = Math.sin(t * 2.2 + it.ph) * 0.18;
        }
      }
    }
    if (refs.legMarlin) {
      const lm = refs.legMarlin;
      const active = hour >= 16.3 && hour <= 19.3;
      lm.group.visible = active;
      if (active) {
        const cyc = t % 27;
        if (cyc < 2.6) {
          const k = cyc / 2.6;
          lm.group.position.set(lm.x + k * 8, tideH + Math.sin(k * Math.PI) * 3.6 - 0.5, lm.z + k * 3.5);
          lm.group.rotation.set(-Math.cos(k * Math.PI) * 0.85, Math.atan2(8, 3.5), 0);
        } else {
          const oa = t * 0.05;
          lm.group.position.set(lm.x + Math.cos(oa) * 16, tideH - 2.6, lm.z + Math.sin(oa) * 16);
          lm.group.rotation.set(0, Math.atan2(-Math.sin(oa), Math.cos(oa)) + Math.PI / 2, 0);
        }
      }
    }
    if (refs.kids) {
      const kActive = hour >= 16.9 && hour <= 18.85 && weatherType !== 'bagyo' && weatherType !== 'rainy';
      for (const k of refs.kids) {
        k.group.visible = kActive;
        if (!kActive) continue;
        const px = k.cx + Math.sin(t * 0.5 * k.sp + k.ph) * 2.7;
        const pz = k.cz + Math.cos(t * 0.78 * k.sp + k.ph * 1.7) * 1.6;
        const vx = px - k.group.position.x, vz = pz - k.group.position.z;
        if (Math.abs(vx) + Math.abs(vz) > 0.002) k.group.rotation.y = Math.atan2(vx, vz);
        k.group.position.set(px, terrainHeight(px, pz), pz);
        const sw = Math.sin(t * 9 + k.ph) * 0.7;
        if (k.legL) k.legL.rotation.x = sw;
        if (k.legR) k.legR.rotation.x = -sw;
        if (k.armL) k.armL.rotation.x = -sw * 0.6;
        if (k.armR) k.armR.rotation.x = sw * 0.6;
      }
    }
    if (refs.dog) {
      refs.dog.tail.rotation.y = Math.sin(t * (refs.dog.wag || 1) * 4.2) * 0.55;
    }
    void water;
  }


  // --- race buoys: home dock -> reef -> Verde side -> north -> home (M3) ---
  const BUOY_SPOTS = [[42, 41], [95, 88], [150, 70], [168, -40], [130, -105], [75, -40]];
  refs.buoys = BUOY_SPOTS.map(([x, z], i) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    cyl(g, 0.55, 0.72, 1.1, '#c94f38', 0, 0.3, 0, 10);
    cyl(g, 0.58, 0.58, 0.3, '#f2e4c4', 0, 0.68, 0, 10);
    cyl(g, 0.05, 0.05, 1.6, '#5d3d20', 0, 1.45, 0, 6);
    box(g, 0.72, 0.42, 0.03, '#e8c56a', 0.36, 2.05, 0);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.95, 26, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.position.y = 13; beam.visible = false; g.add(beam);
    return { x, z, i, group: g, beam };
  });
  refs.raceNext = -1;

  // --- sunken banca wreck on the deep reef edge (M2) ---
  {
    const wx = 112, wz = 100, wy = terrainHeight(wx, wz);
    const g = new THREE.Group(); g.position.set(wx, wy + 0.35, wz); g.rotation.set(0.1, 0.8, 0.45); scene.add(g);
    const hullMatW = C('#5d4630', 0.92);
    const hullGeo = new THREE.BoxGeometry(2.0, 0.9, 7.2, 2, 1, 8);
    const hp = hullGeo.attributes.position;
    for (let vi = 0; vi < hp.count; vi++) {
      let vx = hp.getX(vi), vy = hp.getY(vi), vz = hp.getZ(vi);
      const tt = (vz + 3.6) / 7.2;
      if (tt > 0.72) vx *= 1 - Math.pow((tt - 0.72) / 0.28, 1.6) * 0.9;
      if (vy < 0) vx *= 0.62;
      hp.setXYZ(vi, vx, vy, vz);
    }
    hullGeo.computeVertexNormals();
    const hull = new THREE.Mesh(hullGeo, hullMatW); hull.castShadow = true; g.add(hull);
    for (let pi = 0; pi < 4; pi++) {
      const plank = box(g, 0.28, 0.06, 2.4 + pi * 0.3, '#6e5136', -0.8 + pi * 0.5, 0.55 + pi * 0.05, -1.5 + pi);
      plank.rotation.set(0.2 * pi, 0.4 * pi, 0.15);
    }
    const mast = cyl(g, 0.05, 0.07, 4.2, '#6d4c2c', 0.4, 1.4, 0.8, 7);
    mast.rotation.z = 0.9; mast.rotation.x = 0.25;
    box(g, 0.7, 0.5, 0.7, '#7a5c38', -0.3, 0.45, -2.2);
    box(g, 0.6, 0.45, 0.6, '#86653c', 0.25, 0.4, -1.4);
    // loot chest resting on the seabed beside the wreck
    const chestG = new THREE.Group();
    const cx2 = wx + 2.1, cz2 = wz + 1.4;
    chestG.position.set(cx2, terrainHeight(cx2, cz2) + 0.05, cz2); chestG.rotation.y = 0.6; scene.add(chestG);
    box(chestG, 1.05, 0.58, 0.66, '#7a4a26', 0, 0.29, 0);
    const wlPivot = new THREE.Group(); wlPivot.position.set(0, 0.58, -0.33); chestG.add(wlPivot);
    box(wlPivot, 1.05, 0.17, 0.68, '#93683f', 0, 0.085, 0.34);
    box(chestG, 0.16, 0.2, 0.06, '#d9b23c', 0, 0.48, 0.35);
    box(chestG, 0.1, 0.6, 0.7, '#4a2f18', -0.35, 0.32, 0);
    box(chestG, 0.1, 0.6, 0.7, '#4a2f18', 0.35, 0.32, 0);
    refs.wreck = { x: wx, z: wz, chestX: cx2, chestZ: cz2, lidPivot: wlPivot, group: g };
    colliders.push({ x: wx, z: wz, r: 1.9 });
  }

  // --- taklobo (giant clam) dive spots on the reef ---
  refs.clams = [[84, 80], [97, 93], [104, 84]].map(([x, z]) => {
    const g = new THREE.Group();
    g.position.set(x, terrainHeight(x, z) + 0.1, z); g.rotation.y = x * 0.7 + z; scene.add(g);
    const shellMat = C('#cbb9a0', 0.7);
    const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shellMat);
    bottom.scale.set(1, 0.55, 1.25); g.add(bottom);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
    top.scale.set(1, 0.55, 1.25); top.position.set(0, 0.07, -0.12); top.rotation.x = -0.55; g.add(top);
    const pearlM = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#fdf6e8', roughness: 0.25, metalness: 0.1 }));
    pearlM.position.y = 0.1; g.add(pearlM);
    return { x, z, group: g, taken: false };
  });

  // --- rainbow arc that fades in after the rain passes ---
  {
    const g = new THREE.Group(); g.position.set(-480, -245, 0); g.rotation.y = Math.PI / 2; g.visible = false; scene.add(g);
    const cols = ['#ff5a4a', '#ff9a3c', '#ffd94a', '#7fd46a', '#4aa8e8', '#8a6fe8'];
    cols.forEach((c, i) => {
      const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, fog: false });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(438 + i * 8, 6.5, 6, 48, Math.PI), m);
      g.add(arc); refs.rainbowMats.push(m);
    });
    refs.rainbow = g;
  }

  // --- fireflies drifting over the mangrove at night ---
  {
    const N = 70; const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = rng() * Math.PI * 2, rr = 5 + rng() * 17;
      const x = MANGROVE_CENTER.x + Math.cos(a) * rr, z = MANGROVE_CENTER.z + Math.sin(a) * rr;
      pos[i * 3] = x; pos[i * 3 + 1] = terrainHeight(x, z) + 0.6 + rng() * 2.2; pos[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: '#ffe98a', size: 0.16, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
    refs.fireflies = pts; refs.fireflyGeo = geo; refs.fireflyPos = pos;
    refs.fireflyBase = { pos: pos.slice(), count: N }; refs.fireflyMat = mat;
  }

  // --- fiesta bunting + food stall at the plaza (shown on fiesta days) ---
  {
    const g = new THREE.Group(); scene.add(g);
    const tops = [];
    for (const [px, pz] of [[6, -2], [26, -2], [26, 16], [6, 16]]) {
      const py = terrainHeight(px, pz);
      cyl(g, 0.07, 0.09, 4.4, '#6d4c2c', px, py + 2.2, pz, 6);
      tops.push(new THREE.Vector3(px, py + 4.3, pz));
    }
    const flagGeo = new THREE.BufferGeometry();
    flagGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.28, 0, 0, 0.28, 0, 0, 0, -0.55, 0]), 3));
    flagGeo.computeVertexNormals();
    const flagMats = ['#e0653a', '#e8c56a', '#4fae94', '#e07a9a', '#5a8fd9'].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, side: THREE.DoubleSide }));
    for (let s = 0; s < 4; s++) {
      const A = tops[s], Bp2 = tops[(s + 1) % 4];
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const f = k / 12; const v = A.clone().lerp(Bp2, f); v.y -= Math.sin(f * Math.PI) * 0.9; pts.push(v);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.02, 4), C('#8a6a44', 0.9)));
      for (let k = 1; k < 12; k++) {
        const p = curve.getPoint(k / 12), tan = curve.getTangent(k / 12);
        const fl = new THREE.Mesh(flagGeo, flagMats[(k + s) % 5]);
        fl.position.copy(p); fl.rotation.y = Math.atan2(tan.x, tan.z) + Math.PI / 2; g.add(fl);
      }
    }
    const st = new THREE.Group(); st.position.set(21, terrainHeight(21, 3), 3); st.rotation.y = -0.5; g.add(st);
    box(st, 2.6, 1.0, 1.1, '#8a5a33', 0, 0.5, 0);
    for (const sx of [-1.2, 1.2]) for (const sz of [-0.45, 0.45]) cyl(st, 0.04, 0.04, 2.2, '#6d4c2c', sx, 1.1, sz, 6);
    const canopy = box(st, 3.1, 0.08, 1.7, '#c94f38', 0, 2.25, 0); canopy.rotation.z = 0.06;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.5),
      new THREE.MeshStandardMaterial({ map: signTexture('FIESTA!', '#c94f38', '#ffe9c4'), roughness: 0.85 }));
    sign.position.set(0, 1.82, 0.6); st.add(sign);
    g.visible = false;
    refs.fiesta = g;
  }


  // ================= round extras: river, sitio, dog, squid, kids =================
  {
    // river ribbon following the carved channel from the NW hill to the mudflat pool
    const riverMat = new THREE.MeshStandardMaterial({ color: '#4a93ad', roughness: 0.25, metalness: 0.15, transparent: true, opacity: 0.88 });
    const riverPts = [];
    for (let i = 0; i < RIVER_POINTS.length - 1; i++) {
      const [ax, az] = RIVER_POINTS[i], [bx, bz] = RIVER_POINTS[i + 1];
      const len = Math.hypot(bx - ax, bz - az), steps = Math.max(2, Math.round(len / 3));
      for (let k = 0; k < steps; k++) riverPts.push([ax + (bx - ax) * (k / steps), az + (bz - az) * (k / steps)]);
    }
    riverPts.push(RIVER_POINTS[RIVER_POINTS.length - 1]);
    for (let i = 0; i < riverPts.length - 1; i++) {
      const [ax, az] = riverPts[i], [bx, bz] = riverPts[i + 1];
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const segLen = Math.hypot(bx - ax, bz - az) + 0.6;
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.07, segLen), riverMat);
      m.position.set(mx, terrainHeight(mx, mz) + 0.3, mz);
      m.rotation.y = Math.atan2(bx - ax, bz - az);
      m.receiveShadow = true;
      scene.add(m);
    }
    // stepping stones across the river near the village path
    for (const [sx, sz] of [[-50.5, -17], [-49.3, -18.4], [-51.6, -18.8]]) {
      const st = new THREE.Mesh(jitterGeo(new THREE.SphereGeometry(0.55, 9, 7), 0.08, sx), C('#8d8578', 0.95));
      st.scale.y = 0.45; st.position.set(sx, terrainHeight(sx, sz) + 0.28, sz);
      st.castShadow = true; st.receiveShadow = true; scene.add(st);
    }
    // new north-west woodland on the stretched island shoulder
    for (let i = 0; i < 40; i++) {
      const a = Math.PI * (0.95 + rng() * 0.75), rr = 38 + rng() * 46;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (terrainHeight(x, z) < 0.55) continue;
      const pick = rng();
      if (pick < 0.45) palm(scene, x, z, 0.9 + rng() * 0.5, 0.08 + rng() * 0.16);
      else if (pick < 0.75) tree(scene, x, z, 0.9 + rng() * 0.6);
      else bush(scene, x, z, 0.9 + rng() * 0.7);
    }
    // Isla Verde sitio: houses, a mini sari-sari stall, stone path from the beach
    makeHouse(scene, colliders, { x: 136, z: 104, ry: 0.7, wall: '#e8cfa0', roof: '#9a5f3d', w: 4, d: 3.2 });
    makeHouse(scene, colliders, { x: 146, z: 111, ry: -0.5, wall: '#cfe0c8', roof: '#7a6a44', w: 3.6, d: 3 });
    makeHouse(scene, colliders, { x: 131, z: 96, ry: 1.2, wall: '#f2dfba', roof: '#a85f4a', w: 3.8, d: 3 });
    makeHouse(scene, colliders, { x: 153, z: 105, ry: 2.3, wall: '#bcd6e8', roof: '#6d5a3d', w: 3.4, d: 2.8 });
    {
      const stall = new THREE.Group(); stall.position.set(141, terrainHeight(141, 107), 107); stall.rotation.y = 0.8; scene.add(stall);
      cyl(stall, 0.06, 0.07, 2.1, '#7a5a3a', -1.1, 1.05, -0.7, 6); cyl(stall, 0.06, 0.07, 2.1, '#7a5a3a', 1.1, 1.05, -0.7, 6);
      cyl(stall, 0.06, 0.07, 2.1, '#7a5a3a', -1.1, 1.05, 0.7, 6); cyl(stall, 0.06, 0.07, 2.1, '#7a5a3a', 1.1, 1.05, 0.7, 6);
      box(stall, 2.8, 0.1, 1.9, '#a87c4f', 0, 1.0, 0);
      roofPrism(stall, 3.4, 2.5, 0.8, '#b5533c', 0, 2.35, 0);
      box(stall, 0.5, 0.35, 0.4, '#d95f43', -0.6, 1.25, 0.2);
      box(stall, 0.5, 0.35, 0.4, '#e8c56a', 0.3, 1.25, -0.2);
      colliders.push({ x: 141, z: 107, r: 1.8 });
    }
    for (let i = 0; i < 9; i++) {
      const x = 124 + i * 2.1, z = 99 + i * 0.9 + Math.sin(i * 1.7) * 0.7;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.14, 8), C('#9a9082', 0.95));
      st.position.set(x, terrainHeight(x, z) + 0.07, z); st.receiveShadow = true; scene.add(st);
    }
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2, rr = 18 + rng() * 26;
      const x = 150 + Math.cos(a) * rr, z = 95 + Math.sin(a) * rr;
      if (terrainHeight(x, z) < 0.6) continue;
      if (rng() < 0.6) palm(scene, x, z, 0.9 + rng() * 0.5, 0.1 + rng() * 0.18); else tree(scene, x, z, 0.9 + rng() * 0.5);
    }
    // rice terraces stepping down Mt. Verde's south-west face: continuous contour rings
    {
      const greens = ['#5da244', '#6cb04e', '#54963e', '#7fbf58'];
      const flooded = '#93c4bb';
      [8, 12, 16, 20.5, 25].forEach((rr, ring) => {
        const arc = Math.PI * 0.92, steps = 16, step = arc / steps;
        for (let i = 0; i < steps; i++) {
          const a = Math.PI * 0.06 + i * step;
          const x = 164 + Math.cos(a) * rr, z = 84 + Math.sin(a) * rr;
          const col = (i + ring * 3) % 6 === 4 ? flooded : greens[(ring + i) % greens.length];
          const seg = new THREE.Mesh(new THREE.BoxGeometry(rr * step * 1.06, 0.55, 3.1), C(col, 0.9));
          seg.position.set(x, terrainHeight(x, z) + 0.04, z);
          seg.rotation.y = -a + Math.PI / 2;
          seg.castShadow = true; seg.receiveShadow = true;
          scene.add(seg);
        }
      });
    }
    // fishponds (baklad) on Verde's south flat — diked rectangles of still water
    for (const [px2, pz2] of [[140, 126], [153, 126], [140, 137], [153, 137], [166, 131]]) {
      const g = new THREE.Group(); g.position.set(px2, terrainHeight(px2, pz2), pz2); g.rotation.y = (rng() - 0.5) * 0.2; scene.add(g);
      const mud = '#8a6a4a';
      box(g, 9.6, 0.55, 0.7, mud, 0, 0.25, -3.6); box(g, 9.6, 0.55, 0.7, mud, 0, 0.25, 3.6);
      box(g, 0.7, 0.55, 7.9, mud, -4.5, 0.25, 0); box(g, 0.7, 0.55, 7.9, mud, 4.5, 0.25, 0);
      const wtr = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.12, 6.6),
        new THREE.MeshStandardMaterial({ color: '#3f8aa8', roughness: 0.2, metalness: 0.2, transparent: true, opacity: 0.92 }));
      wtr.position.y = 0.42; g.add(wtr);
      colliders.push({ x: px2, z: pz2, r: 4.6 });
    }
    // home yard: drying rack (biladanan) + hammock by Lolo's house
    {
      const rack = new THREE.Group(); rack.position.set(-2.5, terrainHeight(-2.5, -11), -11); rack.rotation.y = 0.5; scene.add(rack);
      for (const [lx, lz] of [[-1.6, -0.3], [1.6, -0.3], [-1.6, 0.3], [1.6, 0.3]]) cyl(rack, 0.045, 0.055, 1.5, '#7a5a3a', lx, 0.75, lz, 6);
      cyl(rack, 0.03, 0.03, 3.4, '#a87c4f', 0, 1.35, -0.3, 6).rotation.z = Math.PI / 2;
      cyl(rack, 0.03, 0.03, 3.4, '#a87c4f', 0, 1.35, 0.3, 6).rotation.z = Math.PI / 2;
      const fishCols = ['#b9c9d4', '#c9a0b8', '#a8bf9a', '#d4b48a', '#9ab8c9'];
      for (let i = 0; i < 5; i++) {
        const hg = new THREE.Group(); hg.position.set(-1.3 + i * 0.65, 1.32, (i % 2 ? 0.3 : -0.3)); hg.rotation.z = Math.PI; rack.add(hg);
        const fb = cyl(hg, 0.015, 0.09, 0.55, fishCols[i], 0, -0.28, 0, 6);
        fb.scale.z = 0.45;
        box(hg, 0.16, 0.14, 0.02, fishCols[i], 0, -0.05, 0);
      }
      colliders.push({ x: -2.5, z: -11, r: 1.9 });
      refs.dryingRack = { x: -2.5, z: -11 };
      const ham = new THREE.Group(); ham.position.set(-9.5, terrainHeight(-9.5, -10), -10); ham.rotation.y = 0.35; scene.add(ham);
      cyl(ham, 0.07, 0.09, 1.5, '#6d4f30', -1.3, 0.75, 0, 7); cyl(ham, 0.07, 0.09, 1.5, '#6d4f30', 1.3, 0.75, 0, 7);
      const clothGeo = new THREE.PlaneGeometry(2.6, 1.0, 10, 2);
      const cp = clothGeo.attributes.position;
      for (let vi = 0; vi < cp.count; vi++) {
        const vx = cp.getX(vi), vy = cp.getY(vi);
        cp.setZ(vi, -Math.sin((vx / 2.6 + 0.5) * Math.PI) * 0.38 - Math.abs(vy) * 0.22);
      }
      clothGeo.computeVertexNormals();
      const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial({ color: '#d98a5a', roughness: 0.95, side: THREE.DoubleSide }));
      cloth.rotation.x = -Math.PI / 2; cloth.position.y = 1.28; cloth.castShadow = true; ham.add(cloth);
      refs.hammock = { x: -9.5, z: -10 };
    }
    // the village dog that waits by the sari-sari store
    {
      const g = new THREE.Group();
      const tan = C('#b98a5a', 0.9), dark = C('#8a6844', 0.9);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 9), tan);
      body.scale.set(0.85, 0.78, 1.35); body.position.y = 0.46; body.castShadow = true; g.add(body);
      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), C('#e3c298', 0.9));
      chest.position.set(0, 0.44, 0.3); g.add(chest);
      const head = new THREE.Group(); head.position.set(0, 0.66, 0.46); g.add(head);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 9), tan); skull.castShadow = true; head.add(skull);
      box(head, 0.17, 0.14, 0.22, C('#e3c298', 0.9), 0, -0.05, 0.2);
      box(head, 0.09, 0.07, 0.05, '#2e2018', 0, -0.02, 0.32);
      box(head, 0.07, 0.05, 0.03, '#241a10', -0.1, 0.05, 0.18); box(head, 0.07, 0.05, 0.03, '#241a10', 0.1, 0.05, 0.18);
      const earL = box(head, 0.09, 0.24, 0.05, dark, -0.19, -0.06, 0.0); earL.rotation.z = 0.25;
      const earR = box(head, 0.09, 0.24, 0.05, dark, 0.19, -0.06, 0.0); earR.rotation.z = -0.25;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 12), C('#c94f38', 0.7));
      collar.position.set(0, 0.52, 0.38); collar.rotation.x = Math.PI / 2 - 0.25; g.add(collar);
      const legs = [];
      for (const [lx, lz] of [[-0.15, 0.24], [0.15, 0.24], [-0.15, -0.26], [0.15, -0.26]]) {
        const hip = new THREE.Group(); hip.position.set(lx, 0.36, lz); g.add(hip);
        cyl(hip, 0.045, 0.038, 0.36, tan, 0, -0.18, 0, 6);
        legs.push(hip);
      }
      const tail = new THREE.Group(); tail.position.set(0, 0.58, -0.44); g.add(tail);
      cyl(tail, 0.028, 0.02, 0.4, dark, 0, 0.14, -0.1, 6).rotation.x = 0.7;
      g.position.set(9.1, terrainHeight(9.1, 8.9), 8.9); // front corner of the sari-sari store (was inside its footprint at 9.5,12.5)
      g.rotation.y = 0.7;
      scene.add(g);
      const dogCol = { x: 9.1, z: 8.9, r: 0.5, dog: true };
      refs.dog = { group: g, head, tail, legs, x: 9.1, z: 8.9, yaw: 0.7, wag: 1, trot: 0, moving: false, col: dogCol };
      colliders.push(dogCol);
    }
    // squid swirling in the lamp light (positions driven from game.js each frame)
    {
      const grp = new THREE.Group(); grp.visible = false; scene.add(grp);
      const items = [];
      const skinM = new THREE.MeshStandardMaterial({ color: '#cf93ad', roughness: 0.45, emissive: '#c26a8e', emissiveIntensity: 0.1 });
      const skinD = new THREE.MeshStandardMaterial({ color: '#a86a86', roughness: 0.55, emissive: '#9c546e', emissiveIntensity: 0.1 });
      refs.squidMats = [skinM, skinD];
      for (let i = 0; i < 14; i++) {
        const sq = new THREE.Group();
        const mantle = cyl(sq, 0.02, 0.16, 0.8, '#cf93ad', 0, 0, 0, 8);
        mantle.material = skinM; mantle.rotation.x = Math.PI / 2; mantle.scale.set(1, 1, 0.8);
        const finL = box(sq, 0.22, 0.02, 0.3, '#a86a86', -0.16, 0, 0.38); finL.rotation.z = 0.5; finL.material = skinD;
        const finR = box(sq, 0.22, 0.02, 0.3, '#a86a86', 0.16, 0, 0.38); finR.rotation.z = -0.5; finR.material = skinD;
        const headS = new THREE.Mesh(new THREE.SphereGeometry(0.13, 9, 7), skinD);
        headS.position.set(0, 0, -0.42); headS.scale.set(0.9, 0.85, 1); sq.add(headS);
        box(sq, 0.05, 0.05, 0.03, '#1c1210', -0.09, 0.03, -0.5); box(sq, 0.05, 0.05, 0.03, '#1c1210', 0.09, 0.03, -0.5);
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const tn = cyl(sq, 0.012, 0.02, 0.42, '#cf93ad', Math.cos(a) * 0.07, Math.sin(a) * 0.06, -0.62, 5);
          tn.material = skinM; tn.rotation.x = Math.PI / 2 + 0.25; tn.rotation.y = a;
        }
        sq.scale.setScalar(0.85 + rng() * 0.4);
        grp.add(sq);
        items.push({ g: sq, rad: 1.6 + rng() * 2.6, spd: (0.5 + rng() * 0.5) * (rng() < 0.5 ? 1 : -1), ph: rng() * 9, yo: (rng() - 0.5) * 0.5 });
      }
      refs.squidGroup = grp; refs.squidItems = items; refs.squidAnchor = { x: 0, z: 0, active: false };
    }
    // the legendary malasugi of Isla Verde — breaches at dusk, mostly a rumour
    {
      const inner = makeFishMesh('malasugi');
      inner.traverse(o => { if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color: '#33506b', roughness: 0.55, flatShading: true }); });
      inner.rotation.y = -Math.PI / 2; // forward +Z after inner yaw
      inner.scale.setScalar(3.1);
      const g = new THREE.Group(); g.add(inner);
      g.rotation.order = 'YXZ';
      g.visible = false;
      scene.add(g);
      refs.legMarlin = { group: g, x: 114, z: 82 };
    }
    // patintero kids in the plaza at dusk + the court lines
    {
      const courtY = terrainHeight(16.5, 13);
      const lineM = C('#f2ead8', 0.9);
      const mkLine = (w, d, x, z, ry = 0) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), lineM);
        m.position.set(x, courtY + 0.03, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m);
      };
      mkLine(6.4, 0.12, 16.5, 11); mkLine(6.4, 0.12, 16.5, 15);
      mkLine(0.12, 4.0, 13.3, 13); mkLine(0.12, 4.0, 19.7, 13); mkLine(0.12, 4.0, 16.5, 13);
      mkLine(3.2, 0.12, 14.9, 13); mkLine(3.2, 0.12, 18.1, 13);
      const kidLooks = [
        { skin: '#c98a5e', shirt: '#e0b13e', pants: '#4a6fa0', hat: 'cap', hatColor: '#c94f38', hairColor: '#241608', scale: 0.72 },
        { skin: '#a8744c', shirt: '#5aa84e', pants: '#8a5a3a', hair: 'long', hairColor: '#241608', scale: 0.68 },
        { skin: '#96684a', shirt: '#e07a9a', pants: '#5d4a7a', hat: 'cap', hatColor: '#4a8ab0', hairColor: '#2e2018', scale: 0.7 },
      ];
      refs.kids = kidLooks.map((look, i) => {
        const p = makePerson(look);
        p.group.position.set(16.5, courtY, 13); p.group.visible = false;
        scene.add(p.group);
        return { ...p, cx: 16.5, cz: 13, sp: 0.9 + i * 0.17, ph: i * 2.2 };
      });
    }
    // things the sea washes up after a bagyo (shown the next morning)
    refs.washLoot = [
      { x: 34, z: 38, amt: 450, kind: 'crate', taken: false, group: null },
      { x: 41, z: 44, amt: 170, kind: 'bottle', taken: false, group: null },
      { x: 28, z: 33, amt: 290, kind: 'sako', taken: false, group: null },
    ].map(w => {
      const g = new THREE.Group(); g.position.set(w.x, terrainHeight(w.x, w.z) + 0.22, w.z); g.visible = false; scene.add(g);
      if (w.kind === 'crate') {
        box(g, 0.9, 0.6, 0.7, '#a87c4f', 0, 0.1, 0);
        box(g, 0.95, 0.12, 0.75, '#7a5a3a', 0, 0.42, 0);
      } else if (w.kind === 'bottle') {
        const b1 = cyl(g, 0.09, 0.11, 0.4, '#5d8a6a', 0, 0, 0, 8); b1.rotation.z = Math.PI / 2;
        cyl(g, 0.035, 0.06, 0.18, '#5d8a6a', 0.26, 0, 0, 6).rotation.z = Math.PI / 2;
      } else {
        const sk = new THREE.Mesh(new THREE.SphereGeometry(0.42, 9, 7), C('#b5a06b', 0.95));
        sk.scale.set(1, 0.62, 0.8); sk.position.y = 0.05; sk.castShadow = true; g.add(sk);
      }
      g.rotation.y = rng() * 3;
      return { ...w, group: g };
    });
  }

  return { colliders, moorings, stations, npcs, refs, update, water };
}
