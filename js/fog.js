import { 
  gameGrid, 
  rules, 
  getUnitPosition 
} from "./gameState.js";

// ==========================================
// FOG OF WAR
// ==========================================

export const SCOUT_CLASSES = new Set(["Thief", "Rogue", "Assassin"]);
export const SCOUT_BONUS = 6;

// Whose vision the screen shows. Always a human team: the human side
// that is moving, or the human side that moved last while the CPU plays.
let viewTeam = null;

export const getViewTeam = () => viewTeam;
export const setViewTeam = team => { viewTeam = team; };
export const fogOn = () => rules.fog === true;

// Tiles a unit sees: its move stat (+6 for scouts). A unit manning a
// ballista has move 0, so use the move it will get back.
export function getVision(unit) {
  const move = unit.inBallista
    ? (unit._ballistaSavedMove ?? unit.move)
    : unit.move;

  return (move ?? 0) + (SCOUT_CLASSES.has(unit.className) ? SCOUT_BONUS : 0);
}

// Returns (x, y) => true if that tile is within a unit of `team`'s vision.
// Sources are gathered once, so use it for loops.
export function makeVisionTest(team) {
  const sources = [];

  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      const unit = gameGrid[y][x]?.unit;

      if (unit && unit.team === team && unit.hp > 0) {
        sources.push({ x, y, r: getVision(unit) });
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

// Same, for a unit that may have just died (its last known tile is used).
const lastSpot = new WeakMap();

export function canSeeUnit(unit) {
  const seen = currentVision();

  if (!seen || !unit || unit.team === viewTeam) return true;

  const spot = getUnitPosition(unit) ?? lastSpot.get(unit);

  if (!spot) return false;

  lastSpot.set(unit, spot);

  return seen(spot.x, spot.y);
}