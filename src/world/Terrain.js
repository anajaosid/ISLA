// Analytic terrain height — the single source of truth used by the rendered
// mesh, player grounding, boat depth/grounding, trap validity and habitat
// classification. Water height comes from TideSystem; depth = tide - height.

export const MUDFLAT_CENTER = { x: -74, z: 26 };
export const REEF_CENTER = { x: 88, z: 88 };
export const ISLET_CENTER = { x: 150, z: -122 };
export const MANGROVE_CENTER = { x: -52, z: -52 };

function clamp01(v) { return Math.min(1, Math.max(0, v)); }
function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
function lerp(a, b, t) { return a + (b - a) * t; }

// gentle deterministic undulation (no Math.random → mesh and gameplay agree)
export function noise2(x, z) {
  return Math.sin(x * 0.21 + z * 0.13) * 0.5 + Math.sin(x * 0.07 - z * 0.19) * 0.5;
}

function radialProfile(r) {
  // main island: village plateau → beach → shallows → deep
  if (r < 16) return 2.3;
  if (r < 40) return lerp(2.3, 0.7, smoothstep(16, 40, r));
  if (r < 64) return lerp(0.7, -1.3, smoothstep(40, 64, r));
  if (r < 120) return lerp(-1.3, -4.6, smoothstep(64, 120, r));
  return lerp(-4.6, -7.5, smoothstep(120, 185, r));
}

export const RIVER_POINTS = [[-40, -36], [-47, -24], [-54, -12], [-60, 2], [-66, 14], [-72, 24]];
function _segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
export function riverDist(x, z) {
  let d = Infinity;
  for (let i = 0; i < RIVER_POINTS.length - 1; i++)
    d = Math.min(d, _segDist(x, z, RIVER_POINTS[i][0], RIVER_POINTS[i][1], RIVER_POINTS[i + 1][0], RIVER_POINTS[i + 1][1]));
  return d;
}

export function terrainHeight(x, z) {
  let r = Math.hypot(x, z);
  // the island stretches farther north-west (inland) than toward the pier/reef,
  // so the south-east coastline the village grew up on stays where it was
  if (r > 0.01) {
    const nx = x / r, nz = z / r;
    const stretch = 1 + 0.55 * Math.max(0, -nz) + 0.45 * Math.max(0, -nx) + 0.12 * Math.max(0, nx);
    r = r / stretch;
  }
  let h = radialProfile(r);

  // the green hill in the island's north-west shoulder (river source)
  {
    const dh = Math.hypot(x + 40, z + 36);
    h += 2.6 * Math.exp(-(dh * dh) / (2 * 22 * 22));
  }
  // river carved from the hill down to the mudflat pool — shallow, wadeable
  {
    const rd = riverDist(x, z);
    if (rd < 3.6 && h > -1.2) {
      const bed = -0.5;
      h = lerp(h, bed, (1 - smoothstep(1.1, 3.6, rd)) * 0.9);
    }
  }

  // western tidal-flat lobe: broad, very gentle, around/below sea level
  const dx = (x - MUDFLAT_CENTER.x) / 30, dz = (z - MUDFLAT_CENTER.z) / 20;
  const dFlat = Math.hypot(dx, dz);
  if (dFlat < 1.6) {
    const flatH = 0.05 + noise2(x * 0.6, z * 0.6) * 0.16;
    const w = 1 - smoothstep(0.75, 1.5, dFlat);
    h = lerp(h, flatH, w);
  }

  // rocky islet to the east
  const dIslet = Math.hypot(x - ISLET_CENTER.x, z - ISLET_CENTER.z);
  if (dIslet < 42) {
    const isletH = lerp(1.7, -5.5, smoothstep(4, 30, dIslet)) + noise2(x, z) * 0.25 * (1 - smoothstep(0, 18, dIslet));
    const w = 1 - smoothstep(22, 40, dIslet);
    h = lerp(h, Math.max(isletH, -6), w * 0.95);
  }

  // Isla Verde: a bigger island now, with Mt. Verde rising on its east side
  const dVerde = Math.hypot(x - 150, z - 95);
  if (dVerde < 85) {
    let vh = lerp(3.0, -6, smoothstep(12, 64, dVerde));
    const dhv = Math.hypot(x - 164, z - 84);
    vh += 6.5 * Math.exp(-(dhv * dhv) / (2 * 17 * 17));
    h = Math.max(h, vh);
  }
  const dPuerto = Math.hypot(x + 155, z + 135);
  if (dPuerto < 80) h = Math.max(h, lerp(3.2, -6, smoothstep(10, 72, dPuerto)));

  // small undulation on land only, keep the mudflat tame
  const landFactor = 1 - smoothstep(30, 55, r);
  h += noise2(x, z) * 0.14 * landFactor;
  return h;
}

export function terrainSlope(x, z) {
  const e = 1.2;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

/** Habitat tags at a point (used by fishing + traps). */
export function habitatsAt(x, z, tideHeight) {
  const tags = [];
  const h = terrainHeight(x, z);
  const dFlat = Math.hypot((x - MUDFLAT_CENTER.x) / 30, (z - MUDFLAT_CENTER.z) / 20);
  const dReef = Math.hypot(x - REEF_CENTER.x, z - REEF_CENTER.z);
  const dMang = Math.hypot(x - MANGROVE_CENTER.x, z - MANGROVE_CENTER.z);
  const dIslet = Math.hypot(x - ISLET_CENTER.x, z - ISLET_CENTER.z);
  if (dFlat < 1.25) tags.push('mudflat');
  if (dReef < 30) tags.push('reef');
  if (dMang < 24) tags.push('mangrove');
  if (dIslet < 24) tags.push('reef', 'shore');
  const depth = tideHeight - h;
  if (h > tideHeight) tags.push('shore');                    // dry beach/land edge
  else if (depth < 2.2) tags.push('shore');                  // shallows
  if (depth >= 3.5) tags.push('open');                       // deeper water
  if (!tags.length) tags.push('open');
  return [...new Set(tags)];
}

export function locationNameKey(x, z) {
  const dFlat = Math.hypot((x - MUDFLAT_CENTER.x) / 30, (z - MUDFLAT_CENTER.z) / 20);
  if (dFlat < 1.25) return 'location_mudflat';
  if (Math.hypot(x - REEF_CENTER.x, z - REEF_CENTER.z) < 32) return 'location_reef';
  if (Math.hypot(x - ISLET_CENTER.x, z - ISLET_CENTER.z) < 26) return 'location_islet';
  if (Math.hypot(x - MANGROVE_CENTER.x, z - MANGROVE_CENTER.z) < 26) return 'location_mangrove';
  if (Math.hypot(x, z) < 46) return 'location_village';
  return 'location_open';
}
