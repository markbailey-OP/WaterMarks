import * as Items from "./items/index.js";
import * as Units from "./units.js";
import { gameGrid, turn, getGold, setGold } from "./gameState.js";
import { calculateCombat, canUseWeapon, isWeapon } from "./combat.js";
import { hasAbility } from "./abilities.js";
import { hasStatus } from "./status.js";
import { MAX_INVENTORY, addItem } from "./inventory.js";
import { LUCKY } from "./luckyWeapon.js";
import { getStaffKind } from "./menus/targeting.js";
import {
  getAvailableUnits,
  addPurchasedClassToFort,
  promoteUnit,
  getSlots,
  isSlotFilled
} from "./strongholds.js";
import {
  getPromotionClasses,
  getPromotionItemName,
  canPromoteWith,
  isPromotionItem
} from "./promotion.js";
import {
  getArmory,
  createItemByKey,
  itemKey,
  getArmoryCost,
  replaceInArmory,
  STAT_BOOST_LIMIT,
  getStatRecord,
  getStatBoostCost,
  addStatBoost
} from "./armory.js";
import {
  getPurchasableUnits,
  getEligibleBallistas,
  getBallistaReloadCost,
  getItemCatalog
} from "./menus/shopMenu.js";
import { pickPromotion, createItemByName, needsPromotionItem } from "./cpu.js";

// ==========================================
// SETTINGS (tweak these)
// ==========================================

const MIN_GOLD = 1000;
const MAX_PASSES = 40;
const MAX_IDLE_PASSES = 3;      // passes with no purchase before leaving

const BALLISTA_UPGRADE_CHANCE = 0.05;
const BALLISTA_PRICES = { "Iron Ballista": 3000, "Killer Ballista": 5000 };
const BUY_UNIT_CHANCE = 0.3;
const DOOR_KEY_BASE = 0.5;
const DOOR_KEY_PER_ALIVE = 0.2;
const DOOR_KEY_PER_COMING = 0.1;
const DOOR_KEY_PER_KEY = 0.1;
const AUX_PER_TRIP = 3;
const CHEST_KEY_CHANCE = 0.05;
const UPGRADE_MIN_GOLD = 3000;
const UPGRADE_CHANCE = 0.1;
const TYPE_BONUS = 4;           // score bonus for a new weapon type

const RANKS = ["E", "D", "C", "B", "A", "S"];
const WEAPON_TYPES = ["Sword", "Lance", "Axe", "Bow", "Anima", "Light", "Dark"];
const RESERVED = ["key", "aux", "chest"];
const HEAL_KINDS = ["heal", "fortify", "latona"];
const STATUS_KINDS = ["status", "area-status", "restore"];

// % chance a unit near a shop goes shopping, by team gold.
export function shopChance(gold) {
  if (gold >= 10000) return 0.5;
  if (gold >= 5000) return 0.3;
  if (gold >= 3000) return 0.15;
  if (gold >= 1000) return 0.05;
  return 0;
}

// ==========================================
// ONE SHOP ROLL PER TURN
// ==========================================

let claimed = null;

export const canRollShop = team => claimed !== `${turn}|${team}`;
export const claimShop = team => { claimed = `${turn}|${team}`; };

// ==========================================
// HELPERS
// ==========================================

const chance = p => Math.random() < p;
const pick = list => list[Math.floor(Math.random() * list.length)];
const spend = (team, amount) => setGold(team, getGold(team) - amount);

function forEachTile(callback) {
  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) callback(gameGrid[y][x], x, y);
  }
}

function teamUnits(team) {
  const units = [];

  forEachTile(tile => {
    if (tile.unit && tile.unit.team === team) units.push(tile.unit);
  });

  return units;
}

function weightedPick(entries) {
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let roll = Math.random() * total;

  for (const entry of entries) {
    roll -= entry.weight;
    if (roll < 0) return entry;
  }

  return entries[entries.length - 1];
}

function ownedForts(team) {
  const list = [];

  forEachTile((tile, x, y) => {
    if (tile.name === "Fort" && tile.owner === team) list.push({ tile, x, y });
  });

  return list;
}

// Every (stronghold, class) kit the team has.
function kitsOf(team) {
  const kits = [];

  forEachTile((tile, x, y) => {
    if (tile.owner !== team) return;

    let classes = [];

    if (tile.name === "Fort") classes = getAvailableUnits(team, tile);
    else if (tile.name === "Throne") {
      classes = tile.promotions?.GreatLord ? ["Lord", "GreatLord"] : ["Lord"];
    }

    for (const className of classes) {
      if (className !== "Phantom" && typeof Units[className] === "function") {
        kits.push({ tile, x, y, className });
      }
    }
  });

  return kits;
}

