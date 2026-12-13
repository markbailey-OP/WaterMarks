import { gameGrid, getUnitPosition } from "../gameState.js";
import { canUseWeapon, isWeapon } from "../combat.js";
import { getStatusList, hasStatus, cureScore } from "../status.js";
import { fogOn, getViewTeam, makeVisionTest } from "../fog.js";
import { getMovementCost } from "../pathfinding.js";
import { isDoor, canPassDoor } from "../doors.js";

// ==========================================
// SHARED RANGE HELPERS
// ==========================================

// Adds every in-bounds tile whose distance from any origin is min..max.
function tilesInRange(origins, min, max, tiles = new Map()) {
  for (const origin of origins) {
    for (let dy = -max; dy <= max; dy++) {
      for (let dx = -max; dx <= max; dx++) {
        const distance = Math.abs(dx) + Math.abs(dy);

        if (distance < min || distance > max) continue;

        const x = origin.x + dx;
        const y = origin.y + dy;

        if (
          y < 0 ||
          y >= gameGrid.length ||
          x < 0 ||
          x >= gameGrid[y].length
        ) {
          continue;
        }

        tiles.set(`${x},${y}`, { x, y });
      }
    }
  }

  return tiles;
}

// ==========================================
// ITEM RANGE (single source of truth for weapons)
// ==========================================

export function getItemRange(item) {
  const range = item.range;

  // A plain number means "up to N tiles". Bows cannot hit adjacent tiles.
  if (Number.isFinite(range)) {
    return {
      min: item.type === "Bow" ? 2 : 1,
      max: range
    };
  }

  if (Array.isArray(range)) {
    return {
      min: range[0],
      max: range[1] ?? range[0]
    };
  }

  if (range && typeof range === "object") {
    return {
      min: range.min ?? (item.type === "Bow" ? 2 : 1),
      max: range.max ?? range.min ?? 1
    };
  }

  // Non-numeric ranges (e.g. staff strings like "1~Mag/2") are not
  // attack ranges.
  return null;
}

// ==========================================
// WEAPONS AND ATTACK TILES
// ==========================================

function isBallistaWeapon(item) {
  return Boolean(item && /ballista/i.test(item.name ?? ""));
}

// Weapons the unit can fire at this distance, including a crewed ballista
// (which lives on the tile, not in inventory).
export function getWeaponsInRange(unit, distance) {
  const weapons = [];

  for (const item of unit.inventory ?? []) {
    if (!isWeapon(item)) continue;

    const range = getItemRange(item);
    if (!range) continue;
    if (distance < range.min || distance > range.max) continue;
    if (!canUseWeapon(unit, item).usable) continue;

    weapons.push(item);
  }

  // Crewed ballista is equipped but not in inventory.
  if (unit.inBallista && unit.equippedWeapon && isBallistaWeapon(unit.equippedWeapon)) {
    const item = unit.equippedWeapon;
    const range = getItemRange(item);
    if (
      range &&
      distance >= range.min &&
      distance <= range.max &&
      canUseWeapon(unit, item).usable
    ) {
      if (!weapons.includes(item)) weapons.push(item);
    }
  }

  return weapons;
}

// Every tile the unit's usable weapons can hit from the given origins.
// Origins that sit on a crewable ballista also contribute that ballista's range
// (so moving onto a ballista previews its long shots).
export function getAttackTiles(unit, origins) {
  const tiles = new Map();

  for (const item of unit.inventory ?? []) {
    if (!isWeapon(item) || !canUseWeapon(unit, item).usable) continue;

    const range = getItemRange(item);
    if (!range) continue;

    tilesInRange(origins, range.min, range.max, tiles);
  }

  // Crewed ballista weapon (not in inventory).
  if (unit.inBallista && unit.equippedWeapon && isBallistaWeapon(unit.equippedWeapon)) {
    const range = getItemRange(unit.equippedWeapon);
    if (range && canUseWeapon(unit, unit.equippedWeapon).usable) {
      tilesInRange(origins, range.min, range.max, tiles);
    }
  }

  // From each origin that has a ballista this unit could crew, preview
  // that ballista's attack range (even before entering).
  if (!unit.inBallista) {
    for (const origin of origins) {
      const tile = gameGrid[origin.y]?.[origin.x];
      const ballista = tile?.ballista;
      if (!ballista || !isBallistaWeapon(ballista)) continue;
      if (Number.isFinite(ballista.uses) && ballista.uses <= 0) continue;

      // Only archers/snipers can crew; skip others.
      const className = unit.className;
      if (className !== "Archer" && className !== "Sniper") continue;

      const range = getItemRange(ballista);
      if (!range) continue;

      tilesInRange([origin], range.min, range.max, tiles);
    }
  }

  return [...tiles.values()];
}

