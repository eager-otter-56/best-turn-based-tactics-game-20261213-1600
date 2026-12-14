// Logic tests for THUNDERHEAD: pathfinding, forecast math, LETHAL,
// charge gain, AI target choice, campaign data validity, determinism.
// Run: node --test tests/logic.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALLY_CLASSES, ENEMY_KINDS, TERRAIN } from '../game/src/config.js';
import { MISSIONS, skirmishMission } from '../game/src/maps.js';
import { buildSquads, initiativeOrder, makeAlly, makeEnemy, resetIdsForTests } from '../game/src/units.js';
import { forecast, gainCharge, resolveStrike, shove } from '../game/src/combat.js';
import { attackTiles, chooseEnemyAction, incomingDamage, pathTo, reachableTiles, threatTiles } from '../game/src/ai.js';
import { dailySeed, makeRng } from '../game/src/random.js';

function blankState(rows, units) {
  return {
    rows, units, charge: 0, turn: 1, phase: 'player', core: null,
    log: [], stats: { shots: 0, hits: 0 },
  };
}
const flatRows = Array.from({ length: 9 }, () => '............');

test('campaign data: 8 missions, 12x9 decks, legal placements', () => {
  assert.equal(MISSIONS.length, 8);
  const objectives = new Set(MISSIONS.map((m) => m.objective));
  assert.deepEqual([...objectives].sort(), ['boss', 'defend', 'rout', 'seize']);
  for (const mission of MISSIONS) {
    assert.equal(mission.rows.length, 9, mission.name);
    for (const row of mission.rows) {
      assert.equal(row.length, 12, `${mission.name}: ${row}`);
      for (const ch of row) assert.ok(TERRAIN[ch], `${mission.name}: bad terrain ${ch}`);
    }
    assert.equal(mission.allies.length, 6, mission.name);
    assert.ok(mission.enemies.length >= 6, mission.name);
    const taken = new Set();
    for (const [x, y] of mission.allies) {
      assert.notEqual(TERRAIN[mission.rows[y][x]].cost, Infinity, `${mission.name} ally on impassable`);
      assert.ok(!taken.has(`${x},${y}`), `${mission.name} stacked units`);
      taken.add(`${x},${y}`);
    }
    for (const [kind, x, y] of mission.enemies) {
      assert.ok(ENEMY_KINDS[kind], `${mission.name}: unknown enemy ${kind}`);
      assert.notEqual(TERRAIN[mission.rows[y][x]].cost, Infinity, `${mission.name} ${kind} on impassable`);
      assert.ok(!taken.has(`${x},${y}`), `${mission.name} stacked units`);
      taken.add(`${x},${y}`);
    }
    if (mission.objective === 'defend') assert.ok(mission.rows.some((r) => r.includes('K')));
    if (mission.objective === 'seize') assert.ok(mission.rows.some((r) => r.includes('G')));
    if (mission.objective === 'boss') assert.ok(mission.enemies.some(([k]) => k === 'boss'));
  }
});

test('six distinct allied classes and five enemy kinds', () => {
  assert.equal(Object.keys(ALLY_CLASSES).length, 6);
  assert.equal(Object.keys(ENEMY_KINDS).length, 5);
  for (const cls of Object.values(ALLY_CLASSES)) {
    assert.ok(cls.ability && cls.ability.cooldown >= 2);
    assert.ok(cls.rngMax >= cls.rngMin && cls.hp > 0 && cls.move >= 4);
  }
});

test('pathfinding: terrain costs, blocked holes, path reconstruction', () => {
  resetIdsForTests();
  const rows = flatRows.slice();
  rows[4] = '.....X......';
  rows[3] = '.....H......';
  const lancer = makeAlly(1, 4, 4); // move 5
  const state = blankState(rows, [lancer]);
  const reach = reachableTiles(state, lancer);
  assert.ok(!reach.has('5,4'), 'broken deck is impassable');
  assert.equal(reach.get('5,3').cost, 3, 'high ground costs 2 to enter (1 + 2)');
  const path = pathTo(reach, 5, 3);
  assert.deepEqual(path[0], { x: 4, y: 4 });
  assert.deepEqual(path[path.length - 1], { x: 5, y: 3 });
  assert.ok(reach.size > 30, 'move 5 reaches a wide diamond');
  // A foe blocks passage; a friend can be passed but not stopped on.
  const foe = makeEnemy('rusher', 4, 3);
  const friend = makeAlly(0, 3, 4);
  const state2 = blankState(flatRows, [lancer, foe, friend]);
  const reach2 = reachableTiles(state2, lancer);
  assert.ok(!reach2.has('4,3'), 'cannot stop on a foe');
  assert.ok(!reach2.has('3,4'), 'cannot stop on a friend');
  assert.ok(reach2.has('2,4'), 'can pass through a friend');
});

