// Central game state + inventory invariants.
// Invariants enforced here & in validateAndMigrate():
//  - counts never negative, uids unique (anti-duplication across reloads)
//  - protected/dangerous species never enter sellable inventory as fish items
//    (dangerous catchables like lionfish are held only as 'dangerHold' and
//     must be released/discarded; they are stripped to a release on load)

export const SAVE_VERSION = 1;
export const CONTAINERS = ['inventory', 'boatCargo', 'homeStorage'];

export function createNewState() {
  return {
    version: SAVE_VERSION,
    createdAtMinutes: 420,
    timeMinutes: 420,           // Day 1, 07:00
    currency: 350,
    nextUid: 1,
    player: { x: -3, z: -7, yaw: 2.6, onBoat: false, seatedOnBoat: true },
    boat: {
      x: 42, z: 41, yaw: 0.82, fuel: 12, condition: 78,
      moored: true, mooringId: 'home_dock', paint: '#2e6f8e', name: 'Bituin', engineOn: false,
    },
    inventory: [], boatCargo: [], homeStorage: [],
    toolsOwned: ['handline'],
    upgrades: { iceBox: false, bigTank: false, engine: false, lamp: false },
    traps: [],
    discovered: {},            // speciesId -> {count, biggestKg, firstAtMinutes}
    learnedRecipes: ['inihaw'],
    quests: {},                // id -> {status, progress, stage}
    flags: {},
    journal: [],               // {atMinutes, textFil, textEn, kind}
    reputation: 0,
    stats: { catchCount: 0, cookedCount: 0, earnedTotal: 0, trapsSet: 0, trapsHarvested: 0, released: 0 },
    settings: null,
  };
}

export function starterInventory(state) {
  addStack(state, 'inventory', 'pain', 5);
  addStack(state, 'inventory', 'rice', 2);
  addStack(state, 'inventory', 'calamansi', 2);
  addStack(state, 'inventory', 'vinegar', 1);
  addStack(state, 'inventory', 'toyo', 1);
  addStack(state, 'inventory', 'garlic', 1);
  addStack(state, 'inventory', 'onion', 1);
  addStack(state, 'inventory', 'tomato', 1);
  addStack(state, 'inventory', 'ginger', 1);
  addStack(state, 'inventory', 'salt', 1);
  addStack(state, 'inventory', 'tamarind', 1);
  addStack(state, 'inventory', 'coconut_milk', 1);
  addStack(state, 'inventory', 'chili', 1);
  return state;
}

export function makeUid(state) { return 'u' + (state.nextUid++); }

export function addInstance(state, container, fields) {
  const inst = { uid: makeUid(state), qty: 1, freshness: 100, ...fields };
  state[container].push(inst);
  return inst;
}

/** Stackable goods (bait, ingredients, traps, fuel canisters): one row per itemId. */
export function addStack(state, container, itemId, qty = 1) {
  if (qty <= 0) return null;
  const row = state[container].find(i => i.itemId === itemId && i.kind === 'stack');
  if (row) { row.qty += qty; return row; }
  return addInstance(state, container, { itemId, kind: 'stack', qty, freshness: 100 });
}

export function countItem(state, container, itemId) {
  return state[container].filter(i => i.itemId === itemId).reduce((a, i) => a + (i.qty || 1), 0);
}

/** Remove qty of a stackable item (or one unique instance if uid given). Returns true on success. */
export function removeItem(state, container, itemId, qty = 1, uid = null) {
  const arr = state[container];
  if (uid) {
    const idx = arr.findIndex(i => i.uid === uid);
    if (idx < 0) return false;
    arr.splice(idx, 1);
    return true;
  }
  let remaining = qty;
  for (let i = arr.length - 1; i >= 0 && remaining > 0; i--) {
    const row = arr[i];
    if (row.itemId !== itemId || row.kind !== 'stack') continue;
    const take = Math.min(row.qty, remaining);
    row.qty -= take; remaining -= take;
    if (row.qty <= 0) arr.splice(i, 1);
  }
  return remaining === 0;
}

export function findInstance(state, container, uid) {
  return state[container].find(i => i.uid === uid) || null;
}

export function removeInstance(state, container, uid) {
  const arr = state[container];
  const idx = arr.findIndex(i => i.uid === uid);
  if (idx < 0) return false;
  arr.splice(idx, 1);
  return true;
}

/** Transfer one instance (same object identity fields, uid preserved) between containers once. */
export function transferInstance(state, from, to, uid) {
  const inst = findInstance(state, from, uid);
  if (!inst) return false;
  // stackable rows merge on the target side to avoid pile-ups
  if (inst.kind === 'stack') {
    const qty = inst.qty;
    removeInstance(state, from, uid);
    addStack(state, to, inst.itemId, qty);
    return true;
  }
  removeInstance(state, from, uid);
  state[to].push(inst);
  return true;
}

export function containerWeightKg(state, container, itemDb) {
  let w = 0;
  for (const i of state[container]) {
    if (i.kind === 'fish') w += i.sizeKg || 0;
    else { const def = itemDb[i.itemId]; w += (def?.weightKg || 0.3) * (i.qty || 1); }
  }
  return +w.toFixed(2);
}

/** Freshest matching fish instance in a container meeting min freshness. */
export function findUsableFish(state, container, speciesIds, minFreshness = 20) {
  const cands = state[container].filter(i => i.kind === 'fish' && speciesIds.includes(i.speciesId) && (i.freshness ?? 100) >= minFreshness);
  cands.sort((a, b) => (b.freshness - a.freshness) || (b.sizeKg - a.sizeKg));
  return cands[0] || null;
}

