export const HUMAN_TEAMS = [1, 2 ];     // teams a player may control. Teams not in list default to CPU if present 

// "human" = trainee classes, "monster" = monster classes. Any mix of 4 teams.
export const TEAM_ROSTERS = { 1: "human", 2: "monster" };
export const FOG_OF_WAR = true;

export const WIN_RULES = {
  fortPercent: 66,       // % of all forts AND caves to hold. null = off
  throneCapture: true,   // capturing a contender's throne wins
  contenders: [1, 2]     // the teams that can win
};

export const MAP_LAYOUT = `
O	T	T	.	.	.	#	F	F	$	H	F	F	#	D	D	D	M	M	O
T	T	T	T	.	.	W	F	O	F	F	O	F	W	D	D	D	D	M	M
T	.	.	.	.	T	#	F	O	O	O	O	F	#	D	D	D	D	D	M
.	.	.	T	.	.	#	F	F	F	F	F	F	#	S	D	D	D	D	D
.	.	.	.	T	.	#	#	#	F	F	#	#	#	S	D	D	D	D	D
.	T	.	.	T	.	+	F	F	F	F	F	F	+	S	S	D	D	D	D
.	.	.	.	.	.	#	#	#	W	W	#	#	#	M	M	D	D	M	S
.	.	.	T	.	.	.	L	L	~	~	L	L	M	M	M	D	M	S	S
.	T	T	.	.	T	.	L	.	G	G	.	L	S	S	S	D	S	S	S
.	G	.	.	.	.	.	L	.	M	M	.	L	~	~	~	B	~	~	~
~	~	~	B	~	~	~	L	.	M	M	.	L	.	.	.	.	.	G	.
S	S	S	D	S	S	S	L	.	G	G	.	L	.	T	.	.	T	T	.
S	S	M	D	M	M	M	L	L	~	~	L	L	.	.	.	T	.	.	.
S	M	D	D	M	M	#	#	#	W	W	#	#	#	.	.	.	.	.	.
D	D	D	D	S	S	+	F	F	F	F	F	F	+	.	T	.	.	T	.
D	D	D	D	D	S	#	#	#	F	F	#	#	#	.	T	.	.	.	.
D	D	D	D	D	S	#	F	F	F	F	F	F	#	.	.	T	.	.	.
M	D	D	D	D	D	#	F	O	O	O	O	F	#	T	.	.	.	T	T
M	M	D	D	D	D	W	F	O	F	F	O	F	W	.	.	T	T	T	T
O	M	M	D	D	D	#	F	F	$	H	F	F	#	.	.	.	T	T	O
`;

// Either tile of a 2-tile door sets the owner for the whole door.
export const DOOR_OWNERS = [
  { x: 6, y: 5, team: 1 },
  { x: 13, y: 5, team: 1 },
  { x: 6, y: 14, team: 2 },
  { x: 13, y: 14, team: 2 }
];

// chance: { team: percent }, { 0: percent } for every team, or a plain number.
// turns: how long it stays (and the cooldown after). Default 3.
export const CHESTS = [
// Blue side Chests
  { x: 7, y: 3, chance: { 1: 5 }, turns: 4, group: "blueSpawn" },
  { x: 12, y: 3, chance: { 1: 5 }, turns: 4, group: "blueSpawn" },
  { x: 5, y: 0, chance: { 1: 5 }, group: "blueForest" },
  { x: 2, y: 4, chance: { 1: 5 }, group: "blueForest" },
  { x: 14, y: 0, chance: { 1: 5 }, group: "blueDessert" },
  { x: 19, y: 4, chance: { 1: 5 }, group: "blueDessert" },
// Chests in the field
  { x: 6, y: 9, chance: { 1: 5 }, group: "riverEdge1" },
  { x: 0, y: 11, chance: { 2: 5 }, group: "riverEdge1" },
  { x: 19, y: 8, chance: { 1: 5 }, group: "riverEdge2" },
  { x: 14, y: 10, chance: { 2: 5 }, group: "riverEdge2" },
  { x: 9, y: 9, chance: { 1: 5, 2: 5 }, group: "mountain" }, 
  { x: 10, y: 9, chance: { 1: 5, 2: 5 }, group: "mountain" },
  { x: 9, y: 10, chance: { 1: 5, 2: 5 }, group: "mountain" },
  { x: 10, y: 10, chance: { 1: 5, 2: 5 }, group: "mountain" },
//Red side Chests
  { x: 7, y: 16, chance: { 2: 5 }, turns: 4, group: "redSpawn" },
  { x: 12, y: 16, chance: { 2: 5 }, turns: 4, group: "redSpawn" },
  { x: 14, y: 19, chance: { 2: 5 }, group: "redForest" },
  { x: 17, y: 15, chance: { 2: 5}, group: "redForest" },
  { x: 0, y: 15, chance: { 2: 5 }, group: "redDessert" },
  { x: 5, y: 19, chance: { 2: 5}, group: "redDessert" }
];

