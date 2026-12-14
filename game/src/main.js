// THUNDERHEAD — game state and turn flow. Owns the battle object, player
// actions (move / attack / ability / strike / wait / undo), the animated
// enemy phase driven by ai.js, campaign progression and localStorage save.

import { CHARGE_GAIN, COLS, ROWS, SQUAD, STRIKE_DMG, TERRAIN, UPGRADES } from './config.js';
import { MISSIONS, objectiveText, skirmishMission } from './maps.js';
import { buildSquads, initiativeOrder, manhattan } from './units.js';
import { applyDirectDamage, forecast, gainCharge, healUnit, resolveStrike, tileAt, unitAt } from './combat.js';
import { chooseEnemyAction, pathTo, reachableTiles } from './ai.js';
import { dailySeed, makeRng } from './random.js';
import { drawBattle, tileCenter } from './render.js';
import { drawCampaign, drawHelp, drawResult, drawTitle, drawUpgrade } from './screens.js';
import { attachInput, tileAtPoint } from './input.js';
import { isMuted, setMuted, sfx } from './audio.js';
import { stageShot } from './shots.js';
import { Board3D } from './render3d.js';

const SAVE_KEY = 'thunderhead-save-v1';

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return { unlocked: 1, stars: {}, upgrades: [], wounded: [], muted: false, ...JSON.parse(raw) };
  } catch { /* private mode: play unsaved */ }
  return { unlocked: 1, stars: {}, upgrades: [], wounded: [], muted: false };
}

export const G = {
  screen: 'title', battle: null, save: loadSave(), buttons: [],
  mouse: { x: -99, y: -99 }, hover: null, cursor: { x: 5, y: 4 },
  selectedId: null, forecastId: null, hoverUnitId: null, actingId: null,
  mode: 'normal', threat: false, undo: null, animating: false,
  floaters: [], particles: [], bolts: [], rings: [], craters: [], shake: 0, flash: 0, banner: null,
  time: 0, speed: 1, muted: false, help: false, campaignSel: 1,
  upgradeChoices: [], result: null, pendingUpgrade: false, afterUpgrade: 'campaign',
  shotMode: false, frozenTime: null,
};
G.muted = !!G.save.muted;
setMuted(G.muted);
G.campaignSel = Math.min(G.save.unlocked, MISSIONS.length);

function persist() {
  G.save.muted = G.muted;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch { /* unsaved */ }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms / G.speed));
const selected = () => (G.battle ? G.battle.units.find((u) => u.id === G.selectedId && u.hp > 0) || null : null);

export function log(line) {
  G.battle.log.push(line);
  if (G.battle.log.length > 40) G.battle.log.shift();
}

export function floaterAt(x, y, textValue, color = '#ffffff', size = 30) {
  G.floaters.push({ x, y, text: textValue, color, size, at: G.time });
}
export function floater(unit, textValue, color = '#ffffff', size = 30) {
  const [cx, cy] = tileCenter(unit.px, unit.py);
  floaterAt(cx, cy - 44, textValue, color, size);
}
export function burst(unit, color, count = 16) {
  const [cx, cy] = tileCenter(unit.px, unit.py);
  // Shockwave ring + white-hot core flash on every burst.
  G.rings.push({ x: cx, y: cy + 14, color, at: G.time, life: 0.5, maxR: 34 + count * 1.7 });
  for (let i = 0; i < 7; i += 1) {
    const ang = Math.random() * Math.PI * 2;
    const speed = 26 + Math.random() * 60;
    G.particles.push({
      x: cx, y: cy - 8, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 46,
      r: 3.6 + Math.random() * 3.4, color: '#ffffff', at: G.time, life: 0.3 + Math.random() * 0.22,
    });
  }
  for (let i = 0; i < count; i += 1) {
    const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const speed = 60 + Math.random() * 150;
    G.particles.push({
      x: cx, y: cy - 8, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 70,
      r: 3 + Math.random() * 4.2, color, at: G.time, life: 0.6 + Math.random() * 0.45,
    });
  }
}
export function boltTo(x, y, width = 6) {
  const [cx, cy] = tileCenter(x, y);
  G.bolts.push({ x1: cx + 70, y1: 30, x2: cx, y2: cy, seed: Math.floor(Math.random() * 999), at: G.time, width });
}

// A lightning impact: glowing crater, debris fountain, double shockwave.
export function strikeImpact(x, y, big = false) {
  const [cx, cy] = tileCenter(x, y);
  G.craters.push({ x, y, at: G.time });
  G.rings.push({ x: cx, y: cy + 14, color: '#ffd60a', at: G.time, life: 0.65, maxR: big ? 128 : 84 });
  G.rings.push({ x: cx, y: cy + 14, color: '#ff9100', at: G.time + 0.09, life: 0.6, maxR: big ? 96 : 62 });
  const debris = big ? 46 : 28;
  for (let i = 0; i < debris; i += 1) {
    const ang = (i / debris) * Math.PI * 2 + Math.random() * 0.4;
    const speed = 90 + Math.random() * 230;
    G.particles.push({
      x: cx, y: cy + 8, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed * 0.55 - 190,
      r: 2.6 + Math.random() * 4.4,
      color: ['#ffd60a', '#ff9100', '#ffffff', '#8a6a4a'][i % 4],
      at: G.time, life: 0.7 + Math.random() * 0.6,
    });
  }
}

