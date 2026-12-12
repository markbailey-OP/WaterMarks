export const HUMAN_TEAMS = [1, 2, 3];     // teams a player may control. Teams not in list default to CPU if present 

// "human" = trainee classes, "monster" = monster classes. Any mix of 4 teams.
export const TEAM_ROSTERS = { 1: "human", 2: "human", 3: "monster" };
export const FOG_OF_WAR = false;

export const WIN_RULES = {
  fortPercent: 60,       // % of all forts AND caves to hold. null = off
  throneCapture: true,   // capturing a contender's throne wins
  contenders: [1, 2]     // the teams that can win
};

export const MAP_LAYOUT = `
O	F	F	F	F	F	F	F	F	F	F	F	F	F	F	F	F	h	F	F	F	F	F	F	F	F	F	F	F	F	F	F	F	F	O
F	F	F	F	F	F	F	F	O	F	F	F	O	F	F	F	O	H	O	F	F	F	O	F	F	F	O	F	F	F	F	F	F	F	F
F	F	F	F	F	F	F	F	F	F	F	F	F	F	F	F	F	$	F	F	F	F	F	F	F	F	F	F	F	F	F	F	F	F	F
F	F	#	F	F	#	#	#	+	#	#	#	+	#	#	#	F	F	F	#	#	#	+	#	#	#	+	#	#	#	F	F	#	F	F
F	F	#	F	F	#	C	.	.	.	.	.	.	.	C	#	F	F	F	#	C	.	.	.	.	.	.	.	C	#	F	F	#	F	F
F	F	#	F	F	#	.	.	.	.	.	.	.	.	.	#	F	F	F	#	.	.	.	.	.	.	.	.	.	#	F	F	#	F	F
F	F	#	F	F	#	.	.	.	L	L	L	.	.	.	#	F	F	F	#	.	.	.	L	L	L	.	.	.	#	F	F	#	F	F
F	F	#	F	F	#	.	.	L	L	L	L	L	.	.	#	F	F	F	#	.	.	L	L	L	L	L	.	.	#	F	F	#	F	F
F	F	#	F	F	#	T	.	L	L	L	L	L	.	.	#	F	F	F	#	.	.	L	L	L	L	L	.	T	#	F	F	#	F	F
F	F	#	F	F	#	.	.	L	L	L	L	L	.	.	#	#	#	#	#	.	.	L	L	L	L	L	.	.	#	F	F	#	F	F
F	F	#	F	F	#	.	.	~	L	L	L	.	.	.	.	.	.	.	.	.	.	.	L	L	L	.	.	.	#	F	F	#	F	F
F	F	#	F	F	#	.	.	~	.	T	.	.	.	.	T	.	.	.	.	.	.	.	~	T	.	.	.	.	#	F	F	#	F	F
#	W	#	F	F	#	.	.	~	.	.	.	.	.	.	.	.	.	.	.	.	.	.	~	.	.	.	.	.	#	F	F	#	W	#
.	.	.	.	.	.	.	.	~	.	.	.	.	.	.	.	.	.	.	.	T	.	.	~	.	.	.	.	.	.	.	.	.	T	.
.	.	.	.	.	.	.	~	~	.	.	T	.	T	T	.	.	.	T	.	.	.	.	~	.	.	.	T	.	.	.	.	.	.	T
.	.	T	.	.	.	.	~	.	.	.	.	.	.	.	.	.	.	.	.	.	.	.	~	~	.	.	.	.	.	.	.	.	.	.
.	.	.	.	.	.	~	~	.	.	.	.	.	.	.	.	.	.	.	.	.	.	.	T	~	.	.	.	.	.	.	.	.	.	.
.	.	.	T	~	~	~	.	.	.	.	.	T	.	.	.	.	T	.	.	.	.	.	.	~	.	.	.	.	T	.	.	.	.	.
~	~	~	~	~	.	.	.	T	.	.	.	.	.	.	.	T	.	T	.	.	.	.	.	~	~	.	.	.	T	T	.	.	.	.
.	.	.	.	.	T	.	.	.	T	.	.	.	.	.	.	.	.	.	.	.	.	T	.	.	~	.	.	.	.	.	.	.	.	.
.	.	.	.	.	.	.	.	T	T	.	.	.	.	.	.	T	T	.	.	.	.	T	.	.	~	~	.	.	.	.	.	.	.	.
T	.	.	.	.	.	.	.	.	.	.	T	.	.	.	.	.	T	T	.	.	.	T	.	.	.	~	.	.	.	.	.	.	.	T
M	M	M	M	M	M	.	.	.	.	.	T	T	.	.	.	.	.	.	.	.	.	.	.	.	.	~	T	.	M	M	M	M	M	M
O	.	.	C	M	M	M	M	M	M	.	.	.	.	.	.	.	.	.	.	.	.	.	.	.	M	M	M	M	M	M	C	.	.	O
M	.	.	.	.	.	T	T	.	T	.	.	.	.	.	.	.	.	.	.	.	T	T	.	.	T	T	T	T	.	.	.	.	.	M
M	M	M	M	M	M	T	T	T	T	.	.	.	T	#	#	#	#	#	#	#	.	.	.	.	.	T	T	T	M	M	M	M	M	M
P	P	P	P	M	M	M	.	T	.	.	.	.	.	.	O	.	h	.	O	.	.	.	.	.	.	.	.	M	M	M	P	P	P	P
P	P	P	P	P	M	M	M	.	.	.	T	.	.	O	.	O	H	O	.	O	.	.	.	.	.	.	M	M	M	P	P	P	P	P
P	P	P	P	P	M	M	.	.	.	T	.	.	.	.	O	.	$	.	O	.	.	.	T	.	.	.	.	M	M	P	P	P	P	P
`;

