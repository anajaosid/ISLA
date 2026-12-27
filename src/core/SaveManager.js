// IndexedDB primary save (with LocalStorage fallback).
// Atomicity strategy: write to a temp key first, only then replace the main
// key. A failed/interrupted save can never erase the previous good save.

import { validateAndMigrate, SAVE_VERSION } from './GameState.js';

const DB_NAME = 'isla-buhay-sa-dagat';
const STORE = 'saves';
const MAIN_KEY = 'slot1';
const TMP_KEY = 'slot1_tmp';
const LS_KEY = 'isla_save_v1';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no-idb'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbGet(db, key) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbDelete(db, key) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch { resolve(); }
  });
}

export class SaveManager {
  constructor(speciesDb = []) { this.speciesDb = speciesDb; this.lastError = null; }

  serialize(state) {
    // deep clone through JSON so timers/DOM never leak into the save and
    // so validation sees exactly what would be stored
    return JSON.parse(JSON.stringify({ ...state, savedWithVersion: SAVE_VERSION }));
  }

  async save(state) {
    const payload = this.serialize(state);
    // validate the exact payload before touching storage
    const checked = validateAndMigrate(payload, this.speciesDb);
    if (!checked) throw new Error('invalid-state');
    checked.savedWithVersion = SAVE_VERSION;
    try {
      const db = await openDb();
      await idbPut(db, TMP_KEY, checked);          // 1) temp write
      await idbPut(db, MAIN_KEY, checked);         // 2) replace main only after temp succeeds
      await idbDelete(db, TMP_KEY);
      db.close();
      return { ok: true, source: 'indexeddb' };
    } catch (err) {
      this.lastError = err;
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(checked));
        return { ok: true, source: 'localstorage' };
      } catch (e2) {
        this.lastError = e2;
        return { ok: false, error: e2 };
      }
    }
  }

  async load() {
    try {
      const db = await openDb();
      const raw = await idbGet(db, MAIN_KEY);
      db.close();
      if (raw) {
        const state = validateAndMigrate(raw, this.speciesDb);
        if (state) return { state, source: 'indexeddb' };
      }
    } catch { /* fall through to localStorage */ }
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const state = validateAndMigrate(JSON.parse(raw), this.speciesDb);
        if (state) return { state, source: 'localstorage' };
      }
    } catch { /* corrupted fallback → no save */ }
    return null;
  }

  async hasSave() {
    const loaded = await this.load();
    return !!loaded;
  }

  async deleteSave() {
    try {
      const db = await openDb();
      await idbDelete(db, MAIN_KEY); await idbDelete(db, TMP_KEY);
      db.close();
    } catch { /* ignore */ }
    try { localStorage.removeItem(LS_KEY); } catch { /* ignore */ }
  }
}
