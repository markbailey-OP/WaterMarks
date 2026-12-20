import * as Items from "../items/index.js";
import { CLASS_DATA } from "../units.js";
import {
  gameGrid,
  gameCursor,
  getGold,
  setGold,
  getUnitPosition,
  getRosterType
} from "../gameState.js";
import { pushInputContext, popInputContext } from "../input.js";
import {
  MAX_INVENTORY,
  addItem,
  equipNextAvailableWeapon
} from "../inventory.js";
import {
  ARMORY_COST_MULTIPLIER,
  getArmoryCost,
  getArmory,
  getArmoryItems,
  canReplace,
  itemKey,
  addToArmory,
  replaceInArmory,
  STAT_BOOST_LIMIT,
  getStatRecord,
  getStatBoostCost,
  describeStatGains,
  addStatBoost
} from "../armory.js";
import { 
  isPromoted,
  getClassTier
} from "../exp.js";
import {
  addPurchasedClassToFort,
  getAvailableUnits,
  getUnitWeight,
  isUnitUnlocked,
  promoteUnit
} from "../strongholds.js";
import { getPendingMove } from "./attackState.js";
import { isMonster, getWeaponClassLock } from "../combat.js";
import { escapeHtml, showToast } from "../utils.js";
import { isPromotionItem, getPromotionClasses, canPromoteWith } from "../promotion.js";
import { promotionLayoutHtml, syncPromotionPreview } from "./promotionPreview.js";

// ==========================================
// CONSTANTS
// ==========================================

// Unit price = population weight x this value.
const UNIT_PRICE_PER_WEIGHT = 1000;

const ITEM_CATEGORIES = [
  ["Sword", "Swords"],
  ["Lance", "Lances"],
  ["Axe", "Axes"],
  ["Bow", "Bows"],
  ["Anima", "Anima"],
  ["Light", "Light"],
  ["Dark", "Dark"],
  ["Staff", "Staves"],
  ["Consumable", "Consumables"],
  ["Promo", "Promo"],
  ["Stat", "Stats"]
];

// Classes that can never be bought.
// Classes that can never be bought.
const NEVER_BUYABLE = new Set([
  "Lord", "GreatLord", "Fleet", "Phantom", 
  "GorgonEgg",  "DemonKing"
]);

// Middle-tier classes. Like promoted classes, they only become
// available once the team has promoted a unit into them (or used a brace).
const PROMOTION_ONLY = new Set([
  "Cavalier", "Knight", "Fighter", "Pirate", "Mage", "Monk", "Shaman", "Priest",
  "WyvernRider", "PegasusKnight", "Mercenary", "Myrmidon", "Soldier",
  "DracoZombie", "Manakete"
]);

// Don't show certain items in the shop if you can't use them
  const lockAllows = (entry, className) => {
  const lock = getWeaponClassLock(new entry.Cls());
  return !lock || lock.includes(className);
};

function canBuyUnit(team, className) {
  if (NEVER_BUYABLE.has(className)) return false;

  const monster = isMonster({ className });

  // Monster teams buy monsters, human teams buy humans.
  if (monster !== (getRosterType(team) === "monster")) return false;

  const needsUnlock =
  PROMOTION_ONLY.has(className) ||
  isPromoted({ className }) ||
  (
    monster &&
    getClassTier(className) >= 1 &&
    className !== "Brigand"
  );

  return needsUnlock ? isUnitUnlocked(team, className) : true;
}

// ==========================================
// TILE HELPERS (used by the other menus)
// ==========================================

export function isShopTile(x, y) {
  return gameGrid[y]?.[x]?.name === "Shop";
}

// ==========================================
// CATALOGS
// ==========================================

let itemCatalog = null;

// Every purchasable item, built once from the item classes.
// Gems and items with no numeric worth (unobtainable) are excluded.
export function getItemCatalog() {
  if (itemCatalog) return itemCatalog;

  itemCatalog = [];

  for (const Cls of Object.values(Items)) {
    if (typeof Cls !== "function") continue;

    let sample;

    try {
      sample = new Cls();
    } catch {
      continue;
    }

    if (!(sample instanceof Items.Item)) continue;
    if (!sample.name || sample.name === "NULL") continue;
    if (/\bGem$/i.test(sample.name)) continue;
    // Ballistae are map objects — bought/upgraded only via the BALLISTAE shop section.
    if (/ballista/i.test(sample.name)) continue;
    if (!Number.isFinite(sample.worth) || sample.worth <= 0) continue;

    itemCatalog.push({
      Cls,
      name: sample.name,
      type: sample.statBoost
        ? "Stat" : isPromotionItem(sample) 
        ? "Promo" : sample.type,
      rank: sample.rank,
      price: sample.worth
    });
  }

  itemCatalog.sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));

  return itemCatalog;
}

function getCategoryItems(type) {
  return getItemCatalog().filter(entry => entry.type === type);
}

export function getUnitPrice(className) {
  return Math.round(getUnitWeight(className) * UNIT_PRICE_PER_WEIGHT);
}

export function getPurchasableUnits(team) {
  return Object.keys(CLASS_DATA)
    .filter(name => canBuyUnit(team, name))
    .filter(name => !dragonIsPlaced(team, name))
    .map(name => ({ name, price: getUnitPrice(name) }))
    .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));
}

const DRAGONS = new Set(["Manakete", "DracoZombie"]);