// "+" in MAP_LAYOUT is a door: between walls, 1 or 2 tiles long.

// Either tile of a 2-tile door sets the owner for the whole door.
export const DOOR_OWNERS = [
  { x: 12, y: 3, team: 1 },
  { x: 8, y: 3, team: 1 },
  { x: 22, y: 3, team: 1 },
  { x: 26, y: 3, team: 1 }
];

// chance: { team: percent }, { 0: percent } for every team, or a plain number.
// turns: how long it stays (and the cooldown after). Default 3.
export const CHESTS = [
// Blue side Chests
  { x: 14, y: 1, chance: { 1: 5 }, turns: 4, group: "blueSpawn" },
  { x: 20, y: 1, chance: { 1: 5 }, turns: 4, group: "blueSpawn" },
  { x: 1, y: 11, chance: { 1: 5 }, group: "blueCastle" },
  { x: 33, y: 11, chance: { 1: 5 }, group: "blueCastle" },
//Chests in the field
  { x: 16, y: 12, chance: { 1: 5, 2: 5 }, group: "fieldCenter" },
  { x: 18, y: 12, chance: { 1: 5, 2: 5 }, group: "fieldCenter" },
  { x: 3, y: 17, chance: { 1: 5 }, group: "riverEdge" },
  { x: 30, y: 17, chance: { 1: 5 }, group: "riverEdge" },
  { x: 10, y: 19, chance: { 2: 5 }, group: "fieldEdge" },
  { x: 24, y: 19, chance: { 2: 5 }, group: "fieldEdge" },
  { x: 15, y: 18, chance: { 1: 5, 2: 5 }, group: "fieldCenter" },
  { x: 19, y: 18, chance: { 1: 5, 2: 5 }, group: "fieldCenter" },
//Red side Chests
  { x: 15, y: 27, chance: { 2: 5 }, turns: 4, group: "redSpawn" },
  { x: 19, y: 27, chance: { 2: 5 }, turns: 4, group: "redSpawn" },
  { x: 6, y: 27, chance: { 2: 5 }, group: "mountain" },
  { x: 28, y: 27, chance: { 2: 5, group: "mountain" } }
];

export const STRONGHOLD_OWNERS = [
  // Team 1 (Blue) Throne & Forts within walls
  { x: 17, y: 1, team: 1 },  // Throne
  { x: 0, y: 0, team: 1 }, 
  { x: 8, y: 1, team: 1 }, 
  { x: 12, y: 1, team: 1 }, 
  { x: 16, y: 1, team: 1 },   
  { x: 18, y: 1, team: 1 },  
  { x: 22, y: 1, team: 1 }, 
  { x: 26, y: 1, team: 1 },   
  { x: 34, y: 0, team: 1 },  

  // Team 2 (Red) Throne & Forts within walls
  { x: 17, y: 27, team: 2 }, // Throne
  { x: 15, y: 26, team: 2 },  // 
  { x: 19, y: 26, team: 2 }, // 
  { x: 14, y: 27, team: 2 },  // 
  { x: 16, y: 27, team: 2 },  // 
  { x: 18, y: 27, team: 2 },  
  { x: 20, y: 27, team: 2 },
  { x: 15, y: 28, team: 2 },  
  { x: 19, y: 28, team: 2 },
  
    // Team 3 (Green): 
  { x: 0,  y: 23, team: 3 },
  { x: 3,  y: 23, team: 3 },
  { x: 31, y: 23, team: 3 },
  { x: 34, y: 23, team: 3 },
  { x: 6, y: 4, team: 3 },
  { x: 14, y: 4, team: 3 },
  { x: 20, y: 4, team: 3 },
  { x: 28, y: 4, team: 3 },
];

