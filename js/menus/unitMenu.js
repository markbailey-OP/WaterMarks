import {
  gameCursor,
  sel,
  side,
  getUnitPosition,
  addGold
} from "../gameState.js";
import { isImmobile } from "../status.js";
import {
  equipItem,
  consumeWeaponUse,
  enterBallista,
  exitBallista,
  isBallista
} from "../inventory.js";
import { escapeHtml, showToast } from "../utils.js";
import { JUNA_DISCARD_GOLD, discardJuna } from "../junaReward.js";
import { beginAttack } from "./attackMenu.js";
import { cancelMove, commitMove } from "./movementMenu.js";
import {
  getActionIds,
  ACTION_LABELS,
  finishUnitAction
} from "./actions.js";
import { openTrade } from "./tradeMenu.js";
import { openSummon } from "./summonMenu.js";
import { openSteal } from "./stealMenu.js";
import { openStaffMenu } from "./staffMenu.js";
import { openFortMenu } from "./contextMenu.js";
import {
  captureTile,
  promoteUnit,
  unlockUnit,
  isLord,
  destroyCave
} from "../strongholds.js";
import {
  openShop,
  beginBracePlacement,
  canPlaceUnit
} from "./shopMenu.js";
import {
  getPendingMove,
  getInspectedUnit,
  setInspectedUnit,
  getInspectedItemIndex,
  setInspectedItemIndex
} from "./attackState.js";
import {
  isHealingItem,
  canUseHealingItem,
  isBraceItem,
  isCureItem,
  isResItem,
  canUseItemEffect,
  useItemEffect,
  getBraceUnit
} from "./itemResolution.js";
import {
  pushInputContext,
  popInputContext,
  NO_INPUT
} from "../input.js";
import {
  promotionLayoutHtml,
  syncPromotionPreview
} from "./promotionPreview.js";
import { getPromotionOptions } from "../promotion.js";
import {
  isWeapon,
  canUseWeapon,
  getCombatStats
} from "../combat.js";
import { removeUnitFromMap } from "./combatAnimation.js";
import { openChestBy, grantChestItems } from "../chests.js";
import { openDoorBy } from "../doors.js";
import { openDance } from "./danceMenu.js";

// ==========================================
// THE UNIT MENU
// ==========================================
// The one menu for a unit's actions, whether it stayed put or just moved
// (a unit with a pending move has the same menu; BACK then undoes the move).
// The buttons come from getActionIds (actions.js). To add an action, add
// a case to handleMenuAction below.

// ==========================================
// MENU STATE
// ==========================================

let unitMenuInputContext = null;
let selectedMenuIndex = 0;
let menuClickListenerAdded = false;
let inspectionReturn = null;

const unitMenuElement = () => document.getElementById("unitMenu");

// ==========================================
// UNIT ACTION AVAILABILITY
// ==========================================

// A unit with a pending move can still act: that is the normal case.
function canActWithUnit(unit) {
  return unit.team === side && !unit.hasMoved && !isImmobile(unit);
}

const canUseItems = canActWithUnit;
const canEquipItems = canActWithUnit;

const hasPendingMove = unit => getPendingMove()?.unit === unit;

// Ends the unit's action and closes the menu.
function finishAndClose(unit) {
  finishUnitAction(unit);
  closeUnitMenu();
}

function waitWithUnit() {
  const unit = getInspectedUnit();

  if (!unit || !canActWithUnit(unit)) return;

  finishAndClose(unit);
}

// ==========================================
// ITEMS: USE AND BRACES
// ==========================================

async function useItem(unit, item) {
  const lock = pushInputContext(NO_INPUT);

  unitMenuElement().style.display = "none";

  try {
    await useItemEffect(unit, item);
  } catch (error) {
    console.error("Item failed:", error);
  } finally {
    popInputContext(lock);
    finishAndClose(unit);
  }
}

function useBrace(unit, item) {
  const className = getBraceUnit(item, unit.team);
  const menu = unitMenuElement();

  menu.style.display = "none";

  beginBracePlacement(unit, className, placed => {
    if (!placed) {
      menu.style.display = "block";
      updateMenuHighlight();
      return;
    }

    unlockUnit(unit.team, className);
    consumeWeaponUse(unit, item);
    finishAndClose(unit);
  });
}

