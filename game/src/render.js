// Battle rendering: electric sky, glowing porcelain deck, chunky units with
// class silhouettes and auras, blazing range overlays, the forecast panel,
// charge pips, turn-order bar, particles, bolts and huge damage numbers.
// Everything is canvas-drawn; no images, no fonts beyond system sans.

import { BOARD_X, BOARD_Y, COLS, PALETTE, PANEL_X, ROWS, TILE, VIEW_H, VIEW_W } from './config.js';
import { forecast, tileAt } from './combat.js';
import { attackTiles, incomingDamage, reachableTiles, threatTiles } from './ai.js';
import { initiativeOrder, manhattan } from './units.js';
import { objectiveText } from './maps.js';

export const tileCenter = (x, y) => [BOARD_X + (x + 0.5) * TILE, BOARD_Y + (y + 0.5) * TILE];

export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Bright interior, deep navy-teal contrast frame with gold trim: the frame
// gives the polish rivals get from dark UI without darkening the game.
export function panel(ctx, x, y, w, h, fill = PALETTE.panel) {
  ctx.save();
  ctx.shadowColor = 'rgba(4,40,60,.55)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 5;
  rr(ctx, x - 3, y - 3, w + 6, h + 6, 17);
  const frame = ctx.createLinearGradient(x, y - 3, x, y + h + 3);
  frame.addColorStop(0, '#155e75');
  frame.addColorStop(0.5, '#0b3548');
  frame.addColorStop(1, '#082a3a');
  ctx.fillStyle = frame;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#ffd60a';
  ctx.shadowBlur = 10;
  rr(ctx, x - 3, y - 3, w + 6, h + 6, 17);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#ffd60a';
  ctx.stroke();
  ctx.restore();
  rr(ctx, x + 2, y + 2, w - 4, h - 4, 13);
  ctx.fillStyle = fill;
  ctx.fill();
  rr(ctx, x + 2, y + 2, w - 4, h - 4, 13);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(242,183,5,.65)';
  ctx.stroke();
  // Rivets on the frame corners.
  ctx.fillStyle = '#ffd60a';
  for (const [rx, ry] of [[x + 3, y + 3], [x + w - 3, y + 3], [x + 3, y + h - 3], [x + w - 3, y + h - 3]]) {
    ctx.beginPath(); ctx.arc(rx, ry, 2.6, 0, Math.PI * 2); ctx.fill();
  }
}