test('forecast math: high ground, cover, armour, counterattack', () => {
  resetIdsForTests();
  const rows = flatRows.slice();
  rows[4] = '....HC......';
  const arbalist = makeAlly(2, 4, 4); // dmg 13 hit 84, on high ground
  const rusher = makeEnemy('rusher', 5, 4); // def 1, in cover, dist 1? cover only vs shots
  const state = blankState(rows, [arbalist, rusher]);
  const fc = forecast(state, arbalist, rusher);
  assert.equal(fc.hit, 84 + 10, 'high ground +10% HIT');
  assert.equal(fc.dmg, 13 + 2 - 1, 'high ground +2 DMG minus armour');
  assert.ok(fc.mods.some((m) => m.includes('High ground')));
  // Move the rusher to range 2 in cover: cover applies to the shot.
  rusher.x = 6; rusher.y = 4;
  rows[4] = '....H.C.....';
  const fc2 = forecast(state, arbalist, rusher);
  assert.equal(fc2.hit, 84 + 10 - 20, 'cover -20% HIT');
  assert.equal(fc2.dmg, 13 + 2 - 2 - 1, 'cover -2 DMG');
  assert.ok(fc2.mods.some((m) => m.includes('Cover -20%')));
  // Counterattack when the defender can reach back.
  const warden = makeAlly(0, 4, 6);
  const brute = makeEnemy('brute', 5, 6);
  const state2 = blankState(flatRows, [warden, brute]);
  const fc3 = forecast(state2, warden, brute);
  assert.ok(fc3.counter, 'adjacent brute counters');
  assert.equal(fc3.counter.dmg, Math.max(1, 14 - 2 - 4), 'counter at -2 DMG vs warden armour');
});

test('LETHAL calculation is honest', () => {
  resetIdsForTests();
  const lancer = makeAlly(1, 5, 5); // dmg 12
  const rusher = makeEnemy('rusher', 5, 3); // def 1 -> takes 11
  rusher.hp = 11;
  const state = blankState(flatRows, [lancer, rusher]);
  const fc = forecast(state, lancer, rusher);
  assert.equal(fc.dmg, 11);
  assert.equal(fc.lethal, true);
  assert.equal(fc.defenderHpAfter, 0);
  assert.equal(fc.counter, null, 'no counter from the dead');
  rusher.hp = 12;
  const fc2 = forecast(state, lancer, rusher);
  assert.equal(fc2.lethal, false);
  assert.equal(fc2.critLethal, true, 'crit 18 would kill 12 HP');
});

test('skirmisher flanking bonus needs a pinning ally', () => {
  resetIdsForTests();
  const juno = makeAlly(5, 5, 5);
  const warden = makeAlly(0, 5, 3);
  const rusher = makeEnemy('rusher', 5, 4);
  const withPin = forecast(blankState(flatRows, [juno, warden, rusher]), juno, rusher);
  assert.equal(withPin.dmg, 10 + 4 - 1);
  assert.equal(withPin.crit, 25 + 15);
  const solo = forecast(blankState(flatRows, [juno, rusher]), juno, rusher);
  assert.equal(solo.dmg, 10 - 1);
});

test('charge gain: kills, hurt allies, cap at 100', () => {
  resetIdsForTests();
  const lancer = makeAlly(1, 5, 5);
  lancer.hit = 100; lancer.crit = 0;
  const rusher = makeEnemy('rusher', 5, 4);
  rusher.hp = 5;
  const state = blankState(flatRows, [lancer, rusher]);
  resolveStrike(state, lancer, rusher, makeRng(7));
  assert.equal(rusher.hp, 0);
  assert.equal(state.charge, 12, 'kill grants +12');
  gainCharge(state, 500, 'test');
  assert.equal(state.charge, 100, 'charge caps at 100');
  const brute = makeEnemy('brute', 0, 0);
  brute.hit = 100; brute.crit = 0;
  const warden = makeAlly(0, 0, 1);
  warden.crit = 0; // keep the counterattack from adding crit charge
  const state2 = blankState(flatRows, [brute, warden]);
  resolveStrike(state2, brute, warden, makeRng(3));
  assert.equal(state2.charge, 4, 'ally hurt grants +4');
});

