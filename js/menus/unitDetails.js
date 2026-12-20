import { gameCursor, TEAM_COLORS, TEAM_NAMES } from "../gameState.js";
import { pushInputContext, popInputContext } from "../input.js";
import { escapeHtml, levelLabel, statMarkup } from "../utils.js";
import { isUnitHidden } from "../fog.js";
import { getStatusList } from "../status.js";
import { getEquippedStatBonus, getCombatStats } from "../combat.js";
import { MAX_LEVEL } from "../exp.js";
import { getOrderedUnits } from "./unitsList.js";
import { isBallista } from "../inventory.js";
import { getUnitStats } from "../stats.js";

// ==========================================
// UNIT DETAILS PANEL (opened with RT)
// ==========================================

const PAGES = ["Items", "Stats", "Weapon Ranks"];

let panel = null;
let inputContext = null;
let entries = [];      // { unit, x, y } of the team being browsed
let index = 0;
let page = 0;

// "+5" in green after a stat: the equipped weapon's bonus, plus Pure Water
// for Resistance.
function boostMarkup(unit, key) {
  const total =
    getEquippedStatBonus(unit, key) +
    (key === "res" ? (unit.tempRes ?? 0) : 0);

  return total > 0
    ? `<span class="level-new">+${escapeHtml(total)}</span>`
    : "";
}

function statsPage(unit) {
  const magic = unit.mag !== undefined && unit.mag !== null;
  const mainName = magic ? "Mag" : "Str";
  const mainKey = magic ? "mag" : "str";

  const statuses = getStatusList(unit).map(s => s.label).join(", ") || "None";
  const levelClass = unit.lvl >= MAX_LEVEL ? "stat-capped" : "";

  const cell = (label, key, boost = true) => `
    <div data-tip="${escapeHtml(label)}">
      <strong>${label}:</strong>
      ${statMarkup(unit, key, unit[key])}
      ${boost ? boostMarkup(unit, key) : ""}
    </div>`;

  return `
    <div class="unit-stat-grid">
      <div data-tip="Level">
        <strong>Lvl:</strong>
        <span class="${levelClass}">${escapeHtml(levelLabel(unit))}</span>
      </div>
      <div data-tip="Exp">
        <strong>Exp:</strong> ${escapeHtml(unit.exp ?? 0)}/100
      </div>
      <div data-tip="HP">
        <strong>HP:</strong>
        ${escapeHtml(unit.hp)}/${statMarkup(unit, "maxHp", unit.maxHp)}
      </div>
      ${cell(mainName, mainKey)}
      ${cell("Skill", "skl")}
      ${cell("Speed", "spd")}
      ${cell("Luck", "lck")}
      ${cell("Defense", "def")}
      ${cell("Resistance", "res")}
      ${cell("Movement", "move", false)}
      ${cell("Con", "con", false)}
      <div class="stat-status" data-tip="Status">
        <strong>Status:</strong> ${escapeHtml(statuses)}
      </div>
    </div>`;
}

const WEAPON_TYPES = [
  ["Sword", "sword"],
  ["Lance", "lance"],
  ["Axe", "axe"],
  ["Bow", "bow"],
  ["Anima", "anima"],
  ["Light", "light"],
  ["Dark", "dark"],
  ["Staff", "staff"]
];

function weaponsPage(unit) {
  const rows = WEAPON_TYPES.map(([name, key]) => {
    const rank = unit.weaponRanks?.[key];
    const exp = unit.weaponExp?.[key] ?? 0;
    const label = rank ? `${rank} (${exp})` : "---";

    return `
      <div class="ud-rank" data-tip="${escapeHtml(name)} rank">
        <strong>${name}:</strong>
        <span>${escapeHtml(label)}</span>
      </div>`;
  }).join("");

  return `<div class="ud-ranks">${rows}</div>`;
}

// The unit's items. A crewed ballista shows as an extra last entry.
function itemList(unit) {
  const list = [...(unit.inventory ?? [])];

  if (unit.inBallista && isBallista(unit.equippedWeapon)) {
    list.push(unit.equippedWeapon);
  }

  return list;
}

const usesLabel = item =>
  Number.isFinite(item.uses) ? `${item.uses}/${item.maxUses ?? item.uses}` : "∞";

