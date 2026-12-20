import { hasAbility, getClassCritBonus } from "./abilities.js";
import { hasStatus, STONE_CRIT_BONUS, SILENCED_TYPES } from "./status.js";

const WEAPON_TRIANGLE = {
  Sword: { Axe: 1, Lance: -1 },
  Axe: { Lance: 1, Sword: -1 },
  Lance: { Sword: 1, Axe: -1 },

  Anima: { Light: 1, Dark: -1 },
  Light: { Dark: 1, Anima: -1 },
  Dark: { Anima: 1, Light: -1 }
};

const MAGICAL_WEAPONS = new Set([
  "Anima",
  "Light",
  "Dark"
]);

const RANK_ORDER = {
  E: 0,
  D: 1,
  C: 2,
  B: 3,
  A: 4,
  S: 5
};

// Name fallbacks for items restored from older saves.
const NAME_EFFECTIVE = {
  Swordslayer: ["Myrmidon", "Mercenary", "Swordmaster", "Hero"]
};
const NAME_CLASS_LOCK = {
  Naglfar: ["Necromancer"]
};

export const getWeaponClassLock = weapon =>
  weapon?.onlyClasses ?? NAME_CLASS_LOCK[weapon?.name] ?? null;

// ==========================================
// WEAPON STAT BONUSES (legendary weapons, only while wielded)
// ==========================================

const WEAPON_STAT_BONUSES = {
  Sieglinde: { str: 5 },
  Siegmund: { str: 5 },
  Audhulma: { res: 5 },
  Vidofnir: { def: 5 },
  Ivaldi: { def: 5 },
  Garm: { spd: 5 },
  Excalibur: { spd: 5 },
  Nidhogg: { lck: 5 },
  Gleipnir: { skl: 5 }
};

// A weapon's bonuses as { stat: amount }. Accepts the map form, a list of
// { stat, amount }, or the old single { stat, amount } from older saves.
function getStatBonusMap(weapon) {
  const raw = weapon?.statBonus ?? WEAPON_STAT_BONUSES[weapon?.name];

  if (!raw) return null;

  if (Array.isArray(raw)) {
    const map = {};

    for (const entry of raw) {
      map[entry.stat] = (map[entry.stat] ?? 0) + entry.amount;
    }

    return map;
  }

  if (raw.stat !== undefined) return { [raw.stat]: raw.amount };

  return raw;
}

// The bonus this weapon gives to one stat (0 if none).
export function getWeaponStatBonus(weapon, stat) {
  return getStatBonusMap(weapon)?.[stat] ?? 0;
}

// The bonus from the unit's currently equipped weapon (for menus).
export const getEquippedStatBonus = (unit, stat) =>
  getWeaponStatBonus(unit?.equippedWeapon, stat);

// --------------------------------------------------
// WEAPON TRIANGLE
// --------------------------------------------------

// Reavers flip the triangle. If both weapons are reavers, it cancels out.
const REAVER_NAMES = new Set(["Swordreaver", "Swordslayer", "Axereaver", "Lancereaver"]);

export const isReaver = weapon =>
  weapon?.reaver === true || REAVER_NAMES.has(weapon?.name);

export function getWeaponTriangle(attackerWeapon, defenderWeapon) {
  const attackerType = attackerWeapon?.type;
  const defenderType = defenderWeapon?.type;

    let advantage = WEAPON_TRIANGLE[attackerType]?.[defenderType] ?? 0;

  if (isReaver(attackerWeapon) !== isReaver(defenderWeapon)) advantage = -advantage;
  
  if (advantage === 1) {
    return {
      damage: 1,
      hit: 15,
      advantage: "advantage"
    };
  }

  if (advantage === -1) {
    return {
      damage: -1,
      hit: -15,
      advantage: "disadvantage"
    };
  }

  return {
    damage: 0,
    hit: 0,
    advantage: "neutral"
  };
}

// --------------------------------------------------
// ATTACK SPEED
// --------------------------------------------------

export function calculateAttackSpeed(unit, weapon) {
  const speed = (unit.spd ?? 0) + getWeaponStatBonus(weapon, "spd");
  const constitution = unit.con ?? 0;
  const weaponWeight = weapon?.wt ?? 0;

  const weightPenalty = Math.max(
    0,
    weaponWeight - constitution
  );

  return Math.max(0, speed - weightPenalty);
}

// --------------------------------------------------
// WEAPON RANK CHECK
// --------------------------------------------------

// True for items that can be equipped and used to attack.
// Staves and consumables are never attack weapons.
export function isWeapon(item) {
  return Boolean(item) &&
    item.type !== "Staff" &&
    item.type !== "Consumable";
}

