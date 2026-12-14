// THUNDERHEAD — shared constants: board geometry, palette, terrain rules,
// the six allied classes, the five enemy kinds, and the upgrade pool.
// Everything numeric that the forecast panel shows is derived from these tables.

export const COLS = 12;
export const ROWS = 9;
export const TILE = 62;
export const BOARD_X = 24;
export const BOARD_Y = 96;
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const PANEL_X = 788;

export const PALETTE = {
  skyTop: '#7fd4f2', skyMid: '#bdeef7', skyLow: '#fff3d6',
  deckA: '#fdfaf0', deckB: '#d9f2ec', deckEdge: '#0e7c86', brass: '#c9962e',
  ink: '#12303f', muted: '#4c6b78', panel: '#fffdf4', panelEdge: '#0e7c86',
  ally: '#0e8a94', allyLight: '#e8fffb', gold: '#f2b705',
  enemy: '#d81b60', enemyDark: '#8e1040', moveBlue: '#2f7df6', attackRed: '#f04438',
  threat: '#ff5d8f', lightning: '#ffd60a', good: '#159947', bad: '#d92d20',
};

// Terrain keyed by the single character used in maps.js deck plans.
// cost: movement points to enter (Infinity = impassable).
export const TERRAIN = {
  '.': { name: 'Deck plate', cost: 1, hitMod: 0, dmgMod: 0, note: 'open porcelain deck' },
  H: { name: 'High ground', cost: 2, hitMod: 10, dmgMod: 2, note: '+10% HIT, +2 DMG from above' },
  C: { name: 'Cover', cost: 1, hitMod: 0, dmgMod: 0, cover: 20, note: 'shots into cover: -20% HIT, -2 DMG' },
  R: { name: 'Storm rod', cost: Infinity, hitMod: 0, dmgMod: 0, note: 'end beside a rod: +8 STORM CHARGE' },
  X: { name: 'Broken deck', cost: Infinity, hitMod: 0, dmgMod: 0, note: 'a hole in the sky — impassable, falls hurt' },
  W: { name: 'Wind lane', cost: 1, hitMod: 10, dmgMod: 0, note: '+10% HIT, +1 MOV next turn' },
  K: { name: 'Storm core', cost: Infinity, hitMod: 0, dmgMod: 0, note: 'defend it or the fortress falls' },
  G: { name: 'Helm', cost: 1, hitMod: 0, dmgMod: 0, note: 'stand here and SEIZE to win' },
};

export const ALLY_CLASSES = {
  warden: {
    title: 'Warden', icon: 'WD', hp: 38, move: 4, rngMin: 1, rngMax: 1, dmg: 11,
    hit: 88, crit: 10, def: 4, spd: 5, color: '#0e8a94', accent: '#f2b705',
    ability: { name: 'Aegis Wall', kind: 'self', cooldown: 3, text: '+4 DEF to self and adjacent allies for 1 turn' },
    blurb: 'Melee tank. Holds the line where the deck breaks.',
  },
  lancer: {
    title: 'Lancer', icon: 'LN', hp: 30, move: 5, rngMin: 1, rngMax: 2, dmg: 12,
    hit: 86, crit: 15, def: 2, spd: 8, color: '#12805c', accent: '#ffe45e',
    ability: { name: 'Piercing Line', kind: 'enemy', cooldown: 3, text: 'Range-2 strike; the foe behind takes 8' },
    blurb: 'Reach 2. Pokes over cover and through ranks.',
  },
  arbalist: {
    title: 'Arbalist', icon: 'AR', hp: 24, move: 4, rngMin: 2, rngMax: 4, dmg: 13,
    hit: 84, crit: 20, def: 1, spd: 7, color: '#1d6fd1', accent: '#ffd60a',
    ability: { name: 'Deadeye', kind: 'enemy', cooldown: 3, text: 'Range 2-5 shot at +30% HIT and +6 DMG' },
    blurb: 'Ranged 2-4. Deadly from high ground, helpless adjacent.',
  },
  stormcaller: {
    title: 'Stormcaller', icon: 'ST', hp: 23, move: 4, rngMin: 1, rngMax: 3, dmg: 10,
    hit: 82, crit: 12, def: 1, spd: 6, color: '#6c3fd4', accent: '#ffd60a',
    ability: { name: 'Chain Tempest', kind: 'tile', cooldown: 3, text: '3x3 lightning burst, 8 DMG, range 3' },
    blurb: 'Area lightning. Punishes clustered boarders.',
  },
  mender: {
    title: 'Mender', icon: 'MD', hp: 25, move: 5, rngMin: 1, rngMax: 2, dmg: 7,
    hit: 85, crit: 5, def: 2, spd: 9, color: '#0aa06e', accent: '#ffffff',
    ability: { name: 'Mend', kind: 'ally', cooldown: 2, text: 'Restore 14 HP at range 3, clears hex' },
    blurb: 'Healer. Click a wounded ally in range to mend 10 HP.',
  },
  skirmisher: {
    title: 'Skirmisher', icon: 'SK', hp: 26, move: 6, rngMin: 1, rngMax: 1, dmg: 10,
    hit: 90, crit: 25, def: 1, spd: 11, color: '#e07b00', accent: '#12303f',
    ability: { name: 'Slipstream', kind: 'tile', cooldown: 3, text: 'Dash up to 4 tiles, then still attack' },
    blurb: 'Fast flanker: +4 DMG and +15% CRIT when an ally pins the target.',
  },
};

