// Every sound is synthesised, so there are no audio files to load or license.
import type { PowerId } from './sim/data';
import type { GameEvent } from './sim/types';

let ctx: AudioContext | null = null;
let out: GainNode;
let noise: AudioBuffer;
let crowd: GainNode;
let muted = localStorage.getItem('hc-mute') === '1';
let tries = 0;
const LOUD = 0.9, MURMUR = 0.05;

/** iPhones silence web sounds along with the ringer unless the page asks to play like a music app. */
function session() {
  const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (s) s.type = muted ? 'ambient' : 'playback'; // ambient leaves the person's music alone
}

/** Must be called from a finished tap or a key press; phones block audio until then. */
export function unlockAudio() {
  if (muted) return;
  if (ctx?.state === 'running') { tries = 0; return; }
  // After a phone call a context can stay stuck, so give up on it and start a new one.
  if (ctx && ++tries > 3) { void ctx.close().catch(() => {}); ctx = null; }
  if (!ctx) { tries = 0; build(); }
  void ctx!.resume().catch(() => {});
}

let inGame = false;
function build() {
  session();
  ctx = new AudioContext();
  out = ctx.createGain();
  out.gain.value = LOUD;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.12;
  out.connect(comp).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // The crowd: noise shaped like many voices saying "ah", swelling slowly so it doesn't sound like static.
  crowd = ctx.createGain();
  crowd.gain.value = inGame ? MURMUR : 0;
  crowd.connect(out);
  [[480, 1, 0.23], [900, 0.8, 0.37], [1900, 0.3, 0.61]].forEach(([freq, vol, wobble], i) => {
    const src = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain(), lfo = ctx!.createOscillator(), depth = ctx!.createGain();
    src.buffer = noise; src.loop = true; src.playbackRate.value = 0.8 + i * 0.13;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 2.2;
    g.gain.value = vol; lfo.frequency.value = wobble; depth.gain.value = vol * 0.35;
    lfo.connect(depth).connect(g.gain);
    src.connect(f).connect(g).connect(crowd);
    src.start(); lfo.start();
  });
}
export const isMuted = () => muted;
/** Call from a tap. Turning sound on answers with a sound, so you know it works. */
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem('hc-mute', m ? '1' : '0');
  session();
  if (m) { void ctx?.close().catch(() => {}); ctx = null; return; }
  unlockAudio();
  playEvent({ k: 'power' });
}
export function setCrowd(on: boolean) {
  inGame = on;
  if (ctx) crowd.gain.setTargetAtTime(on ? MURMUR : 0, ctx.currentTime, 0.4);
}
/** Give the speaker back while the game is in the background. */
export function sleepAudio() { if (ctx?.state === 'running') void ctx.suspend().catch(() => {}); }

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
  crowd.gain.setTargetAtTime(MURMUR + v * 0.75, t, 0.07);
  crowd.gain.setTargetAtTime(MURMUR, t + 0.8, 0.6);
  // Scattered claps over the voices.
  for (let i = 0; i < v * 16; i++) hiss(1300 + Math.random() * 1200, 0.035, 0.1 + Math.random() * 0.12, 'bandpass', 1100, 0.1 + Math.random() * 1.1);
}
/** Many voices sliding together: up for "ooh!", down for "aww". */
function voices(from: number, to: number, dur: number, loud: number, delay = 0) {
  if (!ctx) return;
  const vol = loud * 0.24, t = ctx.currentTime + delay, f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 1.1;
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  f.connect(g).connect(out);
  for (let i = 0; i < 7; i++) {
    const o = ctx.createOscillator(), k = 0.88 + i * 0.045 + Math.random() * 0.03;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(from * k, t);
    o.frequency.exponentialRampToValueAtTime(to * k, t + dur * 0.7);
    o.connect(f); o.start(t); o.stop(t + dur + 0.02);
  }
}
const notes = (list: number[], gap: number, dur: number, vol: number, type: OscillatorType = 'square') => list.forEach((f, i) => tone(f, f, dur, vol, type, i * gap));
/** Rubber on wood. Phone speakers can't play the low thud, so the knock above it carries the sound. */
function thump(v: number) {
  v *= 1.4;
  tone(150, 62, 0.12, 0.5 * v);
  tone(430, 190, 0.075, 0.42 * v, 'triangle');
  hiss(1500, 0.025, 0.3 * v, 'bandpass', 700);
}
function squeak() {
  const f = 1700 + Math.random() * 500;
  tone(f, f * 1.45, 0.07, 0.2, 'triangle');
  tone(f * 1.3, f * 1.05, 0.06, 0.16, 'triangle', 0.075);
}
function clang(vol: number) { for (const [f, d] of [[523, 0.5], [789, 0.42], [1247, 0.34], [2093, 0.2]]) tone(f, f * 0.985, d, vol * (400 / (f + 200)), 'triangle'); }