// Returns { usable, reason }. Always check `.usable`.
export function canUseWeapon(unit, weapon) {
  if (!unit || !weapon) {
    return {
      usable: false,
      reason: "Invalid unit or weapon."
    };
  }

  // While manning a ballista only the ballista itself is usable.
  if (unit.inBallista) {
    const isThisBallista = /ballista/i.test(weapon.name ?? "");
    if (!isThisBallista) {
      return {
        usable: false,
        reason: "Unit is manning a ballista."
      };
    }
  }
  
  // Silence: no tomes or staves until it wears off.
  if (hasStatus(unit, "silence") && SILENCED_TYPES.has(weapon.type)) {
    return {
      usable: false,
      reason: "Unit is silenced."
    };
  }

  if (Number.isFinite(weapon.uses) && weapon.uses <= 0) {
    return {
      usable: false,
      reason: "Weapon has no uses remaining."
    };
  }
  
  const lock = getWeaponClassLock(weapon);

  if (lock) {
    return lock.includes(unit.className)
      ? { usable: true, reason: null }
      : { usable: false, reason: `Only ${lock.join(", ")} can use this.` };
  }

  if (!weapon.rank) {
    return {
      usable: true,
      reason: null
    };
  }

  // Character-specific ("Prf") and special ("*") ranks are not
  // modeled yet, so they are treated as usable for now.
  if (weapon.rank === "Prf" || weapon.rank === "*") {
    return {
      usable: true,
      reason: null
    };
  }

  const weaponType = weapon.type?.toLowerCase();
  const unitRank =
    unit.weaponRanks?.[weaponType] ??
    unit[weaponType];

  const requiredRank = RANK_ORDER[weapon.rank];
  const availableRank = RANK_ORDER[unitRank];

  if (requiredRank === undefined || availableRank === undefined) {
    return {
      usable: false,
      reason: "Unit does not have the required weapon rank."
    };
  }

  if (availableRank < requiredRank) {
    return {
      usable: false,
      reason: "Unit's weapon rank is too low."
    };
  }

  return {
    usable: true,
    reason: null
  };
}

// Brave weapons strike twice in a row. (The effect text is a fallback for
// items restored from older saves.)
export function isBrave(weapon) {
  return Boolean(weapon) &&
    (weapon.brave === true || /consecutive hits/i.test(weapon.effect ?? ""));
}

export const ignoresResistance = weapon =>
  weapon?.ignoresRes === true || weapon?.name === "Luna";
  
  export const ignoresDefense = weapon =>
  weapon?.ignoresDef === true || weapon?.name === "Wretched Air";

// Share of damage dealt the user recovers (0 for most weapons).
export const drainFraction = weapon =>
  weapon?.drain ?? (weapon?.name === "Nosferatu" ? 1 : 0);

export const halvesHp = weapon =>
  weapon?.halvesHp === true || weapon?.name === "Eclipse";

export const cannotBeCountered = weapon =>
  weapon?.noCounter === true || weapon?.name === "Eclipse";

// Eclipse damage. floor, so 1 HP -> 0, 3 -> 1, 5 -> 2.
export const halfHp = unit => Math.floor((unit?.hp ?? 0) / 2);

// --------------------------------------------------
// WEAPON EFFECTIVENESS
// --------------------------------------------------

const CAVALRY_CLASSES = new Set(["Cavalier", "Paladin", "GreatKnight", "Troubadour", "MageKnight", 
   "Valkyrie", "Ranger", "GreatLord", "Tarvos", "Maelduin"]);
const ARMORED_CLASSES = new Set(["Knight", "General", "GreatKnight"]);
const FLYING_CLASSES = new Set(["PegasusKnight", "Falconknight", "WyvernRider", "WyvernLord", "WyvernKnight", 
   "Mogall", "ArchMogall", "Gargoyle", "Deathgoyle",]);
const DRAGON_CLASSES = new Set(["Manakete", "WyvernRider", "WyvernLord", "WyvernKnight", "DracoZombie"]);
const MONSTER_CLASSES = new Set([
  "Bonewalker", "Wight", "Bael", "ElderBael", "MautheDoog", "Gwyllgi",
  "Tarvos", "Maelduin", "Mogall", "ArchMogall", "Gargoyle", "Deathgoyle",
  "Gorgon", "GorgonEgg", "Cyclops", "DracoZombie", "DemonKing", "Entombed", 
  "Revenant", "BoneArcher", "ArcherWight", "ACyclops", "SCyclops",
  "Brigand", "Initiate", "Medium", "Necromancer", "Wizard"
]);

