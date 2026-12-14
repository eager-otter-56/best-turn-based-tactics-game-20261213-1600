// Campaign data: eight hand-laid deck plans for the breaking sky-fortress,
// plus a seeded skirmish generator. Rows are 12 wide, 9 tall; the legend
// lives in config.js TERRAIN. Objectives: rout, defend, seize, boss.

export const MISSIONS = [
  {
    id: 1, name: 'First Boarders', objective: 'rout', par: 6,
    briefing: 'Boarders on the fore-deck. Rout all 6 and learn the rods.',
    rows: [
      '............',
      '..C......C..',
      '.....HH.....',
      '.R...HH...R.',
      '.....CC.....',
      '..W......W..',
      '.....HH.....',
      '..C......C..',
      '............',
    ],
    allies: [[1, 7], [2, 8], [0, 8], [3, 8], [1, 8], [4, 7]],
    enemies: [['rusher', 5, 1], ['rusher', 6, 1], ['shooter', 8, 0], ['rusher', 3, 0], ['shooter', 9, 2], ['rusher', 7, 2]],
  },
  {
    id: 2, name: 'The Cracked Span', objective: 'rout', par: 7,
    briefing: 'The deck split in the storm. Cross the two bridges, rout 7.',
    rows: [
      '.....XX.....',
      '..C..XX..C..',
      '.....XX..H..',
      '..H.......H.',
      '.R...CC...R.',
      '.....XX.....',
      '..W..XX..W..',
      '.....XX..C..',
      '..C..XX.....',
    ],
    allies: [[0, 4], [1, 3], [0, 8], [1, 5], [0, 2], [2, 4]],
    enemies: [['rusher', 8, 4], ['shooter', 10, 2], ['brute', 9, 4], ['rusher', 11, 6], ['shooter', 8, 7], ['hexer', 10, 5], ['rusher', 7, 3]],
  },
  {
    id: 3, name: 'Hold the Core', objective: 'defend', defendTurns: 6, coreHp: 46, par: 6,
    briefing: 'Defend the storm core for 6 turns. If it falls, we all fall.',
    rows: [
      '............',
      '.C...HH...C.',
      '.....HH.....',
      '..R..KK..R..',
      '.....KK.....',
      '..W..CC..W..',
      '.....HH.....',
      '.C........C.',
      '............',
    ],
    allies: [[4, 5], [7, 5], [3, 7], [8, 7], [5, 6], [6, 6]],
    enemies: [['rusher', 0, 0], ['rusher', 11, 0], ['shooter', 5, 0], ['rusher', 0, 8], ['rusher', 11, 8], ['shooter', 6, 8], ['brute', 11, 4], ['hexer', 0, 4]],
  },
  {
    id: 4, name: 'Wind Lanes', objective: 'rout', par: 7,
    briefing: 'Ride the wind lanes: +10% HIT, +1 MOV. Rout 8 boarders.',
    rows: [
      '..WW....WW..',
      '..WW.CC.WW..',
      '..WW....WW..',
      '.R.WW..WW.R.',
      '....HHHH....',
      '..WW....WW..',
      '..WW.CC.WW..',
      '..WW....WW..',
      '............',
    ],
    allies: [[2, 8], [4, 8], [0, 8], [7, 8], [5, 8], [9, 8]],
    enemies: [['rusher', 2, 1], ['shooter', 5, 0], ['rusher', 9, 1], ['brute', 6, 3], ['hexer', 5, 2], ['shooter', 0, 2], ['rusher', 11, 3], ['shooter', 11, 0]],
  },
  {
    id: 5, name: 'Seize the Helm', objective: 'seize', par: 6,
    briefing: 'Take the helm tile at the stern and SEIZE it. Speed wins.',
    rows: [
      '.....GG.....',
      '..C..HH..C..',
      '.....HH.....',
      '.XX..CC..XX.',
      '.XX..RR..XX.',
      '.....CC.....',
      '..H......H..',
      '..C..WW..C..',
      '............',
    ],
    allies: [[4, 8], [5, 8], [3, 8], [7, 8], [6, 8], [8, 8]],
    enemies: [['brute', 5, 2], ['shooter', 3, 1], ['shooter', 8, 1], ['rusher', 3, 4], ['rusher', 8, 4], ['hexer', 6, 2], ['rusher', 5, 5]],
  },
  {
    id: 6, name: 'Crossfire Gallery', objective: 'rout', par: 8,
    briefing: 'A gallery of cover and high ground. Out-shoot 9 boarders.',
    rows: [
      '.C.C....C.C.',
      '....HHHH....',
      '.C..HHHH..C.',
      '....C..C....',
      '.R...XX...R.',
      '....C..C....',
      '.C..HHHH..C.',
      '....HHHH....',
      '.C.C....C.C.',
    ],
    allies: [[0, 8], [2, 7], [5, 8], [6, 8], [9, 7], [11, 8]],
    enemies: [['shooter', 5, 1], ['shooter', 6, 1], ['rusher', 0, 3], ['rusher', 11, 3], ['brute', 5, 3], ['hexer', 6, 2], ['shooter', 2, 0], ['shooter', 9, 0], ['rusher', 7, 4]],
  },
  {
    id: 7, name: 'The Long Fall', objective: 'defend', defendTurns: 7, coreHp: 52, par: 7,
    briefing: 'The core again, on a deck more hole than floor. Hold 7 turns.',
    rows: [
      '...XX..XX...',
      '.C.XX..XX.C.',
      '......HH....',
      '..R..KKK..R.',
      '.....KKK....',
      '..W...CC.W..',
      '.XX......XX.',
      '.XX..HH..XX.',
      '............',
    ],
    allies: [[4, 6], [7, 6], [3, 8], [8, 8], [5, 7], [6, 7]],
    enemies: [['rusher', 0, 0], ['brute', 11, 2], ['shooter', 5, 0], ['rusher', 11, 8], ['rusher', 0, 8], ['hexer', 11, 5], ['shooter', 6, 0], ['brute', 0, 5], ['rusher', 6, 2]],
  },
  {
    id: 8, name: 'Captain Tempest', objective: 'boss', par: 9,
    briefing: 'Tempest herself, on the breaking crown deck. End the boarding.',
    rows: [
      '....HHHH....',
      '..C.HHHH.C..',
      '.....RR.....',
      '.XX..CC..XX.',
      '.XX..CC..XX.',
      '..W......W..',
      '.....HH.....',
      '..C......C..',
      '............',
    ],
    allies: [[4, 8], [5, 8], [2, 8], [8, 8], [6, 8], [9, 7]],
    enemies: [['boss', 5, 1], ['brute', 4, 3], ['brute', 7, 3], ['hexer', 3, 1], ['shooter', 8, 1], ['rusher', 1, 5], ['rusher', 10, 5], ['shooter', 6, 0]],
  },
];