function banner(textValue, color = '#fff3b0', textColor = '#0e7c86') {
  G.banner = { text: textValue, color, textColor, until: G.time + 1.15 };
}

// ---------------------------------------------------------------- battles
export function startBattle(mission, opts = {}) {
  const seedLabel = opts.seedLabel || `M${mission.id}`;
  const rng = makeRng(opts.seed || seedLabel);
  const units = buildSquads(mission, opts.mode === 'campaign' ? G.save.upgrades : [], opts.mode === 'campaign' ? G.save.wounded : []);
  const coreTiles = [];
  mission.rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'K') coreTiles.push([x, y]); }));
  G.battle = {
    mission, rows: mission.rows, units, turn: 1, phase: 'player', rng, seedLabel,
    mode: opts.mode || 'campaign',
    charge: G.save.upgrades.includes('capacitor') && opts.mode === 'campaign' ? 35 : 0,
    log: [], stats: { shots: 0, hits: 0, allyShots: 0, allyHits: 0, strikes: 0 },
    core: coreTiles.length ? { tiles: coreTiles, hp: mission.coreHp || 46, maxHp: mission.coreHp || 46 } : null,
    over: false,
  };
  G.screen = 'battle';
  G.mode = 'normal';
  G.undo = null;
  G.threat = false;
  G.floaters = []; G.particles = []; G.bolts = []; G.rings = []; G.craters = [];
  log(`⚡ ${mission.name}: ${mission.briefing}`);
  log(`Objective: ${objectiveText(mission, G.battle)}`);
  const first = units.find((u) => u.side === 'ally');
  G.selectedId = first.id;
  G.forecastId = null;
  banner('⚔ YOUR PHASE');
  sfx.turn();
}

function checkEnd() {
  const B = G.battle;
  if (!B || B.over) return true;
  const allies = B.units.filter((u) => u.side === 'ally' && u.hp > 0);
  const foes = B.units.filter((u) => u.side === 'enemy' && u.hp > 0);
  const boss = B.units.find((u) => u.boss);
  let won = null;
  let subtitle = '';
  if (allies.length === 0) { won = false; subtitle = 'The squad is down. The fortress drifts on without you.'; }
  else if (B.core && B.core.hp <= 0) { won = false; subtitle = 'The storm core shattered — the deck breaks apart.'; }
  else if (B.mission.objective === 'boss' && boss && boss.hp <= 0) { won = true; subtitle = 'Captain Tempest is down. The boarding breaks with her.'; }
  else if (B.mission.objective === 'rout' && foes.length === 0) { won = true; subtitle = 'Deck clear. The storm, for now, is yours.'; }
  if (won === null) return false;
  finishBattle(won, subtitle);
  return true;
}

function finishBattle(won, subtitle) {
  const B = G.battle;
  B.over = true;
  const allies = B.units.filter((u) => u.side === 'ally');
  const standing = allies.filter((u) => u.hp > 0).length;
  const kills = allies.reduce((sum, u) => sum + u.kills, 0);
  const dealt = allies.reduce((sum, u) => sum + u.dealt, 0);
  const mvp = allies.slice().sort((a, b) => (b.dealt + b.healed) - (a.dealt + a.healed))[0];
  let stars = 0;
  if (won) {
    stars = 1;
    if (B.turn <= B.mission.par + 3 || standing >= 4) stars = 2;
    if (B.turn <= B.mission.par && standing >= 5) stars = 3;
  }
  G.result = {
    won, subtitle, stars, turns: B.turn, kills, dealt, standing,
    shots: B.stats.allyShots, hits: B.stats.allyHits,
    accuracy: B.stats.allyShots ? Math.round((100 * B.stats.allyHits) / B.stats.allyShots) : 100,
    strikes: B.stats.strikes, mvp: mvp.name, mvpUnit: mvp, squadUnits: allies,
    mvpLine: `${mvp.title} · ${mvp.dealt} DMG · ${mvp.kills} kills${mvp.healed ? ` · ${mvp.healed} healed` : ''}`,
    nextMission: B.mode === 'campaign' && B.mission.id < MISSIONS.length,
  };
  if (B.mode === 'campaign') {
    G.save.wounded = allies.filter((u) => u.hp <= 0).map((u) => u.name);
    if (won) {
      G.save.unlocked = Math.max(G.save.unlocked, Math.min(MISSIONS.length, B.mission.id + 1));
      G.save.stars[B.mission.id] = Math.max(G.save.stars[B.mission.id] || 0, stars);
      G.campaignSel = Math.min(MISSIONS.length, B.mission.id + 1);
      G.pendingUpgrade = B.mission.id < MISSIONS.length;
      // Pre-roll the draft so the victory screen can preview the same 1-of-3.
      if (G.pendingUpgrade) {
        const rng = makeRng(`upgrade-${G.save.upgrades.length}-${B.mission.id}`);
        G.upgradeChoices = rng.shuffle(UPGRADES.map((u) => u.id)).slice(0, 3);
      }
    }
    persist();
  }
  G.screen = 'result';
  if (won) sfx.victory(); else sfx.defeat();
}