// What the sub-list offers for one item, and whether it can be done now.
function itemOption(unit, item, index) {
  const crewed = index >= (unit.inventory?.length ?? 0);

  if (isWeapon(item)) {
    const equipped = item.equipped || unit.equippedWeapon === item;
    const usable = canUseWeapon(unit, item);
    let reason = "";

    if (equipped) reason = "Already equipped";
    else if (crewed) reason = "Crewed ballista";
    else if (!canEquipItems(unit)) reason = "Can't act";
    else if (!usable.usable) reason = usable.reason;

    return { label: "EQUIP", action: "equip-item", enabled: !reason, reason };
  }
  
  if (
    item.name === "Juna Fruit" &&
    canUseItems(unit) &&
    !canPlaceUnit(unit.team, getBraceUnit(item, unit.team))
  ) {
    return {
      label: `DISCARD (+${JUNA_DISCARD_GOLD}G)`,
      action: "discard-juna",
      enabled: true,
      reason: ""
    };
  }

  let reason = "Can't be used here";

  if (item.type === "Staff") {
    reason = "Use the STAFF action";
  } else if (!canUseItems(unit)) {
    reason = "Can't act";
  } else if (isBraceItem(item)) {
    reason = canPlaceUnit(unit.team, getBraceUnit(item, unit.team)) ? "" : "Nothing to unlock";
  } else if (isHealingItem(item)) {
    reason = canUseHealingItem(unit, item) ? "" : "HP is already full";
  } else if (isCureItem(item) || isResItem(item)) {
    reason = canUseItemEffect(unit, item)
      ? ""
      : isCureItem(item) ? "Not poisoned" : "Already boosted";
  }

  return { label: "USE", action: "use-item", enabled: !reason, reason };
}

// ==========================================
// CONTROLLER MENU NAVIGATION
// ==========================================

function getVisibleMenuButtons() {
  return [...unitMenuElement().querySelectorAll("button")].filter(button =>
    button.getClientRects().length > 0 &&
    !button.disabled
  );
}

function updateMenuHighlight() {
  const buttons = getVisibleMenuButtons();

  if (buttons.length === 0) return;

  selectedMenuIndex = Math.max(
    0,
    Math.min(selectedMenuIndex, buttons.length - 1)
  );

  buttons.forEach((button, index) => {
    if (index === selectedMenuIndex) {
      button.style.outline = "3px solid yellow";
      button.style.outlineOffset = "2px";
      button.style.backgroundColor = "#444";
      button.style.color = "white";
    } else {
      button.style.outline = "";
      button.style.outlineOffset = "";
      button.style.backgroundColor = "";
      button.style.color = "";
    }
  });

  syncPromotionPreview(
    unitMenuElement(),
    getInspectedUnit(),
    buttons[selectedMenuIndex]
  );
  updateItemPreview(buttons[selectedMenuIndex]);
}

function moveMenuSelection(direction) {
  const buttons = getVisibleMenuButtons();

  if (buttons.length === 0) return;

  if (direction === "up" || direction === "left") {
    selectedMenuIndex--;
  } else if (direction === "down" || direction === "right") {
    selectedMenuIndex++;
  }

  // Wrap around through the available options.
  selectedMenuIndex =
    (selectedMenuIndex + buttons.length) % buttons.length;

  updateMenuHighlight();
}

function selectMenuOption() {
  getVisibleMenuButtons()[selectedMenuIndex]?.click();
}

function setupUnitMenuInput() {
  if (unitMenuInputContext) {
    popInputContext(unitMenuInputContext);
  }

  unitMenuInputContext = pushInputContext({
    up: () => moveMenuSelection("up"),
    down: () => moveMenuSelection("down"),
    left: () => moveMenuSelection("left"),
    right: () => moveMenuSelection("right"),
    select: selectMenuOption,
    back: handleUnitMenuBack
  });

  if (!menuClickListenerAdded) {
    unitMenuElement().addEventListener("click", event => {
      const button = event.target.closest("button");

      // Staff-menu buttons are handled by staffMenu.js.
      if (!button || button.closest("#staffMenu")) return;

      const buttons = getVisibleMenuButtons();
      const index = buttons.indexOf(button);

      if (index !== -1) {
        selectedMenuIndex = index;
        updateMenuHighlight();
      }

      handleMenuAction(button);
    });

    menuClickListenerAdded = true;
  }

  selectedMenuIndex = 0;
  updateMenuHighlight();
}