export function isMonster(unit) {
  const cName = unit?.className ?? unit?.constructor?.name ?? unit?.name;

  return MONSTER_CLASSES.has(cName);
}

// Monster classes that "effective against monsters" does not apply to.
const MONSTER_EFFECT_EXEMPT = new Set([
  "Brigand", "Initiate", "Medium", "Necromancer", "Wizard"
]);

// True if monster-effective weapons and Slayer count this unit as a monster.
export function isMonsterTarget(unit) {
  const cName = unit?.className ?? unit?.constructor?.name ?? unit?.name;

  return MONSTER_CLASSES.has(cName) && !MONSTER_EFFECT_EXEMPT.has(cName);
}

export function isEffective(weapon, defender) {
  if (!weapon || !defender) return false;
  const cName = defender.className ?? defender.constructor?.name ?? defender.name;

    const effectiveAgainst = [
    ...(Array.isArray(weapon.effectiveAgainst) ? weapon.effectiveAgainst : []),
    ...(NAME_EFFECTIVE[weapon.name] ?? [])
  ];
  if (effectiveAgainst.includes(cName)) return true;

  for (const cat of effectiveAgainst) {
    const c = String(cat).toLowerCase();
    if ((c === "cavalry" || c === "horseback" || c === "horse") && CAVALRY_CLASSES.has(cName)) return true;
    if ((c === "armored" || c === "armoured" || c === "armor") && ARMORED_CLASSES.has(cName)) return true;
    if ((c === "flying" || c === "flier") && FLYING_CLASSES.has(cName)) return true;
    if (c === "dragon" && DRAGON_CLASSES.has(cName)) return true;
    if (c === "monster" && isMonsterTarget(defender)) return true;
  }

  const effectDesc = String(weapon.effect ?? "").toLowerCase();
  if (effectDesc.includes("horseback") && CAVALRY_CLASSES.has(cName)) return true;
  if ((effectDesc.includes("armoured") || effectDesc.includes("armored")) && ARMORED_CLASSES.has(cName)) return true;
  if (effectDesc.includes("flying") && FLYING_CLASSES.has(cName)) return true;
  if (effectDesc.includes("dragon") && DRAGON_CLASSES.has(cName)) return true;
  if (effectDesc.includes("monster") && isMonsterTarget(defender)) return true;

  return false;
}

// FE8: a unit with S rank in the weapon's type gets +5 Hit and +5 Crit.
export const S_RANK_BONUS = 5;

export function getSRankBonus(unit, weapon) {
  const type = weapon?.type?.toLowerCase();

  if (!type) return 0;

  const rank = unit?.weaponRanks?.[type] ?? unit?.[type];

  return rank === "S" ? S_RANK_BONUS : 0;
}

// ==========================================
// DISPLAY STATS (item screen preview, no enemy or terrain)
// ==========================================

// Atk, Crit, Hit and Avoid for `unit` holding `weapon` (null = unarmed).
// Atk is Str or Mag plus the weapon's might. Crit and Hit are the full
// chances before the enemy's Luck and Avoid. Avoid is the chance to dodge.
export function getCombatStats(unit, weapon = null) {
  if (!unit) return null;

  const spd = calculateAttackSpeed(unit, weapon);
  const lck = (unit.lck ?? 0) + getWeaponStatBonus(weapon, "lck");
  const skl = (unit.skl ?? 0) + getWeaponStatBonus(weapon, "skl");
  const avoid = spd * 2 + lck;

  if (!weapon || !isWeapon(weapon)) {
    return { atk: null, crit: null, hit: null, avoid };
  }

  const magical =
    MAGICAL_WEAPONS.has(weapon.type) || weapon.name === "Runesword";
  const usesMag = magical && unit.mag != null;

  const atk =
    (usesMag ? unit.mag : (unit.str ?? 0)) +
    getWeaponStatBonus(weapon, usesMag ? "mag" : "str") +
    (weapon.might ?? 0);

  const hit =
    (weapon.hit ?? 0) + skl * 2 + Math.floor(lck / 2) +
    getSRankBonus(unit, weapon);

  const crit =
    (weapon.crit ?? 0) + Math.floor(skl / 2) +
    getClassCritBonus(unit) + getSRankBonus(unit, weapon);

  return {
    atk,
    crit: Math.max(0, crit),
    hit: Math.max(0, hit),
    avoid
  };
}

// ==========================================
// DEVIL AXE (recoil)
// ==========================================

// Chance (%) to hurt yourself on a hit = this minus your Luck.
export const DEVIL_BASE_CHANCE = 50;

