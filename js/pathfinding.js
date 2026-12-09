import { gameGrid } from "./gameState.js";
import { hasAbility } from "./abilities.js";
import { 
  Floor, 
  Plain, 
  SnagBridge } 
from "./terrain.js";
import { 
  moverVision, 
  hiddenFrom 
} from "./fog.js";
import { 
  isDoor, 
  canPassDoor, 
  canOpenDoors 
} from "./doors.js";

// Extra movement cost the CPU pays to plan for destroying an obstacle,
// since breaking it takes unit actions.
export const BREAK_COST = 2;

const AFTER_WALL = new Floor();
const AFTER_SNAG = new Plain();
const AFTER_RIVER = new SnagBridge();

const validCost = cost => cost > 0 && Number.isFinite(cost);

function touchesSnag(x, y) {
  return DIRECTIONS.some(
    dir => gameGrid[y + dir.y]?.[x + dir.x]?.name === "Snag"
  );
}

// Cost to enter (x, y), or null. With `breakable`, weak walls, snags and
// rivers beside a snag count as passable at their post-destruction cost
// plus BREAK_COST.
export function getEnterCost(x, y, unit, breakable = false) {
  const tile = gameGrid[y]?.[x];

  if (!tile) return null;
  
  // Doors are open to their owners. CPU route planning lets a unit with a
  // key or a pick count someone else's door as one it can open.
  if (isDoor(tile) && tile.owner !== unit.team) {
    return breakable && canOpenDoors(unit)
      ? getMovementCost(AFTER_WALL, unit.terrFactor) + BREAK_COST
      : null;
  }

  const normal = tile.traversable ? getMovementCost(tile, unit.terrFactor) : 0;
  let best = validCost(normal) ? normal : Infinity;

  if (breakable) {
    const after =
      tile.name === "WeakWall" ? AFTER_WALL :
      tile.name === "Snag" ? AFTER_SNAG :
      tile.name === "River" && touchesSnag(x, y) ? AFTER_RIVER :
      null;

    if (after) {
      best = Math.min(
        best,
        getMovementCost(after, unit.terrFactor) + BREAK_COST
      );
    }
  }

  return Number.isFinite(best) ? best : null;
}

// ==========================================
// MOVEMENT COST
// ==========================================

export function getMovementCost(tile, terrFactor) {
  const costs = tile.moveCost;

  // Use the cost for this unit's terrain movement factor.
  if (
    costs &&
    costs[terrFactor] !== undefined
  ) {
    return costs[terrFactor];
  }

  // Otherwise, use the foot cost if available.
  if (costs && costs.foot !== undefined) {
    return costs.foot;
  }

  // Backwards-compatible fallback to the existing terrain property.
  return tile.moveWeight;
}

// ==========================================
// PRIORITY QUEUE
// ==========================================

// Binary min-heap. Ties are broken by insertion order so that
// equal-cost routes are chosen predictably.
class MinHeap {
  constructor() {
    this.items = [];
    this.counter = 0;
  }

  get size() {
    return this.items.length;
  }

  less(a, b) {
    return a.f < b.f || (a.f === b.f && a.seq < b.seq);
  }

  push(node) {
    node.seq = this.counter++;

    const items = this.items;
    items.push(node);

    let i = items.length - 1;

    while (i > 0) {
      const parent = (i - 1) >> 1;

      if (!this.less(items[i], items[parent])) break;

      [items[i], items[parent]] = [items[parent], items[i]];
      i = parent;
    }
  }

  pop() {
    const items = this.items;
    const top = items[0];
    const last = items.pop();

    if (items.length > 0) {
      items[0] = last;

      let i = 0;

      while (true) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;

        if (left < items.length && this.less(items[left], items[smallest])) {
          smallest = left;
        }

        if (right < items.length && this.less(items[right], items[smallest])) {
          smallest = right;
        }

        if (smallest === i) break;

        [items[i], items[smallest]] = [items[smallest], items[i]];
        i = smallest;
      }
    }

    return top;
  }
}

const DIRECTIONS = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 }
];

const key = (x, y) => `${x},${y}`;

// Cost for a unit to enter a tile, or null if it cannot. An enemy blocks
// the way only if the mover can see it: units hidden in the fog count as
// open ground, so the road never bends around something you can't see.
export function getStepCost(tile, unit, x = -1, y = -1, seen = null) {
  if (!tile.traversable) return null;
  if (isDoor(tile) && !canPassDoor(x, y, unit)) return null;

  if (
    tile.unit !== undefined &&
    tile.unit.team !== unit.team &&
    !hasAbility(unit, "pass") &&
    !hiddenFrom(seen, unit, tile.unit, x, y)
  ) {
    return null;
  }

  const cost = getMovementCost(tile, unit.terrFactor);

  if (cost <= 0 || !Number.isFinite(cost)) return null;

  return cost;
}