function presentEvents(events, source) {
  for (const event of events) {
    const unit = event.unit;
    if (event.type === 'miss') {
      floater(unit, event.text, '#b2ffff', 26);
      sfx.miss();
      log(`${source ? source.name : '?'} → ${unit.name}: ${event.text} (${event.fc ? event.fc.hit : '?'}% HIT)`);
    } else if (event.type === 'crit') {
      floater(unit, event.text, '#ffd60a', 27);
      burst(unit, '#ffd60a', 38);
      G.shake = Math.max(G.shake, 12);
      G.flash = Math.max(G.flash, 0.22);
      sfx.crit();
      log(`💥 CRIT! ${source.name} → ${unit.name}: ${event.dmg} DMG · HP ${unit.hp}/${unit.maxHp}`);
    } else if (event.type === 'hit') {
      floater(unit, event.text, event.counter ? '#ff8a9e' : '#ffffff', 24);
      burst(unit, unit.side === 'ally' ? '#ff8a9e' : '#ffe45e', 20);
      G.shake = Math.max(G.shake, 7);
      sfx.hit();
      log(`${event.counter ? '↩ Counter: ' : ''}${source ? source.name : '⚡'} → ${unit.name}: ${event.dmg} DMG · HP ${unit.hp}/${unit.maxHp}`);
    } else if (event.type === 'heal') {
      floater(unit, event.text, '#69f0ae', 30);
      burst(unit, '#69f0ae', 12);
      sfx.heal();
      log(`✚ ${source ? source.name : ''} mends ${unit.name}: ${event.text} · HP ${unit.hp}/${unit.maxHp}`);
    } else if (event.type === 'kill') {
      floater(unit, 'DOWN!', '#ff1744', 38);
      burst(unit, unit.color, 30);
      sfx.down();
      log(`☠ ${unit.name} (${unit.title}) is DOWN`);
    } else if (event.type === 'shove') {
      floater(unit, 'SHOVED', '#ffffff', 24);
    }
  }
}

async function animatePath(unit, path) {
  for (const step of path.slice(1)) {
    const fromX = unit.px;
    const fromY = unit.py;
    const frames = 7;
    for (let i = 1; i <= frames; i += 1) {
      unit.px = fromX + ((step.x - fromX) * i) / frames;
      unit.py = fromY + ((step.y - fromY) * i) / frames - Math.sin((i / frames) * Math.PI) * 0.12;
      // Glowing motion trail in the unit's colour.
      const [tx, ty] = tileCenter(unit.px, unit.py);
      G.particles.push({
        x: tx + (Math.random() - 0.5) * 16, y: ty + 16 + (Math.random() - 0.5) * 8,
        vx: (fromX - step.x) * 46, vy: -24 - Math.random() * 30,
        r: 3.4 + Math.random() * 3, color: unit.color, at: G.time, life: 0.42,
      });
      await sleep(16);
    }
    unit.px = step.x;
    unit.py = step.y;
    sfx.move();
  }
  unit.x = path[path.length - 1].x;
  unit.y = path[path.length - 1].y;
  unit.px = unit.x;
  unit.py = unit.y;
}

function rodCharge(unit) {
  const B = G.battle;
  if (unit.rodPaid) return;
  const nearRod = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(B, unit.x + dx, unit.y + dy) === 'R');
  if (nearRod) {
    unit.rodPaid = true;
    const gained = gainCharge(B, CHARGE_GAIN.rod, `${unit.name} by a rod`, B.log);
    if (gained) { floater(unit, `+${gained} ⚡`, '#ffd60a', 26); sfx.charge(); }
  }
}

function finishUnit(unit) {
  unit.acted = true;
  rodCharge(unit);
  G.undo = null;
  G.mode = 'normal';
  if (checkEnd()) return;
  const next = G.battle.units.find((u) => u.side === 'ally' && u.hp > 0 && !u.acted);
  if (next) {
    G.selectedId = next.id;
    G.forecastId = null;
  } else {
    log('All allies acted — END TURN when ready (E).');
    banner('▶ END TURN?', '#e8fffb');
  }
}

