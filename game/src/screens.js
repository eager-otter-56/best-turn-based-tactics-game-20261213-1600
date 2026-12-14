// Non-battle screens: the poster title, campaign route map with squad
// upgrades, the 1-of-3 upgrade draft, victory/defeat statistics, and help.

import { ALLY_CLASSES, PALETTE, SQUAD, UPGRADES, VIEW_H, VIEW_W } from './config.js';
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
ctx.save();
  ctx.shadowColor = '#ffd60a';
  ctx.shadowBlur = 38;
  ctx.font = '900 104px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 15;
  ctx.strokeStyle = '#083b4c';
  ctx.strokeText('⚡ THUNDERHEAD ⚡', VIEW_W / 2, 118);
  const titleGrad = ctx.createLinearGradient(0, 62, 0, 174);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.45, '#a8f4ff');
  titleGrad.addColorStop(0.75, '#ffd60a');
  titleGrad.addColorStop(1, '#ff9100');
  ctx.fillStyle = titleGrad;
  ctx.fillText('⚡ THUNDERHEAD ⚡', VIEW_W / 2, 118);
  ctx.restore();
  text(ctx, 'TURN-BASED TACTICS ON A BREAKING SKY-FORTRESS', VIEW_W / 2, 182, 24, '#083b4c', 'center', 900);
  panel(ctx, 290, 206, 700, 52, '#fff3b0');
  text(ctx, '6 heroes · 8 missions · damage forecasts · CALL THE STRIKE ⚡', VIEW_W / 2, 232, 19, PALETTE.ink, 'center', 900);
  // The squad, posed on the deck.
  SQUAD.forEach((member, i) => {
    const unit = makeAlly(i, 0, 0, G.save.upgrades);
    const x = 250 + i * 156;
    drawUnit(ctx, unit, x, 452 + (i % 2) * 14, 1.5, G.time, { noHp: true });
    outlinedText(ctx, member.name, x, 522 + (i % 2) * 14, 19, '#ffffff');
    outlinedText(ctx, ALLY_CLASSES[member.cls].title, x, 544 + (i % 2) * 14, 14, '#b2ffff');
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
  outlinedText(ctx, '⚡ CAMPAIGN — THE BREAKING DECK ⚡', 600, 52, 37, '#ffffff');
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
    // Floating deck island: porcelain plate, brass rim, rock keel, cloud ring.
    ctx.beginPath();
    ctx.moveTo(x - 58, y + 30);
    ctx.lineTo(x + 58, y + 30);
    ctx.lineTo(x + 22, y + 78);
    ctx.lineTo(x, y + 96);
    ctx.lineTo(x - 24, y + 76);
    ctx.closePath();
    const keel = ctx.createLinearGradient(x, y + 28, x, y + 96);
    keel.addColorStop(0, '#8a6a4a'); keel.addColorStop(1, '#4a3626');
    ctx.fillStyle = keel; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = PALETTE.ink; ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y + 30, 62, 15, 0, 0, Math.PI * 2);
    const plate = ctx.createLinearGradient(x - 62, y + 15, x + 62, y + 45);
    plate.addColorStop(0, '#ffffff'); plate.addColorStop(0.6, '#b9f2e2'); plate.addColorStop(1, '#2ec4b6');
    ctx.fillStyle = plate;
    ctx.fill();
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#f2b705'; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    for (const [dx, dy, r] of [[-52, 44, 17], [0, 52, 21], [52, 44, 16]]) {
      ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2); ctx.fill();
    }
    // Mini storm rod on cleared islands.
    if (stars) {
      ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(x + 44, y + 28); ctx.lineTo(x + 44, y - 2); ctx.stroke();
      ctx.save();
      ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(x + 44, y - 8, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe45e'; ctx.fill();
      ctx.restore();
    }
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
  drawUnit(ctx, boss, 1186, 148, 1.3, G.time, { noHp: true });
  outlinedText(ctx, 'CAPTAIN TEMPEST', 1186, 208, 16, '#ffffff');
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

function starPath(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const rad = i % 2 === 0 ? r : r * 0.46;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function drawResult(G, ctx) {
  const R = G.result;
  skyBackground(ctx, G.time, R.won ? 0.9 : 0.25);
  if (!R.won) {
    ctx.fillStyle = 'rgba(30,10,50,.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  // Deck strip the squad stands on.
  ctx.fillStyle = '#0e7c86';
  ctx.beginPath();
  ctx.moveTo(0, 648); ctx.lineTo(1280, 618); ctx.lineTo(1280, 720); ctx.lineTo(0, 720);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#f2b705'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, 648); ctx.lineTo(1280, 618); ctx.stroke();
  // Fireworks bursting over the deck on a win (phase-locked to G.time).
  if (R.won) {
    const fwColors = ['#ffd60a', '#ff2e7e', '#00e5ff', '#69f0ae', '#ff9100', '#c77dff'];
    for (let burstI = 0; burstI < 7; burstI += 1) {
      const cycleT = (G.time * 0.55 + burstI * 0.37) % 1;
      const fx = 110 + ((burstI * 197) % 1060);
      const fy = 70 + ((burstI * 83) % 240);
      const radius = 14 + cycleT * 92;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - cycleT) * 0.95;
      ctx.shadowColor = fwColors[burstI % fwColors.length];
      ctx.shadowBlur = 14;
      ctx.fillStyle = fwColors[burstI % fwColors.length];
      for (let i = 0; i < 22; i += 1) {
        const ang = (i / 22) * Math.PI * 2 + burstI;
        const px = fx + Math.cos(ang) * radius;
        const py = fy + Math.sin(ang) * radius + cycleT * cycleT * 46;
        ctx.beginPath(); ctx.arc(px, py, 3.6 - cycleT * 1.8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(fx, fy, 5 - cycleT * 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.restore();
    }
    // Lightning bolts framing the VICTORY headline.
    const frame = Math.floor(G.time * 6);
    drawBolt(ctx, 150, -6, 238, 128, frame + 3, 4);
    drawBolt(ctx, 1130, -6, 1042, 128, frame + 9, 4);
    drawBolt(ctx, 66, 40, 150, 190, frame + 15, 2.6);
    drawBolt(ctx, 1214, 40, 1130, 190, frame + 21, 2.6);
  }
  // Confetti sparks on a win.
  if (R.won) {
    const colors = ['#ffd60a', '#ff2e7e', '#00e5ff', '#69f0ae', '#ffffff'];
    for (let i = 0; i < 170; i += 1) {
      const px = ((i * 173 + G.time * (30 + (i % 5) * 14)) % 1320) - 20;
      const py = ((i * 97 + G.time * (46 + (i % 7) * 11)) % 620);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(G.time * 2 + i);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-4, -2, 8, 4);
      ctx.restore();
    }
  }
  ctx.save();
  if (R.won) { ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 34; }
  outlinedText(ctx, R.won ? '⚡ VICTORY ⚡' : 'THE DECK FALLS', VIEW_W / 2, 74, 104, R.won ? '#ffffff' : '#ff8a9e');
  ctx.restore();
  panel(ctx, 290, 118, 700, 42, '#fff3b0');
  text(ctx, R.subtitle, VIEW_W / 2, 140, R.subtitle.length > 58 ? 15 : 17.5, PALETTE.ink, 'center', 900);
  // Three big stars with captions.
  if (R.won) {
    const captions = ['Mission won', 'Squad standing', 'Under par'];
    for (let i = 0; i < 3; i += 1) {
      const cx = VIEW_W / 2 + (i - 1) * 150;
      const lit = i < R.stars;
      ctx.save();
      if (lit) { ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 30; }
      starPath(ctx, cx, 208, 42);
      const g = ctx.createLinearGradient(cx, 166, cx, 250);
      g.addColorStop(0, lit ? '#fff6b7' : '#c7d8de');
      g.addColorStop(1, lit ? '#f59e0b' : '#8fa8b2');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
      starPath(ctx, cx, 208, 42);
      ctx.lineWidth = 4; ctx.strokeStyle = '#7a4a00'; ctx.stroke();
      outlinedText(ctx, captions[i], cx, 264, 14.5, lit ? '#ffd60a' : '#dff7ff');
    }
  }
  // Stat tiles row.
  const tiles = [
    ['ROUNDS', `${R.turns}`],
    ['FOES DOWNED', `${R.kills}`],
    ['DAMAGE', `${R.dealt}`],
    ['ACCURACY', `${R.accuracy}%`],
    ['STANDING', `${R.standing}/6`],
    ['STRIKES ⚡', `${R.strikes}`],
  ];
  tiles.forEach(([label, value], i) => {
    const x = 70 + i * 194;
    panel(ctx, x, 288, 176, 92, '#12303f');
    text(ctx, label, x + 88, 314, 13.5, '#8fecff', 'center', 900);
    outlinedText(ctx, value, x + 88, 350, 40, '#ffffff');
  });
  // MVP + squad lineup.
  if (R.mvpUnit) {
    panel(ctx, 70, 398, 300, 150, '#fff8e1');
    text(ctx, '★ MVP', 92, 422, 17, '#b8860b', 'left', 900);
    drawUnit(ctx, R.mvpUnit, 132, 478, 1.25, G.time, { noHp: true });
    text(ctx, R.mvp, 186, 452, 27, '#0e7c86', 'left', 900);
    text(ctx, R.mvpLine, 186, 482, R.mvpLine.length > 24 ? 11 : 13, PALETTE.ink, 'left', 800);
    text(ctx, 'The storm remembers.', 186, 506, 13, PALETTE.muted, 'left', 800);
  }
  const squad = R.squadUnits && R.squadUnits.length
    ? R.squadUnits
    : SQUAD.map((member, i) => makeAlly(i, 0, 0, G.save.upgrades));
  squad.forEach((unit, i) => {
    const x = 452 + i * 128;
    drawUnit(ctx, unit, x, 462, 1.18, G.time, { noHp: true, dim: unit.hp <= 0 });
    outlinedText(ctx, unit.name, x, 518, 16, '#ffffff');
    outlinedText(ctx, unit.hp > 0 ? `HP ${unit.hp}/${unit.maxHp}` : 'WOUNDED', x, 538, 12.5, unit.hp > 0 ? '#b2ffff' : '#ff8a9e');
  });
  // Draft preview: the 1-of-3 waiting on the next screen, with real numbers.
  const choices = R.won && G.upgradeChoices && G.upgradeChoices.length === 3 ? G.upgradeChoices : null;
  if (choices) {
    text(ctx, 'DRAFT 1 OF 3 — SQUAD UPGRADE AWAITS', VIEW_W / 2, 580, 16, '#083b4c', 'center', 900);
    choices.forEach((id, i) => {
      const up = UPGRADES.find((u) => u.id === id);
      if (!up) return;
      const x = 150 + i * 350;
      panel(ctx, x, 596, 310, 64, '#ffffff');
      outlinedText(ctx, '✦', x + 32, 628, 32, '#f2b705');
      text(ctx, up.name.toUpperCase(), x + 58, 618, 15.5, '#0e7c86', 'left', 900);
      text(ctx, up.text, x + 58, 642, up.text.length > 34 ? 11 : 12.5, PALETTE.ink, 'left', 800);
    });
  }
  if (R.won && R.nextMission) button(G, ctx, 400, 668, 220, 44, '▶ NEXT MISSION', 'next', { hot: true, size: 17 });
  else if (R.won) button(G, ctx, 400, 668, 220, 44, '🗺 CAMPAIGN MAP', 'campaign', { hot: true, size: 17 });
  else button(G, ctx, 400, 668, 220, 44, '↻ RETRY', 'retry', { hot: true, size: 18 });
  button(G, ctx, 660, 668, 220, 44, '🗺 CAMPAIGN MAP', 'campaign', { size: 17 });
}

export function drawHelp(G, ctx) {
  ctx.fillStyle = 'rgba(8,40,60,.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 150, 60, 980, 600);
  outlinedText(ctx, '⚡ HOW TO PLAY ⚡', VIEW_W / 2, 104, 40, '#0e7c86');
  const left = [
    ['GOAL', 'Rout the boarders, defend the core, seize the helm, or drop Captain Tempest.'],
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
