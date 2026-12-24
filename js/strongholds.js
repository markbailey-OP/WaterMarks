import { 
  gameGrid, 
  TEAM_COUNT, 
  getRosterType,
  addGold
} from "./gameState.js";
import {
  isPromoted,
  raiseToLevel,
  getClassTier,
  applyWeaponExpRecord,
  MAX_LEVEL,
  TRAINEE_MAX_LEVEL,
  TIER_LEVEL_BONUS
} from "./exp.js";
import {
  applyPromotion,
  getPromotionOptions,
  getPromotionItem,
  requiresPromotionItem,
  PROMOTION_LEVEL
} from "./promotion.js";
import {
  consumeWeaponUse,
  equipNextAvailableWeapon,
  giveMissingDefaultWeapons
} from "./inventory.js";
import {
  applyArmory,
  carryArmory,
  applyStatBoosts,
  moveStatBoosts
} from "./armory.js";
import { setMapDirty } from "./gameArea.js";
import { giveLuckyWeapon } from "./luckyWeapon.js";
import { rollPromotionShop } from "./cpu.js";
import { showToast } from "./utils.js";
import { reportCapture, reportDestroyed } from "./victory.js";
import { isMonster } from "./combat.js";
import { destroyTerrain } from "./terrainDestruction.js";
import { touchStats, carryStats } from "./stats.js";
import { giveJunaTo } from "./junaReward.js";
import * as Units from "./units.js";

// Unpromoted classes available for initial training/purchase.
const TRAINEES = ["Recruit", "Journeyman", "Trainee", "Pupil"];

// Base (unpromoted) monster classes CPU monster armies can reinforce.
// Promoted forms are added per-fort via addPromotedClassToFort when a unit promotes.
const BASE_MONSTERS = ["Revenant", "Bonewalker", "BoneArcher", "Initiate"];

// Default reinforcement pool by roster type (TEAM_ROSTERS in the map).
const ROSTER_POOLS = { human: TRAINEES, monster: BASE_MONSTERS };

export const isMonsterTeam = team => getRosterType(team) === "monster";

export function getDefaultUnitsForTeam(team) {
  return [...ROSTER_POOLS[getRosterType(team)]];
}

// ==========================================
// UNLOCKED UNITS AND PROMOTION SOURCES
// ==========================================

// Classes a team has unlocked for the shop (for example through braces).
const TEAMS = Array.from({ length: TEAM_COUNT }, (_, i) => i + 1);
const UNLOCKED_UNITS = Object.fromEntries(TEAMS.map(team => [team, new Set()]));
const PROMOTION_SOURCES = Object.fromEntries(TEAMS.map(team => [team, {}]));

export function unlockUnit(team, className) {
  (UNLOCKED_UNITS[team] ??= new Set()).add(className);
}

export function isUnitUnlocked(team, className) {
  return UNLOCKED_UNITS[team]?.has(className) ?? false;
}

export function getUnlockedUnits() {
  const saved = {};

  for (const [team, set] of Object.entries(UNLOCKED_UNITS)) {
    saved[team] = [...set];
  }

  return saved;
}

export function setUnlockedUnits(saved = {}) {
  for (const team of Object.keys(UNLOCKED_UNITS)) {
    UNLOCKED_UNITS[team] = new Set(saved?.[team] ?? []);
  }
}

// team -> { className: fromClass }. The class a team most recently
// promoted from to reach each class. The shop builds bought units from it.

export function setPromotionSource(team, className, fromClass) {
  (PROMOTION_SOURCES[team] ??= {})[className] = fromClass;
}

export function getPromotionSource(team, className) {
  return PROMOTION_SOURCES[team]?.[className] ?? null;
}

export function getPromotionSources() {
  const saved = {};

  for (const [team, map] of Object.entries(PROMOTION_SOURCES)) {
    saved[team] = { ...map };
  }

  return saved;
}

export function setPromotionSources(saved = {}) {
  for (const team of Object.keys(PROMOTION_SOURCES)) {
    const clean = {};

    for (const [to, from] of Object.entries(saved?.[team] ?? {})) {
      if (typeof Units[to] === "function" && typeof Units[from] === "function") {
        clean[to] = from;
      }
    }

    PROMOTION_SOURCES[team] = clean;
  }
}

// ==========================================
// FORT ROSTERS
// ==========================================

export function getAvailableUnits(team, fort = null) {
  if (fort && fort.availableUnits && Array.isArray(fort.availableUnits)) {
    return fort.availableUnits;
  }

  return getDefaultUnitsForTeam(team);
}

export function addPromotedClassToFort(fort, promotedClassName) {
  if (!fort || !promotedClassName) return;

  fort.availableUnits ??= getDefaultUnitsForTeam(fort.owner);

  if (!fort.availableUnits.includes(promotedClassName)) {
    fort.availableUnits.push(promotedClassName);
  }
}

