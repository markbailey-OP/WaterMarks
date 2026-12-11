import { gameGrid, TEAM_COLORS, TEAM_NAMES } from "../gameState.js";
import { pushInputContext, popInputContext } from "../input.js";
import { escapeHtml } from "../utils.js";
import { CLASS_DATA } from "../units.js";
import { MAX_INVENTORY } from "../inventory.js";
import { getAvailableUnits, getRecordedLevelLabel } from "../strongholds.js";
import { peekArmoryItems, getStatRecord, STAT_BOOST_LIMIT } from "../armory.js";

// ==========================================
// LAYOUT
// ==========================================

// [left stat column, right stat column] per row. "power" is Str or Mag.
const STAT_ROWS = [
  ["hp", "growth"],
  ["power", "skl"],
  ["spd", "lck"],
  ["def", "res"],
  ["move", "con"]
];

const STAT_NAMES = {
  hp: "HP", growth: "Gro", skl: "Skl", spd: "Spd", lck: "Lck",
  def: "Def", res: "Res", move: "Mov", con: "Con"
};

const SCROLL_STEP = 40;

// ==========================================
// STATE
// ==========================================

let panel = null;
let inputContext = null;
let listTeam = 1;
let pages = [];          // { tile, x, y }
let page = 0;
let onBackCallback = null;

// ==========================================
// DATA
// ==========================================

// The team's forts in index order, then its throne.
function collectPages(team) {
  const list = [];

  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      const tile = gameGrid[y][x];

      if (tile?.owner !== team) continue;
      if (tile.name === "Fort" || tile.name === "Throne") list.push({ tile, x, y });
    }
  }

  const isThrone = entry => entry.tile.name === "Throne";

  return list.sort((a, b) =>
    isThrone(a) - isThrone(b) || (a.tile.index ?? 0) - (b.tile.index ?? 0)
  );
}

const pageTitle = entry =>
  entry.tile.name === "Throne" ? "Throne" : `Fort ${entry.tile.index ?? ""}`;

// The same classes the shop's armory offers for this stronghold.
function classesOf(team, tile) {
  if (tile.name === "Throne") {
    return tile.promotions?.GreatLord ? ["Lord", "GreatLord"] : ["Lord"];
  }

  return getAvailableUnits(team, tile);
}

function statLabel(className, key) {
  if (key === "power") return CLASS_DATA[className]?.stat === "mag" ? "Mag" : "Str";

  return STAT_NAMES[key];
}

// ==========================================
// RENDERING
// ==========================================

function classBlock(tile, className) {
  const kit = peekArmoryItems(tile, className);
  const record = getStatRecord(tile, className);
  const gains = record.gains ?? {};
  const stat = key => (key ? `${statLabel(className, key)} +${gains[key] ?? 0}` : "");
  const count = Math.max(MAX_INVENTORY, STAT_ROWS.length);

  const rows = Array.from({ length: count }, (_, i) => {
    const [left, right] = STAT_ROWS[i] ?? [];

    return `
      <tr>
        <td></td>
        <td>${escapeHtml(kit[i]?.name ?? "-")}</td>
        <td>${escapeHtml(stat(left))}</td>
        <td>${escapeHtml(stat(right))}</td>
      </tr>`;
  }).join("");

  return `
    <tbody class="fl-class">
      <tr class="fl-head">
        <th>${escapeHtml(className)} ${escapeHtml(getRecordedLevelLabel(tile, className))}</th>
        <th>Kit</th>
        <th>Stats (${record.count ?? 0}/${STAT_BOOST_LIMIT})</th>
        <th></th>
      </tr>
      ${rows}
    </tbody>`;
}

function getPanel() {
  if (panel) return panel;

  panel = document.createElement("div");
  panel.id = "fortsList";
  panel.style.display = "none";

  // Overlay of the canvas, set here so it can't depend on stylesheet order.
  Object.assign(panel.style, {
    position: "absolute",
    top: "10px",
    left: "50%",
    transform: "translateX(-50%)",
    zIndex: "2500",
    flexDirection: "column",
    width: "min(calc(100% - 20px), 520px)",
    maxHeight: "calc(100% - 20px)",
    boxSizing: "border-box",
    overflow: "hidden"
  });

  panel.innerHTML = `
    <h3 class="fl-title"></h3>
    <p class="fl-pager"></p>
    <div class="fl-scroll"></div>
  `;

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
  const title = element.querySelector(".fl-title");
  const pager = element.querySelector(".fl-pager");
  const scroll = element.querySelector(".fl-scroll");

  title.style.color = TEAM_COLORS[listTeam] ?? "inherit";

  if (pages.length === 0) {
    title.textContent = `${TEAM_NAMES[listTeam]} Forts`;
    pager.textContent = "";
    scroll.innerHTML = "<p>No forts.</p>";
    return;
  }

  const entry = pages[page];
  const classes = classesOf(listTeam, entry.tile);

  title.textContent = `${TEAM_NAMES[listTeam]} ${pageTitle(entry)}`;
  pager.textContent = `Page ${page + 1}/${pages.length}  (LT / RT)`;

  scroll.innerHTML = classes.length
    ? `<table class="forts-table">${classes.map(name => classBlock(entry.tile, name)).join("")}</table>`
    : "<p>No units offered.</p>";

  scroll.scrollTop = 0;
}

// ==========================================
// INPUT
// ==========================================

function changePage(step) {
  if (pages.length === 0) return;

  page = (page + step + pages.length) % pages.length;
  render();
}

function scrollBy(step) {
  const scroll = getPanel().querySelector(".fl-scroll");

  scroll.scrollTop += step * SCROLL_STEP;
}

const handlers = {
  up: () => scrollBy(-1),
  down: () => scrollBy(1),
  left: () => changePage(-1),
  right: () => changePage(1),
  select() {},
  back: () => {
    const callback = onBackCallback;

    closeFortsList();
    callback?.();
  },
  lt: () => changePage(-1),
  rt: () => changePage(1)
};

// ==========================================
// OPEN / CLOSE
// ==========================================

// startTile: open on that fort's page if it is one of the team's.
export function openFortsList(team, onBack = null, startTile = null) {
  listTeam = team;
  pages = collectPages(team);
  page = Math.max(0, pages.findIndex(entry => entry.tile === startTile));
  onBackCallback = onBack;

  getPanel().style.display = "flex";
  render();

  if (inputContext) popInputContext(inputContext);
  inputContext = pushInputContext(handlers);
}

export function closeFortsList() {
  if (inputContext) {
    popInputContext(inputContext);
    inputContext = null;
  }

  if (panel) panel.style.display = "none";

  pages = [];
  onBackCallback = null;
}