async function playerMove(unit, tile) {
  const reach = reachableTiles(G.battle, unit);
  const node = reach.get(`${tile.x},${tile.y}`);
  if (!node) return;
  G.animating = true;
  G.undo = { unitId: unit.id, x: unit.x, y: unit.y };
  const path = pathTo(reach, tile.x, tile.y);
  await animatePath(unit, path);
  unit.moved = true;
  G.animating = false;
  log(`${unit.name} moves ${node.cost} → (${tile.x + 1},${tile.y + 1})${tileAt(G.battle, tile.x, tile.y) === 'H' ? ' · HIGH GROUND +10% HIT' : ''}`);
  if (tileAt(G.battle, tile.x, tile.y) === 'G') {
    banner('⚑ SEIZE THE HELM — press WAIT', '#fff3b0');
    log('⚑ On the helm! Press Wait/Space to SEIZE and win.');
  }
  sfx.confirm();
}

async function playerAttack(unit, target, opts = {}) {
  G.animating = true;
  const fc = forecast(G.battle, unit, target, unit.x, unit.y, opts);
  log(`⚔ ${unit.name} → ${target.name}: ${fc.dmg} DMG · ${fc.hit}% HIT · ${fc.crit}% CRIT · HP ${target.hp}→${fc.defenderHpAfter}${fc.mods.length ? ` (${fc.mods.join('; ')})` : ''}`);
  // Lunge toward the target.
  const ox = unit.px;
  const oy = unit.py;
  unit.px += Math.sign(target.x - unit.x) * 0.32;
  unit.py += Math.sign(target.y - unit.y) * 0.32;
  await sleep(110);
  const { events } = resolveStrike(G.battle, unit, target, G.battle.rng, opts);
  G.battle.stats.allyShots += 1;
  if (events.some((e) => e.type === 'hit' || e.type === 'crit')) G.battle.stats.allyHits += 1;
  presentEvents(events, unit);
  await sleep(240);
  unit.px = ox;
  unit.py = oy;
  G.animating = false;
  finishUnit(unit);
}

async function playerAbility(unit, tile, target) {
  const B = G.battle;
  const ability = unit.ability;
  const quick = B.mode === 'campaign' && G.save.upgrades.includes('quickhands');
  const setCooldown = () => { unit.cooldown = Math.max(1, ability.cooldown - (quick ? 1 : 0)); };
  G.animating = true;
  if (unit.cls === 'warden') {
    const allies = B.units.filter((u) => u.side === 'ally' && u.hp > 0 && manhattan(u.x, u.y, unit.x, unit.y) <= 1);
    for (const ally of allies) { ally.buffDef = 1; floater(ally, '🛡 +4 DEF', '#b2ffff', 24); burst(ally, '#00e5ff', 10); }
    log(`🛡 ${unit.name} raises Aegis Wall: +4 DEF to ${allies.map((a) => a.name).join(', ')}`);
    sfx.confirm();
    setCooldown();
    await sleep(300);
    G.animating = false;
    finishUnit(unit);
    return;
  }
  if (unit.cls === 'lancer' && target) {
    setCooldown();
    const dx = Math.sign(target.x - unit.x);
    const dy = Math.sign(target.y - unit.y);
    await playerAttack(unit, target, { dmgBonus: 2 });
    const behind = unitAt(B, target.x + dx, target.y + dy);
    if (behind && behind.side === 'enemy') {
      presentEvents(applyDirectDamage(B, unit, behind, 8, 'PIERCE'), unit);
      log(`➹ Piercing Line carries through to ${behind.name}: 8 DMG`);
      checkEnd();
    }
    return;
  }
  if (unit.cls === 'arbalist' && target) {
    setCooldown();
    log('🎯 Deadeye: +30% HIT, +6 DMG');
    await playerAttack(unit, target, { hitBonus: 30, dmgBonus: 6 });
    return;
  }
  if (unit.cls === 'mender' && target) {
    setCooldown();
    presentEvents(healUnit(B, unit, target, 14), unit);
    await sleep(300);
    G.animating = false;
    finishUnit(unit);
    return;
  }
  if (unit.cls === 'stormcaller' && tile) {
    setCooldown();
    boltTo(tile.x, tile.y, 7);
    strikeImpact(tile.x, tile.y);
    G.flash = 0.55;
    G.shake = 10;
    sfx.lightning();
    await sleep(260);
    for (const foe of B.units.filter((u) => u.side === 'enemy' && u.hp > 0 &&
      Math.abs(u.x - tile.x) <= 1 && Math.abs(u.y - tile.y) <= 1)) {
      presentEvents(applyDirectDamage(B, unit, foe, 8, '⚡'), unit);
    }
    log(`⚡ ${unit.name} calls Chain Tempest on (${tile.x + 1},${tile.y + 1}): 8 DMG in 3×3`);
    await sleep(260);
    G.animating = false;
    finishUnit(unit);
    return;
  }
  if (unit.cls === 'skirmisher' && tile) {
    setCooldown();
    burst(unit, '#ffd60a', 18);
    unit.x = tile.x; unit.y = tile.y; unit.px = tile.x; unit.py = tile.y;
    unit.moved = true;
    burst(unit, '#ffd60a', 18);
    log(`💨 ${unit.name} Slipstreams to (${tile.x + 1},${tile.y + 1}) — still may attack`);
    sfx.confirm();
    G.mode = 'normal';
    G.animating = false;
    return;
  }
  G.animating = false;
}

