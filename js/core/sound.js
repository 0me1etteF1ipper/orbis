/**
 * Synthesised sound effects (WebAudio, no files). Respects store setting 'sound'.
 *   import { sfx } from './sound.js';  sfx.correct();
 */
import { setting } from './store.js';

let ctx = null;
function ac() {
  if (!setting('sound')) return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, { start = 0, dur = 0.12, type = 'sine', gain = 0.07, slide = 0 } = {}) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
}

const seq = (notes, step = 0.07, opts = {}) => notes.forEach((f, i) => tone(f, { start: i * step, ...opts }));

export const sfx = {
  correct: () => seq([660, 990], 0.07, { type: 'triangle', dur: 0.13 }),
  wrong: () => tone(196, { dur: 0.22, type: 'sawtooth', gain: 0.035, slide: 0.7 }),
  tick: () => tone(1320, { dur: 0.03, type: 'square', gain: 0.02 }),
  click: () => tone(880, { dur: 0.04, type: 'triangle', gain: 0.03 }),
  combo: (n = 5) => seq(n >= 20 ? [523, 659, 784, 1047, 1319] : n >= 10 ? [523, 659, 784, 1047] : [523, 659, 784], 0.06, { type: 'triangle', dur: 0.12 }),
  reveal: () => seq([440, 330], 0.09, { type: 'sine', dur: 0.16 }),
  finish: () => seq([523, 659, 784, 1047], 0.1, { type: 'triangle', dur: 0.22, gain: 0.08 }),
  levelup: () => seq([392, 523, 659, 784, 1047, 1319], 0.08, { type: 'triangle', dur: 0.25, gain: 0.08 }),
  achievement: () => seq([784, 988, 1175, 1568], 0.08, { type: 'sine', dur: 0.3, gain: 0.07 }),
};
