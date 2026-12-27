import * as THREE from 'three';
import { terrainHeight } from '../world/Terrain.js';
import { waveHeightAt } from '../world/WorldBuilder.js';
import { canTieBoat, alignmentOf, TIE_MAX_DIST } from './DockingRules.js';
import { woodTexture, plankTexture } from '../world/textures.js';

function taperedHullGeometry() {
  // Philippine motor bangka hull: long, narrow and shallow, pointed bow,
  // slightly pinched + upturned stern, low freeboard (it beaches on sand).
  const geo = new THREE.BoxGeometry(1.55, 0.72, 6.6, 4, 1, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = (z + 3.3) / 6.6; // 0 stern → 1 bow
    let widthScale = 1;
    if (t > 0.7) widthScale = 1 - Math.pow((t - 0.7) / 0.3, 1.5) * 0.92; // pointed bow
    if (t < 0.1) widthScale = 0.78 + (t / 0.1) * 0.22; // pinched stern quarters
    x *= widthScale;
    if (y < 0) x *= 0.55; // narrow keel plank
    if (y < 0 && t > 0.78) y += (t - 0.78) * 1.1; // bow keel rises to the prow
    if (y < 0 && t < 0.12) y += (0.12 - t) * 1.2; // stern lifts clear for the shaft
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function nameTexture(text) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 110;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 512, 110);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,244,214,0.95)';
  const draw = () => {
    g.clearRect(0, 0, 512, 110);
    g.font = '700 74px Fredoka, "Trebuchet MS", sans-serif';
    try { g.letterSpacing = '6px'; } catch { /* older canvas */ }
    g.fillText(text, 256, 58);
  };
  draw();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  if (document.fonts?.ready) document.fonts.ready.then(() => { draw(); tex.needsUpdate = true; });
  return tex;
}

