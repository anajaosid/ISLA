// Market pricing — pure functions, unit-tested. Protected/dangerous species
// can never be priced for sale.

export const GRADE_MULT = { S: 1.45, A: 1.2, B: 1.0, C: 0.8 };
export const DISH_QUALITY_MULT = { perfect: 1.5, good: 1.15, under: 0.55, burnt: 0.35 };

export function rawFishPrice(sp, inst, demand = 1, locationMult = 1) {
  if (!sp || sp.protected || sp.type === 'observation' || sp.danger) return 0;
  const freshness = Math.max(0, Math.min(1, (inst.freshness ?? 100) / 100));
  const sizeFactor = 0.7 + Math.min(2.2, inst.sizeKg || sp.sizeMinKg) * 0.18;
  const q = GRADE_MULT[inst.grade] || 1;
  const price = sp.basePrice * sizeFactor * (0.35 + 0.65 * freshness) * q * demand * locationMult;
  return Math.max(1, Math.round(price));
}

export function dishPrice(basePrice, quality, freshness = 100) {
  const m = DISH_QUALITY_MULT[quality] || 1;
  const f = Math.max(0.3, Math.min(1, freshness / 100));
  return Math.max(1, Math.round(basePrice * m * (0.5 + 0.5 * f)));
}

/** Daily demand multiplier 0.85–1.3, deterministic per in-game day + location. */
export function dailyDemand(dayIndex, locationId = 'village') {
  let h = (dayIndex * 2654435761) >>> 0;
  for (const ch of locationId) h = ((h ^ ch.charCodeAt(0)) * 16777619) >>> 0;
  const r = (h % 1000) / 1000;
  return +(0.85 + r * 0.45).toFixed(2);
}

export function canSell(sp) {
  return !!sp && !sp.protected && sp.type !== 'observation' && !sp.danger;
}