// A class bought at the shop starts from scratch at this fort: no recorded
// levels, promotion history or weapon EXP carried over from earlier units.
// A promoted class is bought pre-built: the class the team last promoted
// from, at PROMOTION_LEVEL, then promoted. `bought` tells createSpawn not
// to copy that fort's weapon EXP record for the old class onto it.
export function addPurchasedClassToFort(fort, className) {
  if (!fort || !className) return;

  addPromotedClassToFort(fort, className);

  delete fort.unitLevels?.[className];
  delete fort.promotions?.[className];
  delete fort.armory?.[className];
  delete fort.statBoosts?.[className];
  delete fort.weaponExpRecords?.[className];

  const from = getPromotionSource(fort.owner, className);

  if (from) {
    fort.promotions ??= {};
    fort.promotions[className] = {
      from,
      fromLevel: PROMOTION_LEVEL,
      bought: true
    };
  }
}

// ==========================================
// FORT SLOTS
// ==========================================

export const MAX_SLOTS = 3;

export const getMaxSlots = tile => tile?.maxSlots ?? MAX_SLOTS;

// tile.slots[i] = a class name or null, padded to the fort's size.
export function getSlots(tile) {
  const size = getMaxSlots(tile);

  if (!Array.isArray(tile.slots)) tile.slots = [];
  while (tile.slots.length < size) tile.slots.push(null);
  tile.slots.length = size;

  return tile.slots;
}

// A slot is filled while a living unit of the owner holds it.
export function isSlotFilled(tile, position, index) {
  let found = false;

  forEachTile(t => {
    const unit = t.unit;

    if (
      unit &&
      unit.team === tile.owner &&
      unit.slot === index &&
      unit.home?.x === position.x &&
      unit.home?.y === position.y
    ) {
      found = true;
    }
  });

  return found;
}

// The class the fort will spawn next, or null.
export function getNextSpawn(tile, position) {
  if (tile?.name !== "Fort") return null;

  const slots = getSlots(tile);
  const index = slots.findIndex(
    (name, i) => name && !isSlotFilled(tile, position, i)
  );

  return index === -1 ? null : slots[index];
}

// className null empties the slot. A class may sit in only one slot.
export function setSlot(tile, index, className) {
  if (tile?.name !== "Fort" || tile.owner == null) return false;

  const slots = getSlots(tile);

  if (!Number.isInteger(index) || index < 0 || index >= slots.length) return false;

  if (className === null) {
    slots[index] = null;
    return true;
  }

  if (!getAvailableUnits(tile.owner, tile).includes(className)) return false;
  if (slots.some((name, i) => i !== index && name === className)) return false;

  slots[index] = className;

  return true;
}

// Gives a unit that stands on its own fort a slot of its class: the slot
// already set to that class, else the first empty one. A unit whose class
// is not in the fort's list gets no slot (slot = null).
export function assignSlot(unit) {
  unit.slot = null;

  const home = unit.home;
  const tile = home && gameGrid[home.y]?.[home.x];

  if (!tile || tile.name !== "Fort" || tile.owner !== unit.team) return null;
  if (unit.className === "Phantom") return null;
  if (!getAvailableUnits(unit.team, tile).includes(unit.className)) return null;

  const slots = getSlots(tile);
  let index = slots.indexOf(unit.className);

  if (index !== -1) {
    if (isSlotFilled(tile, home, index)) return null;
  } else {
    index = slots.indexOf(null);

    while (index !== -1 && isSlotFilled(tile, home, index)) {
      index = slots.indexOf(null, index + 1);
    }

    if (index === -1) return null;

    slots[index] = unit.className;
  }

  unit.slot = index;

  return index;
}

// For saves made before slots existed.
export function claimMissingSlots() {
  forEachTile(tile => {
    if (tile.unit && tile.unit.slot === undefined) assignSlot(tile.unit);
  });
}

// A captured fort starts over: its old units no longer hold its slots.
function releaseSlots(position) {
  forEachTile(tile => {
    const unit = tile.unit;

    if (unit?.home?.x === position.x && unit?.home?.y === position.y) {
      unit.slot = null;
    }
  });
}

// ==========================================
// TILE HELPERS
// ==========================================

export function isLord(unit) {
  return unit?.className === "Lord" || unit?.className === "GreatLord";
}

// Forts and Caves both hold a reinforcement queue.
export const isSpawner = tile =>
  tile?.name === "Fort" || tile?.name === "Cave";

function forEachTile(callback) {
  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      callback(gameGrid[y][x], x, y);
    }
  }
}

export function getTilePosition(tile) {
  let position = null;

  forEachTile((t, x, y) => {
    if (t === tile) position = { x, y };
  });

  return position;
}

function teamHasLord(team) {
  let found = false;

  forEachTile(tile => {
    if (tile.unit && tile.unit.team === team && isLord(tile.unit)) {
      found = true;
    }
  });

  return found;
}

// ==========================================
// POPULATION WEIGHT
// ==========================================

// Trainees 1, other units 2, promoted units 3.
// Non-trainee magic users get +0.25.
// used only for shop prices and cpu decision making
function computeWeight(unit) {

  if (unit.className === "Phantom") return 0;
  if (unit.className === "Manakete" || 
       unit.className === "DracoZombie") return 5;

    if (getClassTier(unit.className) === 0) {
    return unit.mag != null ? 1.25 : 1;
  }

  let weight = isPromoted(unit) ? 3 : 2;

  if (unit.mag !== undefined && unit.mag !== null) weight += 0.25;
  if (unit.terrFactor === "mount") weight += 0.25;
  if (unit.terrFactor === "flier") weight += 0.5;

  return weight;
}

const weightCache = new Map();

