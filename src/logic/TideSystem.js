// Pure tide model — shared by visuals (water plane), walkable terrain checks,
// boat depth and trap validity, so they can never disagree.
// Semi-diurnal simplification: ~two high / two low tides per in-game day.

export const TIDE_AMPLITUDE = 0.9; // metres above/below mean sea level
export const TIDE_PERIOD_HOURS = 12.42;
const PHASE = 0.7; // makes early morning a rising tide near mid-level (tuned in playtest)

export function tideHeightAt(totalMinutes) {
  const hours = totalMinutes / 60;
  return TIDE_AMPLITUDE * Math.sin((2 * Math.PI * hours) / TIDE_PERIOD_HOURS + PHASE);
}

export function tideDerivativeAt(totalMinutes) {
  const hours = totalMinutes / 60;
  return Math.cos((2 * Math.PI * hours) / TIDE_PERIOD_HOURS + PHASE); // >0 rising
}

/** 'rising' | 'falling' | 'high' | 'low' */
export function tidePhaseAt(totalMinutes) {
  const h = tideHeightAt(totalMinutes);
  if (h > 0.68) return 'high';
  if (h < -0.68) return 'low';
  return tideDerivativeAt(totalMinutes) >= 0 ? 'rising' : 'falling';
}

/** Minutes until the next high/low turn — analytic, matches tidePhaseAt. */
export function nextTideTransitionAt(totalMinutes) {
  const hours = totalMinutes / 60;
  const omega = (2 * Math.PI) / TIDE_PERIOD_HOURS;
  // extrema where sin(...) = ±1 → angle = π/2 + kπ
  const angle = omega * hours + PHASE;
  const k = Math.ceil((angle - Math.PI / 2) / Math.PI - 1e-9);
  const nextAngle = Math.PI / 2 + k * Math.PI;
  const nextHours = (nextAngle - PHASE) / omega;
  return nextHours * 60;
}

export function waterDepthAt(terrainHeight, totalMinutes) {
  return tideHeightAt(totalMinutes) - terrainHeight;
}

export function formatGameTime(totalMinutes) {
  const mins = Math.floor(totalMinutes) % (24 * 60);
  const h = Math.floor(mins / 60), m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function dayOf(totalMinutes) { return Math.floor(totalMinutes / (24 * 60)) + 1; }
export function hourOf(totalMinutes) { return (totalMinutes / 60) % 24; }

/** time-of-day bucket used by species data */
export function timeBucketAt(totalMinutes) {
  const h = hourOf(totalMinutes);
  if (h >= 5 && h < 9) return 'morning';
  if (h >= 9 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'evening';
  return 'night';
}
