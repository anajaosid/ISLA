import en from '../data/localization/en.json';
import fil from '../data/localization/fil.json';

const dicts = { en, fil };

export class Localization {
  constructor(lang = 'fil') { this.lang = dicts[lang] ? lang : 'fil'; }
  setLang(lang) { if (dicts[lang]) this.lang = lang; }
  get isFil() { return this.lang === 'fil'; }
  t(key, params = {}) {
    let s = dicts[this.lang]?.[key] ?? dicts.en?.[key] ?? key;
    for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  }
  /** pick Fil/English field from data objects like {fil,en} or {nameFil...} handled by caller */
  pick(obj) {
    if (!obj) return '';
    return this.isFil ? (obj.fil ?? obj.nameFil ?? obj.en ?? '') : (obj.en ?? obj.fil ?? '');
  }
}
export function createLocalization(lang) { return new Localization(lang); }
