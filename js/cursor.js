import {
  gameGrid,
  sel,
  side,
  attackTargets,
  setSelectedAttackTarget,
  getUnitPosition
} from "./gameState.js";
import {
  findPath,
  getMovementCost,
  getReachableTiles,
  resolvePath
} from "./pathfinding.js";
import {
  getAttackTiles,
  getStaffTiles
} from "./menus/targeting.js";
import {
  chooseAttackTarget,
  cancelAttack
} from "./menus/attackMenu.js";
import {
  staffTargets,
  setSelectedStaffTarget,
  cycleStaffTarget,
  isChoosingStaffTarget
} from "./menus/staffState.js";
import {
  confirmTarget,
  cancelTargeting
} from "./menus/staffMenu.js";
import { TILE_SIZE } from "./map.js";
import { openUnitMenu } from "./menus/unitMenu.js";
import { getOrderedUnits } from "./menus/unitsList.js";
import { openUnitDetails } from "./menus/unitDetails.js";
import { openContextMenu } from "./menus/contextMenu.js";
import { requestMove } from "./menus/movementMenu.js";
import { getActiveAttack } from "./menus/attackState.js";
import { isImmobile } from "./status.js";
import { canManageFort } from "./strongholds.js";
import { isUnitHidden } from "./fog.js";

export class Cursor {
  constructor(x, y) {
    // Keep the starting position inside the map.
    const maxY = Math.max(0, gameGrid.length - 1);
    const safeY = Math.max(0, Math.min(y, maxY));

    const maxX = Math.max(0, (gameGrid[safeY]?.length ?? 1) - 1);
    const safeX = Math.max(0, Math.min(x, maxX));

    this.x = safeX;
    this.y = safeY;

    this.pixlX = this.x * TILE_SIZE;
    this.pixlY = this.y * TILE_SIZE;

    this.color = "#008800";
    this.route = [];

    // A unit on your own fort that can't act, selected by the first press.
    this.marked = null;

    // Cached preview path, recomputed only when the cursor moves.
    this.pathCache = null;
  }

  // ==========================================
  // ATTACK TARGET SELECTION
  // ==========================================

  isChoosingAttackTarget() {
    const attack = getActiveAttack();

    return attack?.choosingTarget === true;
  }

  moveToTarget(target) {
    if (!target) return;

    this.x = target.x;
    this.y = target.y;

    this.pixlX = this.x * TILE_SIZE;
    this.pixlY = this.y * TILE_SIZE;

    this.route = [];
  }

  cycleAttackTarget(direction) {
    if (attackTargets.length === 0) return;

    const currentIndex =
      attackTargets.findIndex(
        target =>
          target.x === this.x &&
          target.y === this.y
      );

    const forward =
      direction === "right" || direction === "down";

    const backward =
      direction === "left" || direction === "up";

    if (!forward && !backward) return;

    const step = forward ? 1 : -1;

    const startingIndex =
      currentIndex === -1 ? 0 : currentIndex;

    const nextIndex =
      (startingIndex + step + attackTargets.length) %
      attackTargets.length;

    const target = attackTargets[nextIndex];

    setSelectedAttackTarget(target);
    this.moveToTarget(target);
  }

  // ==========================================
  // STAFF TARGET SELECTION
  // ==========================================

  isChoosingStaffTarget() {
    return isChoosingStaffTarget();
  }

  cycleStaffTarget(direction) {
    if (staffTargets.length === 0) return;

    const forward =
      direction === "right" || direction === "down";

    const backward =
      direction === "left" || direction === "up";

    if (!forward && !backward) return;

    const step = forward ? 1 : -1;
    const target = cycleStaffTarget(step);

    if (target) {
      this.moveToTarget(target);
    }
  }

  // ==========================================
  // DRAW CURSOR
  // ==========================================

  update(time, ctx) {
    this.color = time < 40 ? "#ff0000" : "#008800";

    ctx.strokeStyle = this.color;
    ctx.lineWidth = 3;

    ctx.strokeRect(
      this.pixlX,
      this.pixlY,
      TILE_SIZE,
      TILE_SIZE
    );

    if (this.marked?.x === this.x && this.marked?.y === this.y) {
      ctx.strokeStyle = "cyan";
      ctx.lineWidth = 2;
      ctx.strokeRect(
        this.pixlX + 5, this.pixlY + 5, TILE_SIZE - 10, TILE_SIZE - 10
      );
    } else {
      this.marked = null;
    }

    // No dashed move path while choosing an attack or staff target.
    if (
      sel.bool &&
      staffTargets.length === 0 &&
      !this.isChoosingAttackTarget() &&
      !this.isChoosingStaffTarget()
    ) {
      this.createPath(ctx);
    }
  }