// Fort slots that are waiting to spawn.
function spawnTargets(team) {
  const list = [];

  for (const { tile, x, y } of ownedForts(team)) {
    getSlots(tile).forEach((name, index) => {
      if (name && !isSlotFilled(tile, { x, y }, index)) {
        list.push({ tile, x, y, className: name, index });
      }
    });
  }

  return list;
}

const templates = new Map();

function templateOf(className) {
  if (!templates.has(className)) {
    const UnitClass = Units[className];

    templates.set(className, typeof UnitClass === "function" ? new UnitClass(1) : null);
  }

  return templates.get(className);
}

// ---- kit records ----

const entriesOf = kit => getArmory(kit.tile, kit.className);
const itemsOf = kit => entriesOf(kit).map(entry => createItemByKey(entry.cls));
const hasCat = (kit, cat) => entriesOf(kit).some(entry => entry.cat === cat);
const blocked = item => LUCKY.excludedItems.includes(item.name);

// One slot is always left for the lucky weapon. Key, aux and chest get one
// each. Weapons only take room that those three are not waiting for.
function canAdd(kit, cat) {
  const after = entriesOf(kit).length + 1;

  if (after > MAX_INVENTORY - 1) return false;

  if (cat === "weapon") {
    const missing = RESERVED.filter(c => !hasCat(kit, c)).length;

    return after + missing <= MAX_INVENTORY - 1;
  }

  return !hasCat(kit, cat);
}

function addEntry(kit, key, cat) {
  if (!createItemByKey(key)) return false;

  entriesOf(kit).push({ cls: key, bought: true, cat });

  return true;
}

function replaceEntry(kit, index, key, cat) {
  if (!replaceInArmory(kit.tile, kit.className, index, key)) return false;

  entriesOf(kit)[index].cat = cat;

  return true;
}

// ==========================================
// STEP 1: PROMOTION ITEMS (first unit in the queue)
// ==========================================

// promoShop holds the time the unit joined the queue (true = oldest).
function promoQueue(team) {
  const list = [];

  forEachTile(tile => {
    const unit = tile.unit;

    if (!unit || unit.team !== team || !unit.promoShop) return;

    if (unit.hp <= 0 || !needsPromotionItem(unit)) {
      unit.promoShop = false;
      return;
    }

    list.push(unit);
  });

  return list.sort((a, b) => Number(a.promoShop) - Number(b.promoShop));
}

function stepPromotion(team) {
  const unit = promoQueue(team)[0];

  if (!unit) return false;

  const item = createItemByName(getPromotionItemName(unit.className));

  if (!item || !canPromoteWith(unit, item.name)) {
    unit.promoShop = false;
    return false;
  }

  if (getGold(team) < item.worth) return false;

  const options = getPromotionClasses(unit);

  if (options.length === 0) {
    unit.promoShop = false;
    return false;
  }

  // Same as the human shop: only the bought item is spent.
  const kept = (unit.inventory ?? []).filter(isPromotionItem);

  unit.inventory = (unit.inventory ?? []).filter(other => !isPromotionItem(other));
  unit.inventory.push(item);

  const promoted = promoteUnit(unit, pickPromotion(unit, options));

  unit.inventory = unit.inventory.filter(other => other !== item).concat(kept);
  unit.promoShop = false;

  if (!promoted) return false;

  spend(team, item.worth);
  unit.hasMoved = true;

  return true;
}

// ==========================================
// STEPS 2-3: BALLISTAE
// ==========================================

function ballistaTiles(team) {
  const list = [];

  forEachTile(tile => {
    if (tile.ballista && tile.unit?.team === team) list.push(tile);
  });

  return list;
}

function stepBallistaReload(team) {
  const tile = ballistaTiles(team).find(t => {
    const cost = getBallistaReloadCost(t.ballista);

    return cost > 0 && cost <= getGold(team);
  });

  if (!tile) return false;

  const ballista = tile.ballista;

  spend(team, getBallistaReloadCost(ballista));
  ballista.uses =
    Number.isFinite(ballista.maxUses) && ballista.maxUses > 0 ? ballista.maxUses : 5;

  return true;
}