export class BoatController {
  constructor(scene) {
    this.group = new THREE.Group();
    this.speed = 0; this.throttle = 0;
    this.engineOn = false;
    this._pullPhase = 0; this._pullStarted = false;
    this._rotorAngle = 0; this._steerAngle = 0;
    this.grounded = false; this.scrapeWarnT = 0;
    this.hullMat = new THREE.MeshStandardMaterial({ color: '#2e6f8e', map: plankTexture(), roughness: 0.5, metalness: 0.08, envMapIntensity: 1.15 });
    const wood = new THREE.MeshStandardMaterial({ color: '#bd9868', map: woodTexture(), roughness: 0.88, envMapIntensity: 0.7 });
    const bamboo = new THREE.MeshStandardMaterial({ color: '#b5a06b', roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: '#33393d', roughness: 0.6, metalness: 0.3 });

    const hull = new THREE.Mesh(taperedHullGeometry(), this.hullMat);
    hull.castShadow = true; hull.receiveShadow = true; this.group.add(hull);
    const addPole = (a, b, r, mat, parent = this.group) => {
      const d = b.clone().sub(a); const len = d.length();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 7), mat);
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      m.castShadow = true; parent.add(m); return m;
    };
    // low plank deck + forepeak, with darker floorboard strips
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 5.0), wood);
    deck.position.set(0, 0.34, -0.15); deck.receiveShadow = true; this.group.add(deck);
    const foreDeck = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.07, 1.15), wood);
    foreDeck.position.set(0, 0.4, 2.55); foreDeck.rotation.x = -0.07; this.group.add(foreDeck);
    const floorMat = new THREE.MeshStandardMaterial({ color: '#8a6b45', map: woodTexture(), roughness: 0.95 });
    for (const fx of [-0.36, 0, 0.36]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 4.5), floorMat);
      strip.position.set(fx, 0.385, -0.25); strip.receiveShadow = true; this.group.add(strip);
    }
    // gunwale rails + angled bow rails, raised prow and stern posts
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 5.3), wood);
      rail.position.set(sx * 0.72, 0.39, -0.3); rail.castShadow = true; this.group.add(rail);
      const bowRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.6), wood);
      bowRail.position.set(sx * 0.47, 0.43, 2.62); bowRail.rotation.y = -sx * 0.5; bowRail.castShadow = true; this.group.add(bowRail);
    }
    const bowPost = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.8, 0.2), this.hullMat);
    bowPost.position.set(0, 0.62, 3.16); bowPost.rotation.x = -0.42; bowPost.castShadow = true; this.group.add(bowPost);
    const sternPost = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.66, 0.2), this.hullMat);
    sternPost.position.set(0, 0.55, -3.2); sternPost.rotation.x = 0.38; sternPost.castShadow = true; this.group.add(sternPost);
    // passenger thwarts
    for (const sz of [1.85, -0.05]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.07, 0.42), wood);
      seat.position.set(0, 0.48, sz); seat.castShadow = true; this.group.add(seat);
    }
    // HELM PERCH: raised storage box/thwart just forward of the engine —
    // this is where the bangkero sits, tiller pole in his right hand
    const helmBox = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.42, 0.56), wood);
    helmBox.position.set(0.1, 0.6, -0.92); helmBox.castShadow = true; helmBox.receiveShadow = true; this.group.add(helmBox);
    const helmTop = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.07, 0.64), floorMat);
    helmTop.position.set(0.1, 0.845, -0.92); helmTop.castShadow = true; this.group.add(helmTop);
    // name plates (grandfather's 'Bituin') — painted flush on the hull: both
    // sides amidships where the hull is full-width, plus across the stern
    const nameMat = new THREE.MeshBasicMaterial({ map: nameTexture('BITUIN'), transparent: true });
    for (const sx of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.28), nameMat);
      plate.position.set(sx * 0.783, 0.12, 0.45); plate.rotation.y = sx * Math.PI / 2;
      this.group.add(plate);
    }
    const sternPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.26), nameMat);
    sternPlate.position.set(0, 0.2, -3.32); sternPlate.rotation.y = Math.PI;
    this.group.add(sternPlate);
    // katig (double outriggers): two bamboo crossbeams lashed to tapered
    // log floats, each beam braced diagonally to the float
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#6e5636', roughness: 1 });
    for (const pz of [1.25, -1.55]) { // full-width crossbeams, lashed at the gunwales
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.9, 8), bamboo);
      beam.rotation.z = Math.PI / 2; beam.position.set(0, 0.46, pz); beam.castShadow = true;
      this.group.add(beam);
    }
    for (const sx of [-1, 1]) {
      addPole(new THREE.Vector3(sx * 0.62, 0.42, 1.25), new THREE.Vector3(sx * 2.55, 0.18, 0.55), 0.042, bamboo);
      addPole(new THREE.Vector3(sx * 0.62, 0.42, -1.55), new THREE.Vector3(sx * 2.55, 0.18, -1.35), 0.042, bamboo);
      addPole(new THREE.Vector3(sx * 0.62, 0.42, 1.25), new THREE.Vector3(sx * 2.55, 0.18, -1.35), 0.038, bamboo);
      addPole(new THREE.Vector3(sx * 0.62, 0.42, -1.55), new THREE.Vector3(sx * 2.55, 0.18, 0.55), 0.038, bamboo);
      const floatM = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 4.4, 9), bamboo);
      floatM.rotation.x = Math.PI / 2; floatM.position.set(sx * 2.55, 0.14, -0.4); floatM.castShadow = true;
      this.group.add(floatM);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.55, 9), bamboo);
      nose.rotation.x = Math.PI / 2; nose.position.set(sx * 2.55, 0.14, 2.05); nose.castShadow = true; this.group.add(nose);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.5, 9), bamboo);
      tail.rotation.x = -Math.PI / 2; tail.position.set(sx * 2.55, 0.14, -2.82); tail.castShadow = true; this.group.add(tail);
      for (const pz of [1.25, -1.55]) {
        const lash = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.028, 6, 12), ropeMat);
        lash.position.set(sx * 2.55, 0.32, pz); lash.castShadow = true; this.group.add(lash);
      }
    }
    // ENGINE on its wooden block just aft of amidships (the classic small
    // motorbanca layout) — NOT hung on the transom. Long exposed shaft runs
    // back and down to the prop; rudder post + bamboo tiller at the stern.
    this.engineGroup = new THREE.Group();
    this.engineGroup.position.set(0, 0, -1.52);
    this.group.add(this.engineGroup);
    const engineMount = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.98), wood);
    engineMount.position.set(0, 0.52, 0); engineMount.castShadow = true; engineMount.receiveShadow = true; this.engineGroup.add(engineMount);
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.46, 0.66), dark);
    engine.position.set(0, 0.9, 0); engine.castShadow = true; this.engineGroup.add(engine);
    const engineHead = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.17, 0.5), new THREE.MeshStandardMaterial({ color: '#4a5158', roughness: 0.45, metalness: 0.45 }));
    engineHead.position.set(0, 1.2, 0); engineHead.castShadow = true; this.engineGroup.add(engineHead);
    const fuelTank = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.48, 10), new THREE.MeshStandardMaterial({ color: '#b5502e', roughness: 0.5, metalness: 0.3 }));
    fuelTank.rotation.z = Math.PI / 2; fuelTank.position.set(0, 1.3, -0.08); fuelTank.castShadow = true; this.engineGroup.add(fuelTank);
    // recoil pull-start on the starboard face of the block (the side the
    // helmsman reaches back to): spun housing with vent slots + marker, a
    // cord running to a T-handle. You grab the handle and yank — the cord
    // flies out, housing spins, and only then does the makina catch.
    const recoilG = new THREE.Group();
    recoilG.position.set(0.3, 0.92, 0.02);
    recoilG.rotation.y = Math.PI / 2; // face +X (starboard)
    this.engineGroup.add(recoilG); this._recoilSpin = recoilG;
    const recoilMat = new THREE.MeshStandardMaterial({ color: '#22262a', roughness: 0.55, metalness: 0.35 });
    const recoilBody = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 14), recoilMat);
    recoilBody.rotation.x = Math.PI / 2; recoilBody.castShadow = true; recoilG.add(recoilBody);
    const recoilRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.026, 6, 18), new THREE.MeshStandardMaterial({ color: '#454d54', roughness: 0.45, metalness: 0.4 }));
    recoilRing.position.z = 0.04; recoilG.add(recoilRing);
    const recoilCap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 10), new THREE.MeshStandardMaterial({ color: '#565f66', roughness: 0.4, metalness: 0.5 }));
    recoilCap.rotation.x = Math.PI / 2; recoilCap.position.z = 0.045; recoilG.add(recoilCap);
    for (let vi = 0; vi < 6; vi++) {
      const va = vi * Math.PI / 3;
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.02, 0.014), new THREE.MeshStandardMaterial({ color: '#101315', roughness: 0.8 }));
      slot.position.set(Math.cos(va) * 0.125, Math.sin(va) * 0.125, 0.042);
      slot.rotation.z = va; recoilG.add(slot);
    }
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.018), new THREE.MeshStandardMaterial({ color: '#e8b44d', roughness: 0.6 }));
    marker.position.set(0.115, 0.075, 0.045); recoilG.add(marker);
    this._pullOutlet = new THREE.Vector3(0.35, 0.84, -0.11);
    this._pullRest = new THREE.Vector3(0.46, 0.72, -0.02);
    this._pullOut = new THREE.Vector3(0.85, 0.64, -0.22);
    this._pullHandle = new THREE.Group();
    this._pullHandle.position.copy(this._pullRest);
    const handleMat = new THREE.MeshStandardMaterial({ color: '#1d2124', roughness: 0.55, metalness: 0.2 });
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.26, 8), handleMat);
    grip.rotation.x = Math.PI / 2; grip.position.x = 0.035; grip.castShadow = true; this._pullHandle.add(grip);
    for (const hz of [-0.13, 0.13]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 6), handleMat);
      knob.position.set(0.035, 0, hz); this._pullHandle.add(knob);
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.09, 7), handleMat);
    neck.rotation.z = Math.PI / 2; neck.position.x = -0.01; this._pullHandle.add(neck);
    this.engineGroup.add(this._pullHandle);
    this._pullCord = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 6), new THREE.MeshStandardMaterial({ color: '#9a7d4f', roughness: 0.9 }));
    this._pullCord.castShadow = true; this.engineGroup.add(this._pullCord);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 7), dark);
    exhaust.position.set(0.34, 1.02, -0.2); exhaust.rotation.x = 0.55; this.engineGroup.add(exhaust);
    // long propeller shaft: engine → prop, angling down astern
    addPole(new THREE.Vector3(0, 0.72, -1.92), new THREE.Vector3(0, -0.26, -3.52), 0.045, dark);
    this.propeller = new THREE.Group();
    this.propeller.position.set(0, -0.3, -3.6);
    this.propeller.rotation.x = 2.59; // local +Z aligned with the shaft
    const rotor = new THREE.Group(); this.propeller.add(rotor); this._rotor = rotor;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 8), dark);
    hub.rotation.x = Math.PI / 2; rotor.add(hub);
    const bladeMat = new THREE.MeshStandardMaterial({ color: '#8a6f3c', roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide });
    for (let bi = 0; bi < 3; bi++) {
      const holder = new THREE.Group(); holder.rotation.z = bi * Math.PI * 2 / 3; rotor.add(holder);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.44, 0.025), bladeMat);
      blade.position.y = 0.24; blade.rotation.y = 0.5; blade.castShadow = true; holder.add(blade);
    }
    this.group.add(this.propeller);
    // rudder post (starboard of the prop) + long bamboo tiller reaching
    // forward to the helmsman's right hand at the perch
    this.rudderPivot = new THREE.Group();
    this.rudderPivot.position.set(0.4, 0.72, -3.46);
    this.group.add(this.rudderPivot);
    const rudderPost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 7), dark);
    rudderPost.position.set(0, -0.2, 0); rudderPost.castShadow = true; this.rudderPivot.add(rudderPost);
    const rudderBlade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.74, 0.36), wood);
    rudderBlade.position.set(0, -0.72, -0.15); rudderBlade.castShadow = true; this.rudderPivot.add(rudderBlade);
    const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 2.35, 8), bamboo);
    tiller.rotation.x = Math.PI / 2; tiller.position.set(0, 0.25, 1.18); tiller.castShadow = true; this.rudderPivot.add(tiller);
    const tillerGrip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), ropeMat);
    tillerGrip.position.set(0, 0.25, 2.34); this.rudderPivot.add(tillerGrip);
    // throttle lever on the tiller near the helmsman's hand
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.22, 0.035), dark);
    lever.position.set(0.05, 0.36, 2.05); lever.rotation.z = -0.4; this.rudderPivot.add(lever);
    this._throttleLever = lever;
    // rope coil + crate + lantern
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.09, 7, 14), new THREE.MeshStandardMaterial({ color: '#a98d5f', roughness: 1 }));
    coil.rotation.x = Math.PI / 2; coil.position.set(-0.46, 0.45, -2.62); this.group.add(coil);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.42, 0.66), wood);
    crate.position.set(-0.36, 0.6, 2.05); crate.castShadow = true; this.group.add(crate);
    this.lanternMat = new THREE.MeshStandardMaterial({ color: '#ffd98a', emissive: '#ffb84d', emissiveIntensity: 0 });
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 7), this.lanternMat);
    lantern.position.set(0, 1.05, 2.7); this.group.add(lantern);
    const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 6), dark);
    lampPost.position.set(0, 0.65, 2.7); this.group.add(lampPost);

        // night lamp upgrade: bow bulb + warm point light (lit by update())
    const upLampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.85, 6), dark);
    upLampPost.position.set(0, 0.98, 2.5); this.group.add(upLampPost);
    this.lampBulbMat = new THREE.MeshStandardMaterial({ color: '#ffe9b0', emissive: '#ffca66', emissiveIntensity: 0, roughness: 0.4 });
    const lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), this.lampBulbMat);
    lampBulb.position.set(0, 1.45, 2.5); this.group.add(lampBulb);
    this.lampLight = new THREE.PointLight('#ffc877', 0, 36, 1.35);
    this.lampLight.position.set(0, 1.55, 2.6); this.group.add(this.lampLight);
    this._lampParts = [upLampPost, lampBulb];
    // glowing plankton sparkles that trail the stern at night while moving
    this._planktonN = 170; this._planktonIdx = 0;
    this._planktonPos = new Float32Array(this._planktonN * 3);
    this._planktonVel = new Float32Array(this._planktonN * 3);
    this._planktonLife = new Float32Array(this._planktonN);
    for (let pi = 0; pi < this._planktonN; pi++) this._planktonPos[pi * 3 + 1] = -10;
    const pgeo = new THREE.BufferGeometry();
    pgeo.setAttribute('position', new THREE.BufferAttribute(this._planktonPos, 3));
    this._planktonMat = new THREE.PointsMaterial({ color: '#7fe8ff', size: 0.1, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const ppts = new THREE.Points(pgeo, this._planktonMat);
    ppts.frustumCulled = false; this.group.add(ppts);
    this._planktonGeo = pgeo;
scene.add(this.group);

    // mooring rope (bow → post, with sag)
    this.ropePts = 14;
    const ropeGeo = new THREE.BufferGeometry();
    ropeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.ropePts * 3), 3));
    this.rope = new THREE.Line(ropeGeo, new THREE.LineBasicMaterial({ color: '#8a6f45' }));
    this.rope.visible = false; this.rope.frustumCulled = false;
    scene.add(this.rope);
  }

  applyPaint(color) { this.hullMat.color.set(color); }
  /** Begin the pull-start yank (cord flies out, recoil housing spins). */
  beginPullStart() {
    if (this._pullPhase > 0) return false;
    this._pullPhase = 0.001; this._pullStarted = false;
    this._updatePullStarter(0.001);
    return true;
  }

  _updatePullStarter(phase) {
    if (!this._pullHandle) return;
    const e = phase > 0 ? Math.sin(Math.min(1, phase) * Math.PI) : 0;
    this._pullHandle.position.lerpVectors(this._pullRest, this._pullOut, e);
    this._pullHandle.rotation.set(-0.3 * e, 0, 0.18 * e);
    if (this._recoilSpin) this._recoilSpin.rotation.z = -4.4 * e;
    // lay the cord cylinder between the recoil outlet and the handle neck
    const a = this._pullOutlet, b = this._pullHandle.position;
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = Math.max(0.02, dir.length());
    this._pullCord.position.copy(a).addScaledVector(dir, 0.5);
    this._pullCord.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    this._pullCord.scale.set(1, len, 1);
  }

  syncFromState(state) {
    this.applyPaint(state.boat.paint || '#2e6f8e');
    this.engineOn = !!state.boat.engineOn;
    this._pullPhase = 0; this._pullStarted = false;
    this.speed = 0; this.throttle = 0;
    this.group.position.set(state.boat.x, 0, state.boat.z);
    this.group.rotation.set(0, state.boat.yaw || 0, 0);
  }
  get groupY() { return this.group.position.y; }
  forwardVec(out = new THREE.Vector3()) {
    const yaw = this.group.rotation.y;
    return out.set(Math.sin(yaw), 0, Math.cos(yaw));
  }
  bowWorld(out = new THREE.Vector3()) {
    this.group.updateMatrixWorld();
    return out.set(0, 0.55, 3.1).applyMatrix4(this.group.matrixWorld);
  }
  sternWorld(out = new THREE.Vector3()) {
    this.group.updateMatrixWorld();
    return out.set(0, 0.8, -3.25).applyMatrix4(this.group.matrixWorld);
  }
  deckWorld(out = new THREE.Vector3()) {
    this.group.updateMatrixWorld();
    return out.set(0, 0.45, 0.55).applyMatrix4(this.group.matrixWorld);
  }
  /** Gunwale cleat nearest to a world point (where a real mooring line ties). */
  nearestCleatWorld(target, out = new THREE.Vector3()) {
    this.group.updateMatrixWorld();
    let best = null, bestD = Infinity;
    const v = new THREE.Vector3();
    for (const sx of [-0.72, 0.72]) {
      for (let lz = -2.6; lz <= 2.71; lz += 1.06) {
        v.set(sx, 0.48, lz).applyMatrix4(this.group.matrixWorld);
        const d = v.distanceToSquared(target);
        if (d < bestD) { bestD = d; best = v.clone(); }
      }
    }
    return out.copy(best || new THREE.Vector3());
  }

  nearestMooring(state, moorings, maxDist = Infinity) {
    let best = null, bestD = maxDist;
    for (const m of moorings) {
      const d = Math.hypot(state.boat.x - m.x, state.boat.z - m.z);
      if (d < bestD) { bestD = d; best = m; }
    }
    return best ? { mooring: best, dist: bestD } : null;
  }

  tieCheck(state, mooring) {
    const dist = Math.hypot(state.boat.x - mooring.x, state.boat.z - mooring.z);
    const alignment = alignmentOf(state.boat.yaw, mooring.yaw);
    return { ...canTieBoat({ distToMooring: dist, speed: this.speed, alignment }), dist, alignment };
  }

  tieTo(state, mooring) {
    state.boat.x = mooring.x; state.boat.z = mooring.z;
    state.boat.yaw = mooring.yaw;
    state.boat.moored = true; state.boat.mooringId = mooring.id;
    this.speed = 0; this.throttle = 0;
    this._mooring = mooring;
  }
  untie(state) {
    state.boat.moored = false; state.boat.mooringId = null;
    this._mooring = null;
  }
  towTo(state, mooring) {
    this.tieTo(state, mooring);
  }

  update(dt, input, env, state) {
    const b = state.boat;
    const { tideHeight, weatherAmp = 1, tSec = 0, cargoKg = 0, nightFactor = 0 } = env;
    const events = { grounded: false, fuelEmpty: b.fuel <= 0, throttle: this.throttle };
    // engine state: the makina only runs when pull-started (and has fuel).
    // Until then the throttle does nothing at all.
    if (b.fuel <= 0) b.engineOn = false;
    events.engineOn = !!b.engineOn && b.fuel > 0;
    let pullStarted = false;
    if (this._pullPhase > 0) {
      this._pullPhase += dt / 0.65;
      if (this._pullPhase >= 0.5 && !this._pullStarted) {
        this._pullStarted = true;
        if (b.fuel > 0 && state.player?.onBoat) { b.engineOn = true; pullStarted = true; events.engineOn = true; }
      }
      if (this._pullPhase >= 1) { this._pullPhase = 0; this._pullStarted = false; }
    }
    events.engineStarted = pullStarted;
    events.pulling = this._pullPhase > 0;
    events.pullPhase = this._pullPhase;
    this.engineOn = events.engineOn;
    this._updatePullStarter(this._pullPhase);
    // running gear: the propeller spins with engine rpm and is dragged by
    // the water while coasting — it turns whenever the bangka moves; the
    // rudder + bamboo tiller swing with the helm (A/D), throttle lever too
    let omega = this.speed * 5.5;
    if (events.engineOn) {
      const dir = this.throttle < -0.02 ? -1 : 1;
      omega += dir * (5 + Math.abs(this.throttle) * 30);
    }
    omega = Math.max(-48, Math.min(48, omega));
    this._rotorAngle -= omega * dt;
    if (this._rotor) this._rotor.rotation.z = this._rotorAngle;
    if (this.rudderPivot) {
      const steerTarget = (input?.steer || 0) * 0.5;
      this._steerAngle += (steerTarget - this._steerAngle) * Math.min(1, dt * 9);
      this.rudderPivot.rotation.y = this._steerAngle;
    }
    if (this._throttleLever) this._throttleLever.rotation.z = -0.35 - this.throttle * 0.55;
    if (this.engineGroup) {
      const pullVib = this._pullPhase > 0 ? 0.35 : 0;
      const vib = events.engineOn ? Math.min(1, 0.35 + Math.abs(this.throttle) * 0.65 + pullVib) : pullVib;
      this.engineGroup.position.y = Math.sin(tSec * 55) * 0.01 * vib;
      this.engineGroup.rotation.z = Math.sin(tSec * 47) * 0.006 * vib;
    }

    if (b.moored) {
      this.throttle = 0; this.speed = 0;
      const m = this._mooring;
      if (m) { b.x = m.x; b.z = m.z; b.yaw = m.yaw; }
    } else {
      if (input.centerThrottle) this.throttle = 0;
      if (!events.engineOn) this.throttle = 0; // no pull-start yet — dead makina
      if (input.throttleUp) this.throttle = Math.min(1, this.throttle + dt * 0.85);
      if (input.throttleDown) this.throttle = Math.max(-1, this.throttle - dt * 0.85);
      const effective = events.engineOn ? this.throttle : 0;

      const cargoFactor = 1 / (1 + Math.max(0, cargoKg - 12) * 0.012);
      const conditionFactor = b.condition < 25 ? 0.55 : b.condition < 50 ? 0.8 : 1;
      const accel = effective * 2.3 * cargoFactor * conditionFactor * (state.upgrades?.engine ? 1.18 : 1);
      this.speed += accel * dt;
      // drag: hull + open-sea weather
      const depthHere = tideHeight - terrainHeight(b.x, b.z);
      const openSea = depthHere > 4 ? 1 : 0.55;
      this.speed -= this.speed * (0.32 + weatherAmp * 0.06 * openSea) * dt;
      if (effective === 0) this.speed -= this.speed * 0.55 * dt;
      const maxF = 7.2 * cargoFactor * conditionFactor * (state.upgrades?.engine ? 1.25 : 1);
      this.speed = Math.max(-1.9, Math.min(maxF, this.speed));

      // steering (turns better underway; can pivot slowly at idle with throttle)
      const steerAuthority = 0.22 + Math.min(3, Math.abs(this.speed)) * 0.17;
      const dirSign = this.speed < -0.05 ? -1 : 1;
      b.yaw -= (input.steer || 0) * steerAuthority * dirSign * dt * (Math.abs(this.speed) > 0.05 || effective !== 0 ? 1 : 0.25); // bow faces +z locally, so D (steer +1) turns starboard

      // integrate with shallow-water grounding prevention (same tide as visuals)
      const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
      const nx = b.x + fx * this.speed * dt;
      const nz = b.z + fz * this.speed * dt;
      const distCenter = Math.hypot(nx, nz);
      const newDepth = tideHeight - terrainHeight(nx, nz);
      if (distCenter > 248) {
        const s = 248 / distCenter; b.x = nx * s; b.z = nz * s;
        this.speed *= 0.4; events.grounded = true;
      } else if (newDepth < 0.42) {
        // hull would ground: stop hull, scrape damage if fast
        if (Math.abs(this.speed) > 1.6) {
          b.condition = Math.max(0, b.condition - (Math.abs(this.speed) - 1.6) * dt * 2.2);
          events.scraping = true;
        }
        this.speed *= Math.max(0, 1 - dt * 4);
        events.grounded = true;
      } else {
        b.x = nx; b.z = nz;
        if (newDepth < 0.85 && Math.abs(this.speed) > 2.4) events.shallowFast = true;
      }

      // fuel burn (only a running makina drinks) + rough-weather wear
      if (events.engineOn && b.fuel > 0) {
        const burn = Math.abs(this.throttle) * 0.0135 + 0.0012;
        b.fuel = Math.max(0, b.fuel - burn * dt);
        if (b.fuel <= 0) { events.fuelEmpty = true; b.engineOn = false; events.engineOn = false; this.throttle = 0; }
      }
      if (weatherAmp > 1.45 && depthHere > 4 && Math.abs(this.speed) > 2) {
        b.condition = Math.max(0, b.condition - dt * 0.05);
      }
      this.throttle = effective === 0 && b.fuel <= 0 ? 0 : this.throttle;
    }

    // pose on waves
    const cWave = waveHeightAt(b.x, b.z, tSec, weatherAmp);
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
    const bowWave = waveHeightAt(b.x + fx * 2.6, b.z + fz * 2.6, tSec, weatherAmp);
    const sternWave = waveHeightAt(b.x - fx * 2.6, b.z - fz * 2.6, tSec, weatherAmp);
    const sideWave = waveHeightAt(b.x + fz * 2.2, b.z - fx * 2.2, tSec, weatherAmp);
    const sideWave2 = waveHeightAt(b.x - fz * 2.2, b.z + fx * 2.2, tSec, weatherAmp);
    { // upgrades: night lamp glow + plankton trail behind the stern
      const hasLamp = !!(state.upgrades && state.upgrades.lamp);
      const nightI = hasLamp ? (nightFactor || 0) : 0;
      if (this.lampLight) this.lampLight.intensity = nightI * 90;
      if (this.lampBulbMat) this.lampBulbMat.emissiveIntensity = nightI * 2.4;
      if (this._lampParts) for (const part of this._lampParts) part.visible = hasLamp;
      if (this._planktonMat) {
        this._planktonMat.opacity = (nightFactor || 0) * 0.85;
        if (Math.abs(this.speed) > 0.8 && nightFactor > 0.15) {
          for (let sp = 0; sp < 3; sp++) {
            const pi = this._planktonIdx;
            this._planktonIdx = (this._planktonIdx + 1) % this._planktonN;
            this._planktonPos[pi * 3] = (Math.random() - 0.5) * 1.7;
            this._planktonPos[pi * 3 + 1] = 0.03;
            this._planktonPos[pi * 3 + 2] = -3.3 - Math.random() * 0.5;
            this._planktonVel[pi * 3] = (Math.random() - 0.5) * 0.5;
            this._planktonVel[pi * 3 + 1] = 0;
            this._planktonVel[pi * 3 + 2] = -(Math.abs(this.speed) * 0.22 + Math.random() * 0.4);
            this._planktonLife[pi] = 2.2 + Math.random() * 1.3;
          }
        }
        const pa = this._planktonPos;
        for (let pi = 0; pi < this._planktonN; pi++) {
          if (this._planktonLife[pi] <= 0) continue;
          this._planktonLife[pi] -= dt;
          pa[pi * 3] += this._planktonVel[pi * 3] * dt;
          pa[pi * 3 + 2] += this._planktonVel[pi * 3 + 2] * dt;
          if (this._planktonLife[pi] <= 0) pa[pi * 3 + 1] = -10;
        }
        this._planktonGeo.attributes.position.needsUpdate = true;
      }
    }
    // buoyant pose: float on the tide, but never below the seabed — at low
    // tide the banca rests on the sand instead of glitching through it
    const seabedY = terrainHeight(b.x, b.z);
    const floatY = tideHeight + cWave * 0.5 + 0.24;
    const restY = seabedY + 0.36; // hull bottom (local y = -0.36) kisses the sand
    const beached = restY > floatY;
    const damp = beached ? 0.22 : 1;
    this.group.position.set(b.x, beached ? restY : floatY, b.z);
    this.group.rotation.y = b.yaw;
    this.group.rotation.x = (Math.atan2(sternWave - bowWave, 5.2) * 0.55 - this.throttle * 0.012) * damp;
    this.group.rotation.z = Math.atan2(sideWave - sideWave2, 4.4) * 0.45 * damp;
    this.lanternMat.emissiveIntensity = nightFactor * 1.8;

    // rope rendering
    const m = b.moored ? (this._mooring || null) : null;
    this.rope.visible = !!m;
    if (m) {
      const post = new THREE.Vector3(m.postX, m.postY, m.postZ);
      const bow = this.nearestCleatWorld(post, new THREE.Vector3());
      const arr = this.rope.geometry.attributes.position.array;
      for (let i = 0; i < this.ropePts; i++) {
        const t = i / (this.ropePts - 1);
        const sag = Math.sin(t * Math.PI) * 0.45;
        arr[i * 3] = bow.x + (post.x - bow.x) * t;
        arr[i * 3 + 1] = bow.y + (post.y - bow.y) * t - sag + Math.sin(t * 9 + tSec * 2) * 0.02;
        arr[i * 3 + 2] = bow.z + (post.z - bow.z) * t;
      }
      this.rope.geometry.attributes.position.needsUpdate = true;
    }
    events.speed = this.speed; events.throttle = this.throttle;
    return events;
  }

  engineLevel(state) {
    return !state.boat.engineOn || state.boat.moored || state.boat.fuel <= 0 ? 0 : (0.3 + Math.abs(this.throttle) * 0.7);
  }
}
export { TIE_MAX_DIST };
