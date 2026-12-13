// Combat mathematics: every number the forecast panel prints is computed
// here from live state — terrain, cover, flanking, hexes and buffs included.
// Resolution rolls the battle RNG and reports exactly why a shot missed.

import { CHARGE_GAIN, CHARGE_MAX, FALL_DMG, TERRAIN } from './config.js';
import { alive, inRangeBand, manhattan } from './units.js';

export const tileAt = (state, x, y) => (state.rows[y] && state.rows[y][x]) || 'X';
export const unitAt = (state, x, y) => state.units.find((u) => alive(u) && u.x === x && u.y === y) || null;

export function flanked(state, attacker, defender) {
  if (attacker.cls !== 'skirmisher') return false;
  return state.units.some((u) => alive(u) && u.side === attacker.side && u.id !== attacker.id &&
    manhattan(u.x, u.y, defender.x, defender.y) === 1);
}

// The full forecast for attacker striking defender from (fromX, fromY).
// opts: { hitBonus, dmgBonus, rangeBonus, noCounter }
export function forecast(state, attacker, defender, fromX = attacker.x, fromY = attacker.y, opts = {}) {
  const dist = manhattan(fromX, fromY, defender.x, defender.y);
  const atkTile = TERRAIN[tileAt(state, fromX, fromY)] || TERRAIN['.'];
  const defTile = TERRAIN[tileAt(state, defender.x, defender.y)] || TERRAIN['.'];
  const mods = [];
  let hit = attacker.hit + (opts.hitBonus || 0);
  let dmg = attacker.dmg + (opts.dmgBonus || 0);
  let crit = attacker.crit;
  if (atkTile.hitMod) { hit += atkTile.hitMod; mods.push(`${atkTile.name} +${atkTile.hitMod}% HIT`); }
  if (atkTile.dmgMod) { dmg += atkTile.dmgMod; mods.push(`${atkTile.name} +${atkTile.dmgMod} DMG`); }
  if (defTile.cover && dist > 1) {
    hit -= defTile.cover; dmg -= 2;
    mods.push(`Cover -${defTile.cover}% HIT, -2 DMG`);
  }
  if (tileAt(state, defender.x, defender.y) === 'H' && tileAt(state, fromX, fromY) !== 'H') {
    hit -= 10; mods.push('Target on high ground -10% HIT');
  }
  if (dist >= 4) { hit -= 10; mods.push('Long shot -10% HIT'); }
  if (attacker.hexed > 0) { hit -= 20; mods.push('Hexed -20% HIT'); }
  if (attacker.boss && attacker.hp * 2 < attacker.maxHp) { dmg += 4; mods.push('Enraged +4 DMG'); }
  const flank = flanked(state, attacker, defender);
  if (flank) { dmg += 4; crit += 15; mods.push('Flanked +4 DMG, +15% CRIT'); }
  const defence = defender.def + (defender.buffDef > 0 ? 4 : 0);
  if (defence) mods.push(`Armour -${defence} DMG`);
  dmg = Math.max(1, dmg - defence);
  hit = Math.max(5, Math.min(100, hit));
  crit = Math.max(0, Math.min(80, crit));
  const critDmg = Math.floor(dmg * 1.5) + 2;
  const lethal = dmg >= defender.hp;
  const critLethal = !lethal && critDmg >= defender.hp;
  let counter = null;
  if (!opts.noCounter && defender.hp > dmg && inRangeBand(defender, dist)) {
    counter = forecast(state, defender, attacker, defender.x, defender.y, { noCounter: true, dmgBonus: -2 });
    // The counter strikes the attacker where it stands, not where it was.
    counter.defenderHpAfter = Math.max(0, attacker.hp - counter.dmg);
  }
  return {
    attackerId: attacker.id, defenderId: defender.id, dist, hit, crit, dmg, critDmg,
    defenderHpAfter: Math.max(0, defender.hp - dmg), lethal, critLethal, mods, counter,
    expected: Math.round((hit / 100) * (dmg + (crit / 100) * (critDmg - dmg)) * 10) / 10,
  };
}