// A dragon can sit on only one of the team's forts at a time. Losing that
// fort resets its roster, which frees the dragon for another fort.
function dragonIsPlaced(team, className) {
  if (!DRAGONS.has(className)) return false;

  for (const row of gameGrid) {
    for (const tile of row) {
      if (
        tile?.name === "Fort" && tile.owner === team &&
        getAvailableUnits(team, tile).includes(className)
      ) {
        return true;
      }
    }
  }

  return false;
}

// Owned forts that do not yet offer this unit, in index order.
function getEligibleForts(team, className) {
  if (dragonIsPlaced(team, className)) return [];
  const forts = [];

  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      const tile = gameGrid[y][x];

      if (tile?.name !== "Fort" || tile.owner !== team) continue;
      if (getAvailableUnits(team, tile).includes(className)) continue;

      forts.push({ x, y, index: tile.index ?? 0 });
    }
  }

  return forts.sort((a, b) => a.index - b.index);
}

// Ballista tiles occupied by a unit of this team (any class).
// Target type must be different from the current ballista and cannot
// downgrade to the basic Ballista once upgraded.
export function getEligibleBallistas(team, targetName) {
  const list = [];

  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      const tile = gameGrid[y][x];
      const occupant = tile?.unit;
      const current = tile?.ballista;

      if (!current || !occupant || occupant.team !== team) continue;
      if (current.name === targetName) continue;
      // Once upgraded away from basic, never return to basic Ballista.
      if (targetName === "Ballista" && current.name !== "Ballista") continue;
      // Basic can upgrade to iron/killer; iron/killer can switch between each other.
      if (
        current.name !== "Ballista" &&
        targetName !== "Iron Ballista" &&
        targetName !== "Killer Ballista"
      ) {
        continue;
      }

      list.push({ x, y });
    }
  }

  return list;
}

// Cost to restore all missing uses: worth * missing / maxUses.
// Example: Ballista (worth 1000, max 5) at 0 uses → 1000; at 1 use → 800.
export function getBallistaReloadCost(ballista) {
  if (!ballista) return 0;
  const maxUses = Number.isFinite(ballista.maxUses) && ballista.maxUses > 0
    ? ballista.maxUses
    : (Number.isFinite(ballista.uses) ? ballista.uses : 5);
  const uses = Number.isFinite(ballista.uses) ? Math.max(0, ballista.uses) : 0;
  const missing = Math.max(0, maxUses - uses);
  if (missing <= 0) return 0;
  const worth = Number.isFinite(ballista.worth) && ballista.worth > 0
    ? ballista.worth
    : 1000;
  return Math.floor(worth * missing / maxUses/2); //reloading costs half.
}

// Ballistae on tiles occupied by this team that are missing at least one use.
function getEligibleBallistasForReload(team) {
  const list = [];

  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      const tile = gameGrid[y][x];
      const occupant = tile?.unit;
      const current = tile?.ballista;

      if (!current || !occupant || occupant.team !== team) continue;
      const cost = getBallistaReloadCost(current);
      if (cost <= 0) continue;

      list.push({ x, y, cost });
    }
  }

  return list;
}

// ==========================================
// STATE
// ==========================================

let menuElement = null;
let inputContext = null;

let shopUser = null;
let userPosition = null;
let onCloseCallback = null;

let screen = "root";
let category = null;
let message = "";
let selectedIndex = 0;

// Unit purchase waiting for a fort: { className, price, forts, index }
let pending = null;
// True once anything was bought or sold this visit.
let transacted = false;
// Set while a brace is placing a free unit at a fort: { onDone }
let braceMode = null;
// Set while a chest item is being placed for free: { item, onDone }
let grantMode = null;

// ==========================================
// INPUT
// ==========================================

function setInput(handlers) {
  if (inputContext) {
    popInputContext(inputContext);
    inputContext = null;
  }

  if (handlers) inputContext = pushInputContext(handlers);
}

const menuInput = {
  up: () => moveSelection(-1),
  left: () => moveSelection(-1),
  down: () => moveSelection(1),
  right: () => moveSelection(1),
  select: () => getButtons()[selectedIndex]?.click(),
  back: () => goBack()
};

const fortTargetInput = {
  up: () => cycleFort(-1),
  left: () => cycleFort(-1),
  down: () => cycleFort(1),
  right: () => cycleFort(1),
  select: () => selectFort(),
  back: () => cancelTargeting()
};

// Same navigation as forts; selection confirms a ballista upgrade.
const ballistaTargetInput = {
  up: () => cycleFort(-1),
  left: () => cycleFort(-1),
  down: () => cycleFort(1),
  right: () => cycleFort(1),
  select: () => selectBallistaUpgrade(),
  back: () => cancelTargeting()
};

// Cycles units that can use the promotion item being bought.
const promoTargetInput = {
  up: () => cycleFort(-1),
  left: () => cycleFort(-1),
  down: () => cycleFort(1),
  right: () => cycleFort(1),
  select: () => selectPromoUnit(),
  back: () => cancelTargeting()
};

// ==========================================
// MENU ELEMENT AND NAVIGATION
// ==========================================

function getMenuElement() {
  if (menuElement) return menuElement;

  menuElement = document.createElement("div");
  menuElement.id = "shopMenu";
  menuElement.style.display = "none";

  // Inside the canvas area, not the page.
  (document.getElementById("gameArea") ?? document.body)
    .appendChild(menuElement);

  menuElement.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const index = getButtons().indexOf(button);

    if (index !== -1) {
      selectedIndex = index;
      updateHighlight();
    }

    handleAction(button.dataset.action, button);
  });

  return menuElement;
}

function getButtons() {
  if (!menuElement) return [];

  return [...menuElement.querySelectorAll("button")].filter(
    button => button.getClientRects().length > 0 && !button.disabled
  );
}

