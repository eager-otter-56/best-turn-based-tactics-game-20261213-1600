// Deterministic screenshot scenes behind ?shot=cover|threat|campaign|boss.
// Each stages a real battle through the same state the game plays with —
// positions, HP, charge, selection, forecast and effects — then freezes
// time so the frame is identical on every capture.

import { MISSIONS } from './maps.js';

function place(G, name, x, y, hp) {
  const unit = G.battle.units.find((u) => u.name === name || u.title === name);
  if (!unit) return null;
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  if (hp !== undefined) unit.hp = hp;
  return unit;
}
function placeKind(G, kind, index, x, y, hp) {
  const unit = G.battle.units.filter((u) => u.cls === kind)[index];
  if (!unit) return null;
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  if (hp !== undefined) unit.hp = hp;
  return unit;
}
function freeze(G, t) {
  G.time = t;
  G.frozenTime = t;
  G.banner = null;
  G.shake = 0;
  G.flash = 0;
}

function coverScene(G, api) {
  api.startBattle(MISSIONS[5], { mode: 'campaign' }); // Crossfire Gallery
  freeze(G, 12.4);
  const B = G.battle;
  B.turn = 4;
  B.charge = 100;
  place(G, 'Hollis', 5, 6, 31);
  const vane = place(G, 'Vane', 6, 5, 24);
  place(G, 'Tern', 4, 7, 24);
  place(G, 'Isolde', 7, 6, 19);
  place(G, 'Becket', 6, 7, 25);
  place(G, 'Lark', 8, 5, 21);
  const rusher = placeKind(G, 'rusher', 0, 6, 3, 9);
  placeKind(G, 'brute', 0, 4, 3, 23);
  placeKind(G, 'shooter', 0, 5, 1, 20);
  placeKind(G, 'hexer', 0, 7, 2, 14);
  placeKind(G, 'rusher', 1, 9, 4, 14);
  placeKind(G, 'shooter', 1, 8, 1, 11);
  placeKind(G, 'rusher', 2, 2, 4, 22);
  placeKind(G, 'shooter', 2, 10, 6, 20);
  placeKind(G, 'shooter', 3, 1, 2, 17);
  vane.kills = 2; vane.dealt = 37;
  G.selectedId = vane.id;
  G.forecastId = rusher.id;
  G.hover = { x: 6, y: 3 };
  G.cursor = { x: 6, y: 3 };
  G.threat = false;
  // Log arithmetic matches the staged HP exactly: hulk 32→23, gunner
  // 28→11 (the CRIT floater), runner forecast 9→0, nobody downed yet.
  B.log = [
    '⚡ Isolde → Ballast Hulk: 9 DMG · HP 32→23',
    '💥 CRIT! Lark → Gale Gunner: 17 DMG · HP 28→11',
    'STORM CHARGE +12 (rod circuit closed) → 100/100',
    '⚔ Vane → Squall Runner: 11 DMG · 86% HIT · HP 9→0',
    '☠ LETHAL — no counterattack. Strike!',
  ];
  // One floating number only, over the gunner Lark just critted (8,1);
  // a single slim bolt, no crater/shockwave pile-up over the board.
  api.floaterAt(514, 189, 'CRIT 17', '#ffd60a', 20);
  api.boltTo(8, 1, 2.5);
  G.flash = 0.03;
  for (const p of G.particles) p.at = G.time - 0.12;
  for (const b of G.bolts) b.at = G.time - 0.05;
  for (const r of G.rings) r.at = G.time - 0.14;
  for (const c of G.craters) c.at = G.time - 0.3;
  for (const f of G.floaters) f.at = G.time - 0.18;
}

function threatScene(G, api) {
  api.startBattle(MISSIONS[2], { mode: 'campaign' }); // Hold the Core
  freeze(G, 20.7);
  const B = G.battle;
  B.turn = 5;
  B.charge = 64;
  B.phase = 'enemy';
  if (B.core) B.core.hp = 31;
  place(G, 'Hollis', 4, 4, 27);
  place(G, 'Vane', 7, 4, 22);
  place(G, 'Tern', 3, 6, 18);
  place(G, 'Isolde', 8, 6, 23);
  place(G, 'Becket', 5, 6, 25);
  place(G, 'Lark', 7, 5, 15);
  placeKind(G, 'rusher', 0, 3, 3, 16);
  placeKind(G, 'rusher', 1, 8, 3, 22);
  placeKind(G, 'shooter', 0, 5, 1, 13);
  placeKind(G, 'rusher', 2, 2, 6, 9);
  placeKind(G, 'rusher', 3, 9, 6, 18);
  placeKind(G, 'shooter', 1, 6, 7, 20);
  const brute = placeKind(G, 'brute', 0, 9, 4, 34);
  placeKind(G, 'hexer', 0, 2, 4, 19);
  G.selectedId = brute.id;
  G.actingId = brute.id;
  G.forecastId = null;
  G.threat = true;
  G.hover = { x: 9, y: 4 };
  B.log = [
    '— Turn 5: DEFEND CORE · 2 TURNS LEFT —',
    '⚠ Gale Gunner → CORE: 8 DMG · core HP 39→31',
    '✦ Static Witch hexes Lark: -20% HIT next phase',
    '☠ Ballast Hulk → Hollis: 11 DMG · 78% HIT · HP 38→27',
    'Pink tiles = enemy threat. INCOMING is honest.',
  ];
  const hollis = B.units.find((u) => u.name === 'Hollis');
  api.floater(hollis, '11', '#ff8a9e', 38);
  api.burst(mara, '#ff8a9e', 16);
  for (const p of G.particles) p.at = G.time - 0.1;
  for (const f of G.floaters) f.at = G.time - 0.15;
}

