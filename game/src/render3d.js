// THUNDERHEAD 3D battle board: a hand-written WebGL renderer (no library).
// The 12x9 storm deck becomes extruded porcelain tiles floating over a cloud
// sea, units are low-poly figures built from primitives, ranges glow on the
// tile tops, and lightning is additive ribbon geometry. The 2D canvas stays
// on top for the forecast panel, turn order, charge gauge, log and buttons.
// If WebGL is unavailable the game falls back to the flat renderer.

import { BOARD_X, BOARD_Y, COLS, ROWS, TILE, VIEW_H, VIEW_W } from './config.js';
import { forecast, tileAt } from './combat.js';
import { reachableTiles, threatTiles } from './ai.js';
import { manhattan } from './units.js';

// ------------------------------------------------------------- tiny mat4
function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
function lookAt(eye, center, up) {
  const z = norm3(sub3(eye, center));
  const x = norm3(cross3(up, z));
  const y = cross3(z, x);
  return [
    x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot3(x, eye), -dot3(y, eye), -dot3(z, eye), 1,
  ];
}
function mul4(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) {
    let s = 0;
    for (let k = 0; k < 4; k += 1) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function norm3(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function pseudo(n) { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }

// Classic isometric viewpoint (user reference): azimuth 45 degrees, low
// elevation ~33 degrees so tiles read roughly 2:1 and the deck slab's side
// walls show, no roll, long lens. 2D labels stay upright.
const CAM = {
  azimuth: 45 * Math.PI / 180,
  elevation: 33 * Math.PI / 180,
  distance: 33.5,
  fovy: 0.42,
  roll: 0,
  offset: [-0.378, 0.085],
};

// ------------------------------------------------------------- shaders
const VERT = `
attribute vec3 aPos; attribute vec3 aNorm; attribute vec4 aColor;
uniform mat4 uMVP; uniform vec2 uOffset;
varying vec3 vNorm; varying vec4 vColor; varying vec3 vWorld;
void main() {
  vNorm = aNorm; vColor = aColor; vWorld = aPos;
  vec4 clip = uMVP * vec4(aPos, 1.0);
  clip.xy += uOffset * clip.w;
  gl_Position = clip;
}`;
const FRAG_LIT = `
precision mediump float;
varying vec3 vNorm; varying vec4 vColor; varying vec3 vWorld;
uniform vec3 uSunDir; uniform float uFlash;
void main() {
  vec3 n = normalize(vNorm);
  float diff = max(dot(n, uSunDir), 0.0);
  float hemi = 0.34 + 0.66 * (n.y * 0.5 + 0.5);
  vec3 warm = vec3(1.18, 1.02, 0.82) * diff;
  vec3 fill = vec3(0.25, 0.62, 0.85) * max(dot(n, normalize(vec3(-0.6, 0.25, 0.55))), 0.0);
  float rim = pow(1.0 - abs(n.y), 2.4) * 0.38;
  vec3 col = vColor.rgb * (0.52 * hemi + 0.95 * warm + 0.5 * fill);
  col += vec3(0.35, 0.85, 1.0) * rim * vColor.rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 1.08);
  col = (col - 0.5) * 1.05 + 0.51;
  col += vColor.rgb * uFlash * 0.10;
  float fog = smoothstep(26.0, 50.0, length(vWorld.xz));
  col = mix(col, vec3(0.07, 0.24, 0.32), fog * 0.38);
  gl_FragColor = vec4(col, vColor.a);
}`;
const FRAG_FLAT = `
precision mediump float;
varying vec3 vNorm; varying vec4 vColor; varying vec3 vWorld;
void main() { gl_FragColor = vColor; }`;
const SKY_VERT = `
attribute vec2 aPos; varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.999, 1.0); }`;
const SKY_FRAG = `
precision mediump float;
varying vec2 vUv; uniform float uTime; uniform float uFlash;
void main() {
  vec3 top = vec3(0.015, 0.09, 0.15);
  vec3 mid = vec3(0.04, 0.20, 0.29);
  vec3 low = vec3(0.09, 0.30, 0.36);
  vec3 col = mix(low, mid, smoothstep(0.0, 0.42, vUv.y));
  col = mix(col, top, smoothstep(0.42, 1.0, vUv.y));
  vec2 sunPos = vec2(0.90, 0.94);
  float d = distance(vUv * vec2(1.78, 1.0), sunPos * vec2(1.78, 1.0));
  col += vec3(0.55, 0.75, 0.85) * pow(max(0.0, 1.0 - d), 3.0) * 0.30;
  col += vec3(0.85, 0.95, 1.0) * smoothstep(0.055, 0.04, d) * 0.55;
  col += vec3(uFlash * 0.07);
  gl_FragColor = vec4(col, 1.0);
}`;
const POINT_VERT = `
attribute vec3 aPos; attribute vec4 aColor; attribute float aSize;
uniform mat4 uMVP; uniform vec2 uOffset;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 clip = uMVP * vec4(aPos, 1.0);
  clip.xy += uOffset * clip.w;
  gl_Position = clip;
  gl_PointSize = aSize * 46.0 / max(1.0, clip.w);
}`;
const POINT_FRAG = `
precision mediump float;
varying vec4 vColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.08, length(d));
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}
function program(gl, vert, frag) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vert));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const locs = {};
  const nA = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
  for (let i = 0; i < nA; i += 1) { const info = gl.getActiveAttrib(p, i); locs[info.name] = gl.getAttribLocation(p, info.name); }
  const nU = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < nU; i += 1) { const info = gl.getActiveUniform(p, i); locs[info.name] = gl.getUniformLocation(p, info.name); }
  return { p, locs };
}

// ------------------------------------------------------------- geometry batch
// One CPU-side batch per pass; primitives append transformed triangles with
// per-vertex colour. A tiny transform stack (translate / rotate / scale)
// keeps unit construction readable.
class Batch {
  constructor() { this.pos = []; this.norm = []; this.col = []; this.stack = [this.identity()]; }
  identity() { return { t: [0, 0, 0], ry: 0, rz: 0, rx: 0, s: [1, 1, 1] }; }
  push() { const top = this.stack[this.stack.length - 1]; this.stack.push({ t: [...top.t], ry: top.ry, rz: top.rz, rx: top.rx, s: [...top.s] }); }
  pop() { this.stack.pop(); }
  move(x, y, z) { const m = this.stack[this.stack.length - 1]; m.t = [m.t[0] + x, m.t[1] + y, m.t[2] + z]; }
  rotY(a) { this.stack[this.stack.length - 1].ry += a; }
  rotZ(a) { this.stack[this.stack.length - 1].rz += a; }
  rotX(a) { this.stack[this.stack.length - 1].rx += a; }
  scale(x, y, z) { const m = this.stack[this.stack.length - 1]; m.s = [m.s[0] * x, m.s[1] * y, m.s[2] * z]; }
  xform(p, n) {
    const m = this.stack[this.stack.length - 1];
    let [x, y, z] = [p[0] * m.s[0], p[1] * m.s[1], p[2] * m.s[2]];
    let [nx, ny, nz] = n;
    const rot = (a, b, ang) => [a * Math.cos(ang) - b * Math.sin(ang), a * Math.sin(ang) + b * Math.cos(ang)];
    if (m.rx) { [y, z] = rot(y, z, m.rx); [ny, nz] = rot(ny, nz, m.rx); }
    if (m.rz) { [x, y] = rot(x, y, m.rz); [nx, ny] = rot(nx, ny, m.rz); }
    if (m.ry) { [x, z] = rot(x, z, -m.ry); [nx, nz] = rot(nx, nz, -m.ry); }
    return [[x + m.t[0], y + m.t[1], z + m.t[2]], norm3([nx, ny, nz])];
  }
  tri(a, b, c, color, alpha = 1) {
    const n = norm3(cross3(sub3(b, a), sub3(c, a)));
    for (const p of [a, b, c]) {
      const [wp, wn] = this.xform(p, n);
      this.pos.push(wp[0], wp[1], wp[2]);
      this.norm.push(wn[0], wn[1], wn[2]);
      this.col.push(color[0], color[1], color[2], alpha);
    }
  }
  quad(a, b, c, d, color, alpha = 1) { this.tri(a, b, c, color, alpha); this.tri(a, c, d, color, alpha); }
  // Axis-aligned box centred at origin, size w/h/d. Optional per-face tint.
  box(w, h, d, color, alpha = 1, topColor = null) {
    const x = w / 2, y = h / 2, z = d / 2;
    const tc = topColor || color;
    this.quad([-x, y, -z], [-x, y, z], [x, y, z], [x, y, -z], tc, alpha); // top
    this.quad([-x, -y, z], [-x, -y, -z], [x, -y, -z], [x, -y, z], mixc(color, [0, 0, 0], 0.35), alpha);
    this.quad([-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], color, alpha); // front +z
    this.quad([x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z], mixc(color, [0, 0, 0], 0.18), alpha);
    this.quad([x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z], mixc(color, [0, 0, 0], 0.08), alpha);
    this.quad([-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z], mixc(color, [0, 0, 0], 0.28), alpha);
  }
  // n-gon prism (cylinder) along Y, radius r, height h, optional top radius.
  cyl(r, h, color, seg = 10, rTop = null, alpha = 1) {
    const rt = rTop === null ? r : rTop;
    for (let i = 0; i < seg; i += 1) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (ang, rad, y) => [Math.cos(ang) * rad, y, Math.sin(ang) * rad];
      this.quad(p(a0, r, -h / 2), p(a1, r, -h / 2), p(a1, rt, h / 2), p(a0, rt, h / 2), color, alpha);
      if (rt > 0.001) this.tri([0, h / 2, 0], p(a0, rt, h / 2), p(a1, rt, h / 2), mixc(color, [1, 1, 1], 0.12), alpha);
      this.tri([0, -h / 2, 0], p(a1, r, -h / 2), p(a0, r, -h / 2), mixc(color, [0, 0, 0], 0.3), alpha);
    }
  }
  cone(r, h, color, seg = 10, alpha = 1) { this.cyl(r, h, color, seg, 0.001, alpha); }
  sphere(r, color, seg = 10, rings = 6, alpha = 1) {
    for (let j = 0; j < rings; j += 1) {
      const t0 = (j / rings) * Math.PI;
      const t1 = ((j + 1) / rings) * Math.PI;
      for (let i = 0; i < seg; i += 1) {
        const a0 = (i / seg) * Math.PI * 2;
        const a1 = ((i + 1) / seg) * Math.PI * 2;
        const p = (t, a) => [r * Math.sin(t) * Math.cos(a), r * Math.cos(t), r * Math.sin(t) * Math.sin(a)];
        this.quad(p(t0, a0), p(t0, a1), p(t1, a1), p(t1, a0), color, alpha);
      }
    }
  }
  octa(r, color, alpha = 1) {
    const top = [0, r, 0], bot = [0, -r, 0];
    const eq = [[r, 0, 0], [0, 0, r], [-r, 0, 0], [0, 0, -r]];
    for (let i = 0; i < 4; i += 1) {
      this.tri(top, eq[i], eq[(i + 1) % 4], color, alpha);
      this.tri(bot, eq[(i + 1) % 4], eq[i], mixc(color, [0, 0, 0], 0.25), alpha);
    }
  }
  // Flat disc / ring on the XZ plane at local y=0.
  disc(r, color, alpha = 1, seg = 24) {
    for (let i = 0; i < seg; i += 1) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      this.tri([0, 0, 0], [Math.cos(a1) * r, 0, Math.sin(a1) * r], [Math.cos(a0) * r, 0, Math.sin(a0) * r], color, alpha);
    }
  }
  ring(rIn, rOut, color, alpha = 1, seg = 28, arc = Math.PI * 2, start = 0) {
    const steps = Math.max(2, Math.round(seg * arc / (Math.PI * 2)));
    for (let i = 0; i < steps; i += 1) {
      const a0 = start + (i / steps) * arc;
      const a1 = start + ((i + 1) / steps) * arc;
      const p = (a, r) => [Math.cos(a) * r, 0, Math.sin(a) * r];
      this.quad(p(a0, rIn), p(a1, rIn), p(a1, rOut), p(a0, rOut), color, alpha);
    }
  }
  // Camera-facing ribbon along a polyline (world-space points, no stack).
  ribbon(points, width, color, alpha, camPos) {
    const saved = this.stack;
    this.stack = [this.identity()];
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i], b = points[i + 1];
      const dir = norm3(sub3(b, a));
      const side = norm3(cross3(dir, norm3(sub3(camPos, a))));
      const w0 = width * (1 - i / points.length * 0.4);
      const off = (p, s) => [p[0] + side[0] * s, p[1] + side[1] * s, p[2] + side[2] * s];
      this.quad(off(a, -w0), off(b, -w0), off(b, w0), off(a, w0), color, alpha);
    }
    this.stack = saved;
  }
}

// ------------------------------------------------------------- world mapping
// Tile (x,y) centre sits at world (x-5.5, topY, y-4); one tile = one unit.
export const tileWorld = (x, y) => [x - (COLS - 1) / 2, y - (ROWS - 1) / 2];
export function terrainTop(ch) { return ch === 'H' ? 0.46 : 0; }
function unitBaseY(G, unit) {
  const tx = Math.max(0, Math.min(COLS - 1, Math.round(unit.px)));
  const ty = Math.max(0, Math.min(ROWS - 1, Math.round(unit.py)));
  return terrainTop(tileAt(G.battle, tx, ty));
}
const INK = hexRgb('#0a2432');
const GOLD = hexRgb('#f2b705');
const BRASS = hexRgb('#c9962e');
const SKIN = [hexRgb('#ffd9b3'), hexRgb('#c98d5e'), hexRgb('#8d5a3b'), hexRgb('#e8a37c')];

// ------------------------------------------------------------- unit models
// Each figure is ~1.15 tiles tall, built facing +z (toward the camera) with
// a slight turn so weapons read in profile. Class silhouettes mirror the 2D
// art: shield, lance, crossbow, tall hat + orb, halo, scarf + twin blades,
// horns, deck-gun, pauldrons, crooked hat, crowned boss with wings.
function buildUnit(b, unit, time) {
  const col = unit.side === 'enemy' ? mixc(hexRgb(unit.color), hexRgb('#e91e63'), 0.22) : mixc(hexRgb(unit.color), hexRgb('#26a69a'), 0.10);
  const acc = hexRgb(unit.accent);
  const skin = SKIN[unit.id % SKIN.length];
  const s = unit.boss ? 1.5 : unit.cls === 'brute' ? 1.18 : 1.02;
  b.scale(s, s * 1.16, s);
  const bob = Math.sin(time * 3.2 + unit.id * 1.7) * 0.022;
  b.move(0, bob, 0);
  const body = (w, h, color, y = 0.34) => { b.push(); b.move(0, y, 0); b.cyl(w / 2, h, color, 10, w * 0.36); b.pop(); };
  const head = (r = 0.175, y = 0.88, tone = skin) => {
    b.push(); b.move(0, y, 0); b.sphere(r, tone, 12, 8); b.pop();
    b.push(); b.move(0, y + r * 0.42, -r * 0.12); b.scale(1.04, 0.58, 1.04);
    b.sphere(r, col, 12, 6); b.pop();
    // Eyes on the camera side.
    for (const dx of [-0.055, 0.055]) { b.push(); b.move(dx, y + 0.01, r * 0.88); b.sphere(0.024, INK, 6, 4); b.pop(); }
  };
  const arm = (x, y, rz, color = col, len = 0.34) => {
    b.push(); b.move(x, y, 0.02); b.rotZ(rz); b.move(0, -len / 2, 0); b.cyl(0.055, len, color, 7); b.pop();
  };
  const blade = (x, y, rz, len, color = hexRgb('#e8fbff'), w = 0.035) => {
    b.push(); b.move(x, y, 0.06); b.rotZ(rz); b.move(0, len / 2, 0);
    b.box(w * 2, len, w, color); b.move(0, len / 2 + 0.05, 0); b.cone(w * 1.6, 0.11, color, 4); b.pop();
  };
  const orb = (x, y, z, r, color) => { b.push(); b.move(x, y, z); b.sphere(r, color, 12, 8); b.pop(); };

  switch (unit.cls) {
    case 'warden': {
      body(0.52, 0.62, hexRgb('#e8fffb'));
      b.push(); b.move(0, 0.36, 0.24); b.box(0.46, 0.66, 0.07, col, 1, mixc(col, [1, 1, 1], 0.25)); b.pop();
      b.push(); b.move(0, 0.38, 0.29); b.octa(0.11, GOLD); b.pop();
      head(0.15, 0.88);
      b.push(); b.move(0, 0.95, 0); b.sphere(0.165, GOLD, 12, 5); b.pop();
      arm(-0.3, 0.6, 0.5); arm(0.3, 0.6, -0.5);
      blade(0.42, 0.34, -0.5, 0.42);
      break;
    }
    case 'lancer': {
      body(0.44, 0.66, col);
      b.push(); b.move(0, 0.44, 0); b.cyl(0.225, 0.13, hexRgb('#ffffff'), 10); b.pop();
      head();
      // Long lance diagonal with pennant.
      b.push(); b.move(0.3, 0.55, 0.1); b.rotZ(-0.62); b.cyl(0.028, 1.35, hexRgb('#7a4a00'), 6);
      b.move(0, 0.74, 0); b.cone(0.055, 0.2, hexRgb('#e8fbff'), 6);
      b.move(-0.1, 0.5, 0); b.rotZ(1.2); b.cone(0.09, 0.3, GOLD, 4); b.pop();
      arm(-0.26, 0.62, 0.7); arm(0.24, 0.62, -0.9);
      break;
    }
    case 'arbalist': {
      body(0.42, 0.62, col);
      head(0.15, 0.86, SKIN[1]);
      b.push(); b.move(0, 0.95, 0); b.cyl(0.17, 0.09, INK, 10); b.pop();
      // Crossbow held level, bow arc across.
      b.push(); b.move(0.18, 0.58, 0.26); b.rotX(Math.PI / 2); b.cyl(0.035, 0.5, hexRgb('#7a4a00'), 6); b.pop();
      b.push(); b.move(0.18, 0.58, 0.46); b.rotZ(Math.PI / 2); b.cyl(0.03, 0.56, hexRgb('#7a4a00'), 6); b.pop();
      b.push(); b.move(0.18, 0.58, 0.3); b.rotX(Math.PI / 2); b.cyl(0.016, 0.56, GOLD, 5); b.pop();
      arm(-0.24, 0.6, 0.6); arm(0.22, 0.62, -1.15);
      break;
    }
    case 'stormcaller': {
      b.push(); b.move(0, 0.36, 0); b.cone(0.34, 0.74, col, 12); b.pop();
      b.push(); b.move(0, 0.3, 0.2); b.octa(0.09, GOLD); b.pop();
      head(0.145, 0.86, SKIN[2]);
      b.push(); b.move(0, 1.06, 0); b.cone(0.21, 0.36, GOLD, 10); b.pop();
      b.push(); b.move(0.34, 0.52, 0.05); b.rotZ(-0.08); b.cyl(0.03, 1.05, hexRgb('#7a4a00'), 6); b.pop();
      orb(0.38, 1.1, 0.05, 0.11, hexRgb('#ffe45e'));
      arm(-0.24, 0.6, 0.8);
      break;
    }
    case 'mender': {
      body(0.44, 0.62, hexRgb('#ffffff'));
      b.push(); b.move(0, 0.42, 0.2); b.box(0.1, 0.34, 0.04, hexRgb('#0aa06e')); b.pop();
      b.push(); b.move(0, 0.46, 0.2); b.box(0.28, 0.1, 0.04, hexRgb('#0aa06e')); b.pop();
      head();
      b.push(); b.move(0, 1.08, 0); b.ring(0.13, 0.19, GOLD, 1, 20); b.pop();
      arm(-0.26, 0.6, 0.6); arm(0.26, 0.62, -1.5, hexRgb('#0aa06e'));
      orb(0.46, 0.78, 0.05, 0.08, hexRgb('#69f0ae'));
      break;
    }
    case 'skirmisher': {
      body(0.4, 0.6, col);
      b.push(); b.move(0, 0.3, 0); b.cyl(0.21, 0.11, INK, 10); b.pop();
      head(0.15, 0.86, SKIN[1]);
      // Streaming scarf.
      b.push(); b.move(-0.3, 0.8, -0.05); b.rotZ(1.15 + Math.sin(time * 5 + unit.id) * 0.12);
      b.cone(0.11, 0.52, GOLD, 6); b.pop();
      arm(-0.24, 0.6, 0.9); arm(0.24, 0.6, -0.9);
      blade(-0.42, 0.4, 0.85, 0.4); blade(0.42, 0.4, -0.85, 0.4);
      break;
    }
    case 'rusher': {
      body(0.46, 0.6, col);
      head(0.15, 0.86, SKIN[3]);
      b.push(); b.move(0, 0.93, 0); b.sphere(0.17, hexRgb('#5b1030'), 12, 5); b.pop();
      for (const dir of [-1, 1]) {
        b.push(); b.move(dir * 0.2, 0.94, 0); b.rotZ(dir * -1.9); b.cone(0.05, 0.3, hexRgb('#ffe9c9'), 6); b.pop();
      }
      arm(-0.28, 0.6, 0.6); arm(0.28, 0.62, -1.2);
      blade(0.46, 0.52, -0.9, 0.44);
      b.push(); b.move(0, 0.4, 0.22); b.octa(0.08, GOLD); b.pop();
      break;
    }
    case 'shooter': {
      body(0.42, 0.62, col);
      head();
      b.push(); b.move(0, 0.97, 0); b.cyl(0.17, 0.1, hexRgb('#8e1040'), 10); b.pop();
      b.push(); b.move(0, 0.93, 0.16); b.box(0.3, 0.04, 0.18, hexRgb('#8e1040')); b.pop();
      // Long deck-gun angled up.
      b.push(); b.move(0.2, 0.62, 0.14); b.rotZ(-1.15); b.cyl(0.045, 0.72, hexRgb('#3a2430'), 7);
      b.move(0, 0.4, 0); b.cyl(0.055, 0.12, GOLD, 7); b.pop();
      arm(-0.24, 0.6, 0.7); arm(0.24, 0.6, -0.8);
      break;
    }
    case 'brute': {
      body(0.62, 0.66, col, 0.36);
      for (const dir of [-1, 1]) {
        b.push(); b.move(dir * 0.34, 0.66, 0); b.sphere(0.19, hexRgb('#ff8a5c'), 10, 7); b.pop();
        for (let i = -1; i <= 1; i += 1) {
          b.push(); b.move(dir * 0.34 + i * 0.09, 0.86, 0); b.rotZ(i * -0.25); b.cone(0.035, 0.18, hexRgb('#ffe9c9'), 5); b.pop();
        }
      }
      head(0.16, 0.9, SKIN[3]);
      b.push(); b.move(0, 0.82, 0.13); b.box(0.3, 0.07, 0.05, hexRgb('#5b1030')); b.pop();
      b.push(); b.move(0, 0.38, 0.26); b.octa(0.11, GOLD); b.pop();
      arm(-0.4, 0.58, 0.45, col, 0.42); arm(0.4, 0.58, -0.45, col, 0.42);
      orb(-0.56, 0.2, 0.05, 0.11, SKIN[3]); orb(0.56, 0.2, 0.05, 0.11, SKIN[3]);
      break;
    }
    case 'hexer': {
      b.push(); b.move(0, 0.36, 0); b.cone(0.33, 0.74, col, 12); b.pop();
      head(0.145, 0.86, hexRgb('#c9f2d8'));
      b.push(); b.move(0.04, 1.12, 0); b.rotZ(-0.16); b.cone(0.22, 0.5, hexRgb('#4a148c'), 10); b.pop();
      b.push(); b.move(0, 0.92, 0); b.cyl(0.24, 0.06, hexRgb('#69f0ae'), 12); b.pop();
      arm(-0.24, 0.6, 0.8); arm(0.24, 0.62, -1.3);
      orb(0.44, 0.72, 0.08, 0.105, hexRgb('#69f0ae'));
      b.push(); b.move(0, 0.3, 0.18); b.octa(0.08, hexRgb('#69f0ae')); b.pop();
      break;
    }
    case 'boss': {
      // Bat wings behind.
      for (const dir of [-1, 1]) {
        b.push(); b.move(dir * 0.5, 0.76, -0.14); b.rotZ(dir * 0.95); b.rotY(dir * 0.35);
        b.cone(0.36, 1.2, hexRgb('#c4005a'), 4); b.pop();
      }
      body(0.54, 0.68, col, 0.37);
      b.push(); b.move(0, 0.4, 0); b.cyl(0.29, 0.13, GOLD, 10); b.pop();
      head(0.16, 0.92);
      // Crown spikes.
      b.push(); b.move(0, 1.04, 0); b.cyl(0.17, 0.09, GOLD, 10); b.pop();
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        b.push(); b.move(Math.cos(a) * 0.15, 1.16, Math.sin(a) * 0.15); b.cone(0.04, 0.17, GOLD, 5); b.pop();
      }
      b.push(); b.move(0, 0.58, 0.24); b.octa(0.1, GOLD); b.pop();
      arm(-0.34, 0.62, 0.55); arm(0.34, 0.64, -1.1);
      blade(0.56, 0.62, -0.55, 0.72, hexRgb('#e8fbff'), 0.05);
      break;
    }
    default: {
      body(0.44, 0.62, col);
      head();
    }
  }
  // Accent sash so class colour reads even from behind.
  b.push(); b.move(0, 0.52, 0); b.cyl(0.235, 0.07, acc, 10); b.pop();
}

// ------------------------------------------------------------- deck & scenery
function buildDeck(b, glow, G) {
  const B = G.battle;
  const time = G.time;
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const ch = tileAt(B, x, y);
      const [wx, wz] = tileWorld(x, y);
      const checker = (x + y) % 2 === 0;
      b.push(); b.move(wx, 0, wz);
      if (ch === 'X') {
        // Torn hole: brass rim frame, glowing void far below, cloud wisp.
        for (const [dx, dz, w, d] of [[0, -0.47, 1, 0.07], [0, 0.47, 1, 0.07], [-0.47, 0, 0.07, 1], [0.47, 0, 0.07, 1]]) {
          b.push(); b.move(dx, -0.03, dz); b.box(w, 0.09, d, BRASS); b.pop();
        }
        // Jagged teeth pointing into the hole.
        for (let i = 0; i < 5; i += 1) {
          const a = pseudo(x * 31 + y * 17 + i * 7) * Math.PI * 2;
          b.push(); b.move(Math.cos(a) * 0.42, -0.06, Math.sin(a) * 0.42);
          b.rotZ(Math.PI); b.cone(0.07, 0.3 + pseudo(i + x) * 0.2, hexRgb('#8a6a4a'), 4); b.pop();
        }
        glow.push(); glow.move(wx, -1.5, wz); glow.disc(0.52, hexRgb('#1280b8'), 0.85); glow.pop();
        b.push(); b.move(Math.sin(time + x) * 0.1, -1.15, 0.05); b.scale(1, 0.32, 1);
        b.sphere(0.3, hexRgb('#dff6ff'), 9, 6); b.pop();
        b.pop();
        continue;
      }
      const top = terrainTop(ch);
      let plate = checker ? hexRgb('#4c5a54') : hexRgb('#3d4c50');
      let side = checker ? hexRgb('#43534f') : hexRgb('#37474d');
      if (ch === 'H') { plate = hexRgb('#a87f35'); side = hexRgb('#75571f'); }
      if (ch === 'W') { plate = hexRgb('#5f93a8'); side = hexRgb('#40697a'); }
      if (ch === 'G') { plate = hexRgb('#b98a34'); side = hexRgb('#75571f'); }
      if (ch === 'K') { plate = hexRgb('#6fa8bc'); side = hexRgb('#40697a'); }
      // Extruded plate; high ground stands on a tapered pillar.
      if (ch === 'H') {
        b.push(); b.move(0, top / 2 - 0.32, 0); b.cyl(0.62, top + 0.34, hexRgb('#a97c50'), 4, 0.52); b.pop();
        b.push(); b.rotY(Math.PI / 4); b.move(0, 0, 0); b.pop();
      }
      b.push(); b.move(0, top - 0.16, 0); b.box(0.97, 0.32, 0.97, side, 1, plate); b.pop();
      // Copper seam frame: tile boundaries count, and the deck reads as
      // riveted fortress plating rather than a pale checkerboard.
      for (const [dx, dz, w, d] of [[0, -0.485, 1, 0.03], [0, 0.485, 1, 0.03], [-0.485, 0, 0.03, 1], [0.485, 0, 0.03, 1]]) {
        b.push(); b.move(dx, top + 0.004, dz); b.box(w, 0.012, d, hexRgb('#8a5a34')); b.pop();
      }
      // Brass corner rivets on the plate top.
      for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) {
        b.push(); b.move(dx, top + 0.012, dz); b.cyl(0.035, 0.025, GOLD, 7); b.pop();
      }
      if (ch === 'H') {
        // Chevron marker inlaid on the raised plate.
        for (const off of [-0.13, 0.1]) {
          b.push(); b.move(0, top + 0.015, off); b.rotY(Math.PI / 4);
          b.box(0.34, 0.02, 0.09, hexRgb('#b8860b')); b.pop();
          b.push(); b.move(0, top + 0.015, off); b.rotY(-Math.PI / 4);
          b.box(0.34, 0.02, 0.09, hexRgb('#b8860b')); b.pop();
        }
      } else if (ch === 'C') {
        // Cargo crate tucked to the back corner so a unit can share the tile.
        b.push(); b.move(-0.26, top + 0.15, -0.27); b.rotY(0.14);
        b.box(0.36, 0.3, 0.36, hexRgb('#5d7d84'), 1, hexRgb('#d9a441'));
        b.push(); b.move(0, 0, 0.19); b.rotZ(0.72); b.box(0.44, 0.05, 0.02, GOLD); b.pop();
        b.push(); b.move(0, 0, 0.19); b.rotZ(-0.72); b.box(0.44, 0.05, 0.02, GOLD); b.pop();
        b.pop();
        b.push(); b.move(0.33, top + 0.08, -0.33); b.box(0.19, 0.16, 0.19, hexRgb('#4a6a72'), 1, hexRgb('#c9932e')); b.pop();
      } else if (ch === 'W') {
        // Animated wind chevrons sliding across the lane.
        const slide = ((time * 0.9 + x * 0.23) % 1) - 0.5;
        for (const off of [-0.22, 0.05]) {
          b.push(); b.move(slide * 0.5, top + 0.02, off); b.rotY(0.6);
          b.box(0.4, 0.025, 0.09, hexRgb('#0077b6')); b.pop();
          b.push(); b.move(slide * 0.5, top + 0.02, off + 0.17); b.rotY(-0.6);
          b.box(0.4, 0.025, 0.09, hexRgb('#0077b6')); b.pop();
        }
      } else if (ch === 'R') {
        // Storm rod: tapered brass pylon, glowing orb, breathing halo ring.
        b.push(); b.move(0, top + 0.14, 0); b.cyl(0.24, 0.28, hexRgb('#5b4a1f'), 8, 0.12); b.pop();
        b.push(); b.move(0, top + 0.62, 0); b.cyl(0.045, 0.78, BRASS, 7); b.pop();
        b.push(); b.move(0, top + 0.42, 0); b.ring(0.16, 0.21, GOLD, 1, 18); b.pop();
        const pulse = 1 + Math.sin(time * 7 + x * 2 + y) * 0.16;
        glow.push(); glow.move(wx, top + 1.1, wz); glow.sphere(0.17 * pulse, hexRgb('#ffe45e'), 12, 8, 0.95); glow.pop();
        glow.push(); glow.move(wx, top + 1.1, wz); glow.rotX(Math.PI / 2 + Math.sin(time * 2 + x) * 0.3);
        glow.ring(0.24, 0.28, hexRgb('#ffd60a'), 0.8, 24); glow.pop();
      } else if (ch === 'G') {
        glow.push(); glow.move(wx, top + 0.02, wz); glow.disc(0.36, GOLD, 0.9); glow.pop();
        b.push(); b.move(0, top + 0.34, 0); b.cyl(0.035, 0.68, hexRgb('#7a4a00'), 6); b.pop();
        b.push(); b.move(0.16, top + 0.58, 0); b.rotZ(-Math.PI / 2 + Math.sin(time * 6) * 0.14);
        b.cone(0.13, 0.34, hexRgb('#d81b60'), 4); b.pop();
      }
      b.pop();
    }
  }
  // Deck rim: brass frame + teal skirt tapering to a keel below.
  const W = COLS, D = ROWS;
  for (const [dx, dz, w, d] of [[0, -D / 2 - 0.06, W + 0.24, 0.14], [0, D / 2 + 0.06, W + 0.24, 0.14],
      [-W / 2 - 0.06, 0, 0.14, D + 0.24], [W / 2 + 0.06, 0, 0.14, D + 0.24]]) {
    b.push(); b.move(dx, -0.1, dz); b.box(w, 0.3, d, hexRgb('#6e4a26'), 1, hexRgb('#a8732f')); b.pop();
  }
  // Thick extruded slab under the deck (reference look): flat bottom,
  // layered strata walls ~1.7 tiles deep, darker than the tile tops so the
  // fortress floats over the dark background.
  b.push(); b.move(0, -1.15, 0); b.box(W + 0.24, 1.7, D + 0.24, hexRgb('#4a3a2c'), 1, hexRgb('#3a2e22')); b.pop();
  for (const [sy, sc] of [[-0.72, '#5d4a36'], [-1.28, '#3d2f23'], [-1.78, '#54402e']]) {
    b.push(); b.move(0, sy, 0); b.box(W + 0.34, 0.16, D + 0.34, hexRgb(sc), 1, hexRgb(sc)); b.pop();
  }
  // Teal keel fin under the slab centre, storm-fortress identity.
  b.push(); b.move(0, -2.35, 0); b.rotZ(Math.PI); b.scale(1, 1, D / W); b.cone(W * 0.3, 0.8, hexRgb('#0e5a68'), 4); b.pop();
  // Corner pylons with glowing orbs.
  for (const [dx, dz] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) {
    b.push(); b.move(dx, 0.35, dz); b.cyl(0.09, 1.1, BRASS, 7, 0.05); b.pop();
    glow.push(); glow.move(dx, 1.02 + Math.sin(time * 3 + dx) * 0.04, dz);
    glow.sphere(0.14, hexRgb('#ffe45e'), 10, 7, 0.95); glow.pop();
  }
  // Storm core crystal.
  if (B.core) {
    const xs = B.core.tiles.map((t) => t[0]);
    const ys = B.core.tiles.map((t) => t[1]);
    const [cx, cz] = tileWorld((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
    const bobY = 0.85 + Math.sin(time * 2.2) * 0.09;
    glow.push(); glow.move(cx, bobY, cz); glow.rotY(time * 0.9); glow.scale(0.62, 1.25, 0.62);
    glow.octa(0.62, hexRgb('#00e5ff'), 0.92); glow.pop();
    glow.push(); glow.move(cx, bobY, cz); glow.rotY(-time * 1.4); glow.ring(0.72, 0.8, GOLD, 0.85, 28); glow.pop();
    for (let i = 0; i < 3; i += 1) {
      const a = time * 2.4 + (i * Math.PI * 2) / 3;
      glow.push(); glow.move(cx + Math.cos(a) * 0.95, bobY + Math.sin(a * 2) * 0.22, cz + Math.sin(a) * 0.95);
      glow.sphere(0.09, hexRgb('#ffd60a'), 8, 6, 0.95); glow.pop();
    }
  }
}

function buildScenery(b, glow, G) {
  const time = G.time;
  // Cloud sea: flattened low-poly blobs drifting under and around the deck.
  for (let i = 0; i < 40; i += 1) {
    const ang = pseudo(i * 3 + 1) * Math.PI * 2;
    const rad = 11 + pseudo(i * 5 + 2) * 16;
    const drift = time * (0.14 + pseudo(i) * 0.2);
    const cx = Math.cos(ang) * rad + Math.sin(drift + i) * 0.8;
    const cz = Math.sin(ang) * rad * 0.78 + 1.5;
    const cy = -4.4 - pseudo(i * 7) * 2.6 + Math.sin(time * 0.5 + i * 1.7) * 0.22;
    const r = 1.2 + pseudo(i * 11) * 1.8;
    const warm = pseudo(i * 13) > 0.55;
    b.push(); b.move(cx, cy, cz); b.scale(1.35, 0.34, 1);
    b.sphere(r, warm ? hexRgb('#2c4248') : hexRgb('#1e3a44'), 9, 6); b.pop();
    b.push(); b.move(cx + r * 0.75, cy + 0.14, cz + 0.3); b.scale(1.2, 0.3, 1);
    b.sphere(r * 0.62, hexRgb('#2a4c56'), 8, 5); b.pop();
  }
  // Distant floating islands with cloud waterfalls and tiny rods.
  for (let i = 0; i < 7; i += 1) {
    const ang = (i / 7) * Math.PI * 2 + 0.5 + time * 0.008;
    const rad = 19 + pseudo(i + 60) * 9;
    const ix = Math.cos(ang) * rad;
    const iz = Math.sin(ang) * rad * 0.8 - 3;
    const iy = -0.6 + pseudo(i + 70) * 3.4 + Math.sin(time * 0.6 + i * 1.9) * 0.3;
    const w = 1.6 + pseudo(i + 80) * 1.7;
    b.push(); b.move(ix, iy, iz);
    b.push(); b.move(0, -w * 0.75, 0); b.rotZ(Math.PI); b.cone(w * 0.72, w * 1.5, hexRgb('#7a5636'), 7); b.pop();
    b.push(); b.cyl(w, 0.34, hexRgb('#3d5f52'), 9, w * 1.04); b.pop();
    b.push(); b.move(0, 0.2, 0); b.disc(w * 0.96, hexRgb('#557d68')); b.pop();
    b.push(); b.move(w * 0.4, 0.75, 0); b.cyl(0.05, 1.1, BRASS, 6); b.pop();
    glow.push(); glow.move(ix + w * 0.4, iy + 1.4, iz); glow.sphere(0.17, hexRgb('#ffe45e'), 9, 6, 0.9); glow.pop();
    // Waterfall of cloud pouring off the rim.
    glow.push(); glow.move(ix - w * 0.55, iy - 1.5, iz + 0.2); glow.scale(0.55, 1.6, 0.55);
    glow.sphere(0.75, hexRgb('#9fd0e0'), 8, 6, 0.45); glow.pop();
    b.pop();
  }
  // Rain streaks around the deck, heavier with storm charge.
  const storm = G.battle ? G.battle.charge / 100 : 0.5;
  const drops = Math.floor(26 + storm * 70);
  for (let i = 0; i < drops; i += 1) {
    const x = (pseudo(i + 120) - 0.5) * 26;
    const z = (pseudo(i + 200) - 0.5) * 20;
    const y = 6 - ((pseudo(i + 300) * 9 + time * 7.5) % 9.5);
    glow.push(); glow.move(x, y, z); glow.rotZ(0.16); glow.box(0.016, 0.42, 0.016, hexRgb('#aef4ff'), 0.7); glow.pop();
  }
}

// ------------------------------------------------------------- board overlays
function tileGlow(glow, x, y, ch, color, alpha, inset = 0.03) {
  const [wx, wz] = tileWorld(x, y);
  glow.push(); glow.move(wx, terrainTop(ch) + 0.025, wz);
  const s = 0.5 - inset;
  glow.quad([-s, 0, s], [s, 0, s], [s, 0, -s], [-s, 0, -s], color, alpha);
  glow.pop();
}
function tileFrame(glow, x, y, ch, color, alpha, inset = 0.02, wdt = 0.055) {
  const [wx, wz] = tileWorld(x, y);
  const s = 0.5 - inset;
  for (const [dx, dz, w, d] of [[0, -s, s * 2, wdt], [0, s, s * 2, wdt], [-s, 0, wdt, s * 2], [s, 0, wdt, s * 2]]) {
    glow.push(); glow.move(wx + dx, terrainTop(ch) + 0.035, wz + dz);
    glow.quad([-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, 0, -d / 2], [-w / 2, 0, -d / 2], color, alpha);
    glow.pop();
  }
}

function buildOverlays(b, glow, G, camPos) {
  const B = G.battle;
  const time = G.time;
  const selected = B.units.find((u) => u.id === G.selectedId && u.hp > 0) || null;
  const pulse = 0.5 + Math.sin(time * 5) * 0.16;

  if (G.threat) {
    for (const t of threatTiles(B).values()) {
      const ch = tileAt(B, t.x, t.y);
      tileGlow(glow, t.x, t.y, ch, hexRgb('#ff2d78'), 0.30, 0.06);
      // Diagonal hatching: threat reads even where fills overlap ranges.
      const [wx, wz] = tileWorld(t.x, t.y);
      for (const off of [-0.24, 0, 0.24]) {
        glow.push(); glow.move(wx + off, terrainTop(ch) + 0.045, wz - off); glow.rotY(Math.PI / 4);
        glow.quad([-0.3, 0, 0.035], [0.3, 0, 0.035], [0.3, 0, -0.035], [-0.3, 0, -0.035], hexRgb('#ff2d78'), 0.55);
        glow.pop();
      }
    }
  }
  if (G.mode === 'strike' && G.hover) {
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const x = G.hover.x + dx, y = G.hover.y + dy;
      if (x >= 0 && y >= 0 && x < COLS && y < ROWS) {
        tileGlow(glow, x, y, tileAt(B, x, y), GOLD, 0.55, 0.015);
        tileFrame(glow, x, y, tileAt(B, x, y), hexRgb('#ffe45e'), 0.95);
      }
    }
  }
  if (G.mode === 'ability' && selected && selected.ability && selected.ability.kind === 'tile' && G.hover) {
    const r = selected.cls === 'stormcaller' ? 1 : 0;
    for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
      const x = G.hover.x + dx, y = G.hover.y + dy;
      if (x >= 0 && y >= 0 && x < COLS && y < ROWS) tileGlow(glow, x, y, tileAt(B, x, y), hexRgb('#a855f7'), 0.5, 0.015);
    }
  }

  let reach = null;
  if (selected && B.phase === 'player' && !selected.acted) {
    if (!selected.moved) {
      reach = reachableTiles(B, selected);
      for (const node of reach.values()) {
        if (node.x === selected.x && node.y === selected.y) continue;
        const ch = tileAt(B, node.x, node.y);
        tileGlow(glow, node.x, node.y, ch, hexRgb('#1e6bff'), 0.66 + pulse * 0.2, 0.015);
        tileFrame(glow, node.x, node.y, ch, hexRgb('#ffffff'), 0.95, 0.02, 0.045);
        const [wx, wz] = tileWorld(node.x, node.y);
        glow.push(); glow.move(wx, terrainTop(ch) + 0.04, wz); glow.disc(0.07, hexRgb('#ffffff'), 0.95, 12); glow.pop();
      }
    }
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const d = manhattan(selected.x, selected.y, x, y);
        if (d >= selected.rngMin && d <= selected.rngMax) {
          const ch = tileAt(B, x, y);
          tileGlow(glow, x, y, ch, hexRgb('#ff1744'), 0.42 + pulse * 0.16, 0.05);
          tileFrame(glow, x, y, ch, hexRgb('#ff1744'), 0.95, 0.045, 0.07);
        }
      }
    }
    // Path chevrons to the hovered reachable tile.
    if (reach && G.hover && reach.has(`${G.hover.x},${G.hover.y}`) &&
        !(G.hover.x === selected.x && G.hover.y === selected.y)) {
      const path = [];
      let node = reach.get(`${G.hover.x},${G.hover.y}`);
      while (node) { path.unshift(node); node = node.from ? reach.get(node.from) : null; }
      for (let i = 1; i < path.length; i += 1) {
        const [ax, az] = tileWorld(path[i - 1].x, path[i - 1].y);
        const [bx2, bz] = tileWorld(path[i].x, path[i].y);
        const ay = terrainTop(tileAt(B, path[i - 1].x, path[i - 1].y)) + 0.09;
        const by = terrainTop(tileAt(B, path[i].x, path[i].y)) + 0.09;
        glow.ribbon([[ax, ay, az], [bx2, by, bz]], 0.075, hexRgb('#ffffff'), 0.95, camPos);
        const ang = Math.atan2(bx2 - ax, bz - az);
        glow.push(); glow.move(bx2, by, bz); glow.rotY(ang); glow.rotX(Math.PI / 2);
        glow.cone(0.13, 0.3, GOLD, 4, 0.95); glow.pop();
      }
    }
  }

  // Cursor frame.
  const cursor = G.hover || G.cursor;
  if (cursor) {
    tileFrame(glow, cursor.x, cursor.y, tileAt(B, cursor.x, cursor.y), hexRgb('#ffffff'), 0.95, 0.01, 0.05);
  }

  // Signature: copper conduits run from every storm rod to its four
  // neighbouring tiles — the deck is visibly wired, rods feed the charge.
  const rodTiles = [];
  for (let y = 0; y < ROWS; y += 1) for (let x = 0; x < COLS; x += 1) {
    if (tileAt(B, x, y) !== 'R') continue;
    rodTiles.push([x, y]);
    const [wx, wz] = tileWorld(x, y);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx; const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const [ex, ez] = tileWorld(nx, ny);
      const ey = terrainTop(tileAt(B, nx, ny)) + 0.05;
      glow.ribbon([[wx, 0.32, wz], [(wx + ex) / 2, 0.1, (wz + ez) / 2], [ex, ey, ez]],
        0.035, hexRgb('#c98a3d'), 0.55, camPos);
      glow.push(); glow.move(ex, ey, ez); glow.disc(0.06, hexRgb('#e8a84d'), 0.7, 10); glow.pop();
    }
  }
  // Charged strike preview: a faint branching arc from the nearest rod
  // to the forecast target — where the lightning will route.
  const fcUnit = B.units.find((u) => u.id === G.forecastId && u.hp > 0) || null;
  if (B.charge >= 100 && fcUnit && rodTiles.length && B.phase === 'player') {
    let best = rodTiles[0]; let bestD = 1e9;
    for (const [rx, ry] of rodTiles) {
      const d = Math.abs(rx - fcUnit.x) + Math.abs(ry - fcUnit.y);
      if (d < bestD) { bestD = d; best = [rx, ry]; }
    }
    const [ax, az] = tileWorld(best[0], best[1]);
    const [bx2, bz] = tileWorld(fcUnit.px, fcUnit.py);
    const mid = [(ax + bx2) / 2 + 0.3, 1.9, (az + bz) / 2 - 0.2];
    glow.ribbon([[ax, 1.1, az], mid, [bx2, 1.15, bz]], 0.032, hexRgb('#ffd60a'), 0.42, camPos);
    glow.ribbon([mid, [mid[0] + 0.55, 1.25, mid[2] + 0.4]], 0.03, hexRgb('#ffd60a'), 0.35, camPos);
  }

  // Units: aura ring, blob shadow, figure, selection pillar.
  const sorted = B.units.filter((u) => u.hp > 0).slice().sort((a, c) => a.py - c.py);
  for (const unit of sorted) {
    const [wx, wz] = tileWorld(unit.px, unit.py);
    const baseY = unitBaseY(G, unit);
    const isSel = G.selectedId === unit.id || G.actingId === unit.id;
    const dim = unit.side === 'ally' && unit.acted && B.phase === 'player';
    // Blob shadow + coloured aura ring.
    glow.push(); glow.move(wx + 0.05, baseY + 0.02, wz + 0.05); glow.disc(0.36, hexRgb('#02182b'), 0.5, 20); glow.pop();
    const auraPulse = 1 + Math.sin(time * 4.4 + unit.id * 1.3) * 0.07;
    glow.push(); glow.move(wx, baseY + 0.03, wz);
    glow.ring(0.30 * auraPulse, 0.44 * auraPulse, unit.side === 'ally' ? hexRgb('#00e5ff') : hexRgb('#ff0077'), dim ? 0.25 : 0.4, 28);
    glow.pop();
    glow.push(); glow.move(wx, baseY + 0.04, wz);
    glow.ring(0.32 * auraPulse, 0.42 * auraPulse, unit.side === 'ally' ? hexRgb('#00e1eb') : hexRgb('#ff1e73'), dim ? 0.4 : 0.98, 28);
    glow.pop();
    if (isSel) {
      glow.push(); glow.move(wx, baseY + 0.045, wz);
      glow.ring(0.44, 0.52, GOLD, 0.95, 32, Math.PI * 1.5, -time * 2.2); glow.pop();
      // Light pillar.
      glow.push(); glow.move(wx, baseY + 1.05, wz);
      glow.cyl(0.19, 2.1, hexRgb('#ffe26e'), 14, 0.09, 0.16); glow.pop();
      for (let i = 0; i < 6; i += 1) {
        const my = baseY + 0.15 + ((time * 0.9 + i * 0.37) % 1.9);
        glow.push(); glow.move(wx + Math.sin(time * 3 + i * 2.2) * 0.16, my, wz);
        glow.sphere(0.035, hexRgb('#fff3b0'), 7, 5, 0.95); glow.pop();
      }
    }
    b.push();
    b.move(wx, baseY + 0.03, wz);
    b.rotY(CAM.azimuth + (unit.side === 'ally' ? -0.16 : 0.16));
    if (dim) b.scale(0.96, 0.92, 0.96);
    buildUnit(b, unit, time);
    b.pop();
    // Lethal marker: spinning skull-gem over killable foes (label is 2D).
    if (selected && unit.side === 'enemy' && B.phase === 'player' && !selected.acted) {
      const d = manhattan(selected.x, selected.y, unit.x, unit.y);
      if (d >= selected.rngMin && d <= selected.rngMax) {
        const fc = forecast(B, selected, unit);
        if (fc.lethal || fc.critLethal) {
          glow.push(); glow.move(wx, baseY + 1.42 + Math.sin(time * 6) * 0.05, wz);
          glow.rotY(time * 3); glow.octa(0.13, hexRgb('#e8002d'), 0.96); glow.pop();
        }
      }
    }
  }
}

// ------------------------------------------------------------- effects
const pixelToTile = (px, py) => [(px - BOARD_X) / TILE - 0.5, (py - BOARD_Y) / TILE - 0.5];

function boltPoints(x2, y2, seed, topY = 7.5) {
  const pts = [];
  const segs = 8;
  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const jitter = (pseudo(seed * 13 + i * 7) - 0.5) * 1.5 * Math.sin(t * Math.PI);
    const jitterZ = (pseudo(seed * 17 + i * 11) - 0.5) * 0.9 * Math.sin(t * Math.PI);
    pts.push([x2 + 1.6 * (1 - t) + jitter, topY * (1 - t) + y2 * t, jitterZ]);
  }
  return pts;
}

function buildEffects(glow, points, G, camPos) {
  const time = G.time;
  // Craters cooling on the deck.
  for (const crater of G.craters || []) {
    const age = time - crater.at;
    if (age > 6) continue;
    const heat = Math.max(0, 1 - age / 6);
    const [wx, wz] = tileWorld(crater.x, crater.y);
    const top = terrainTop(tileAt(G.battle, crater.x, crater.y));
    glow.push(); glow.move(wx, top + 0.04, wz);
    glow.disc(0.46, hexRgb('#ff9100'), 0.35 + heat * 0.6, 22); glow.pop();
    glow.push(); glow.move(wx, top + 0.05, wz);
    glow.disc(0.26, hexRgb('#fff6b4'), heat * 0.95, 18); glow.pop();
    for (let i = 0; i < 5; i += 1) {
      const rise = ((time * 0.55 + i * 0.37 + crater.x * 0.11) % 1) * 1.1;
      points.push({
        p: [wx + Math.sin(time * 2.4 + i * 2.1) * 0.34, top + 0.1 + rise, wz + Math.cos(time * 2 + i) * 0.2],
        c: hexRgb('#ffca28'), a: heat * (1 - rise / 1.1), s: 2.6,
      });
    }
  }
  // Lightning bolts (from G.bolts, staged in 2D pixel space).
  for (const bolt of G.bolts) {
    const age = time - bolt.at;
    if (age > 0.45) continue;
    const [tx, ty] = pixelToTile(bolt.x2, bolt.y2);
    const [wx, wz] = tileWorld(tx, ty);
    const top = terrainTop(tileAt(G.battle, Math.round(tx), Math.round(ty)));
    const pts = boltPoints(wx, top + 0.1, bolt.seed + Math.floor(age * 24));
    for (const p of pts) p[2] += wz;
    const w = (bolt.width || 5) * 0.03;
    glow.ribbon(pts, w * 3.2, hexRgb('#ffbe00'), 0.4, camPos);
    glow.ribbon(pts, w * 1.7, hexRgb('#ffd60a'), 0.9, camPos);
    glow.ribbon(pts, w * 0.8, hexRgb('#ffffff'), 1, camPos);
    // Branches forking off the main channel.
    for (let i = 1; i < pts.length - 1; i += 1) {
      const [bx, by, bz] = pts[i];
      const dir = pseudo(bolt.seed * 29 + i * 3) > 0.5 ? 1 : -1;
      const len = 0.6 + pseudo(bolt.seed + i * 11) * 0.9;
      glow.ribbon([[bx, by, bz], [bx + dir * len * 0.5, by - len * 0.35, bz + 0.2],
        [bx + dir * len, by - len * 0.8, bz + 0.3]], w * 0.7, hexRgb('#ffd60a'), 0.8, camPos);
    }
    // Impact flash.
    const a = 1 - age / 0.45;
    glow.push(); glow.move(wx, top + 0.16, wz); glow.sphere(0.26 * a + 0.07, hexRgb('#fff8be'), 12, 8, 0.5 * a); glow.pop();
    const rr2 = 0.25 + (1 - a) * 1.5;
    glow.push(); glow.move(wx, top + 0.07, wz);
    glow.ring(rr2 * 0.8, rr2, hexRgb('#ffd60a'), a * 0.95, 36); glow.pop();
    for (let i = 0; i < 14; i += 1) {
      const ang = pseudo(bolt.seed * 7 + i * 19) * Math.PI * 2;
      const dist = (1 - a) * (0.5 + pseudo(i * 23 + bolt.seed) * 1.1);
      points.push({
        p: [wx + Math.cos(ang) * dist, top + 0.15 + Math.sin((1 - a) * Math.PI) * (0.5 + pseudo(i * 31) * 0.9), wz + Math.sin(ang) * dist],
        c: i % 3 ? hexRgb('#ffd60a') : hexRgb('#ffffff'), a, s: 3.4,
      });
    }
  }
  // Storm-rod crackle arcs.
  const frame = Math.floor(time * 9);
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (tileAt(G.battle, x, y) !== 'R') continue;
      const [wx, wz] = tileWorld(x, y);
      for (let i = 0; i < 4; i += 1) {
        const ang = pseudo(frame * 3 + x * 17 + i * 31) * Math.PI * 2;
        const reach = pseudo(frame + x * 7 + i * 13) > 0.55 ? 1.05 : 0.5;
        const ex = wx + Math.cos(ang) * reach;
        const ez = wz + Math.sin(ang) * reach;
        const ey = 1.1 + Math.sin(ang * 2) * 0.3;
        glow.ribbon([[wx, 1.1, wz],
          [(wx + ex) / 2 + (pseudo(frame + i) - 0.5) * 0.3, (1.1 + ey) / 2 + 0.14, (wz + ez) / 2],
          [ex, ey, ez]], 0.038, hexRgb('#ffe45e'), 1, camPos);
      }
    }
  }
  // Shockwave rings lying on the deck.
  for (const ring of G.rings || []) {
    const age = time - ring.at;
    if (age > ring.life) continue;
    const t = age / ring.life;
    const [tx, ty] = pixelToTile(ring.x, ring.y);
    const [wx, wz] = tileWorld(tx, ty);
    const r = 0.2 + t * (ring.maxR / TILE);
    glow.push(); glow.move(wx, 0.09, wz);
    glow.ring(r * 0.86, r, hexRgb(ring.color), (1 - t) * 0.9, 36); glow.pop();
    glow.push(); glow.move(wx, 0.1, wz);
    glow.ring(r * 0.62, r * 0.72, hexRgb('#ffffff'), (1 - t) * 0.8, 36); glow.pop();
  }
  // Particles (2D pixel physics lifted into the world).
  for (const p of G.particles) {
    const age = time - p.at;
    if (age > p.life) continue;
    const px = p.x + p.vx * age;
    const py = p.y + p.vy * age + 160 * age * age;
    const [tx, ty] = pixelToTile(px, py);
    const [wx, wz] = tileWorld(tx, ty);
    const lift = Math.max(0.06, (p.y - py) / TILE * 0.55 + 0.35);
    points.push({
      p: [wx, lift, wz], c: hexRgb(p.color.length === 7 ? p.color : '#ffffff'),
      a: 1 - age / p.life, s: p.r * 0.85,
    });
  }
  // Distant lightning in the sky, phase-locked like the 2D version.
  const cycle = Math.floor(time / 2.7);
  const phase = time - cycle * 2.7;
  if (phase < 0.34) {
    const lx = -16 + pseudo(cycle * 3 + 1) * 32;
    const pts = boltPoints(lx, -2.5, cycle * 7 + 3, 15);
    for (const p of pts) p[2] -= 17;
    glow.ribbon(pts, 0.15, hexRgb('#ffd60a'), 0.9, camPos);
    glow.ribbon(pts, 0.04, hexRgb('#ffffff'), 0.95, camPos);
  }
}

// ------------------------------------------------------------- renderer
export class Board3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ok = false;
    this.mvp = null;
    this.camPos = [0, 13, 12];
    this.offset = CAM.offset;
    try {
      const gl = canvas.getContext('webgl', { antialias: true, alpha: false }) ||
        canvas.getContext('experimental-webgl');
      if (!gl) return;
      this.gl = gl;
      this.progLit = program(gl, VERT, FRAG_LIT);
      this.progFlat = program(gl, VERT, FRAG_FLAT);
      this.progSky = program(gl, SKY_VERT, SKY_FRAG);
      this.progPoint = program(gl, POINT_VERT, POINT_FRAG);
      this.buf = gl.createBuffer();
      this.skyBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      this.ok = true;
    } catch (err) {
      this.ok = false;
      this.error = String(err);
    }
  }

  camera(G) {
    // Slow sway in live play; frozen shot scenes pin time, so this is still.
    // Classic isometric: azimuth 45 degrees, elevation 33 degrees, no roll,
    // long lens (near-ortho); slab walls visible under the deck.
    const sway = G.shotMode ? 0 : Math.sin(G.time * 0.22) * 0.35;
    const shakeX = G.shake > 0 ? (pseudo(Math.floor(G.time * 60)) - 0.5) * G.shake * 0.012 : 0;
    const shakeY = G.shake > 0 ? (pseudo(Math.floor(G.time * 60) + 9) - 0.5) * G.shake * 0.01 : 0;
    const horiz = CAM.distance * Math.cos(CAM.elevation);
    const eye = [
      horiz * Math.sin(CAM.azimuth) + Math.cos(CAM.azimuth) * sway + shakeX,
      CAM.distance * Math.sin(CAM.elevation) + shakeY,
      horiz * Math.cos(CAM.azimuth) - Math.sin(CAM.azimuth) * sway,
    ];
    const center = [0, -0.3, 0];
    // Rolled view basis, stored so pick() inverts exactly what is drawn.
    const z = norm3(sub3(eye, center));
    const x0 = norm3(cross3([0, 1, 0], z));
    const y0 = cross3(z, x0);
    const cr = Math.cos(CAM.roll);
    const sr = Math.sin(CAM.roll);
    this.viewRight = x0.map((v, i) => v * cr + y0[i] * sr);
    this.viewUp = y0.map((v, i) => v * cr - x0[i] * sr);
    const proj = perspective(CAM.fovy, VIEW_W / VIEW_H, 0.1, 120);
    const view = lookAt(eye, center, this.viewUp);
    this.camPos = eye;
    this.eye = eye;
    this.center = center;
    this.fovy = CAM.fovy;
    this.mvp = mul4(proj, view);
    return this.mvp;
  }

  upload(batch) {
    const gl = this.gl;
    const n = batch.pos.length / 3;
    const data = new Float32Array(n * 10);
    for (let i = 0; i < n; i += 1) {
      data.set(batch.pos.slice(i * 3, i * 3 + 3), i * 10);
      data.set(batch.norm.slice(i * 3, i * 3 + 3), i * 10 + 3);
      data.set(batch.col.slice(i * 4, i * 4 + 4), i * 10 + 6);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    return n;
  }

  drawBatch(prog, batch, G) {
    const gl = this.gl;
    if (!batch.pos.length) return;
    const n = this.upload(batch);
    gl.useProgram(prog.p);
    const L = prog.locs;
    gl.uniformMatrix4fv(L.uMVP, false, this.mvp);
    gl.uniform2f(L.uOffset, this.offset[0], this.offset[1]);
    if (L.uSunDir) gl.uniform3f(L.uSunDir, 0.55, 0.85, 0.45);
    if (L.uFlash) gl.uniform1f(L.uFlash, Math.min(0.7, G.flash || 0));
    const stride = 40;
    gl.enableVertexAttribArray(L.aPos);
    gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(L.aNorm);
    gl.vertexAttribPointer(L.aNorm, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(L.aColor);
    gl.vertexAttribPointer(L.aColor, 4, gl.FLOAT, false, stride, 24);
    gl.drawArrays(gl.TRIANGLES, 0, n);
    gl.disableVertexAttribArray(L.aPos);
    gl.disableVertexAttribArray(L.aNorm);
    gl.disableVertexAttribArray(L.aColor);
  }

  drawPoints(points) {
    const gl = this.gl;
    if (!points.length) return;
    const data = new Float32Array(points.length * 8);
    points.forEach((pt, i) => {
      data.set(pt.p, i * 8);
      data.set([pt.c[0], pt.c[1], pt.c[2], pt.a], i * 8 + 3);
      data[i * 8 + 7] = pt.s;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    const prog = this.progPoint;
    gl.useProgram(prog.p);
    const L = prog.locs;
    gl.uniformMatrix4fv(L.uMVP, false, this.mvp);
    gl.uniform2f(L.uOffset, this.offset[0], this.offset[1]);
    gl.enableVertexAttribArray(L.aPos);
    gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(L.aColor);
    gl.vertexAttribPointer(L.aColor, 4, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(L.aSize);
    gl.vertexAttribPointer(L.aSize, 1, gl.FLOAT, false, 32, 28);
    gl.drawArrays(gl.POINTS, 0, points.length);
    gl.disableVertexAttribArray(L.aPos);
    gl.disableVertexAttribArray(L.aColor);
    gl.disableVertexAttribArray(L.aSize);
  }

  draw(G) {
    if (!this.ok || !G.battle) return false;
    const gl = this.gl;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.round(VIEW_W * dpr);
    const h = Math.round(VIEW_H * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    this.camera(G);
    // Sky gradient + sun.
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.progSky.p);
    gl.uniform1f(this.progSky.locs.uTime, G.time);
    gl.uniform1f(this.progSky.locs.uFlash, Math.min(0.8, G.flash || 0));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.enableVertexAttribArray(this.progSky.locs.aPos);
    gl.vertexAttribPointer(this.progSky.locs.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(this.progSky.locs.aPos);
    // Opaque lit geometry.
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const solid = new Batch();
    const glow = new Batch();
    const points = [];
    buildScenery(solid, glow, G);
    buildDeck(solid, glow, G);
    buildOverlays(solid, glow, G, this.camPos);
    buildEffects(glow, points, G, this.camPos);
    this.drawBatch(this.progLit, solid, G);
    // Transparent glow pass (ranges, auras, bolts, pillar): depth-test on,
    // depth-write off, normal alpha — bolts read additive over bright sky.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.drawBatch(this.progFlat, glow, G);
    this.drawPoints(points);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    return true;
  }

  // World point -> stage pixels (1280x720 space) for 2D overlay labels.
  project(world) {
    if (!this.mvp) return [0, 0];
    const m = this.mvp;
    const [x, y, z] = world;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    const ndcX = cx / cw + this.offset[0];
    const ndcY = cy / cw + this.offset[1];
    return [(ndcX + 1) / 2 * VIEW_W, (1 - ndcY) / 2 * VIEW_H];
  }

  // Screen point above a unit/tile: tile coords (fractional ok) + height.
  projectTile(tx, ty, height = 0) {
    const [wx, wz] = tileWorld(tx, ty);
    return this.project([wx, height, wz]);
  }

  // Stage pixels -> board tile via ray/deck-plane intersection.
  pick(point) {
    if (!this.eye) return null;
    const ndcX = (point.x / VIEW_W) * 2 - 1 - this.offset[0];
    const ndcY = 1 - (point.y / VIEW_H) * 2 - this.offset[1];
    const fwd = norm3(sub3(this.center, this.eye));
    const right = this.viewRight || norm3(cross3(fwd, [0, 1, 0]));
    const up = this.viewUp || cross3(right, fwd);
    const tanV = Math.tan(this.fovy / 2);
    const tanH = tanV * (VIEW_W / VIEW_H);
    const ray = norm3([
      fwd[0] + right[0] * ndcX * tanH + up[0] * ndcY * tanV,
      fwd[1] + right[1] * ndcX * tanH + up[1] * ndcY * tanV,
      fwd[2] + right[2] * ndcX * tanH + up[2] * ndcY * tanV,
    ]);
    if (Math.abs(ray[1]) < 1e-5) return null;
    const t = (0.02 - this.eye[1]) / ray[1];
    if (t < 0) return null;
    const wx = this.eye[0] + ray[0] * t;
    const wz = this.eye[2] + ray[2] * t;
    const x = Math.floor(wx + COLS / 2);
    const y = Math.floor(wz + ROWS / 2);
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
    return { x, y };
  }
}