test('AI target choice: finishes the wounded, advances otherwise', () => {
  resetIdsForTests();
  const rusher = makeEnemy('rusher', 6, 4);
  const healthy = makeAlly(0, 6, 6); // warden 38 HP, dist 2
  const wounded = makeAlly(2, 4, 4); // arbalist, dist 2
  wounded.hp = 6; // rusher dmg 9 - def 1 = 8: lethal
  const state = blankState(flatRows, [rusher, healthy, wounded]);
  const action = chooseEnemyAction(state, rusher);
  assert.equal(action.kind, 'attack');
  assert.equal(action.targetId, wounded.id, 'AI takes the kill');
  assert.ok(action.forecast.lethal);
  // Far away: the action must close distance.
  const far = makeEnemy('rusher', 0, 0);
  const target = makeAlly(0, 11, 8);
  const action2 = chooseEnemyAction(blankState(flatRows, [far, target]), far);
  const distAfter = Math.abs(action2.dest.x - 11) + Math.abs(action2.dest.y - 8);
  assert.ok(distAfter < 19, 'AI advances toward the squad');
  // Static Witch prefers to hex a fresh ally it cannot kill.
  const hexer = makeEnemy('hexer', 6, 4);
  const warden = makeAlly(0, 6, 6);
  const action3 = chooseEnemyAction(blankState(flatRows, [hexer, warden]), hexer);
  assert.equal(action3.kind, 'hex');
});

test('threat overlay and INCOMING projection agree with ranges', () => {
  resetIdsForTests();
  const shooter = makeEnemy('shooter', 6, 0); // move 4, range 2-3
  const arbalist = makeAlly(2, 6, 5);
  const state = blankState(flatRows, [shooter, arbalist]);
  const threat = threatTiles(state);
  assert.ok(threat.has('6,5'), 'shooter can reach and hit the arbalist tile');
  const incoming = incomingDamage(state);
  assert.ok(incoming.get(arbalist.id).dmg > 0, 'INCOMING projects real damage');
  const far = makeAlly(0, 0, 8);
  const state2 = blankState(flatRows, [makeEnemy('rusher', 11, 0), far]);
  assert.equal(incomingDamage(state2).get(far.id).dmg, 0, 'out of reach means no incoming');
  const tiles = attackTiles(state, shooter);
  assert.ok(tiles.size > 20);
});

test('shove into a broken deck is a fall', () => {
  resetIdsForTests();
  const rows = flatRows.slice();
  rows[4] = '......X.....';
  const warden = makeAlly(0, 4, 4);
  const rusher = makeEnemy('rusher', 5, 4);
  const state = blankState(rows, [warden, rusher]);
  const events = shove(state, warden, rusher, 1, 0);
  assert.equal(rusher.hp, 22 - 8);
  assert.ok(events.some((e) => e.text.includes('FALL')));
});

test('determinism: same seed, same rolls; skirmish decks repeat', () => {
  const run = () => {
    resetIdsForTests();
    const lancer = makeAlly(1, 5, 5);
    const foes = [makeEnemy('rusher', 5, 4), makeEnemy('brute', 4, 5), makeEnemy('shooter', 5, 3)];
    const state = blankState(flatRows, [lancer, ...foes]);
    const rng = makeRng('determinism-check');
    const results = foes.map((foe) => {
      const { events } = resolveStrike(state, lancer, foe, rng, { noCounter: true });
      return events.map((e) => e.text).join('|');
    });
    return { results, charge: state.charge, hp: foes.map((f) => f.hp) };
  };
  assert.deepEqual(run(), run());
  const deckA = skirmishMission(makeRng('daily-x'), 2);
  const deckB = skirmishMission(makeRng('daily-x'), 2);
  assert.deepEqual(deckA, deckB);
  assert.equal(deckA.rows.length, 9);
  assert.ok(deckA.rows.every((r) => r.length === 12));
  assert.match(dailySeed(new Date(2026, 11, 14)), /2026-12-14/);
});

test('initiative order and squad building with upgrades/wounds', () => {
  resetIdsForTests();
  const units = buildSquads(MISSIONS[0], ['plating', 'coils'], ['Hollis']);
  assert.equal(units.filter((u) => u.side === 'ally').length, 6);
  const mara = units.find((u) => u.name === 'Hollis');
  assert.equal(mara.maxHp, 38 + 5 - 8, 'plating then wound');
  assert.equal(mara.dmg, 11 + 2, 'coils +2 DMG');
  const order = initiativeOrder(units);
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i - 1].spd >= order[i].spd);
  assert.equal(order[0].name, 'Lark', 'skirmisher spd 11 leads');
});