async function callStrike(tile) {
  const B = G.battle;
  G.animating = true;
  G.mode = 'normal';
  B.charge = 0;
  B.stats.strikes += 1;
  boltTo(tile.x, tile.y, 11);
  boltTo(tile.x - 1, tile.y, 5);
  boltTo(tile.x + 1, tile.y, 5);
  boltTo(tile.x, tile.y - 1, 5);
  boltTo(tile.x, tile.y + 1, 5);
  strikeImpact(tile.x, tile.y, true);
  G.flash = 0.9;
  G.shake = 16;
  banner('⚡ CALL THE STRIKE ⚡', '#fff3b0', '#b8860b');
  sfx.lightning();
  await sleep(340);
  for (const unit of B.units.filter((u) => u.hp > 0 && Math.abs(u.x - tile.x) <= 1 && Math.abs(u.y - tile.y) <= 1)) {
    presentEvents(applyDirectDamage(B, null, unit, unit.side === 'enemy' ? STRIKE_DMG : 6, '⚡'), null);
  }
  log(`⚡ CALL THE STRIKE at (${tile.x + 1},${tile.y + 1}): ${STRIKE_DMG} DMG to foes in 3×3`);
  await sleep(320);
  G.animating = false;
  checkEnd();
}

// ---------------------------------------------------------------- enemy AI
async function enemyPhase() {
  const B = G.battle;
  B.phase = 'enemy';
  G.mode = 'normal';
  G.undo = null;
  for (const ally of B.units.filter((u) => u.side === 'ally')) ally.hexed = Math.max(0, ally.hexed);
  banner('☠ ENEMY PHASE', '#ffe0ec', '#c21807');
  sfx.turn();
  await sleep(650);
  const order = initiativeOrder(B.units).filter((u) => u.side === 'enemy');
  for (const foe of order) {
    if (B.over || foe.hp <= 0) continue;
    G.actingId = foe.id;
    G.selectedId = foe.id;
    // Captain Tempest's storm volley every third turn.
    if (foe.boss && B.turn % 3 === 0) {
      const allies = B.units.filter((u) => u.side === 'ally' && u.hp > 0);
      let bestTile = null;
      let bestCount = 0;
      for (const ally of allies) {
        const count = allies.filter((a) => Math.abs(a.x - ally.x) <= 1 && Math.abs(a.y - ally.y) <= 1).length;
        if (count > bestCount) { bestCount = count; bestTile = ally; }
      }
      if (bestTile && bestCount >= 2) {
        banner('⚡ VEX: STORM VOLLEY', '#ffe0ec', '#c21807');
        boltTo(bestTile.x, bestTile.y, 8);
        strikeImpact(bestTile.x, bestTile.y);
        G.flash = 0.6;
        G.shake = 12;
        sfx.lightning();
        await sleep(380);
        for (const ally of allies.filter((a) => Math.abs(a.x - bestTile.x) <= 1 && Math.abs(a.y - bestTile.y) <= 1)) {
          presentEvents(applyDirectDamage(B, foe, ally, 8, '⚡'), foe);
        }
        log('⚡ Tempest calls a storm volley: 8 DMG in 3×3');
        await sleep(420);
        if (checkEnd()) return;
        continue;
      }
    }
    const action = chooseEnemyAction(B, foe);
    if (!action) continue;
    if (action.path && action.path.length > 1) await animatePath(foe, action.path);
    const target = action.targetId ? B.units.find((u) => u.id === action.targetId) : null;
    if (action.kind === 'attack' && target && target.hp > 0) {
      const fc = forecast(B, foe, target);
      log(`☠ ${foe.name} → ${target.name}: ${fc.dmg} DMG · ${fc.hit}% HIT · HP ${target.hp}→${fc.defenderHpAfter}`);
      const ox = foe.px;
      const oy = foe.py;
      foe.px += Math.sign(target.x - foe.x) * 0.32;
      foe.py += Math.sign(target.y - foe.y) * 0.32;
      await sleep(110);
      const { events } = resolveStrike(B, foe, target, B.rng);
      presentEvents(events, foe);
      await sleep(300);
      foe.px = ox;
      foe.py = oy;
    } else if (action.kind === 'core' && B.core) {
      const coreUnit = {
        id: -1, name: 'Storm Core', title: 'Core', cls: 'core', side: 'ally',
        x: B.core.tiles[0][0], y: B.core.tiles[0][1], px: B.core.tiles[0][0], py: B.core.tiles[0][1],
        hp: B.core.hp, maxHp: B.core.maxHp, def: 2, buffDef: 0, rngMin: 0, rngMax: 0,
        dmg: 0, hit: 0, crit: 0, hexed: 0, boss: false, kills: 0, dealt: 0, taken: 0,
      };
      const { events } = resolveStrike(B, foe, coreUnit, B.rng, { noCounter: true });
      B.core.hp = coreUnit.hp;
      presentEvents(events.filter((e) => e.type !== 'kill'), foe);
      log(`⚠ ${foe.name} hits the CORE: HP ${B.core.hp}/${B.core.maxHp}`);
      await sleep(320);
    } else if (action.kind === 'hex' && target) {
      target.hexed = 1;
      floater(target, '✦ HEXED -20% HIT', '#69f0ae', 24);
      burst(target, '#69f0ae', 14);
      log(`✦ Static Witch hexes ${target.name}: -20% HIT next phase`);
      sfx.miss();
      await sleep(340);
    } else if (action.kind === 'mend' && target) {
      presentEvents(healUnit(B, foe, target, 10), foe);
      await sleep(320);
    } else if (action.kind === 'slam') {
      banner('💥 BRUTE SLAM', '#ffe0ec', '#c21807');
      G.shake = 12;
      sfx.hit();
      for (const ally of B.units.filter((u) => u.side === 'ally' && u.hp > 0 && manhattan(u.x, u.y, foe.x, foe.y) === 1)) {
        presentEvents(applyDirectDamage(B, foe, ally, 9, 'SLAM'), foe);
      }
      log('💥 Ballast Hulk slam: 9 DMG to every adjacent ally');
      await sleep(400);
    } else {
      await sleep(150);
    }
    foe.acted = true;
    if (checkEnd()) return;
  }
  G.actingId = null;
  B.turn += 1;
  if (B.mission.objective === 'defend' && B.turn - 1 >= B.mission.defendTurns && B.core && B.core.hp > 0) {
    finishBattle(true, `The core held for ${B.mission.defendTurns} turns. The fortress sails on.`);
    return;
  }
  for (const unit of B.units) {
    unit.acted = false;
    unit.moved = false;
    unit.rodPaid = false;
    if (unit.side === 'ally') {
      unit.cooldown = Math.max(0, unit.cooldown - 1);
      unit.buffDef = 0;
    }
  }
  B.phase = 'player';
  const first = B.units.find((u) => u.side === 'ally' && u.hp > 0);
  G.selectedId = first ? first.id : null;
  G.forecastId = null;
  banner(`⚔ TURN ${B.turn} — YOUR PHASE`);
  log(`— Turn ${B.turn}: ${objectiveText(B.mission, B)} · charge ${B.charge}/100 —`);
  sfx.turn();
}

