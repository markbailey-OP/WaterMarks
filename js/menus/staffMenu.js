import { canUseWeapon } from "../combat.js";
import { escapeHtml } from "../utils.js";
import { pushInputContext, popInputContext, NO_INPUT } from "../input.js";
import { gameCursor, getUnitPosition } from "../gameState.js";
import {
  getHealTargets,
  getStaffRangeTiles,
  getStaffDestinations,
  getRepairableItems,
  getStaffKind,
  isAreaStaff,
  isHealingStaff,
  needsDestination
} from "./targeting.js";
import { closeUnitMenu } from "./unitMenu.js";
import { useHealingStaff } from "./staffResolution.js";
import { finishUnitAction } from "./actions.js";
import { grantChestItems } from "../chests.js";
import {
  selectedStaffTarget,
  setSelectedStaffTarget,
  startStaffTargeting,
  cycleStaffTarget,
  clearStaffTargeting,
  getActiveStaffUser,
  getActiveStaff
} from "./staffState.js";

let staffMenuElement = null;
let staffMenuInputContext = null;
let targetInputContext = null;
let staffMenuUnit = null;
let staffMenuOnBack = null;
let selectedStaffIndex = 0;
let clickListenerAdded = false;

// First choice of a two-step staff: { staff, target }. Warp and Rescue
// then choose a tile, Hammerne an item.
let picked = null;
let screen = "list";   // "list" or "repair"

// ---------- helpers ----------

function getUsableStaves(unit) {
  return (unit?.inventory ?? []).filter(item =>
    isHealingStaff(item) && canUseWeapon(unit, item).usable
  );
}

function getStaffMenuElement() {
  if (staffMenuElement) return staffMenuElement;

  const unitMenu = document.getElementById("unitMenu");
  if (!unitMenu) return null;

  staffMenuElement = document.createElement("div");
  staffMenuElement.id = "staffMenu";
  staffMenuElement.style.display = "none";
  unitMenu.appendChild(staffMenuElement);

  return staffMenuElement;
}

function showMenus() {
  document.getElementById("unitMenu").style.display = "block";
  staffMenuElement.style.display = "block";
}

function hideMenus() {
  staffMenuElement.style.display = "none";
  document.getElementById("unitMenu").style.display = "none";
}

// ---------- list navigation ----------

function getVisibleButtons() {
  if (!staffMenuElement) return [];

  return [...staffMenuElement.querySelectorAll("button")].filter(
    b => b.getClientRects().length > 0 && !b.disabled
  );
}

function updateHighlight() {
  const buttons = getVisibleButtons();
  if (buttons.length === 0) return;

  selectedStaffIndex = Math.max(0, Math.min(selectedStaffIndex, buttons.length - 1));

  buttons.forEach((b, i) =>
    b.classList.toggle("menu-option-selected", i === selectedStaffIndex)
  );
}

function moveSelection(step) {
  const buttons = getVisibleButtons();
  if (buttons.length === 0) return;

  selectedStaffIndex =
    (selectedStaffIndex + step + buttons.length) % buttons.length;
  updateHighlight();
}

// ---------- rendering ----------

function renderStaffList() {
  if (!staffMenuElement || !staffMenuUnit) return;

  screen = "list";

  const unit = staffMenuUnit;
  const position = getUnitPosition(unit);
  const staves = getUsableStaves(unit);

  const list = staves.map((staff, index) => {
    const hasTargets = position &&
      getHealTargets(unit, staff, position.x, position.y).length > 0;

    const tooltip = hasTargets ? staff.effect : "No valid targets in range.";

    return `
      <button type="button" data-staff-index="${index}"
              title="${escapeHtml(tooltip)}"
              ${hasTargets ? "" : "disabled"}>
        ${escapeHtml(staff.name)}
        (${escapeHtml(staff.uses ?? "?")}/${escapeHtml(staff.maxUses ?? "?")})
      </button>`;
  }).join("");

  staffMenuElement.innerHTML = `
    <h3>STAFF</h3>
    <div class="staff-menu-list">
      ${list}
    </div>
  `;

  selectedStaffIndex = 0;
  updateHighlight();
}

// Hammerne: the target's worn items.
function renderRepairList() {
  screen = "repair";

  const target = picked.target.unit;
  const repairable = new Set(getRepairableItems(target));

  const list = (target.inventory ?? []).map((item, index) =>
    repairable.has(item)
      ? `
      <button type="button" data-repair-index="${index}">
        ${escapeHtml(item.name)}
        (${escapeHtml(item.uses)}/${escapeHtml(item.maxUses)})
      </button>`
      : ""
  ).join("");

  staffMenuElement.innerHTML = `
    <h3>REPAIR</h3>
    <div class="staff-menu-list">
      ${list}
    </div>
  `;

  selectedStaffIndex = 0;
  updateHighlight();
}

// ---------- target selection ----------

function stepTarget(step) {
  const target = cycleStaffTarget(step);

  if (target) gameCursor.moveToTarget(target);
}

function beginTargeting(unit, staff, targets, rangeTiles, preselect = null) {
  startStaffTargeting(unit, staff, targets, rangeTiles);

  const first =
    (preselect && targets.find(t => t.x === preselect.x && t.y === preselect.y)) ??
    targets[0];

  setSelectedStaffTarget(first);
  hideMenus();
  gameCursor.moveToTarget(first);

  if (targetInputContext) popInputContext(targetInputContext);

  targetInputContext = pushInputContext({
    up: () => stepTarget(-1),
    left: () => stepTarget(-1),
    down: () => stepTarget(1),
    right: () => stepTarget(1),
    select: confirmTarget,
    back: cancelTargeting
  });
}