// Accepts a unit or a class name.
export function getUnitWeight(unitOrName) {
  const name = typeof unitOrName === "string"
    ? unitOrName
    : unitOrName?.className;

  if (!name) return 0;

  if (weightCache.has(name)) return weightCache.get(name);

  const unit = typeof unitOrName === "string"
    ? (Units[name] ? new Units[name](1) : null)
    : unitOrName;

  if (!unit) return 0;

  const weight = computeWeight(unit);
  weightCache.set(name, weight);

  return weight;
}

// ==========================================
// FORT INDEXES
// ==========================================

// Caves are numbered 1, 2, 3... for the whole map, owned or not, so a
// cave keeps its number for the stats screen. Existing numbers are kept.
export function assignCaveIndexes() {
  let highest = 0;

  forEachTile(tile => {
    if (tile.name === "Cave" && tile.index) highest = Math.max(highest, tile.index);
  });

  forEachTile(tile => {
    if (tile.name === "Cave" && !tile.index) tile.index = ++highest;
  });

  setMapDirty(true);
}

// Gives the fort the lowest unused number for its owner.
function assignFortIndex(tile) {
  const used = new Set();

  forEachTile(t => {
    if (
      t !== tile &&
      t.name === "Fort" &&
      t.owner === tile.owner &&
      t.index
    ) {
      used.add(t.index);
    }
  });

  let index = 1;

  while (used.has(index)) index++;

  tile.index = index;
}

// Call once after the map and starting owners are set up.
export function assignFortIndexes() {
  forEachTile(tile => {
    if (tile.name === "Fort" && tile.owner != null && !tile.index) {
      assignFortIndex(tile);
    }
  });

  assignCaveIndexes();
  setMapDirty(true);
}

// ==========================================
// ASSIGNMENT
// ==========================================

function nearestOwned(name, team, x, y) {
  let best = null;
  let bestDistance = Infinity;

  forEachTile((tile, tx, ty) => {
    if (tile.name !== name || tile.owner !== team) return;

    const distance = Math.abs(tx - x) + Math.abs(ty - y);

    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x: tx, y: ty };
    }
  });

  return best;
}

// A unit only gets a home if it starts ON a fort or cave its team owns (or,
// for a lord, on his own throne). Everyone else is "fort 0": home = null, so
// they never count toward a fort's population and no fort records their
// levels or promotions.
export function assignHome(unit, x, y) {
  const tile = gameGrid[y]?.[x];
  let home = null;

  if (tile && tile.owner === unit.team) {
    const onSpawner = isSpawner(tile) && !isLord(unit);
    const onThrone = tile.name === "Throne" && isLord(unit);

    if (onSpawner || onThrone) home = { x, y };
  }

  unit.home = home;

  return home;
}

// ==========================================
// CAPTURING AND DESTROYING
// ==========================================

// The tile this unit could capture at (x, y), or null.
// Any unit can capture a Fort; only Lords can capture a Throne.
// Caves can't be captured, only destroyed.
export function getCapturableTile(unit, x, y) {
  const tile = gameGrid[y]?.[x];

  if (!tile || !unit) return null;

  if (tile.name === "Throne") {
    return isLord(unit) && tile.owner !== unit.team ? tile : null;
  }

  if (tile.name === "Fort") {
    return tile.owner !== unit.team ? tile : null;
  }

  return null;
}

export function captureTile(unit) {
  let position = null;

  forEachTile((t, x, y) => {
    if (t.unit === unit) position = { x, y };
  });

  if (!position) return false;

  const tile = getCapturableTile(unit, position.x, position.y);

  if (!tile) return false;

  const previousOwner = tile.owner;

  // Set the loser's records aside in case it takes this fort back.
  if (tile.name === "Fort" && previousOwner != null) stashRecords(tile);

  tile.owner = unit.team;
  tile.queue = [];

  if (tile.name === "Throne") {
    tile.timer = 0;
    tile.absent = false;
    tile.unitLevels = {};
    tile.unitExps = {};
    tile.armory = {};
    tile.statBoosts = {};
  }

  if (tile.name === "Fort") {
    tile.index = null;
    tile.unitLevels = {};
    tile.unitExps = {};
    tile.slots = [];
    releaseSlots(position);
    delete tile.forceSlot;
    // Captured forts use the new owner's default roster.
    // Monster teams get BASE_MONSTERS; human teams get trainees.
    // (Starting forts that only reinforce one class keep that list until captured.)
    tile.availableUnits = getDefaultUnitsForTeam(unit.team);
    tile.promotions = {};
    tile.armory = {};
    tile.statBoosts = {};
    tile.weaponExpRecords = {};
    assignFortIndex(tile);
    restoreRecords(tile, position);
  }

  // unit.home is intentionally left unchanged.
  setMapDirty(true);
  reportCapture(tile, previousOwner, unit.team);

  return true;
}

// ==========================================
// LOST FORT RECORDS
// ==========================================
// tile.lost[team] holds that team's records for this exact fort (kept by
// position, not by fort number). It is saved with the tile.

const RECORD_KEYS = [
  "unitLevels", "unitExps", "promotions",
  "weaponExpRecords", "armory", "statBoosts"
];

function stashRecords(tile) {
  const records = {};

  for (const key of RECORD_KEYS) records[key] = { ...(tile[key] ?? {}) };

  (tile.lost ??= {})[tile.owner] = records;
}

