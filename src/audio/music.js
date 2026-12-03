// Menu music: an original dark-synth loop generated live (A minor, 96 BPM).
// A look-ahead scheduler queues notes on the audio clock; the arrangement cycles through
// intro -> build -> peak -> breakdown so the menu never sounds like a short loop.
import { context, output, burst } from './engine.js';

const BPM = 96, STEP = 60 / BPM / 4; // one 16th note
const BARS = 32;                     // arrangement length before it loops
const LOOKAHEAD = 0.3, TICK_MS = 25;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// i - VI - iv - V, two bars each:  Am  F  Dm  E
const CHORDS = [
  { root: 45, pad: [57, 60, 64] },
  { root: 41, pad: [53, 57, 60] },
  { root: 38, pad: [57, 62, 65] },
  { root: 40, pad: [56, 59, 64] },
];
const ARP = [0, 2, 1, 2, 3, 2, 1, 2, 0, 2, 1, 2, 3, 4, 2, 1];  // indexes into chord tones (+octave)
const BASS = { 0: 0, 3: 0, 6: 0, 8: 0, 11: 0, 14: 12 };        // step -> semitones above root
const LEAD = [ // a sparse counter-melody in the peak section: [bar in 8-bar cycle, step, midi, length in steps]
  [0, 0, 76, 6], [0, 8, 74, 4], [0, 12, 72, 4], [1, 0, 71, 12],
  [2, 0, 72, 6], [2, 8, 74, 4], [2, 12, 76, 4], [3, 0, 77, 12],
  [4, 0, 77, 6], [4, 8, 76, 4], [4, 12, 74, 4], [5, 0, 72, 8], [5, 8, 74, 8],
  [6, 0, 76, 6], [6, 8, 75, 4], [6, 12, 71, 4], [7, 0, 76, 14],
];

// which parts play in each bar of the 32-bar arrangement
function section(bar) {
  if (bar < 8) return { name: 'intro', bass: bar >= 4, kick: false, hats: bar >= 6, clap: false, lead: false, arpCut: 900 + bar * 180 };
  if (bar < 16) return { name: 'build', bass: true, kick: true, hats: true, clap: false, lead: false, arpCut: 2400 };
  if (bar < 24) return { name: 'peak', bass: true, kick: true, hats: true, clap: true, lead: true, arpCut: 3200 };
  return { name: 'breakdown', bass: bar < 28, kick: false, hats: bar >= 28, clap: false, lead: false, arpCut: 1100 };
}

let ctx, bus, padBus, arpBus, drumBus, timer = null, nextTime = 0, step = 0, level = 0.5, playing = false, stopTimer = null;

function build() {
  if (bus) return;
  ctx = context();
  bus = ctx.createGain(); bus.gain.value = 0; bus.connect(output());
  padBus = ctx.createGain(); padBus.connect(bus); // ducked by the kick ("sidechain" pump)
  drumBus = ctx.createGain(); drumBus.gain.value = 0.9; drumBus.connect(bus);
  arpBus = ctx.createGain(); arpBus.connect(bus);
  // dotted-eighth echo on the arp
  const delay = ctx.createDelay(1); delay.delayTime.value = STEP * 3;
  const fb = ctx.createGain(); fb.gain.value = 0.38;
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2200;
  const wet = ctx.createGain(); wet.gain.value = 0.5;
  arpBus.connect(delay); delay.connect(tone); tone.connect(fb); fb.connect(delay); tone.connect(wet); wet.connect(bus);
}