export const isDevilWeapon = weapon =>
  weapon?.recoil === true || weapon?.name === "Devil Axe";

export function getRecoilChance(unit, weapon) {
  if (!isDevilWeapon(weapon)) return 0;

  return Math.max(0, DEVIL_BASE_CHANCE - (unit?.lck ?? 0));
}

// The damage the weapon would do to its own wielder.
export const getRecoilDamage = (unit, weapon) =>
  calculateCombat(unit, unit, weapon, null, weapon).damage;

// --------------------------------------------------
// COMBAT CALCULATION
// --------------------------------------------------

export function calculateCombat(
  attacker,
  defender,
  weapon,
  defenderTerrain = null,
  defenderWeaponOverride = defender?.equippedWeapon,
  isIndirect = false
) {
  if (!attacker || !defender || !weapon) {
    throw new Error("Invalid combat participants or weapon.");
  }

  // Determine physical or magical damage (including Magic Swords).
  const isMagicSword = weapon.name === "Runesword" ||
    (isIndirect && (weapon.name === "Light Brand" || weapon.name === "Wind Sword"));
  const isMagical = MAGICAL_WEAPONS.has(weapon.type) || Boolean(isMagicSword);

  const usesMag = isMagical && attacker.mag != null;

  const attackStat =
    (usesMag ? attacker.mag : (attacker.str ?? 0)) +
    getWeaponStatBonus(weapon, usesMag ? "mag" : "str");

    const defenseStat = ignoresResistance(weapon) ||
    (!isMagical && ignoresDefense(weapon))
    ? 0
    : isMagical
      ? (defender.res ?? 0) + (defender.tempRes ?? 0) +
        getWeaponStatBonus(defenderWeaponOverride, "res")
      : (defender.def ?? 0) +
        getWeaponStatBonus(defenderWeaponOverride, "def");

  // Weapon triangle.
  const triangle = getWeaponTriangle(weapon, defenderWeaponOverride);

   // Weapon effectiveness. Slayer works like an effective weapon against
  // monsters: might x3. It does not stack with a weapon's own effectiveness.
  const slayer = hasAbility(attacker, "slayer") && isMonsterTarget(defender);
  const effective = isEffective(weapon, defender) || slayer;
  const effectivenessMultiplier = effective ? 3 : 1;

    // Fliers hover above the ground, so terrain gives them no bonuses.
  const grounded = defender.terrFactor !== "flier";

  // Terrain bonuses.
  const terrainDefense = grounded ? (defenderTerrain?.def ?? 0) : 0;
  const terrainAvoid = grounded ? (defenderTerrain?.avd ?? 0) : 0;

  // Damage calculation.
  const weaponMight = (weapon.might ?? 0) * effectivenessMultiplier;

  const attack =
    attackStat +
    weaponMight +
    triangle.damage;

  const defense = defenseStat + terrainDefense;

  const halves = halvesHp(weapon);

  const damage = halves
    ? halfHp(defender)
    : weapon.noDamage ? 0 : Math.max(0, attack - defense);

  // Attack speed.
  const attackerAS = calculateAttackSpeed(attacker, weapon);

  const defenderAS = calculateAttackSpeed(defender, defenderWeaponOverride);

  const atkSkl = (attacker.skl ?? 0) + getWeaponStatBonus(weapon, "skl");
  const atkLck = (attacker.lck ?? 0) + getWeaponStatBonus(weapon, "lck");
  const defLck =
    (defender.lck ?? 0) + getWeaponStatBonus(defenderWeaponOverride, "lck");
    
  // Avoid.
    const avoid =
    defenderAS * 2 +
    defLck +
    terrainAvoid;

  const hit = Math.min(
    100,
    Math.max(
      0,
      (weapon.hit ?? 0) +
      atkSkl * 2 +
      Math.floor(atkLck / 2) +
      triangle.hit +
      getSRankBonus(attacker, weapon) -
      avoid
    )
  );

  const crit = Math.min(
    100,
    Math.max(
      0,
      (weapon.crit ?? 0) +
      Math.floor(atkSkl / 2) +
      getClassCritBonus(attacker) +
      getSRankBonus(attacker, weapon) -
      defLck +
      (hasStatus(defender, "stone") ? STONE_CRIT_BONUS : 0)
    )
  );

  return {
    damage,
    hit,
    crit: halves ? 0 : crit,

    attack: halves ? damage : attack,
    defense: halves ? 0 : defense,
    avoid,

    attackerAS,
    defenderAS,

    isMagical,
    effective,
    effectivenessMultiplier,

    triangle
  };
}