export const FORT_LISTS = [
// Blue Forts
  { x: 0, y: 0, units: ["Archer"],
    slots: ["Archer" ], maxSlots: 2 },
  { x: 8, y: 1, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Journeyman", "Recruit", "Trainee" ], maxSlots: 4 },
  { x: 12, y: 1, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Recruit", "Trainee", "Journeyman"], maxSlots: 4 },
  { x: 16, y: 1, units: ["Cleric", "Archer"],
    slots: ["Cleric", "Archer"], maxSlots: 2 },
  { x: 18, y: 1, units: ["Cleric", "Archer"],
	slots: ["Archer", "Cleric"], maxSlots: 2 },
  { x: 22, y: 1, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Recruit", "Trainee", "Journeyman"], maxSlots: 4 },
  { x: 26, y: 1, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Journeyman", "Recruit", "Trainee" ], maxSlots: 4 },
  { x: 34, y: 0, units: ["Archer"],
	slots: ["Archer" ], maxSlots: 2 },
    
// Red Forts
  { x: 15, y: 26, units: ["Recruit", "Trainee", "Journeyman"],
    slots: ["Trainee", "Recruit", "Journeyman" ], maxSlots: 3 },
  { x: 19, y: 26, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Journeyman", "Recruit", "Trainee" ], maxSlots: 3 },
  { x: 14, y: 27, units: ["WyvernRider", "PegasusKnight"],
	slots: ["WyvernRider", "PegasusKnight"], maxSlots: 2 },
  { x: 16, y: 27, units: ["Pupil", "Cleric"],
    slots: ["Pupil", "Cleric"], maxSlots: 3 },
  { x: 18, y: 27, units: ["Cleric", "Pupil"],
	slots: ["Cleric", "Pupil"], maxSlots: 3 },
  { x: 20, y: 27, units: ["PegasusKnight", "WyvernRider"],
	slots: ["PegasusKnight", "WyvernRider"], maxSlots: 2 },
  { x: 15, y: 28, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Recruit", "Journeyman", "Trainee" ], maxSlots: 3 },
  { x: 19, y: 28, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Recruit", "Trainee", "Journeyman" ], maxSlots: 3 },
    
// Green Forts
  { x: 0, y: 23, units: ["Initiate", "Revenant", "Bonewalker"],
	slots: ["Initiate", "Revenant", "Bonewalker"], maxSlots: 4 },
  { x: 34, y: 23, units: ["Initiate", "Revenant", "Bonewalker"],
	slots: ["Initiate", "Revenant", "Bonewalker"], maxSlots: 4 },
];

export const BALLISTAS = [
  { x: 0, y: 11, type: "Ballista" },   // or "Iron Ballista" / "Killer Ballista"
  { x: 16, y: 8, type: "Ballista" },
  { x: 18, y: 8, type: "Ballista" },
  { x: 34, y: 11, type: "Ballista" },           
];

// Starting units:
export const STARTING_UNITS = [
  // Team 1 (Blue)
  { x: 17, y: 1, unit: "Lord", team: 1 },
  
  { x: 0, y: 0, unit: "Archer", team: 1 },
  { x: 34, y: 0, unit: "Archer", team: 1 },
  { x: 8, y: 1, unit: "Recruit", team: 1 },
  { x: 12, y: 1, unit: "Recruit", team: 1 },
  { x: 16, y: 1, unit: "Cleric", team: 1 },
  { x: 18, y: 1, unit: "Archer", team: 1 },
  { x: 22, y: 1, unit: "Recruit", team: 1 },
  { x: 26, y: 1, unit: "Recruit", team: 1 },

  // Team 2 (Red)
  { x: 17, y: 27, unit: "Lord", team: 2 },
  
  { x: 15, y: 26, unit: "Trainee", team: 2 },
  { x: 19, y: 26, unit: "Journeyman", team: 2 },
  { x: 14, y: 27, unit: "WyvernRider", team: 2 },
  { x: 16, y: 27, unit: "Pupil", team: 2 },
  { x: 18, y: 27, unit: "Cleric", team: 2 },
  { x: 20, y: 27, unit: "PegasusKnight", team: 2 },
  { x: 15, y: 28, unit: "Recruit", team: 2 },
  { x: 19, y: 28, unit: "Recruit", team: 2 },
  
    // Team 3 (Green), CPU
  { x: 0,  y: 23, unit: "Initiate", team: 3, level: 3, ai: "attack" },
  { x: 3,  y: 23, unit: "Revenant", team: 3, level: 1, ai: "attack" },
  { x: 34,  y: 23, unit: "Initiate", team: 3, level: 3, ai: "attack" },
  { x: 31,  y: 23, unit: "Revenant", team: 3, level: 1, ai: "attack" },
  { x: 6,  y: 4, unit: "Revenant", team: 3, level: 1, ai: "attack" },
  { x: 28,  y: 4, unit: "Revenant", team: 3, level: 1, ai: "attack" },
  { x: 14,  y: 4, unit: "Bonewalker", team: 3, level: 1, ai: "attack" },
  { x: 20,  y: 4, unit: "Bonewalker", team: 3, level: 1, ai: "attack" },
];