// Empty, or held by a unit the mover can't see (it finds out when it walks).
function canStopOn(tile, unit, x, y, seen) {
  return tile.unit === undefined || hiddenFrom(seen, unit, tile.unit, x, y);
}

function isInsideMap(x, y) {
  return (
    y >= 0 &&
    y < gameGrid.length &&
    x >= 0 &&
    x < gameGrid[y].length
  );
}

// ==========================================
// REACHABLE TILES (one flood fill)
// ==========================================

// Every empty tile the unit can stop on, with its movement cost.
// This replaces running a separate path search per tile.
export function getReachableTiles(startX, startY, unit) {
  const seen = moverVision(unit);
  const open = new MinHeap();
  const best = new Map([[key(startX, startY), 0]]);
  const settled = new Set();
  const reachable = [];

  open.push({ x: startX, y: startY, f: 0 });

  while (open.size > 0) {
    const current = open.pop();
    const currentKey = key(current.x, current.y);

    if (settled.has(currentKey)) continue;
    settled.add(currentKey);

    // The unit may stop on any empty tile except where it started.
    const isStart = current.x === startX && current.y === startY;

    if (
      !isStart &&
      canStopOn(gameGrid[current.y][current.x], unit, current.x, current.y, seen)
    ) {
      reachable.push({ x: current.x, y: current.y, cost: current.f });
    }

    for (const dir of DIRECTIONS) {
      const nx = current.x + dir.x;
      const ny = current.y + dir.y;

      if (!isInsideMap(nx, ny)) continue;

      const neighborKey = key(nx, ny);

      if (settled.has(neighborKey)) continue;

      const cost = getStepCost(gameGrid[ny][nx], unit, nx, ny, seen);

      if (cost === null) continue;

      const total = current.f + cost;

      if (total > unit.move) continue;

      if (!best.has(neighborKey) || total < best.get(neighborKey)) {
        best.set(neighborKey, total);
        open.push({ x: nx, y: ny, f: total });
      }
    }
  }

  return reachable;
}

// ==========================================
// SINGLE PATH (A*)
// ==========================================

export function findPath(startX, startY, endX, endY, unit) {
  // Early exit if destination is occupied by another unit (cannot stop there)
  const seen = moverVision(unit);
  const endTile = gameGrid[endY]?.[endX];

  if (
    endTile?.unit !== undefined &&
    !(startX === endX && startY === endY) &&
    !canStopOn(endTile, unit, endX, endY, seen)
  ) {
    return null;
  }

  const open = new MinHeap();

  const cameFrom = new Map();
  const gScore = new Map([[key(startX, startY), 0]]);
  const closed = new Set();

  open.push({
    x: startX,
    y: startY,
    g: 0,
    f: Math.abs(endX - startX) + Math.abs(endY - startY)
  });

  while (open.size > 0) {
    const current = open.pop();
    const currentKey = key(current.x, current.y);

    if (closed.has(currentKey)) continue;
    closed.add(currentKey);

    // Destination reached: reconstruct the path.
    if (current.x === endX && current.y === endY) {
      const points = [];
      let k = currentKey;

      while (cameFrom.has(k)) {
        const [x, y] = k.split(",").map(Number);
        points.unshift({ x, y });
        k = cameFrom.get(k);
      }

      return {
        points,
        cost: current.g
      };
    }

    for (const dir of DIRECTIONS) {
      const nx = current.x + dir.x;
      const ny = current.y + dir.y;

      if (!isInsideMap(nx, ny)) continue;

      const tile = gameGrid[ny][nx];

      // A unit cannot end its move on an occupied tile.
      if (nx === endX && ny === endY && !canStopOn(tile, unit, nx, ny, seen)) {
        continue;
      }

      const cost = getStepCost(tile, unit, nx, ny, seen);

      if (cost === null) continue;

      const neighborKey = key(nx, ny);

      if (closed.has(neighborKey)) continue;

      const tentativeG = current.g + cost;

      if (
        !gScore.has(neighborKey) ||
        tentativeG < gScore.get(neighborKey)
      ) {
        cameFrom.set(neighborKey, currentKey);
        gScore.set(neighborKey, tentativeG);

        const h =
          Math.abs(endX - nx) +
          Math.abs(endY - ny);

        open.push({
          x: nx,
          y: ny,
          g: tentativeG,
          f: tentativeG + h
        });
      }
    }
  }

  return null;
}

function canEnter(tile, unit) {
  if (!tile.traversable) return false;

  const cost = getMovementCost(tile, unit.terrFactor);

  return cost > 0 && Number.isFinite(cost);
}

