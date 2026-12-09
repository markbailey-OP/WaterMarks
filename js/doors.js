import { gameGrid } from "./gameState.js";
import { hasAbility } from "./abilities.js";
import { Floor } from "./terrain.js";
import { consumeWeaponUse } from "./inventory.js";
import { setMapDirty } from "./gameArea.js";

// ==========================================
// DOORS
// ==========================================
// A door is open to its owner team. Anyone may cross it while a unit
// (of any team) stands on one of its tiles: the door is held open.
// A 2-tile door works as one door.

const DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export const DOOR_KEY = "Door Key";
export const CHEST_KEY = "Chest Key";

export const isDoor = tile => tile?.name === "Door";

// The door (x, y) belongs to: itself plus the door tile beside it, if any.
export function getDoorTiles(x, y) {
  if (!isDoor(gameGrid[y]?.[x])) return [];

  const tiles = [{ x, y }];

  for (const [dx, dy] of DIRECTIONS) {
    if (isDoor(gameGrid[y + dy]?.[x + dx])) tiles.push({ x: x + dx, y: y + dy });
  }

  return tiles;
}

// A unit standing on any tile of the door holds it open.
export function isDoorHeldOpen(x, y) {
  return getDoorTiles(x, y).some(p => gameGrid[p.y][p.x].unit !== undefined);
}

// Can this unit step onto (x, y)? Always true for non-door tiles.
export function canPassDoor(x, y, unit) {
  const tile = gameGrid[y]?.[x];

  if (!isDoor(tile)) return true;

  return tile.owner === unit?.team || isDoorHeldOpen(x, y);
}

// ==========================================
// KEYS AND PICKS
// ==========================================

export const canPick = unit => hasAbility(unit, "pick");

function findKey(unit, keyName) {
  return (unit?.inventory ?? []).find(item =>
    item.name === keyName &&
    !(Number.isFinite(item.uses) && item.uses <= 0)
  );
}

export const canOpenWith = (unit, keyName) =>
  canPick(unit) || Boolean(findKey(unit, keyName));

export const canOpenDoors = unit => canOpenWith(unit, DOOR_KEY);

// Picking is free; a key is used up.
export function spendOpener(unit, keyName) {
  if (canPick(unit)) return true;

  const key = findKey(unit, keyName);

  if (!key) return false;

  consumeWeaponUse(unit, key);

  return true;
}

// ==========================================
// UNLOCKING
// ==========================================

// Doors beside (x, y) that this unit's team doesn't own.
export function getAdjacentLockedDoors(unit, x, y) {
  const doors = [];

  for (const [dx, dy] of DIRECTIONS) {
    const tile = gameGrid[y + dy]?.[x + dx];

    if (isDoor(tile) && tile.owner !== unit.team) {
      doors.push({ x: x + dx, y: y + dy });
    }
  }

  return doors;
}

export const canOpenDoorFrom = (unit, x, y) =>
  canOpenDoors(unit) && getAdjacentLockedDoors(unit, x, y).length > 0;

// The whole door becomes Floor for good. Units on it stay.
export function unlockDoor(x, y) {
  const tiles = getDoorTiles(x, y);

  for (const p of tiles) {
    const floor = new Floor();

    floor.unit = gameGrid[p.y][p.x].unit;
    gameGrid[p.y][p.x] = floor;
  }

  if (tiles.length > 0) setMapDirty(true);

  return tiles.length > 0;
}

// The unit at (x, y) opens an adjacent door (the given one, or the first).
export function openDoorBy(unit, x, y, door = null) {
  const doors = getAdjacentLockedDoors(unit, x, y);
  const target = door
    ? doors.find(d => d.x === door.x && d.y === door.y)
    : doors[0];

  if (!target || !spendOpener(unit, DOOR_KEY)) return false;

  return unlockDoor(target.x, target.y);
}