  // ==========================================
  // MOVEMENT
  // ==========================================

  move(direction) {
    // Directional buttons cycle through targets during attacks or staves.
    if (this.isChoosingAttackTarget()) {
      this.cycleAttackTarget(direction);
      return;
    }

    if (this.isChoosingStaffTarget()) {
      this.cycleStaffTarget(direction);
      return;
    }

    // Keep normal menu restrictions.
    if (
      document.getElementById("attackMenu")?.style.display === "block" ||
      document.getElementById("unitMenu")?.style.display === "block"
    ) {
      return;
    }

    const oldX = this.x;
    const oldY = this.y;

    let newX = this.x;
    let newY = this.y;

    if (direction === "up") newY--;
    if (direction === "down") newY++;
    if (direction === "left") newX--;
    if (direction === "right") newX++;

    // Check the destination row and column.
    if (
      newY < 0 ||
      newY >= gameGrid.length ||
      newX < 0 ||
      newX >= (gameGrid[newY]?.length ?? 0)
    ) {
      return;
    }

    this.x = newX;
    this.y = newY;

    this.pixlX = this.x * TILE_SIZE;
    this.pixlY = this.y * TILE_SIZE;

    if (sel.bool && (this.x !== oldX || this.y !== oldY)) {
      const index = this.route.findIndex(
        p => p.x === this.x && p.y === this.y
      );

      if (index !== -1) {
        this.route = this.route.slice(0, index);
      } else {
        this.route.push({ x: oldX, y: oldY });
      }
      
      const mover = gameGrid[sel.yCoord]?.[sel.xCoord]?.unit;

      if (mover) this.syncRoute(mover);
    }
  }
  
  // LT: jump to the next unit on the current side that can still act, in
  // the order the UNITS panel is sorted. step is 1 (next) or -1 (previous).
  jumpToUnit(step) {
    if (
      sel.bool ||
      this.isChoosingAttackTarget() ||
      this.isChoosingStaffTarget() ||
      document.getElementById("attackMenu")?.style.display === "block" ||
      document.getElementById("unitMenu")?.style.display === "block"
    ) {
      return;
    }

    const ordered = getOrderedUnits(side);
    const count = ordered.length;

    if (count === 0) return;

    const here = ordered.findIndex(
      entry => entry.x === this.x && entry.y === this.y
    );

    // With no unit under the cursor, start just before the first entry
    // (or just after the last when going backwards).
    const start = here === -1 ? (step > 0 ? -1 : 0) : here;

    for (let i = 1; i <= count; i++) {
      const entry = ordered[(((start + step * i) % count) + count) % count];

      if (!entry.unit.hasMoved && !isImmobile(entry.unit)) {
        this.moveToTarget(entry);
        return;
      }
    }
  }
  
    // RT: open the details panel for the unit under the cursor (yours or an
  // enemy's). Ignored while a unit is selected or a menu is open.
  inspectUnit() {
    if (
      sel.bool ||
      this.isChoosingAttackTarget() ||
      this.isChoosingStaffTarget() ||
      document.getElementById("attackMenu")?.style.display === "block" ||
      document.getElementById("unitMenu")?.style.display === "block"
    ) {
      return;
    }

    const unit = gameGrid[this.y]?.[this.x]?.unit;

    if (!unit || isUnitHidden(unit, this.x, this.y)) return;

    openUnitDetails(unit);
  }

  // ==========================================
  // SELECT
  // ==========================================

