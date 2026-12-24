import * as Items from "./items/index.js";
import * as Units from "./units.js";
import { 
  MAX_INVENTORY, 
  equipNextAvailableWeapon 
} from "./inventory.js";

// ==========================================
// ARMORY PRICING
// ==========================================

// Every armory purchase costs this many times the item's base worth.
// Change this one number to rebalance the whole armory (also used for refunds).
export const ARMORY_COST_MULTIPLIER = 1;

// An item's base worth. Items with no numeric worth count as 0.
export const baseWorth = item =>
  Number.isFinite(item?.worth) ? item.worth : 0;

// Cost of adding `item` to a fort's default inventory for a class.
// With `replaced`, the replaced default's value is credited, and a cheaper
// replacement costs 0 (never negative, no refund).
export function getArmoryCost(item, replaced = null) {
  const cost = baseWorth(item) * ARMORY_COST_MULTIPLIER;

  if (!replaced) return cost;

  return Math.max(0, cost - baseWorth(replaced) * ARMORY_COST_MULTIPLIER);
}

// Credit for a refunded item (used later when a promotion leaves no room).
export const getArmoryRefund = item =>
  baseWorth(item) * ARMORY_COST_MULTIPLIER;
  
// ==========================================
// ARMORY RECORDS (live on the fort: fort.armory[className])
// ==========================================
// Each record is a list of { cls, bought }. `cls` is the item's export key
// in items/index.js. `bought: false` marks the class's built-in defaults.

// Export key for an item (the staff Torch shares a class name with the
// consumable Torch, same special case as saveGame.js).
export function itemKey(item) {
  const name = item?.constructor?.name;

  return item?.type === "Staff" && name === "Torch" ? "StaffTorch" : name;
}

export function createItemByKey(key) {
  const Cls = Items[key];

  return typeof Cls === "function" ? new Cls() : null;
}

// What a fresh unit of this class carries, as unbought entries.
const defaultKeys = new Map();

function getDefaultEntries(className) {
  if (!defaultKeys.has(className)) {
    const UnitClass = Units[className];
    const template = typeof UnitClass === "function" ? new UnitClass(1) : null;

    defaultKeys.set(
      className,
      (template?.inventory ?? []).map(itemKey).filter(Boolean)
    );
  }

  return defaultKeys.get(className).map(cls => ({ cls, bought: false }));
}

// The class's record at this fort, created from the defaults if missing.
export function getArmory(fort, className) {
  fort.armory ??= {};

  return (fort.armory[className] ??= getDefaultEntries(className));
}

// The record as real items (for menus). Index matches the record.
export const getArmoryItems = (fort, className) =>
  getArmory(fort, className).map(entry => createItemByKey(entry.cls));

// Consumables only swap with consumables. Everything else (weapons of any
// type, staves) swaps with everything else.
export function canReplace(oldItem, newItem) {
  return Boolean(oldItem) && Boolean(newItem) &&
    (oldItem.type === "Consumable") === (newItem.type === "Consumable");
}

// Adds an item to the class's default inventory. No gold is handled here.
// `cat` tags the entry for the CPU's kit slots ("chest", "key", "aux", "weapon").
export function addToArmory(fort, className, key, cat = null) {
  const list = getArmory(fort, className);

  if (list.length >= MAX_INVENTORY || !createItemByKey(key)) return false;

  list.push({ cls: key, bought: true, ...(cat ? { cat } : {}) });

  return true;
}

// Replaces the entry at `index`. The new item becomes the default.
export function replaceInArmory(fort, className, index, key) {
  const list = getArmory(fort, className);
  const oldItem = createItemByKey(list[index]?.cls);

  if (!canReplace(oldItem, createItemByKey(key))) return false;

  list[index] = { cls: key, bought: true };

  return true;
}

// Items that exist once. When a unit spawns holding one, the fort's kit
// gives it up, so the team has to buy another. If the unit dies still
// holding it, it is lost.
const ONE_SHOT = new Set(["DoorKey", "ChestKey", "JunaFruit"]);

// Gives a freshly built unit the fort's record for its class. Does nothing
// unless the record holds a purchase, so unpurchased classes spawn as before.
export function applyArmory(unit, fort) {
  const list = fort?.armory?.[unit?.className];

  if (!list?.some(entry => entry.bought)) return false;

  unit.inventory = list
    .slice(0, MAX_INVENTORY)
    .map(entry => createItemByKey(entry.cls))
    .filter(Boolean);

  unit.equippedWeapon = null;
  equipNextAvailableWeapon(unit);

  // One-shot items now belong to the unit, not the kit.
  for (let i = list.length - 1; i >= 0; i--) {
    if (ONE_SHOT.has(list[i].cls)) list.splice(i, 1);
  }

  return true;
}

