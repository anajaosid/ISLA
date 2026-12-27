// Patibong / bubo rules — placement validity and results.
// A trap belongs on exposed tidal-flat habitat that the tide will cover at
// high water (so fish/crabs swim in) and expose again at low water.

export const MAX_TRAPS = 6;
export const TRAP_MIN_HOURS = 2; // in-game hours before it can yield

export function validatePlacement({ terrainHeight, tideHeight, slope, habitats, trapCount }) {
  if (trapCount >= MAX_TRAPS) return { ok: false, reasonKey: 'max_traps' };
  if (!habitats || !habitats.includes('mudflat')) return { ok: false, reasonKey: 'trap_invalid_habitat' };
  if (slope > 0.35) return { ok: false, reasonKey: 'trap_invalid_slope' };
  // permanently dry land (above typical high tide) is invalid…
  if (terrainHeight > 0.95) return { ok: false, reasonKey: 'trap_invalid_dry' };
  // …and so is terrain still underwater at placement (flat not yet exposed)
  if (terrainHeight < tideHeight - 0.12) return { ok: false, reasonKey: 'trap_invalid_deep' };
  return { ok: true };
}

export function trapElapsedHours(placedAtMinutes, nowMinutes) {
  return Math.max(0, (nowMinutes - placedAtMinutes) / 60);
}

export function trapReady(placedAtMinutes, nowMinutes) {
  return trapElapsedHours(placedAtMinutes, nowMinutes) >= TRAP_MIN_HOURS;
}

/**
 * Roll the result ONCE (caller persists it so reloads cannot re-roll/duplicate).
 * Returns {kind:'empty'|'catch'|'danger', speciesId?, count?}
 */
export function rollTrapResult({ elapsedHours, baitUsed, tidePhase }, rng = Math.random) {
  if (elapsedHours < TRAP_MIN_HOURS) return { kind: 'empty' };
  // small danger chance: a stonefish wanders in (gameplay warning, never an item)
  if (rng() < 0.08) return { kind: 'danger', speciesId: 'stonefish' };
  const base = 0.45 + Math.min(0.35, elapsedHours * 0.04) + (baitUsed ? 0.18 : 0) + (tidePhase === 'rising' ? 0.08 : 0);
  if (rng() > base) return { kind: 'empty' };
  const table = [
    ['alimango', 0.34], ['sapsap', 0.22], ['bisugo', 0.16],
    ['dilis', 0.12], ['tamban', 0.08], ['pusit', 0.08],
  ];
  let r = rng(), pick = 'sapsap';
  for (const [id, w] of table) { if (r < w) { pick = id; break; } r -= w; }
  const count = 1 + (rng() < Math.min(0.7, elapsedHours * 0.08) ? 1 : 0) + (rng() < 0.18 && elapsedHours > 4 ? 1 : 0);
  return { kind: 'catch', speciesId: pick, count: Math.min(3, count) };
}