// Scrolls only the shop list (never the page) so the button stays visible.
function scrollToSelected(button) {
  const body = menuElement?.querySelector(".shop-body");

  if (!body || !body.contains(button) || body.clientHeight === 0) return;

  if (selectedIndex === 0) {
    body.scrollTop = 0;
    return;
  }

  const top = button.offsetTop;
  const bottom = top + button.offsetHeight;
  const margin = 4;

  if (top < body.scrollTop) {
    body.scrollTop = top - margin;
  } else if (bottom > body.scrollTop + body.clientHeight) {
    body.scrollTop = bottom - body.clientHeight + margin;
  }
}

function updateHighlight() {
  const buttons = getButtons();

  if (buttons.length === 0) return;

  selectedIndex = Math.max(0, Math.min(selectedIndex, buttons.length - 1));

  buttons.forEach((button, index) => {
    button.classList.toggle("menu-option-selected", index === selectedIndex);
  });

  scrollToSelected(buttons[selectedIndex]);
  syncPromotionPreview(menuElement, pending?.target, buttons[selectedIndex]);
}

function moveSelection(step) {
  const buttons = getButtons();

  if (buttons.length === 0) return;

  selectedIndex = (selectedIndex + step + buttons.length) % buttons.length;
  updateHighlight();
}

function setScreen(next, nextCategory = category) {
  screen = next;
  category = nextCategory;
  message = "";
  selectedIndex = 0;
}

function showMenu() {
  getMenuElement().style.display = "flex";
  updateHighlight();   // the buttons only have layout once it is visible
}

function hideMenu() {
  if (menuElement) menuElement.style.display = "none";
}

// ==========================================
// RENDERING
// ==========================================

function button(action, label, { data = {}, unavailable = false, disabled = false } = {}) {
  const attributes = Object.entries(data)
    .map(([key, value]) => `data-${key}="${escapeHtml(value)}"`)
    .join(" ");

  return `
    <button type="button" data-action="${action}" ${attributes}
            ${disabled ? "disabled" : ""}
            class="${unavailable || disabled ? "shop-unavailable" : ""}">
      ${escapeHtml(label)}
    </button>`;
}

