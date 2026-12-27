import * as THREE from 'three';

const matCache = new Map();
function M(color, rough = 0.85) {
  const k = color + '/' + rough;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, flatShading: true }));
  return matCache.get(k);
}

function part(parent, geo, color, x = 0, y = 0, z = 0, rough = 0.85) {
  const m = new THREE.Mesh(geo, M(color, rough));
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * A hanging limb with real anatomy cues: a root ball at the shoulder/hip,
 * a tapered upper segment, a joint ball (elbow/knee) with a hem cuff, a
 * tapered lower segment with a muscle belly (forearm/calf), and a shaped
 * end — a palm with thumb and finger block for arms, a shoe/boot with toe
 * cap and sole for legs. The pivot rotates at the root; userData.joint
 * rotates at the elbow/knee, so strides bend instead of swinging sticks.
 */
function limb(parent, x, y, upperColor, lowerColor, o = {}) {
  const {
    kind = 'arm', side = 1, z = 0,
    upperLen = 0.28, lowerLen = 0.28,
    rRoot = 0.082, rUpperTop = 0.066, rUpperBottom = 0.05,
    rLowerTop = 0.05, rLowerBottom = 0.036,
    jointColor = null, endColor = null, boot = false,
  } = o;
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  parent.add(pivot);
  const isArm = kind === 'arm';
  // root ball (deltoid / hip) so the limb grows out of the torso volume
  const root = part(pivot, new THREE.SphereGeometry(rRoot, 10, 8), upperColor, 0, 0, 0);
  root.scale.set(isArm ? 1 : 1.08, isArm ? 1.08 : 0.92, 0.95);
  // tapered upper segment (sleeve / trouser thigh), slightly flattened front-back
  const upper = part(pivot, new THREE.CylinderGeometry(rUpperTop, rUpperBottom, upperLen, 9), upperColor, 0, -upperLen / 2, 0);
  upper.scale.z = 0.9;
  // muscle belly on the upper segment
  const belly = part(pivot, new THREE.SphereGeometry(rUpperBottom * 1.18, 9, 7), upperColor, 0, -upperLen * 0.36, isArm ? -0.008 : -0.014);
  belly.scale.set(0.95, 1.7, 0.78);
  // second joint (elbow / knee)
  const joint = new THREE.Group();
  joint.position.set(0, -upperLen, 0);
  pivot.add(joint);
  const jointBall = part(joint, new THREE.SphereGeometry(isArm ? 0.052 : 0.064, 9, 7), jointColor || (isArm ? lowerColor : upperColor), 0, 0, 0);
  jointBall.scale.set(0.95, 0.9, 0.95);
  // hem cuff just above the joint (sleeve end / trouser hem / boot top)
  const cuffR = (isArm ? rUpperBottom : rUpperTop * 0.72) + 0.01;
  const cuff = part(pivot, new THREE.TorusGeometry(cuffR, isArm ? 0.015 : 0.018, 6, 12), upperColor, 0, -upperLen + 0.05, 0);
  cuff.rotation.x = Math.PI / 2; cuff.scale.set(1, 0.92, 1);
  // tapered lower segment (forearm / shin) + muscle belly (forearm / calf)
  const lower = part(joint, new THREE.CylinderGeometry(rLowerTop, rLowerBottom, lowerLen, 9), lowerColor, 0, -lowerLen / 2, 0);
  lower.scale.z = 0.9;
  const calf = part(joint, new THREE.SphereGeometry(rLowerTop * 0.95, 9, 7), lowerColor, 0, -lowerLen * 0.3, isArm ? -0.006 : -0.02);
  calf.scale.set(0.92, 1.65, isArm ? 0.8 : 0.72);
  if (boot) { // rubber boot shaft + rolled cuff ride on the shin (knee stays free)
    const shaft = part(joint, new THREE.CylinderGeometry(0.082, 0.068, lowerLen * 0.92, 10), lowerColor, 0, -lowerLen * 0.44, 0, 0.55);
    shaft.scale.z = 0.94;
    const top = part(joint, new THREE.TorusGeometry(0.084, 0.02, 6, 12), lowerColor, 0, -0.035, 0, 0.55);
    top.rotation.x = Math.PI / 2; top.scale.set(1, 0.94, 1);
  }
  // shaped end group at the wrist / ankle
  const end = new THREE.Group();
  end.position.set(0, -lowerLen, 0);
  joint.add(end);
  const endCol = endColor || lowerColor;
  if (isArm) {
    const palm = part(end, new THREE.SphereGeometry(0.058, 9, 7), endCol, 0, -0.07, 0.004, 0.7);
    palm.scale.set(0.78, 1.18, 0.5);
    const fingers = part(end, new THREE.SphereGeometry(0.05, 8, 6), endCol, 0, -0.135, 0.008, 0.7);
    fingers.scale.set(0.66, 0.78, 0.36);
    const thumb = part(end, new THREE.SphereGeometry(0.027, 8, 6), endCol, -side * 0.046, -0.082, 0.02, 0.7);
    thumb.scale.set(0.7, 1.3, 0.55); thumb.rotation.z = side * 0.55;
    const wrist = part(end, new THREE.CylinderGeometry(rLowerBottom + 0.006, rLowerBottom + 0.002, 0.07, 8), lowerColor, 0, -0.015, 0, 0.7);
    wrist.scale.z = 0.9;
  } else {
    const ankle = part(end, new THREE.SphereGeometry(0.047, 8, 6), lowerColor, 0, -0.01, 0, 0.7);
    ankle.scale.set(0.95, 1, 0.95);
    const shoe = part(end, new THREE.SphereGeometry(0.07, 10, 8), endCol, 0, -0.02, 0.038, 0.6);
    shoe.scale.set(0.82, 0.62, 1.55);
    const toe = part(end, new THREE.SphereGeometry(0.056, 9, 7), endCol, 0, -0.032, 0.128, 0.6);
    toe.scale.set(0.95, 0.55, 1.05);
    const sole = part(end, new THREE.BoxGeometry(0.108, 0.024, 0.245), boot ? '#26333a' : '#4a3826', 0, -0.062, 0.05, 0.9);
    sole.scale.z = 1;
  }
  pivot.userData.joint = joint;
  pivot.userData.knee = joint;
  pivot.userData.elbow = joint;
  pivot.userData.end = end;
  return pivot;
}

const faceCache = new Map();
/** Painted pixel face (16×16 grid on 256px) for a spherical decal shell
 *  wrapped over the front of the skull — square eyes with block pupils,
 *  stepped brows, pixel cheeks/nose and a smile (bearded faces keep the
 *  modelled beard mass; the smile is skipped under it). Glasses drawn in
 *  when worn. No 3D bead eyes, no sphere nose: faces read as drawn pixels. */
function faceTexture(hairColor, hasBeard, glasses) {
  const key = `${hairColor}|${hasBeard ? 1 : 0}|${glasses ? 1 : 0}|v7`;
  if (faceCache.has(key)) return faceCache.get(key);
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  const C = 16; // 16x16 pixel grid
  const P = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x * C, y * C, w * C, h * C); };
  const shade = 'rgba(96,52,24,0.28)';
  // soft forehead light + jaw shade (keeps the shell from looking flat)
  P(4, 1.6, 8, 1.6, 'rgba(255,236,205,0.20)');
  P(5, 13.8, 6, 1.4, 'rgba(96,52,24,0.16)');
  // ears peeking at the shell edges
  P(0.9, 7.8, 0.8, 1.8, 'rgba(150,84,48,0.55)'); P(14.3, 7.8, 0.8, 1.8, 'rgba(150,84,48,0.55)');
  // warm cheeks: soft radial blush, no hard edges
  for (const cx of [3.8, 12.2]) {
    const gr = g.createRadialGradient(cx * C, 9.8 * C, 0.2 * C, cx * C, 9.8 * C, 1.5 * C);
    gr.addColorStop(0, 'rgba(232,130,96,0.13)');
    gr.addColorStop(1, 'rgba(232,130,96,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(cx * C, 9.8 * C, 1.5 * C, 0, Math.PI * 2); g.fill();
  }
  // brows: thick, gently arched, sitting on the brow bone
  for (const cx of [5, 11]) {
    g.strokeStyle = hairColor; g.lineCap = 'round'; g.lineWidth = 0.46 * C;
    g.beginPath();
    g.moveTo((cx - 1.6) * C, 5.25 * C);
    g.quadraticCurveTo(cx * C, 4.55 * C, (cx + 1.6) * C, 5.3 * C);
    g.stroke();
    P(cx - 1.6, 5.62, 3.2, 0.32, 'rgba(96,52,24,0.10)'); // brow-bone shadow
  }
  // eyes: almond whites, centred iris + pupil + catchlight, lash line, lid crease
  for (const cx of [5, 11]) {
    P(cx - 1.45, 6.5, 2.9, 0.26, 'rgba(96,52,24,0.13)'); // lid crease
    // almond white (blocky corners, pixel-friendly)
    P(cx - 0.85, 6.5, 1.7, 1.0, '#fff7ea');
    P(cx - 1.25, 6.85, 2.5, 0.4, '#fff7ea');
    // iris + pupil, centred (no sideways gaze)
    g.fillStyle = '#4a2c14';
    g.beginPath(); g.arc(cx * C, 6.98 * C, 0.5 * C, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#170c04';
    g.beginPath(); g.arc(cx * C, 6.98 * C, 0.3 * C, 0, Math.PI * 2); g.fill();
    P(cx - 0.11, 6.66, 0.22, 0.28, 'rgba(255,255,255,0.95)'); // catchlight, centred so the gaze stays level
    // upper lash line + soft lower lid
    g.strokeStyle = 'rgba(43,24,10,0.58)'; g.lineWidth = 0.22 * C; g.lineCap = 'round';
    g.beginPath(); g.moveTo((cx - 1.5) * C, 6.55 * C); g.quadraticCurveTo(cx * C, 5.95 * C, (cx + 1.5) * C, 6.55 * C); g.stroke();
    P(cx - 1.15, 7.8, 2.3, 0.2, 'rgba(96,52,24,0.14)');
  }
  // nose: faint nostril curve + whisper of base shadow (no bridge bars — they read as stripes)
  g.strokeStyle = 'rgba(96,52,24,0.17)'; g.lineWidth = 0.16 * C; g.lineCap = 'round';
  g.beginPath(); g.arc(7.45 * C, 9.95 * C, 0.48 * C, 0.25 * Math.PI, 0.95 * Math.PI); g.stroke();
  g.beginPath(); g.arc(8.55 * C, 9.95 * C, 0.48 * C, 0.05 * Math.PI, 0.78 * Math.PI); g.stroke();
  P(6.95, 10.35, 2.1, 0.24, 'rgba(96,52,24,0.08)');
  // mouth: a gentle smile on clean-shaven faces (the beard mesh carries bearded faces)
  if (!hasBeard) {
    g.strokeStyle = 'rgba(138,66,48,0.85)'; g.lineWidth = 0.24 * C; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(5.6 * C, 11.2 * C);
    g.quadraticCurveTo(8 * C, 12.05 * C, 10.4 * C, 11.1 * C);
    g.stroke();
    P(7.2, 11.95, 1.6, 0.26, 'rgba(255,183,150,0.40)'); // lower-lip light
  }
  if (glasses) {
    g.strokeStyle = '#33241a'; g.lineWidth = 5;
    g.strokeRect(2.9 * C, 5.2 * C, 4.2 * C, 3.6 * C);
    g.strokeRect(8.9 * C, 5.2 * C, 4.2 * C, 3.6 * C);
    g.beginPath(); g.moveTo(7.1 * C, 6.6 * C); g.lineTo(8.9 * C, 6.6 * C); g.stroke();
    g.beginPath(); g.moveTo(2.9 * C, 6.4 * C); g.lineTo(0, 6.2 * C); g.stroke();
    g.beginPath(); g.moveTo(13.1 * C, 6.4 * C); g.lineTo(16 * C, 6.2 * C); g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  faceCache.set(key, tex);
  return tex;
}

/**
 * Soft faceted low-poly person (forward is +Z): rounded forms carried at
 * low segment counts with flat shading — faceted like a hand-made low-poly
 * indie model, neither smooth clay nor voxel boxes — with a painted pixel
 * face shell instead of modelled eyes/nose. Options: skin, shirt, pants,
 * hat ('salakot'|'cap'|'helmet'|'none'), skirt, hair ('short'|'long'|'bun'),
 * hairColor, hatColor, shoes, apron, bag, glasses, necklace, scale,
 * beard (colour string or true), vest (colour string or true),
 * boots (colour string or true).
 */
export function makePerson(o = {}) {
  const {
    skin = '#8d5a3b', shirt = '#3f7f8c', pants = '#5b4a35', hat = 'salakot',
    skirt = false, hair = 'short', hairColor = '#2a1c12', hatColor = null,
    shoes = '#6b4632', apron = false, bag = false, glasses = false,
    necklace = false, scale = 1, beard = null, vest = false, boots = false,
  } = o;
  const bootCol = boots === true ? '#46677d' : boots; // false when not booted
  const g = new THREE.Group();

  // --- legs: trouser thigh, skin shin or rubber boot, shaped shoe/boot foot
  const shinCol = bootCol || skin;
  const footCol = bootCol || shoes;
  const legOpts = { kind: 'leg', upperLen: 0.37, lowerLen: 0.34, rRoot: 0.098, rUpperTop: 0.102, rUpperBottom: 0.07, rLowerTop: 0.064, rLowerBottom: 0.042, jointColor: bootCol ? pants : pants, endColor: footCol, boot: !!bootCol };
  const legL = limb(g, -0.115, 0.8, pants, shinCol, { ...legOpts, side: -1 });
  const legR = limb(g, 0.115, 0.8, pants, shinCol, { ...legOpts, side: 1 });

  // --- body
  const body = new THREE.Group();
  body.position.y = 0.78;
  g.add(body);
  const pelvis = part(body, new THREE.CylinderGeometry(0.21, 0.235, 0.24, 10), pants, 0, 0.08, 0);
  pelvis.scale.z = 0.78;
  const torso = part(body, new THREE.CylinderGeometry(0.2, 0.245, 0.56, 10), shirt, 0, 0.42, 0, 0.92);
  torso.scale.z = 0.8;
  const belly = part(body, new THREE.SphereGeometry(0.215, 10, 8), shirt, 0, 0.24, 0.01, 0.92);
  belly.scale.set(0.98, 0.78, 0.74);
  const shoulders = part(body, new THREE.SphereGeometry(0.2, 10, 8), shirt, 0, 0.66, 0, 0.92);
  shoulders.scale.set(1.18, 0.55, 0.78);
  const collar = part(body, new THREE.TorusGeometry(0.105, 0.032, 6, 12), shirt, 0, 0.72, 0.01, 0.92);
  collar.rotation.x = Math.PI / 2 - 0.25;
  // buttons + pocket
  part(body, new THREE.SphereGeometry(0.02, 8, 6), '#3a2a1c', 0, 0.52, 0.185, 0.6);
  part(body, new THREE.BoxGeometry(0.11, 0.1, 0.025), shirt, -0.11, 0.5, 0.16, 0.95);

  if (vest) {
    // Fishing vest: wrap panel over the shirt with zipper, bellows
    // pockets with flaps, collar and hem band.
    const vc = vest === true ? '#d8c49a' : vest;
    const vGeo = new THREE.CylinderGeometry(0.224, 0.264, 0.5, 10, 1, true);
    const vp = part(body, vGeo, vc, 0, 0.42, 0, 0.95);
    vp.scale.z = 0.82;
    vp.material = vp.material.clone(); vp.material.side = THREE.DoubleSide;
    const hemGeo = new THREE.CylinderGeometry(0.262, 0.266, 0.05, 10, 1, true);
    const hemM = part(body, hemGeo, '#b39d72', 0, 0.185, 0, 0.95);
    hemM.scale.z = 0.82; hemM.material = hemM.material.clone(); hemM.material.side = THREE.DoubleSide;
    const zip = part(body, new THREE.BoxGeometry(0.035, 0.44, 0.022), '#8a7a5c', 0, 0.42, 0.202, 0.7);
    zip.rotation.x = -0.07;
    for (const sx of [-1, 1]) {
      for (const [py, pr] of [[0.52, 0.232], [0.3, 0.252]]) {
        const th = Math.asin(0.13 / pr);
        const pz = pr * Math.cos(th) * 0.82;
        const pk = part(body, new THREE.BoxGeometry(0.115, 0.13, 0.032), vc, sx * 0.13, py, pz + 0.006, 0.95);
        pk.rotation.y = -sx * th; pk.rotation.x = -0.07;
        const flap = part(body, new THREE.BoxGeometry(0.12, 0.045, 0.036), '#b39d72', sx * 0.13, py + 0.075, pz + 0.008, 0.95);
        flap.rotation.y = -sx * th; flap.rotation.x = -0.07;
      }
    }
    const vcollar = part(body, new THREE.TorusGeometry(0.145, 0.032, 6, 12), '#c2ab80', 0, 0.685, 0.005, 0.95);
    vcollar.rotation.x = Math.PI / 2 - 0.18; vcollar.scale.set(1, 0.85, 1);
  }

  if (skirt) {
    const sk = part(body, new THREE.CylinderGeometry(0.235, 0.35, 0.5, 10), pants, 0, 0.16, 0, 0.95);
    sk.scale.z = 0.85;
    const hem = part(body, new THREE.TorusGeometry(0.345, 0.022, 6, 16), pants, 0, -0.08, 0, 0.95);
    hem.rotation.x = Math.PI / 2; hem.scale.set(1, 0.85, 1);
  }

  if (apron) {
    // cloth panel wrapped around the front of the torso (open cylinder segment)
    const apGeo = new THREE.CylinderGeometry(0.265, 0.305, 0.46, 10, 1, true, -0.88, 1.76);
    const ap = part(body, apGeo, '#fdf6e3', 0, 0.36, 0.01, 0.95);
    ap.scale.z = 0.82;
    ap.material = ap.material.clone();
    ap.material.side = THREE.DoubleSide;
    // waistband + hem bands in a deeper cream so the panel reads as cloth
    for (const [by, br] of [[0.565, 0.272], [0.155, 0.312]]) {
      const bandGeo = new THREE.CylinderGeometry(br, br + 0.004, 0.05, 10, 1, true, -0.88, 1.76);
      const band = part(body, bandGeo, '#ecd9ac', 0, by, 0.01, 0.95);
      band.scale.z = 0.82;
      band.material = band.material.clone();
      band.material.side = THREE.DoubleSide;
    }
    const pocket = part(body, new THREE.BoxGeometry(0.16, 0.13, 0.032), '#e0c48d', 0, 0.28, 0.26, 0.95);
    pocket.rotation.x = -0.06;
  }
  if (bag) {
    const strap = part(body, new THREE.BoxGeometry(0.065, 0.62, 0.02), '#7a5230', 0, 0.42, 0.19, 0.95);
    strap.rotation.z = 0.62;
    const satchel = part(body, new THREE.BoxGeometry(0.25, 0.21, 0.11), '#9a6b40', 0.28, 0.1, 0.07, 0.95);
    satchel.rotation.y = -0.25;
    const flap = part(body, new THREE.BoxGeometry(0.26, 0.1, 0.12), '#7a5230', 0.28, 0.19, 0.07, 0.95);
    flap.rotation.y = -0.25;
    part(body, new THREE.SphereGeometry(0.028, 8, 6), '#e8c56a', 0.28, 0.13, 0.135, 0.5);
  }
  if (necklace) {
    const n = part(body, new THREE.TorusGeometry(0.125, 0.016, 6, 14), '#e8c56a', 0, 0.66, 0.03, 0.45);
    n.rotation.x = Math.PI / 2 - 0.35;
    part(body, new THREE.SphereGeometry(0.032, 8, 6), '#d9a441', 0, 0.6, 0.16, 0.45);
  }

  // --- arms: sleeve upper arm, skin forearm, palm + thumb + fingers,
  // pivoting on the body group (local y 0.59 = world 1.37) so the torso's
  // bob and roll carry the shoulders instead of the arms detaching
  const armOpts = { kind: 'arm', upperLen: 0.27, lowerLen: 0.28, rRoot: 0.084, rUpperTop: 0.07, rUpperBottom: 0.052, rLowerTop: 0.052, rLowerBottom: 0.037, jointColor: skin, endColor: skin, z: 0.005 };
  const armL = limb(body, -0.275, 0.59, shirt, skin, { ...armOpts, side: -1 });
  const armR = limb(body, 0.275, 0.59, shirt, skin, { ...armOpts, side: 1 });

  // --- neck + head (group so idle animation can turn it)
  part(g, new THREE.CylinderGeometry(0.072, 0.082, 0.16, 8), skin, 0, 1.44, 0, 0.7);
  const head = new THREE.Group();
  head.position.y = 1.52;
  head.scale.setScalar(1.06); // slightly oversized cartoon head
  g.add(head);
  const skull = part(head, new THREE.SphereGeometry(0.215, 12, 9), skin, 0, 0.1, 0, 0.65);
  skull.scale.set(0.92, 1.06, 0.95);
  const jaw = part(head, new THREE.SphereGeometry(0.16, 10, 8), skin, 0, -0.02, 0.045, 0.65);
  jaw.scale.set(0.88, 0.78, 0.82);
  part(head, new THREE.SphereGeometry(0.05, 8, 6), skin, -0.195, 0.08, 0, 0.65).scale.set(0.55, 1, 0.85);
  part(head, new THREE.SphereGeometry(0.05, 8, 6), skin, 0.195, 0.08, 0, 0.65).scale.set(0.55, 1, 0.85);
  // painted pixel face: spherical decal shell over the front of the skull
  // (patch centred on +Z: phi around PI/2, theta band across the face)
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTexture(hairColor, !!beard, glasses), roughness: 0.65, metalness: 0,
    alphaTest: 0.08, flatShading: true,
  });
  const faceShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.224, 12, 9, Math.PI / 2 - 0.75, 1.5, 0.72, 1.65), faceMat);
  faceShell.position.set(0, 0.1, 0);
  faceShell.scale.set(0.92, 1.06, 0.95);
  faceShell.castShadow = false; faceShell.receiveShadow = true;
  head.add(faceShell);
  if (beard) {
    // bushy fisher beard: main mass + chin + sideburns, mustache above lip
    const bc = beard === true ? '#6b4632' : beard;
    const bMain = part(head, new THREE.SphereGeometry(0.165, 10, 8), bc, 0, -0.07, 0.075, 0.95);
    bMain.scale.set(0.98, 1.12, 0.82);
    const bChin = part(head, new THREE.SphereGeometry(0.125, 9, 7), bc, 0, -0.175, 0.055, 0.95);
    bChin.scale.set(0.95, 1.0, 0.75);
    for (const sx of [-1, 1]) {
      const sb = part(head, new THREE.SphereGeometry(0.07, 8, 6), bc, sx * 0.155, 0.0, 0.03, 0.95);
      sb.scale.set(0.6, 1.35, 0.85);
      const mo = part(head, new THREE.SphereGeometry(0.046, 8, 6), bc, sx * 0.048, -0.006, 0.188, 0.95);
      mo.scale.set(1.35, 0.55, 0.6); mo.rotation.z = sx * 0.35;
    }
  }

  // --- hair
  const hairCapMesh = part(head, new THREE.SphereGeometry(0.225, 11, 8), hairColor, 0, 0.165, -0.045, 0.8);
  hairCapMesh.scale.set(0.96, 1.02, 0.99);
  if (hat === 'cap') { // hair only peeks out under the cap, not a full ball
    hairCapMesh.position.set(0, 0.115, -0.06);
    hairCapMesh.scale.set(0.97, 0.78, 0.99);
  }
  if (hair === 'long') {
    const back = part(head, new THREE.SphereGeometry(0.2, 10, 8), hairColor, 0, -0.14, -0.155, 0.85);
    back.scale.set(0.95, 1.3, 0.55);
    for (const sx of [-1, 1]) {
      const lock = part(head, new THREE.SphereGeometry(0.07, 8, 6), hairColor, sx * 0.185, -0.12, -0.02, 0.85);
      lock.scale.set(1, 1.9, 1);
    }
  } else if (hair === 'bun') {
    part(head, new THREE.SphereGeometry(0.105, 9, 7), hairColor, 0, 0.3, -0.155, 0.8);
    const tie = part(head, new THREE.TorusGeometry(0.072, 0.02, 6, 12), hatColor || '#d96a3c', 0, 0.245, -0.1, 0.8);
    tie.rotation.x = 0.8;
  }

  // --- hats
  if (hat === 'salakot') {
    const hg = new THREE.Group();
    hg.position.set(0, 0.29, 0.01); hg.rotation.set(0.08, 0, 0.05);
    head.add(hg);
    part(hg, new THREE.ConeGeometry(0.47, 0.27, 11), '#dcb877', 0, 0.05, 0, 1);
    const rim = part(hg, new THREE.TorusGeometry(0.465, 0.028, 6, 16), '#c9a45c', 0, -0.07, 0, 1);
    rim.rotation.x = Math.PI / 2;
    part(hg, new THREE.SphereGeometry(0.05, 8, 6), '#b98d4a', 0, 0.2, 0, 1);
    const band = part(hg, new THREE.TorusGeometry(0.27, 0.022, 6, 14), '#a33b2e', 0, -0.01, 0, 0.9);
    band.rotation.x = Math.PI / 2;
  } else if (hat === 'cap') {
    const c = hatColor || '#3f7f8c';
    const dome = part(head, new THREE.SphereGeometry(0.23, 11, 7, 0, Math.PI * 2, 0, Math.PI * 0.52), c, 0, 0.208, 0.01, 0.85);
    dome.scale.set(1, 0.82, 1);
    const brim = part(head, new THREE.SphereGeometry(0.16, 10, 6), c, 0, 0.178, 0.26, 0.85);
    brim.scale.set(1.08, 0.18, 1.38); brim.rotation.x = 0.04;
    part(head, new THREE.SphereGeometry(0.035, 8, 6), '#fdf6e3', 0, 0.37, 0.01, 0.8);
  } else if (hat === 'helmet') {
    const dome = part(head, new THREE.SphereGeometry(0.245, 11, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), '#e8b23c', 0, 0.17, 0, 0.55);
    dome.scale.set(1, 0.85, 1);
    part(head, new THREE.BoxGeometry(0.085, 0.025, 0.3), '#b5502e', 0, 0.375, 0, 0.6);
    const rim = part(head, new THREE.TorusGeometry(0.245, 0.022, 6, 14), '#c9982e', 0, 0.13, 0, 0.6);
    rim.rotation.x = Math.PI / 2;
  }

  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.scale.setScalar(scale);
  return { group: g, legL, legR, armL, armR, head, torso, body };
}
