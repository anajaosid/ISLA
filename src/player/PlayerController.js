import * as THREE from 'three';
import { makePerson } from '../world/People.js';
import { terrainHeight } from '../world/Terrain.js';

/** Deck height if (x,z) is over the pier deck segment, else null. */
export function deckHeightAt(x, z, deck) {
  if (!deck) return null;
  const dx = deck.x2 - deck.x1, dz = deck.z2 - deck.z1;
  const len2 = dx * dx + dz * dz;
  let t = ((x - deck.x1) * dx + (z - deck.z1) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const px = deck.x1 + dx * t, pz = deck.z1 + dz * t;
  return Math.hypot(x - px, z - pz) <= deck.width ? deck.y : null;
}

function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class PlayerController {
  constructor(scene) {
    const p = makePerson({ skin: '#c98a5e', shirt: '#3d5a80', pants: '#6b7f4f', hat: 'cap', hatColor: '#d93a2b', hairColor: '#6b4632', beard: '#7a4a28', vest: '#d8c49a', boots: '#46677d', shoes: '#46677d' });
    this.person = p; this.group = p.group;
    this.group.rotation.order = 'YXZ';
    // woven basket on the back — a fisher's carryall silhouette:
    // faceted tapered body, rolled rim, weave bands and a darker base.
    // It comes OFF when swimming/diving (too heavy) — swapped for an air
    // tank when owned, or nothing. The game calls setBackGear().
    const basketG = new THREE.Group();
    basketG.position.set(0, 1.13, -0.28);
    const weaveMat = new THREE.MeshStandardMaterial({ color: '#b08b4f', roughness: 1, flatShading: true });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#8a6a3c', roughness: 1, flatShading: true });
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.165, 0.38, 8), weaveMat);
    basket.castShadow = true; basketG.add(basket);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.028, 6, 12), darkMat);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.19; rim.castShadow = true; basketG.add(rim);
    for (const [by, br] of [[0.07, 0.198], [-0.08, 0.182]]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(br, 0.016, 5, 12), darkMat);
      band.rotation.x = Math.PI / 2; band.position.y = by; basketG.add(band);
    }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.155, 0.07, 8), darkMat);
    base.position.y = -0.175; basketG.add(base);
    // a couple of fish tails peeking from the top of the catch basket
    for (const [fx, fz, rz] of [[-0.06, 0.02, 0.5], [0.07, -0.03, -0.4]]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 6), new THREE.MeshStandardMaterial({ color: '#7fa8b8', roughness: 0.6 }));
      tail.position.set(fx, 0.24, fz); tail.rotation.z = rz; tail.scale.z = 0.45; basketG.add(tail);
    }
    this.group.add(basketG);
    this.basketG = basketG;
    // air tank that replaces the basket for diving (visible only when owned + in the water)
    const tankG = new THREE.Group();
    tankG.position.set(0, 1.15, -0.3);
    const tankMat = new THREE.MeshStandardMaterial({ color: '#aeb9ba', metalness: 0.75, roughness: 0.35, flatShading: true });
    const tankBody = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.4, 10), tankMat);
    tankBody.castShadow = true; tankG.add(tankBody);
    const tankTop = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), tankMat);
    tankTop.position.y = 0.2; tankG.add(tankTop);
    const valve = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.07), darkMat);
    valve.position.y = 0.3; tankG.add(valve);
    const tankBand = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.015, 6, 14), darkMat);
    tankBand.rotation.x = Math.PI / 2; tankBand.position.y = 0.02; tankG.add(tankBand);
    const hose = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 6, 12, Math.PI * 0.9), new THREE.MeshStandardMaterial({ color: '#2c2c2c', roughness: 0.9 }));
    hose.position.set(0.12, 0.3, 0.04); hose.rotation.set(0, Math.PI / 2, -0.6); tankG.add(hose);
    tankG.visible = false;
    this.group.add(tankG);
    this.tankG = tankG;
    // spear held in the right hand (shown when the spear tool is selected);
    // shaft continues along the arm axis, so a raised arm aims it forward
    const spearG = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 1.7, 6), new THREE.MeshStandardMaterial({ color: '#7a5a38', roughness: 0.9, flatShading: true }));
    shaft.position.y = -1.0; shaft.castShadow = true; spearG.add(shaft);
    const tipM = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.24, 6), new THREE.MeshStandardMaterial({ color: '#cfd6da', metalness: 0.7, roughness: 0.35, flatShading: true }));
    tipM.rotation.x = Math.PI; tipM.position.y = -1.95; spearG.add(tipM);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.16, 6), darkMat);
    wrap.position.y = -0.18; spearG.add(wrap);
    spearG.position.set(0, -0.52, 0.03);
    spearG.visible = false;
    p.armR.add(spearG);
    this.spearG = spearG;
    scene.add(this.group);
    this.walkPhase = 0; this.speedSmooth = 0;
    this.fishingPose = false;
    this._seatBlend = 1; this.boatSeated = true; this.boatSeatTarget = true;
    this.yaw = 0;
    // swimming / diving / riding state
    this.swimming = false; this.diving = false; this.riding = false;
    this.air = 16; this._diveDepth = 0; this._airOutFired = false;
    this._stroke = 0; this._mode = 'walk'; this._tNow = 0; this.throwT = 0;
  }

  /** 'basket' | 'tank' | 'none' — what rides on the back right now. */
  setBackGear(gear) {
    if (this.basketG) this.basketG.visible = gear === 'basket';
    if (this.tankG) this.tankG.visible = gear === 'tank';
  }

  setSpearVisible(v) { if (this.spearG) this.spearG.visible = !!v; }

  syncFromState(state) {
    this.yaw = state.player.yaw || 0;
    this.boatSeatTarget = state.player.seatedOnBoat !== false;
    this.boatSeated = this.boatSeatTarget;
    this._seatBlend = this.boatSeatTarget ? 1 : 0;
    this.swimming = false; this.diving = false; this.riding = false;
    this._diveDepth = 0; this.air = 16; this._mode = 'walk';
    if (!state.player.onBoat) {
      this.group.position.set(state.player.x, terrainHeight(state.player.x, state.player.z), state.player.z);
    }
  }

  /**
   * Movement + swimming. Returns { swimming, diving, airFrac, airOut,
   * blockedDeep } — blockedDeep only fires when riding the tricycle into
   * water too deep for it. env: { tideHeight, colliders, boat, dockDeck,
   * airMax } (breath seconds). move.dive = dive key held.
   */
  update(dt, move, env) {
    const { tideHeight, colliders = [], boat = null, dockDeck = null, airMax = 16 } = env;
    const groundAt = (x, z) => {
      const th = terrainHeight(x, z);
      const dh = deckHeightAt(x, z, dockDeck);
      return dh === null ? th : Math.max(th, dh);
    };
    const result = { blockedDeep: false, swimming: false, diving: false, airFrac: 1, airOut: false };
    const breathMax = Math.max(6, airMax || 16);
    if (this.air > breathMax) this.air = breathMax;
    if (boat) {
      // Aboard the motor bangka the PRE-FLIGHT seat state rules: seated at
      // the helm perch (forward of the engine block, right hand back on the
      // bamboo tiller) or standing amidships. The HUD sit/stand button (V)
      // flips it; the pose blends smoothly. Legacy callers without an
      // explicit seat flag keep the old idle-sits behaviour.
      const yaw = boat.yaw;
      const desiredSeated = boat.seated !== undefined ? !!boat.seated : ((move.mag || 0) <= 0.12 && !this.fishingPose);
      const seated = desiredSeated && !this.fishingPose;
      this.boatSeatTarget = desiredSeated;
      this.boatSeated = seated;
      this._seatBlend += ((seated ? 1 : 0) - this._seatBlend) * Math.min(1, dt * 7);
      this._seatBlend = Math.max(0, Math.min(1, this._seatBlend));
      const b = this._seatBlend;
      // local boat coords: standing amidships vs seated helm perch
      const lx = 0 + (0.2 - 0) * b;
      const lz = 0.55 + (-0.92 - 0.55) * b;
      const ly = boat.groupY + (0.4 + (0.06 - 0.4) * b);
      const wx = boat.x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
      const wz = boat.z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
      const pos = this.group.position;
      const distSq = (wx - pos.x) ** 2 + (wz - pos.z) ** 2;
      if (distSq > 9) pos.set(wx, ly, wz);
      else { const k = Math.min(1, dt * 7); pos.x += (wx - pos.x) * k; pos.y += (ly - pos.y) * k; pos.z += (wz - pos.z) * k; }
      const targetYaw = b > 0.5 || !move.mag || move.mag <= 0.12 ? yaw : Math.atan2(move.x, move.z);
      this.yaw = angleLerp(this.yaw, targetYaw, Math.min(1, dt * 8));
      this.group.rotation.set(0, this.yaw, 0);
      this.swimming = false; this.diving = false; this._diveDepth = 0;
      this.air = breathMax; result.airFrac = 1;
      result.seated = seated; result.seatBlend = b;
      this._animate(dt, 0);
      if (b > 0.01) {
        const p = this.person;
        p.legL.rotation.x = -1.08 * b; p.legR.rotation.x = -1.08 * b;
        if (p.legL.userData.joint && !p.legL.userData.noKnee) p.legL.userData.joint.rotation.x = 0.95 * b;
        if (p.legR.userData.joint && !p.legR.userData.noKnee) p.legR.userData.joint.rotation.x = 0.95 * b;
        p.armL.rotation.x = -0.38 * b;
        p.armR.rotation.x = 0.52 * b; // right arm reaches back to the tiller pole
        p.armR.rotation.z = -0.22 * b;
        if (p.armL.userData.joint) p.armL.userData.joint.rotation.x = -0.3 * b;
        if (p.armR.userData.joint) p.armR.userData.joint.rotation.x = -0.12 * b;
        // pull-start yank: right arm reaches back and rips the cord handle
        // toward the chest while the torso twists to the engine
        const pp = boat.pullPhase || 0;
        const pullK = pp > 0 ? Math.sin(Math.min(1, pp) * Math.PI) : 0;
        if (pp > 0) {
          p.armR.rotation.x = 0.45 + 0.85 * pullK;
          p.armR.rotation.z = -0.22 * b + 0.55 * pullK; // reach out-back to the side-mounted starter
          if (p.armR.userData.joint) p.armR.userData.joint.rotation.x = -0.1 - 0.35 * pullK;
          if (p.body) p.body.rotation.x = 0.12 * pullK;
        }
        if (p.body) { p.body.rotation.y = -0.16 * b + 0.3 * pullK; p.body.position.y = 0.78 - 0.03 * b; }
      }
      return result;
    }

    const pos = this.group.position;
    const depthHere = tideHeight - groundAt(pos.x, pos.z);
    const inWater = depthHere > 1.25 && !this.riding;
    this.swimming = inWater;
    const wantDive = !!(move.dive) && inWater && depthHere > 1.45 && this.air > 0.4;
    this.diving = wantDive;

    const mag = Math.min(1, move.mag || 0);
    let speedBase = (move.jog ? 6.3 : 4.1) * mag;
    if (this.riding) speedBase = (move.jog ? 13.5 : 10.5) * mag;
    else if (inWater) speedBase = (move.jog ? 3.6 : 2.6) * mag;

    const wasMoving = move.mag > 0.05;
    if (wasMoving) {
      const len = Math.hypot(move.x, move.z) || 1;
      const vx = (move.x / len) * speedBase;
      const vz = (move.z / len) * speedBase;
      const tryAxis = (nx, nz) => {
        const th = groundAt(nx, nz);
        const depth = tideHeight - th;
        // the tricycle stops where the water gets deep; the man swims on
        if (this.riding && depth > 0.8) { result.blockedDeep = true; return false; }
        // steep dry banks still block walking; entering water starts swimming
        if (!inWater && !this.riding && depth <= 1.25 && th - groundAt(pos.x, pos.z) > 1.35) return false;
        pos.x = nx; pos.z = nz; return true;
      };
      tryAxis(pos.x + vx * dt, pos.z);
      tryAxis(pos.x, pos.z + vz * dt);
    }
    // circle colliders (buildings, trees, NPCs): always resolved in two
    // passes, so the character slides along walls instead of clipping in
    for (let pass = 0; pass < 2; pass++) {
      for (const c of colliders) {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const d = Math.hypot(dx, dz), minD = (c.r || 0.5) + 0.42;
        if (d < minD) {
          const inv = d > 0.0001 ? 1 / d : 0;
          const px = d > 0.0001 ? dx * inv : 1, pz = d > 0.0001 ? dz * inv : 0;
          const nx = c.x + px * minD, nz = c.z + pz * minD;
          if (pass === 0 && wasMoving && Math.abs(nx - pos.x) + Math.abs(nz - pos.z) > 0.05) result.bumped = true;
          pos.x = nx; pos.z = nz;
        }
      }
    }
    if (wasMoving) {
      const rr = Math.hypot(pos.x, pos.z);
      if (rr > 250) { pos.x *= 250 / rr; pos.z *= 250 / rr; }
      const targetYaw = Math.atan2(move.x, move.z);
      this.yaw = angleLerp(this.yaw, targetYaw, Math.min(1, dt * 10));
    }

    // vertical: grounded on land, buoyant at the surface, sinking while diving
    const groundY = groundAt(pos.x, pos.z);
    const depthNow = tideHeight - groundY;
    this.swimming = !this.riding && depthNow > 1.25;
    let targetY;
    if (this.riding) {
      targetY = groundY + 0.32; // seated: pelvis rests on the saddle
      this._diveDepth = 0;
    } else if (this.swimming) {
      if (this.diving) this._diveDepth = Math.min(4.5, this._diveDepth + dt * 1.5);
      else this._diveDepth = Math.max(0, this._diveDepth - dt * 3.2);
      const floatY = tideHeight - 1.08 - this._diveDepth;
      targetY = Math.max(groundY + 0.22, floatY);
    } else {
      this._diveDepth = 0;
      targetY = groundY;
    }
    const rate = this.swimming ? 3.2 : 12;
    pos.y += (targetY - pos.y) * Math.min(1, dt * rate);

    // breathing: air drains only with the head under; surfacing refills fast
    const headUnder = pos.y + 1.42 < tideHeight - 0.02;
    if (headUnder && this.swimming) {
      this.air -= dt;
      if (this.air <= 0) {
        this.air = 0;
        if (!this._airOutFired) { result.airOut = true; this._airOutFired = true; }
        this.diving = false; // forced back up — cozy, never drowns
      }
    } else {
      this.air = Math.min(breathMax, this.air + dt * 26);
      if (this.air > breathMax * 0.55) this._airOutFired = false;
    }

    // body pitch: flat crawl at the surface, porpoising when diving
    this._tNow += dt;
    let pitch = 0;
    if (this.swimming) pitch = this.diving ? -0.5 : -0.14 + Math.sin(this._tNow * 2.2) * 0.03;
    this._mode = this.riding ? 'ride' : this.swimming ? (this.diving ? 'dive' : 'swim') : 'walk';
    this.group.rotation.set(pitch, this.yaw, 0);
    this._animate(dt, move.mag > 0.05 ? speedBase : 0);

    result.swimming = this.swimming;
    result.diving = this.diving && headUnder;
    result.airFrac = this.air / breathMax;
    return result;
  }

  _animate(dt, speed) {
    this.speedSmooth += (speed - this.speedSmooth) * Math.min(1, dt * 8);
    // stride phase: ~1.3 steps/s walking, ~1.9 jogging (the old *2.2 flutter
    // made the legs buzz instead of stride)
    this.walkPhase += dt * (2.2 + this.speedSmooth * 1.5);
    const s = Math.min(1, this.speedSmooth / 4.1);
    const swingAmp = 0.5 + 0.28 * Math.min(1, this.speedSmooth / 6.3);
    const swing = Math.sin(this.walkPhase) * swingAmp * s;
    const p = this.person;
    const setJoint = (limbPivot, v) => { if (limbPivot?.userData?.joint && !limbPivot.userData.noKnee) limbPivot.userData.joint.rotation.x = v; };
    // neutral joint/body reset — each pose branch re-poses from here
    setJoint(p.legL, 0.08); setJoint(p.legR, 0.08);
    setJoint(p.armL, -0.18); setJoint(p.armR, -0.18);
    if (p.body) { p.body.rotation.set(0, 0, 0); p.body.position.y = 0.78; }
    if (p.head) { p.head.rotation.set(0, 0, 0); }
    if (this.throwT > 0) {
      // spear thrust: right arm drives forward, then settles
      this.throwT -= dt;
      const k = Math.max(0, this.throwT / 0.4);
      p.armR.rotation.x = -0.45 - 1.2 * (1 - k);
      p.armR.rotation.z = 0;
      p.armL.rotation.x = -0.35;
      p.legL.rotation.x = swing * 0.3; p.legR.rotation.x = -swing * 0.3;
    } else if (this.trophyT > 0) {
      // proudly holding the catch up in the right hand after a successful catch
      this.trophyT -= dt;
      p.armR.rotation.x = -1.82 + Math.sin(this.walkPhase * 3.1) * 0.05;
      p.armR.rotation.z = -0.15;
      p.armL.rotation.x = -0.3;
      p.legL.rotation.x = swing * 0.25; p.legR.rotation.x = -swing * 0.25;
    } else if (this._mode === 'ride') {
      // seated on the tricycle: knees bent, hands on the bars
      p.legL.rotation.x = -1.28; p.legR.rotation.x = -1.28;
      setJoint(p.legL, 1.15); setJoint(p.legR, 1.15);
      p.armL.rotation.x = -0.72 + Math.sin(this.walkPhase * 6) * 0.02 * s;
      p.armR.rotation.x = -0.72;
      setJoint(p.armL, -0.25); setJoint(p.armR, -0.25);
      p.armL.rotation.z = 0.12; p.armR.rotation.z = -0.12;
    } else if (this._mode === 'swim' || this._mode === 'dive') {
      this._stroke += dt * (this._mode === 'dive' ? 2.6 : 3.2 + this.speedSmooth * 0.9);
      const a = Math.sin(this._stroke);
      const spearHeld = this.spearG && this.spearG.visible;
      p.armL.rotation.x = -0.5 - a * 1.15;
      // with the spear in hand the right arm stays cocked forward, ready to thrust
      p.armR.rotation.x = spearHeld ? -1.45 : -0.5 + a * 1.15;
      p.armL.rotation.z = 0.1; p.armR.rotation.z = -0.1;
      const fl = Math.sin(this._stroke * 2.3) * 0.38;
      p.legL.rotation.x = fl; p.legR.rotation.x = -fl;
      setJoint(p.legL, 0.3 + Math.max(0, fl) * 0.5); setJoint(p.legR, 0.3 + Math.max(0, -fl) * 0.5);
      setJoint(p.armL, -0.35); setJoint(p.armR, -0.35);
    } else if (this.fishingPose) {
      p.armR.rotation.x = -1.05; p.armL.rotation.x = -0.75;
      setJoint(p.armR, -0.3); setJoint(p.armL, -0.3);
      p.armL.rotation.z = 0; p.armR.rotation.z = 0;
      p.legL.rotation.x = 0; p.legR.rotation.x = 0;
    } else {
      // full stride: legs swing from the hip, knees fold as each leg swings
      // through, arms counter-swing with bent elbows, body bobs/rolls/leans
      p.legL.rotation.x = swing; p.legR.rotation.x = -swing;
      const ph = this.walkPhase;
      setJoint(p.legL, 0.08 + Math.max(0, -Math.sin(ph - 0.55)) * 0.85 * s);
      setJoint(p.legR, 0.08 + Math.max(0, -Math.sin(ph + Math.PI - 0.55)) * 0.85 * s);
      p.armL.rotation.x = -swing * 0.85; p.armR.rotation.x = swing * 0.85;
      setJoint(p.armL, -0.18 - 0.22 * s - Math.max(0, swing) * 0.25);
      setJoint(p.armR, -0.18 - 0.22 * s - Math.max(0, -swing) * 0.25);
      p.armL.rotation.z = -0.07 * s; p.armR.rotation.z = 0.07 * s;
      if (p.body) {
        const bob = Math.abs(Math.sin(ph)) * 0.05 * s + Math.sin(this._tNow * 1.7) * 0.01 * (1 - s);
        p.body.position.y = 0.78 + bob;
        p.body.rotation.z = Math.sin(ph) * 0.05 * s;
        p.body.rotation.y = Math.sin(ph) * 0.07 * s;
        p.body.rotation.x = (this.speedSmooth > 5 ? 0.14 : 0.05) * s + Math.sin(this._tNow * 1.7) * 0.012 * (1 - s);
      }
      if (p.head) {
        p.head.rotation.z = -Math.sin(ph) * 0.03 * s;
        p.head.rotation.x = Math.sin(ph * 2) * 0.03 * s - 0.04 * s;
        p.head.rotation.y = Math.sin(ph) * 0.05 * s;
      }
    }
  }
}