// ==========================================
// MENU ACTION HANDLING
// ==========================================

// Hides the menu while a sub-menu runs. open(done) starts the sub-menu;
// done(true) ends the unit's action, anything else brings the menu back.
function runSubMenu(open) {
  const menu = unitMenuElement();

  menu.style.display = "none";

  open(finished => {
    if (finished === true) {
      waitWithUnit();
      return;
    }

    menu.style.display = "block";
    showUnitOptions();
  });
}

// The unit and tile an action applies to, or null if it can't be done now.
function actionContext() {
  const unit = getInspectedUnit();
  const position = unit && getUnitPosition(unit);

  if (!unit || !position || !canActWithUnit(unit)) return null;

  return { unit, x: position.x, y: position.y };
}

function handleMenuAction(button) {
  const action = button.dataset.action;

  if (!action) return;
  if (button.dataset.disabled === "true") return;

  switch (action) {
    case "attack": {
      const context = actionContext();

      if (!context) return;

      closeUnitMenu();
      beginAttack(context.unit);
      break;
    }

    case "ballista": {
      const context = actionContext();

      if (!context) return;

      const { unit, x, y } = context;

      if (!enterBallista(unit, x, y)) return;
      if (sel.bool) gameCursor.getMoves(unit);   // move is now 0: refresh tiles

      // Stay in the menu so they can attack with the ballista or wait.
      renderUnitOptions();
      updateMenuHighlight();
      break;
    }

    case "exit-ballista": {
      const context = actionContext();

      if (!context) return;

      const { unit, x, y } = context;

      if (!exitBallista(unit, x, y)) return;
      if (sel.bool) gameCursor.getMoves(unit);   // move is restored: refresh tiles

      renderUnitOptions();
      updateMenuHighlight();
      break;
    }

    case "staff": {
      const context = actionContext();

      if (!context) return;

      openStaffMenu(context.unit, showUnitOptions);
      break;
    }

    case "use-item": {
      const unit = getInspectedUnit();
      const item = unit?.inventory?.[Number(button.dataset.index)];

      if (!unit || !canUseItems(unit)) return;

      if (isBraceItem(item)) {
        if (canPlaceUnit(unit.team, getBraceUnit(item, unit.team))) useBrace(unit, item);
      } else if (canUseItemEffect(unit, item)) {
        useItem(unit, item);
      }
      break;
    }
    
    case "discard-juna": {
      const unit = getInspectedUnit();
      const item = unit?.inventory?.[Number(button.dataset.index)];

      if (!unit || !canUseItems(unit) || item?.name !== "Juna Fruit") return;
      if (canPlaceUnit(unit.team, getBraceUnit(item, unit.team))) return;

      if (discardJuna(unit, item)) finishAndClose(unit);
      break;
    }

    case "capture": {
      const context = actionContext();

      if (context && captureTile(context.unit)) waitWithUnit();
      break;
    }

    case "destroy": {
      const context = actionContext();

      if (context && destroyCave(context.unit)) waitWithUnit();
      break;
    }
    
    case "chest": {
      const context = actionContext();

      if (!context) return;

      const result = openChestBy(context.unit, context.x, context.y);

      if (!result) return;

      unitMenuElement().style.display = "none";

      grantChestItems(context.unit, result.items)
        .finally(() => finishAndClose(context.unit));
      break;
    }

    case "door": {
      const context = actionContext();

      if (context && openDoorBy(context.unit, context.x, context.y)) {
        waitWithUnit();
      }
      break;
    }

    case "promote":
      showPromotionChoices();
      break;

    case "promote-to": {
      const context = actionContext();

      if (context && promoteUnit(context.unit, button.dataset.class)) {
        waitWithUnit();
      }
      break;
    }

    case "fort": {
      const context = actionContext();

      if (!context) return;

      // Managing the fort never uses the unit's move or action.
      runSubMenu(done => openFortMenu(context.x, context.y, done));
      break;
    }

    case "shop": {
      const context = actionContext();

      if (!context) return;

      runSubMenu(done => openShop(context.unit, done));
      break;
    }

    case "trade": {
      const context = actionContext();

      if (!context) return;

      runSubMenu(done =>
        openTrade(context.unit, context.x, context.y, traded => {
          // Items actually moved: the position is locked in. (Passing `true`
          // to done would end the action, and the unit may still attack.)
          if (traded) commitMove(context.unit);
          done(false);
        })
      );
      break;
    }

    case "steal": {
      const context = actionContext();

      if (!context) return;

      runSubMenu(done => openSteal(context.unit, context.x, context.y, done));
      break;
    }

    case "summon": {
      const context = actionContext();

      if (!context) return;

      runSubMenu(done => openSummon(context.unit, context.x, context.y, done));
      break;
    }
    
    case "dance": {
      const context = actionContext();

      if (!context) return;

      runSubMenu(done => openDance(context.unit, context.x, context.y, done));
      break;
    }

    case "items":
      showItems();
      break;

    case "retreat":
      showRetreatConfirm();
      break;

    case "retreat-yes": {
      const context = actionContext();

      if (!context || isLord(context.unit) || hasPendingMove(context.unit)) {
        return;
      }

      retreatUnit(context.unit);
      break;
    }

    case "wait":
      waitWithUnit();
      break;

    case "root":
      showUnitOptions();
      break;

    case "inspect-item": {
      setInspectedItemIndex(Number(button.dataset.index));

      selectedMenuIndex = 0;
      renderUnitItems();
      break;
    }

    case "equip-item": {
      const index = Number(button.dataset.index);
      const unit = getInspectedUnit();

      if (!unit || !canEquipItems(unit)) return;

      if (equipItem(unit, index)) {
        setInspectedItemIndex(null);
        selectedMenuIndex = 0;   // the equipped weapon moves to the top
        renderUnitItems();
      }
      break;
    }
  }
}