function stepBallistaUpgrade(team) {
  if (!chance(BALLISTA_UPGRADE_CHANCE)) return false;

  const options = Object.keys(BALLISTA_PRICES).filter(name =>
    BALLISTA_PRICES[name] <= getGold(team) &&
    getEligibleBallistas(team, name).length > 0
  );

  if (options.length === 0) return false;

  const name = pick(options);
  const spot = pick(getEligibleBallistas(team, name));
  const tile = gameGrid[spot.y][spot.x];
  const uses = tile.ballista.uses;
  const equipped = tile.ballista.equipped;

  spend(team, BALLISTA_PRICES[name]);

  tile.ballista = name === "Killer Ballista"
    ? new Items.KillerBallista()
    : new Items.IronBallista();

  if (Number.isFinite(uses)) tile.ballista.uses = uses;
  tile.ballista.equipped = equipped;
  if (tile.unit?.inBallista) tile.unit.equippedWeapon = tile.ballista;

  return true;
}

// ==========================================
// STEP 4: NEW UNIT TYPE FOR A FORT
// ==========================================

function stepBuyUnit(team) {
  if (!chance(BUY_UNIT_CHANCE)) return false;

  const forts = ownedForts(team).map(fort => ({
    ...fort,
    list: getAvailableUnits(team, fort.tile)
  }));

  if (forts.length === 0) return false;

  // The fort with the shortest list gets the unit.
  const shortest = Math.min(...forts.map(f => f.list.length));
  const fort = pick(forts.filter(f => f.list.length === shortest));
  const gold = getGold(team);

  const options = getPurchasableUnits(team).filter(entry =>
    entry.price <= gold && !fort.list.includes(entry.name)
  );

  if (options.length === 0) return false;

  // A unit no fort offers has count 0, so it wins. Otherwise the rarest.
  const count = name => forts.filter(f => f.list.includes(name)).length;
  const least = Math.min(...options.map(entry => count(entry.name)));
  const choice = pick(options.filter(entry => count(entry.name) === least));

  spend(team, choice.price);
  addPurchasedClassToFort(fort.tile, choice.name);

  return true;
}

// ==========================================
// STEP 5: DOOR KEYS
// ==========================================

function stepDoorKey(team) {
  let doors = false;

  forEachTile(tile => {
    if (tile.name === "Door" && tile.owner !== team) doors = true;
  });

  if (!doors) return false;

  const price = new Items.DoorKey().worth;

  if (getGold(team) <= price) return false;

  const alive = teamUnits(team).filter(u => hasAbility(u, "pick")).length;
  const coming = spawnTargets(team)
    .filter(t => hasAbility({ className: t.className }, "pick")).length;

  let keys = 0;

  for (const unit of teamUnits(team)) {
    keys += (unit.inventory ?? []).filter(i => i.name === "Door Key").length;
  }

  for (const kit of kitsOf(team)) {
    keys += entriesOf(kit).filter(e => e.cls === "DoorKey").length;
  }

  const p = Math.max(
    0,
    DOOR_KEY_BASE -
      DOOR_KEY_PER_ALIVE * alive -
      DOOR_KEY_PER_COMING * coming -
      DOOR_KEY_PER_KEY * keys
  );

  if (!chance(p)) return false;

  const targets = spawnTargets(team).filter(t => canAdd(t, "key"));

  if (targets.length === 0) return false;

  addEntry(pick(targets), "DoorKey", "key");
  spend(team, price);

  return true;
}

// ==========================================
// STEP 6: STAT BOOSTERS
// ==========================================

// Every promotion of this class is already offered, so it stops spawning.
function fullyPromoted(kit) {
  const targets = Object.keys(Units.CLASS_DATA[kit.className]?.promotionGains ?? {});

  if (targets.length === 0) return false;

  const offered = kit.tile.name === "Throne"
    ? (kit.tile.promotions?.GreatLord ? ["GreatLord"] : [])
    : getAvailableUnits(kit.tile.owner, kit.tile);

  return targets.every(name => offered.includes(name));
}

function stepStatBooster(team) {
  const gold = getGold(team);
  const p = gold >= 5000 ? 0.15 : gold > 3000 ? 0.05 : 0;

  if (!chance(p)) return false;

  let rows = kitsOf(team)
    .filter(kit => !fullyPromoted(kit))
    .map(kit => ({
      kit,
      record: getStatRecord(kit.tile, kit.className),
      level: kit.tile.unitLevels?.[kit.className] ?? 1
    }))
    .filter(row => row.record.count < STAT_BOOST_LIMIT);

  if (rows.length === 0) return false;

  const fewest = Math.min(...rows.map(r => r.record.count));
  rows = rows.filter(r => r.record.count === fewest);

  const lowest = Math.min(...rows.map(r => r.level));
  const row = pick(rows.filter(r => r.level === lowest));

  const options = getItemCatalog()
    .filter(entry => entry.type === "Stat")
    .map(entry => {
      const item = new entry.Cls();
      const fresh = !(row.record.gains?.[item.statBoost.stat] > 0);

      return {
        item,
        cost: getStatBoostCost(item, row.record),
        weight: fresh ? 3 : 1
      };
    })
    .filter(option => option.cost <= gold);

  if (options.length === 0) return false;

  const choice = weightedPick(options);

  if (!addStatBoost(row.kit.tile, row.kit.className, choice.item)) return false;

  spend(team, choice.cost);

  return true;
}