export class PlayerCamera {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 2.75; this.pitch = 0.34; this.dist = 8.5;
    this.target = new THREE.Vector3();
    this.initialized = false;
  }
  addLook(dx, dy, sensitivity = 1) {
    this.yaw -= dx * 0.005 * sensitivity;
    this.pitch = Math.min(1.25, Math.max(0.04, this.pitch + dy * 0.004 * sensitivity));
  }
  /** Forward direction (from camera toward target) on the XZ plane. */
  forwardXZ(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }
  rightXZ(out = new THREE.Vector3()) {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }
  update(dt, focusPos, env = {}) {
    const { tideHeight = 0, dist = null, reducedShake = false, tSec = 0, shakeAmp = 0 } = env;
    const goal = this.target.set(focusPos.x, focusPos.y + 1.55, focusPos.z);
    if (!this.initialized) { this.camera.position.copy(goal); this.initialized = true; }
    const d = dist ?? this.dist;
    const cp = Math.cos(this.pitch);
    const off = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).multiplyScalar(d);
    const desired = goal.clone().add(off);
    const minY = Math.max(terrainHeight(desired.x, desired.z) + 0.55, tideHeight + 0.4);
    if (desired.y < minY) desired.y = minY;
    if (!reducedShake && shakeAmp > 0.3) {
      desired.y += Math.sin(tSec * 2.1) * 0.03 * shakeAmp;
      desired.x += Math.sin(tSec * 1.7) * 0.02 * shakeAmp;
    }
    this.camera.position.lerp(desired, Math.min(1, dt * 7));
    this.camera.lookAt(goal.x, goal.y + 0.15, goal.z);
  }
  snapTo(focusPos) {
    this.target.set(focusPos.x, focusPos.y + 1.55, focusPos.z);
    const cp = Math.cos(this.pitch);
    this.camera.position.set(
      focusPos.x + Math.sin(this.yaw) * cp * this.dist,
      focusPos.y + 1.55 + Math.sin(this.pitch) * this.dist,
      focusPos.z + Math.cos(this.yaw) * cp * this.dist);
    this.camera.lookAt(this.target.x, this.target.y + 0.15, this.target.z);
    this.initialized = true;
  }
}