/** A stadium air horn. */
function horn(delay: number, dur: number) { for (const f of [466, 587, 698]) for (const k of [1, 1.008]) tone(f * k, f * k * 0.985, dur, 0.11, 'sawtooth', delay); }
/** The backboard: one crack, then glass raining on the court for a while. */
function shatter() {
  hiss(3000, 0.12, 1, 'highpass', 1200);
  tone(300, 60, 0.5, 0.7, 'triangle');
  for (let i = 0; i < 46; i++) {
    const at = 0.02 + Math.random() ** 1.6 * 2, f = 2200 + Math.random() * 4200;
    tone(f, f * 0.96, 0.05 + Math.random() * 0.12, 0.13 * (1 - at / 2.6), 'triangle', at);
  }
  hiss(5200, 1.5, 0.45, 'highpass', 2600, 0.08);
  voices(230, 520, 2, 1.2, 0.5);
  for (const d of [1.1, 1.32, 1.54]) horn(d, d > 1.5 ? 1 : 0.15);
}

export const click = () => tone(620, 930, 0.06, 0.22, 'triangle');
/** The last seconds of the game or the shot clock. */
export const tick = (last: boolean) => tone(last ? 1320 : 990, last ? 1320 : 990, 0.07, 0.2, 'square');
export function finish(won: boolean) {
  if (won) { notes([523, 659, 784, 1047], 0.11, 0.22, 0.17); tone(1319, 1319, 0.6, 0.17, 'square', 0.44); cheer(1.3); }
  else { notes([494, 440, 392], 0.17, 0.25, 0.14, 'triangle'); voices(330, 230, 1, 0.5); }
}

const POWER_SOUND: Record<PowerId, () => void> = {
  bolt: () => { hiss(5000, 0.35, 0.5, 'highpass', 900); tone(1600, 180, 0.3, 0.2, 'sawtooth'); },
  moon: () => { tone(260, 1050, 0.45, 0.3, 'triangle'); tone(390, 1560, 0.45, 0.16, 'triangle', 0.08); },
  magnet: () => { for (let i = 0; i < 4; i++) tone(330 + i * 60, 520 + i * 60, 0.1, 0.18, 'sawtooth', i * 0.09); },
  giant: () => { for (let i = 0; i < 3; i++) { tone(260 - i * 30, 120, 0.2, 0.45, 'sawtooth', i * 0.16); hiss(500, 0.12, 0.35, 'bandpass', 250, i * 0.16); } },
  freeze: () => {}, // has its own event
  gold: () => notes([1047, 1319, 1568, 2093, 2637], 0.05, 0.3, 0.14, 'triangle'),
  bigball: () => { tone(180, 620, 0.35, 0.35, 'triangle'); tone(620, 420, 0.15, 0.25, 'triangle', 0.35); },
};