function victoryScene(G, api) {
  api.startBattle(MISSIONS[5], { mode: 'campaign' }); // Crossfire Gallery, won
  freeze(G, 14.6);
  const B = G.battle;
  const hp = { Hollis: 31, Vane: 24, Tern: 19, Isolde: 23, Becket: 25, Lark: 17 };
  for (const unit of B.units) {
    if (unit.side === 'ally') unit.hp = hp[unit.name] ?? unit.hp;
  }
  const mvp = B.units.find((u) => u.name === 'Isolde');
  mvp.kills = 4; mvp.dealt = 63;
  G.screen = 'result';
  G.pendingUpgrade = true;
  G.upgradeChoices = ['coils', 'capacitor', 'edges'];
  G.result = {
    won: true,
    subtitle: 'Mission 6 · Crossfire Gallery — deck clear!',
    stars: 3, turns: 6, kills: 9, dealt: 214, standing: 6,
    shots: 31, hits: 27, accuracy: 87, strikes: 2,
    mvp: 'Isolde', mvpUnit: mvp,
    mvpLine: '63 DMG · 4 kills',
    squadUnits: B.units.filter((u) => u.side === 'ally'),
    nextMission: true,
  };
}

function campaignScene(G) {
  freeze(G, 8.2);
  G.screen = 'campaign';
  G.save.unlocked = 6;
  G.save.stars = { 1: 3, 2: 3, 3: 2, 4: 3, 5: 2 };
  G.save.upgrades = ['plating', 'coils', 'capacitor'];
  G.campaignSel = 6;
}

function bossScene(G, api) {
  api.startBattle(MISSIONS[7], { mode: 'campaign' }); // Captain Tempest
  freeze(G, 16.9);
  const B = G.battle;
  B.turn = 7;
  B.charge = 100;
  place(G, 'Hollis', 4, 5, 24);
  place(G, 'Vane', 6, 5, 18);
  place(G, 'Tern', 2, 6, 15);
  const isolde = place(G, 'Isolde', 5, 4, 17);
  place(G, 'Becket', 7, 6, 21);
  place(G, 'Lark', 8, 5, 12);
  const vex = placeKind(G, 'boss', 0, 5, 1, 34);
  placeKind(G, 'brute', 0, 4, 3, 26);
  placeKind(G, 'brute', 1, 7, 3, 31);
  placeKind(G, 'hexer', 0, 3, 1, 8);
  placeKind(G, 'shooter', 0, 8, 1, 14);
  placeKind(G, 'rusher', 0, 1, 5, 10);
  placeKind(G, 'rusher', 1, 10, 5, 19);
  placeKind(G, 'shooter', 1, 9, 0, 20);
  isolde.kills = 3; isolde.dealt = 58;
  G.selectedId = isolde.id;
  G.forecastId = vex.id;
  G.mode = 'strike';
  G.hover = { x: 5, y: 1 };
  G.cursor = { x: 5, y: 1 };
  B.log = [
    '⚡ Tempest is ENRAGED below half HP: +4 DMG',
    '💥 CRIT! Tern → Static Witch: 19 DMG · HP 27→8',
    'STORM CHARGE +12 (rod circuit closed) → 100/100',
    '⚡ CALL THE STRIKE: 18 DMG in the gold 3×3',
    'Tempest 34 HP — strike, then finish her!',
  ];
  api.floaterAt(252, 146, 'STRIKE 18', '#ffd60a', 27);
  api.boltTo(5, 1, 11);
  api.boltTo(4, 3, 6);
  api.boltTo(7, 3, 6);
  api.burst(vex, '#ffd60a', 34);
  api.strikeImpact(5, 1, true);
  G.flash = 0.07;
  for (const p of G.particles) p.at = G.time - 0.12;
  for (const b of G.bolts) b.at = G.time - 0.04;
  for (const r of G.rings) r.at = G.time - 0.14;
  for (const c of G.craters) c.at = G.time - 0.3;
  for (const f of G.floaters) f.at = G.time - 0.2;
}

export function stageShot(name, G, api) {
  if (name === 'victory') victoryScene(G, api);
  else if (name === 'threat') threatScene(G, api);
  else if (name === 'campaign') campaignScene(G);
  else if (name === 'boss') bossScene(G, api);
  else coverScene(G, api);
}