export function text(ctx, str, x, y, size = 16, color = PALETTE.ink, align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function outlinedText(ctx, str, x, y, size, fill, align = 'center') {
  ctx.font = `900 ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 7);
  ctx.strokeStyle = PALETTE.ink;
  ctx.strokeText(str, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(str, x, y);
}

// A chunky gold-trimmed button; registers its rect for input.js via G.buttons.
export function button(G, ctx, x, y, w, h, label, action, opts = {}) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  const fill = opts.disabled ? '#b9cdd2' : opts.hot ? (hover ? '#ffe45e' : '#ffd60a') : hover ? '#d8fbff' : '#ffffff';
  ctx.save();
  if (opts.hot && !opts.disabled) { ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 20 + Math.sin(G.time * 6) * 7; }
  rr(ctx, x, y, w, h, 10);
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.35, fill);
  bg.addColorStop(1, opts.hot && !opts.disabled ? '#f59e0b' : fill);
  ctx.fillStyle = bg;
  ctx.fill();
  // Glossy top highlight.
  rr(ctx, x + 3, y + 3, w - 6, h * 0.42, 8);
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, 10);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = opts.hot ? '#b8860b' : PALETTE.deckEdge;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 15, opts.disabled ? '#6b858e' : PALETTE.ink, 'center', 900);
  if (!opts.disabled) G.buttons.push({ x, y, w, h, action, arg: opts.arg });
  return hover;
}

function pseudo(n) { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }

// Electric sky, v3 maximum flash: cyan-to-orange sunset gradient, huge sun
// glow, floating deck islands trailing cloud waterfalls, distant lightning
// flashes, birds, a shaded three-layer cloud sea, wind streaks and rain.
export function skyBackground(ctx, time, storm = 0.5) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#0090e0');
  grad.addColorStop(0.34, '#00c8f8');
  grad.addColorStop(0.58, '#5ce8ff');
  grad.addColorStop(0.8, '#ffe29a');
  grad.addColorStop(1, '#ff9e45');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Huge sun glow, top-right, with rotating rays.
  ctx.save();
  ctx.translate(1140, 54);
  ctx.rotate(time * 0.05);
  ctx.fillStyle = 'rgba(255,230,120,.20)';
  for (let i = 0; i < 12; i += 1) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(430, -26); ctx.lineTo(430, 26);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  const sun = ctx.createRadialGradient(1140, 54, 8, 1140, 54, 380);
  sun.addColorStop(0, 'rgba(255,252,210,1)');
  sun.addColorStop(0.18, 'rgba(255,224,80,.85)');
  sun.addColorStop(0.45, 'rgba(255,160,40,.35)');
  sun.addColorStop(1, 'rgba(255,140,30,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(720, 0, 560, 460);
  ctx.save();
  ctx.shadowColor = '#ffe45e'; ctx.shadowBlur = 46;
  ctx.beginPath(); ctx.arc(1140, 54, 40, 0, Math.PI * 2);
  ctx.fillStyle = '#fff8c9'; ctx.fill();
  ctx.restore();
  // Distant lightning: a flash + bolt somewhere in the sky every ~2.7s,
  // phase-locked to `time` so frozen shot scenes are deterministic.
  const cycle = Math.floor(time / 2.7);
  const phase = time - cycle * 2.7;
  if (phase < 0.34) {
    const lx = 90 + pseudo(cycle * 3 + 1) * 1100;
    const alpha = phase < 0.08 ? 0.5 : 0.5 * (1 - (phase - 0.08) / 0.26);
    ctx.fillStyle = `rgba(255,255,235,${alpha * (0.5 + storm * 0.7)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H * 0.75);
    drawBolt(ctx, lx + 60, -10, lx, 210 + pseudo(cycle) * 130, cycle * 7 + 3, 3.4);
    if (pseudo(cycle + 40) > 0.45) drawBolt(ctx, lx + 190, -10, lx + 150, 170, cycle * 11 + 5, 2.2);
  }
  // Floating deck islands with cloud waterfalls.
  for (let i = 0; i < 6; i += 1) {
    const ix = ((i * 275 + pseudo(i + 60) * 90 - time * (5 + i * 1.6)) % 1560 + 1560) % 1560 - 150;
    const iy = 96 + pseudo(i + 70) * 300 + Math.sin(time * 0.6 + i * 1.9) * 9;
    const w = 44 + pseudo(i + 80) * 48;
    ctx.save();
    ctx.globalAlpha = 0.62;
    // Cloud waterfall pouring off the island.
    const fall = ctx.createLinearGradient(ix, iy, ix, iy + 150);
    fall.addColorStop(0, 'rgba(255,255,255,.75)');
    fall.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fall;
    ctx.beginPath();
    ctx.moveTo(ix - w * 0.34, iy + 8);
    ctx.quadraticCurveTo(ix - w * 0.2, iy + 90, ix - w * 0.3, iy + 150);
    ctx.lineTo(ix + w * 0.3, iy + 150);
    ctx.quadraticCurveTo(ix + w * 0.2, iy + 90, ix + w * 0.34, iy + 8);
    ctx.closePath(); ctx.fill();
    // Rock keel.
    ctx.beginPath();
    ctx.moveTo(ix - w / 2, iy);
    ctx.lineTo(ix + w / 2, iy);
    ctx.lineTo(ix + w * 0.13, iy + 34);
    ctx.lineTo(ix, iy + 48);
    ctx.lineTo(ix - w * 0.15, iy + 32);
    ctx.closePath();
    const keel = ctx.createLinearGradient(ix, iy, ix, iy + 48);
    keel.addColorStop(0, '#a97c50'); keel.addColorStop(1, '#5b3d26');
    ctx.fillStyle = keel; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(10,36,50,.8)'; ctx.stroke();
    // Porcelain plate top with brass rim + tiny storm rod.
    ctx.beginPath();
    ctx.ellipse(ix, iy, w / 2 + 8, 13, 0, 0, Math.PI * 2);
    const plate = ctx.createLinearGradient(ix - w / 2, iy - 13, ix + w / 2, iy + 13);
    plate.addColorStop(0, '#ffffff'); plate.addColorStop(0.6, '#a9ecd2'); plate.addColorStop(1, '#14a58f');
    ctx.fillStyle = plate; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#f2b705'; ctx.stroke();
    ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(ix + w * 0.28, iy - 6); ctx.lineTo(ix + w * 0.28, iy - 34); ctx.stroke();
    ctx.save();
    ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(ix + w * 0.28, iy - 40, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe45e'; ctx.fill();
    ctx.restore();
    ctx.restore();
  }
  // Birds wheeling through the storm.
  ctx.strokeStyle = 'rgba(8,59,76,.75)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i += 1) {
    const bx = ((pseudo(i + 90) * 1400 + time * (36 + i * 5)) % 1420) - 70;
    const by = 60 + pseudo(i + 95) * 200 + Math.sin(time * 1.4 + i * 2) * 12;
    const flap = Math.sin(time * 9 + i * 1.7) * 6;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by - flap);
    ctx.quadraticCurveTo(bx - 4, by + 3, bx, by);
    ctx.quadraticCurveTo(bx + 4, by + 3, bx + 11, by - flap);
    ctx.stroke();
  }
  // Distant spires.
  ctx.fillStyle = 'rgba(0,90,120,.32)';
  for (let i = 0; i < 7; i += 1) {
    const x = 40 + i * 185 + pseudo(i) * 60;
    const h = 120 + pseudo(i + 9) * 170;
    ctx.beginPath();
    ctx.moveTo(x, 720); ctx.lineTo(x + 26, 720 - h); ctx.lineTo(x + 52, 720); ctx.closePath(); ctx.fill();
    ctx.fillRect(x + 20, 720 - h - 26, 12, 30);
  }
  // Shaded cloud sea: three drifting layers, warm-lit tops, blue bellies.
  const layers = [
    { speed: 8, baseY: 606, scale: 0.8, top: 'rgba(255,240,214,.8)', belly: 'rgba(120,190,225,.55)' },
    { speed: 17, baseY: 648, scale: 1.05, top: 'rgba(255,255,255,.92)', belly: 'rgba(90,170,220,.6)' },
    { speed: 30, baseY: 692, scale: 1.35, top: 'rgba(255,255,255,.98)', belly: 'rgba(70,150,210,.65)' },
  ];
  layers.forEach((layer, li) => {
    for (let i = 0; i < 9; i += 1) {
      const cx = ((i * 195 + time * layer.speed + pseudo(i + li * 20) * 80) % 1540) - 130;
      const cy = layer.baseY + Math.sin(time * 0.7 + i + li) * 6 + pseudo(i + 3) * 20;
      const blobs = [[0, 0, 54], [48, 9, 42], [-50, 11, 40], [9, -19, 38], [-24, -10, 32]];
      ctx.fillStyle = layer.belly;
      for (const [dx, dy, r] of blobs) {
        ctx.beginPath(); ctx.arc(cx + dx * layer.scale, cy + (dy + 9) * layer.scale, r * layer.scale, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = layer.top;
      for (const [dx, dy, r] of blobs) {
        ctx.beginPath(); ctx.arc(cx + dx * layer.scale, cy + dy * layer.scale, r * layer.scale, 0, Math.PI * 2); ctx.fill();
      }
      // Warm rim light on the sun side.
      ctx.strokeStyle = 'rgba(255,190,90,.7)';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(cx + 9 * layer.scale, cy - 19 * layer.scale, 38 * layer.scale, -0.9, 0.7); ctx.stroke();
    }
  });
  // High wisps.
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  for (let i = 0; i < 6; i += 1) {
    const cx = ((i * 260 - time * 14) % 1500 + 1500) % 1500 - 110;
    const cy = 40 + pseudo(i + 31) * 90;
    ctx.beginPath(); ctx.ellipse(cx, cy, 86, 17, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Wind streaks.
  ctx.strokeStyle = 'rgba(255,255,255,.7)';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  for (let i = 0; i < 34; i += 1) {
    const speed = 300 + pseudo(i) * 260;
    const x = ((pseudo(i + 50) * 1400 + time * speed) % 1450) - 90;
    const y = pseudo(i + 80) * 700 + Math.sin(time * 2 + i) * 8;
    const len = 32 + pseudo(i + 7) * 56;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y - len * 0.16); ctx.stroke();
  }
  // Rain, heavier with storm charge.
  const drops = Math.floor(40 + storm * 130);
  ctx.strokeStyle = 'rgba(205,245,255,.6)';
  ctx.lineWidth = 1.7;
  for (let i = 0; i < drops; i += 1) {
    const x = ((pseudo(i + 120) * 1400 + time * 150) % 1400) - 60;
    const y = (pseudo(i + 200) * 760 + time * 680) % 760 - 20;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 19); ctx.stroke();
  }
}

// A jagged lightning bolt between two points, triple-stroked for glow.
export function drawBolt(ctx, x1, y1, x2, y2, seed, width = 4) {
  const segs = 7;
  const pts = [[x1, y1]];
  for (let i = 1; i < segs; i += 1) {
    const t = i / segs;
    const jitter = (pseudo(seed * 13 + i * 7) - 0.5) * 46 * Math.sin(t * Math.PI);
    pts.push([x1 + (x2 - x1) * t + jitter, y1 + (y2 - y1) * t]);
  }
  pts.push([x2, y2]);
  ctx.save();
  ctx.shadowColor = '#ffd60a';
  ctx.shadowBlur = width * 4;
  for (const [w, style] of [[width * 3.4, 'rgba(255,190,0,.4)'], [width * 1.8, '#ffd60a'], [width * 0.85, '#ffffff']]) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.lineWidth = w;
    ctx.strokeStyle = style;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
  // Branching arcs forking off the main channel.
  if (width >= 2.4) {
    for (let i = 2; i < segs - 1; i += 2) {
      const [bx, by] = pts[i];
      const dir = pseudo(seed * 29 + i * 3) > 0.5 ? 1 : -1;
      const len = 34 + pseudo(seed + i * 11) * 52;
      const ex = bx + dir * len;
      const ey = by + len * (0.55 + pseudo(seed + i) * 0.5);
      const mx = bx + dir * len * 0.5 + (pseudo(seed * 7 + i) - 0.5) * 22;
      const my = by + (ey - by) * 0.5;
      for (const [w, style] of [[width * 1.1, 'rgba(255,214,10,.75)'], [width * 0.45, '#ffffff']]) {
        ctx.beginPath();
        ctx.moveTo(bx, by); ctx.lineTo(mx, my); ctx.lineTo(ex, ey);
        ctx.lineWidth = w;
        ctx.strokeStyle = style;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    }
  }
}

function drawTerrain(ctx, G, x, y) {
  const B = G.battle;
  const ch = tileAt(B, x, y);
  const px = BOARD_X + x * TILE;
  const py = BOARD_Y + y * TILE;
  const checker = (x + y) % 2 === 0;
  if (ch === 'X') {
    // A hole torn in the deck: dark void, clouds far below, jagged glowing rim.
    const hole = ctx.createRadialGradient(px + 31, py + 31, 3, px + 31, py + 31, 44);
    hole.addColorStop(0, '#06283d'); hole.addColorStop(0.55, '#0b4a6e'); hole.addColorStop(1, '#1280b8');
    ctx.fillStyle = hole;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = 'rgba(220,248,255,.75)';
    ctx.beginPath(); ctx.ellipse(px + 22 + Math.sin(G.time + x) * 4, py + 42, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(px + 42 - Math.sin(G.time * 0.8 + y) * 3, py + 24, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
    // Jagged torn edge on all four sides, hot brass rim.
    ctx.save();
    ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 7;
    ctx.strokeStyle = '#f2b705';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const jag = (i, s) => 2 + pseudo(x * 31 + y * 17 + i * 7 + s) * 7;
    for (let i = 0; i <= 6; i += 1) { const jx = px + (i / 6) * TILE; const jy = py + jag(i, 1); if (i === 0) ctx.moveTo(jx, jy); else ctx.lineTo(jx, jy); }
    for (let i = 1; i <= 6; i += 1) ctx.lineTo(px + TILE - jag(i, 2), py + (i / 6) * TILE);
    for (let i = 1; i <= 6; i += 1) ctx.lineTo(px + TILE - (i / 6) * TILE, py + TILE - jag(i, 3));
    for (let i = 1; i <= 6; i += 1) ctx.lineTo(px + jag(i, 4), py + TILE - (i / 6) * TILE);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    return;
  }
  // Raised plates cast a shadow on the tile below (high ground most).
  if (ch === 'H') {
    ctx.fillStyle = 'rgba(6,60,80,.4)';
    ctx.fillRect(px + 3, py + TILE - 2, TILE - 2, 7);
    ctx.fillRect(px + TILE - 2, py + 5, 5, TILE - 4);
  }
  const grad = ctx.createLinearGradient(px, py, px + TILE * 0.4, py + TILE);
  if (ch === 'H') { grad.addColorStop(0, '#fffbe8'); grad.addColorStop(0.55, '#ffe58a'); grad.addColorStop(1, '#f5b921'); }
  else if (ch === 'W') { grad.addColorStop(0, '#e3fbff'); grad.addColorStop(0.55, '#8fecff'); grad.addColorStop(1, '#2fc3ee'); }
  else if (checker) { grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.55, '#e6fff4'); grad.addColorStop(1, '#a9ecd2'); }
  else { grad.addColorStop(0, '#8ff0dc'); grad.addColorStop(0.55, '#3fd8c2'); grad.addColorStop(1, '#14a58f'); }
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, TILE, TILE);
  // Bevel: lit top/left edges, shaded bottom/right edges.
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,.95)';
  ctx.beginPath(); ctx.moveTo(px + 1, py + TILE - 2); ctx.lineTo(px + 1, py + 1); ctx.lineTo(px + TILE - 2, py + 1); ctx.stroke();
  ctx.strokeStyle = ch === 'H' ? 'rgba(138,90,0,.85)' : 'rgba(6,90,105,.8)';
  ctx.beginPath(); ctx.moveTo(px + 2, py + TILE - 1.5); ctx.lineTo(px + TILE - 1.5, py + TILE - 1.5); ctx.lineTo(px + TILE - 1.5, py + 2); ctx.stroke();
  // Inner panel line + diagonal sheen for plate texture.
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(10,110,125,.4)';
  ctx.strokeRect(px + 7.5, py + 7.5, TILE - 15, TILE - 15);
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.moveTo(px + 10, py + TILE - 10); ctx.lineTo(px + TILE - 22, py + 10); ctx.stroke();
  // Brass rivets with a dark seat.
  for (const [dx, dy] of [[6, 6], [TILE - 6, 6], [6, TILE - 6], [TILE - 6, TILE - 6]]) {
    ctx.beginPath(); ctx.arc(px + dx, py + dy + 0.8, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(6,60,80,.55)'; ctx.fill();
    ctx.beginPath(); ctx.arc(px + dx, py + dy, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = '#f2b705'; ctx.fill();
  }
  const cx = px + TILE / 2;
  const cy = py + TILE / 2;
  if (ch === 'H') {
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const off of [-9, 3]) {
      ctx.beginPath();
      ctx.moveTo(cx - 15, cy + off + 8); ctx.lineTo(cx, cy + off - 6); ctx.lineTo(cx + 15, cy + off + 8);
      ctx.stroke();
    }
    text(ctx, 'HIGH +10%', cx, py + 11, 10, '#8a5a00', 'center', 900);
  } else if (ch === 'C') {
    // A brass-bound cargo crate to duck behind, with a lit top face.
    ctx.beginPath();
    ctx.ellipse(px + 33, py + 57, 26, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(6,60,80,.45)'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(px + 13, py + 20); ctx.lineTo(px + 19, py + 12); ctx.lineTo(px + 57, py + 12); ctx.lineTo(px + 53, py + 20);
    ctx.closePath();
    ctx.fillStyle = '#ffc46b'; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = '#7a4a00'; ctx.stroke();
    ctx.save();
    ctx.shadowColor = 'rgba(0,60,80,.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
    rr(ctx, px + 9, py + 20, 44, 34, 5);
    const crateGrad = ctx.createLinearGradient(px + 9, py + 20, px + 53, py + 54);
    crateGrad.addColorStop(0, '#f7b955'); crateGrad.addColorStop(1, '#c97a1d');
    ctx.fillStyle = crateGrad; ctx.fill();
    ctx.restore();
    rr(ctx, px + 9, py + 20, 44, 34, 5);
    ctx.lineWidth = 3; ctx.strokeStyle = '#7a4a00'; ctx.stroke();
    ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(px + 9, py + 20); ctx.lineTo(px + 53, py + 54);
    ctx.moveTo(px + 53, py + 20); ctx.lineTo(px + 9, py + 54);
    ctx.stroke();
    text(ctx, 'COVER', cx, py + 12, 10, '#7a4a00', 'center', 900);
  } else if (ch === 'W') {
    ctx.strokeStyle = 'rgba(0,119,182,.85)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    const slide = (G.time * 40 + x * 13) % 26;
    for (const off of [-13, 0, 13]) {
      ctx.beginPath();
      ctx.moveTo(px + 8 + slide * 0.4, cy + off);
      ctx.lineTo(px + 34 + slide * 0.4, cy + off - 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px + 34 + slide * 0.4, cy + off - 5);
      ctx.lineTo(px + 28 + slide * 0.4, cy + off - 11);
      ctx.moveTo(px + 34 + slide * 0.4, cy + off - 5);
      ctx.lineTo(px + 27 + slide * 0.4, cy + off + 1);
      ctx.stroke();
    }
  } else if (ch === 'R') {
    // Storm rod: brass pylon with a crackling orb.
    ctx.fillStyle = '#5b4a1f';
    ctx.beginPath();
    ctx.moveTo(cx - 13, py + TILE - 6); ctx.lineTo(cx - 4, cy + 4); ctx.lineTo(cx + 4, cy + 4); ctx.lineTo(cx + 13, py + TILE - 6);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = PALETTE.brass; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, cy + 6); ctx.lineTo(cx, cy - 16); ctx.stroke();
    const pulse = 1 + Math.sin(G.time * 7 + x * 2 + y) * 0.18;
    ctx.save();
    ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.arc(cx, cy - 21, 10 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe45e'; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy - 21, 10 * pulse, 0, Math.PI * 2);
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#b8860b'; ctx.stroke();
    outlinedText(ctx, '⚡', cx, cy - 20, 15, '#ffffff');
    // Crackle arcs, sometimes leaping a full tile to a neighbour.
    const frame = Math.floor(G.time * 9);
    for (let i = 0; i < 3; i += 1) {
      const ang = pseudo(frame * 3 + x * 17 + i * 31) * Math.PI * 2;
      const reach = pseudo(frame + x * 7 + i * 13) > 0.55 ? 58 : 27;
      drawBolt(ctx, cx, cy - 21, cx + Math.cos(ang) * reach, cy - 21 + Math.sin(ang) * reach * 0.82, frame + i, 1.7);
    }
    // Halo ring breathing around the orb.
    ctx.save();
    ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 14;
    ctx.strokeStyle = 'rgba(255,228,94,.9)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -G.time * 30;
    ctx.beginPath(); ctx.arc(cx, cy - 21, 17 + Math.sin(G.time * 6 + x) * 2.5, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    text(ctx, 'ROD +8⚡', cx, py + TILE - 9, 10, '#7a4a00', 'center', 900);
  } else if (ch === 'G') {
    ctx.save();
    ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(cx, cy, 21, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd60a'; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, 21, 0, Math.PI * 2);
    ctx.lineWidth = 3; ctx.strokeStyle = '#8a5a00'; ctx.stroke();
    ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx, cy + 14); ctx.lineTo(cx, cy - 16); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16); ctx.lineTo(cx + 17, cy - 10); ctx.lineTo(cx, cy - 4);
    ctx.closePath(); ctx.fillStyle = '#d81b60'; ctx.fill();
    text(ctx, 'HELM', cx, py + TILE - 8, 10, '#7a4a00', 'center', 900);
  }
}

// One chunky unit: aura ellipse, bold silhouette per class, thick outline,
// class badge, thick HP bar with the number. `s` scales the whole figure.
export function drawUnit(ctx, unit, cx, cy, s = 1, time = 0, opts = {}) {
  const ally = unit.side === 'ally';
  const bob = Math.sin(time * 3.2 + unit.id * 1.7) * 1.6 * s;
  const y = cy + bob;
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(s, s);
  if (opts.dim) ctx.globalAlpha = 0.55;
  // Coloured aura ring + hard drop shadow ellipse.
  ctx.beginPath();
  ctx.ellipse(1.5, 26.5, 21, 6.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(4,40,60,.5)';
  ctx.fill();
  // Selected unit: vertical light pillar + rotating dashed ring.
  if (opts.selected) {
    const pillar = ctx.createLinearGradient(0, -150, 0, 26);
    pillar.addColorStop(0, 'rgba(255,240,170,0)');
    pillar.addColorStop(0.55, 'rgba(255,226,110,.4)');
    pillar.addColorStop(1, 'rgba(255,214,10,.75)');
    ctx.fillStyle = pillar;
    ctx.beginPath();
    ctx.moveTo(-13, 26); ctx.lineTo(-6, -150); ctx.lineTo(6, -150); ctx.lineTo(13, 26);
    ctx.closePath(); ctx.fill();
    ctx.save();
    ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 20;
    ctx.strokeStyle = '#ffe45e';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([11, 8]);
    ctx.lineDashOffset = -time * 42;
    ctx.beginPath(); ctx.ellipse(0, 24, 31, 11, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    // Rising spark motes inside the pillar.
    ctx.fillStyle = '#fff3b0';
    for (let i = 0; i < 6; i += 1) {
      const my = 20 - ((time * 55 + i * 27) % 130);
      const mx = Math.sin(time * 3 + i * 2.2) * 8;
      ctx.beginPath(); ctx.arc(mx, my, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  const auraPulse = 1 + Math.sin(time * 4.4 + unit.id * 1.3) * 0.09;
  ctx.save();
  ctx.shadowColor = unit.color;
  ctx.shadowBlur = opts.selected ? 38 : 22 + Math.sin(time * 4.4 + unit.id) * 6;
  ctx.beginPath();
  ctx.ellipse(0, 24, 25 * auraPulse, 8.5 * auraPulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = ally ? 'rgba(0,225,235,.85)' : 'rgba(255,30,115,.85)';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(0, 24, 25, 8.5, 0, 0, Math.PI * 2);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = ally ? '#b2ffff' : '#ffb3d1';
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 24, 18, 5.6, 0, 0, Math.PI * 2);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255,255,255,.75)';
  ctx.stroke();
  if (opts.selected) {
    ctx.beginPath();
    ctx.ellipse(0, 24, 27 + Math.sin(time * 6) * 2.5, 10, 0, 0, Math.PI * 2);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#ffd60a';
    ctx.stroke();
  }
  const ink = '#0a2432';
  // Two-tone shaded body: lit left, shadowed right, hard dark outline.
  const bodyPath = (w, h) => {
    ctx.beginPath();
    ctx.moveTo(-w / 2, 22);
    ctx.lineTo(-w / 2 + 3, 22 - h);
    ctx.quadraticCurveTo(0, 16 - h, w / 2 - 3, 22 - h);
    ctx.lineTo(w / 2, 22);
    ctx.closePath();
  };
  const body = (w, h, color) => {
    bodyPath(w, h);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.save();
    bodyPath(w, h);
    ctx.clip();
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, 'rgba(255,255,255,.55)');
    g.addColorStop(0.38, 'rgba(255,255,255,0)');
    g.addColorStop(0.75, 'rgba(8,30,50,.12)');
    g.addColorStop(1, 'rgba(8,30,50,.5)');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, 10 - h, w, h + 14);
    ctx.fillStyle = 'rgba(8,30,50,.35)';
    ctx.fillRect(-w / 2, 16, w, 7);
    ctx.restore();
    bodyPath(w, h);
    ctx.lineWidth = 4;
    ctx.strokeStyle = ink;
    ctx.stroke();
  };
  const head = (skin = '#ffd9b3', r = 10, hy = -16) => {
    ctx.beginPath(); ctx.arc(0, hy, r, 0, Math.PI * 2);
    ctx.fillStyle = skin; ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(0, hy, r, 0, Math.PI * 2); ctx.clip();
    const g = ctx.createLinearGradient(-r, hy - r, r, hy + r);
    g.addColorStop(0, 'rgba(255,255,255,.6)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(120,60,20,.45)');
    ctx.fillStyle = g;
    ctx.fillRect(-r, hy - r, r * 2, r * 2);
    ctx.restore();
    ctx.beginPath(); ctx.arc(0, hy, r, 0, Math.PI * 2);
    ctx.lineWidth = 3.6; ctx.strokeStyle = ink; ctx.stroke();
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.arc(-3.6, hy - 1, 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(3.6, hy - 1, 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, hy + 3.4, 3.2, 0.25, Math.PI - 0.25); ctx.stroke();
  };
  const limb = (x1, y1, x2, y2, w = 6, color = unit.color) => {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.lineWidth = w; ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.stroke();
    ctx.lineWidth = w + 2.4; ctx.strokeStyle = 'rgba(18,48,63,.0)'; ctx.stroke();
  };
  const cls = unit.cls;
  if (cls === 'warden') {
    body(34, 34, '#e8fffb');
    // Tower shield front and centre.
    ctx.beginPath();
    ctx.moveTo(-15, -8); ctx.lineTo(15, -8); ctx.lineTo(13, 16); ctx.lineTo(0, 24); ctx.lineTo(-13, 16);
    ctx.closePath();
    ctx.fillStyle = unit.color; ctx.fill();
    ctx.lineWidth = 3.2; ctx.strokeStyle = ink; ctx.stroke();
    outlinedText(ctx, '⚡', 0, 4, 19, '#ffd60a');
    head('#ffd9b3', 9, -17);
    ctx.fillStyle = '#f2b705';
    ctx.beginPath(); ctx.arc(0, -20, 10, Math.PI, 0); ctx.fill();
    ctx.lineWidth = 2.6; ctx.strokeStyle = ink; ctx.stroke();
  } else if (cls === 'lancer') {
    body(27, 36, unit.color);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-13, -2, 26, 7);
    head();
    // Long lance diagonal with pennant.
    ctx.beginPath(); ctx.moveTo(-16, 20); ctx.lineTo(24, -30);
    ctx.lineWidth = 4.5; ctx.strokeStyle = '#7a4a00'; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(24, -30); ctx.lineTo(17, -22); ctx.lineTo(27, -20); ctx.closePath();
    ctx.fillStyle = '#e8fbff'; ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = ink; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(19, -24); ctx.lineTo(6, -20); ctx.lineTo(17, -15); ctx.closePath();
    ctx.fillStyle = '#ffd60a'; ctx.fill(); ctx.stroke();
    limb(-8, 2, -15, 12);
  } else if (cls === 'arbalist') {
    body(26, 34, unit.color);
    head('#c98d5e');
    ctx.fillStyle = '#12303f';
    ctx.beginPath(); ctx.arc(0, -19, 10, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
    // Crossbow held level.
    ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4, 2); ctx.lineTo(24, 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(22, 2, 13, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(26, -9); ctx.lineTo(12, 2); ctx.lineTo(26, 13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(10, 2); ctx.lineTo(30, 2);
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 3; ctx.stroke();
    limb(-6, 4, 8, 4, 6, '#1d6fd1');
  } else if (cls === 'stormcaller') {
    // Robe triangle + staff with orb.
    ctx.beginPath();
    ctx.moveTo(-17, 23); ctx.lineTo(0, -14); ctx.lineTo(17, 23); ctx.closePath();
    ctx.fillStyle = unit.color; ctx.fill();
    ctx.lineWidth = 3.2; ctx.strokeStyle = ink; ctx.stroke();
    outlinedText(ctx, '⚡', 0, 10, 17, '#ffd60a');
    head('#8d5a3b', 9, -17);
    ctx.beginPath();
    ctx.moveTo(-11, -20); ctx.lineTo(0, -36); ctx.lineTo(11, -20); ctx.closePath();
    ctx.fillStyle = '#ffd60a'; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = ink; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(17, 22); ctx.lineTo(20, -20);
    ctx.lineWidth = 4; ctx.strokeStyle = '#7a4a00'; ctx.stroke();
    ctx.save();
    ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(20, -25, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe45e'; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(20, -25, 7.5, 0, Math.PI * 2);
    ctx.lineWidth = 2.4; ctx.strokeStyle = ink; ctx.stroke();
  } else if (cls === 'mender') {
    body(27, 34, '#ffffff');
    ctx.fillStyle = '#0aa06e';
    ctx.fillRect(-3.5, -6, 7, 20);
    ctx.fillRect(-10, 0.5, 20, 7);
    head('#ffd9b3');
    // Halo.
    ctx.beginPath(); ctx.ellipse(0, -30, 11, 4, 0, 0, Math.PI * 2);
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#ffd60a'; ctx.stroke();
    limb(9, 2, 18, -8, 6, '#0aa06e');
    ctx.beginPath(); ctx.arc(19, -11, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#69f0ae'; ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = ink; ctx.stroke();
  } else if (cls === 'skirmisher') {
    body(24, 32, unit.color);
    ctx.fillStyle = '#12303f';
    ctx.fillRect(-12, 6, 24, 6);
    head('#c98d5e');
    // Scarf streaming.
    ctx.beginPath();
    ctx.moveTo(-6, -12);
    ctx.quadraticCurveTo(-26, -16 + Math.sin(time * 5) * 3, -30, -4);
    ctx.quadraticCurveTo(-18, -6, -7, -4);
    ctx.closePath();
    ctx.fillStyle = '#ffd60a'; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = ink; ctx.stroke();
    // Twin blades.
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 11, 6); ctx.lineTo(dir * 25, -8);
      ctx.lineWidth = 4; ctx.strokeStyle = '#e8fbff'; ctx.lineCap = 'round'; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(dir * 11, 6); ctx.lineTo(dir * 25, -8);
      ctx.lineWidth = 1.6; ctx.strokeStyle = ink; ctx.stroke();
    }
  } else if (cls === 'rusher') {
    body(28, 33, unit.color);
    head('#e8a37c');
    // Horned helm.
    ctx.fillStyle = '#5b1030';
    ctx.beginPath(); ctx.arc(0, -19, 10.5, Math.PI, 0); ctx.fill();
    ctx.lineWidth = 2.6; ctx.strokeStyle = ink; ctx.stroke();
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 9, -22); ctx.quadraticCurveTo(dir * 20, -26, dir * 19, -14);
      ctx.lineWidth = 4.5; ctx.strokeStyle = '#ffe9c9'; ctx.lineCap = 'round'; ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(12, 8); ctx.lineTo(26, -10);
    ctx.lineWidth = 4.5; ctx.strokeStyle = '#e8fbff'; ctx.stroke();
    outlinedText(ctx, '✕', 0, 6, 15, '#ffd60a');
  } else if (cls === 'shooter') {
    body(26, 34, unit.color);
    head('#ffd9b3');
    ctx.fillStyle = '#8e1040';
    ctx.fillRect(-11, -27, 22, 7);
    ctx.fillRect(4, -21, 13, 4);
    // Long deck-gun.
    ctx.beginPath(); ctx.moveTo(-8, 8); ctx.lineTo(28, -4);
    ctx.lineWidth = 6; ctx.strokeStyle = '#3a2430'; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, -2); ctx.lineTo(30, -5);
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#ffd60a'; ctx.stroke();
    ctx.beginPath(); ctx.arc(4, 3, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd60a'; ctx.fill();
  } else if (cls === 'brute') {
    body(40, 38, unit.color);
    // Shoulder pauldrons.
    for (const dir of [-1, 1]) {
      ctx.beginPath(); ctx.arc(dir * 19, -8, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#ff8a5c'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = ink; ctx.stroke();
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(dir * 19 + i * 6, -17); ctx.lineTo(dir * 19 + i * 7, -25);
        ctx.lineWidth = 3.5; ctx.strokeStyle = '#ffe9c9'; ctx.stroke();
      }
    }
    head('#e8a37c', 10, -18);
    ctx.fillStyle = '#5b1030';
    ctx.fillRect(-10, -13, 20, 4.5);
    outlinedText(ctx, '☠', 0, 8, 20, '#ffd60a');
    limb(16, 4, 27, 16, 9, unit.color);
    ctx.beginPath(); ctx.arc(28, 18, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#e8a37c'; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = ink; ctx.stroke();
  } else if (cls === 'hexer') {
    ctx.beginPath();
    ctx.moveTo(-16, 23); ctx.lineTo(0, -13); ctx.lineTo(16, 23); ctx.closePath();
    ctx.fillStyle = unit.color; ctx.fill();
    ctx.lineWidth = 3.2; ctx.strokeStyle = ink; ctx.stroke();
    head('#c9f2d8', 9, -16);
    // Tall crooked hat.
    ctx.beginPath();
    ctx.moveTo(-12, -21); ctx.lineTo(3, -42); ctx.lineTo(13, -21); ctx.closePath();
    ctx.fillStyle = '#4a148c'; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = ink; ctx.stroke();
    ctx.fillStyle = '#69f0ae';
    ctx.fillRect(-12, -24, 25, 4.5);
    // Green hex orb.
    ctx.save();
    ctx.shadowColor = '#69f0ae'; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(18, -6, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#69f0ae'; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(18, -6, 7, 0, Math.PI * 2);
    ctx.lineWidth = 2.4; ctx.strokeStyle = ink; ctx.stroke();
    outlinedText(ctx, '✦', 0, 9, 16, '#69f0ae');
  } else if (cls === 'boss') {
    // Wings.
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 8, -6);
      ctx.quadraticCurveTo(dir * 38, -30, dir * 34, 2);
      ctx.quadraticCurveTo(dir * 22, -4, dir * 12, 10);
      ctx.closePath();
      ctx.fillStyle = '#8e1040'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = ink; ctx.stroke();
    }
    body(36, 40, unit.color);
    ctx.fillStyle = '#ffd60a';
    ctx.fillRect(-18, 2, 36, 7);
    head('#ffd9b3', 10.5, -19);
    // Crown.
    ctx.beginPath();
    ctx.moveTo(-11, -26); ctx.lineTo(-11, -38); ctx.lineTo(-5, -30); ctx.lineTo(0, -41);
    ctx.lineTo(5, -30); ctx.lineTo(11, -38); ctx.lineTo(11, -26); ctx.closePath();
    ctx.fillStyle = '#ffd60a'; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = ink; ctx.stroke();
    // Great blade.
    ctx.beginPath(); ctx.moveTo(15, 14); ctx.lineTo(30, -22);
    ctx.lineWidth = 6; ctx.strokeStyle = '#e8fbff'; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(15, 14); ctx.lineTo(30, -22);
    ctx.lineWidth = 2; ctx.strokeStyle = ink; ctx.stroke();
    outlinedText(ctx, '⚡', 0, -6, 18, '#ffd60a');
  }
  // Class badge chip.
  rr(ctx, -27, -34, 21, 15, 5);
  ctx.fillStyle = ally ? '#0e7c86' : '#8e1040';
  ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  text(ctx, unit.icon, -16.5, -26, 10, '#ffffff', 'center', 900);
  // Status pips.
  if (unit.hexed > 0) outlinedText(ctx, '✦', 22, -28, 16, '#69f0ae');
  if (unit.buffDef > 0) outlinedText(ctx, '🛡', 22, -28, 14, '#ffffff');
  ctx.restore();
  if (!opts.noHp) drawHpBar(ctx, unit, cx, cy + 29 * s, 56 * s);
}

// Thick segmented HP bar with the number, centred at (cx, topY).
export function drawHpBar(ctx, unit, cx, topY, w = 56) {
  const ally = unit.side === 'ally';
  const bx = cx - w / 2;
  const by = topY;
  rr(ctx, bx - 2.5, by - 2.5, w + 5, 17, 8);
  ctx.fillStyle = 'rgba(6,32,48,.92)';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#f2b705';
  ctx.stroke();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  rr(ctx, bx, by, w, 12, 5);
  ctx.fillStyle = '#1d3d4d';
  ctx.fill();
  if (frac > 0) {
    const fw = Math.max(10, w * frac);
    rr(ctx, bx, by, fw, 12, 5);
    const g = ctx.createLinearGradient(bx, by, bx, by + 12);
    const base = ally ? (frac > 0.35 ? '#00e676' : '#ffb300') : (frac > 0.35 ? '#ff2e7e' : '#ff9100');
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, base);
    g.addColorStop(1, base);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,32,48,.55)';
    ctx.lineWidth = 1.6;
    for (let i = 1; i < 5; i += 1) {
      ctx.beginPath(); ctx.moveTo(bx + (w / 5) * i, by + 1); ctx.lineTo(bx + (w / 5) * i, by + 11); ctx.stroke();
    }
  }
  outlinedText(ctx, `${unit.hp}`, cx, by + 6, 13.5, '#ffffff');
}

function drawChargeGauge(G, ctx, x, y) {
  const B = G.battle;
  const full = B.charge >= 100;
  panel(ctx, x - 168, y - 24, 336, 48, full ? '#fff8e1' : PALETTE.panel);
  text(ctx, '⚡ STORM CHARGE', x - 156, y - 11, 13, PALETTE.ink, 'left', 900);
  text(ctx, `${B.charge}/100`, x + 156, y - 11, 15, full ? '#b8860b' : PALETTE.ink, 'right', 900);
  // Ten glowing lightning pips.
  for (let i = 0; i < 10; i += 1) {
    const px = x - 148 + i * 31;
    const lit = B.charge >= (i + 1) * 10;
    const partial = !lit && B.charge > i * 10;
    ctx.save();
    if (lit) { ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 13 + Math.sin(G.time * 8 + i) * 5; }
    outlinedText(ctx, '⚡', px, y + 10, 22, lit ? '#f59e0b' : partial ? '#fbbf24' : '#b9cdd2');
    ctx.restore();
  }
  if (full) {
    // Crackling arcs jumping between the full pips.
    const frame = Math.floor(G.time * 10);
    for (let i = 0; i < 4; i += 1) {
      const from = Math.floor(pseudo(frame * 3 + i * 17) * 9);
      drawBolt(ctx, x - 148 + from * 31, y + 6, x - 148 + (from + 1) * 31, y + 14, frame + i, 1.5);
    }
    text(ctx, '⚡ CALL THE STRIKE READY — press F ⚡', x, y + 36, 12.5, '#b8860b', 'center', 900);
  }
}

function drawTurnOrder(G, ctx) {
  const B = G.battle;
  const order = initiativeOrder(B.units);
  const x0 = 24;
  const y = 66;
  text(ctx, 'TURN ORDER', x0, y + 11, 11, '#ffffff', 'left', 900);
  let x = x0 + 86;
  for (const unit of order) {
    const w = unit.boss ? 46 : 38;
    const current = G.selectedId === unit.id || G.actingId === unit.id;
    ctx.save();
    if (current) { ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 14; }
    rr(ctx, x, y, w, 24, 7);
    ctx.fillStyle = unit.acted ? 'rgba(160,190,198,.85)' : unit.side === 'ally' ? '#e8fffb' : '#ffe0ec';
    ctx.fill();
    ctx.restore();
    rr(ctx, x, y, w, 24, 7);
    ctx.lineWidth = current ? 3.5 : 2;
    ctx.strokeStyle = current ? '#ffd60a' : unit.side === 'ally' ? PALETTE.ally : PALETTE.enemy;
    ctx.stroke();
    text(ctx, unit.icon, x + w / 2, y + 8, 11, unit.side === 'ally' ? '#0e7c86' : '#ad1457', 'center', 900);
    // HP pips.
    const pips = 5;
    const lit = Math.ceil((unit.hp / unit.maxHp) * pips);
    for (let i = 0; i < pips; i += 1) {
      ctx.fillStyle = i < lit ? (unit.side === 'ally' ? '#00c853' : '#ff2e7e') : '#c3d5da';
      ctx.fillRect(x + 5 + i * ((w - 10) / pips), y + 16, (w - 10) / pips - 2, 4);
    }
    if (unit.acted) text(ctx, '✓', x + w - 7, y + 8, 11, '#4c6b78', 'center', 900);
    x += w + 4;
    if (x > 760) break;
  }
}

function drawCore(G, ctx) {
  const B = G.battle;
  if (!B.core) return;
  const xs = B.core.tiles.map((t) => t[0]);
  const ys = B.core.tiles.map((t) => t[1]);
  const cx = BOARD_X + ((Math.min(...xs) + Math.max(...xs) + 1) / 2) * TILE;
  const cy = BOARD_Y + ((Math.min(...ys) + Math.max(...ys) + 1) / 2) * TILE;
  ctx.save();
  ctx.shadowColor = '#00e5ff';
  ctx.shadowBlur = 30 + Math.sin(G.time * 5) * 9;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 52);
  ctx.lineTo(cx + 30, cy - 8);
  ctx.lineTo(cx + 18, cy + 38);
  ctx.lineTo(cx - 18, cy + 38);
  ctx.lineTo(cx - 30, cy - 8);
  ctx.closePath();
  const grad = ctx.createLinearGradient(cx, cy - 52, cx, cy + 38);
  grad.addColorStop(0, '#b2ffff');
  grad.addColorStop(0.5, '#00e5ff');
  grad.addColorStop(1, '#0077b6');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = PALETTE.ink;
  ctx.stroke();
  outlinedText(ctx, '⚡', cx, cy - 2, 34, '#ffffff');
  // Orbiting sparks.
  for (let i = 0; i < 3; i += 1) {
    const ang = G.time * 2.4 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * 46, cy + Math.sin(ang) * 30, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd60a';
    ctx.fill();
  }
  const w = 104;
  rr(ctx, cx - w / 2 - 2, cy + 44, w + 4, 17, 7);
  ctx.fillStyle = 'rgba(10,40,55,.88)';
  ctx.fill();
  rr(ctx, cx - w / 2, cy + 46, w * Math.max(0, B.core.hp / B.core.maxHp), 13, 6);
  ctx.fillStyle = '#00e5ff';
  ctx.fill();
  outlinedText(ctx, `CORE ${B.core.hp}/${B.core.maxHp}`, cx, cy + 52.5, 12, '#ffffff');
}

function overlayTile(ctx, x, y, fill, stroke, inset = 2) {
  const px = BOARD_X + x * TILE;
  const py = BOARD_Y + y * TILE;
  rr(ctx, px + inset, py + inset, TILE - inset * 2, TILE - inset * 2, 9);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.lineWidth = 2.5; ctx.strokeStyle = stroke; ctx.stroke(); }
}

export function drawBattle(G, ctx, opts = {}) {
  const B = G.battle;
  const board3d = !!opts.board3d;
  const project = opts.project || null;
  if (!board3d) skyBackground(ctx, G.time, B.charge / 100);
  ctx.save();
  if (G.shake > 0 && !board3d) {
    ctx.translate((pseudo(Math.floor(G.time * 60)) - 0.5) * G.shake, (pseudo(Math.floor(G.time * 60) + 9) - 0.5) * G.shake);
  }
  // ---- Top strip: objective + charge + phase ----
  panel(ctx, 16, 8, 330, 50, '#fff8e1');
  // Poster logo: gradient letters, thick ink outline, gold bolt.
  ctx.save();
  ctx.font = '900 27px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#083b4c';
  ctx.strokeText('THUNDERHEAD', 28, 23);
  const logoGrad = ctx.createLinearGradient(28, 8, 28, 38);
  logoGrad.addColorStop(0, '#7df9ff');
  logoGrad.addColorStop(0.5, '#00b8d9');
  logoGrad.addColorStop(1, '#0077b6');
  ctx.fillStyle = logoGrad;
  ctx.fillText('THUNDERHEAD', 28, 23);
  ctx.restore();
  outlinedText(ctx, '⚡', 322, 23, 30, '#ffd60a');
  const alliesAlive = B.units.filter((u) => u.side === 'ally' && u.hp > 0).length;
  text(ctx, `${objectiveText(B.mission, B)} · TURN ${B.turn} · ALLIES ${alliesAlive}/6`, 30, 46, 12.5, PALETTE.ink, 'left', 900);
  drawChargeGauge(G, ctx, 548, 33);
  panel(ctx, 980, 8, 284, 50, B.phase === 'enemy' ? '#ffe0ec' : '#e8fffb');
  outlinedText(ctx, B.phase === 'enemy' ? '☠ ENEMY PHASE' : '⚔ YOUR PHASE', 1122, 25, 20, B.phase === 'enemy' ? '#c21807' : '#0e7c86');
  text(ctx, `${B.mission.name} · seed ${B.seedLabel}`, 1122, 46, 12.5, PALETTE.muted, 'center', 800);
  drawTurnOrder(G, ctx);

  const selected = B.units.find((u) => u.id === G.selectedId && u.hp > 0) || null;
  const incoming = incomingDamage(B);
  if (!board3d) {
  // ---- Board frame ----
  ctx.save();
  ctx.shadowColor = 'rgba(0,70,100,.55)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  rr(ctx, BOARD_X - 8, BOARD_Y - 8, COLS * TILE + 16, ROWS * TILE + 16, 16);
  ctx.fillStyle = '#0e7c86';
  ctx.fill();
  ctx.restore();
  rr(ctx, BOARD_X - 8, BOARD_Y - 8, COLS * TILE + 16, ROWS * TILE + 16, 16);
  ctx.lineWidth = 4;
  ctx.strokeStyle = PALETTE.brass;
  ctx.stroke();

  for (let y = 0; y < ROWS; y += 1) for (let x = 0; x < COLS; x += 1) drawTerrain(ctx, G, x, y);
  drawCore(G, ctx);

  const pulse = 0.5 + Math.sin(G.time * 5) * 0.16;

  // Threat overlay.
  if (G.threat) {
    for (const t of threatTiles(B).values()) overlayTile(ctx, t.x, t.y, 'rgba(255,45,120,.20)', 'rgba(216,27,96,.55)', 4);
  }
  // Strike targeting 3x3.
  if (G.mode === 'strike' && G.hover) {
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const x = G.hover.x + dx;
      const y = G.hover.y + dy;
      if (x >= 0 && y >= 0 && x < COLS && y < ROWS) overlayTile(ctx, x, y, 'rgba(255,214,10,.5)', '#ffd60a', 1);
    }
    const [hx, hy] = tileCenter(G.hover.x, G.hover.y);
    drawBolt(ctx, hx + 30, BOARD_Y - 60, hx, hy, Math.floor(G.time * 8), 3);
  }
  // Ability tile targeting.
  if (G.mode === 'ability' && selected && selected.ability && selected.ability.kind === 'tile' && G.hover) {
    const r = selected.cls === 'stormcaller' ? 1 : 0;
    for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
      const x = G.hover.x + dx;
      const y = G.hover.y + dy;
      if (x >= 0 && y >= 0 && x < COLS && y < ROWS) overlayTile(ctx, x, y, 'rgba(160,80,255,.45)', '#a855f7', 1);
    }
  }

  // Selected unit ranges: blue move, red weapon band, path arrows.
  let reach = null;
  if (selected && B.phase === 'player' && !selected.acted) {
    if (!selected.moved) {
      reach = reachableTiles(B, selected);
      for (const node of reach.values()) {
        if (node.x === selected.x && node.y === selected.y) continue;
        // Saturated electric blue that cannot be mistaken for deck teal.
        overlayTile(ctx, node.x, node.y, `rgba(0,90,255,${0.55 + pulse * 0.22})`, '#7dd7ff', 1);
        const px = BOARD_X + node.x * TILE;
        const py = BOARD_Y + node.y * TILE;
        ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fill();
      }
    }
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const d = manhattan(selected.x, selected.y, x, y);
        if (d >= selected.rngMin && d <= selected.rngMax) {
          // Blazing red-magenta weapon band, thick pulsing border.
          overlayTile(ctx, x, y, `rgba(255,0,70,${0.34 + pulse * 0.16})`, '#ff1744', 3);
          const px = BOARD_X + x * TILE;
          const py = BOARD_Y + y * TILE;
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(255,255,255,.85)';
          ctx.strokeRect(px + 6, py + 6, TILE - 12, TILE - 12);
        }
      }
    }
    // Path preview to hovered reachable tile.
    if (reach && G.hover && reach.has(`${G.hover.x},${G.hover.y}`) && !(G.hover.x === selected.x && G.hover.y === selected.y)) {
      const path = [];
      let node = reach.get(`${G.hover.x},${G.hover.y}`);
      const cost = node.cost;
      while (node) { path.unshift(node); node = node.from ? reach.get(node.from) : null; }
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.setLineDash([13, 10]);
      ctx.lineDashOffset = -G.time * 46;
      ctx.beginPath();
      path.forEach((p, i) => {
        const [cx, cy] = tileCenter(p.x, p.y);
        if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      const [hx, hy] = tileCenter(G.hover.x, G.hover.y);
      ctx.beginPath(); ctx.arc(hx, hy, 15, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd60a'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = PALETTE.ink; ctx.stroke();
      text(ctx, `${cost}`, hx, hy + 1, 16, PALETTE.ink, 'center', 900);
      ctx.restore();
    }
  }

  // Cursor / hover frame.
  const cursor = G.hover || G.cursor;
  if (cursor) {
    const px = BOARD_X + cursor.x * TILE;
    const py = BOARD_Y + cursor.y * TILE;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = PALETTE.ink;
    ctx.strokeRect(px + 5, py + 5, TILE - 10, TILE - 10);
  }

  } // end flat board (the 3D renderer draws deck, ranges and figures)

  // ---- Units (sorted so lower rows overlap upper) ----
  const sorted = B.units.filter((u) => u.hp > 0).slice().sort((a, b) => a.py - b.py);
  for (const unit of sorted) {
    const scale = unit.boss ? 1.5 : unit.cls === 'brute' ? 1.34 : 1.26;
    let cx;
    let cy;
    let tagY;
    if (board3d && project) {
      const base = tileAt(B, Math.round(unit.px), Math.round(unit.py)) === 'H' ? 0.46 : 0;
      [cx, cy] = project(unit.px, unit.py, base);
      const headY = project(unit.px, unit.py, base + 1.5 * (unit.boss ? 1.78 : unit.cls === 'brute' ? 1.42 : 1.24))[1];
      tagY = headY - 26;
      // Class badge chip + HP bar pinned to the 3D figure.
      rr(ctx, cx - 34, headY - 4, 24, 17, 5);
      ctx.fillStyle = unit.side === 'ally' ? '#0e7c86' : '#8e1040';
      ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      text(ctx, unit.icon, cx - 22, headY + 5, 11, '#ffffff', 'center', 900);
      if (unit.hexed > 0) outlinedText(ctx, '✦', cx + 26, headY + 4, 17, '#69f0ae');
      if (unit.buffDef > 0) outlinedText(ctx, '🛡', cx + 26, headY + 4, 15, '#ffffff');
      drawHpBar(ctx, unit, cx, cy + 9, unit.boss ? 74 : 58);
    } else {
      [cx, cy] = tileCenter(unit.px, unit.py);
      tagY = cy - 66;
      drawUnit(ctx, unit, cx, cy - 4, scale, G.time, {
        selected: G.selectedId === unit.id || G.actingId === unit.id,
        dim: unit.side === 'ally' && unit.acted && B.phase === 'player',
      });
    }
    // LETHAL tag: honest forecast from the selected ally.
    if (selected && unit.side === 'enemy' && B.phase === 'player' && !selected.acted) {
      const d = manhattan(selected.x, selected.y, unit.x, unit.y);
      if (d >= selected.rngMin && d <= selected.rngMax) {
        const fc = forecast(B, selected, unit);
        if (fc.lethal || fc.critLethal) {
          const label = fc.lethal ? '☠ LETHAL' : '☠ CRIT KILL';
          const w = fc.lethal ? 76 : 92;
          ctx.save();
          ctx.shadowColor = '#ff1744';
          ctx.shadowBlur = 14 + Math.sin(G.time * 7) * 5;
          rr(ctx, cx - w / 2, tagY, w, 21, 10);
          ctx.fillStyle = '#e8002d';
          ctx.fill();
          ctx.restore();
          rr(ctx, cx - w / 2, tagY, w, 21, 10);
          ctx.lineWidth = 2.2; ctx.strokeStyle = '#ffffff'; ctx.stroke();
          text(ctx, label, cx, tagY + 11, 13, '#ffffff', 'center', 900);
        }
      }
    }
    // INCOMING projection over threatened allies.
    if (unit.side === 'ally' && incoming.has(unit.id)) {
      const inc = incoming.get(unit.id);
      if (inc.dmg > 0 && G.threat) {
        const label = `IN ${inc.dmg} → ${Math.max(0, unit.hp - inc.dmg)} HP`;
        const w = 104;
        rr(ctx, cx - w / 2, tagY - 2, w, 20, 9);
        ctx.fillStyle = 'rgba(142,16,64,.94)';
        ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#ffd60a'; ctx.stroke();
        text(ctx, label, cx, tagY + 8.5, 11.5, '#ffffff', 'center', 900);
      }
    }
    if (unit.boss) {
      const w = 150;
      const bossY = Math.max(tagY - 26, 96);
      rr(ctx, cx - w / 2 - 2, bossY, w + 4, 18, 8);
      ctx.fillStyle = 'rgba(60,0,20,.9)';
      ctx.fill();
      rr(ctx, cx - w / 2, bossY + 2, w * Math.max(0, unit.hp / unit.maxHp), 14, 7);
      ctx.fillStyle = '#ff1744';
      ctx.fill();
      outlinedText(ctx, `CAPTAIN VEX ${unit.hp}/${unit.maxHp}`, cx, bossY + 9.5, 12.5, '#ffffff');
    }
  }

  if (board3d && project && B.core) {
    const xs = B.core.tiles.map((t) => t[0]);
    const ys = B.core.tiles.map((t) => t[1]);
    const [coreX, coreY] = project((Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2, 0.1);
    const w = 116;
    rr(ctx, coreX - w / 2 - 2, coreY + 8, w + 4, 19, 7);
    ctx.fillStyle = 'rgba(10,40,55,.9)';
    ctx.fill();
    rr(ctx, coreX - w / 2, coreY + 10, w * Math.max(0, B.core.hp / B.core.maxHp), 15, 6);
    ctx.fillStyle = '#00e5ff';
    ctx.fill();
    outlinedText(ctx, `CORE ${B.core.hp}/${B.core.maxHp}`, coreX, coreY + 18, 12.5, '#ffffff');
  }
  drawEffects(G, ctx, board3d, project);
  drawSidePanel(G, ctx, selected, incoming);

  // Bottom hint strip.
  panel(ctx, 16, 668, 752, 42);
  const hint = G.mode === 'strike'
    ? '⚡ CALL THE STRIKE: click a tile — 18 DMG to foes in 3×3 (allies take 6). Esc cancels.'
    : G.mode === 'ability'
      ? `✦ ${selected ? selected.ability.name : ''}: ${selected ? selected.ability.text : ''} — click a target, Esc cancels.`
      : 'Blue = move · red = range · Tab cycle · T threat · U undo · Q ability · F strike · E end';
  text(ctx, hint, 322, 689, 14, PALETTE.ink, 'center', 800);
  button(G, ctx, 648, 673, 108, 32, G.muted ? '🔇 Muted' : '🔊 Sound', 'mute', { size: 13 });

  if (G.banner && G.time < G.banner.until) {
    const a = Math.min(1, (G.banner.until - G.time) / 0.4);
    ctx.save();
    ctx.globalAlpha = a;
    panel(ctx, 190, 330, 404, 74, G.banner.color || '#fff3b0');
    outlinedText(ctx, G.banner.text, 392, 367, 34, G.banner.textColor || '#0e7c86');
    ctx.restore();
  }
  ctx.restore();
  if (G.flash > 0) {
    ctx.fillStyle = `rgba(255,255,240,${Math.min(0.85, G.flash) * (board3d ? 0.4 : 1)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function drawEffects(G, ctx, board3d = false, project = null) {
  if (board3d) {
    for (const f of G.floaters) {
      const age = G.time - f.at;
      if (age > 1.25) continue;
      const tx = (f.x - BOARD_X) / TILE - 0.5;
      const ty = (f.y - BOARD_Y) / TILE - 0.5;
      const [fx, fy] = project(tx, ty, 1.15);
      const scale = age < 0.13 ? 0.5 + (age / 0.13) * 0.95 : 1.45 - Math.min(0.3, (age - 0.13) * 0.55);
      ctx.save();
      ctx.globalAlpha = age > 0.95 ? Math.max(0, 1 - (age - 0.95) / 0.3) : 1;
      ctx.translate(fx, fy - age * 46);
      ctx.rotate(Math.sin(f.x * 0.37) * 0.045);
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 18;
      outlinedText(ctx, f.text, 0, 0, f.size * scale, f.color);
      ctx.restore();
    }
    return;
  }
  // Glowing craters left by lightning strikes, cooling over ~6s.
  for (const crater of G.craters || []) {
    const age = G.time - crater.at;
    if (age > 6) continue;
    const [cx, cy] = tileCenter(crater.x, crater.y);
    const heat = Math.max(0, 1 - age / 6);
    ctx.save();
    ctx.shadowColor = '#ff9100';
    ctx.shadowBlur = 26 * heat + 6;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12, 40, 17, 0, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(cx, cy + 12, 2, cx, cy + 12, 42);
    g.addColorStop(0, `rgba(255,246,180,${0.95 * heat + 0.15})`);
    g.addColorStop(0.45, `rgba(255,145,0,${0.85 * heat + 0.1})`);
    g.addColorStop(1, 'rgba(120,40,0,0)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    // Ember sparks drifting up from the crater.
    ctx.fillStyle = '#ffca28';
    for (let i = 0; i < 5; i += 1) {
      const rise = (G.time * 34 + i * 23 + crater.x * 7) % 64;
      ctx.globalAlpha = heat * (1 - rise / 64);
      ctx.beginPath();
      ctx.arc(cx + Math.sin(G.time * 2.4 + i * 2.1) * 22, cy + 8 - rise, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  for (const bolt of G.bolts) {
    const age = G.time - bolt.at;
    if (age < 0.45) {
      // Impact flash disc where the bolt lands.
      const a = 1 - age / 0.45;
      ctx.save();
      ctx.shadowColor = '#ffe45e';
      ctx.shadowBlur = 44 * a;
      ctx.beginPath();
      ctx.arc(bolt.x2, bolt.y2, 30 * a + 8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,248,190,${0.85 * a})`;
      ctx.fill();
      ctx.restore();
      drawBolt(ctx, bolt.x1, bolt.y1, bolt.x2, bolt.y2, bolt.seed + Math.floor(age * 24), bolt.width || 5);
    }
  }
  // Expanding shockwave rings from hits, crits and strikes.
  for (const ring of G.rings || []) {
    const age = G.time - ring.at;
    if (age > ring.life) continue;
    const t = age / ring.life;
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.95;
    ctx.shadowColor = ring.color;
    ctx.shadowBlur = 16;
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = 6 * (1 - t) + 1.5;
    ctx.beginPath();
    ctx.ellipse(ring.x, ring.y, 12 + t * ring.maxR, (12 + t * ring.maxR) * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2 * (1 - t) + 0.6;
    ctx.beginPath();
    ctx.ellipse(ring.x, ring.y, 8 + t * ring.maxR * 0.82, (8 + t * ring.maxR * 0.82) * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  for (const p of G.particles) {
    const age = G.time - p.at;
    if (age > p.life) continue;
    const t = age / p.life;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(p.x + p.vx * age, p.y + p.vy * age + 160 * age * age, p.r * (1 - t * 0.5), 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.restore();
  }
  for (const f of G.floaters) {
    const age = G.time - f.at;
    if (age > 1.25) continue;
    const rise = age * 52;
    // Hard scale-pop on entry, then settle.
    const scale = age < 0.13 ? 0.5 + (age / 0.13) * 0.95 : 1.45 - Math.min(0.3, (age - 0.13) * 0.55);
    ctx.save();
    ctx.globalAlpha = age > 0.95 ? Math.max(0, 1 - (age - 0.95) / 0.3) : 1;
    ctx.translate(f.x, f.y - rise);
    ctx.rotate(Math.sin(f.x * 0.37) * 0.045);
    ctx.shadowColor = f.color;
    ctx.shadowBlur = 18;
    outlinedText(ctx, f.text, 0, 0, f.size * scale, f.color);
    ctx.restore();
  }
}

function statChip(ctx, x, y, label, value, color = PALETTE.ink) {
  rr(ctx, x, y, 98, 40, 9);
  ctx.fillStyle = '#eefcff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#9adbe8';
  ctx.stroke();
  text(ctx, label, x + 49, y + 11, 10.5, PALETTE.muted, 'center', 900);
  text(ctx, value, x + 49, y + 28, 17, color, 'center', 900);
}

function drawForecast(G, ctx, selected, target) {
  const B = G.battle;
  const x = PANEL_X;
  panel(ctx, x, 96, 468, 252, '#fff8e1');
  const fc = forecast(B, selected, target);
  text(ctx, '⚔ DAMAGE FORECAST', x + 18, 118, 16, '#b8860b', 'left', 900);
  if (fc.lethal) {
    rr(ctx, x + 330, 104, 120, 28, 13);
    ctx.fillStyle = '#e8002d';
    ctx.fill();
    text(ctx, '☠ LETHAL', x + 390, 119, 16, '#ffffff', 'center', 900);
  }
  drawUnit(ctx, selected, x + 80, 168, 0.98, G.time, { noHp: true });
  outlinedText(ctx, '➜', x + 234, 162, 40, '#f04438');
  drawUnit(ctx, target, x + 388, 168, target.boss ? 1.15 : 0.98, G.time, { noHp: true });
  text(ctx, `${selected.name} · ${selected.title}`, x + 80, 214, 13, '#0e7c86', 'center', 900);
  text(ctx, `${target.name} · ${target.title}`, x + 388, 214, 13, '#ad1457', 'center', 900);
  // The big three numbers.
  const big = [
    [`${fc.dmg}`, 'DMG', '#d92d20'],
    [`${fc.hit}%`, 'HIT', '#0e7c86'],
    [`${fc.crit}%`, 'CRIT', '#b8860b'],
    [`${target.hp}→${fc.defenderHpAfter}`, 'HP AFTER', '#12303f'],
  ];
  big.forEach(([value, label, color], i) => {
    const bx = x + 16 + i * 112;
    rr(ctx, bx, 228, 104, 56, 11);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = color;
    ctx.stroke();
    text(ctx, value, bx + 52, 250, value.length > 5 ? 24 : 31, color, 'center', 900);
    text(ctx, label, bx + 52, 272, 11, PALETTE.muted, 'center', 900);
  });
  let lineY = 298;
  const mods = fc.mods.length ? fc.mods.join(' · ') : 'no terrain modifiers';
  text(ctx, mods, x + 234, lineY, 12.5, PALETTE.muted, 'center', 800);
  lineY += 20;
  if (fc.counter) {
    text(ctx, `Counter: ${fc.counter.dmg} DMG · ${fc.counter.hit}% HIT · ${selected.name} ${selected.hp}→${fc.counter.defenderHpAfter} HP`,
      x + 234, lineY, 13.5, '#ad1457', 'center', 900);
  } else {
    text(ctx, fc.lethal ? 'No counter — target falls.' : 'No counterattack in range.', x + 234, lineY, 13.5, '#159947', 'center', 900);
  }
  lineY += 20;
  text(ctx, `Expected ${fc.expected} · crit deals ${fc.critDmg} · click target again to strike`, x + 234, lineY, 12.5, PALETTE.ink, 'center', 800);
}

function drawUnitCard(G, ctx, unit, incoming) {
  const x = PANEL_X;
  panel(ctx, x, 96, 468, 252);
  if (!unit) {
    outlinedText(ctx, 'SELECT A UNIT', x + 234, 150, 30, '#0e7c86');
    text(ctx, 'Blue tiles = move · red tiles = weapon range', x + 234, 190, 15, PALETTE.ink, 'center', 800);
    text(ctx, 'Hover a foe for the full damage forecast.', x + 234, 216, 15, PALETTE.ink, 'center', 800);
    text(ctx, 'End beside a storm rod: +8 ⚡ charge.', x + 234, 242, 15, PALETTE.ink, 'center', 800);
    text(ctx, 'At 100 ⚡, CALL THE STRIKE hits a 3×3 for 18.', x + 234, 268, 15, '#b8860b', 'center', 900);
    return;
  }
  drawUnit(ctx, unit, x + 66, 162, 1.05, G.time, { noHp: true, selected: true });
  text(ctx, `${unit.name}`, x + 122, 126, 26, unit.side === 'ally' ? '#0e7c86' : '#ad1457', 'left', 900);
  text(ctx, `${unit.title}${unit.wounded ? ' · WOUNDED' : ''}`, x + 122, 150, 15, PALETTE.muted, 'left', 800);
  const hpFrac = unit.hp / unit.maxHp;
  rr(ctx, x + 122, 164, 300, 20, 9);
  ctx.fillStyle = '#274b5a';
  ctx.fill();
  rr(ctx, x + 122, 164, Math.max(14, 300 * hpFrac), 20, 9);
  ctx.fillStyle = unit.side === 'ally' ? '#00c853' : '#ff2e7e';
  ctx.fill();
  outlinedText(ctx, `HP ${unit.hp}/${unit.maxHp}`, x + 272, 174.5, 15, '#ffffff');
  const inc = incoming.get(unit.id);
  if (unit.side === 'ally' && inc && inc.dmg > 0) {
    text(ctx, `⚠ INCOMING ${inc.dmg} next phase (${inc.from.join(', ')}) → ${Math.max(0, unit.hp - inc.dmg)} HP`,
      x + 122, 198, 13.5, '#c21807', 'left', 900);
  } else if (unit.ability) {
    text(ctx, `✦ ${unit.ability.name}${unit.cooldown > 0 ? ` (ready in ${unit.cooldown})` : ' READY'}: ${unit.ability.text}`,
      x + 122, 198, 12.5, '#6c3fd4', 'left', 800);
  }
  const chips = [
    ['MOV', `${unit.move}`], ['RANGE', unit.rngMin === unit.rngMax ? `${unit.rngMax}` : `${unit.rngMin}-${unit.rngMax}`],
    ['DMG', `${unit.dmg}`], ['DEF', `${unit.def + (unit.buffDef > 0 ? 4 : 0)}`],
  ];
  chips.forEach(([label, value], i) => statChip(ctx, x + 16 + i * 112, 222, label, value));
  const chips2 = [
    ['HIT', `${unit.hit}%`], ['CRIT', `${unit.crit}%`], ['KILLS', `${unit.kills}`], ['DEALT', `${unit.dealt}`],
  ];
  chips2.forEach(([label, value], i) => statChip(ctx, x + 16 + i * 112, 270, label, value));
  text(ctx, unit.side === 'ally'
    ? (unit.acted ? 'Acted this turn ✓' : unit.moved ? 'Moved — attack, ability or Wait (U undoes the move)' : 'Ready: click a blue tile to move')
    : 'Enemy — hover with an ally selected for the forecast',
  x + 234, 330, 13, PALETTE.muted, 'center', 800);
}

function drawSidePanel(G, ctx, selected, incoming) {
  const B = G.battle;
  const x = PANEL_X;
  const target = B.units.find((u) => u.id === G.forecastId && u.hp > 0) || null;
  if (selected && target && target.side === 'enemy' && B.phase === 'player' && !selected.acted &&
      manhattan(selected.x, selected.y, target.x, target.y) >= selected.rngMin &&
      manhattan(selected.x, selected.y, target.x, target.y) <= selected.rngMax) {
    drawForecast(G, ctx, selected, target);
  } else {
    const shown = selected || target || B.units.find((u) => u.id === G.hoverUnitId && u.hp > 0) || null;
    drawUnitCard(G, ctx, shown, incoming);
  }

  // Action buttons.
  const by = 358;
  const canAct = B.phase === 'player' && selected && !selected.acted && !G.animating;
  const abilityReady = canAct && selected.cooldown === 0;
  button(G, ctx, x, by, 148, 42, selected && selected.ability ? `✦ ${selected.ability.name}` : '✦ Ability', 'ability',
    { disabled: !abilityReady, size: 13.5 });
  button(G, ctx, x + 158, by, 152, 42, '⚡ CALL STRIKE', 'strike',
    { disabled: !(B.phase === 'player' && B.charge >= 100 && !G.animating), hot: B.charge >= 100, size: 15 });
  button(G, ctx, x + 320, by, 148, 42, '▶ END TURN', 'endTurn',
    { disabled: B.phase !== 'player' || G.animating, hot: B.phase === 'player', size: 16 });
  button(G, ctx, x, by + 50, 110, 38, '↩ Undo (U)', 'undo', { disabled: !G.undo || G.animating, size: 14 });
  button(G, ctx, x + 118, by + 50, 110, 38, 'Wait', 'wait', { disabled: !canAct, size: 15 });
  button(G, ctx, x + 236, by + 50, 110, 38, G.threat ? 'Threat ON' : 'Threat (T)', 'threat', { size: 14 });
  button(G, ctx, x + 354, by + 50, 114, 38, `Speed ×${G.speed}`, 'speed', { size: 14 });

  // Combat log with arithmetic.
  panel(ctx, x, 456, 468, 128, '#12303f');
  text(ctx, 'COMBAT LOG', x + 16, 474, 12, '#ffd60a', 'left', 900);
  const lines = B.log.slice(-6);
  lines.forEach((line, i) => {
    text(ctx, line, x + 16, 494 + i * 15.5, 12.5, i === lines.length - 1 ? '#ffffff' : '#a8d8e8', 'left', 700);
  });

  // Terrain legend.
  panel(ctx, x, 592, 468, 118);
  text(ctx, 'TERRAIN', x + 16, 608, 12, '#0e7c86', 'left', 900);
  const legend = [
    ['#ffd970', 'HIGH +10% HIT +2 DMG'],
    ['#e8a33d', 'COVER -20% HIT vs shots'],
    ['#ffe45e', 'ROD end beside: +8 ⚡'],
    ['#6fe3ff', 'WIND +10% HIT, +1 MOV'],
    ['#57c8ef', 'BROKEN impassable · falls 8'],
    ['#ffd60a', 'HELM seize to win'],
  ];
  legend.forEach(([color, label], i) => {
    const lx = x + 16 + (i % 2) * 232;
    const ly = 630 + Math.floor(i / 2) * 26;
    rr(ctx, lx, ly - 9, 18, 18, 4);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.deckEdge;
    ctx.stroke();
    text(ctx, label, lx + 26, ly, 12.5, PALETTE.ink, 'left', 800);
  });
}