  select() {

    // Confirm the target at the cursor's current location.
    if (this.isChoosingAttackTarget()) {
      const target = attackTargets.find(
        target =>
          target.x === this.x &&
          target.y === this.y
      );

      if (!target) return;

      setSelectedAttackTarget(target);
      chooseAttackTarget(target);

      return;
    }

    if (this.isChoosingStaffTarget()) {
      const target = staffTargets.find(
        target =>
          target.x === this.x &&
          target.y === this.y
      );

      if (!target) return;

      setSelectedStaffTarget(target);
      confirmTarget();

      return;
    }

    let unit = gameGrid[this.y]?.[this.x]?.unit;

    if (unit && isUnitHidden(unit, this.x, this.y)) unit = undefined;

    if (!sel.bool) {
      // Empty tiles open the context menu.
      if (unit === undefined) {
        openContextMenu();
        return;
      }

      // Friendly units that have not moved retain
      // their normal movement behavior.
            if (unit.team === this.getCurrentSide() 
              && !unit.hasMoved 
              && !isImmobile(unit)) {
        unit.selected = true;

        sel.bool = true;
        sel.xCoord = this.x;
        sel.yCoord = this.y;

        this.getMoves(unit);
        return;
      }

      // Enemies and friendly units that have already moved. On your own
      // fort the first press selects and the second opens the options.
      if (
        canManageFort(gameGrid[this.y][this.x], side) &&
        this.marked?.unit !== unit
      ) {
        this.marked = { x: this.x, y: this.y, unit };
        return;
      }

      this.marked = null;
      openContextMenu(unit);
      return;
    }

    const startX = sel.xCoord;
    const startY = sel.yCoord;

    const selectedUnit = gameGrid[startY]?.[startX]?.unit;

    if (selectedUnit === undefined) {
      this.back();
      return;
    }

    if (this.x === startX && this.y === startY) {
      openUnitMenu(selectedUnit);
      return;
    }

    if (unit !== undefined) return;

    const validMove = selectedUnit.moves?.some(
      p => p.x === this.x && p.y === this.y
    );

    if (!validMove) return;

    const points = this.getPathPoints(selectedUnit);
    const end = points[points.length - 1];
    const path = end && end.x === this.x && end.y === this.y ? { points } : null;

    const result = requestMove(selectedUnit, startX, startY, this.x, this.y, path);

    // Ran into a hidden unit: the action is over, no menu.
    if (result?.blocked) {
      this.moveToTarget(result);
      return;
    }

    openUnitMenu(selectedUnit);
  }

  // ==========================================
  // CURRENT SIDE
  // ==========================================

  getCurrentSide() {
    return side;
  }

  // ==========================================
  // MOVEMENT RANGE
  // ==========================================

  getMoves(unit) {
  // One flood fill finds every tile the unit can reach.
  unit.moves = getReachableTiles(sel.xCoord, sel.yCoord, unit);

  // Units with 0 move (e.g. crewing a ballista) still treat their tile
  // as a valid "stand" position so it highlights blue and attack range
  // is computed from here.
  if (
    (unit.move ?? 0) <= 0 ||
    unit.inBallista
  ) {
    const here = { x: sel.xCoord, y: sel.yCoord, cost: 0 };
    if (!unit.moves.some(t => t.x === here.x && t.y === here.y)) {
      unit.moves = [here, ...unit.moves];
    }
  }

  this.pathCache = null;

  unit.attackRange = getAttackRange(unit);
  unit.possibleRange = getPossibleRange(unit);

  // Staff range uses the same possible movement positions
  // as attack range, including the unit's current position.
  const origins = [...unit.moves];

  const position = getUnitPosition(unit);

  if (position) origins.push(position);

  unit.staffRange = getStaffTiles(unit, origins);
}

  // ==========================================
  // BACK
  // ==========================================

  back() {
    // Back cancels an attack during target selection.
    if (this.isChoosingAttackTarget()) {
      cancelAttack();
      return;
    }

    if (this.isChoosingStaffTarget()) {
      cancelTargeting();
      return;
    }

    this.marked = null;

    if (!sel.bool) return;

    const unit = gameGrid[sel.yCoord]?.[sel.xCoord]?.unit;

    if (unit) unit.selected = false;

    delete unit?.moves;
    delete unit?.dist;
    delete unit?.attackRange;
    delete unit?.possibleRange;
    delete unit?.staffRange;

    sel.bool = false;
    sel.xCoord = undefined;
    sel.yCoord = undefined;

    this.route = [];
    this.pathCache = null;
  }

  // ==========================================
  // PATH DRAWING
  // ==========================================

  // If the cursor's route is legal, it stays. If not (too long, blocked, or
  // the cursor was tapped somewhere), the closest legal path replaces it, and
  // that path is the route for every later cursor move.
  syncRoute(unit) {
    if (!sel.bool || !unit) return null;

    const guide = [...this.route, { x: this.x, y: this.y }];
    const result = resolvePath(
      unit, sel.xCoord, sel.yCoord, guide, this.x, this.y, true
    );

    if (!result) return null;

    this.route = [{ x: sel.xCoord, y: sel.yCoord }, ...result.points].slice(0, -1);

    return result;
  }