// ==========================================
// STAFF RANGE (single source of truth for staves)
// ==========================================

// Returns { min, max } or null when the staff has no tile range.
export function getStaffRange(unit, staff) {
  const r = staff.range;
  let range = null;

  if (Number.isFinite(r)) {
    range = { min: 1, max: r };
  } else if (Array.isArray(r)) {
    range = { min: r[0], max: r[1] ?? r[0] };
  } else if (r === "1~Mag/2") {
    range = { min: 1, max: Math.max(1, Math.floor((unit.mag ?? 0) / 2)) };
  } else if (r && typeof r === "object") {
    range = { min: r.min ?? 1, max: r.max ?? r.min ?? 1 };
  }

  if (
    !range ||
    !Number.isFinite(range.min) ||
    !Number.isFinite(range.max) ||
    range.max < range.min
  ) {
    return null;
  }

  return range;
}

// Every tile in range of this staff from (originX, originY).
export function getStaffRangeTiles(unit, staff, originX, originY) {
  if (!unit || !staff) return [];

  if (staff.range === "All") {
    const tiles = [];
    for (let y = 0; y < gameGrid.length; y++) {
      for (let x = 0; x < gameGrid[y].length; x++) {
        tiles.push({ x, y });
      }
    }
    return tiles;
  }

  const range = getStaffRange(unit, staff);
  if (!range) return [];

  const tiles = new Map();
  tilesInRange([{ x: originX, y: originY }], range.min, range.max, tiles);
  return [...tiles.values()];
}

// Every tile the unit's usable staves can reach
// from the given movement positions.
export function getStaffTiles(unit, origins) {
  const tiles = new Map();

  for (const item of unit.inventory ?? []) {
    if (item.type !== "Staff") continue;
    if (!canUseWeapon(unit, item).usable) continue;

    const range = getStaffRange(unit, item);

    if (!range) continue;

    tilesInRange(origins, range.min, range.max, tiles);
  }

  return [...tiles.values()];
}

// ==========================================
// SUPPORT STAVES
// ==========================================

// Tweak these.
export const BARRIER_RES = 7;          // Barrier's Res bonus (drops 1 per phase)
export const ILLUMINATE_RADIUS = 5;    // Illuminate's light (shrinks 1 per phase)
export const WARP_RANGE_PER_MAG = 1;   // Warp reaches Mag x this tiles from the caster

// What each staff does. Looked up by name first, so old saves work.
const STAFF_KINDS = {
  Heal: "heal", Mend: "heal", Recover: "heal", Physic: "heal",
  Fortify: "fortify",
  Latona: "latona",
  Restore: "restore",
  Sleep: "status", Silence: "status", Berserk: "status",
  Nightmare: "area-status",
  Barrier: "barrier",
  Hammerne: "hammerne",
  Warp: "warp",
  Rescue: "rescue",
  Illuminate: "illuminate",
  Unlock: "unlock"
};

const STAFF_STATUS = {
  Sleep: "sleep", Silence: "silence", Berserk: "berserk", Nightmare: "sleep"
};

// Kinds the CPU can use without a second choice.
const CPU_KINDS = new Set([
  "heal", "fortify", "latona", "restore", "status", "area-status",
  "barrier", "hammerne"
]);

export function getStaffKind(staff) {
  if (staff?.type !== "Staff") return null;

  return STAFF_KINDS[staff.name] ??
    (staff.inflicts ? "status"
      : staff.cures ? "restore"
      : staff.heal !== undefined ? "heal"
      : null);
}

export const getStaffStatus = staff =>
  staff?.inflicts ?? STAFF_STATUS[staff?.name] ?? null;

// Area staves affect every target at once; picking one only confirms.
export const isAreaStaff = staff =>
  ["fortify", "latona", "area-status"].includes(getStaffKind(staff));