// Starting owners (team 1 = Blue, team 2 = Red).
// Forts within walls belong to the team of the lord.
// Corner and middle-of-map forts are neutral (unowned).
export const STRONGHOLD_OWNERS = [
  // Team 1 (Blue) Throne & Forts within walls
  { x: 10, y: 0, team: 1 },  // Throne
  { x: 8, y: 1, team: 1 },   // Flanking Fort (West)
  { x: 11, y: 1, team: 1 },  // Flanking Fort (East)
  { x: 9, y: 2, team: 1 },   // Adjacent Fort (West)
  { x: 10, y: 2, team: 1 },  // Adjacent Fort (East)
  { x: 8, y: 2, team: 1 },   
  { x: 11, y: 2, team: 1 },  

  // Team 2 (Red) Throne & Forts within walls
  { x: 10, y: 19, team: 2 }, // Throne
  { x: 8, y: 18, team: 2 },  // Flanking Fort (West)
  { x: 11, y: 18, team: 2 }, // Flanking Fort (East)
  { x: 8, y: 17, team: 2 },  // Adjacent Fort (West)
  { x: 9, y: 17, team: 2 },  // Adjacent Fort (East)
  { x: 10, y: 17, team: 2 },  
  { x: 11, y: 17, team: 2 },
  
    // Team 3 (Green): corner forts
  { x: 0,  y: 0,  team: 3 },
  { x: 0,  y: 19, team: 3 },
  { x: 19, y: 0,  team: 3 },
  { x: 19, y: 19, team: 3 },
];

export const FORT_LISTS = [
// Blue forts
  { x: 8, y: 1, units: ["Cleric", "Archer"],
    slots: ["Cleric", "Archer"], maxSlots: 3 },
  { x: 11, y: 1, units: ["Cleric", "Archer"], 
	slots: ["Archer", "Cleric"], maxSlots: 3 },
  { x: 8, y: 2, units: ["Pupil", "Recruit", "Trainee", "Journeyman"],
	slots: ["Pupil", "Trainee", "Recruit"], maxSlots: 3 },
  { x: 9, y: 2, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Trainee", "Journeyman", "Recruit"], maxSlots: 3 },
  { x: 10, y: 2, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Journeyman", "Trainee", "Recruit"], maxSlots: 3 },
  { x: 11, y: 2, units: ["Pupil", "Recruit", "Trainee", "Journeyman"],
	slots: ["Recruit", "Journeyman", "Pupil"], maxSlots: 3 },
    
// Red Forts
  { x: 8, y: 18, units: ["Initiate", "Revenant"],
    slots: ["Initiate", "Revenant"], maxSlots: 3 },
  { x: 11, y: 18, units: ["Initiate", "Revenant"], 
	slots: ["Initiate", "Revenant"], maxSlots: 3 },
  { x: 8, y: 17, units: ["Revenant", "Bonewalker", "BoneArcher"],
	slots: ["Revenant", "BoneArcher", "Bonewalker"], maxSlots: 3 },
  { x: 9, y: 17, units: ["Revenant", "Bonewalker", "BoneArcher"],
	slots: ["Bonewalker", "Revenant", "BoneArcher"], maxSlots: 3 },
  { x: 10, y: 17, units: ["Revenant", "Bonewalker", "BoneArcher"],
	slots: ["Bonewalker", "Revenant", "BoneArcher"], maxSlots: 3 },
  { x: 11, y: 17, units: ["Revenant", "Bonewalker", "BoneArcher"],
	slots: ["Revenant", "BoneArcher", "Bonewalker"], maxSlots: 3 },
]; 

// Starting units:
// - Lords start on their throne tiles.
// - Each player's forts have:
//   - A Pupil and a Journeyman on the adjacent forts (x=9 and x=10).
//   - A Recruit on one flanking fort (x=11). Cleric on the other (x=8)
export const STARTING_UNITS = [
  // Team 1 (Blue)
  { x: 10, y: 0, unit: "Lord", team: 1 },
  
  { x: 9, y: 2, unit: "Trainee", team: 1 },
  { x: 10, y: 2, unit: "Journeyman", team: 1 },
  { x: 8, y: 1, unit: "Cleric", team: 1 },
  { x: 11, y: 1, unit: "Archer", team: 1 },
  { x: 8, y: 2, unit: "Pupil", team: 1 },
  { x: 11, y: 2, unit: "Recruit", team: 1 },

  // Team 2 (Red)
  { x: 10, y: 19, unit: "Lord", team: 2 },
  
  { x: 8, y: 17, unit: "Revenant", team: 2 },
  { x: 9, y: 17, unit: "Bonewalker", team: 2 },
  { x: 8, y: 18, unit: "Initiate", team: 2 },
  { x: 11, y: 18, unit: "Initiate", team: 2 },
  { x: 10, y: 17, unit: "Bonewalker", team: 2 },
  { x: 11, y: 17, unit: "Revenant", team: 2 },
  
    // Team 3 (Green), CPU defend
  { x: 19,  y: 0,  unit: "Berserker", team: 3, level: 1, ai: "defend",
    promotedFrom: "Pirate", fromLevel: 10,
    items: [{ name: "LunarBrace", plunder: true }, "KillerAxe", "Tomahawk"], ranks: { axe: "A" } },
  { x: 0,  y: 19, unit: "Berserker", team: 3, level: 1, ai: "defend",
    promotedFrom: "Pirate", fromLevel: 10,
    items: [{ name: "LunarBrace", plunder: true }, "KillerAxe", "Tomahawk"], ranks: { axe: "A" } },
  { x: 0, y: 0,  unit: "WyvernLord", team: 3, level: 1, ai: "defend",
    promotedFrom: "WyvernRider", fromLevel: 10,
    items: [{ name: "SolarBrace", plunder: true }, "ShortSpear", "SilverLance"], ranks: { lance: "A" } },
  { x: 19, y: 19, unit: "WyvernLord", team: 3, level: 1, ai: "defend",
    promotedFrom: "WyvernRider", fromLevel: 10,
    items: [{ name: "SolarBrace", plunder: true }, "ShortSpear", "SilverLance"], ranks: { lance: "A" } }
];