// ---------------------------------------------------------------- actions
function doButton(action, arg) {
  const B = G.battle;
  if (action === 'mute') { G.muted = !G.muted; setMuted(G.muted); persist(); return; }
  if (action === 'help') { G.help = !G.help; return; }
  if (action === 'title') { G.screen = 'title'; return; }
  if (action === 'campaign') {
    if (G.pendingUpgrade) { G.afterUpgrade = 'campaign'; openUpgradeDraft(); return; }
    G.screen = 'campaign';
    return;
  }
  if (action === 'mission') { G.campaignSel = arg; sfx.select(); return; }
  if (action === 'deploy') {
    const mission = MISSIONS.find((m) => m.id === G.campaignSel);
    startBattle(mission, { mode: 'campaign' });
    return;
  }
  if (action === 'skirmish') {
    const seed = Math.floor(Math.random() * 89999) + 10000;
    startBattle(skirmishMission(makeRng(seed), 1), { mode: 'skirmish', seed, seedLabel: `#${seed}` });
    return;
  }
  if (action === 'daily') {
    const seed = dailySeed();
    startBattle(skirmishMission(makeRng(seed), 2), { mode: 'daily', seed, seedLabel: seed.slice(-5) });
    return;
  }
  if (action === 'next') {
    if (G.pendingUpgrade) { G.afterUpgrade = 'next'; openUpgradeDraft(); return; }
    const next = MISSIONS.find((m) => m.id === (B ? B.mission.id + 1 : G.campaignSel));
    if (next) startBattle(next, { mode: 'campaign' });
    return;
  }
  if (action === 'retry') {
    if (B) startBattle(B.mission, { mode: B.mode, seed: B.seedLabel, seedLabel: B.seedLabel });
    return;
  }
  if (action === 'upgrade') {
    G.save.upgrades.push(arg);
    G.pendingUpgrade = false;
    persist();
    const up = UPGRADES.find((u) => u.id === arg);
    if (G.afterUpgrade === 'next' && B) {
      const next = MISSIONS.find((m) => m.id === B.mission.id + 1);
      if (next) { startBattle(next, { mode: 'campaign' }); log(`✦ Upgrade drafted: ${up.name} — ${up.text}`); return; }
    }
    G.screen = 'campaign';
    return;
  }
  if (!B || G.screen !== 'battle') return;
  const unit = selected();
  if (action === 'threat') { G.threat = !G.threat; sfx.select(); return; }
  if (action === 'speed') { G.speed = G.speed === 1 ? 2 : G.speed === 2 ? 4 : 1; return; }
  if (G.animating || B.phase !== 'player') return;
  if (action === 'endTurn') { enemyPhase(); return; }
  if (action === 'strike' && B.charge >= 100) { G.mode = 'strike'; sfx.charge(); return; }
  if (!unit || unit.side !== 'ally' || unit.acted) return;
  if (action === 'undo' && G.undo && G.undo.unitId === unit.id) {
    unit.x = G.undo.x; unit.y = G.undo.y; unit.px = unit.x; unit.py = unit.y;
    unit.moved = false;
    G.undo = null;
    log(`↩ ${unit.name} undoes the move`);
    sfx.select();
  } else if (action === 'wait') {
    if (tileAt(B, unit.x, unit.y) === 'G') {
      finishBattle(true, `${unit.name} seizes the helm. The fortress answers to you again.`);
      return;
    }
    log(`${unit.name} waits`);
    finishUnit(unit);
  } else if (action === 'ability' && unit.cooldown === 0) {
    if (unit.ability.kind === 'self') playerAbility(unit, null, null);
    else { G.mode = 'ability'; sfx.select(); }
  }
}