function render(keepSelection = false) {
  const element = getMenuElement();
  const unit = shopUser;

  if (!unit) return;

  const team = unit.team;
  const gold = getGold(team);

  let title = "SHOP";
  let body = "";

  switch (screen) {
    case "root":
	  body =
	    button("buy", "BUY") +
	    button("leave", "LEAVE");
	  break;

    case "buy":
      title = "BUY";
      body =
        button("buy-items", "ARMORY") +
        button("buy-units", "UNITS") +
        button("buy-ballistae", "BALLISTAE") +
        button("back", "BACK");
      break;

    case "categories":
      title = "ARMORY";
      body =
        ITEM_CATEGORIES.map(([type, label]) =>
          button("category", `${label} (${getCategoryItems(type).length})`, {
            data: { key: type }
          })
        ).join("") +
        button("back", "BACK");
      break;

	case "items": {
	  const label = ITEM_CATEGORIES.find(([type]) => type === category)?.[1];
	  const stat = category === "Stat";
	  const promo = category === "Promo";
	  const factor = stat || promo ? 1 : ARMORY_COST_MULTIPLIER;
	
	  title = label ? label.toUpperCase() : "ITEMS";
	
	  body =
	    (stat
	      ? `<p class="shop-sub">Boosts a class's future spawns. ` +
	        `Repeats of the same booster cost more. Base price shown.</p>`
                     : promo
          ? `<p class="shop-sub">Pick a unit on the map that can use it. ` +
            `It promotes right away.</p>`
	        : `<p class="shop-sub">Adds to a unit's default kit at a fort. ` +
	          `Cost: ${ARMORY_COST_MULTIPLIER}x worth.</p>`) +
	    getCategoryItems(category).map((entry, index) =>
	      button(
	        "buy-item",
	        `${entry.name}${entry.rank ? ` (${entry.rank})` : ""} - ${entry.price * factor}G`,
	        {
	          data: { index },
    	      unavailable: !stat && gold < entry.price * factor
	        }
	      )
	    ).join("") +
	    button("back", "BACK");
	  break;
	}

    case "units": {
      title = "BUY UNITS";

      body =
        `<p class="shop-sub">Adds a unit type to one of your forts.</p>` +
        getPurchasableUnits(team).map(entry =>
          button("buy-unit", `${entry.name} - ${entry.price}G`, {
            data: { unit: entry.name },
            unavailable: gold < entry.price
          })
        ).join("") +
        button("back", "BACK");
      break;
    }

    case "ballistae": {
      title = "BALLISTAE";
      body =
        `<p class="shop-sub">Select a ballista occupied by your unit on the map.</p>` +
        button("reload-ballista", "RELOAD", {
          unavailable: getEligibleBallistasForReload(team).length === 0
        }) +
        button("buy-ballista", "IRON BALLISTA - 3000G", {
          data: { ballista: "Iron Ballista", price: 3000 },
          unavailable: gold < 3000
        }) +
        button("buy-ballista", "KILLER BALLISTA - 5000G", {
          data: { ballista: "Killer Ballista", price: 5000 },
          unavailable: gold < 5000
        }) +
        button("back", "BACK");
      break;
    }
    
    case "armory-units": {
  const tile = armoryFort();

  title = "SELECT UNIT";
  body =
    `<p class="shop-sub">${escapeHtml(strongholdLabel(tile))}: ` +
    `${escapeHtml(pending?.entry.name)}</p>` +
    (tile
      ? getArmoryClasses(team, tile).filter(name => lockAllows(pending.entry, name))
      : []
    ).map(name =>
      button("armory-unit", name, { data: { unit: name } })
    ).join("") +
    button("back", "BACK");
  break;
}
	
	case "armory-mode": {
	  const tile = armoryFort();
	  const item = new pending.entry.Cls();
	  const list = tile ? getArmory(tile, pending.className) : [];
	  const kit = tile ? getArmoryItems(tile, pending.className) : [];
	  const cost = pending.free ? 0 : getArmoryCost(item);
	
	  const replaceable = kit.some(old =>
	    canReplace(old, item) && itemKey(old) !== itemKey(item)
	  );
	
	  title = pending.className.toUpperCase();
	  body =
	    `<p class="shop-sub">Kit ${list.length}/${MAX_INVENTORY}: ` +
	    `${escapeHtml(kit.map(old => old?.name ?? "?").join(", ") || "empty")}</p>` +
	    button("armory-add", `ADD - ${cost}G`, {
	      disabled: list.length >= MAX_INVENTORY,
	      unavailable: gold < cost
	    }) +
	    button("armory-replace", "REPLACE", { disabled: !replaceable }) +
	    button("back", "BACK");
	  break;
	}
	
	case "armory-old": {
	  const tile = armoryFort();
	  const item = new pending.entry.Cls();
	  const kit = tile ? getArmoryItems(tile, pending.className) : [];
	
	  title = "REPLACE";
	  body =
	    `<p class="shop-sub">Replace with ${escapeHtml(item.name)}.</p>` +
	    kit.map((old, index) => {
	      const ok = canReplace(old, item) && itemKey(old) !== itemKey(item);
	      const cost = pending.free ? 0 : getArmoryCost(item, old);
	
	      return button(
	        "armory-swap",
	        ok ? `${old.name} - ${cost}G` : `${old?.name ?? "?"} (can't)`,
	        { data: { index }, disabled: !ok, unavailable: ok && gold < cost }
	      );
	    }).join("") +
	    button("back", "BACK");
	  break;
	}
	
	case "stat-buy": {
  const tile = armoryFort();
  const item = new pending.entry.Cls();
  const record = getStatRecord(tile, pending.className);
  const cost = getStatBoostCost(item, record);
  const full = record.count >= STAT_BOOST_LIMIT;

  title = pending.className.toUpperCase();
  body =
    `<p class="shop-sub">${escapeHtml(item.name)}: ${escapeHtml(item.effect)}</p>` +
    `<p class="shop-sub">Boosters ${record.count}/${STAT_BOOST_LIMIT}. ` +
    `Now: ${escapeHtml(describeStatGains(record))}</p>` +
    button("stat-confirm", full ? "LIMIT REACHED" : `BUY - ${cost}G`, {
      disabled: full,
      unavailable: gold < cost
    }) +
    button("back", "BACK");
  break;
}

    case "promo-warn":
      title = "PROMOTE";
      body =
        `<p>This will end ${escapeHtml(pending?.target?.className)}'s action. Continue?</p>` +
        button("promo-yes", "YES") +
        button("promo-no", "NO");
      break;

    case "promo-classes": {
      const target = pending?.target;

      title = "PROMOTE TO";
      body =
        `<p class="shop-sub">${escapeHtml(target?.className)}: ` +
        `${escapeHtml(pending?.entry.name)} (${escapeHtml(pending?.entry.price)}G)</p>` +
        promotionLayoutHtml(
          getPromotionClasses(target).map(name =>
            button("promo-class", name, { data: { class: name } })
          ).join("") +
          button("back", "BACK")
        );
      break;
    }
    
    case "grant-skip":
      title = "CHEST";
      body =
        `<p>Leave ${escapeHtml(pending?.entry.name)} behind?</p>` +
        button("grant-discard", "DISCARD") +
        button("grant-back", "BACK");
      break;

    case "confirm": {
      const fort = pending?.forts[pending.index];
      const tile = fort ? gameGrid[fort.y][fort.x] : null;

      if (pending?.kind === "ballista") {
        title = "UPGRADE BALLISTA";
        body = `
          <p>Upgrade to ${escapeHtml(pending?.targetName)}?</p>
          <p class="shop-sub">
            Current: ${escapeHtml(tile?.ballista?.name ?? "?")} - ${escapeHtml(pending?.price)}G
          </p>
          ${button("confirm-purchase", "CONFIRM")}
          ${button("cancel-purchase", "CANCEL")}
        `;
      } else if (pending?.kind === "reload") {
        const b = tile?.ballista;
        const uses = b ? `${b.uses ?? 0}/${b.maxUses ?? 5}` : "?";
        title = "RELOAD BALLISTA";
        body = `
          <p>Reload ${escapeHtml(b?.name ?? "ballista")}?</p>
          <p class="shop-sub">
            Uses ${escapeHtml(uses)} → full - ${escapeHtml(pending?.price)}G
          </p>
          ${button("confirm-purchase", "CONFIRM")}
          ${button("cancel-purchase", "CANCEL")}
        `;
      } else {
        title = "PLACE UNIT";
        body = `
          <p>Place ${escapeHtml(pending?.className)} here?</p>
          <p class="shop-sub">
            Fort ${escapeHtml(tile?.index ?? "")} - ${escapeHtml(pending?.price)}G
          </p>
          ${button("confirm-purchase", "CONFIRM")}
          ${button("cancel-purchase", "CANCEL")}
        `;
      }
      break;
    }
  }

  const previousBody = element.querySelector(".shop-body");
  const previousScroll =
    keepSelection && previousBody ? previousBody.scrollTop : 0;

  element.innerHTML = `
    <h3>${escapeHtml(title)}</h3>
    <p class="shop-gold">Gold: ${escapeHtml(gold)}</p>
    ${message ? `<p class="shop-message">${escapeHtml(message)}</p>` : ""}
    <div class="shop-body">${body}</div>
  `;

  const newBody = element.querySelector(".shop-body");
  if (newBody) newBody.scrollTop = previousScroll;

  if (!keepSelection) selectedIndex = 0;

  updateHighlight();
}