// Warp and Rescue: pick an ally, then the tile it goes to.
export const needsDestination = staff =>
  ["warp", "rescue"].includes(getStaffKind(staff));

// Every staff that works in play (Unlock comes later).
export const isHealingStaff = staff => getStaffKind(staff) !== null;

export const isCpuStaff = staff => CPU_KINDS.has(getStaffKind(staff));

// Worn weapons and staves Hammerne can restore (never ballistae or consumables).
export function getRepairableItems(unit) {
  return (unit?.inventory ?? []).filter(item =>
    item.type !== "Consumable" &&
    !isBallistaWeapon(item) &&
    Number.isFinite(item.uses) &&
    Number.isFinite(item.maxUses) &&
    item.uses < item.maxUses
  );
}

// Staves that can miss (they inflict a status).
export const isAccuracyStaff = staff =>
  ["status", "area-status"].includes(getStaffKind(staff));

export const STAFF_BASE_HIT = 30;
export const STAFF_MAG_HIT = 5;
export const STAFF_RES_AVOID = 5;
export const STAFF_DISTANCE_AVOID = 2;

// Percent chance (0-100) that a status staff lands.
// `distance` may be omitted: it is then read from the units' positions.
export function getStaffHitChance(user, staff, target, distance = null) {
  if (!isAccuracyStaff(staff)) return 100;

  if (distance === null) {
    const a = getUnitPosition(user);
    const b = getUnitPosition(target);

    distance = a && b ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) : 1;
  }

  const accuracy =
    STAFF_BASE_HIT + (user.mag ?? 0) * STAFF_MAG_HIT + (user.skl ?? 0);
  const avoid =
    ((target.res ?? 0) + (target.tempRes ?? 0)) * STAFF_RES_AVOID +
    distance * STAFF_DISTANCE_AVOID;

  return Math.max(0, Math.min(100, accuracy - avoid));
}

export const getWarpRange = user =>
  Math.max(1, Math.floor((user.mag ?? 0) * WARP_RANGE_PER_MAG));

// Empty tile this unit could stand on.
function canLand(unit, x, y) {
  const tile = gameGrid[y]?.[x];

  if (!tile || tile.unit !== undefined || !tile.traversable) return false;
  if (!canPassDoor(x, y, unit)) return false;

  const cost = getMovementCost(tile, unit.terrFactor);

  return cost > 0 && Number.isFinite(cost);
}

// Tiles Warp or Rescue can send `target` to. The caster stands at (ox, oy).
export function getStaffDestinations(user, staff, target, ox, oy) {
  const kind = getStaffKind(staff);

  if (!target || (kind !== "warp" && kind !== "rescue")) return [];

  const max = kind === "warp" ? getWarpRange(user) : 1;

  return [...tilesInRange([{ x: ox, y: oy }], 1, max).values()]
    .filter(({ x, y }) => canLand(target, x, y))
    .map(({ x, y }) => ({ type: "tile", name: "Tile", x, y }));
}

// What a use is worth. For healing it is HP restored; for the others it is
// a score the CPU uses to compare targets.
export function getHealAmount(user, staff, target, distance = null) {
  const missing = target.maxHp - target.hp;

  switch (getStaffKind(staff)) {
    case "status":
    case "area-status":
      return hasStatus(target, getStaffStatus(staff))
        ? 0
        : Math.round(20 * getStaffHitChance(user, staff, target, distance) / 100);
    case "restore":
      return cureScore(target);
    case "latona":
      return missing + cureScore(target);
    case "barrier":
      return Math.max(0, BARRIER_RES - (target.tempRes ?? 0));
    case "hammerne":
      return getRepairableItems(target).length * 10;
    case "warp":
    case "rescue":
    case "illuminate":
    case "unlock":
      return 1;
    default:
      // Heal, Mend, Physic, Fortify (Mag + 10), Recover (full).
      if (staff.heal === "full") return missing;
      return Math.min(missing, (user.mag ?? 0) + (staff.heal ?? 10));
  }
}