// Gives a retaken fort back the records of every class that still has a
// living unit whose home is here. All other old records are dropped.
function restoreRecords(tile, position) {
  const team = tile.owner;
  const records = tile.lost?.[team] ?? {};
  const survivors = [];

  if (tile.lost) delete tile.lost[team];

  forEachTile(t => {
    const unit = t.unit;

    if (
      unit && unit.team === team && unit.hp > 0 &&
      unit.className !== "Phantom" &&
      unit.home?.x === position.x && unit.home?.y === position.y
    ) {
      survivors.push(unit);
    }
  });

  for (const unit of survivors) {
    const name = unit.className;

    // A dragon already offered by another fort stays there.
    if (
      (name === "Manakete" || name === "DracoZombie") &&
      teamFortTiles(team).some(
        other => other !== tile && getAvailableUnits(team, other).includes(name)
      )
    ) {
      continue;
    }

    addPromotedClassToFort(tile, name);

    for (const key of RECORD_KEYS) {
      const value = records[key]?.[name];

      if (value !== undefined) (tile[key] ??= {})[name] = value;
    }

    // Saves made before this change have no stash: rebuild the history.
    const from = getPromotionSource(team, name);

    if (!tile.promotions[name] && unit.priorLevel !== undefined && from) {
      tile.promotions[name] = { from, fromLevel: unit.priorLevel };
    }

    // The unit may have grown while the fort was lost.
    recordUnitLevel(unit);
    recordWeaponExp(unit);
    assignSlot(unit);
  }
}

// The Cave at (x, y) this unit could destroy, or null. Any unit can destroy
// a Cave that isn't its own team's.
export function getDestroyableCave(unit, x, y) {
  const tile = gameGrid[y]?.[x];

  return tile?.name === "Cave" && tile.owner !== unit?.team ? tile : null;
}

// Turns the Cave under the unit into a Peak. The unit stays on the tile.
export function destroyCave(unit) {
  const position = getTilePosition(
    gameGrid.flat().find(tile => tile.unit === unit)
  );

  if (!position || !getDestroyableCave(unit, position.x, position.y)) {
    return false;
  }

  destroyTerrain(position.x, position.y);
  setMapDirty(true);
  showToast("Cave destroyed.");
  reportDestroyed(unit.team);
  
  return true;
}

// ==========================================
// FORT QUEUE
// ==========================================

export function canManageFort(tile, team) {
  return (
    isSpawner(tile) &&
    tile.owner === team
  );
}

export const MAX_QUEUE = 3;

export function getQueue(tile) {
  return (tile.queue ??= []);
}

// Adds to the back of the queue. False if full or the unit isn't offered.
export function queueReinforcement(tile, className) {
  if (tile?.name !== "Cave" || tile.owner == null) return false;
  if (!getAvailableUnits(tile.owner, tile).includes(className)) return false;

  const queue = getQueue(tile);

  if (queue.length >= MAX_QUEUE) return false;

  queue.push(className);

  return true;
}

export function dequeueLast(tile) {
  return getQueue(tile).pop() ?? null;
}

export function clearQueue(tile) {
  tile.queue = [];
}

// ==========================================
// CPU QUEUES
// ==========================================

// Higher = lower-level options are favored more as the gap widens.
const VARIETY_BIAS = 0.2;

// Hook for counter-picking later (e.g. read the enemy team's unit mix
// and boost high-Str classes against a low-Def, high-Res army).
// Return 1 for no preference.
function getCounterMultiplier(team, className) {
  return 1;
}

// ==========================================
// CLASS LINEAGES (read from CLASS_DATA's promotion gains)
// ==========================================

let lineage = null;

function getLineage() {
  if (lineage) return lineage;

  const children = {};
  const parents = {};

  for (const [name, data] of Object.entries(Units.CLASS_DATA)) {
    for (const to of Object.keys(data.promotionGains ?? {})) {
      (children[name] ??= []).push(to);
      (parents[to] ??= []).push(name);
    }
  }

  const rootCache = new Map();
  const leafCache = new Map();

  // The trainee classes this class can come from (itself if it has none).
  const rootsOf = name => {
    if (!rootCache.has(name)) {
      const up = parents[name] ?? [];

      rootCache.set(
        name,
        new Set(up.length ? up.flatMap(p => [...rootsOf(p)]) : [name])
      );
    }

    return rootCache.get(name);
  };

  // The promoted classes this class can end up as.
  const leavesOf = name => {
    if (!leafCache.has(name)) {
      const set = new Set();

      if (getClassTier(name) === 2) {
        set.add(name);
      } else {
        for (const child of children[name] ?? []) {
          for (const leaf of leavesOf(child)) set.add(leaf);
        }
      }

      leafCache.set(name, set);
    }

    return leafCache.get(name);
  };

  const descendantsOf = name => {
    const out = new Set();
    const walk = n => {
      for (const child of children[n] ?? []) {
        if (out.has(child)) continue;
        out.add(child);
        walk(child);
      }
    };

    walk(name);

    return out;
  };

  lineage = { children, rootsOf, leavesOf, descendantsOf };

  return lineage;
}

// ==========================================
// TEAM-WIDE CLASS COUNTS (CPU)
// ==========================================

