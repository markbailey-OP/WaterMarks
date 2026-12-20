import { gameGrid, turn, TEAM_COLORS, TEAM_NAMES, TEAM_COUNT } from "../gameState.js";
import { pushInputContext, popInputContext } from "../input.js";
import { escapeHtml } from "../utils.js";
import { getStatRows, touchStats } from "../stats.js";

// ==========================================
// STATISTICS SCREEN (end of game)
// ==========================================

let panel = null;
let inputContext = null;
let result = null;
let teams = [];
let teamIndex = 0;
let onCloseCallback = null;

const prettyClass = name => String(name).replace(/([a-z])([A-Z])/g, "$1 $2");

// Where a row belongs for its team: a stronghold the team still owns, or
// "Homeless" (home lost, captured, destroyed, or never had one).
function placeOf(row) {
  const tile = row.home && gameGrid[row.home.y]?.[row.home.x];
  const holds = tile && tile.owner === row.team &&
    (tile.name === "Fort" || tile.name === "Cave" || tile.name === "Throne");

  if (!holds) return { order: 1000, label: "Homeless", tile: null };

  if (tile.name === "Throne") return { order: 0, label: "Throne", tile };

  const number = tile.index ?? 99;

  return tile.name === "Fort"
    ? { order: 10 + number, label: `Fort ${tile.index ?? "?"}`, tile }
    : { order: 200 + number, label: `Cave ${tile.index ?? "?"}`, tile };
}

// "(17) 20": the stronghold's recorded level when it has one.
function levelLabel(row, tile) {
  const recorded = tile?.unitLevels?.[row.className];
  const level = recorded ?? row.level;
  const prior = tile?.promotions?.[row.className]?.fromLevel ?? row.prior;

  return prior !== null && prior !== undefined ? `(${prior}) ${level}` : String(level);
}

function teamHtml(team) {
  const groups = new Map();
  const total = { kills: 0, deaths: 0, gold: 0 };

  for (const row of getStatRows().filter(r => r.team === team)) {
    const place = placeOf(row);

    if (!groups.has(place.label)) groups.set(place.label, { place, list: [] });

    groups.get(place.label).list.push({ row, place });

    total.kills += row.kills;
    total.deaths += row.deaths;
    total.gold += row.gold;
  }

  const body = [...groups.values()]
    .sort((a, b) => a.place.order - b.place.order)
    .map(group => `
      <tr class="ss-group"><th colspan="5">${escapeHtml(group.place.label)}</th></tr>
      ${group.list
        .sort((a, b) => a.row.className.localeCompare(b.row.className))
        .map(({ row, place }) => `
          <tr>
            <td>${escapeHtml(prettyClass(row.className))}</td>
            <td>${escapeHtml(levelLabel(row, place.tile))}</td>
            <td>${row.kills}</td>
            <td>${row.deaths}</td>
            <td>${row.gold}</td>
          </tr>`).join("")}
    `).join("");

  return `
    <table class="units-table ss-table">
      <thead>
        <tr><th>Unit</th><th>Level</th><th>Kills</th><th>Deaths</th><th>Gold</th></tr>
      </thead>
      <tbody>${body || `<tr><td colspan="5">No units.</td></tr>`}</tbody>
      <tfoot>
        <tr class="ss-total">
          <td>Total</td><td></td>
          <td>${total.kills}</td><td>${total.deaths}</td><td>${total.gold}</td>
        </tr>
      </tfoot>
    </table>`;
}

function getPanel() {
  if (panel) return panel;

  panel = document.createElement("div");
  panel.id = "statsScreen";
  panel.style.display = "none";

  Object.assign(panel.style, {
    position: "fixed",
    top: "0",
    right: "0",
    bottom: "0",
    left: "0",
    zIndex: "9500",
    boxSizing: "border-box",
    flexDirection: "column",
    padding: "12px",
    background: "var(--surface-bg, #eee)",
    color: "var(--text-main, #222)"
  });

  document.body.appendChild(panel);

  return panel;
}

function render() {
  const element = getPanel();
  const team = teams[teamIndex];

  element.innerHTML = `
    <div class="ss-head">
      <h2 style="color:${TEAM_COLORS[result.winner] ?? "inherit"}">
        ${escapeHtml(TEAM_NAMES[result.winner])} wins!
      </h2>
      <span>Turn ${turn}</span>
    </div>
    <h3 class="ss-team" style="color:${TEAM_COLORS[team] ?? "inherit"}">
      &lt; ${escapeHtml(TEAM_NAMES[team])} &gt;
    </h3>
    <p class="ss-pager">Team ${teamIndex + 1}/${teams.length} (LEFT / RIGHT) &middot; BACK to close</p>
    <div class="ss-scroll">${teamHtml(team)}</div>
  `;
}

function changeTeam(step) {
  teamIndex = (teamIndex + step + teams.length) % teams.length;
  render();
}

function scrollBy(step) {
  const box = getPanel().querySelector(".ss-scroll");

  if (box) box.scrollTop += step * 40;
}

const handlers = {
  up: () => scrollBy(-1),
  down: () => scrollBy(1),
  left: () => changeTeam(-1),
  right: () => changeTeam(1),
  select() {},
  back: () => closeStatsScreen(),
  lt: () => changeTeam(-1),
  rt: () => changeTeam(1)
};

// result: { winner, ... } from victory.js.
export function openStatsScreen(gameResult, onClose = null) {
  result = gameResult;
  onCloseCallback = onClose;

  // Units still on the map get a row even if they never fought.
  for (const row of gameGrid) {
    for (const tile of row) if (tile?.unit) touchStats(tile.unit);
  }

  const present = new Set(getStatRows().map(r => r.team));

  teams = [];

  for (let team = 1; team <= TEAM_COUNT; team++) {
    if (present.has(team)) teams.push(team);
  }

  if (teams.length === 0) teams = [result.winner];

  teamIndex = Math.max(0, teams.indexOf(result.winner));

  getPanel().style.display = "flex";
  render();

  if (inputContext) popInputContext(inputContext);
  inputContext = pushInputContext(handlers);
}

export function closeStatsScreen() {
  if (inputContext) {
    popInputContext(inputContext);
    inputContext = null;
  }

  if (panel) panel.style.display = "none";

  const callback = onCloseCallback;

  onCloseCallback = null;
  callback?.();
}