function openUpgradeDraft() {
  const rng = makeRng(`upgrade-${G.save.upgrades.length}-${G.battle ? G.battle.mission.id : 0}`);
  G.upgradeChoices = rng.shuffle(UPGRADES.map((u) => u.id)).slice(0, 3);
  G.screen = 'upgrade';
}

async function onTileClick(tile) {
  const B = G.battle;
  if (!B || G.screen !== 'battle' || G.animating || B.phase !== 'player' || B.over) return;
  const clicked = unitAt(B, tile.x, tile.y);
  if (G.mode === 'strike') { callStrike(tile); return; }
  const unit = selected();
  if (G.mode === 'ability' && unit && unit.side === 'ally' && !unit.acted) {
    const dist = manhattan(unit.x, unit.y, tile.x, tile.y);
    if (unit.cls === 'lancer' && clicked && clicked.side === 'enemy' && dist <= 2) { G.mode = 'normal'; playerAbility(unit, tile, clicked); return; }
    if (unit.cls === 'arbalist' && clicked && clicked.side === 'enemy' && dist >= 2 && dist <= 5) { G.mode = 'normal'; playerAbility(unit, tile, clicked); return; }
    if (unit.cls === 'mender' && clicked && clicked.side === 'ally' && dist <= 3) { G.mode = 'normal'; playerAbility(unit, tile, clicked); return; }
    if (unit.cls === 'stormcaller' && dist <= 3) { G.mode = 'normal'; playerAbility(unit, tile, null); return; }
    if (unit.cls === 'skirmisher' && dist <= 4 && !clicked && TERRAIN[tileAt(B, tile.x, tile.y)].cost !== Infinity) { playerAbility(unit, tile, null); return; }
    log('✦ Invalid ability target — Esc cancels');
    return;
  }
  if (unit && unit.side === 'ally' && !unit.acted) {
    // Mender heals a wounded ally in range instead of reselecting.
    if (unit.cls === 'mender' && clicked && clicked.side === 'ally' && clicked.id !== unit.id &&
        clicked.hp < clicked.maxHp && manhattan(unit.x, unit.y, clicked.x, clicked.y) <= 2) {
      G.animating = true;
      presentEvents(healUnit(B, unit, clicked, 10), unit);
      await sleep(300);
      G.animating = false;
      finishUnit(unit);
      return;
    }
    // Attack a foe in weapon range.
    if (clicked && clicked.side === 'enemy') {
      const dist = manhattan(unit.x, unit.y, clicked.x, clicked.y);
      if (dist >= unit.rngMin && dist <= unit.rngMax) { playerAttack(unit, clicked); return; }
      G.forecastId = clicked.id;
      log(`${clicked.name} is ${dist} tiles away — ${unit.name} reaches ${unit.rngMin}-${unit.rngMax}. Move closer (blue tiles).`);
      return;
    }
    // Move onto a blue tile.
    if (!unit.moved && !clicked) {
      const reach = reachableTiles(B, unit);
      if (reach.has(`${tile.x},${tile.y}`) && !(tile.x === unit.x && tile.y === unit.y)) {
        playerMove(unit, tile);
        return;
      }
    }
  }
  if (clicked && clicked.side === 'ally' && !clicked.acted) {
    G.selectedId = clicked.id;
    G.forecastId = null;
    sfx.select();
  } else if (clicked) {
    G.forecastId = clicked.id;
    if (clicked.side === 'ally') G.selectedId = clicked.id;
  }
}

