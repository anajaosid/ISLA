// Cooking timing quality — pure, unit-tested.

export function qualityForProgress(p) {
  if (p >= 0.55 && p <= 0.82) return 'perfect';
  if ((p >= 0.38 && p < 0.55) || (p > 0.82 && p <= 0.93)) return 'good';
  if (p < 0.38) return 'under';
  return 'burnt';
}

export const QUALITY_LABEL_KEY = {
  perfect: 'cook_perfect', good: 'cook_good', under: 'cook_under', burnt: 'cook_burnt',
};