// ==========================================
// ACTIONS
// ==========================================

function handleAction(action, target) {
  switch (action) {
    case "buy":
      setScreen("buy");
      render();
      break;

    case "leave":
      closeShop();
      break;

    case "buy-items":
      setScreen("categories");
      render();
      break;

    case "buy-units":
      setScreen("units");
      render();
      break;

    case "buy-ballistae":
      setScreen("ballistae");
      render();
      break;

    case "buy-ballista":
      startBallistaUpgrade(
        target.dataset.ballista,
        Number(target.dataset.price)
      );
      break;

    case "reload-ballista":
      startBallistaReload();
      break;

    case "category":
      setScreen("items", target.dataset.key);
      render();
      break;

    case "buy-item": {
	  const entry = getCategoryItems(category)[Number(target.dataset.index)];
	
	  if (category === "Promo") startPromoTargeting(entry);
	  else startArmoryFort(entry);
	  break;
	}
	
	case "armory-unit":
  pending.className = target.dataset.unit;
  setScreen(pending.entry.type === "Stat" ? "stat-buy" : "armory-mode");
  render();
  break;

case "stat-confirm":
  statBuy();
  break;
	
	case "armory-add":
	  armoryBuy(null);
	  break;
	
	case "armory-replace":
	  setScreen("armory-old");
	  render();
	  break;
	
	case "armory-swap":
	  armoryBuy(Number(target.dataset.index));
	  break;

    case "buy-unit":
      startFortSelection(target.dataset.unit);
      break;
      
    case "promo-yes":
      screen = "promo-classes";
      message = "";
      selectedIndex = 0;
      render();
      break;

    case "promo-no":
      cancelConfirm();
      break;

    case "promo-class":
      promoteWithPurchase(target.dataset.class);
      break;

    case "confirm-purchase":
      confirmPurchase();
      break;

    case "cancel-purchase":
      cancelConfirm();
      break;
      
    case "grant-discard":
      finishGrant(`${pending?.entry.name ?? "The item"} was left behind.`);
      break;

    case "grant-back":
      cancelConfirm();
      break;
 
    case "back":
      goBack();
      break;
  }
}

function goBack() {
  switch (screen) {
    case "root":
      closeShop();
      return;

    case "buy":
      setScreen("root");
      break;

    case "categories":
    case "units":
    case "ballistae":
      setScreen("buy");
      break;

    case "items":
      setScreen("categories");
      break;
      
    case "armory-units":
	  cancelConfirm();   // back to choosing a fort
	  return;
	
	case "armory-mode":
	  setScreen("armory-units");
	  break;
	
	case "armory-old":
	  setScreen("armory-mode");
	  break;
	
	 case "stat-buy":
  setScreen("armory-units");
  break;
  
    case "promo-warn":
    case "promo-classes":
      cancelConfirm();
      return;
      
    case "grant-skip":
      cancelConfirm();
      return;

    case "confirm":
      cancelConfirm();
      return;
  }

  render();
}

// ==========================================
// BUYING UNITS (FORT SELECTION)
// ==========================================

function restoreCursor() {
  if (userPosition) gameCursor.moveToTarget(userPosition);
}

// Every fort this team owns, in index order.
// Every fort and throne this team owns. Forts first, in index order.
function getArmoryForts(team) {
  const forts = [];

  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      const tile = gameGrid[y][x];

      if (
        (tile?.name === "Fort" || tile?.name === "Throne") &&
        tile.owner === team
      ) {
        forts.push({
          x, y,
          index: tile.index ?? 0,
          throne: tile.name === "Throne"
        });
      }
    }
  }

  return forts.sort((a, b) => a.throne - b.throne || a.index - b.index);
}

// Classes that can be bought for at this stronghold. A throne only
// spawns Lords (GreatLord once the throne has recorded that promotion).
function getArmoryClasses(team, tile) {
  if (tile?.name === "Throne") {
    return tile.promotions?.GreatLord ? ["Lord", "GreatLord"] : ["Lord"];
  }

  return getAvailableUnits(team, tile);
}

const strongholdLabel = tile =>
  tile?.name === "Throne" ? "Throne" : `Fort ${tile?.index ?? ""}`;

// The fort tile chosen for the armory purchase.
function armoryFort() {
  const fort = pending?.forts?.[pending.index];

  return fort ? gameGrid[fort.y]?.[fort.x] : null;
}

// Item chosen: now pick a fort with the cursor.
function startArmoryFort(entry) {
  if (!entry || !shopUser) return;

  const forts = getArmoryForts(shopUser.team);

  if (forts.length === 0) {
    message = "You don't own any forts or thrones.";
    render(true);
    return;
  }

  pending = { kind: "armory", entry, forts, index: 0, className: null };
  screen = "targeting";

  hideMenu();
  setInput(fortTargetInput);
  gameCursor.moveToTarget(forts[0]);
}

