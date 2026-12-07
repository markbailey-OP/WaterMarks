import { 
  gameGrid, 
  sel, 
  gameCursor, 
  getUnitPosition 
} from "../gameState.js";
import {
  getPendingMove,
  setPendingMove,
  clearPendingMove
} from "./attackState.js";
import { findPath } from "../pathfinding.js";
import { startMoveAnimation, getWalksEnd } from "../sprites.js";
import { exitBallista } from "../inventory.js";
import { moverVision, hiddenFrom, holdVision } from "../fog.js";
import { setBlockedAlert } from "../gameArea.js";
import { BATTLE_TIMING } from "./combatAnimation.js";

// ==========================================
// PENDING MOVES
// ==========================================
// `path` is { points } from the cursor. Without it the shortest road is used.
// Returns { blocked: true, x, y } if a hidden unit stopped the walk (the
// unit is done and there is no move to undo), otherwise { blocked: false }.
export function requestMove(unit, startX, startY, endX, endY, path = null) {
  const seen = moverVision(unit);   // read before the move changes anything

  let route = path ?? findPath(startX, startY, endX, endY, unit);
  let points = route?.points ?? [];

  // Check every tile on the way. A hidden unit on the next tile stops the walk.
  const stopIndex = seen
    ? points.findIndex(p => {
        const other = gameGrid[p.y]?.[p.x]?.unit;

        return other && other !== unit && hiddenFrom(seen, unit, other, p.x, p.y);
      })
    : -1;

  const blocked = stopIndex !== -1;

  if (blocked) {
    points = points.slice(0, stopIndex);
    route = { ...route, points };
  }

  const stop = points.length > 0
    ? points[points.length - 1]
    : { x: startX, y: startY };

  if (!blocked) {
    setPendingMove({
      unit, startX, startY, endX, endY, wasMoved: unit.hasMoved
    });
  }

  startMoveAnimation(unit, { x: startX, y: startY }, route);

  // Move the unit immediately; the animation only draws the walk.
  gameGrid[startY][startX].unit = undefined;
  gameGrid[stop.y][stop.x].unit = unit;

  unit.selected = false;

  delete unit.moves;
  delete unit.dist;
  delete unit.attackRange;
  delete unit.possibleRange;
  delete unit.staffRange;

  sel.bool = false;
  sel.xCoord = undefined;
  sel.yCoord = undefined;

  gameCursor.route = [];

  if (!blocked) return { blocked: false };

  // The "!" appears once the unit has arrived, and the hidden unit is
  // revealed at that moment, for as long as a damage number is shown.
  unit.hasMoved = true;

  const from = Math.max(performance.now(), getWalksEnd());
  const duration = BATTLE_TIMING.backward + BATTLE_TIMING.resultPause;

  holdVision(unit, startX, startY, from);
  setBlockedAlert(unit, from, from + duration);

  return { blocked: true, x: stop.x, y: stop.y };
}

// Locks the unit's position: its move can no longer be undone, and BACK
// from its menu works like WAIT. It can still attack. A unit that never
// moved gets a "move" to its own tile so the same rule applies.
export function commitMove(unit) {
  const move = getPendingMove();

  if (move?.unit === unit) {
    move.committed = true;
    return;
  }

  const position = getUnitPosition(unit);

  if (!position) return;

  setPendingMove({
    unit,
    startX: position.x,
    startY: position.y,
    endX: position.x,
    endY: position.y,
    wasMoved: unit.hasMoved,
    committed: true
  });

  unit.selected = false;

  delete unit.moves;
  delete unit.dist;
  delete unit.attackRange;
  delete unit.possibleRange;
  delete unit.staffRange;

  sel.bool = false;
  sel.xCoord = undefined;
  sel.yCoord = undefined;

  gameCursor.route = [];
}

// Ends the unit's action where it stands. Callers close their own menu.
export function confirmMove() {
  const move = getPendingMove();

  if (!move) return;

  move.unit.hasMoved = true;

  clearPendingMove();
}

// Undoes the move: the unit goes back to where it started.
// Callers close their own menu.
export function cancelMove() {
  const move = getPendingMove();

  if (!move) return;

  // Leave a ballista entered at the destination before moving back.
  if (move.unit.inBallista) exitBallista(move.unit, move.endX, move.endY);

  gameGrid[move.endY][move.endX].unit = undefined;
  gameGrid[move.startY][move.startX].unit = move.unit;

  move.unit.hasMoved = move.wasMoved;
  move.unit.selected = false;

  clearPendingMove();

  gameCursor.moveToTarget({ x: move.startX, y: move.startY });
  gameCursor.route = [];
}