function itemsPage(unit) {
  const items = itemList(unit);

  if (items.length === 0) return "<p>No items.</p>";

  return `
    <div class="ud-items">
      ${items.map(item => {
        const equipped = item.equipped || unit.equippedWeapon === item;

        return `
          <div class="ud-item" data-tip="${escapeHtml(item.effect ?? item.name)}">
            <span class="${equipped ? "inventory-item-name equipped" : ""}">
              ${escapeHtml(item.name)}${equipped ? " [E]" : ""}
            </span>
            <span>${escapeHtml(usesLabel(item))}</span>
          </div>`;
      }).join("")}
    </div>`;
}

// Combat stats of the equipped weapon, shown at the bottom left.
function equippedPreviewHtml(unit) {
  const stats = getCombatStats(unit, unit.equippedWeapon);
  const show = value => (value === null ? "--" : value);

  return `
    <div class="ud-preview">
      <strong>${escapeHtml(unit.equippedWeapon?.name ?? "Unarmed")}</strong>
      <div><span>Atk</span><span>${show(stats.atk)}</span></div>
      <div><span>Crit</span><span>${show(stats.crit)}</span></div>
      <div><span>Hit</span><span>${show(stats.hit)}</span></div>
      <div><span>Avoid</span><span>${stats.avoid}</span></div>
    </div>`;
}

// Page bodies. The Items page is still a placeholder (step 4).
const PAGE_RENDERERS = [
  itemsPage,
  statsPage,
  weaponsPage
];

function getPanel() {
  if (panel) return panel;

  panel = document.createElement("div");
  panel.id = "unitDetailsPanel";
  panel.style.display = "none";

  // Layout is set here so the panel always overlays the game area,
  // whatever the stylesheet does.
  Object.assign(panel.style, {
    position: "absolute",
    top: "0",
    right: "0",
    bottom: "0",
    left: "0",
    zIndex: "2500",
    boxSizing: "border-box",
    gridTemplateColumns: "minmax(110px, 34%) minmax(0, 1fr)",
    overflow: "hidden"
  });

  const area = document.getElementById("gameArea") ?? document.body;

  // The panel is placed relative to the game area, so make sure it is a
  // positioned box.
  if (getComputedStyle(area).position === "static") {
    area.style.position = "relative";
  }

  area.appendChild(panel);

  return panel;
}

function render() {
  const element = getPanel();
  const entry = entries[index];

  if (!entry) return;

  const { unit } = entry;
  const color = TEAM_COLORS[unit.team] ?? "inherit";
  const record = getUnitStats(unit);

  element.innerHTML = `
    <div class="ud-side">
      <h3 class="ud-name" style="color:${color}">${escapeHtml(unit.name)}</h3>
      <p>${escapeHtml(unit.className ?? "")}</p>
      <p>Lv ${escapeHtml(levelLabel(unit))}</p>
      <p>HP ${escapeHtml(unit.hp)}/${escapeHtml(unit.maxHp)}</p>
      <p class="ud-team">${escapeHtml(TEAM_NAMES[unit.team] ?? "")}</p>
      <p>Kills ${record.kills}</p>
      <p>Deaths ${record.deaths}</p>
      ${page === 0 ? equippedPreviewHtml(unit) : ""}
    </div>

    <div class="ud-main">
      <h3 class="ud-page">&lt; ${escapeHtml(PAGES[page])} &gt;</h3>
      <p class="ud-pager">
        Page ${page + 1}/${PAGES.length} (LEFT / RIGHT) &middot;
        Unit ${index + 1}/${entries.length} (UP / DOWN)
      </p>
      <div class="ud-body">${PAGE_RENDERERS[page](unit)}</div>
    </div>
  `;
}

// ==========================================
// TOOLTIP (RT)
// ==========================================

const TIPS = {
  Level: "Current level. The number in brackets is the level before the last promotion.",
  Exp: "Experience toward the next level. Every 100 is a level.",
  HP: "Hit points. At 0 the unit is removed.",
  Str: "Strength. Raises the damage of physical weapons.",
  Mag: "Magic. Raises the damage of tomes and the power of staves.",
  Skill: "Skill. Raises hit and critical chance.",
  Speed: "Speed. Sets attack speed and avoid. 4 more than the enemy means a double attack.",
  Luck: "Luck. Raises avoid and hit, and lowers the enemy's critical chance.",
  Defense: "Defense. Reduces damage from physical attacks.",
  Resistance: "Resistance. Reduces damage from magic.",
  Movement: "How many movement points the unit has each turn.",
  Con: "Constitution. Weapon weight above this slows the unit's attack speed.",
  Status: "Status effects on the unit, such as poison, sleep or stone."
};

