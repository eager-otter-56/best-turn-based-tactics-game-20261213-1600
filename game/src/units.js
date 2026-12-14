// Unit construction: turns class tables + a mission plan into live units,
// applies campaign upgrades and wounds, and owns small unit predicates.

import { ALLY_CLASSES, ENEMY_KINDS, SQUAD, UPGRADES } from './config.js';

let nextId = 1;

export function makeAlly(index, x, y, upgradeIds = [], wounded = false) {
  const { cls, name } = SQUAD[index];
  const base = ALLY_CLASSES[cls];
  const unit = {
    id: nextId++, side: 'ally', cls, name, title: base.title, icon: base.icon,
    x, y, px: x, py: y, hp: base.hp, maxHp: base.hp, move: base.move,
    rngMin: base.rngMin, rngMax: base.rngMax, dmg: base.dmg, hit: base.hit,
    crit: base.crit, def: base.def, spd: base.spd, color: base.color, accent: base.accent,
    ability: base.ability, cooldown: 0, acted: false, moved: false,
    buffDef: 0, hexed: 0, kills: 0, dealt: 0, taken: 0, healed: 0, boss: false,
  };
  for (const id of upgradeIds) {
    const up = UPGRADES.find((u) => u.id === id);
    if (up) up.apply(unit);
  }
  if (wounded) { unit.maxHp = Math.max(10, unit.maxHp - 8); unit.hp = unit.maxHp; unit.wounded = true; }
  return unit;
}

export function makeEnemy(kind, x, y, scale = 0) {
  const base = ENEMY_KINDS[kind];
  const bonusHp = scale * 2;
  return {
    id: nextId++, side: 'enemy', cls: kind, name: kind === 'boss' ? 'Captain Tempest' : base.title,
    title: base.title, icon: base.icon, x, y, px: x, py: y,
    hp: base.hp + bonusHp, maxHp: base.hp + bonusHp, move: base.move,
    rngMin: base.rngMin, rngMax: base.rngMax, dmg: base.dmg + (scale >= 3 ? 1 : 0),
    hit: base.hit, crit: base.crit, def: base.def, spd: base.spd,
    color: base.color, accent: base.accent, ability: null, cooldown: 0,
    acted: false, moved: false, buffDef: 0, hexed: 0, kills: 0, dealt: 0, taken: 0,
    healed: 0, boss: kind === 'boss',
  };
}

export function buildSquads(mission, upgradeIds = [], woundedNames = []) {
  const allies = mission.allies.map(([x, y], i) =>
    makeAlly(i, x, y, upgradeIds, woundedNames.includes(SQUAD[i].name)));
  const scale = Math.max(0, (mission.id || 1) - 4);
  const enemies = mission.enemies.map(([kind, x, y]) => makeEnemy(kind, x, y, kind === 'boss' ? 0 : scale));
  return [...allies, ...enemies];
}

export const alive = (u) => u.hp > 0;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const inRangeBand = (unit, dist, bonus = 0) => dist >= unit.rngMin && dist <= unit.rngMax + bonus;

// Initiative order for the turn-order bar: fastest first, allies win ties.
export function initiativeOrder(units) {
  return units.filter(alive).slice().sort((a, b) =>
    b.spd - a.spd || (a.side === b.side ? a.id - b.id : a.side === 'ally' ? -1 : 1));
}

export function resetIdsForTests() { nextId = 1; }
