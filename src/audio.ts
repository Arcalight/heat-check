// Every sound is synthesised, so there are no audio files to load or license.
import type { GameEvent } from './sim/types';

let ctx: AudioContext | null = null;
let out: GainNode;
let noise: AudioBuffer;
let crowd: GainNode;
let muted = localStorage.getItem('hc-mute') === '1';

/** Must be called from a tap; phones block audio until then. */
export function unlockAudio() {
  if (ctx) { if (ctx.state !== 'running') void ctx.resume(); return; }
  ctx = new AudioContext();
  out = ctx.createGain();
  out.gain.value = muted ? 0 : 0.7;
  const comp = ctx.createDynamicsCompressor();
  out.connect(comp).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = noise; src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = 750; f.Q.value = 0.6;
  crowd = ctx.createGain();
  crowd.gain.value = 0;
  src.connect(f).connect(crowd).connect(out);
  src.start();
}
export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem('hc-mute', m ? '1' : '0');
  if (ctx) out.gain.setTargetAtTime(m ? 0 : 0.7, ctx.currentTime, 0.02);
}
export function setCrowd(on: boolean) { if (ctx) crowd.gain.setTargetAtTime(on ? 0.035 : 0, ctx.currentTime, 0.4); }

function tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.02);
}
function hiss(freq: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass', to = freq, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise;
  f.type = type; f.Q.value = 0.9;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
function cheer(v: number) {
  if (!ctx) return;
  const t = ctx.currentTime;
  crowd.gain.cancelScheduledValues(t);
  crowd.gain.setTargetAtTime(0.035 + v * 0.3, t, 0.08);
  crowd.gain.setTargetAtTime(0.035, t + 0.7, 0.7);
}
export const click = () => tone(520, 780, 0.07, 0.15, 'triangle');

export function playEvent(e: GameEvent) {
  switch (e.k) {
    case 'bounce': tone(150, 62, 0.11, 0.5 * (e.n ?? 1)); hiss(900, 0.03, 0.12 * (e.n ?? 1)); break;
    case 'rim': tone(410, 390, 0.35, 0.16, 'square'); tone(1130, 1100, 0.28, 0.07, 'triangle'); break;
    case 'jump': hiss(500, 0.14, 0.13, 'bandpass', 1500); break;
    case 'move': hiss(500, 0.14, 0.13, 'bandpass', 1500); tone(1500, 2100, 0.07, 0.05, 'triangle'); break; // shoe squeak
    case 'ankles': tone(520, 130, 0.35, 0.16, 'square'); cheer(0.9); break;
    case 'takeoff': hiss(300, 0.6, 0.3, 'bandpass', 2600); break;
    case 'pass': hiss(1200, 0.1, 0.15); break;
    case 'perfect': tone(1320, 1330, 0.16, 0.13, 'triangle'); break;
    case 'score':
      hiss(3200, 0.26, 0.35, 'highpass', 1500);
      if (e.s === 'dunk') { tone(120, 32, 0.6, 0.95); hiss(220, 0.35, 0.7, 'lowpass', 60); tone(330, 300, 0.45, 0.16, 'square'); }
      cheer(e.s === 'two' ? 0.5 : 1);
      break;
    case 'block': tone(230, 70, 0.2, 0.6, 'triangle'); hiss(1500, 0.12, 0.4); cheer(0.6); break;
    case 'steal': tone(620, 930, 0.1, 0.18, 'square'); cheer(0.25); break;
    case 'shove': tone(170, 45, 0.22, 0.7); hiss(600, 0.12, 0.45); cheer(0.3); break;
    case 'spawn': [660, 880, 1100].forEach((f, i) => tone(f, f, 0.12, 0.1, 'triangle', i * 0.07)); break;
    case 'power': [440, 660, 880, 1320].forEach((f, i) => tone(f, f * 1.02, 0.18, 0.14, 'square', i * 0.055)); break;
    case 'freeze': hiss(6000, 0.5, 0.3, 'highpass', 2500); tone(1900, 700, 0.5, 0.12, 'triangle'); break;
    case 'fire': hiss(200, 1, 0.55, 'bandpass', 1800); [220, 277, 330, 440].forEach((f, i) => tone(f, f, 0.45, 0.13, 'sawtooth', i * 0.07)); cheer(1.2); break;
    case 'warm': tone(330, 500, 0.25, 0.12, 'sawtooth'); break;
    case 'whistle': case 'go': tone(2350, 2300, 0.22, 0.09, 'square'); break;
    case 'buzzer': case 'shotclock': case 'overtime': tone(196, 190, 0.8, 0.28, 'sawtooth'); tone(247, 240, 0.8, 0.18, 'sawtooth'); break;
  }
}