function chooseStaff(unit, staff, preselect = null) {
  const position = getUnitPosition(unit);
  if (!staff || !position) return;

  const targets = getHealTargets(unit, staff, position.x, position.y);
  if (targets.length === 0) return;

  // Area staves light up only the units they will reach.
  const rangeTiles = isAreaStaff(staff)
    ? targets
    : getStaffRangeTiles(unit, staff, position.x, position.y);

  picked = null;
  beginTargeting(unit, staff, targets, rangeTiles, preselect);
}

function endTargetSelection() {
  if (targetInputContext) {
    popInputContext(targetInputContext);
    targetInputContext = null;
  }

  clearStaffTargeting();
}

export function cancelTargeting() {
  const unit = getActiveStaffUser();

  endTargetSelection();

  // Back from choosing a tile: choose the ally again.
  if (picked) {
    const { staff, target } = picked;

    picked = null;
    chooseStaff(unit, staff, target);
    return;
  }

  // Put the cursor back on the unit so the unit menu is built for the right tile.
  const position = unit && getUnitPosition(unit);
  if (position) gameCursor.moveToTarget(position);

  showMenus();
  renderStaffList();
}

export async function confirmTarget() {
  const unit = getActiveStaffUser();
  const staff = getActiveStaff();
  const target = selectedStaffTarget;

  if (!unit || !staff || !target) return;

  // Warp / Rescue, step 2: the tile was chosen.
  if (picked) {
    return runStaff(unit, staff, picked.target.unit, {
      destination: { x: target.x, y: target.y }
    });
  }

  // Warp / Rescue, step 1: the ally was chosen; now pick a tile.
  if (needsDestination(staff)) {
    const position = getUnitPosition(unit);
    const tiles = position
      ? getStaffDestinations(unit, staff, target.unit, position.x, position.y)
      : [];

    if (tiles.length === 0) return;

    endTargetSelection();
    picked = { staff, target };
    beginTargeting(unit, staff, tiles, tiles);
    return;
  }

  // Hammerne: the ally was chosen; now pick an item.
  if (getStaffKind(staff) === "hammerne") {
    endTargetSelection();
    picked = { staff, target };
    showMenus();
    renderRepairList();
    return;
  }

  return runStaff(unit, staff, target.unit ?? null, {
    position: { x: target.x, y: target.y }
  });
}

async function runStaff(unit, staff, targetUnit, options) {
  endTargetSelection();
  picked = null;
  hideMenus();

  const lock = pushInputContext(NO_INPUT);

  try {
    await useHealingStaff(unit, staff, targetUnit, options);
  } catch (error) {
    console.error("Staff failed:", error);
  } finally {
    popInputContext(lock);

    const spot = getUnitPosition(unit);
    if (spot) gameCursor.moveToTarget(spot);

    finishStaffAction(unit);
  }
}

// ---------- closing ----------

function hideStaffMenu() {
  if (staffMenuInputContext) {
    popInputContext(staffMenuInputContext);
    staffMenuInputContext = null;
  }

  if (staffMenuElement) staffMenuElement.style.display = "none";

  staffMenuUnit = null;
  picked = null;
}

// BACK from the staff list.
function closeStaffMenu() {
  const onBack = staffMenuOnBack;
  staffMenuOnBack = null;

  hideStaffMenu();
  onBack?.();
}

// BACK from the repair list returns to choosing the ally.
function handleBack() {
  if (screen === "repair" && picked) {
    const { staff, target } = picked;

    picked = null;
    renderStaffList();
    chooseStaff(staffMenuUnit, staff, target);
    return;
  }

  closeStaffMenu();
}

// The staff was used: the unit's turn is over.
function finishStaffAction(unit) {
  staffMenuOnBack = null;
  hideStaffMenu();

  finishUnitAction(unit);
  closeUnitMenu();
}

// ---------- opening ----------

function setupClickListener() {
  if (clickListenerAdded || !staffMenuElement) return;

  staffMenuElement.addEventListener("click", event => {
    const repairButton = event.target.closest("[data-repair-index]");

    if (repairButton && picked) {
      runStaff(staffMenuUnit, picked.staff, picked.target.unit, {
        itemIndex: Number(repairButton.dataset.repairIndex)
      });
      return;
    }

    const staffButton = event.target.closest("[data-staff-index]");

    if (staffButton && !staffButton.disabled) {
      const staff = getUsableStaves(staffMenuUnit)[Number(staffButton.dataset.staffIndex)];
      chooseStaff(staffMenuUnit, staff);
    }
  });

  clickListenerAdded = true;
}

export function openStaffMenu(unit, onBack) {
  const menu = getStaffMenuElement();
  if (!unit || !menu) return;

  staffMenuUnit = unit;
  staffMenuOnBack = onBack;
  picked = null;

  document.getElementById("unitOptions").style.display = "none";
  document.getElementById("unitDetails").style.display = "none";
  const items = document.getElementById("unitItems");
  if (items) items.style.display = "none";

  menu.style.display = "block";

  setupClickListener();
  renderStaffList();

  if (staffMenuInputContext) popInputContext(staffMenuInputContext);

  staffMenuInputContext = pushInputContext({
    up: () => moveSelection(-1),
    left: () => moveSelection(-1),
    down: () => moveSelection(1),
    right: () => moveSelection(1),
    select: () => getVisibleButtons()[selectedStaffIndex]?.click(),
    back: handleBack
  });
}