// Movement cost from every tile to (targetX, targetY) for this unit's
// terrain type. Units are ignored. Tiles that can't reach it are missing.
export function getDistanceMap(unit, targetX, targetY, breakable = false) {
  const dist = new Map();

  if (
    !isInsideMap(targetX, targetY) ||
    getEnterCost(targetX, targetY, unit, breakable) === null
  ) {
    return dist;
  }

  const open = new MinHeap();
  const settled = new Set();

  dist.set(key(targetX, targetY), 0);
  open.push({ x: targetX, y: targetY, f: 0 });

  while (open.size > 0) {
    const current = open.pop();
    const currentKey = key(current.x, current.y);

    if (settled.has(currentKey)) continue;
    settled.add(currentKey);

    // Stepping from a neighbor onto this tile costs this tile's price.
    const enterCost = getEnterCost(current.x, current.y, unit, breakable);

    for (const dir of DIRECTIONS) {
      const nx = current.x + dir.x;
      const ny = current.y + dir.y;

      if (!isInsideMap(nx, ny)) continue;
      if (getEnterCost(nx, ny, unit, breakable) === null) continue;

      const neighborKey = key(nx, ny);

      if (settled.has(neighborKey)) continue;

      const total = current.f + enterCost;

      if (!dist.has(neighborKey) || total < dist.get(neighborKey)) {
        dist.set(neighborKey, total);
        open.push({ x: nx, y: ny, f: total });
      }
    }
  }

  return dist;
}

// ==========================================
// PATH THAT FOLLOWS THE CURSOR
// ==========================================

// `guide` is the tiles the cursor visited (start first, destination last).
// 1. If that walk is legal and affordable, it is the path, exactly.
// 2. Otherwise the cheapest-enough path that hugs the guide: each tile is
//    penalised by its distance from the nearest guide tile, so the result
//    shares as many tiles with the guide as it can within the move budget.
// Returns { points, cost } (start excluded), or null if the destination
// can't be reached with this unit's movement.
export function resolvePath(unit, startX, startY, guide, endX, endY, preview = false) {
  const seen = moverVision(unit);
  const endTile = gameGrid[endY]?.[endX];

  if (!endTile) return null;

  const atStart = startX === endX && startY === endY;

  // Preview (the arrow) may end on an occupied tile. Real moves may not.
  if (!preview && !atStart && !canStopOn(endTile, unit, endX, endY, seen)) {
    return null;
  }

  // Step cost, ignoring whoever stands on the destination in preview mode.
  const stepCost = (x, y) => {
    const tile = gameGrid[y][x];
    const isEnd = preview && x === endX && y === endY;

    return getStepCost(isEnd ? { ...tile, unit: undefined } : tile, unit, x, y, seen);
  };

  const input = guide.map(({ x, y }) => ({ x, y }));

  if (input.length === 0 || input[0].x !== startX || input[0].y !== startY) {
    input.unshift({ x: startX, y: startY });
  }

  const last = input[input.length - 1];

  if (last.x !== endX || last.y !== endY) input.push({ x: endX, y: endY });

  // Case 1: the cursor's own walk.
  let exact = true;
  let walked = 0;

  for (let i = 1; i < input.length; i++) {
    const a = input[i - 1];
    const b = input[i];
    const adjacent = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
    const step = adjacent && isInsideMap(b.x, b.y)
      ? stepCost(b.x, b.y)
      : null;

    if (step === null) {
      exact = false;
      break;
    }

    walked += step;
  }

  if (exact && walked <= unit.move) {
    return { points: input.slice(1), cost: walked };
  }

  // Case 2: closest legal path within the budget. Layer c holds the best
  // state for each tile reached at exactly c movement.
  const budget = Math.max(0, Math.floor(unit.move));
  const layers = Array.from({ length: budget + 1 }, () => new Map());
  const penalties = new Map();

  const penalty = (x, y) => {
    const k = key(x, y);

    if (!penalties.has(k)) {
      penalties.set(
        k,
        Math.min(...input.map(p => Math.abs(p.x - x) + Math.abs(p.y - y)))
      );
    }

    return penalties.get(k);
  };

  layers[0].set(key(startX, startY), { x: startX, y: startY, pen: 0, prev: null });

  for (let c = 0; c <= budget; c++) {
    for (const node of layers[c].values()) {
      for (const dir of DIRECTIONS) {
        const nx = node.x + dir.x;
        const ny = node.y + dir.y;

        if (!isInsideMap(nx, ny)) continue;

        const step = stepCost(nx, ny);

        if (step === null) continue;

        const next = c + step;

        if (next > budget) continue;

        const pen = node.pen + penalty(nx, ny);
        const k = key(nx, ny);
        const old = layers[next].get(k);

        if (!old || pen < old.pen) {
          layers[next].set(k, { x: nx, y: ny, pen, prev: node });
        }
      }
    }
  }

  let best = null;
  let bestCost = 0;

  for (let c = 0; c <= budget; c++) {
    const node = layers[c].get(key(endX, endY));

    if (node && (!best || node.pen < best.pen)) {
      best = node;
      bestCost = c;
    }
  }

  if (!best) return null;

  const points = [];

  for (let node = best; node.prev; node = node.prev) {
    points.unshift({ x: node.x, y: node.y });
  }

  return { points, cost: bestCost };
}
