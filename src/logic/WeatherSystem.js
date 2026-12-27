// Gentle weather: calm / cloudy / rainy / windy. Deterministic-ish transitions
// so a forecast is meaningful. Weather never creates unfair storms.

export const WEATHER_TYPES = ['calm', 'cloudy', 'rainy', 'windy', 'bagyo'];
export const WEATHER_MOD = {
  calm:   { waveAmp: 0.55, fishBonus: 1.0,  fog: 0.0045, labelKey: 'weather_calm' },
  cloudy: { waveAmp: 0.8,  fishBonus: 1.05, fog: 0.007,  labelKey: 'weather_cloudy' },
  rainy:  { waveAmp: 1.1,  fishBonus: 1.15, fog: 0.011,  labelKey: 'weather_rainy' },
  windy:  { waveAmp: 1.6,  fishBonus: 0.85, fog: 0.006,  labelKey: 'weather_windy' },
  bagyo:  { waveAmp: 2.1,  fishBonus: 0.7,  fog: 0.017, labelKey: 'weather_bagyo' },
};

function slotRand(slotIndex) {
  let h = (slotIndex + 0x9e3779b9) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 2246822519);
  h ^= h >>> 13; h = Math.imul(h, 3266489917);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Pick the next weather for a given absolute game-time slot. */
export function weatherForSlot(slotIndex, hour) {
  const rnd = slotRand(slotIndex);
  if (rnd < 0.45) return 'calm';
  if (rnd < 0.70) return 'cloudy';
  if (rnd < 0.85) return 'rainy';
  return 'windy';
}

/** Bagyo (storm) days: rare whole-day storms from day 3 onward, never two in a row. */
export function isBagyoDay(day) {
  if (day < 3) return false;
  const raw = d => slotRand(d * 7 + 7717) < 0.12;
  return raw(day) && !raw(day - 1);
}

/** Weather lasts 3–5 in-game hours. Returns {type, slotEndMinutes}. */
export function weatherAt(totalMinutes, daySeed) {
  const day = Math.floor(totalMinutes / 1440);
  if (isBagyoDay(day)) return { type: 'bagyo', slotEndMinutes: (day + 1) * 1440 };
  const slotHours = 4;
  const slot = Math.floor(totalMinutes / 60 / slotHours);
  return {
    type: weatherForSlot(slot + (daySeed || 0) + 2, (totalMinutes / 60) % 24), // +2: calm first morning
    slotEndMinutes: (slot + 1) * slotHours * 60,
  };
}