// ==========================================
// SCREEN NAVIGATION
// ==========================================

function getItemsScreen() {
  let itemsScreen = document.getElementById("unitItems");

  if (!itemsScreen) {
    itemsScreen = document.createElement("div");
    itemsScreen.id = "unitItems";
    itemsScreen.style.display = "none";

    unitMenuElement().appendChild(itemsScreen);
  }

  return itemsScreen;
}

function showUnitOptions() {
  hideItemPreview();
  document.getElementById("unitOptions").style.display = "block";
  document.getElementById("unitDetails").style.display = "none";
  getItemsScreen().style.display = "none";

  selectedMenuIndex = 0;
  renderUnitOptions();
  updateMenuHighlight();
}

function showRetreatConfirm() {
  const unit = getInspectedUnit();

  if (!unit || !canActWithUnit(unit)) return;

  document.getElementById("unitOptions").innerHTML = `
    <h3>RETREAT</h3>

    <p>Are you sure you want ${escapeHtml(unit.name)} to retreat?</p>

    <button type="button" data-action="retreat-yes">YES</button>
    <button type="button" data-action="root">NO</button>
  `;

  // Default to NO so a stray select press can't remove the unit.
  selectedMenuIndex = 1;
  updateMenuHighlight();
}

// Removes the unit from the map. Nobody earns EXP or gold.
function retreatUnit(unit) {
  // Clears the selection, move range and attack range overlays.
  if (sel.bool) gameCursor.back();

  removeUnitFromMap(unit);
  closeUnitMenu();
}

function showPromotionChoices() {
  const unit = getInspectedUnit();

  if (!unit) return;

  document.getElementById("unitOptions").innerHTML = `
    <h3>PROMOTE TO</h3>

    ${promotionLayoutHtml(`
      ${getPromotionOptions(unit).map(name => `
        <button type="button" data-action="promote-to"
                data-class="${escapeHtml(name)}">
          ${escapeHtml(name)}
        </button>
      `).join("")}

      <button type="button" data-action="root">
        BACK
      </button>
    `)}
  `;

  selectedMenuIndex = 0;
  updateMenuHighlight();
}