const teamFortTiles = team => {
  const list = [];

  forEachTile(tile => {
    if (tile.name === "Fort" && tile.owner === team) list.push(tile);
  });

  return list;
}

// Forts offering the class, plus living units of it with no home fort.
export function getTeamClassCount(team, className) {
  let count = teamFortTiles(team)
    .filter(tile => getAvailableUnits(team, tile).includes(className)).length;

  forEachTile(tile => {
    const unit = tile.unit;

    if (unit && unit.team === team && unit.className === className && !unit.home) {
      count++;
    }
  });

  return count;
}

const teamOffers = (team, className) =>
  isUnitUnlocked(team, className) || getTeamClassCount(team, className) > 0;

// Promoted classes reachable from the team's default roster.
function promotedPoolSize(team) {
  const { leavesOf } = getLineage();
  const all = new Set();

  for (const root of getDefaultUnitsForTeam(team)) {
    for (const leaf of leavesOf(root)) all.add(leaf);
  }

  return all.size;
}

// Slots across the team's forts that hold this class, skipping one slot.
function countTeamSlots(team, className, skipTile = null, skipIndex = -1) {
  let count = 0;

  for (const tile of teamFortTiles(team)) {
    getSlots(tile).forEach((name, index) => {
      if (name === className && !(tile === skipTile && index === skipIndex)) {
        count++;
      }
    });
  }

  return count;
}

// The classes one slot may roll, strictest rules first. A weaker tier is
// used only when the stricter one leaves nothing, so a fort is never left
// short while any class is available.
function slotCandidates(tile, index, options, taken) {
  const team = tile.owner;
  const { children, rootsOf, leavesOf, descendantsOf } = getLineage();
  const slots = getSlots(tile);
  const offered = new Set(getAvailableUnits(team, tile));

  const totalSlots = teamFortTiles(team)
    .reduce((sum, t) => sum + getMaxSlots(t), 0);
  const capLifted = totalSlots > promotedPoolSize(team);

  const heldRoots = new Set();

  slots.forEach((name, i) => {
    if (i === index || !name) return;
    for (const root of rootsOf(name)) heldRoots.add(root);
  });

  const conflicts = name => [...rootsOf(name)].some(root => heldRoots.has(root));

  const capped = name =>
    !capLifted &&
    countTeamSlots(team, name, tile, index) >= Math.max(1, leavesOf(name).size);

  const redundant = name => {
    const kids = children[name] ?? [];

    if ([...descendantsOf(name)].some(d => offered.has(d))) return true;

    return kids.length > 0 && kids.every(kid => teamOffers(team, kid));
  };

  const free = options.filter(name => !taken.has(name));

  const tiers = [
    name => !redundant(name) && !capped(name) && !conflicts(name),
    name => !capped(name) && !conflicts(name),
    name => !conflicts(name),
    () => true
  ];

  for (const test of tiers) {
    const pool = free.filter(test);

    if (pool.length > 0) return pool;
  }

  return [];
}

// Promoted classes reachable from this class that the team doesn't hold yet.
function uncollectedLeaves(team, className) {
  const { leavesOf } = getLineage();

  return [...leavesOf(className)].filter(leaf => !teamOffers(team, leaf)).length;
}

function pickWeighted(entries) {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.random() * total;

  for (const entry of entries) {
    roll -= entry.weight;

    if (roll < 0) return entry.name;
  }

  return entries[entries.length - 1].name;
}

// CPU: queue a unit at each owned fort or cave, chosen at random. A unit's
// chance rises the further its level sits below the best option's.
function pickClass(team, tile, options) {
  const levelOf = name =>
    (tile.unitLevels?.[name] ?? 1) + TIER_LEVEL_BONUS[getClassTier(name)];

  const levels = options.map(name => ({ name, level: levelOf(name) }));
  const best = Math.max(...levels.map(entry => entry.level));

  return pickWeighted(
    levels.map(({ name, level }) => ({
      name,
      weight:
        (1 + (best - level) * VARIETY_BIAS) *
        (1 + uncollectedLeaves(team, name)) *
        getCounterMultiplier(team, name)
    }))
  );
}

// A class whose every promotion is already on this stronghold's roster has
// nothing left to unlock, so the CPU stops spawning it (a Bonewalker is
// skipped once Wight, Gargoyle and Tarvos are all offered).
function isFullyPromoted(tile, className) {
  const targets = Object.keys(
    Units.CLASS_DATA[className]?.promotionGains ?? {}
  );

  if (targets.length === 0) return false;

  const offered = getAvailableUnits(tile.owner, tile);

  return targets.every(name => offered.includes(name));
}

// Drops fully-promoted classes, unless that would leave nothing to pick.
function cpuSpawnOptions(tile, options) {
  const useful = options.filter(name => !isFullyPromoted(tile, name));

  return useful.length > 0 ? useful : options;
}

