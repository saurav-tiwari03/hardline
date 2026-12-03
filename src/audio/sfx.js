// Every game sound. Weapon indices follow WEAPONS in main.js: 0 rifle, 1 pistol, 2 sniper, 3 shotgun.
import { burst, tone, group, spatial, output } from './engine.js';

const jitter = (v, amt = 0.08) => v * (1 + (Math.random() * 2 - 1) * amt);

// ---------------- building blocks ----------------
/** small metal-on-metal click (mag release, safety, bolt lugs) */
function click(at, dest, pitch = 1, vol = 0.22) {
  burst({ at, dest, dur: 0.035, vol, type: 'bandpass', freq: jitter(4200 * pitch), q: 6 });
  tone({ at, dest, freq: jitter(2600 * pitch), dur: 0.03, vol: vol * 0.25, type: 'triangle' });
}
/** magazine seating or a slide slamming home: sharp clack with a low body */
function clack(at, dest, weight = 1, vol = 0.32) {
  burst({ at, dest, dur: 0.06, vol, type: 'bandpass', freq: jitter(2200 / weight), q: 2.5 });
  burst({ at, dest, dur: 0.09, vol: vol * 0.7, type: 'lowpass', freq: 420 / weight });
  tone({ at, dest, freq: jitter(150 / weight), endFreq: 90 / weight, dur: 0.07, vol: vol * 0.5 });
}
/** metal sliding against metal (mag leaving the well, bolt travel) */
function scrape(at, dest, dur = 0.14, vol = 0.12, freq = 1800) {
  burst({ at, dest, dur, vol, type: 'bandpass', freq: jitter(freq), q: 3, attack: dur * 0.4, sweep: 1.4 });
}
/** fabric and gear movement */
function rustle(at, dest, dur = 0.22, vol = 0.07) {
  burst({ at, dest, dur, vol, type: 'bandpass', freq: jitter(900), q: 0.7, attack: dur * 0.5 });
}

// ---------------- reloads ----------------
// Each script lists [time as a fraction of the weapon's reload time, sound].
const RELOADS = [
  // rifle: release, mag out, reach to pouch, mag in, charging handle back + forward
  [[0.02, (t, d) => click(t, d, 1)], [0.08, (t, d) => scrape(t, d, 0.12, 0.13)], [0.14, (t, d) => clack(t, d, 0.8, 0.12)],
   [0.32, (t, d) => rustle(t, d)], [0.56, (t, d) => scrape(t, d, 0.08, 0.1, 1500)], [0.6, (t, d) => clack(t, d, 1, 0.36)],
   [0.78, (t, d) => scrape(t, d, 0.1, 0.12, 2400)], [0.84, (t, d) => click(t, d, 0.8, 0.26)], [0.9, (t, d) => clack(t, d, 0.9, 0.3)]],
  // pistol: release, mag drops, new mag in, slide released
  [[0.03, (t, d) => click(t, d, 1.3)], [0.1, (t, d) => scrape(t, d, 0.08, 0.1, 2600)], [0.18, (t, d) => clack(t, d, 0.6, 0.1)],
   [0.55, (t, d) => clack(t, d, 1.3, 0.3)], [0.8, (t, d) => scrape(t, d, 0.05, 0.12, 3000)], [0.84, (t, d) => clack(t, d, 1.4, 0.34)]],
  // sniper: bolt up, bolt back, mag out, mag in, bolt forward, bolt down
  [[0.04, (t, d) => click(t, d, 0.7, 0.24)], [0.1, (t, d) => scrape(t, d, 0.16, 0.14, 1400)], [0.3, (t, d) => scrape(t, d, 0.1, 0.1)],
   [0.34, (t, d) => clack(t, d, 0.8, 0.12)], [0.5, (t, d) => rustle(t, d, 0.3)], [0.66, (t, d) => clack(t, d, 0.9, 0.34)],
   [0.8, (t, d) => scrape(t, d, 0.14, 0.14, 1600)], [0.87, (t, d) => clack(t, d, 0.8, 0.3)], [0.92, (t, d) => click(t, d, 0.6, 0.26)]],
];
function shotgunReload(len, missing, d) {
  // one shell per missing round (up to 5 in the time we have), then rack the pump
  const shells = Math.max(1, Math.min(5, missing));
  const span = len * 0.7, step = span / shells;
  for (let i = 0; i < shells; i++) {
    const t = len * 0.08 + i * step;
    rustle(t, d, 0.12, 0.05);
    scrape(t + step * 0.35, d, 0.07, 0.1, 2200);
    clack(t + step * 0.5, d, 1.1, 0.2);
  }
  pumpRack(len * 0.84, d);
}
function pumpRack(at, dest) {
  scrape(at, dest, 0.1, 0.16, 1300); clack(at + 0.1, dest, 0.8, 0.32);
  scrape(at + 0.16, dest, 0.08, 0.14, 1600); clack(at + 0.25, dest, 0.9, 0.34);
}