// oldIndex null = ADD, otherwise REPLACE that record entry.
function armoryBuy(oldIndex) {
  const tile = armoryFort();

  if (!pending || pending.kind !== "armory" || !tile || !shopUser) return;

  const team = shopUser.team;
  const { className } = pending;
  const item = new pending.entry.Cls();
  const key = itemKey(item);
  const old = oldIndex === null
    ? null
    : getArmoryItems(tile, className)[oldIndex];
  const cost = pending.free ? 0 : getArmoryCost(item, old);

  let result;
  let ok = false;

  if (tile.owner !== team) {
    result = "That fort is no longer yours.";
  } else if (getGold(team) < cost) {
    message = "Not enough gold.";
    render(true);
    return;
  } else {
    const done = old
      ? replaceInArmory(tile, className, oldIndex, key)
      : addToArmory(tile, className, key);

    if (!done) {
      result = "Can't do that.";
    } else {
      setGold(team, getGold(team) - cost);
      transacted = true;
      ok = true;

      const price = cost > 0 ? `${cost}G` : "free";

      result = old
        ? `${className}: ${old.name} replaced by ${item.name} (${price}).`
        : `${item.name} added to ${className} (${price}).`;
    }
  }

  // A chest item stays on screen until it is placed or discarded.
  if (grantMode) {
    if (ok) {
      pending = null;
      finishGrant(result);
    } else {
      message = result;
      render(true);
    }
    return;
  }

  pending = null;
  restoreCursor();

  setScreen("items");
  message = result;
  render();
}

// Units of this team the item could promote right now. The shopper comes first.
function getPromoTargets(team, itemName) {
  const list = [];

  for (let y = 0; y < gameGrid.length; y++) {
    for (let x = 0; x < gameGrid[y].length; x++) {
      const unit = gameGrid[y][x]?.unit;

      if (unit && unit.team === team && unit.hp > 0 && canPromoteWith(unit, itemName)) {
        list.push({ x, y, shopper: unit === shopUser });
      }
    }
  }

  return list.sort((a, b) => b.shopper - a.shopper);
}

// Promotion item chosen: the cursor cycles units that can use it.
function startPromoTargeting(entry) {
  if (!entry || !shopUser) return;

  if (getGold(shopUser.team) < entry.price) {
    message = "Not enough gold.";
    render(true);
    return;
  }

  const units = getPromoTargets(shopUser.team, entry.name);

  if (units.length === 0) {
    message = `No unit can use ${entry.name} right now.`;
    render(true);
    return;
  }

  pending = { kind: "promo", entry, forts: units, index: 0, target: null };
  screen = "targeting";

  hideMenu();
  setInput(promoTargetInput);
  gameCursor.moveToTarget(units[0]);
}

// A unit that hasn't acted gets a warning first (defaults to NO).
function selectPromoUnit() {
  if (pending?.kind !== "promo") return;

  const index = pending.forts.findIndex(
    spot => spot.x === gameCursor.x && spot.y === gameCursor.y
  );

  if (index === -1) return;

  const spot = pending.forts[index];
  const unit = gameGrid[spot.y]?.[spot.x]?.unit;

  if (!unit) return;

  pending.index = index;
  pending.target = unit;
  message = "";

  if (unit.hasMoved) {
    screen = "promo-classes";
    selectedIndex = 0;
  } else {
    screen = "promo-warn";
    selectedIndex = 1;
  }

  render(true);
  showMenu();
  setInput(menuInput);
}

// Back to the promotion item list with a message.
function finishPromo(text) {
  pending = null;
  restoreCursor();

  setScreen("items");
  message = text;
  render();
  showMenu();
  setInput(menuInput);
}

// Buys the item and promotes the chosen unit with it at once.
function promoteWithPurchase(className) {
  const entry = pending?.entry;
  const unit = pending?.target;

  if (pending?.kind !== "promo" || !entry || !unit || !shopUser) return;

  const team = shopUser.team;

  if (getGold(team) < entry.price) {
    message = "Not enough gold.";
    render(true);
    return;
  }

  if (!getUnitPosition(unit) || !canPromoteWith(unit, entry.name)) {
    finishPromo("That unit can no longer promote.");
    return;
  }

  // Only the bought item may be spent: the unit's own promotion items are
  // set aside during the promotion and given back afterwards. The bought
  // item never needs a free slot.
  const item = new entry.Cls();
  const kept = (unit.inventory ?? []).filter(isPromotionItem);

  unit.inventory = (unit.inventory ?? []).filter(other => !isPromotionItem(other));
  unit.inventory.push(item);

  const promoted = promoteUnit(unit, className);

  unit.inventory = unit.inventory.filter(other => other !== item).concat(kept);

  if (!promoted) {
    finishPromo("Can't promote to that class.");
    return;
  }

  setGold(team, getGold(team) - entry.price);
  transacted = true;

  // The shopper's action ends the way any purchase ends it.
  if (unit === shopUser) {
    closeShop();
    return;
  }

  unit.hasMoved = true;
  finishPromo(`Promoted to ${unit.className}.`);
}

function statBuy() {
  const tile = armoryFort();

  if (!pending || pending.kind !== "armory" || !tile || !shopUser) return;

  const team = shopUser.team;
  const { className } = pending;
  const item = new pending.entry.Cls();
  const cost = getStatBoostCost(item, getStatRecord(tile, className));

  let result;

  if (tile.owner !== team) {
    result = "That fort is no longer yours.";
  } else if (getGold(team) < cost) {
    message = "Not enough gold.";
    render(true);
    return;
  } else if (!addStatBoost(tile, className, item)) {
    result = "Can't do that.";
  } else {
    setGold(team, getGold(team) - cost);
    transacted = true;
    result = `${className}: ${item.name} added (${cost}G).`;
  }

  pending = null;
  restoreCursor();

  setScreen("items");
  message = result;
  render();
}