export function objectiveText(mission, state) {
  const foes = state ? state.units.filter((u) => u.side === 'enemy' && u.hp > 0).length : mission.enemies.length;
  if (mission.objective === 'rout') return `ROUT ALL ${foes}`;
  if (mission.objective === 'boss') return 'DEFEAT CAPTAIN TEMPEST';
  if (mission.objective === 'seize') return 'SEIZE THE HELM';
  const left = Math.max(0, mission.defendTurns - (state ? state.turn - 1 : 0));
  return `DEFEND CORE · ${left} TURNS`;
}

// A seeded skirmish deck: mirrored terrain so neither side is favoured,
// with a rout objective and a mixed boarding party scaled by `heat`.
export function skirmishMission(rng, heat = 1) {
  const rows = [];
  for (let y = 0; y < 9; y += 1) {
    let row = '';
    for (let x = 0; x < 6; x += 1) {
      const roll = rng.next();
      let ch = '.';
      if (y > 0 && y < 8 && x > 0) {
        if (roll < 0.07) ch = 'X';
        else if (roll < 0.16) ch = 'C';
        else if (roll < 0.23) ch = 'H';
        else if (roll < 0.27) ch = 'W';
      }
      row += ch;
    }
    rows.push(row + [...row].reverse().join(''));
  }
  const set = (x, y, ch) => { rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1); };
  set(2, 4, 'R'); set(9, 4, 'R');
  const allies = [[1, 8], [3, 8], [0, 7], [8, 8], [5, 8], [10, 7]];
  for (const [x, y] of allies) set(x, y, '.');
  const kinds = ['rusher', 'shooter', 'rusher', 'hexer', 'brute', 'shooter', 'rusher', 'shooter', 'brute'];
  const spots = [[2, 0], [5, 0], [9, 0], [6, 1], [5, 2], [0, 1], [11, 1], [3, 1], [8, 2]];
  const count = Math.min(9, 6 + heat);
  const enemies = spots.slice(0, count).map(([x, y], i) => { set(x, y, '.'); return [kinds[i], x, y]; });
  return {
    id: 0, name: 'Skirmish Deck', objective: 'rout', par: 8,
    briefing: 'A seeded deck, mirrored and fair. Rout the boarders.',
    rows, allies, enemies,
  };
}