// Every slot with no living unit re-rolls its class, never repeating a
// class held by another slot of the same fort.
function fillCpuSlots(tile, position) {
  const options = getAvailableUnits(tile.owner, tile);
  const slots = getSlots(tile);
  const forced = tile.forceSlot;

  // A recall asked for a particular class in one slot. Set it first so no
  // other slot rolls the same class.
  const lock =
    forced &&
    options.includes(forced.className) &&
    Number.isInteger(forced.index) &&
    !isSlotFilled(tile, position, forced.index)
      ? forced.index
      : -1;

  if (lock !== -1) slots[lock] = forced.className;

  slots.forEach((_, index) => {
    if (index === lock || isSlotFilled(tile, position, index)) return;

    const taken = new Set(slots.filter((name, i) => i !== index && name));
    const choices = slotCandidates(
      tile,
      index,
      options,
      taken
    );

    slots[index] = choices.length > 0
      ? pickClass(tile.owner, tile, choices)
      : null;
  });

  delete tile.forceSlot;
}

export function setCpuQueues(team) {
  forEachTile((tile, x, y) => {
    if (!isSpawner(tile) || tile.owner !== team) return;

    if (tile.name === "Fort") {
      fillCpuSlots(tile, { x, y });
      return;
    }

    const options = cpuSpawnOptions(tile, getAvailableUnits(team, tile));

    if (options.length > 0) tile.queue = [pickClass(team, tile, options)];
  });
}

// ==========================================
// STRONGHOLD RECORDS
// ==========================================

// Raises the recorded level, or the recorded exp at the same level.
function recordInto(tile, unit) {
  tile.unitLevels ??= {};
  tile.unitExps ??= {};

  const level = tile.unitLevels[unit.className] ?? 1;
  const exp = tile.unitExps[unit.className] ?? 0;
  const unitExp = unit.exp ?? 0;

  if (unit.lvl > level) {
    tile.unitLevels[unit.className] = unit.lvl;
    tile.unitExps[unit.className] = unitExp;
    return true;
  }

  if (unit.lvl === level && unitExp > exp) {
    tile.unitExps[unit.className] = unitExp;
    return true;
  }

  return false;
}

// "(5) 1" when this stronghold recorded a promotion into the class, else "1".
export function getRecordedLevelLabel(tile, className) {
  const prior = tile?.promotions?.[className]?.fromLevel;
  const level = tile?.unitLevels?.[className] ?? 1;

  return prior !== undefined ? `(${prior}) ${level}` : String(level);
}

export function recordUnitLevel(unit) {
  if (!unit?.home) return false;

  const tile = gameGrid[unit.home.y]?.[unit.home.x];

  if (!tile || tile.owner !== unit.team) return false;

  if (tile.name === "Throne") return isLord(unit) ? recordInto(tile, unit) : false;

  if (!isSpawner(tile)) return false;
  if (!getAvailableUnits(unit.team, tile).includes(unit.className)) return false;

  return recordInto(tile, unit);
}

// Call after any exp is gained: records level, exp and weapon exp together.
export function recordUnitProgress(unit) {
  touchStats(unit);
  const level = recordUnitLevel(unit);
  const weapons = recordWeaponExp(unit);

  return level || weapons;
}

// Called when a unit levels up. Keeps the highest weapon EXP seen for
// each weapon type, per class, at the unit's home stronghold.
export function recordWeaponExp(unit) {
  const home = unit?.home;
  const tile = home && gameGrid[home.y]?.[home.x];

  if (!tile || tile.owner !== unit.team) return false;

  const isSpawnerHome =
    isSpawner(tile) &&
    getAvailableUnits(unit.team, tile).includes(unit.className);
  const isThrone = tile.name === "Throne" && isLord(unit);

  if (!isSpawnerHome && !isThrone) return false;

  tile.weaponExpRecords ??= {};

  const record = (tile.weaponExpRecords[unit.className] ??= {});
  let changed = false;

  for (const [type, exp] of Object.entries(unit.weaponExp ?? {})) {
    if (exp > (record[type] ?? 0)) {
      record[type] = exp;
      changed = true;
    }
  }

  return changed;
}

// ==========================================
// PROMOTION RECORDS
// ==========================================

// Removes a promoted-from class from a fort or throne: its roster entry,
// slot and records. Its stat boosters and history move to the new class.
// `records` is the tile, or the stash of a lost fort.
function dropClass(records, fromClass, toClass) {
  const history = records.promotions ?? {};
  const own = history[fromClass];

  // Other classes promoted from this one keep its history.
  for (const [name, record] of Object.entries(history)) {
    if (name !== toClass && record.from === fromClass && !record.chain && own) {
      history[name] = { ...record, chain: own };
    }
  }

  // Older records left their boosters on the earlier classes.
  for (
    let record = own, depth = 0;
    record && !record.own && depth < MAX_CHAIN;
    record = record.chain ?? history[record.from], depth++
  ) {
    moveStatBoosts(records, record.from, toClass);
  }

  moveStatBoosts(records, fromClass, toClass);

  delete records.unitLevels?.[fromClass];
  delete records.unitExps?.[fromClass];
  delete records.weaponExpRecords?.[fromClass];
  delete records.promotions?.[fromClass];
}

// The fort stops offering the old class. A slot set to it switches to the
// new class, or empties if the new class already has a slot.
function removeFromRoster(tile, fromClass, toClass) {
  tile.availableUnits = getAvailableUnits(tile.owner, tile)
    .filter(name => name !== fromClass);

  const slots = getSlots(tile);
  const index = slots.indexOf(fromClass);

  if (index === -1) return;

  if (!slots.includes(toClass)) {
    slots[index] = toClass;
    return;
  }

  slots[index] = null;

  const position = getTilePosition(tile);
  const holders = [];

  forEachTile(t => {
    const unit = t.unit;

    if (
      unit && unit.team === tile.owner && unit.slot === index &&
      unit.home?.x === position.x && unit.home?.y === position.y
    ) {
      holders.push(unit);
    }
  });

  holders.forEach(assignSlot);
}