function tipText(tip) {
  if (TIPS[tip]) return TIPS[tip];
  if (tip === "NONE") return "No special effect.";
  if (/ rank$/.test(tip)) {
    return `${tip}. Higher ranks allow stronger weapons. The number is weapon EXP. "---" means the class can't use it.`;
  }

  return tip;
}

let tipContext = null;
let tipItems = [];
let tipIndex = 0;

function getTipBox() {
  let box = getPanel().querySelector(".ud-tip");

  if (!box) {
    box = document.createElement("div");
    box.className = "ud-tip";
    getPanel().appendChild(box);
  }

  return box;
}

function showTip() {
  tipItems.forEach((el, i) =>
    el.classList.toggle("ud-tip-selected", i === tipIndex)
  );

  const current = tipItems[tipIndex];

  current.scrollIntoView({ block: "nearest" });
  getTipBox().textContent = tipText(current.dataset.tip);
  getTipBox().style.display = "block";
}

// The nearest element in the direction pressed.
function moveTip(dx, dy) {
  const from = tipItems[tipIndex].getBoundingClientRect();
  const fx = from.left + from.width / 2;
  const fy = from.top + from.height / 2;

  let best = -1;
  let bestScore = Infinity;

  tipItems.forEach((el, i) => {
    if (i === tipIndex) return;

    const r = el.getBoundingClientRect();
    const ox = r.left + r.width / 2 - fx;
    const oy = r.top + r.height / 2 - fy;
    const along = dx ? ox * dx : oy * dy;
    const across = Math.abs(dx ? oy : ox);

    if (along < 4) return;

    const score = along + across * 2;

    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });

  if (best === -1) return;

  tipIndex = best;
  showTip();
}

function openTip() {
  if (tipContext || !panel) return;

  tipItems = [...panel.querySelectorAll(".ud-body [data-tip]")];

  if (tipItems.length === 0) return;

  tipIndex = 0;
  showTip();

  tipContext = pushInputContext({
    up: () => moveTip(0, -1),
    down: () => moveTip(0, 1),
    left: () => moveTip(-1, 0),
    right: () => moveTip(1, 0),
    select() {},
    back: () => closeTip(),
    lt() {},
    rt() {}
  });
}

function closeTip() {
  if (tipContext) {
    popInputContext(tipContext);
    tipContext = null;
  }

  tipItems.forEach(el => el.classList.remove("ud-tip-selected"));
  tipItems = [];

  const box = panel?.querySelector(".ud-tip");

  if (box) box.style.display = "none";
}

// ==========================================
// INPUT
// ==========================================

function changePage(step) {
  page = (page + step + PAGES.length) % PAGES.length;
  render();
}

function changeUnit(step) {
  index = (index + step + entries.length) % entries.length;
  render();
}

const handlers = {
  up: () => changeUnit(-1),
  down: () => changeUnit(1),
  left: () => changePage(-1),
  right: () => changePage(1),
  select() {},
  back: () => closeUnitDetails(),
  lt() {},
  rt: () => openTip()
};

// ==========================================
// OPEN / CLOSE
// ==========================================

// Opens the panel on `unit`. The list is that unit's team, in the order
// the UNITS panel uses. Enemies hidden by fog are left out.
export function openUnitDetails(unit) {
  if (!unit) return false;

  entries = getOrderedUnits(unit.team)
    .filter(entry => !isUnitHidden(entry.unit, entry.x, entry.y));
  index = entries.findIndex(entry => entry.unit === unit);

  if (index === -1) {
    entries = [];
    return false;
  }

  page = 0;

  getPanel().style.display = "grid";
  render();

  if (inputContext) popInputContext(inputContext);
  inputContext = pushInputContext(handlers);

  return true;
}

// The cursor goes to the unit that was last on screen.
export function closeUnitDetails() {
  closeTip();
  if (inputContext) {
    popInputContext(inputContext);
    inputContext = null;
  }

  if (panel) panel.style.display = "none";

  const last = entries[index];

  entries = [];

  if (last) gameCursor?.moveToTarget(last);
}