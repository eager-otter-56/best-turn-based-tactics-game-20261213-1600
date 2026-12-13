// WebAudio synth: every sound is oscillators and filtered noise, no files.
// The context is created lazily on the first user gesture.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, gain = 0.16, freq = 1800, delay = 0) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(freq, t0);
  filter.frequency.exponentialRampToValueAtTime(120, t0 + dur);
  const amp = ac.createGain();
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.08, 880),
  move: () => tone(220, 0.05, 'triangle', 0.05, 180),
  confirm: () => { tone(523, 0.09, 'triangle', 0.1); tone(784, 0.12, 'triangle', 0.1, null, 0.07); },
  hit: () => { noise(0.14, 0.18, 2400); tone(140, 0.12, 'square', 0.07, 70); },
  crit: () => { noise(0.22, 0.24, 3600); tone(880, 0.18, 'sawtooth', 0.08, 220); },
  miss: () => tone(900, 0.14, 'sine', 0.06, 420),
  heal: () => { tone(659, 0.14, 'sine', 0.09); tone(988, 0.2, 'sine', 0.09, null, 0.1); },
  lightning: () => { noise(0.5, 0.3, 5200); tone(1200, 0.4, 'sawtooth', 0.06, 90); noise(0.7, 0.18, 700, 0.08); },
  down: () => tone(320, 0.3, 'triangle', 0.12, 60),
  charge: () => tone(1046, 0.16, 'triangle', 0.09, 1568),
  victory: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.12, null, i * 0.13)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.11, null, i * 0.16)),
  turn: () => tone(440, 0.1, 'triangle', 0.08, 587),
};
