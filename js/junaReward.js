import { 
  gameGrid, 
  addGold 
} from "./gameState.js";
import { 
  MAX_INVENTORY, 
  addItem, 
  consumeWeaponUse 
} from "./inventory.js";
import * as Items from "./items/index.js";
import { 
  owedFruit, 
  markFruitGiven, 
  recordGold 
} from "./stats.js";
import { showToast } from "./utils.js";

const isLord = unit =>
  unit?.className === "Lord" || unit?.className === "GreatLord";

function livingLords(team) {
  const list = [];

  for (const row of gameGrid) {
    for (const tile of row) {
      if (tile?.unit && tile.unit.team === team && isLord(tile.unit)) {
        list.push(tile.unit);
      }
    }
  }

  return list;
}

// Gives one owed fruit to this unit if there is room. Returns true if given.
export function giveJunaTo(unit) {
  if (!unit || owedFruit(unit.team) <= 0) return false;
  if ((unit.inventory?.length ?? 0) >= MAX_INVENTORY) return false;

  addItem(unit, new Items.JunaFruit());
  markFruitGiven(unit.team);
  showToast(`${unit.name} received a Juna Fruit.`, 2800);

  return true;
}

// Hands every owed fruit to a living lord with room. Whatever can't be
// delivered stays owed: the next lord to spawn gets it, or a later phase.
export function deliverJuna(team) {
  for (const lord of livingLords(team)) {
    while (owedFruit(team) > 0 && giveJunaTo(lord)) {
      // keep going until the owed fruit runs out or the lord is full
    }
  }
}

export const JUNA_DISCARD_GOLD = 10000;

// A fruit that can't be placed (the dragon is already on a fort) is worth
// gold instead. Removes it and pays the unit's team.
export function discardJuna(unit, item) {
  if (!unit || !item || item.name !== "Juna Fruit") return false;

  consumeWeaponUse(unit, item);
  addGold(unit.team, JUNA_DISCARD_GOLD);
  recordGold(unit, JUNA_DISCARD_GOLD); 
  showToast(`Juna Fruit discarded: +${JUNA_DISCARD_GOLD}G.`, 2800);

  return true;
}