function onKey(key) {
  if (key === 'h' || key === 'H') { G.help = !G.help; return; }
  if (key === 'm' || key === 'M') { doButton('mute'); return; }
  if (G.help) { if (key === 'Escape') G.help = false; return; }
  if (G.screen === 'upgrade' && ['1', '2', '3'].includes(key)) {
    doButton('upgrade', G.upgradeChoices[Number(key) - 1]);
    return;
  }
  if (G.screen === 'title' && key === 'Enter') { G.screen = 'campaign'; return; }
  if (G.screen !== 'battle' || !G.battle) return;
  const B = G.battle;
  const moves = { ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0] };
  if (moves[key]) {
    const [dx, dy] = moves[key];
    G.cursor = {
      x: Math.max(0, Math.min(COLS - 1, G.cursor.x + dx)),
      y: Math.max(0, Math.min(ROWS - 1, G.cursor.y + dy)),
    };
    G.hover = G.cursor;
    updateHoverUnit();
    return;
  }
  if (key === 'Enter') { onTileClick(G.cursor); return; }
  if (key === 'Escape') { G.mode = 'normal'; return; }
  if (key === 'Tab') {
    const ready = B.units.filter((u) => u.side === 'ally' && u.hp > 0 && !u.acted);
    if (ready.length) {
      const idx = ready.findIndex((u) => u.id === G.selectedId);
      G.selectedId = ready[(idx + 1) % ready.length].id;
      G.forecastId = null;
      sfx.select();
    }
    return;
  }
  const unit = selected();
  if (key === 't' || key === 'T') doButton('threat');
  else if (key === 'e' || key === 'E') doButton('endTurn');
  else if (key === 'u' || key === 'U') doButton('undo');
  else if (key === 'q' || key === 'Q') doButton('ability');
  else if (key === 'f' || key === 'F') doButton('strike');
  else if (key === ' ' && unit) doButton('wait');
}

function updateHoverUnit() {
  if (!G.battle || !G.hover) { G.hoverUnitId = null; return; }
  const unit = unitAt(G.battle, G.hover.x, G.hover.y);
  G.hoverUnitId = unit ? unit.id : null;
  const unitSel = selected();
  if (unit && unit.side === 'enemy' && unitSel && unitSel.side === 'ally') G.forecastId = unit.id;
}

// ---------------------------------------------------------------- boot/loop
function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const glCanvas = document.getElementById('gl');
  const board3d = glCanvas ? new Board3D(glCanvas) : null;
  const use3d = () => !!(board3d && board3d.ok && G.screen === 'battle' && G.battle);
  const pickTile = (point) => (use3d() ? board3d.pick(point) : tileAtPoint(point));
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (shot) {
    G.shotMode = true;
    stageShot(shot, G, { startBattle, floater, floaterAt, burst, boltTo, strikeImpact, log, banner });
  }
  attachInput(canvas, {
    onMove: (point) => {
      G.mouse = point;
      G.hover = pickTile(point);
      if (G.hover) G.cursor = G.hover;
      updateHoverUnit();
    },
    onClick: (point) => {
      G.mouse = point;
      for (let i = G.buttons.length - 1; i >= 0; i -= 1) {
        const b = G.buttons[i];
        if (point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h) {
          doButton(b.action, b.arg);
          return;
        }
      }
      const tile = pickTile(point);
      if (tile) onTileClick(tile);
    },
    onKey,
  });
  const status = document.getElementById('status');
  if (status) status.textContent = 'THUNDERHEAD: turn-based tactics on a breaking sky-fortress. Campaign, skirmish and daily modes.';
  const t0 = performance.now();
  let last = t0;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    G.time = G.frozenTime !== null ? G.frozenTime : (now - t0) / 1000;
    G.shake = Math.max(0, G.shake - dt * 42);
    G.flash = Math.max(0, G.flash - dt * 2.6);
    G.floaters = G.floaters.filter((f) => G.time - f.at < 1.3);
    G.particles = G.particles.filter((p) => G.time - p.at < p.life + 0.05);
    G.bolts = G.bolts.filter((b) => G.time - b.at < 0.5);
    G.rings = G.rings.filter((r) => G.time - r.at < r.life + 0.05);
    G.craters = G.craters.filter((c) => G.time - c.at < 6.2);
    G.buttons = [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (glCanvas) glCanvas.style.display = use3d() ? 'block' : 'none';
    if (G.screen === 'title') drawTitle(G, ctx);
    else if (G.screen === 'campaign') drawCampaign(G, ctx);
    else if (G.screen === 'upgrade') drawUpgrade(G, ctx);
    else if (G.screen === 'result') drawResult(G, ctx);
    else if (use3d() && board3d.draw(G)) {
      drawBattle(G, ctx, { board3d: true, project: (tx, ty, h) => board3d.projectTile(tx, ty, h) });
    } else drawBattle(G, ctx);
    if (G.help) drawHelp(G, ctx);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__thunderhead = G;
}

boot();
