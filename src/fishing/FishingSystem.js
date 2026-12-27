import * as THREE from 'three';
import { waveHeightAt } from '../world/WorldBuilder.js';

// Visual + timing state for casting. Species selection lives in Game (via
// FishingLogic); this class owns cast/bite/reel timing so UI and tests agree.
export class FishingSystem {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    this.state = 'idle'; // idle | waiting | bite
    this.waitTimer = 0; this.biteTimer = 0;
    this.zone = null; this.method = 'handline';
    this.reelProgress = 0; this.reelDir = 1; this.reelSpeed = 0.55;

    const bobberMat = new THREE.MeshStandardMaterial({ color: '#e8e4da', roughness: 0.5 });
    const bobTop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshStandardMaterial({ color: '#d94f38', roughness: 0.5 }));
    bobTop.scale.y = 0.6; bobTop.position.y = 0.05;
    this.bobber = new THREE.Group();
    const b0 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), bobberMat); b0.scale.y = 0.7;
    this.bobber.add(b0, bobTop); this.group.add(this.bobber);

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 3), 3));
    this.line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#f2ede0' }));
    this.line.frustumCulled = false; this.group.add(this.line);

    // held pole for rod (handline uses a short stick clue at the hand line start)
    this.pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 2.1, 6), new THREE.MeshStandardMaterial({ color: '#7a5a36', roughness: 0.9 }));
    this.pole.visible = false; scene.add(this.pole);
  }

  get active() { return this.state !== 'idle'; }

  cast({ from, tip, target, delaySeconds, method = 'handline', reelSpeed = 0.55 }) {
    this.method = method;
    this.state = 'waiting';
    this.waitTimer = Math.max(1.2, delaySeconds);
    this.biteTimer = 0;
    this.reelSpeed = reelSpeed;
    this.reelProgress = 0; this.reelDir = 1;
    this.fromPos = from.clone(); this.tipPos = tip.clone(); this.targetPos = target.clone();
    this.bobber.position.copy(target);
    this.group.visible = true;
    this.pole.visible = method === 'rod';
    if (this.pole.visible) {
      this.pole.position.copy(tip).add(new THREE.Vector3(0, 0.5, 0));
      this.pole.rotation.set(0.7, 0, 0.35);
    }
  }

  triggerBite(zone) {
    this.state = 'bite'; this.biteTimer = 0; this.zone = zone;
    this.reelProgress = 0; this.reelDir = 1;
  }

  /** Returns 'bite' | 'escaped' | null from this tick. */
  update(dt, env) {
    if (this.state === 'idle') return null;
    const { tideHeight, weatherAmp = 1, tSec = 0, ownerBoatPos = null } = env;
    if (this.state === 'waiting') {
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) { this.state = 'bitePending'; return 'bite'; }
    } else if (this.state === 'bite') {
      this.biteTimer += dt;
      this.reelProgress += this.reelDir * this.reelSpeed * dt * 1.7;
      if (this.reelProgress > 1) { this.reelProgress = 1; this.reelDir = -1; }
      if (this.reelProgress < 0) { this.reelProgress = 0; this.reelDir = 1; }
      if (this.biteTimer > 4.5) { this.cancel(); return 'escaped'; }
    }
    // bobber rides the same wave field as the water mesh
    if (this.method === 'trolling' && ownerBoatPos) {
      // lure trails behind the stern — handled: target follows boat in Game
    }
    const bp = this.bobber.position;
    const dip = this.state === 'bite' || this.state === 'bitePending' ? -0.1 + Math.sin(tSec * 10) * 0.03 : 0;
    bp.y = tideHeight + waveHeightAt(bp.x, bp.z, tSec, weatherAmp) + 0.03 + dip;
    // line: tip → sag → bobber
    const arr = this.line.geometry.attributes.position.array;
    const tip = this.tipPos || this.fromPos;
    arr[0] = tip.x; arr[1] = tip.y; arr[2] = tip.z;
    arr[3] = (tip.x + bp.x) / 2; arr[4] = Math.max(bp.y + 0.4, (tip.y + bp.y) / 2 - 0.25); arr[5] = (tip.z + bp.z) / 2;
    arr[6] = bp.x; arr[7] = bp.y + 0.06; arr[8] = bp.z;
    this.line.geometry.attributes.position.needsUpdate = true;
    return null;
  }

  tryReel() {
    if (this.state !== 'bite' || !this.zone) return 'none';
    const ok = this.reelProgress >= this.zone.start && this.reelProgress <= this.zone.end;
    return ok ? 'success' : 'miss';
  }

  setTip(pos) { if (this.tipPos) this.tipPos.copy(pos); }
  setTarget(pos) { if (this.targetPos) this.targetPos.copy(pos); this.bobber.position.x = pos.x; this.bobber.position.z = pos.z; }

  cancel() {
    this.state = 'idle'; this.zone = null;
    this.group.visible = false; this.pole.visible = false;
  }
}