// ==========================================
// STEP 7: AUXILIARY ITEMS
// ==========================================

function anyPoisoned() {
  let found = false;

  forEachTile(tile => {
    if (tile.unit && hasStatus(tile.unit, "poison")) found = true;
  });

  return found;
}

function rollAux(gold) {
  if (chance(gold > 3000 ? 0.1 : gold > 1000 ? 0.05 : 0)) return Items.Elixir;
  if (chance(0.1)) return Items.PureWater;
  if (anyPoisoned() && chance(0.05)) return Items.Antitoxin;
  if (chance(0.2)) return Items.Vulnerary;

  return null;
}

function stepAux(team) {
  let bought = false;

  for (let i = 0; i < AUX_PER_TRIP; i++) {
    const gold = getGold(team);

    if (gold < MIN_GOLD) break;

    const Cls = rollAux(gold);

    if (!Cls) continue;

    const item = new Cls();

    if (item.worth > gold) continue;

    const kits = kitsOf(team).filter(kit => canAdd(kit, "aux"));

    if (kits.length === 0) break;

    addEntry(pick(kits), itemKey(item), "aux");
    spend(team, item.worth);
    bought = true;
  }

  return bought;
}

// ==========================================
// STEP 8: CHEST KEY
// ==========================================

function stepChestKey(team) {
  if (!chance(CHEST_KEY_CHANCE)) return false;

  const price = new Items.ChestKey().worth;

  if (getGold(team) < price) return false;

  // Open slots first.
  const open = spawnTargets(team).filter(t => canAdd(t, "key"));

  if (open.length > 0) {
    addEntry(pick(open), "ChestKey", "key");
    spend(team, price);
    return true;
  }

  // Otherwise a living unit that holds a fort slot.
  const alive = teamUnits(team).filter(unit =>
    Number.isInteger(unit.slot) &&
    unit.home &&
    (unit.inventory?.length ?? 0) < MAX_INVENTORY &&
    !(unit.inventory ?? []).some(i => /Key$/.test(i.name))
  );

  if (alive.length === 0) return false;

  addItem(pick(alive), new Items.ChestKey());
  spend(team, price);

  return true;
}

// ==========================================
// STEP 9: WEAPON AND STAFF UPGRADES
// ==========================================

const rateOf = (t, weapon) => {
  const r = calculateCombat(t, t, weapon, null, weapon);

  return r.damage * r.hit / 100;
};

function listOf(kit, test) {
  return itemsOf(kit)
    .map((item, index) => ({ item, index }))
    .filter(entry => entry.item && test(entry.item));
}

function upgradeWeapon(team, kit) {
  const t = templateOf(kit.className);
  const gold = getGold(team);
  const list = listOf(kit, isWeapon);

  const weakest = list.length > 0
    ? list.reduce((a, b) => (rateOf(t, b.item) < rateOf(t, a.item) ? b : a))
    : null;

  // More than one weapon, or no room: replace the weakest. Else add.
  const replacing = Boolean(weakest) && (list.length >= 2 || !canAdd(kit, "weapon"));

  if (!weakest && !canAdd(kit, "weapon")) return false;

  const kept = list.filter(entry => !(replacing && entry === weakest));
  const keptTypes = kept.map(entry => entry.item.type);
  const typeCount = Object.keys(t.weaponRanks).filter(type => type !== "staff").length;

  let best = [];
  let bestScore = -Infinity;

  for (const entry of getItemCatalog()) {
    if (!WEAPON_TYPES.includes(entry.type)) continue;

    const item = new entry.Cls();

    if (blocked(item) || !RANKS.includes(item.rank)) continue;
    if (list.some(e => e.item.name === item.name)) continue;
    if (!canUseWeapon(t, item).usable) continue;
    if (getArmoryCost(item, replacing ? weakest.item : null) > gold) continue;

    // Advantage over the item it would sit beside (or replace).
    let score;

    if (weakest) {
      const dealt = calculateCombat(t, t, item, null, weakest.item);
      const taken = calculateCombat(t, t, weakest.item, null, item);

      score = dealt.damage * dealt.hit / 100 - taken.damage * taken.hit / 100;

      if (score <= 0) continue;
    } else {
      score = rateOf(t, item);
    }

    if (typeCount > 1 && !keptTypes.includes(item.type)) score += TYPE_BONUS;

    if (score > bestScore) {
      bestScore = score;
      best = [item];
    } else if (score === bestScore) {
      best.push(item);
    }
  }

  if (best.length === 0) return false;

  const item = pick(best);
  const cost = getArmoryCost(item, replacing ? weakest.item : null);
  const done = replacing
    ? replaceEntry(kit, weakest.index, itemKey(item), "weapon")
    : addEntry(kit, itemKey(item), "weapon");

  if (!done) return false;

  spend(team, cost);

  return true;
}

