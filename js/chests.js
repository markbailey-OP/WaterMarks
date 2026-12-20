import { gameGrid, turn, side, addGold, getRosterType } from "./gameState.js";
import * as Units from "./units.js";
import { CHEST_KEY, canOpenWith, spendOpener } from "./doors.js";
import { rollItemOfType } from "./luckyWeapon.js";
import { canUseWeapon } from "./combat.js";
import { MAX_INVENTORY, addItem, equipNextAvailableWeapon } from "./inventory.js";
import { getArmory, addToArmory, itemKey } from "./armory.js";
import { getAvailableUnits } from "./strongholds.js";
import { isCpuSide } from "./cpu.js";
import { grantArmoryItem } from "./menus/shopMenu.js";
import { showToast } from "./utils.js";
import { recordGold } from "./stats.js";

// ==========================================
// SETTINGS (tweak these)
// ==========================================

// Turns a chest stays, and the cooldown after it goes (a map entry's
// `turns` overrides this).
export const CHEST_TURNS = 5;

// [gold, weight]. Weights are percents.
export const CHEST_GOLD = [
  [1000, 20], [2000, 20], [3000, 20], [4000, 15], [5000, 15], [6000, 10]
];

const PHYSICAL_TYPES = ["Sword", "Lance", "Axe", "Bow"];
const MAGIC_TYPES = ["Anima", "Light", "Dark", "Staff"];
const MONSTER_MAGIC_TYPES = ["Dark", "Staff"];

// ==========================================
// STATE (lives on the tile, so saves carry it)
// ==========================================
// tile.chestSpot = { chance, turns, group, readyAt }   from the map's CHESTS
// tile.chest     = { until }                    while a chest is there
// Times are a phase clock: turn * 10 + side, so "3 turns" ends on the
// same side's phase three turns later.

const clock = () => turn * 10 + side;

const turnsOf = spot =>
  Number.isInteger(spot?.turns) && spot.turns > 0 ? spot.turns : CHEST_TURNS;

function forEachTile(callback) {
  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      callback(gameGrid[y][x], x, y);
    }
  }
}

// { 1: 30, 2: 50 }, { 0: 20 } for everyone, or a plain number.
function chanceFor(spot, team) {
  const chance = spot.chance;

  if (Number.isFinite(chance)) return chance;

  return Number(chance?.[team] ?? chance?.[0] ?? 0) || 0;
}

const groupOf = spot => spot?.group ?? null;

// Removes the chest and starts the cooldown. Every spot in the same
// contingency group starts the same cooldown, so the group stays in sync.
function closeChest(tile) {
  delete tile.chest;

  const spot = tile.chestSpot;

  if (!spot) return;

  const readyAt = clock() + turnsOf(spot) * 10;
  const group = groupOf(spot);

  if (group === null) {
    spot.readyAt = readyAt;
    return;
  }

  forEachTile(other => {
    if (groupOf(other.chestSpot) === group) other.chestSpot.readyAt = readyAt;
  });
}

