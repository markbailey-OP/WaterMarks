import { gameGrid, rules, getUnitPosition } from "./gameState.js";
import { getPendingMove, getActiveAttack } from "./menus/attackState.js";

// ==========================================
// FOG OF WAR
// ==========================================

export const SCOUT_CLASSES = new Set(["Thief", "Rogue", "Assassin"]);
export const VISION_RANGE = 4;
export const SCOUT_BONUS = 4;

// Whose vision the screen shows. Always a human team: the human side
// that is moving, or the human side that moved last while the CPU plays.
let viewTeam = null;

export const getViewTeam = () => viewTeam;
export const setViewTeam = team => { viewTeam = team; };
export const fogOn = () => rules.fog === true;

// Every unit sees 4 tiles; scouts see 8.
export const getVision = unit =>
  VISION_RANGE + (SCOUT_CLASSES.has(unit.className) ? SCOUT_BONUS : 0);

// Vision only moves with a unit once its action is over. Until then it
// still sees from where it started the turn.
const holds = new WeakMap();   // not saved: unit -> { x, y, until }

// Keeps a unit's vision at (x, y) until the clock reaches `until`.
export function holdVision(unit, x, y, until) {
  holds.set(unit, { x, y, until });
}

function getVisionSpot(unit, x, y) {
  const hold = holds.get(unit);

  if (hold && performance.now() < hold.until) return hold;

  const move = getPendingMove();

  if (move?.unit === unit) return { x: move.startX, y: move.startY };

  const attack = getActiveAttack();

  if (attack?.unit === unit) {
    if (attack.movedToAttackPosition) {
      return { x: attack.originalX, y: attack.originalY };
    }

    if (attack.committedMove) {
      return { x: attack.committedMove.startX, y: attack.committedMove.startY };
    }
  }

  return { x, y };
}

// Returns (x, y) => true if that tile is within a unit of `team`'s vision.
// Sources are gathered once, so use it for loops.
export function makeVisionTest(team) {
  const sources = [];

  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      const tile = gameGrid[y][x];
      const unit = tile?.unit;

      if (unit && unit.team === team && unit.hp > 0) {
        const spot = getVisionSpot(unit, x, y);

        sources.push({ x: spot.x, y: spot.y, r: getVision(unit) });
      }

      // Illuminate: tile.light = { team, r }. Saved with the tile.
      const light = tile?.light;

      if (light && light.team === team && light.r > 0) {
        sources.push({ x, y, r: light.r });
      }
    }
  }

  return (x, y) =>
    sources.some(s => Math.abs(s.x - x) + Math.abs(s.y - y) <= s.r);
}

// The screen's vision test, or null when there is no fog.
export function currentVision() {
  return fogOn() && viewTeam != null ? makeVisionTest(viewTeam) : null;
}

// Is this tile visible on screen? (True when there is no fog.)
export function isVisible(x, y) {
  const seen = currentVision();

  return !seen || seen(x, y);
}

// A unit of another team standing on a fogged tile.
export function isUnitHidden(unit, x, y) {
  const seen = currentVision();

  return Boolean(seen) && unit.team !== viewTeam && !seen(x, y);
}

// Pathfinding helpers. Only the human viewer has fog; the CPU never does.
export function moverVision(unit) {
  return fogOn() && unit.team === viewTeam ? makeVisionTest(unit.team) : null;
}

export function hiddenFrom(seen, mover, other, x, y) {
  return Boolean(seen) && other.team !== mover.team && !seen(x, y);
}

// Same as isUnitHidden, for a unit that may have just died (its last
// known tile is used).
const lastSpot = new WeakMap();

export function canSeeUnit(unit) {
  const seen = currentVision();

  if (!seen || !unit || unit.team === viewTeam) return true;

  const spot = getUnitPosition(unit) ?? lastSpot.get(unit);

  if (!spot) return false;

  lastSpot.set(unit, spot);

  return seen(spot.x, spot.y);
}

// Call when a side's phase STARTS: its Illuminate lights shrink by 1.
export function decayLights(team) {
  for (const row of gameGrid) {
    for (const tile of row) {
      if (tile?.light?.team !== team) continue;

      tile.light.r -= 1;

      if (tile.light.r <= 0) delete tile.light;
    }
  }
}