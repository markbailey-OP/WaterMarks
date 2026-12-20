// ==========================================
// GAME STATISTICS
// ==========================================
// One row per (team, home stronghold, class). Kills, deaths and gold are
// summed over every unit that was that class from that home, so a lord who
// respawns keeps adding to the same row. Whether a home still counts is
// decided when the screen is drawn.

import { getClassTier } from "./exp.js";

const rows = new Map();
const dead = new WeakSet();   // units whose death is already counted

// ==========================================
// KILL POINTS (Juna Fruit rewards)
// ==========================================

export const JUNA_POINTS = 200;

const DRAGON_CLASSES = new Set(["Manakete", "DracoZombie"]);
const points = {};    // team -> kill points earned
const awarded = {};   // team -> fruits already handed out

// Trainee 1, middle tier 2, promoted 3, dragon 5. Lords count double.
// Phantoms give nothing.
export function killValue(victim) {
  const name = victim?.className;

  if (!name || name === "Phantom") return 0;
  if (DRAGON_CLASSES.has(name)) return 5;

  const base = [1, 2, 3][getClassTier(name)] ?? 2;

  return name === "Lord" || name === "GreatLord" ? base * 2 : base;
}

export const getKillPoints = team => points[team] ?? 0;

// The number of kills this unit's row (same team, home and class) has.
export function getUnitStats(unit) {
  const row = unit?.className ? rows.get(keyOf(unit)) : null;

  return { kills: row?.kills ?? 0, deaths: row?.deaths ?? 0 };
}

// Fruits earned but not yet handed over.
export const owedFruit = team =>
  Math.floor(getKillPoints(team) / JUNA_POINTS) - (awarded[team] ?? 0);

export function markFruitGiven(team) {
  awarded[team] = (awarded[team] ?? 0) + 1;
}

function keyOf(unit) {
  const home = unit.home;

  return `${unit.team}|${home ? `${home.x},${home.y}` : "none"}|${unit.className}`;
}

function rowFor(unit) {
  const key = keyOf(unit);
  let row = rows.get(key);

  if (!row) {
    row = {
      team: unit.team,
      home: unit.home ? { x: unit.home.x, y: unit.home.y } : null,
      className: unit.className,
      kills: 0,
      deaths: 0,
      gold: 0,
      level: 1,
      prior: null
    };

    rows.set(key, row);
  }

  // The highest level seen (shown for units with no home to read it from).
  if ((unit.lvl ?? 1) >= row.level) {
    row.level = unit.lvl ?? 1;
    row.prior = unit.priorLevel ?? null;
  }

  return row;
}

export function resetStats() {
  rows.clear();

  for (const key of Object.keys(points)) delete points[key];
  for (const key of Object.keys(awarded)) delete awarded[key];
}

export function getStatsSave() {
  return { rows: [...rows.values()], points: { ...points }, awarded: { ...awarded } };
}

export function setStatsSave(saved) {
  resetStats();

  for (const [team, value] of Object.entries(saved?.points ?? {})) {
    if (Number.isFinite(value)) points[team] = value;
  }

  for (const [team, value] of Object.entries(saved?.awarded ?? {})) {
    if (Number.isFinite(value)) awarded[team] = value;
  }

  for (const row of saved?.rows ?? []) {
    if (!Number.isInteger(row?.team) || typeof row.className !== "string") continue;

    const clean = {
      team: row.team,
      home: row.home && Number.isInteger(row.home.x) && Number.isInteger(row.home.y)
        ? { x: row.home.x, y: row.home.y }
        : null,
      className: row.className,
      kills: Number(row.kills) || 0,
      deaths: Number(row.deaths) || 0,
      gold: Number(row.gold) || 0,
      level: Number(row.level) || 1,
      prior: Number.isFinite(row.prior) ? row.prior : null
    };

    const key =
      `${clean.team}|${clean.home ? `${clean.home.x},${clean.home.y}` : "none"}|${clean.className}`;

    rows.set(key, clean);
  }
}

export const getStatRows = () => [...rows.values()];

// Keeps a row's level up to date between kills and deaths.
export function touchStats(unit) {
  if (unit?.className) rowFor(unit);
}

export function recordKill(killer, victim, gold = 0) {
  if (!killer?.className) return;

  const row = rowFor(killer);

  row.kills++;
  row.gold += Math.max(0, Math.floor(gold));
  if (victim && victim.team !== killer.team) {
    points[killer.team] = (points[killer.team] ?? 0) + killValue(victim);
  }
}

export function recordDeath(unit) {
  if (!unit?.className || dead.has(unit)) return;

  dead.add(unit);
  rowFor(unit).deaths++;
}

// Gold earned some other way (a chest opened by this unit).
export function recordGold(unit, amount) {
  if (!unit?.className || !(amount > 0)) return;

  rowFor(unit).gold += Math.floor(amount);
}

// A promotion moves the old class's row into the new class's row: kills,
// deaths and gold carry over, and the old class starts fresh. Call after the
// unit's class has changed. Later units of the old class from the same home
// get a new row.
export function carryStats(unit, fromClass) {
  if (!unit?.className || !fromClass) return;

  const home = unit.home ? `${unit.home.x},${unit.home.y}` : "none";
  const fromKey = `${unit.team}|${home}|${fromClass}`;
  const from = rows.get(fromKey);
  const to = rowFor(unit);

  if (from && from !== to) {
    to.kills += from.kills;
    to.deaths += from.deaths;
    to.gold += from.gold;
    rows.delete(fromKey);
  }

  to.level = unit.lvl ?? 1;
  to.prior = unit.priorLevel ?? null;
}