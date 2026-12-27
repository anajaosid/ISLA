const KEY = 'isla_settings_v1';
export const DEFAULT_SETTINGS = {
  language: 'fil',
  graphics: 'medium',
  pixelated: false,
  textScale: 1,
  uiScale: 1,
  cameraSensitivity: 1,
  reducedShake: false,
  daySpeed: 1,
  showDebug: false,
  musicVolume: 0.35,
  ambienceVolume: 0.5,
  sfxVolume: 0.7,
  narration: true,
  voiceVolume: 0.9,
  narratorVoice: 'boses', // 'boses' = natural recorded pack (narr2), 'classic' = Edge TTS pack (narr)
};
export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
}
export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}
