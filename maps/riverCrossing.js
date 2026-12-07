export const HUMAN_TEAMS = [1, 2, 3, 4];     // teams a player may control. Teams not in list default to CPU if present 

// "human" = trainee classes, "monster" = monster classes. Any mix of 4 teams.
export const TEAM_ROSTERS = { 1: "human", 2: "monster", 3: "human", 4: "monster" };
export const FOG_OF_WAR = true;

export const WIN_RULES = {
  fortPercent: 60,       // % of all forts AND caves to hold. null = off
  throneCapture: true,   // capturing a contender's throne wins
  contenders: [1, 2, 3, 4]     // the teams that can win
};

export const MAP_LAYOUT = `
h	$	.	.	~	~	.	.	T	.	.	.	T	~	~	T	.	.	.	~	~	.	.	$	h
H	.	O	.	~	.	.	.	.	.	T	.	T	.	~	T	.	O	.	.	~	.	O	.	H
.	O	.	.	B	.	.	.	.	O	G	T	.	.	~	G	T	.	.	.	B	.	.	O	.
O	.	.	.	~	.	T	T	T	~	~	~	.	.	~	T	.	T	T	T	~	.	.	.	O
.	.	.	.	~	T	T	T	~	~	T	~	~	~	~	~	~	~	T	T	~	.	.	.	.
~	B	~	~	~	~	~	~	~	T	.	.	.	.	~	T	T	~	~	~	~	~	~	B	~
.	.	.	.	~	.	G	T	~	~	~	.	T	.	~	T	.	.	G	.	~	T	.	.	.
.	.	.	.	~	.	.	O	T	T	~	.	.	T	~	T	.	O	T	.	~	T	T	T	.
O	T	.	~	~	.	.	T	.	T	~	~	.	.	~	.	T	T	.	~	~	~	.	.	.
T	G	T	~	.	.	T	G	.	.	.	~	B	~	~	.	.	G	T	~	T	~	~	.	O
~	~	~	~	~	~	~	~	~	~	~	~	T	.	~	.	~	~	~	~	.	T	~	G	.
~	.	.	~	.	.	.	T	.	~	.	P	M	P	~	~	~	T	.	.	.	~	~	.	.
T	.	.	~	.	.	T	.	.	B	T	M	O	M	T	B	.	.	T	.	.	~	.	.	.
.	T	~	~	.	.	.	T	~	~	~	P	M	P	.	~	.	T	.	.	.	~	.	.	~
T	G	~	T	.	~	~	~	~	.	~	.	T	~	~	~	~	~	~	~	~	~	~	~	~
O	.	~	~	T	~	T	G	.	.	~	~	B	~	.	.	.	G	T	.	.	~	T	G	T
.	.	.	~	~	~	.	T	T	.	~	.	.	~	~	T	.	T	.	.	~	~	.	T	O
.	T	T	T	~	.	T	O	.	T	~	T	.	.	~	T	T	O	.	.	~	.	.	.	.
.	.	.	T	~	.	G	.	.	T	~	.	T	.	~	~	~	T	G	.	~	.	.	.	.
~	B	~	~	~	~	~	~	T	T	~	.	.	.	.	T	~	~	~	~	~	~	~	B	~
.	.	.	.	~	T	T	~	~	~	~	~	~	~	T	~	~	T	T	T	~	.	.	.	.
O	.	.	.	~	T	T	T	.	T	~	.	.	~	~	~	T	T	T	.	~	.	.	.	O
h	O	.	.	B	.	.	.	T	G	~	.	.	T	G	O	.	.	.	.	B	.	.	O	h
H	.	O	.	~	.	.	O	.	T	~	.	T	.	T	.	.	.	.	.	~	.	O	.	H
.	$	.	.	~	~	.	.	.	T	~	~	T	.	.	.	T	.	.	~	~	.	.	$	.
`;