function showItems() {
  document.getElementById("unitOptions").style.display = "none";
  document.getElementById("unitDetails").style.display = "none";

  getItemsScreen().style.display = "block";

  setInspectedItemIndex(null);

  selectedMenuIndex = 0;
  renderUnitItems();
  updateMenuHighlight();
}

function handleUnitMenuBack() {
  const itemsVisible = getItemsScreen().style.display === "block";

  const detailsVisible =
    document.getElementById("unitDetails").style.display === "block";

  // A sub-screen of the action list (promotion choices, retreat confirm).
  if (document.querySelector(
    '#unitOptions [data-action="promote-to"], #unitOptions [data-action="retreat-yes"]'
  )) {
    showUnitOptions();
    return;
  }

  // Close the sub-list first, keeping the item highlighted.
  if (itemsVisible && getInspectedItemIndex() !== null) {
    selectedMenuIndex = getInspectedItemIndex();
    setInspectedItemIndex(null);
    renderUnitItems();
    return;
  }

  // If this inspection came from the context menu,
  // return to that same context menu.
  if (inspectionReturn) {
    const returnToContext = inspectionReturn;
    inspectionReturn = null;

    closeUnitMenu();
    returnToContext();
    return;
  }

  // Back out of the stats or items screen to the action list.
  if (itemsVisible || detailsVisible) {
    showUnitOptions();
    return;
  }

  // From the action list: a unit that just moved goes back where it was.
    const unit = getInspectedUnit();

  // After a trade the position is locked: BACK works like WAIT.
  if (unit && hasPendingMove(unit) && getPendingMove().committed) {
    waitWithUnit();
    return;
  }

  closeUnitMenu();

  if (unit && hasPendingMove(unit)) cancelMove();
}

// ==========================================
// OPEN AND CLOSE
// ==========================================

export function openUnitMenu(unit) {
  setInspectedUnit(unit);
  setInspectedItemIndex(null);

  unitMenuElement().style.display = "block";

  showUnitOptions();
  setupUnitMenuInput();
}

export function closeUnitMenu() {
  hideItemPreview();
  setInspectedUnit(null);
  setInspectedItemIndex(null);
  inspectionReturn = null;

  releaseUnitMenuInput();

  unitMenuElement().style.display = "none";
  document.getElementById("unitOptions").style.display = "block";
  document.getElementById("unitDetails").style.display = "none";

  getItemsScreen().style.display = "none";

  const staffMenu = document.getElementById("staffMenu");
  if (staffMenu) staffMenu.style.display = "none";
}

export function releaseUnitMenuInput() {
  if (!unitMenuInputContext) return;

  popInputContext(unitMenuInputContext);
  unitMenuInputContext = null;
}

export function openUnitItems(unit, onBack = null) {
  if (!unit) return;

  inspectionReturn = onBack;

  openUnitMenu(unit);
  showItems();
}

// ==========================================
// UNIT OPTIONS
// ==========================================

function renderUnitOptions() {
  const unit = getInspectedUnit();

  if (!unit) return;

  const position = getUnitPosition(unit);
  const canAct = Boolean(position) && canActWithUnit(unit);

  const ids = getActionIds(unit, position?.x, position?.y, {
    moved: hasPendingMove(unit),
    canAct
  });

  document.getElementById("unitOptions").innerHTML = `
    <h3>${escapeHtml(unit.className ?? unit.name)}</h3>

    ${ids.map(id => `
      <button type="button" data-action="${id}">
        ${ACTION_LABELS[id]}
      </button>`).join("")}
  `;
}

// ==========================================
// ITEMS SCREEN
// ==========================================

// The inventory, plus a crewed ballista as an extra last entry.
function getItemList(unit) {
  const list = [...(unit.inventory ?? [])];

  if (unit.inBallista && isBallista(unit.equippedWeapon)) {
    list.push(unit.equippedWeapon);
  }

  return list;
}