function startFortSelection(className) {
  if (!className || !shopUser) return;

  const team = shopUser.team;
  const price = getUnitPrice(className);

  if (getGold(team) < price) {
    message = "Not enough gold.";
    render(true);
    return;
  }

  const forts = getEligibleForts(team, className);

  if (forts.length === 0) {
    message = "Every fort you own already offers this unit.";
    render(true);
    return;
  }

  pending = { kind: "unit", className, price, forts, index: 0 };
  screen = "targeting";

  // The menu disappears; the cursor now toggles between forts.
  hideMenu();
  setInput(fortTargetInput);
  gameCursor.moveToTarget(forts[0]);
}

function startBallistaUpgrade(targetName, price) {
  if (!targetName || !shopUser) return;

  const team = shopUser.team;

  if (getGold(team) < price) {
    message = "Not enough gold.";
    render(true);
    return;
  }

  const forts = getEligibleBallistas(team, targetName);

  if (forts.length === 0) {
    message = "No eligible ballista (need a unit of yours on one).";
    render(true);
    return;
  }

  pending = { kind: "ballista", targetName, price, forts, index: 0 };
  screen = "targeting";
  hideMenu();
  setInput(ballistaTargetInput);
  gameCursor.moveToTarget(forts[0]);
}

function startBallistaReload() {
  if (!shopUser) return;

  const team = shopUser.team;
  const forts = getEligibleBallistasForReload(team);

  if (forts.length === 0) {
    message = "No ballista needs reloading (or none occupied by your units).";
    render(true);
    return;
  }

  pending = { kind: "reload", forts, index: 0 };
  screen = "targeting";
  hideMenu();
  setInput(ballistaTargetInput);
  gameCursor.moveToTarget(forts[0]);
}

function currentFortIndex() {
  const index = pending.forts.findIndex(
    fort => fort.x === gameCursor.x && fort.y === gameCursor.y
  );

  return index === -1 ? pending.index : index;
}

function cycleFort(step) {
  if (!pending) return;

  const count = pending.forts.length;

  pending.index = (currentFortIndex() + step + count) % count;
  gameCursor.moveToTarget(pending.forts[pending.index]);
}

// Select on a fort shows the confirmation. Tapping the map moves the
// cursor, so selection always uses the cursor's current tile.
function selectFort() {
  if (!pending) return;

  const index = pending.forts.findIndex(
    fort => fort.x === gameCursor.x && fort.y === gameCursor.y
  );

  if (index === -1) return;

  pending.index = index;
  screen = pending.kind === "armory" ? "armory-units" : "confirm";
  message = "";
  selectedIndex = 0;

  render();
  showMenu();
  setInput(menuInput);
}

function cancelTargeting() {
  if (braceMode) {
    finishBrace(false);
    return;
  }
  // BACK on the fort cursor while placing a chest item: offer to discard.
  if (grantMode) {
    screen = "grant-skip";
    message = "";
    selectedIndex = 0;
    render();
    showMenu();
    setInput(menuInput);
    return;
  }

  const kind = pending?.kind;
  pending = null;
  restoreCursor();

  setScreen(
    kind === "ballista" || kind === "reload" ? "ballistae"
      : kind === "armory" || kind === "promo" ? "items"
      : "units"
  );
  render();
  showMenu();
  setInput(menuInput);
}

function selectBallistaUpgrade() {
  if (!pending || (pending.kind !== "ballista" && pending.kind !== "reload")) {
    return;
  }

  const index = pending.forts.findIndex(
    fort => fort.x === gameCursor.x && fort.y === gameCursor.y
  );

  if (index === -1) return;

  pending.index = index;

  // For reload, lock in the live cost for this ballista.
  if (pending.kind === "reload") {
    const fort = pending.forts[index];
    const tile = gameGrid[fort.y]?.[fort.x];
    pending.price = getBallistaReloadCost(tile?.ballista);
    if (pending.price <= 0) {
      message = "That ballista is already fully loaded.";
      pending = null;
      restoreCursor();
      setScreen("ballistae");
      render();
      showMenu();
      setInput(menuInput);
      return;
    }
  }

  screen = "confirm";
  message = "";
  selectedIndex = 0;

  render();
  showMenu();
  setInput(menuInput);
}

// CANCEL on the confirmation goes back to choosing a fort / ballista.
function cancelConfirm() {
  if (!pending) return;

  screen = "targeting";
  hideMenu();
  setInput(
    pending.kind === "ballista" || pending.kind === "reload"
      ? ballistaTargetInput
      : pending.kind === "promo"
        ? promoTargetInput
        : fortTargetInput
  );
}