function shuffled(list) {
  const copy = [...list];

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

// Is this spot allowed to roll right now?
const canRoll = (tile, now) =>
  !tile.chest && now >= (tile.chestSpot.readyAt ?? 0) && !tile.unit;

// Call at the START of each side's phase: old chests vanish, free spots roll.
// A contingency group holds at most one chest. When none is out and the
// group is off cooldown, its spots are tried in a random order (each order
// equally likely), each at its own chance. The first success is the one
// that appears.
export function rollChests(team) {
  const now = clock();
  const spots = [];

  forEachTile(tile => {
    if (tile.chestSpot) spots.push(tile);
  });

  // 1. Expire old chests (this also starts the group cooldowns).
  for (const tile of spots) {
    if (tile.chest && now >= tile.chest.until) closeChest(tile);
  }

  // 2. Spots outside any group roll on their own.
  const groups = new Map();

  for (const tile of spots) {
    const group = groupOf(tile.chestSpot);

    if (group !== null) {
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(tile);
      continue;
    }

    if (!canRoll(tile, now)) continue;
    if (Math.random() * 100 >= chanceFor(tile.chestSpot, team)) continue;

    tile.chest = { until: now + turnsOf(tile.chestSpot) * 10 };
  }

  // 3. Each group: nothing if a chest is out, else one random winner.
  for (const members of groups.values()) {
    if (members.some(tile => tile.chest)) continue;

    for (const tile of shuffled(members.filter(t => canRoll(t, now)))) {
      if (Math.random() * 100 >= chanceFor(tile.chestSpot, team)) continue;

      tile.chest = { until: now + turnsOf(tile.chestSpot) * 10 };
      break;
    }
  }
}

// Turns left on a chest, or null when the tile has none.
export function getChestTimer(tile) {
  if (!tile?.chest) return null;

  return Math.max(1, Math.ceil((tile.chest.until - clock()) / 10));
}

// ==========================================
// REWARDS
// ==========================================

function rollGold() {
  const total = CHEST_GOLD.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;

  for (const [gold, weight] of CHEST_GOLD) {
    roll -= weight;
    if (roll < 0) return gold;
  }

  return CHEST_GOLD[0][0];
}

// One weapon type at equal odds, then the lucky-weapon roll for that type.
// Falls through to another type only if one has no items at all.
function rollChestItem(types) {
  for (const type of shuffled(types)) {
    const item = rollItemOfType(type);

    if (item) return item;
  }

  return null;
}

// ==========================================
// OPENING
// ==========================================

// Empties the chest at (x, y) for `team`: gold now, items returned for placing.
export function openChestAt(x, y, team) {
  const tile = gameGrid[y]?.[x];

  if (!tile?.chest) return null;

  closeChest(tile);

  const gold = rollGold();
  const magic = getRosterType(team) === "monster" ? MONSTER_MAGIC_TYPES : MAGIC_TYPES;
  const items = [rollChestItem(PHYSICAL_TYPES), rollChestItem(magic)].filter(Boolean);

  addGold(team, gold);
  showToast(`Chest: ${gold}G${items.map(item => `, ${item.name}`).join("")}`, 3000);

  return { gold, items };
}

// Standing on a chest with a Chest Key or the Pick ability.
export function canOpenChestAt(unit, x, y) {
  return Boolean(gameGrid[y]?.[x]?.chest) && canOpenWith(unit, CHEST_KEY);
}

export function openChestBy(unit, x, y) {
  if (!canOpenChestAt(unit, x, y) || !spendOpener(unit, CHEST_KEY)) return null;

  const result = openChestAt(x, y, unit.team);

  if (result) recordGold(unit, result.gold);

  return result;
}

// ==========================================
// PLACING THE ITEMS
// ==========================================

const templates = new Map();

function templateFor(className) {
  if (!templates.has(className)) {
    const UnitClass = Units[className];

    templates.set(className, typeof UnitClass === "function" ? new UnitClass(1) : null);
  }

  return templates.get(className);
}

// CPU: a random class kit with room, preferring classes that can use it.
function autoGrant(unit, item) {
  const options = [];

  forEachTile(tile => {
    if (tile.owner !== unit.team) return;

    const classes = tile.name === "Throne"
      ? (tile.promotions?.GreatLord ? ["Lord", "GreatLord"] : ["Lord"])
      : tile.name === "Fort" ? getAvailableUnits(unit.team, tile) : [];

    for (const className of classes) {
      const list = getArmory(tile, className);

      if (list.length < MAX_INVENTORY && !list.some(e => e.cat === "chest")) {
        options.push({ tile, className });
      }
    }
  });

  const type = String(item.type).toLowerCase();
  const usable = options.filter(o => {
    const template = templateFor(o.className);
    return template && canUseWeapon(template, item).usable;
  });
  const typed = options.filter(o => templateFor(o.className)?.weaponRanks?.[type]);
  const pool = usable.length > 0 ? usable : typed;

  if (pool.length > 0) {
    const pick = pool[Math.floor(Math.random() * pool.length)];

    addToArmory(pick.tile, pick.className, itemKey(item), "chest");
    return;
  }

  if ((unit.inventory?.length ?? 0) < MAX_INVENTORY) {
    addItem(unit, item);
    equipNextAvailableWeapon(unit);
  }
}

// One item at a time. Humans place each like an armory purchase (free).
export async function grantChestItems(unit, items) {
  for (const item of items ?? []) {
    if (isCpuSide(unit.team)) {
      autoGrant(unit, item);
    } else {
      await new Promise(resolve => grantArmoryItem(unit, item, resolve));
    }
  }
}