// Remembers, on the unit's home fort, which class and level the
// promotion came from. The latest promotion into a class wins.
// `replace` is false for map setup, where nothing is actually promoting.
export function recordPromotion(unit, fromClass, fromLevel, replace = true) {
  const home = unit?.home;
  const tile = home && gameGrid[home.y]?.[home.x];

  if (!tile) return false;

  const owned = tile.owner === unit.team;

  // A unit promoting while its fort is lost updates the stash instead.
  const records = owned ? tile : tile.lost?.[unit.team];

  if (!records) return false;

  const cave = tile.name === "Cave";

  if (tile.name === "Throne") {
    if (!isLord(unit)) return false;
  } else if (!isSpawner(tile)) {
    return false;
  } else if (owned) {
    addPromotedClassToFort(tile, unit.className);
  }

  const className = unit.className;
  const chain = records.promotions?.[fromClass];
  const record = { from: fromClass, fromLevel };

  if (chain) record.chain = chain;

  records.promotions ??= {};

  // Caves keep the old class; forts and thrones replace it.
  if (replace && !cave) {
    record.own = true;
    dropClass(records, fromClass, className);
    if (owned && tile.name === "Fort") {
      removeFromRoster(tile, fromClass, className);
    }
  } else if (cave) {
    records.unitLevels ??= {};
    records.unitLevels[fromClass] = 1;
    delete records.unitExps?.[fromClass];
    delete records.weaponExpRecords?.[fromClass];
  }

  records.promotions[className] = record;

  const refund = carryArmory(records, fromClass, className);

  if (refund.gold > 0) {
    addGold(unit.team, refund.gold);
    showToast(
      `Armory full: ${refund.refunded.join(", ")} refunded ` +
      `(${refund.gold}G).`,
      3500
    );
  }

  // The new class keeps the unit's whole EXP log, including types its
  // old class could not use.
  recordWeaponExp(unit);

  return true;
}

// The unit plus every same-class unit of its team from the same home
// fort. Call it BEFORE the class changes.
function getPromotionGroup(unit) {
  const group = [unit];
  const home = unit.home;

  if (!home) return group;

  forEachTile(tile => {
    const other = tile.unit;

    if (!other || other === unit) return;
    if (other.team !== unit.team) return;
    if (other.className !== unit.className) return;
    if (other.home?.x !== home.x || other.home?.y !== home.y) return;

    group.push(other);
  });

  return group;
}

// A unit's rank for cutting: its previous class level plus its current
// level, so a freshly promoted unit (level 1) isn't treated as a rookie.
function rankLevel(unit) {
  return (unit.priorLevel ?? 0) + (unit.lvl ?? 1);
}

// Checks eligibility, promotes, and records it at the home fort.
export function promoteUnit(unit, className) {
  if (!getPromotionOptions(unit).includes(className)) return false;

  // Only middle-tier classes spend an item, and only the one who triggers it.
    const item = requiresPromotionItem(unit)
    ? getPromotionItem(unit)
    : null;

  const fromClass = unit.className;
  const fromLevel = unit.lvl;
  const group = getPromotionGroup(unit);

  if (!applyPromotion(unit, className)) return false;

  // The team can now buy this class at the shop.
  unlockUnit(unit.team, className);
  setPromotionSource(unit.team, className, fromClass);

  if (item) consumeWeaponUse(unit, item);

  // The rest of the group: promotion gains only, no level or item check.
  for (const other of group) {
    if (other !== unit) applyPromotion(other, className);
  }

  // Lets the team buy the old class back.
  unlockUnit(unit.team, fromClass);

  recordPromotion(unit, fromClass, fromLevel);
  carryStats(unit, fromClass);

  return true;
}

// ==========================================
// SPAWNING
// ==========================================

// A spawn drops items of weapon types its new class can't use (a Pupil's
// Lightning on a Shaman). Weapon EXP stays logged in unit.weaponExp.
function dropLockedItems(unit) {
  unit.inventory = (unit.inventory ?? []).filter(item =>
    item.type === "Consumable" ||
    item.rank === null ||
    Boolean(unit.weaponRanks?.[String(item.type).toLowerCase()])
  );

  equipNextAvailableWeapon(unit);
}

// A chain longer than this means the records loop back on themselves.
const MAX_CHAIN = 4;

// The promotion record for a class at this stronghold. A bought class with
// no record of its own falls back to the team's last promotion source.
function recordFor(className, team, promotions, bought) {
  const own = promotions?.[className];

  if (own) return own;
  if (!bought) return null;

  const from = getPromotionSource(team, className);

  return from
    ? { from, fromLevel: PROMOTION_LEVEL, bought: true }
    : null;
}