// Valid targets this staff can reach from (originX, originY). Units for
// most staves, tiles ({ type: "tile" }) for Illuminate.
export function getHealTargets(unit, staff, originX, originY) {
  const kind = getStaffKind(staff);

  if (!unit || !kind) return [];

  if (kind === "illuminate") {
    const range = fogOn() ? getStaffRange(unit, staff) : null;

    if (!range) return [];

    return [...tilesInRange([{ x: originX, y: originY }], range.min, range.max).values()]
      .map(({ x, y }) => ({ type: "tile", name: "Tile", x, y }));
  }
  
  // Unlock: a chest, or a door this team doesn't own.
  if (kind === "unlock") {
    const range = getStaffRange(unit, staff);

    if (!range) return [];

    return [...tilesInRange([{ x: originX, y: originY }], range.min, range.max).values()]
      .filter(({ x, y }) => {
        const tile = gameGrid[y][x];
        return tile.chest || (isDoor(tile) && tile.owner !== unit.team);
      })
      .map(({ x, y }) => ({
        type: "tile",
        name: gameGrid[y][x].chest ? "Chest" : "Door",
        x,
        y
      }));
  }

  // Latona reaches the whole map.
  const range = kind === "latona"
    ? { min: 1, max: Infinity }
    : getStaffRange(unit, staff);

  if (!range) return [];

  const status = getStaffStatus(staff);
  const ally = t => t.team === unit.team;
  const wounded = t => t.hp < t.maxHp;
  const afflicted = t => getStatusList(t).length > 0;
  const canSend = t =>
    getStaffDestinations(unit, staff, t, originX, originY).length > 0;

  const valid = {
    heal: t => ally(t) && wounded(t),
    fortify: t => ally(t) && wounded(t),
    latona: t => ally(t) && (wounded(t) || afflicted(t)),
    restore: t => ally(t) && afflicted(t),
    status: t => !ally(t) && !hasStatus(t, status),
    "area-status": t => !ally(t) && !hasStatus(t, status),
    barrier: t => ally(t) && (t.tempRes ?? 0) < BARRIER_RES,
    hammerne: t => ally(t) && getRepairableItems(t).length > 0,
    warp: t => ally(t) && canSend(t),
    rescue: (t, distance) => ally(t) && distance > 1 && canSend(t)
  }[kind];

  if (!valid) return [];

  // Enemies hidden in the fog can't be targeted.
  const seen = fogOn() && unit.team === getViewTeam()
    ? makeVisionTest(unit.team)
    : null;

  const targets = [];

  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      const target = gameGrid[y][x].unit;

      if (!target) continue;

      const distance = Math.abs(x - originX) + Math.abs(y - originY);

      if (distance < range.min || distance > range.max) continue;
      if (seen && !ally(target) && !seen(x, y)) continue;
      if (!valid(target, distance)) continue;

      targets.push({
        type: "unit",
        name: target.name,
        unit: target,
        x,
        y,
        distance
      });
    }
  }

  return targets;
}

// True if any usable staff has a target from (x, y).
export function canUseHealingStaff(unit, x, y) {
  return (unit.inventory ?? []).some(staff =>
    isHealingStaff(staff) &&
    canUseWeapon(unit, staff).usable &&
    getHealTargets(unit, staff, x, y).length > 0
  );
}

// ==========================================
// ATTACK TARGET DETECTION
// ==========================================

export function findAttackTargets(unit, x, y, { anyone = false } = {}) {
  const targets = [];
  const seen = fogOn() && unit.team === getViewTeam()
    ? makeVisionTest(unit.team)
    : null;

  for (let ty = 0; ty < gameGrid.length; ty++) {
    for (let tx = 0; tx < gameGrid[ty].length; tx++) {
      const tile = gameGrid[ty][tx];
      let target = null;

      if (
        tile.unit &&
        tile.unit !== unit &&
        (anyone || tile.unit.team !== unit.team)
      ) {
        if (seen && !seen(tx, ty)) continue;

        target = {
          type: "unit",
          name: tile.unit.name,
          unit: tile.unit,
          x: tx,
          y: ty
        };
      } else if (
        tile.name === "WeakWall" ||
        (
          tile.name === "Snag" &&
          (!tile.unit || tile.unit.terrFactor !== "flier")
        )
      ) {
        target = {
          type: "terrain",
          name: tile.name,
          tile,
          x: tx,
          y: ty
        };
      }

      if (!target) continue;

      const distance =
        Math.abs(tx - x) + Math.abs(ty - y);

      const weapons = getWeaponsInRange(unit, distance);

      if (weapons.length > 0) {
        target.distance = distance;
        target.weapons = weapons;
        targets.push(target);
      }
    }
  }

  return targets;
}