// On promotion: the old class goes back to its default kit, and its
// purchased entries move to the new class (added to the new class's
// record, or to its defaults if it has none).
// If that is more than MAX_INVENTORY entries, the cheapest purchased
// entries are dropped and refunded (class defaults are never dropped).
// Returns { gold, refunded } so the caller can pay the refund.
export function carryArmory(fort, fromClass, toClass) {
  const result = { gold: 0, refunded: [] };
  const from = fort?.armory?.[fromClass];

  if (!from) return result;

  delete fort.armory[fromClass];

  const bought = from.filter(entry => entry.bought);

  if (bought.length === 0) return result;

  const list = [
    ...(fort.armory[toClass] ?? getDefaultEntries(toClass)).map(entry => ({ ...entry })),
    ...bought.map(entry => ({ ...entry }))
  ];

  while (list.length > MAX_INVENTORY) {
    let cheapest = -1;

    list.forEach((entry, index) => {
      if (!entry.bought) return;

      if (
        cheapest === -1 ||
        baseWorth(createItemByKey(entry.cls)) <=
          baseWorth(createItemByKey(list[cheapest].cls))
      ) {
        cheapest = index;
      }
    });

    if (cheapest === -1) break;   // only defaults left

    const [removed] = list.splice(cheapest, 1);
    const item = createItemByKey(removed.cls);

    result.gold += getArmoryRefund(item);
    result.refunded.push(item?.name ?? removed.cls);
  }

  fort.armory[toClass] = list;

  return result;
}

// The kit as items, without creating a record (for read-only views).
export const peekArmoryItems = (fort, className) =>
  (fort?.armory?.[className] ?? getDefaultEntries(className))
    .map(entry => createItemByKey(entry.cls));

// ==========================================
// STAT BOOSTERS (live on the fort: fort.statBoosts[className])
// ==========================================
// Record: { count, gains: { hp: 7, power: 2, ... } }. "power" is Str for
// physical classes and Mag for casters, resolved when applied.

export const STAT_BOOST_LIMIT = 10;     // boosters per class record
export const STATS_ADDED_START = 0;     // counted as already added
export const STAT_COST_STEP = 0.2;      // see getStatBoostCost

const STAT_LABELS = {
  hp: "HP", 
  power: "Str/Mag", 
  skl: "Skl", 
  spd: "Spd",
  lck: "Lck", 
  def: "Def", 
  res: "Res", 
  move: "Mov", 
  con: "Con",
  growth: "Growth"
};

const EMPTY_STATS = { count: 0, gains: {} };

// Read-only: never creates a record.
export const getStatRecord = (fort, className) =>
  fort?.statBoosts?.[className] ?? EMPTY_STATS;

// First booster costs its worth, then x1.5, x3, x4.5 ...
// How many times this booster's stat was already bought for the class,
// worked out from the recorded gains (so old saves need no new data).
function getRepeatCount(item, record) {
  const boost = item?.statBoost;

  if (!boost || !(boost.amount > 0)) return 0;

  return Math.round((record?.gains?.[boost.stat] ?? 0) / boost.amount);
}

// The first booster of each kind costs its worth. Each repeat of the SAME
// booster costs more: x1.5, x3, x4.5 ... Different boosters never raise
// each other's price. (The 10-booster limit per class still counts all.)
export function getStatBoostCost(item, record) {
  const repeats = getRepeatCount(item, record) + STATS_ADDED_START;

  return Math.round(baseWorth(item) + baseWorth(item) * Math.max(0, repeats * STAT_COST_STEP));
}

// "+7 HP, +2 Str/Mag", or "none".
export function describeStatGains(record) {
  const parts = Object.entries(record?.gains ?? {})
    .filter(([, amount]) => amount > 0)
    .map(([stat, amount]) => `+${amount} ${STAT_LABELS[stat] ?? stat}`);

  return parts.length ? parts.join(", ") : "none";
}

// Records one booster. No gold is handled here.
export function addStatBoost(fort, className, item) {
  const boost = item?.statBoost;

  if (!fort || !boost || !STAT_LABELS[boost.stat]) return false;

  fort.statBoosts ??= {};

  const record = (fort.statBoosts[className] ??= { count: 0, gains: {} });

  if (record.count >= STAT_BOOST_LIMIT) return false;

  record.count++;
  record.gains[boost.stat] = (record.gains[boost.stat] ?? 0) + boost.amount;

  return true;
}

// Promotion: the old class's boosters become the new class's.
export function moveStatBoosts(holder, fromClass, toClass) {
  const from = holder?.statBoosts?.[fromClass];

  if (!from || fromClass === toClass) return;

  const to = (holder.statBoosts[toClass] ??= { count: 0, gains: {} });

  to.count += from.count;

  for (const [stat, amount] of Object.entries(from.gains ?? {})) {
    to.gains[stat] = (to.gains[stat] ?? 0) + amount;
  }

  delete holder.statBoosts[fromClass];
}

// Adds a record's gains to a freshly built unit (before its levels).
// Stops at the class's stat cap.
export function applyStatBoosts(unit, record) {
  if (!unit || !record?.count) return false;

  for (const [stat, amount] of Object.entries(record.gains ?? {})) {
    if (!(amount > 0)) continue;

    if (stat === "growth") {
      unit.growthBonus = (unit.growthBonus ?? 0) + amount;
      continue;
    }

    const key = stat === "hp" ? "maxHp"
      : stat === "power" ? (unit.mag != null ? "mag" : "str")
      : stat;

    const current = unit[key];

    if (typeof current !== "number") continue;

    const cap = unit.maxStats?.[stat === "hp" ? "hp" : key];
    const next = Number.isFinite(cap)
      ? Math.min(current + amount, Math.max(cap, current))
      : current + amount;

    unit[key] = next;

    if (stat === "hp") unit.hp += next - current;
  }

  return true;
}