// ---------------- footsteps ----------------
const SURFACES = {
  concrete: { thump: 85, body: 650, vol: 1 },
  metal: { thump: 110, body: 1100, vol: 1.1, ring: 1250 },
};
function step(dest, intensity, surface) {
  const s = SURFACES[surface] || SURFACES.concrete, v = intensity * s.vol;
  // heel then toe, a few ms apart
  burst({ dest, dur: 0.07, vol: 0.32 * v, type: 'lowpass', freq: jitter(s.body, 0.15) });
  tone({ dest, freq: jitter(s.thump, 0.1), endFreq: s.thump * 0.6, dur: 0.06, vol: 0.22 * v });
  burst({ dest, at: 0.03, dur: 0.05, vol: 0.12 * v, type: 'bandpass', freq: jitter(2400, 0.2), q: 1.2 }); // grit
  if (s.ring) burst({ dest, at: 0.005, dur: 0.12, vol: 0.06 * v, type: 'bandpass', freq: jitter(s.ring), q: 12 });
}

// ---------------- public API ----------------
export const sfx = {
  shot: (w) => {
    if (w.pellets) { burst({ dur: 0.3, vol: 0.75, freq: 1300 }); burst({ dur: 0.08, vol: 0.3, freq: 4000 }); tone({ freq: 90, endFreq: 40, dur: 0.18, vol: 0.3 }); }
    else if (w.scope) { burst({ dur: 0.35, vol: 0.6, freq: 1800 }); tone({ freq: 110, endFreq: 45, dur: 0.25, vol: 0.28 }); }
    else burst({ dur: 0.12, vol: 0.35, freq: 3500 });
  },
  /** someone else's gunshot at a world position */
  remoteShot: (w, x, z) => {
    const d = spatial(x, z, 70); if (!d) return;
    if (w.pellets) { burst({ dest: d, dur: 0.3, vol: 0.6, freq: 1100 }); }
    else if (w.scope) { burst({ dest: d, dur: 0.35, vol: 0.55, freq: 1600 }); }
    else burst({ dest: d, dur: 0.1, vol: 0.3, freq: 2600 });
  },
  pump: () => pumpRack(0, output()),
  equip: () => { scrape(0, output(), 0.08, 0.08, 1500); click(0.06, output(), 0.9, 0.18); },
  hit: () => tone({ freq: 900, dur: 0.07, vol: 0.12, type: 'square' }),
  head: () => tone({ freq: 1500, dur: 0.12, vol: 0.18, type: 'square' }),
  hurt: () => burst({ dur: 0.15, vol: 0.4, freq: 600 }),
  death: () => { burst({ dur: 0.45, vol: 0.55, freq: 380 }); tone({ freq: 320, endFreq: 45, type: 'sawtooth', dur: 0.75, vol: 0.12 }); },
  streak: (tier) => {
    const notes = [[523, 659, 784], [523, 659, 784, 1047], [523, 659, 784, 1047, 1319]][tier];
    notes.forEach((f, i) => tone({ freq: f, at: i * 0.07, dur: 0.12, vol: 0.09, type: 'square' }));
  },
  /**
   * Full reload sequence for a weapon, timed to its reload length.
   * @returns {{cancel():void}} stop it early (weapon switch, death)
   */
  reload(weapon, len, missing = 1) {
    const g = group();
    if (weapon === 3) shotgunReload(len, missing, g.dest);
    else for (const [f, play] of RELOADS[weapon] || RELOADS[0]) play(f * len, g.dest);
    return g;
  },
  /** your own footstep; intensity ~0.5 (careful) .. 1.2 (sprint) */
  footstep: (intensity, surface) => step(output(), intensity, surface),
  jump: () => { rustle(0, output(), 0.15, 0.08); burst({ dur: 0.06, vol: 0.12, freq: 500 }); },
  /** landing, force 0..1 from fall speed */
  land: (force, surface) => {
    step(output(), 0.8 + force * 0.6, surface);
    tone({ freq: 70, endFreq: 40, dur: 0.12, vol: 0.18 * force });
    rustle(0.02, output(), 0.15, 0.06 * force);
  },
  /** an enemy's footstep, panned and attenuated by where they are */
  enemyStep: (x, z, intensity = 1) => {
    const d = spatial(x, z, 32); if (d) step(d, intensity * 1.3, 'concrete');
  },
};
