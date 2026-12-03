export const HUMAN_TEAMS = [1, 2, 3, 4];     // teams a player may control. Teams not in list default to CPU if present 

// "human" = trainee classes, "monster" = monster classes. Any mix of 4 teams.
export const TEAM_ROSTERS = { 1: "human", 2: "monster", 3: "human", 4: "monster" };

export const WIN_RULES = {
  fortPercent: 50,       // % of all forts AND caves to hold. null = off
  throneCapture: true,   // capturing a contender's throne wins
  contenders: [1, 2, 3, 4]     // the teams that can win
};

export const MAP_LAYOUT = `
h	$	.	.	~	~	.	.	.	.	.	.	.	~	~	.	.	.	.	~	~	.	.	$	h
H	.	O	.	~	.	.	.	.	.	.	.	.	.	~	.	.	O	.	.	~	.	O	.	H
.	O	.	.	B	.	.	.	.	O	G	.	.	.	~	G	.	.	.	.	B	.	.	O	.
O	.	.	.	~	.	.	.	.	~	~	~	.	.	~	.	.	.	.	.	~	.	.	.	O
.	.	.	.	~	.	.	.	~	~	.	~	~	~	~	~	~	~	.	.	~	.	.	.	.
~	B	~	~	~	~	~	~	~	.	.	.	.	.	~	.	.	~	~	~	~	~	~	B	~
.	.	.	.	~	.	G	.	~	~	~	.	.	.	~	.	.	.	G	.	~	.	.	.	.
.	.	.	.	~	.	.	O	.	.	~	.	.	.	~	.	.	O	.	.	~	.	.	.	.
O	.	.	~	~	.	.	.	.	.	~	~	.	.	~	.	.	.	.	~	~	~	.	.	.
.	G	.	~	.	.	.	G	.	.	.	~	B	~	~	.	.	G	.	~	.	~	~	.	O
~	~	~	~	~	~	~	~	~	~	~	~	.	.	~	.	~	~	~	~	.	.	~	G	.
~	.	.	~	.	.	.	.	.	~	.	P	M	P	~	~	~	.	.	.	.	~	~	.	.
.	.	.	~	.	.	.	.	.	B	.	M	O	M	.	B	.	.	.	.	.	~	.	.	.
.	.	~	~	.	.	.	.	~	~	~	P	M	P	.	~	.	.	.	.	.	~	.	.	~
.	G	~	.	.	~	~	~	~	.	~	.	.	~	~	~	~	~	~	~	~	~	~	~	~
O	.	~	~	.	~	.	G	.	.	~	~	B	~	.	.	.	G	.	.	.	~	.	G	.
.	.	.	~	~	~	.	.	.	.	~	.	.	~	~	.	.	.	.	.	~	~	.	.	O
.	.	.	.	~	.	.	O	.	.	~	.	.	.	~	.	.	O	.	.	~	.	.	.	.
.	.	.	.	~	.	G	.	.	.	~	.	.	.	~	~	~	.	G	.	~	.	.	.	.
~	B	~	~	~	~	~	~	.	.	~	.	.	.	.	.	~	~	~	~	~	~	~	B	~
.	.	.	.	~	.	.	~	~	~	~	~	~	~	.	~	~	.	.	.	~	.	.	.	.
O	.	.	.	~	.	.	.	.	.	~	.	.	~	~	~	.	.	.	.	~	.	.	.	O
h	O	.	.	B	.	.	.	.	G	~	.	.	.	G	O	.	.	.	.	B	.	.	O	h
H	.	O	.	~	.	.	O	.	.	~	.	.	.	.	.	.	.	.	.	~	.	O	.	H
.	$	.	.	~	~	.	.	.	.	~	~	.	.	.	.	.	.	.	~	~	.	.	$	.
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