export function playEvent(e: GameEvent) {
  switch (e.k) {
    case 'bounce': thump(e.n ?? 1); break;
    case 'rim': clang(0.5); thump(0.4); break;
    case 'jump': squeak(); hiss(500, 0.14, 0.2, 'bandpass', 1500); break;
    case 'shoot': hiss(900, 0.16, 0.5, 'bandpass', 2400); break;
    case 'fake': squeak(); hiss(1400, 0.1, 0.3, 'bandpass', 700); break;
    case 'bit': voices(260, 420, 0.7, 0.9); notes([880, 660], 0.08, 0.1, 0.16); break;
    case 'shatter': shatter(); break;
    case 'move': squeak(); hiss(700, 0.16, 0.3, 'bandpass', 2200); break;
    case 'ankles': tone(900, 260, 0.4, 0.2, 'square'); voices(260, 440, 1, 0.8); cheer(0.7); break;
    case 'takeoff': squeak(); hiss(400, 0.6, 0.5, 'bandpass', 3000); break;
    case 'pass': hiss(1200, 0.1, 0.25); break;
    case 'perfect': notes([1320, 1760], 0.06, 0.16, 0.16, 'triangle'); break;
    case 'score':
      // The net: a snap, then the rustle.
      hiss(2600, 0.09, 0.6, 'bandpass', 5200); hiss(4800, 0.28, 0.45, 'bandpass', 2300, 0.06);
      if (e.s === 'dunk') { tone(120, 32, 0.6, 0.9); tone(300, 90, 0.25, 0.6, 'triangle'); hiss(900, 0.3, 0.8, 'lowpass', 120); clang(1); }
      if (e.s === 'three') notes([784, 988, 1175], 0.07, 0.14, 0.13);
      if (e.big) { voices(240, 470, 1.3, 1, 0.12); for (const d of [0.5, 0.72, 0.94]) horn(d, d > 0.9 ? 0.6 : 0.15); }
      cheer(e.s === 'two' ? 0.5 : e.big ? 1.5 : 1);
      break;
    case 'block': tone(420, 110, 0.18, 0.7, 'triangle'); hiss(1500, 0.12, 0.6); voices(280, 420, 0.7, 0.6); cheer(0.5); break;
    case 'steal': hiss(1800, 0.05, 0.5); tone(620, 930, 0.1, 0.2, 'square'); tone(930, 1240, 0.1, 0.18, 'square', 0.09); cheer(0.25); break;
    case 'shove': tone(320, 80, 0.2, 0.7, 'triangle'); hiss(700, 0.14, 0.7); voices(330, 250, 0.6, 0.4); break;
    case 'spawn': notes([660, 880, 1100], 0.07, 0.12, 0.16, 'triangle'); break;
    case 'power': notes([440, 660, 880, 1320], 0.055, 0.18, 0.14); if (e.s) POWER_SOUND[e.s as PowerId]?.(); break;
    case 'freeze': hiss(6000, 0.5, 0.4, 'highpass', 2500); notes([2637, 2217, 1760, 1397], 0.06, 0.3, 0.13, 'triangle'); break;
    case 'fire': hiss(300, 1, 0.8, 'bandpass', 2200); notes([330, 440, 554, 659], 0.07, 0.45, 0.14, 'sawtooth'); cheer(1.2); break;
    case 'warm': tone(330, 660, 0.3, 0.16, 'sawtooth'); break;
    case 'cold': tone(520, 240, 0.35, 0.14, 'triangle'); hiss(3500, 0.4, 0.2, 'highpass', 1200); break;
    case 'whistle': case 'go': for (const d of [0, 0.13]) { tone(2350, 2300, d ? 0.26 : 0.09, 0.12, 'square', d); tone(2480, 2440, d ? 0.26 : 0.09, 0.08, 'square', d); } break;
    case 'buzzer': case 'shotclock': case 'overtime': for (const f of [247, 311, 494]) tone(f, f * 0.98, 0.9, 0.24, 'sawtooth'); break;
  }
}
