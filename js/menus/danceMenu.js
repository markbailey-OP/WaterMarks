import { gameCursor } from "../gameState.js";
import { pushInputContext, popInputContext, NO_INPUT } from "../input.js";
import { setSummonTiles, setAlert } from "../gameArea.js";
import { getDanceTargets, danceFor } from "../abilities.js";
import { awardClassExp } from "../exp.js";
import { getStealExp } from "./stealResolution.js";
import { animateExpAward } from "./levelUpMenu.js";
import { recordUnitProgress } from "../strongholds.js";
import { rollPromotionShop } from "../cpu.js";
import { animMs } from "../settings.js";
import { sleep, showToast } from "../utils.js";

// ==========================================
// STATE
// ==========================================

let inputContext = null;
let dancer = null;
let origin = null;
let onClose = null;
let targets = [];
let index = 0;
let busy = false;

// ==========================================
// INPUT
// ==========================================

// Tapping the map moves the cursor, so always read the cursor's tile.
function currentIndex() {
  const found = targets.findIndex(
    t => t.x === gameCursor.x && t.y === gameCursor.y
  );

  return found === -1 ? index : found;
}

function move(step) {
  if (busy || targets.length === 0) return;

  index = (currentIndex() + step + targets.length) % targets.length;
  gameCursor.moveToTarget(targets[index]);
}

// Same EXP as stealing: 10 + (ally level - dancer level), minimum 1.
async function awardDanceExp(unit, ally) {
  try {
    const startingExp = unit.exp ?? 0;
    const result = awardClassExp(unit, getStealExp(unit, ally));

    recordUnitProgress(unit);
    if (result.levelsGained > 0) rollPromotionShop(unit);

    await animateExpAward(unit, result, startingExp);
  } catch (error) {
    console.error("Dance EXP failed:", error);
  }
}

async function selectOption() {
  if (busy) return;

  const target = targets[currentIndex()];

  if (!target || target.x !== gameCursor.x || target.y !== gameCursor.y) return;

  busy = true;

  const lock = pushInputContext(NO_INPUT);

  try {
    setSummonTiles([]);
    danceFor(target.unit);

    setAlert([{ text: "DANCE", unit: target.unit, color: "#ff9ad5" }]);
    await sleep(animMs(700));
    setAlert(null);

    await awardDanceExp(dancer, target.unit);

    showToast(`${target.unit.name} can act again.`);
    
  } finally {
    popInputContext(lock);
    busy = false;
  }

  close(true);
}

const handlers = {
  up: () => move(-1),
  left: () => move(-1),
  down: () => move(1),
  right: () => move(1),
  select: () => selectOption(),
  back: () => { if (!busy) close(false); }
};

// ==========================================
// OPEN / CLOSE
// ==========================================

// The dancer stands at (x, y). done(true) means someone was inspired
// (the dancer's action is over); done(false) means nothing happened.
export function openDance(unit, x, y, done = null) {
  targets = getDanceTargets(unit, x, y);

  if (targets.length === 0) {
    showToast("Nobody to dance for.");
    done?.(false);
    return false;
  }

  dancer = unit;
  origin = { x, y };
  onClose = done;
  index = 0;

  setSummonTiles(targets);   // highlights the valid allies
  gameCursor.moveToTarget(targets[0]);

  if (inputContext) popInputContext(inputContext);
  inputContext = pushInputContext(handlers);

  return true;
}

function close(danced) {
  if (inputContext) {
    popInputContext(inputContext);
    inputContext = null;
  }

  setSummonTiles([]);

  const callback = onClose;
  const home = origin;

  dancer = null;
  origin = null;
  onClose = null;
  targets = [];

  if (home) gameCursor.moveToTarget(home);

  callback?.(danced);
}