// ---------------- instruments ----------------
function pad(notes, t, dur) {
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7;
  f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1500, t + dur * 0.6); f.frequency.linearRampToValueAtTime(700, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 1.2); g.gain.setValueAtTime(0.05, t + dur - 1.2); g.gain.linearRampToValueAtTime(0, t + dur + 0.6);
  f.connect(g); g.connect(padBus);
  for (const m of notes) for (const cents of [-8, 7]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = cents;
    o.connect(f); o.start(t); o.stop(t + dur + 0.7);
  }
}
function bass(m, t) {
  const o = ctx.createOscillator(), sub = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.value = mtof(m); sub.type = 'sine'; sub.frequency.value = mtof(m - 12);
  f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(220, t + 0.22);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(f); sub.connect(f); f.connect(g); g.connect(padBus);
  for (const x of [o, sub]) { x.start(t); x.stop(t + 0.32); }
}
function pluck(m, t, cutoff, vol = 0.045, len = 0.2, type = 'square', dest = arpBus) {
  const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = type; o.frequency.value = mtof(m);
  f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.3), t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f); f.connect(g); g.connect(dest); o.start(t); o.stop(t + len + 0.02);
}
function lead(m, t, len) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth'; o2.type = 'triangle'; o.frequency.value = o2.frequency.value = mtof(m); o.detune.value = 6;
  const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = 5; depth.gain.value = 9; // vibrato
  lfo.connect(depth); depth.connect(o.detune); depth.connect(o2.detune);
  f.type = 'lowpass'; f.frequency.value = 1800;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.06); g.gain.setValueAtTime(0.035, t + len * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f); o2.connect(f); f.connect(g); g.connect(arpBus);
  for (const x of [o, o2, lfo]) { x.start(t); x.stop(t + len + 0.05); }
}
function kick(t) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
  o.connect(g); g.connect(drumBus); o.start(t); o.stop(t + 0.36);
  padBus.gain.setValueAtTime(0.35, t); padBus.gain.linearRampToValueAtTime(1, t + 0.28); // pump
}
const at = (t) => Math.max(0, t - ctx.currentTime);
const hat = (t, v) => burst({ at: at(t), dest: drumBus, dur: 0.045, vol: v, type: 'highpass', freq: 7500 });
function clap(t) {
  for (const d of [0, 0.012, 0.026]) burst({ at: at(t) + d, dest: drumBus, dur: 0.14, vol: 0.12, type: 'bandpass', freq: 1400, q: 0.9 });
}

// ---------------- sequencer ----------------
function playStep(s, t) {
  const bar = Math.floor(s / 16) % BARS, i = s % 16, sec = section(bar);
  const chord = CHORDS[Math.floor(bar / 2) % 4];
  if (i === 0 && bar % 2 === 0) pad(chord.pad, t, STEP * 32);
  const tones = [...chord.pad.map((n) => n + 12), chord.pad[0] + 24, chord.pad[1] + 24];
  pluck(tones[ARP[i]], t, sec.arpCut, i % 4 === 0 ? 0.05 : 0.035);
  if (sec.bass && i in BASS) bass(chord.root + BASS[i], t);
  if (sec.kick && i % 4 === 0) kick(t);
  if (sec.hats) { if (i % 4 === 2) hat(t, 0.06); else if (sec.kick && i % 2 === 1) hat(t, 0.018); }
  if (sec.clap && (i === 4 || i === 12)) clap(t);
  if (sec.lead) for (const [b, st, m, len] of LEAD) if (b === bar % 8 && st === i) lead(m, t, len * STEP);
}
function schedule() {
  const now = ctx.currentTime;
  if (nextTime < now - 0.05) nextTime = now + 0.05; // tab was in the background: skip ahead, don't burst-play
  while (nextTime < now + LOOKAHEAD) { playStep(step, nextTime); nextTime += STEP; step++; }
}

export const music = {
  /** fade in (no-op if already playing) */
  play() {
    build();
    clearTimeout(stopTimer);
    if (!playing) {
      playing = true;
      if (!timer) { nextTime = ctx.currentTime + 0.1; timer = setInterval(schedule, TICK_MS); }
    }
    const t = ctx.currentTime;
    bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(level, t + 1.5);
  },
  /** fade out, then stop scheduling to save CPU */
  stop(fade = 0.8) {
    if (!playing) return;
    playing = false;
    const t = ctx.currentTime;
    bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(0, t + fade);
    stopTimer = setTimeout(() => { clearInterval(timer); timer = null; }, fade * 1000 + 400);
  },
  setVolume(v) {
    level = v;
    if (bus && playing) { const t = ctx.currentTime; bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(v, t + 0.2); }
  },
  get playing() { return playing; },
  /** for debugging: current bar and section name */
  get position() { const bar = Math.floor(step / 16) % BARS; return { bar, section: section(bar).name }; },
};