function confirmPurchase() {
  if (!pending || !shopUser) return;

  const team = shopUser.team;
  const fort = pending.forts[pending.index];
  const tile = gameGrid[fort.y]?.[fort.x];
  const price = pending.price;

  let result;
  let success = false;
  let returnScreen = "units";

  if (pending.kind === "ballista") {
    returnScreen = "ballistae";
    const targetName = pending.targetName;

    if (!tile?.ballista || tile.unit?.team !== team) {
      result = "That ballista is no longer eligible.";
    } else if (getGold(team) < price) {
      result = "Not enough gold.";
    } else {
      setGold(team, getGold(team) - price);
      const uses = tile.ballista.uses;
      const wasEquipped = tile.ballista.equipped;
      const Cls =
        targetName === "Killer Ballista"
          ? Items.KillerBallista
          : targetName === "Iron Ballista"
            ? Items.IronBallista
            : Items.Ballista;
      tile.ballista = new Cls();
      if (Number.isFinite(uses)) tile.ballista.uses = uses;
      tile.ballista.equipped = wasEquipped;
      if (tile.unit?.inBallista) {
        tile.unit.equippedWeapon = tile.ballista;
      }
      transacted = true;
      success = true;
      result = `Upgraded to ${targetName}.`;
    }
  } else if (pending.kind === "reload") {
    returnScreen = "ballistae";
    const liveCost = getBallistaReloadCost(tile?.ballista);

    if (!tile?.ballista || tile.unit?.team !== team) {
      result = "That ballista is no longer eligible.";
    } else if (liveCost <= 0) {
      result = "That ballista is already fully loaded.";
    } else if (getGold(team) < liveCost) {
      result = "Not enough gold.";
    } else {
      setGold(team, getGold(team) - liveCost);
      const maxUses =
        Number.isFinite(tile.ballista.maxUses) && tile.ballista.maxUses > 0
          ? tile.ballista.maxUses
          : 5;
      tile.ballista.uses = maxUses;
      transacted = true;
      success = true;
      result = `Reloaded ${tile.ballista.name} (${maxUses}/${maxUses}).`;
    }
  } else {
    const { className } = pending;

    if (!tile || tile.name !== "Fort" || tile.owner !== team) {
      result = "That fort is no longer yours.";
    } else if (getAvailableUnits(team, tile).includes(className)) {
      result = "That fort already offers this unit.";
    } else if (getGold(team) < price) {
      result = "Not enough gold.";
    } else {
      setGold(team, getGold(team) - price);
      addPurchasedClassToFort(tile, className);
      transacted = true;
      success = true;

      result =
        `${className} can now be reinforced at Fort ${tile.index ?? ""}.`.replace(" .", ".");
    }
  }

  pending = null;

  if (braceMode) {
    finishBrace(success);
    return;
  }

  restoreCursor();

  setScreen(returnScreen);
  message = result;

  render();
  showMenu();
  setInput(menuInput);
}

// ==========================================
// OPEN / CLOSE
// ==========================================

export function openShop(unit, onClose = null) {
  if (!unit) return;

  shopUser = unit;
  userPosition = getUnitPosition(unit);
  onCloseCallback = onClose;
  pending = null;
  transacted = false;

  setScreen("root", null);
  render();
  showMenu();
  setInput(menuInput);
}

export function closeShop() {
  setInput(null);
  hideMenu();
  restoreCursor();

  const callback = onCloseCallback;
  const didTransact = transacted;

  shopUser = null;
  userPosition = null;
  onCloseCallback = null;
  pending = null;
  transacted = false;

  callback?.(didTransact);
}

// ==========================================
// BRACES (free fort placement)
// ==========================================

// False only when the unit is already unlocked and every fort has it.
export function canPlaceUnit(team, className) {
  return (
    !isUnitUnlocked(team, className) ||
    getEligibleForts(team, className).length > 0
  );
}

function finishBrace(placed) {
  const done = braceMode?.onDone;

  braceMode = null;
  pending = null;

  setInput(null);
  hideMenu();
  restoreCursor();

  shopUser = null;
  userPosition = null;

  done?.(placed);
}

// Lets the player pick a fort, then adds the unit there for free.
// onDone(true) once placed (or if there was no fort left to add it to),
// onDone(false) if cancelled.
export function beginBracePlacement(unit, className, onDone) {
  const forts = getEligibleForts(unit.team, className);

  if (forts.length === 0) {
    onDone(true);
    return;
  }

  shopUser = unit;
  userPosition = getUnitPosition(unit);
  transacted = false;
  braceMode = { onDone };

  pending = { className, price: 0, forts, index: 0 };
  screen = "targeting";

  hideMenu();
  setInput(fortTargetInput);
  gameCursor.moveToTarget(forts[0]);
}

// ==========================================
// CHEST ITEMS (free armory placement)
// ==========================================

function finishGrant(text = null) {
  const done = grantMode?.onDone;

  grantMode = null;
  pending = null;

  setInput(null);
  hideMenu();
  restoreCursor();

  shopUser = null;
  userPosition = null;

  if (text) showToast(text);

  done?.();
}

// Places `item` in a class kit at a fort or throne, like an armory
// purchase but free. onDone() runs once it is placed or discarded.
export function grantArmoryItem(unit, item, onDone) {
  const forts = getArmoryForts(unit.team);

  // No fort or throne: the opener carries it if there is room.
  if (forts.length === 0) {
    const kept = (unit.inventory?.length ?? 0) < MAX_INVENTORY;

    if (kept) {
      addItem(unit, item);
      equipNextAvailableWeapon(unit);
    }

    showToast(kept ? `${item.name} went to ${unit.name}.` : `${item.name} was left behind.`);
    onDone?.();
    return;
  }

  shopUser = unit;
  userPosition = getUnitPosition(unit);
  transacted = false;
  grantMode = { item, onDone };

  pending = {
    kind: "armory",
    entry: { Cls: item.constructor, name: item.name, type: item.type, price: 0 },
    forts,
    index: 0,
    className: null,
    free: true
  };

  screen = "targeting";
  message = "";

  hideMenu();
  setInput(fortTargetInput);
  gameCursor.moveToTarget(forts[0]);
  showToast(`Choose a fort or throne for ${item.name}.`, 2500);
}