function getItemPreview() {
  let element = document.getElementById("itemPreview");

  if (!element) {
    element = document.createElement("div");
    element.id = "itemPreview";
    element.style.display = "none";
    (document.getElementById("gameArea") ?? document.body).appendChild(element);
  }

  return element;
}

function hideItemPreview() {
  const element = document.getElementById("itemPreview");

  if (element) element.style.display = "none";
}

// ▲ if higher than the equipped weapon, ▼ if lower, nothing if the same.
function arrowMarkup(now, base) {
  if (now === null || base === null || now === base) return "";

  return now > base
    ? '<span class="preview-up">▲</span>'
    : '<span class="preview-down">▼</span>';
}

function itemPreviewHtml(unit, item) {
  if (!isWeapon(item)) {
    return `
      <strong>${escapeHtml(item.name)}</strong>
      <p>${escapeHtml(item.effect ?? "No description.")}</p>`;
  }

  const stats = getCombatStats(unit, item);
  const base = getCombatStats(unit, unit.equippedWeapon);
  const show = value => (value === null ? "--" : value);
  const row = (label, key) => `
    <div><span>${label}</span>
    <span>${escapeHtml(show(stats[key]))} ${arrowMarkup(stats[key], base[key])}</span></div>`;

  const usable = canUseWeapon(unit, item);

  return `
    <strong>${escapeHtml(item.name)}</strong>
    ${usable.usable ? "" : `<p><em>${escapeHtml(usable.reason)}</em></p>`}
    ${row("Atk", "atk")}
    ${row("Crit", "crit")}
    ${row("Hit", "hit")}
    ${row("Avoid", "avoid")}`;
}

// Follows the highlighted item (or the open one) on the ITEMS screen.
function updateItemPreview(button) {
  const unit = getInspectedUnit();

  if (!unit || getItemsScreen().style.display !== "block") {
    hideItemPreview();
    return;
  }

  const open = getInspectedItemIndex();
  const index = open !== null
    ? open
    : button?.dataset.action === "inspect-item"
      ? Number(button.dataset.index)
      : null;

  const item = index === null ? null : getItemList(unit)[index];

  if (!item) {
    hideItemPreview();
    return;
  }

  const element = getItemPreview();

  element.innerHTML = itemPreviewHtml(unit, item);
  element.style.display = "block";
}

function renderUnitItems() {
  const unit = getInspectedUnit();

  if (!unit) return;

  const inventory = getItemList(unit);
  const open = getInspectedItemIndex();

  const rows = inventory.length === 0
    ? "<p>Inventory is empty.</p>"
    : inventory.map((item, index) => {
        const equipped = item.equipped || unit.equippedWeapon === item;

        const label = `
          <span class="inventory-item-name ${equipped ? "equipped" : ""} ${item.plunder ? "plunder" : ""}">
            ${escapeHtml(item.name)}${equipped ? " [E]" : ""}
          </span>
          <span class="inventory-item-uses">
            ${escapeHtml(Number.isFinite(item.uses)
              ? `${item.uses}/${item.maxUses ?? item.uses}`
              : "∞")}
          </span>`;

        // While the sub-list is open the rows are plain text, so only
        // the sub-list can be selected.
        return open !== null
          ? `<div class="inventory-item ${index === open ? "item-open" : ""}">${label}</div>`
          : `<button type="button" data-action="inspect-item"
                     data-index="${index}" class="inventory-item">${label}</button>`;
      }).join("");

  let sub = "";

  if (open !== null && inventory[open]) {
    const option = itemOption(unit, inventory[open], open);

    sub = `
      <div class="item-submenu">
        <button type="button" data-action="${option.action}"
                data-index="${open}"
                data-disabled="${!option.enabled}"
                title="${escapeHtml(option.reason)}"
                class="${option.enabled ? "" : "item-disabled"}">
          ${option.label}
        </button>
      </div>`;
  }

  getItemsScreen().innerHTML = `
    <h3 class="inventory-title">Items</h3>
    <div class="inventory-list">${rows}</div>
    ${sub}
  `;

  if (inventory.length === 0) hideItemPreview();

  updateMenuHighlight();
}
