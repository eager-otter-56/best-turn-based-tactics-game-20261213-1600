// Non-battle screens: the poster title, campaign route map with squad
// upgrades, the 1-of-3 upgrade draft, victory/defeat statistics, and help.

import { ALLY_CLASSES, PALETTE, SQUAD, UPGRADES, VIEW_W } from './config.js';
import { MISSIONS } from './maps.js';
import { makeAlly, makeEnemy } from './units.js';
import { button, drawBolt, drawUnit, outlinedText, panel, rr, skyBackground, text } from './render.js';

export function drawTitle(G, ctx) {
  skyBackground(ctx, G.time, 0.75);
  // Deck silhouette strip.
  ctx.fillStyle = '#0e7c86';
  ctx.beginPath();
  ctx.moveTo(0, 560); ctx.lineTo(1280, 520); ctx.lineTo(1280, 720); ctx.lineTo(0, 720);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#f2b705';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, 560); ctx.lineTo(1280, 520); ctx.stroke();
  for (let i = 0; i < 12; i += 1) {
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(i * 112, 556 - i * 3.4);
    ctx.lineTo(i * 112 - 40, 720);
    ctx.stroke();
  }
  // Storm rods flanking the title.
  for (const rx of [120, 1160]) {
    ctx.strokeStyle = '#7a4a00';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(rx, 560); ctx.lineTo(rx, 300); ctx.stroke();
    ctx.save();
    ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 34;
    ctx.beginPath(); ctx.arc(rx, 282, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe45e'; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(rx, 282, 24, 0, Math.PI * 2);
    ctx.lineWidth = 4; ctx.strokeStyle = PALETTE.ink; ctx.stroke();
    outlinedText(ctx, '⚡', rx, 284, 30, '#ffffff');
    const frame = Math.floor(G.time * 7);
    drawBolt(ctx, rx, 282, rx + (rx < 640 ? 90 : -90), 200, frame + rx, 2.6);
  }
  outlinedText(ctx, '⚡ THUNDERHEAD ⚡', VIEW_W / 2, 118, 96, '#ffffff');
  outlinedText(ctx, 'THUNDERHEAD', VIEW_W / 2, 118, 96, 'rgba(0,0,0,0)');
  text(ctx, 'TURN-BASED TACTICS ON A BREAKING SKY-FORTRESS', VIEW_W / 2, 182, 24, '#083b4c', 'center', 900);
  panel(ctx, 290, 206, 700, 52, '#fff3b0');
  text(ctx, '6 heroes · 8 missions · damage forecasts · CALL THE STRIKE ⚡', VIEW_W / 2, 232, 19, PALETTE.ink, 'center', 900);
  // The squad, posed on the deck.
  SQUAD.forEach((member, i) => {
    const unit = makeAlly(i, 0, 0, G.save.upgrades);
    const x = 250 + i * 156;
    drawUnit(ctx, unit, x, 452 + (i % 2) * 14, 1.5, G.time, { noHp: true });
    outlinedText(ctx, member.name, x, 522 + (i % 2) * 14, 19, '#ffffff');
    text(ctx, ALLY_CLASSES[member.cls].title, x, 544 + (i % 2) * 14, 13.5, '#b2ffff', 'center', 900);
  });
  button(G, ctx, 250, 592, 240, 58, '⚔ CAMPAIGN', 'campaign', { hot: true, size: 21 });
  button(G, ctx, 520, 592, 240, 58, '🎲 SKIRMISH', 'skirmish', { size: 21 });
  button(G, ctx, 790, 592, 240, 58, '📅 DAILY DECK', 'daily', { size: 21 });
  button(G, ctx, 1090, 24, 160, 44, '? HOW TO PLAY', 'help', { size: 15 });
  button(G, ctx, 30, 24, 140, 44, G.muted ? '🔇 MUTED' : '🔊 SOUND', 'mute', { size: 15 });
  text(ctx, 'Keyboard + mouse · forecasts before every strike · progress saves locally', VIEW_W / 2, 684, 15, '#dff7ff', 'center', 800);
}

const NODE_POS = [
  [150, 470], [290, 340], [430, 470], [570, 320],
  [700, 460], [830, 320], [950, 450], [1070, 300],
];

export function drawCampaign(G, ctx) {
  skyBackground(ctx, G.time, 0.45);
  outlinedText(ctx, '⚡ CAMPAIGN — THE BREAKING DECK ⚡', VIEW_W / 2, 52, 42, '#ffffff');
  // Route line.
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 7;
  ctx.setLineDash([16, 12]);
  ctx.lineDashOffset = -G.time * 34;
  ctx.beginPath();
  NODE_POS.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
  ctx.stroke();
  ctx.restore();
  MISSIONS.forEach((mission, i) => {
    const [x, y] = NODE_POS[i];
    const unlocked = mission.id <= G.save.unlocked;
    const stars = G.save.stars[mission.id] || 0;
    const selected = G.campaignSel === mission.id;
    // Floating deck island.
    ctx.beginPath();
    ctx.ellipse(x, y + 34, 62, 15, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.fill();
    ctx.save();
    if (selected) { ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 30; }
    ctx.beginPath(); ctx.arc(x, y, selected ? 46 : 40, 0, Math.PI * 2);
    ctx.fillStyle = !unlocked ? '#9db8c0' : stars ? '#00c853' : '#ffd60a';
    ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(x, y, selected ? 46 : 40, 0, Math.PI * 2);
    ctx.lineWidth = 4; ctx.strokeStyle = PALETTE.ink; ctx.stroke();
    outlinedText(ctx, unlocked ? `${mission.id}` : '🔒', x, y + 1, 34, '#ffffff');
    outlinedText(ctx, mission.name, x, y + 66, 16.5, '#ffffff');
    if (stars) outlinedText(ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), x, y - 56, 21, '#ffd60a');
    if (unlocked) G.buttons.push({ x: x - 48, y: y - 48, w: 96, h: 96, action: 'mission', arg: mission.id });
  });
  // Boss looming over the last node.
  const boss = makeEnemy('boss', 0, 0);
  drawUnit(ctx, boss, 1150, 190, 1.7, G.time, { noHp: true });
  outlinedText(ctx, 'CAPTAIN VEX', 1150, 268, 19, '#ffffff');
  // Briefing + upgrades strip.
  const mission = MISSIONS.find((m) => m.id === G.campaignSel) || MISSIONS[0];
  panel(ctx, 40, 566, 700, 128);
  text(ctx, `MISSION ${mission.id}: ${mission.name.toUpperCase()}`, 62, 592, 21, '#0e7c86', 'left', 900);
  text(ctx, mission.briefing, 62, 620, 16, PALETTE.ink, 'left', 800);
  text(ctx, `Objective: ${mission.objective.toUpperCase()} · ${mission.enemies.length} boarders · par ${mission.par} turns for ★★★`,
    62, 646, 14.5, PALETTE.muted, 'left', 800);
  button(G, ctx, 560, 606, 160, 54, '▶ DEPLOY', 'deploy', { hot: true, size: 19 });
  panel(ctx, 764, 566, 476, 128, '#fff3b0');
  text(ctx, '✦ SQUAD UPGRADES', 786, 590, 16, '#b8860b', 'left', 900);
  if (!G.save.upgrades.length) {
    text(ctx, 'Win a mission to draft 1 of 3 upgrades.', 786, 620, 15, PALETTE.ink, 'left', 800);
    text(ctx, 'Fallen heroes return WOUNDED (-8 max HP) once.', 786, 646, 14, PALETTE.muted, 'left', 800);
  } else {
    G.save.upgrades.slice(-6).forEach((id, i) => {
      const up = UPGRADES.find((u) => u.id === id);
      const cx = 786 + (i % 3) * 152;
      const cy = 612 + Math.floor(i / 3) * 40;
      rr(ctx, cx, cy, 144, 34, 8);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = PALETTE.brass; ctx.stroke();
      text(ctx, up ? up.name : id, cx + 72, cy + 17, 12, PALETTE.ink, 'center', 900);
    });
  }
  button(G, ctx, 40, 24, 130, 44, '← TITLE', 'title', { size: 16 });
  const totalStars = Object.values(G.save.stars).reduce((a, b) => a + b, 0);
  panel(ctx, 1010, 16, 230, 46);
  text(ctx, `★ ${totalStars}/24 · ${G.save.upgrades.length} upgrades`, 1125, 39, 16, PALETTE.ink, 'center', 900);
}

export function drawUpgrade(G, ctx) {
  skyBackground(ctx, G.time, 0.9);
  outlinedText(ctx, '⚡ MISSION COMPLETE ⚡', VIEW_W / 2, 92, 58, '#ffffff');
  text(ctx, 'Choose 1 of 3 squad upgrades (keys 1-3)', VIEW_W / 2, 146, 21, '#083b4c', 'center', 900);
  G.upgradeChoices.forEach((id, i) => {
    const up = UPGRADES.find((u) => u.id === id);
    const x = 150 + i * 350;
    const hover = G.mouse.x >= x && G.mouse.x <= x + 310 && G.mouse.y >= 210 && G.mouse.y <= 510;
    ctx.save();
    if (hover) { ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 34; }
    panel(ctx, x, 210, 310, 300, hover ? '#fff8d6' : PALETTE.panel);
    ctx.restore();
    outlinedText(ctx, '✦', x + 155, 272, 64, '#f2b705');
    text(ctx, up.name.toUpperCase(), x + 155, 340, 23, '#0e7c86', 'center', 900);
    // Wrap the description by hand into two lines.
    const words = up.text.split(' ');
    let line1 = '';
    let line2 = '';
    for (const word of words) {
      if ((line1 + ' ' + word).trim().length <= 26 && !line2) line1 = (line1 + ' ' + word).trim();
      else line2 = (line2 + ' ' + word).trim();
    }
    text(ctx, line1, x + 155, 384, 17, PALETTE.ink, 'center', 800);
    text(ctx, line2, x + 155, 410, 17, PALETTE.ink, 'center', 800);
    button(G, ctx, x + 55, 442, 200, 50, `TAKE IT [${i + 1}]`, 'upgrade', { arg: id, hot: hover, size: 17 });
    G.buttons.push({ x, y: 210, w: 310, h: 300, action: 'upgrade', arg: id });
  });
  text(ctx, 'Upgrades stack for the whole campaign and save locally.', VIEW_W / 2, 580, 16, '#083b4c', 'center', 800);
}

export function drawResult(G, ctx) {
  const R = G.result;
  skyBackground(ctx, G.time, R.won ? 0.9 : 0.25);
  if (!R.won) {
    ctx.fillStyle = 'rgba(30,10,50,.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  outlinedText(ctx, R.won ? '⚡ VICTORY ⚡' : 'THE DECK FALLS', VIEW_W / 2, 96, 76, R.won ? '#ffffff' : '#ff8a9e');
  text(ctx, R.subtitle, VIEW_W / 2, 152, 21, '#083b4c', 'center', 900);
  if (R.won && R.stars) outlinedText(ctx, '★'.repeat(R.stars) + '☆'.repeat(3 - R.stars), VIEW_W / 2, 198, 48, '#ffd60a');
  panel(ctx, 340, 240, 600, 300);
  const rows = [
    ['Turns taken', `${R.turns}`],
    ['Boarders downed', `${R.kills}`],
    ['Damage dealt', `${R.dealt}`],
    ['Accuracy', `${R.accuracy}% (${R.hits}/${R.shots})`],
    ['Allies standing', `${R.standing}/6`],
    ['Storm strikes called', `${R.strikes}`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 282 + i * 40;
    text(ctx, label, 386, y, 18, PALETTE.muted, 'left', 800);
    text(ctx, value, 894, y, 21, PALETTE.ink, 'right', 900);
  });
  if (R.mvp) {
    const mvpUnit = R.mvpUnit;
    if (mvpUnit) drawUnit(ctx, mvpUnit, 190, 390, 1.7, G.time, { noHp: true });
    outlinedText(ctx, 'MVP', 190, 300, 26, '#ffd60a');
    outlinedText(ctx, R.mvp, 190, 478, 24, '#ffffff');
    text(ctx, R.mvpLine, 190, 506, 15, '#dff7ff', 'center', 800);
  }
  if (R.won && R.nextMission) button(G, ctx, 400, 580, 220, 56, '▶ NEXT MISSION', 'next', { hot: true, size: 18 });
  else if (R.won) button(G, ctx, 400, 580, 220, 56, '🗺 CAMPAIGN MAP', 'campaign', { hot: true, size: 18 });
  else button(G, ctx, 400, 580, 220, 56, '↻ RETRY', 'retry', { hot: true, size: 19 });
  button(G, ctx, 660, 580, 220, 56, '🗺 CAMPAIGN MAP', 'campaign', { size: 18 });
}

export function drawHelp(G, ctx) {
  ctx.fillStyle = 'rgba(8,40,60,.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 150, 60, 980, 600);
  outlinedText(ctx, '⚡ HOW TO PLAY ⚡', VIEW_W / 2, 104, 40, '#0e7c86');
  const left = [
    ['GOAL', 'Rout the boarders, defend the core, seize the helm, or drop Captain Vex.'],
    ['MOVE', 'Click an ally: blue tiles are its move (path + cost previewed). U undoes.'],
    ['ATTACK', 'Red tiles are weapon range. Hover a foe: full forecast — DMG, HIT%,'],
    ['', 'CRIT%, HP after, counterattack, terrain modifiers. Click to strike.'],
    ['LETHAL', '☠ LETHAL means the forecast damage kills. INCOMING shows next-phase'],
    ['', 'projected damage per ally. T toggles the enemy threat overlay.'],
    ['CHARGE', 'Kills +12⚡, rods +8⚡, being hurt +4⚡, crits +3⚡. At 100, press F:'],
    ['', 'CALL THE STRIKE — 18 DMG to foes in a 3×3 (allies take 6).'],
    ['KEYS', 'Tab cycle · arrows/WASD cursor · Enter confirm · Q ability · Space wait'],
    ['', 'E end turn · H help · M mute · Esc cancel'],
  ];
  left.forEach(([label, line], i) => {
    const y = 152 + i * 27;
    if (label) text(ctx, label, 196, y, 15, '#b8860b', 'left', 900);
    text(ctx, line, 292, y, 15, PALETTE.ink, 'left', 700);
  });
  text(ctx, 'THE SQUAD', 196, 446, 16, '#0e7c86', 'left', 900);
  SQUAD.forEach((member, i) => {
    const cls = ALLY_CLASSES[member.cls];
    const x = 196 + (i % 3) * 300;
    const y = 482 + Math.floor(i / 3) * 74;
    const unit = makeAlly(i, 0, 0);
    drawUnit(ctx, unit, x + 26, y, 0.78, G.time, { noHp: true });
    text(ctx, `${member.name} · ${cls.title}`, x + 62, y - 14, 15, PALETTE.ink, 'left', 900);
    text(ctx, `HP ${cls.hp} MOV ${cls.move} RNG ${cls.rngMin}-${cls.rngMax} DMG ${cls.dmg}`, x + 62, y + 8, 12.5, PALETTE.muted, 'left', 800);
    text(ctx, `✦ ${cls.ability.name}`, x + 62, y + 26, 12.5, '#6c3fd4', 'left', 800);
  });
  button(G, ctx, 540, 600, 200, 46, 'CLOSE (H)', 'help', { hot: true, size: 16 });
}