export const BALLISTAS = [
  { x: 3, y: 4, type: "Ballista" },   // or "Iron Ballista" / "Killer Ballista"
  { x: 3, y: 20, type: "Ballista" },
  { x: 21, y: 4, type: "Ballista" },
  { x: 21, y: 20, type: "Ballista" }, 
  { x: 10, y: 11, type: "Ballista" },
  { x: 13, y: 10, type: "Ballista" }, 
  { x: 14, y: 13, type: "Ballista" },
  { x: 11, y: 14, type: "Ballista" },           
];

export const STRONGHOLD_OWNERS = [
  // Team 1 (Blue) 
  { x: 0, y: 1, team: 1 },  
  { x: 0, y: 3, team: 1 },   
  { x: 1, y: 2, team: 1 },  
  { x: 2, y: 1, team: 1 },   

  // Team 2 (Red) 
  { x: 24, y: 1, team: 2 }, 
  { x: 24, y: 3, team: 2 },  
  { x: 23, y: 2, team: 2 }, 
  { x: 22, y: 1, team: 2 },  
  
  // Team 3 (Green): 
  { x: 0,  y: 23,  team: 3 },
  { x: 0,  y: 21, team: 3 },
  { x: 1, y: 22,  team: 3 },
  { x: 2, y: 23, team: 3 },
  
  // Team 4 (Purple): 
  { x: 24,  y: 23,  team: 4 },
  { x: 24,  y: 21, team: 4 },
  { x: 23, y: 22,  team: 4 },
  { x: 22, y: 23, team: 4 },
];

export const FORT_LISTS = [
// Blue Forts
  { x: 0, y: 3, units: ["Recruit", "Trainee", "Journeyman"],
    slots: ["Trainee", "Journeyman", "Recruit" ], maxSlots: 3 },
  { x: 1, y: 2, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Journeyman", "Recruit", "Trainee" ], maxSlots: 3 },
  { x: 2, y: 1, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Recruit", "Trainee", "Journeyman"], maxSlots: 3 },
// Green Forts
  { x: 0, y: 21, units: ["Recruit", "Trainee", "Journeyman"],
    slots: ["Trainee", "Journeyman", "Recruit" ], maxSlots: 3 },
  { x: 1, y: 22, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Journeyman", "Recruit", "Trainee" ], maxSlots: 3 },
  { x: 2, y: 23, units: ["Recruit", "Trainee", "Journeyman"],
	slots: ["Recruit", "Trainee", "Journeyman"], maxSlots: 3 },
    
// Red Forts
  { x: 24, y: 3, units: ["Initiate", "Revenant", "Bonewalker"],
    slots: ["Initiate", "Revenant", "Bonewalker"], maxSlots: 3 },
  { x: 23, y: 2, units: ["Initiate", "Revenant", "Bonewalker"],
	slots: ["Revenant", "Bonewalker", "Initiate"], maxSlots: 3 },
  { x: 22, y: 1, units: ["Initiate", "Revenant", "Bonewalker"],
	slots: ["Bonewalker", "Initiate", "Revenant"], maxSlots: 3 },
// Purple Forts
  { x: 24, y: 21, units: ["Initiate", "Revenant", "Bonewalker"],
    slots: ["Initiate", "Revenant", "Bonewalker"], maxSlots: 3 },
  { x: 23, y: 22, units: ["Initiate", "Revenant", "Bonewalker"],
	slots: ["Revenant", "Bonewalker", "Initiate"], maxSlots: 3 },
  { x: 22, y: 23, units: ["Initiate", "Revenant", "Bonewalker"],
	slots: ["Bonewalker", "Initiate", "Revenant"], maxSlots: 3 },
];

// Starting units:
export const STARTING_UNITS = [
  // Team 1 (Blue)
  { x: 0, y: 1, unit: "Lord", team: 1 },

  // Team 2 (Red)
  { x: 24, y: 1, unit: "Lord", team: 2 },
  
  // Team 2 (Green)
  { x: 0, y: 23, unit: "Lord", team: 3 },
  
  // Team 4 (Purple)
  { x: 24, y: 23, unit: "Lord", team: 4 },
    
];