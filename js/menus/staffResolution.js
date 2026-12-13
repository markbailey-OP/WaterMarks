import { gameGrid, getUnitPosition } from "../gameState.js";
import { awardClassExp, awardWeaponExp, getStaffExp } from "../exp.js";
import { consumeWeaponUse, exitBallista } from "../inventory.js";
import { sleep } from "../utils.js";
import {
  BATTLE_TIMING,
  createBattleStatus,
  clearBattleStatus,
  animateHpChange,
  orderTeams
} from "./combatAnimation.js";
import { animateExpAward } from "./levelUpMenu.js";
import {
  getStaffKind,
  getStaffStatus,
  getHealTargets,
  getHealAmount,
  getRepairableItems,
  getStaffHitChance,
  BARRIER_RES,
  ILLUMINATE_RADIUS
} from "./targeting.js";
import { recordUnitProgress } from "../strongholds.js";
import { rollPromotionShop } from "../cpu.js";
import { setAlert } from "../gameArea.js";
import { animMs } from "../settings.js";
import {
  applyStatus,
  cureStatus,
  addTempRes,
  statusAlert
} from "../status.js";
import { openChestAt } from "../chests.js";
import { isDoor, unlockDoor } from "../doors.js";

// Spends a use and awards weapon and class EXP.
async function finishStaffUse(user, staff) {
  const startingExp = user.exp ?? 0;

  const broke = consumeWeaponUse(user, staff);
  awardWeaponExp(user, staff, { weaponBroke: broke });

  const result = awardClassExp(user, getStaffExp(user, staff));

  recordUnitProgress(user);

  if (result.levelsGained > 0) rollPromotionShop(user);

  await animateExpAward(user, result, startingExp);
}

async function flashAlert(alerts, ms = 700) {
  setAlert(alerts);
  await sleep(animMs(ms));
  setAlert(null);
}

// Every unit an area staff reaches from where the user stands.
function areaTargets(user, staff) {
  const spot = getUnitPosition(user);

  return spot
    ? getHealTargets(user, staff, spot.x, spot.y).map(target => target.unit)
    : [];
}

// ==========================================
// EFFECTS
// ==========================================

async function healUnit(user, target, amount) {
  const [teamOne, teamTwo] = orderTeams(user, target);

  createBattleStatus(user, target);
  await sleep(BATTLE_TIMING.beforeFirstStrike);

  if (amount > 0) await animateHpChange(target, amount, teamOne, teamTwo);

  await sleep(BATTLE_TIMING.resultPause);
  clearBattleStatus();
}

// Fortify heals everyone in range; Latona also cures, on the whole map.
async function useAreaHeal(user, staff, latona) {
  for (const target of areaTargets(user, staff)) {
    const amount = latona
      ? target.maxHp - target.hp
      : getHealAmount(user, staff, target);

    if (latona && target.status) {
      cureStatus(target);
      await flashAlert([{ text: "CURED", unit: target, color: "#7fffa0" }], 400);
    }

    if (amount > 0) await healUnit(user, target, amount);
  }
}

// Sleep, Silence, Berserk (one target) and Nightmare (everyone in range).
// Each target rolls its own hit chance.
async function useStatusStaff(user, staff, targets) {
  const status = getStaffStatus(staff);
  const alerts = [];

  await sleep(BATTLE_TIMING.beforeFirstStrike);

  for (const target of targets) {
    if (!target) continue;

    const chance = getStaffHitChance(user, staff, target);

    if (Math.random() * 100 >= chance) {
      alerts.push({ text: "MISS", unit: target, color: "#ffffff" });
    } else if (applyStatus(target, status)) {
      alerts.push({ ...statusAlert(status), unit: target });
    }
  }

  if (alerts.length > 0) await flashAlert(alerts);
}

async function useRestoreStaff(target) {
  cureStatus(target);
  await flashAlert([{ text: "CURED", unit: target, color: "#7fffa0" }]);
}

async function useBarrierStaff(target) {
  addTempRes(target, BARRIER_RES);
  await flashAlert([{ text: `RES +${BARRIER_RES}`, unit: target, color: "#7fd4ff" }]);
}

// Restores one item to full uses: the chosen one, or (for the CPU) the
// one worth the most to repair.
async function useHammerne(target, itemIndex) {
  const items = getRepairableItems(target);
  const chosen = target.inventory?.[itemIndex];

  const value = item =>
    (Number.isFinite(item.worth) ? item.worth : 0) *
    (item.maxUses - item.uses) / item.maxUses;

  const item = items.includes(chosen)
    ? chosen
    : [...items].sort((a, b) => value(b) - value(a))[0];

  if (!item) return;

  item.uses = item.maxUses;
  await flashAlert([{ text: "REPAIRED", unit: target, color: "#ffd27f" }]);
}

// Warp and Rescue: the target appears on the chosen tile.
async function useMoveStaff(target, destination) {
  const from = getUnitPosition(target);
  const tile = destination && gameGrid[destination.y]?.[destination.x];

  if (!from || !tile || tile.unit !== undefined) return;

  if (target.inBallista) exitBallista(target, from.x, from.y);

  gameGrid[from.y][from.x].unit = undefined;
  tile.unit = target;

  await flashAlert([{ text: "WARP", unit: target, color: "#c9a0ff" }], 500);
}

// Lights a tile for the user's team. It shrinks each of the team's phases.
async function useIlluminate(user, position) {
  const tile = position && gameGrid[position.y]?.[position.x];

  if (!tile) return;

  tile.light = { team: user.team, r: ILLUMINATE_RADIUS };
  await flashAlert([{ text: "LIGHT", unit: user, color: "#fff0a0" }], 500);
}

// Opens a chest (items are placed afterwards) or unlocks a door for good.
async function useUnlock(user, position) {
  const tile = position && gameGrid[position.y]?.[position.x];

  if (!tile) return null;

  if (tile.chest) {
    const result = openChestAt(position.x, position.y, user.team);

    await flashAlert([{ text: "OPENED", unit: user, color: "#ffd27f" }], 500);
    return result;
  }

  if (isDoor(tile)) {
    unlockDoor(position.x, position.y);
    await flashAlert([{ text: "UNLOCKED", unit: user, color: "#ffd27f" }], 500);
  }

  return null;
}
// ==========================================
// ENTRY POINT
// ==========================================

// `target` is the unit chosen (null for tile and area staves).
// options: { destination: {x, y} } for Warp / Rescue,
//          { position: {x, y} } for Illuminate and Unlock,
//          { itemIndex } for Hammerne.
// Returns { gold, items } when Unlock opened a chest, else null.
export async function useHealingStaff(user, staff, target, options = {}) {
  let result = null;

  switch (getStaffKind(staff)) {
    case "status":
      await useStatusStaff(user, staff, [target]);
      break;

    case "area-status":
      await useStatusStaff(user, staff, areaTargets(user, staff));
      break;

    case "restore":
      if (target) await useRestoreStaff(target);
      break;

    case "fortify":
      await useAreaHeal(user, staff, false);
      break;

    case "latona":
      await useAreaHeal(user, staff, true);
      break;

    case "barrier":
      if (target) await useBarrierStaff(target);
      break;

    case "hammerne":
      if (target) await useHammerne(target, options.itemIndex);
      break;

    case "warp":
    case "rescue":
      if (target) await useMoveStaff(target, options.destination);
      break;

    case "illuminate":
      await useIlluminate(user, options.position);
      break;

    case "unlock":
      result = await useUnlock(user, options.position);
      break;

    default:
      if (target) await healUnit(user, target, getHealAmount(user, staff, target));
  }

  await finishStaffUse(user, staff);

  return result;
}