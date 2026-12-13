// Movement and enemy brains: Dijkstra reachability over terrain costs,
// path reconstruction for the preview line, threat projection for the
// INCOMING readout, and a scored search over every (tile, target) pair.

import { COLS, ROWS, TERRAIN } from './config.js';
import { forecast, tileAt, unitAt } from './combat.js';
import { alive, inRangeBand, manhattan } from './units.js';

const key = (x, y) => `${x},${y}`;
export const moveBudget = (state, unit) =>
  unit.move + (tileAt(state, unit.x, unit.y) === 'W' ? 1 : 0);

// Every tile `unit` can end its move on, with cost and parent for paths.
// Friendly units may be passed through; foes and holes block outright.
export function reachableTiles(state, unit) {
  const budget = moveBudget(state, unit);
  const best = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, from: null }]]);
  const queue = [best.get(key(unit.x, unit.y))];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const step = TERRAIN[tileAt(state, nx, ny)].cost;
      if (step === Infinity) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const old = best.get(key(nx, ny));
      if (!old || cost < old.cost) {
        const node = { x: nx, y: ny, cost, from: key(cur.x, cur.y) };
        best.set(key(nx, ny), node);
        queue.push(node);
      }
    }
  }
  // Cannot stop on a tile another unit holds.
  for (const [k, node] of best) {
    const occupant = unitAt(state, node.x, node.y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

export function pathTo(reach, x, y) {
  const path = [];
  let node = reach.get(key(x, y));
  if (!node) return path;
  while (node) {
    path.unshift({ x: node.x, y: node.y });
    node = node.from ? reach.get(node.from) : null;
  }
  return path;
}

// Tiles a unit could strike from anywhere it can move to this turn.
export function attackTiles(state, unit, reach = reachableTiles(state, unit)) {
  const tiles = new Map();
  for (const node of reach.values()) {
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if (inRangeBand(unit, manhattan(node.x, node.y, x, y))) tiles.set(key(x, y), { x, y });
      }
    }
  }
  return tiles;
}

// The red threat overlay: every tile any living enemy can hit next phase.
export function threatTiles(state) {
  const tiles = new Map();
  for (const foe of state.units.filter((u) => u.side === 'enemy' && alive(u))) {
    for (const [k, t] of attackTiles(state, foe)) tiles.set(k, t);
  }
  return tiles;
}

// Projected enemy-phase damage per ally: the honest INCOMING number.
// Each foe is assigned to the one target its own scoring would pick
// (kill first, then wounded, then expected damage; the core competes),
// so the projection reads like the enemy phase will actually play.
export function incomingDamage(state) {
  const totals = new Map();
  const allies = state.units.filter((u) => u.side === 'ally' && alive(u));
  for (const ally of allies) totals.set(ally.id, { dmg: 0, from: [] });
  for (const foe of state.units.filter((u) => u.side === 'enemy' && alive(u))) {
    const reach = reachableTiles(state, foe);
    let best = null;
    const considerTarget = (ally, tx, ty, hp, maxHp) => {
      for (const node of reach.values()) {
        if (!inRangeBand(foe, manhattan(node.x, node.y, tx, ty))) continue;
        const probe = ally || {
          id: -1, x: tx, y: ty, hp, maxHp, def: 2, buffDef: 0, cls: 'core',
          side: 'ally', rngMin: 0, rngMax: 0, dmg: 0, hit: 0, crit: 0, hexed: 0, boss: false,
        };
        const fc = forecast(state, foe, probe, node.x, node.y, { noCounter: true });
        let score = fc.expected * 3 + (1 - hp / maxHp) * 22;
        if (fc.lethal) score += 70;
        else if (fc.critLethal) score += 24;
        if (!ally) score += 14;
        if (!best || score > best.score) best = { ally, fc, score };
      }
    };
    for (const ally of allies) considerTarget(ally, ally.x, ally.y, ally.hp, ally.maxHp);
    if (state.core && state.core.hp > 0) {
      for (const [cx, cy] of state.core.tiles) considerTarget(null, cx, cy, state.core.hp, state.core.maxHp);
    }
    if (best && best.ally) {
      const entry = totals.get(best.ally.id);
      entry.dmg += best.fc.dmg;
      entry.from.push(foe.name);
    }
  }
  return totals;
}

