import * as THREE from 'three';
import { terrainHeight } from '../world/Terrain.js';

const bambooMat = new THREE.MeshStandardMaterial({ color: '#a98d5f', roughness: 1, flatShading: true });
const darkMat = new THREE.MeshStandardMaterial({ color: '#5d4a2e', roughness: 1 });

export function makeBuboMesh() {
  const g = new THREE.Group();
  // woven conical trap: stacked rings narrowing to a funnel mouth
  for (let i = 0; i < 5; i++) {
    const r = 0.62 - i * 0.1;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045, 6, 14), bambooMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.12 + i * 0.17;
    g.add(ring);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.85, 0.05), bambooMat);
    rib.position.set(Math.cos(a) * 0.48, 0.45, Math.sin(a) * 0.48);
    rib.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    g.add(rib);
  }
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.12, 12), darkMat);
  base.position.y = 0.06; g.add(base);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 12), darkMat);
  mouth.rotation.x = Math.PI / 2; mouth.position.y = 0.95; g.add(mouth);
  // marker pole + flag (visible calls from the banca)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 6), darkMat);
  pole.position.set(0.55, 1.2, 0); g.add(pole);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.32, 0.03), new THREE.MeshStandardMaterial({ color: '#d94f38', roughness: 0.8 }));
  flag.position.set(0.83, 2.25, 0); g.add(flag);
  g.userData.flag = flag;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export class TrapVisuals {
  constructor(scene) {
    this.scene = scene; this.meshes = new Map();
  }
  sync(traps, tideHeight, tSec) {
    const alive = new Set(traps.map(t => t.id));
    for (const [id, mesh] of this.meshes) {
      if (!alive.has(id)) { this.scene.remove(mesh); this.meshes.delete(id); }
    }
    for (const t of traps) {
      if (!this.meshes.has(t.id)) {
        const m = makeBuboMesh();
        m.position.set(t.x, terrainHeight(t.x, t.z), t.z);
        this.scene.add(m); this.meshes.set(t.id, m);
      }
      const mesh = this.meshes.get(t.id);
      mesh.position.y = terrainHeight(t.x, t.z);
      if (mesh.userData.flag) mesh.userData.flag.rotation.y = Math.sin(tSec * 2.2 + t.x) * 0.35;
      mesh.visible = true;
      void tideHeight;
    }
  }
  clear() {
    for (const mesh of this.meshes.values()) this.scene.remove(mesh);
    this.meshes.clear();
  }
}
