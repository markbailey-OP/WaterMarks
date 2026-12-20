import {
  sel,
  side,
  turn,
  TEAM_NAMES,
  endCurrentSide,
  resetUnitsForNewSide,
  updateGoldDisplay
} from "../gameState.js";
import {
  getActiveAttack,
  getPendingMove
} from "./attackState.js";
import {
  tickThrones,
  spawnReinforcements,
  setCpuQueues
} from "../strongholds.js";
import {
  isCpuSide,
  runCpuTurn,
  runBerserkUnits
} from "../cpu.js";
import {
  tickStatuses,
  applyPoison,
  decayTempRes
} from "../status.js";
import { isGameOver } from "../victory.js";
import { setViewTeam, decayLights } from "../fog.js";
import { rollChests } from "../chests.js";
import { deliverJuna } from "../junaReward.js";

// ==========================================
// TURN MANAGEMENT
// ==========================================

export function endTurn() {
  if (isGameOver()) return;

  // Do not end the turn while a unit is selected, a move is
  // waiting for confirmation, or an attack is in progress.
  if (sel.bool || getPendingMove() || getActiveAttack()) return;

  tickThrones(side);          // the side that is ending
  tickStatuses(side);         // its sleep, silence and berserk count down
  resetUnitsForNewSide();
  endCurrentSide();

  // A human side's vision shows while it moves and stays up through the
  // CPU turns that follow, until the next human side starts.
  if (!isCpuSide(side)) setViewTeam(side);

  // CPU forts choose their queue before reinforcements spawn.
  if (isCpuSide(side)) setCpuQueues(side);
  spawnReinforcements(side);  // the side that is starting
  deliverJuna(side);          // fruit that was waiting for room
  rollChests(side);           // chests vanish or appear
  applyPoison(side);          // its poisoned units lose HP
  decayTempRes(side);         // its Pure Water / Barrier bonuses drop by 1
  decayLights(side);          // its Illuminate lights shrink by 1

  document.getElementById("turnCounter").textContent =
    `Turn: ${turn}`;

  document.getElementById("sideCounter").textContent =
    `Side: ${TEAM_NAMES[side]}`;

  updateGoldDisplay();

  // The CPU plays its units, then ends its own turn. On a human side,
  // berserk units act first, then the player takes over.
  if (isCpuSide(side)) {
    runCpuTurn(side).finally(endTurn);
  } else {
    runBerserkUnits(side);
  }
}