function dangerAt(state, unit, x, y) {
  let danger = 0;
  for (const foe of state.units.filter((u) => u.side !== unit.side && alive(u))) {
    if (manhattan(x, y, foe.x, foe.y) <= foe.move + foe.rngMax) danger += foe.dmg * 0.35;
  }
  return danger;
}

function terrainBonus(state, x, y) {
  const t = tileAt(state, x, y);
  if (t === 'H') return 7;
  if (t === 'C') return 6;
  if (t === 'W') return 3;
  return 0;
}

// Score every (destination, target) pair and pick the best enemy action.
// Kills and finishing wounded allies dominate; cover, high ground and
// staying out of the squad's reach break ties. Hexers mend and hex;
// brutes slam clusters; everyone else advances on the nearest target.
export function chooseEnemyAction(state, unit) {
  const reach = reachableTiles(state, unit);
  const allies = state.units.filter((u) => u.side === 'ally' && alive(u));
  const friends = state.units.filter((u) => u.side === 'enemy' && alive(u) && u.id !== unit.id);
  let best = null;
  const consider = (action) => { if (!best || action.score > best.score) best = action; };

  for (const node of reach.values()) {
    const base = terrainBonus(state, node.x, node.y) - dangerAt(state, unit, node.x, node.y) * 0.6;
    // Plain advance toward the nearest ally (or the core).
    let nearest = Infinity;
    for (const ally of allies) nearest = Math.min(nearest, manhattan(node.x, node.y, ally.x, ally.y));
    if (state.core && state.core.hp > 0) {
      for (const [cx, cy] of state.core.tiles) nearest = Math.min(nearest, manhattan(node.x, node.y, cx, cy));
    }
    consider({ kind: 'move', dest: node, path: pathTo(reach, node.x, node.y), score: base - nearest * 4 });

    for (const ally of allies) {
      const dist = manhattan(node.x, node.y, ally.x, ally.y);
      if (unit.cls === 'hexer' && dist <= 3 && ally.hexed === 0) {
        consider({ kind: 'hex', dest: node, path: pathTo(reach, node.x, node.y), targetId: ally.id, score: base + 26 + ally.dmg });
      }
      if (!inRangeBand(unit, dist)) continue;
      const fc = forecast(state, unit, ally, node.x, node.y);
      let score = base + fc.expected * 3;
      if (fc.lethal) score += 70;
      else if (fc.critLethal) score += 24;
      score += (1 - ally.hp / ally.maxHp) * 22; // focus the wounded
      if (ally.cls === 'mender') score += 10;
      if (fc.counter) score -= fc.counter.expected * 1.6;
      consider({ kind: 'attack', dest: node, path: pathTo(reach, node.x, node.y), targetId: ally.id, forecast: fc, score });
    }

    if (unit.cls === 'brute') {
      const adjacent = allies.filter((a) => manhattan(node.x, node.y, a.x, a.y) === 1);
      if (adjacent.length >= 2) {
        consider({ kind: 'slam', dest: node, path: pathTo(reach, node.x, node.y), score: base + 30 + adjacent.length * 16 });
      }
    }
    if (unit.cls === 'hexer') {
      for (const friend of friends) {
        if (friend.hp < friend.maxHp - 6 && manhattan(node.x, node.y, friend.x, friend.y) <= 3) {
          consider({ kind: 'mend', dest: node, path: pathTo(reach, node.x, node.y), targetId: friend.id, score: base + 34 + (friend.maxHp - friend.hp) });
        }
      }
    }
    if (state.core && state.core.hp > 0) {
      for (const [cx, cy] of state.core.tiles) {
        const dist = manhattan(node.x, node.y, cx, cy);
        if (inRangeBand(unit, dist)) {
          const coreAsUnit = { id: -1, x: cx, y: cy, hp: state.core.hp, maxHp: state.core.maxHp, def: 2, buffDef: 0, cls: 'core', side: 'ally', rngMin: 0, rngMax: 0, dmg: 0, hit: 0, crit: 0, hexed: 0, boss: false };
          const fc = forecast(state, unit, coreAsUnit, node.x, node.y, { noCounter: true });
          consider({ kind: 'core', dest: node, path: pathTo(reach, node.x, node.y), forecast: fc, score: base + fc.expected * 2.6 + 14 });
        }
      }
    }
  }
  return best;
}