// Builds `className` at `level`. When a record says where the class came
// from, that class is built first (itself recursively), so the unit carries
// the gains of every promotion on the way: trainee, middle tier, promoted.
function buildUnit(
  className, team, level, promotions, wexpRecords,
  bought = false, depth = 0, explicit = null, boosts = null
) {
  const UnitClass = Units[className];

  if (typeof UnitClass !== "function") return null;

  const record = explicit ?? recordFor(className, team, promotions, bought);
  const From = record && Units[record.from];

  if (
    depth < MAX_CHAIN &&
    typeof From === "function" &&
    record.from !== className
  ) {
    const isBought = bought || record.bought === true;

    // The earlier class must have reached promotion level.
    const fromLevel = Math.max(
      record.fromLevel ?? PROMOTION_LEVEL,
      PROMOTION_LEVEL
    );

    // An `own` record already holds its boosters and weapon EXP.
    const unit = buildUnit(
      record.from, team, fromLevel, promotions,
      record.own ? null : wexpRecords,
      isBought, depth + 1, record.chain ?? null,
      record.own ? null : boosts
    );

    if (unit && applyPromotion(unit, className)) {
      dropLockedItems(unit);
      giveMissingDefaultWeapons(unit);
      if (depth === 0 || !isBought) applyStatBoosts(unit, boosts?.[className]);
      raiseToLevel(unit, level);

      // Bought units start from scratch: no weapon EXP from earlier classes.
      if (depth === 0 || !isBought) {
        applyWeaponExpRecord(unit, wexpRecords?.[className]);
      }

      return unit;
    }
  }

  // No usable record: an ordinary unit of this class.
  const unit = new UnitClass(team);

  if (depth === 0 || !bought) applyStatBoosts(unit, boosts?.[className]);
  raiseToLevel(unit, level);

  if (depth === 0 || !bought) {
    applyWeaponExpRecord(unit, wexpRecords?.[className]);
  }

  return unit;
}

export function createSpawn(
  className, team, level, record, wexpRecords = null, promotions = null,
  boosts = null
) {
  return buildUnit(
    className, team, level, promotions, wexpRecords,
    record?.bought === true, 0, record, boosts
  );
}

// A spawn at the recorded level also starts with the recorded exp.
function applyRecordedExp(unit, tile) {
  const exp = tile.unitExps?.[unit.className] ?? 0;
  const level = tile.unitLevels?.[unit.className] ?? 1;
  const cap = getClassTier(unit.className) === 0 ? TRAINEE_MAX_LEVEL : MAX_LEVEL;

  if (exp > 0 && unit.lvl === level && unit.lvl < cap) {
    unit.exp = Math.min(99, exp);
  }
}

function spawnUnit(className, team, x, y, level = 1, record = null) {
  const tile = gameGrid[y]?.[x];

  if (!tile || tile.unit !== undefined) return null;

  const unit = createSpawn(
    className, team, level, record,
    tile.weaponExpRecords, tile.promotions, tile.statBoosts
  );

  if (!unit) return null;
  
  applyRecordedExp(unit, tile);
  applyArmory(unit, tile);
  if (isLord(unit)) giveJunaTo(unit);
  giveLuckyWeapon(unit);
  rollPromotionShop(unit);

  unit.home = { x, y };
  tile.unit = unit;

  return unit;
}

// Called at the END of a side's phase.
// Counts how long a team's Throne has been without a Lord.
export function tickThrones(team) {
  forEachTile(tile => {
    if (tile.name !== "Throne" || tile.owner !== team) return;

    if (teamHasLord(team)) {
      tile.absent = false;
      tile.timer = 0;
      return;
    }

    if (!tile.absent) {
      tile.absent = true;
      tile.timer = 0;
    } else {
      tile.timer++;
    }
  });
}

// Called at the START of a side's phase.
export function spawnReinforcements(team) {
  forEachTile((tile, x, y) => {
    if (tile.owner !== team) return;

    if (isSpawner(tile)) {
      if (tile.unit !== undefined) return;

      // Forts: the first slot with no living unit spawns its class.
      if (tile.name === "Fort") {
        const slots = getSlots(tile);
        const index = slots.findIndex(
          (name, i) => name && !isSlotFilled(tile, { x, y }, i)
        );

        if (index === -1) return;

        const name = slots[index];
        const spawned = spawnUnit(
          name, team, x, y,
          tile.unitLevels?.[name] ?? 1,
          tile.promotions?.[name]
        );

        if (spawned) spawned.slot = index;

        return;
      }

      // Caves: the queue, no limit.
      const queue = tile.queue ?? [];
      const next = queue[0];

      if (!next) return;

      const spawned = spawnUnit(
        next, team, x, y,
        tile.unitLevels?.[next] ?? 1,
        tile.promotions?.[next]
      );

      if (spawned) queue.push(queue.shift());

      return;
    }

    if (tile.name === "Throne") {
      if (!tile.absent) return;

      if (teamHasLord(team)) {
        tile.absent = false;
        tile.timer = 0;
        return;
      }

      if (tile.timer + 1 < tile.respawnTurns) return;
      if (tile.unit !== undefined) return;

      const lordClass = tile.promotions?.GreatLord ? "GreatLord" : "Lord";
      const lordLevel = tile.unitLevels?.[lordClass] ?? 1;

      if (spawnUnit(lordClass, team, x, y, lordLevel, tile.promotions?.[lordClass])) {
        tile.timer = 0;
        tile.absent = false;
      }
    }
  });

  setMapDirty(true);
}
