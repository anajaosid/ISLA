// Data-driven fishing: species from fish.json filtered/scored by habitat,
// depth, time, method, bait, weather and tide phase. No generic random fish.

export function waterDepth(terrainHeight, tideHeight) { return tideHeight - terrainHeight; }

export function speciesEligible(sp, ctx) {
  if (!sp.type || sp.type === 'observation') {
    // observation species only from the trap/turtle systems, never by rod
    if (!(sp.id === 'puffer' || sp.id === 'lionfish')) return false;
  }
  if (ctx.method && sp.methods && sp.methods.length && !sp.methods.includes(ctx.method)) return false;
  const depth = waterDepth(ctx.terrainHeight, ctx.tideHeight);
  if (depth < (sp.depthMin ?? 0) - 0.01) return false;
  if (depth > (sp.depthMax ?? 99)) return false;
  if (ctx.habitats && sp.habitats && ctx.habitats.length && sp.habitats.length) {
    if (!sp.habitats.some(h => ctx.habitats.includes(h))) return false;
  }
  return true;
}

export function speciesWeight(sp, ctx) {
  let w = Math.max(0.2, sp.rarity || 3);
  const bucket = ctx.timeBucket;
  if (bucket && sp.times && sp.times.includes(bucket)) w *= 1.7;
  else if (sp.times && sp.times.length) w *= 0.45;
  if (ctx.weather === 'rainy') w *= 1.15;
  if (ctx.weather === 'windy') w *= 0.85;
  if (ctx.method === 'rod' && (sp.rarity || 3) <= 2) w *= 1.35; // rod helps for big fish
  if (ctx.method === 'trolling') w *= 1.15;
  if (ctx.tidePhase === 'rising' || ctx.tidePhase === 'falling') w *= 1.25; // moving tide feeds fish
  if (ctx.baitUsed) w *= 1.2;
  return w;
}

export function weightedPick(list, weights, rng = Math.random) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!list.length || total <= 0) return null;
  let r = rng() * total;
  for (let i = 0; i < list.length; i++) { r -= weights[i]; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}

export function rollCatch(speciesDb, ctx, rng = Math.random) {
  const eligible = speciesDb.filter(sp => speciesEligible(sp, ctx));
  if (!eligible.length) return null;
  return weightedPick(eligible, eligible.map(sp => speciesWeight(sp, ctx)), rng);
}

/** seconds until a bite (real seconds) */
export function biteDelaySeconds(ctx, rng = Math.random) {
  let base = 5 + rng() * 9;
  if (ctx.weather === 'rainy') base *= 0.8;
  if (ctx.method === 'trolling') base = 6 + rng() * 10;
  if (ctx.tidePhase === 'rising') base *= 0.85;
  return Math.max(2.5, base);
}

export function rollSizeKg(sp, rng = Math.random) {
  const t = Math.pow(rng(), 1.6); // biased small, occasionally big
  return +(sp.sizeMinKg + (sp.sizeMaxKg - sp.sizeMinKg) * t).toFixed(2);
}

export function gradeForSize(sp, sizeKg) {
  const frac = (sizeKg - sp.sizeMinKg) / Math.max(0.001, sp.sizeMaxKg - sp.sizeMinKg);
  if (frac >= 0.85) return 'S';
  if (frac >= 0.6) return 'A';
  if (frac >= 0.35) return 'B';
  return 'C';
}

/** Reel timing mini-game: sweet-zone width shrinks for rare fish. */
export function reelZoneFor(sp, rng = Math.random) {
  const width = sp.rarity <= 1 ? 0.10 : sp.rarity <= 2 ? 0.16 : sp.rarity <= 3 ? 0.22 : 0.28;
  const start = 0.08 + rng() * (0.84 - width);
  return { start, end: start + width };
}

export function reelSuccess(progress, zone) {
  return progress >= zone.start && progress <= zone.end;
}