const staffGroup = item => {
  const kind = getStaffKind(item);

  if (HEAL_KINDS.includes(kind)) return "heal";
  if (STATUS_KINDS.includes(kind)) return "status";

  return null;
};

function upgradeStaff(team, kit) {
  const t = templateOf(kit.className);
  const gold = getGold(team);
  const list = listOf(kit, item => item.type === "Staff");
  const heals = list.filter(e => staffGroup(e.item) === "heal");
  const status = list.filter(e => staffGroup(e.item) === "status");

  const pool = group => getItemCatalog()
    .filter(entry => entry.type === "Staff")
    .map(entry => new entry.Cls())
    .filter(item =>
      staffGroup(item) === group &&
      !blocked(item) &&
      canUseWeapon(t, item).usable &&
      !list.some(e => e.item.name === item.name)
    );

  const put = (item, replaced) => {
    const cost = getArmoryCost(item, replaced?.item);

    if (cost > gold) return false;

    const done = replaced
      ? replaceEntry(kit, replaced.index, itemKey(item), "weapon")
      : canAdd(kit, "weapon") && addEntry(kit, itemKey(item), "weapon");

    if (!done) return false;

    spend(team, cost);

    return true;
  };

  const rankOf = item => RANKS.indexOf(item.rank);

  // Only healing staves: a status staff comes first.
  if (heals.length > 0 && status.length === 0) {
    const options = pool("status").filter(item => getArmoryCost(item) <= gold);

    if (options.length > 0 && put(pick(options), null)) return true;
  }

  if (chance(0.5)) {
    if (heals.length === 0) return false;

    const lowest = heals.reduce((a, b) => (rankOf(b.item) < rankOf(a.item) ? b : a));
    const better = pool("heal").filter(item =>
      rankOf(item) > rankOf(lowest.item) &&
      getArmoryCost(item, lowest.item) <= gold
    );

    if (better.length === 0) return false;

    const top = Math.max(...better.map(rankOf));

    return put(pick(better.filter(item => rankOf(item) === top)), lowest);
  }

  if (status.length === 0) return false;

  const target = pick(status);
  const options = pool("status").filter(item =>
    getArmoryCost(item, target.item) <= gold
  );

  return options.length > 0 && put(pick(options), target);
}

function stepUpgrade(team) {
  if (getGold(team) <= UPGRADE_MIN_GOLD || !chance(UPGRADE_CHANCE)) return false;

  const rows = [];

  for (const kit of kitsOf(team)) {
    const t = templateOf(kit.className);
    const types = Object.keys(t?.weaponRanks ?? {});

    if (types.length === 0) continue;

    const staffOnly = types.every(type => type === "staff");
    const count = listOf(kit, item =>
      staffOnly ? item.type === "Staff" : isWeapon(item)
    ).length;

    rows.push({ kit, staffOnly, count });
  }

  if (rows.length === 0) return false;

  const least = Math.min(...rows.map(r => r.count));
  const row = pick(rows.filter(r => r.count === least));

  return row.staffOnly ? upgradeStaff(team, row.kit) : upgradeWeapon(team, row.kit);
}

// ==========================================
// A WHOLE SHOPPING TRIP
// ==========================================

const STEPS = [
  stepPromotion,
  stepBallistaReload,
  stepBallistaUpgrade,
  stepBuyUnit,
  stepDoorKey,
  stepStatBooster,
  stepAux,
  stepChestKey,
  stepUpgrade
];

// Each pass tries the steps in order. The first purchase ends the pass and
// the next pass starts from the top, until gold drops below MIN_GOLD.
export function runCpuShopping(unit) {
  const team = unit.team;
  let idle = 0;

  for (let pass = 0; pass < MAX_PASSES && getGold(team) >= MIN_GOLD; pass++) {
    let bought = false;

    for (const step of STEPS) {
      if (getGold(team) < MIN_GOLD) break;

      if (step(team)) {
        bought = true;
        break;
      }
    }

    if (!bought && ++idle >= MAX_IDLE_PASSES) break;
  }
}