export function applyFreshnessDecay(state, elapsedGameHours) {
  if (elapsedGameHours <= 0) return;
  const iceFactor = state.upgrades?.iceBox ? 0.35 : 1;
  const perContainer = { inventory: 1, boatCargo: 0.8, homeStorage: 0.45 };
  for (const c of CONTAINERS) {
    for (const i of state[c]) {
      if (i.kind === 'fish') i.freshness = Math.max(0, (i.freshness ?? 100) - 5.5 * elapsedGameHours * iceFactor * perContainer[c]);
      else if (i.kind === 'dish') {
        const rate = i.preserved ? 0.4 : 1.8;
        i.freshness = Math.max(0, (i.freshness ?? 100) - rate * elapsedGameHours * perContainer[c]);
      }
      if (i.freshness !== undefined) i.freshness = +i.freshness.toFixed(1);
    }
  }
}

export function addJournal(state, kind, textFil, textEn) {
  state.journal.unshift({ atMinutes: state.timeMinutes, kind, textFil, textEn });
  if (state.journal.length > 80) state.journal.length = 80;
}

/**
 * Validate + repair a loaded save. Returns a safe state or null if unusable.
 * Never returns negative counts / duplicate uids.
 */
export function validateAndMigrate(raw, speciesDb = []) {
  if (!raw || typeof raw !== 'object') return null;
  const s = createNewState();
  const merged = { ...s, ...raw };
  merged.version = SAVE_VERSION;
  if (!Array.isArray(merged.inventory)) merged.inventory = [];
  if (!Array.isArray(merged.boatCargo)) merged.boatCargo = [];
  if (!Array.isArray(merged.homeStorage)) merged.homeStorage = [];
  if (!Array.isArray(merged.traps)) merged.traps = [];
  if (typeof merged.currency !== 'number' || !Number.isFinite(merged.currency)) merged.currency = 0;
  merged.currency = Math.max(0, Math.floor(merged.currency));
  if (typeof merged.timeMinutes !== 'number' || !Number.isFinite(merged.timeMinutes)) merged.timeMinutes = 420;
  merged.boat = { ...s.boat, ...(raw.boat || {}) };
  merged.boat.fuel = clamp(merged.boat.fuel, 0, 20);
  merged.boat.condition = clamp(merged.boat.condition, 0, 100);
  merged.boat.moored = !!merged.boat.moored;
  // makina starts off until pull-started; old saves caught underway keep
  // their engine (they were sailing), docked saves start cold
  merged.boat.engineOn = raw.boat && raw.boat.engineOn !== undefined ? !!raw.boat.engineOn : !merged.boat.moored;
  merged.player = { ...s.player, ...(raw.player || {}) };
  merged.player.seatedOnBoat = merged.player.seatedOnBoat !== false;
  if (!Array.isArray(merged.learnedRecipes) || !merged.learnedRecipes.length) merged.learnedRecipes = ['inihaw'];
  merged.discovered = (merged.discovered && typeof merged.discovered === 'object') ? merged.discovered : {};
  merged.quests = (merged.quests && typeof merged.quests === 'object') ? merged.quests : {};
  merged.flags = (merged.flags && typeof merged.flags === 'object') ? merged.flags : {};
  merged.upgrades = { iceBox: false, ...(raw.upgrades || {}) };
  merged.stats = { catchCount: 0, cookedCount: 0, earnedTotal: 0, trapsSet: 0, trapsHarvested: 0, released: 0, ...(raw.stats || {}) };
  if (!Array.isArray(merged.journal)) merged.journal = [];

  const byId = new Map(speciesDb.map(f => [f.id, f]));
  const seenUid = new Set();
  let maxUid = 0;
  const cleanContainer = (arr) => arr.filter(i => {
    if (!i || typeof i !== 'object' || !i.itemId) return false;
    if (i.kind === 'stack') { i.qty = Math.max(0, Math.floor(i.qty || 0)); return i.qty > 0 && i.qty < 9999; }
    if (i.kind === 'fish') {
      const sp = byId.get(i.speciesId);
      if (!sp || sp.protected || sp.type === 'observation') return false; // never persist these as inventory
      i.freshness = clamp(i.freshness ?? 100, 0, 100);
      i.sizeKg = Math.max(0.01, +((i.sizeKg || sp.sizeMinKg).toFixed(2)));
      return true;
    }
    if (i.kind === 'dish') { i.freshness = clamp(i.freshness ?? 100, 0, 100); return true; }
    if (i.kind === 'dangerHold') return false; // dangerous holds must be released, never saved as goods
    return true;
  }).map(i => {
    if (!i.uid || seenUid.has(i.uid)) i.uid = 'u' + (++maxUid);
    seenUid.add(i.uid);
    const n = parseInt(String(i.uid).replace(/\D/g, ''), 10);
    if (Number.isFinite(n)) maxUid = Math.max(maxUid, n);
    return i;
  });
  merged.inventory = cleanContainer(merged.inventory);
  merged.boatCargo = cleanContainer(merged.boatCargo);
  merged.homeStorage = cleanContainer(merged.homeStorage);
  merged.nextUid = Math.max((raw.nextUid || 1), maxUid + 1);
  // traps: keep valid rows only, de-dupe by id
  const trapIds = new Set();
  merged.traps = merged.traps.filter(t => t && t.id && !trapIds.has(t.id) && (trapIds.add(t.id), true))
    .map(t => ({
      id: t.id, x: +t.x || 0, z: +t.z || 0, type: t.type || 'bubo',
      baitUsed: !!t.baitUsed, placedAtMinutes: +t.placedAtMinutes || merged.timeMinutes,
      retrieved: !!t.retrieved, result: (!t.retrieved && t.result && typeof t.result === 'object') ? t.result : null,
    })).filter(t => !t.retrieved);
  return merged;
}

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}