export function gainCharge(state, amount, why, log) {
  const before = state.charge;
  state.charge = Math.max(0, Math.min(CHARGE_MAX, state.charge + amount));
  if (log && state.charge > before) log.push(`STORM CHARGE +${state.charge - before} (${why}) → ${state.charge}/100`);
  return state.charge - before;
}

// Resolve one strike. Returns an event list the UI turns into floaters,
// sounds and log lines; mutates HP, charge and per-unit statistics.
export function resolveStrike(state, attacker, defender, rng, opts = {}) {
  const fc = forecast(state, attacker, defender, attacker.x, attacker.y, opts);
  const events = [];
  const hitRoll = rng.next() * 100;
  state.stats.shots += 1;
  if (hitRoll >= fc.hit) {
    const cover = fc.mods.find((m) => m.startsWith('Cover'));
    events.push({ type: 'miss', unit: defender, text: cover ? 'MISS — cover -20%' : 'MISS', fc });
    return { fc, events, killed: false };
  }
  state.stats.hits += 1;
  const isCrit = rng.next() * 100 < fc.crit;
  const dmg = isCrit ? fc.critDmg : fc.dmg;
  defender.hp = Math.max(0, defender.hp - dmg);
  defender.taken += dmg;
  attacker.dealt += dmg;
  events.push({ type: isCrit ? 'crit' : 'hit', unit: defender, dmg, text: isCrit ? `CRIT ${dmg}` : `${dmg}`, fc });
  if (defender.side === 'ally') gainCharge(state, CHARGE_GAIN.hurt, `${defender.name} hurt`);
  if (isCrit && attacker.side === 'ally') gainCharge(state, CHARGE_GAIN.crit, 'critical hit');
  let killed = false;
  if (defender.hp <= 0) {
    killed = true;
    attacker.kills += 1;
    events.push({ type: 'kill', unit: defender, text: 'DOWN', fc });
    if (attacker.side === 'ally') gainCharge(state, CHARGE_GAIN.kill, `${defender.name} downed`);
  } else if (fc.counter && !opts.noCounter) {
    const back = resolveStrike(state, defender, attacker, rng, { noCounter: true, dmgBonus: -2 });
    events.push(...back.events.map((e) => ({ ...e, counter: true })));
  }
  return { fc, events, killed };
}

// Direct damage that ignores hit rolls (lightning, falls, slams).
export function applyDirectDamage(state, source, target, amount, label) {
  const dmg = Math.max(0, amount);
  target.hp = Math.max(0, target.hp - dmg);
  target.taken += dmg;
  if (source) source.dealt += dmg;
  const events = [{ type: 'hit', unit: target, dmg, text: `${label} ${dmg}` }];
  if (target.side === 'ally' && dmg > 0) gainCharge(state, CHARGE_GAIN.hurt, `${target.name} hurt`);
  if (target.hp <= 0) {
    if (source) source.kills += 1;
    events.push({ type: 'kill', unit: target, text: 'DOWN' });
    if (source && source.side === 'ally') gainCharge(state, CHARGE_GAIN.kill, `${target.name} downed`);
  }
  return events;
}

// Shove a unit one tile; shoving into a broken deck tile is a fall.
export function shove(state, source, target, dx, dy) {
  const nx = target.x + dx;
  const ny = target.y + dy;
  if (tileAt(state, nx, ny) === 'X') {
    return applyDirectDamage(state, source, target, FALL_DMG, 'FALL');
  }
  if (TERRAIN[tileAt(state, nx, ny)].cost === Infinity || unitAt(state, nx, ny)) return [];
  target.x = nx; target.y = ny;
  return [{ type: 'shove', unit: target, text: 'SHOVED' }];
}

export function healUnit(state, healer, target, amount) {
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  target.hexed = 0;
  if (healer) healer.healed += healed;
  return [{ type: 'heal', unit: target, dmg: healed, text: `+${healed} HP` }];
}