// The named squad. Names are ours; classes carry the numbers.
// Storm-crew names: rigging, weather and deck gear, not stock fantasy.
export const SQUAD = [
  { cls: 'warden', name: 'Hollis' },
  { cls: 'lancer', name: 'Vane' },
  { cls: 'arbalist', name: 'Tern' },
  { cls: 'stormcaller', name: 'Isolde' },
  { cls: 'mender', name: 'Becket' },
  { cls: 'skirmisher', name: 'Lark' },
];

export const ENEMY_KINDS = {
  rusher: {
    title: 'Squall Runner', icon: 'SR', hp: 22, move: 5, rngMin: 1, rngMax: 1, dmg: 9,
    hit: 82, crit: 10, def: 1, spd: 10, color: '#d81b60', accent: '#ffd60a',
    blurb: 'Fast boarder riding the gust. Runs at your weakest ally.',
  },
  shooter: {
    title: 'Gale Gunner', icon: 'GG', hp: 20, move: 4, rngMin: 2, rngMax: 3, dmg: 10,
    hit: 80, crit: 12, def: 1, spd: 7, color: '#ad1457', accent: '#ffffff',
    blurb: 'Ranged 2-3. Keeps its distance and uses cover.',
  },
  brute: {
    title: 'Ballast Hulk', icon: 'BH', hp: 40, move: 3, rngMin: 1, rngMax: 1, dmg: 14,
    hit: 78, crit: 8, def: 3, spd: 4, color: '#8e1040', accent: '#ff8a5c',
    blurb: 'Ballast-iron wall of muscle. Slam hits everyone adjacent.',
  },
  hexer: {
    title: 'Static Witch', icon: 'SW', hp: 19, move: 4, rngMin: 1, rngMax: 3, dmg: 7,
    hit: 84, crit: 5, def: 0, spd: 8, color: '#7b1fa2', accent: '#69f0ae',
    blurb: 'Support: static-hexes allies (-20% HIT), mends its own side.',
  },
  boss: {
    title: 'Boarding Captain', icon: 'CT', hp: 78, move: 4, rngMin: 1, rngMax: 2, dmg: 16,
    hit: 86, crit: 15, def: 4, spd: 9, color: '#c21807', accent: '#ffd60a',
    blurb: 'The boarder captain. Enrages below half HP: +4 DMG.',
  },
};

export const UPGRADES = [
  { id: 'plating', name: 'Porcelain Plating', text: '+5 max HP to the whole squad', apply: (u) => { u.maxHp += 5; u.hp += 5; } },
  { id: 'coils', name: 'Copper Coils', text: '+2 DMG to the whole squad', apply: (u) => { u.dmg += 2; } },
  { id: 'sights', name: 'Brass Sights', text: '+6% HIT to the whole squad', apply: (u) => { u.hit += 6; } },
  { id: 'boots', name: 'Wind Boots', text: '+1 MOV to the whole squad', apply: (u) => { u.move += 1; } },
  { id: 'capacitor', name: 'Storm Capacitor', text: 'Start each mission at 35 STORM CHARGE', apply: () => {} },
  { id: 'edges', name: 'Gale Edges', text: '+8% CRIT to the whole squad', apply: (u) => { u.crit += 8; } },
  { id: 'warding', name: 'Warding Inlay', text: '+1 DEF to the whole squad', apply: (u) => { u.def += 1; } },
  { id: 'quickhands', name: 'Quick Hands', text: 'Abilities cool down 1 turn faster', apply: () => {} },
];

export const CHARGE_MAX = 100;
export const CHARGE_GAIN = { kill: 12, rod: 8, hurt: 4, crit: 3, strikeCost: 100 };
export const STRIKE_DMG = 18;
export const FALL_DMG = 8;