  // The path the unit will walk to the cursor. Cached until the cursor or
  // its route changes.
  getPathPoints(unit) {
    const keyNow = () =>
      `${sel.xCoord},${sel.yCoord},${this.x},${this.y}|` +
      this.route.map(p => `${p.x}.${p.y}`).join(">");

    if (this.pathCache?.key === keyNow()) return this.pathCache.points;

    let points = [];
    const resolved = this.syncRoute(unit);

    if (resolved) {
      points = resolved.points;
    } else {
      // Out of reach: show how far the shortest road gets.
      const path = findPath(sel.xCoord, sel.yCoord, this.x, this.y, unit);

      if (path) {
        let totalCost = 0;

        for (const point of path.points) {
          const tile = gameGrid[point.y]?.[point.x];

          if (!tile) break;

          const cost = getMovementCost(tile, unit.terrFactor);

          if (cost <= 0 || !Number.isFinite(cost)) break;
          if (totalCost + cost > unit.move) break;

          totalCost += cost;
          points.push(point);
        }
      }
    }

    this.pathCache = { key: keyNow(), points };

    return points;
  }

    createPath(ctx) {
    const unit = gameGrid[sel.yCoord]?.[sel.xCoord]?.unit;

    if (!unit) return;

    const points = this.getPathPoints(unit);

    if (points.length === 0) return;

    // Arrow dimensions in world pixels (a tile is 40). Centred on the
    // tile, so 30 / 14 leave an even 5 px / 13 px margin on each side.
    const HEAD_W = 30;     // across the arrowhead
    const HEAD_L = 20;     // from the base to the tip
    const TAIL_W = 14;     // tail thickness
    const OUTLINE = 2;     // dark border on every edge

    const half = TILE_SIZE / 2;

    // Tile centres from the unit to the cursor.
    const pts = [
      { x: sel.xCoord * TILE_SIZE + half, y: sel.yCoord * TILE_SIZE + half },
      ...points.map(p => ({
        x: p.x * TILE_SIZE + half,
        y: p.y * TILE_SIZE + half
      }))
    ];

    const last = pts[pts.length - 1];
    const prev = pts[pts.length - 2];

    // Unit direction of the final step (paths only move along axes).
    const dx = Math.sign(last.x - prev.x);
    const dy = Math.sign(last.y - prev.y);

    // The head is centred on the final tile: base HEAD_L/2 behind the
    // tile centre, tip HEAD_L/2 ahead of it.
    const base = { x: last.x - dx * HEAD_L / 2, y: last.y - dy * HEAD_L / 2 };
    const tip = { x: last.x + dx * HEAD_L / 2, y: last.y + dy * HEAD_L / 2 };

    // Perpendicular, for the head's two back corners.
    const px = -dy;
    const py = dx;

    const left = { x: base.x + px * HEAD_W / 2, y: base.y + py * HEAD_W / 2 };
    const right = { x: base.x - px * HEAD_W / 2, y: base.y - py * HEAD_W / 2 };

    // The tail follows the path and stops at the head's base.
    const tail = [...pts.slice(0, -1), base];

    const tracePath = () => {
      ctx.beginPath();
      ctx.moveTo(tail[0].x, tail[0].y);
      for (let i = 1; i < tail.length; i++) ctx.lineTo(tail[i].x, tail[i].y);
    };

    const traceHead = () => {
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.lineTo(right.x, right.y);
      ctx.closePath();
    };

    ctx.save();
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
    ctx.miterLimit = 4;

    // Pass 1: dark outline (drawn first, so the fill sits on top).
    ctx.strokeStyle = "#0a2a5e";
    ctx.fillStyle = "#0a2a5e";

    tracePath();
    ctx.lineWidth = TAIL_W + OUTLINE * 2;
    ctx.stroke();

    traceHead();
    ctx.lineWidth = OUTLINE * 2;
    ctx.fill();
    ctx.stroke();

    // Pass 2: the arrow itself.
    ctx.strokeStyle = "#4fc3ff";
    ctx.fillStyle = "#4fc3ff";

    tracePath();
    ctx.lineWidth = TAIL_W;
    ctx.stroke();

    traceHead();
    ctx.fill();

    ctx.restore();
  }
}

// ==========================================
// ATTACK RANGE
// ==========================================

export function getAttackRange(unit) {
  const origins = [...(unit.moves ?? [])];

  const position = getUnitPosition(unit);

  if (position) origins.push(position);

  return getAttackTiles(unit, origins);
}

export function getPossibleRange(unit) {
  const tiles = new Map();

  for (const tile of unit.moves ?? []) {
    tiles.set(`${tile.x},${tile.y}`, tile);
  }

  for (const tile of getAttackRange(unit)) {
    tiles.set(`${tile.x},${tile.y}`, tile);
  }

  return [...tiles.values()];
}
