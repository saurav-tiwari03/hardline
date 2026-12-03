// Tiny WebAudio synth: every sound is generated, nothing is downloaded.
// Sounds are scheduled on the audio clock (`at` = seconds from now), so multi-part sounds
// like reloads stay in time even when the game's frame rate drops.

let ctx = null, master = null, volume = 0.7, noiseBuf = null;
const listener = { x: 0, z: 0, yaw: 0 };

export function context() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = volume;
    // gentle limiter so overlapping gunfire never clips
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
    master.connect(comp); comp.connect(ctx.destination);
    const n = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  return ctx;
}
export const output = () => (context(), master);
export function resume() { context().resume?.(); }
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }

/** Filtered noise with an attack/decay envelope: steps, clicks, scrapes, gunshots. */
export function burst({ dur = 0.1, vol = 0.3, type = 'lowpass', freq = 1000, q = 1, attack = 0.002, at = 0, dest = output(), sweep = 0 }) {
  const a = context(), t = a.currentTime + at;
  const src = a.createBufferSource(); src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = a.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + attack); // exp ramps can't reach 0
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(dest);
  src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.02);
}

/** Pitched oscillator ping or thump, optionally gliding to endFreq. */
export function tone({ freq = 440, endFreq = 0, type = 'sine', dur = 0.08, vol = 0.12, attack = 0.002, at = 0, dest = output() }) {
  const a = context(), t = a.currentTime + at;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + attack); // exp ramps can't reach 0
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}

/** A sub-mix that can be silenced as a whole (used to cut a reload short). */
export function group() {
  const g = context().createGain(); g.connect(output());
  return {
    dest: g,
    cancel() { const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.03); setTimeout(() => g.disconnect(), 100); },
  };
}

// ---- positional audio (2D: the arena is flat enough) ----
export function setListener(x, z, yaw) { listener.x = x; listener.z = z; listener.yaw = yaw; }

/**
 * Returns a node that pans and attenuates by the source's position relative to the listener,
 * or null when it is too far away to hear.
 */
export function spatial(x, z, maxDist = 40) {
  const dx = x - listener.x, dz = z - listener.z, dist = Math.hypot(dx, dz);
  if (dist > maxDist) return null;
  const a = context();
  // camera looks down -Z rotated by yaw; right-hand vector is (cos yaw, -sin yaw)
  const right = dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw);
  const pan = a.createStereoPanner(); pan.pan.value = dist > 0.01 ? Math.max(-1, Math.min(1, right / dist)) * 0.85 : 0;
  const g = a.createGain(); g.gain.value = Math.max(0, 1 - dist / maxDist) ** 1.6;
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000 - Math.min(dist / maxDist, 1) * 7000; // far = muffled
  pan.connect(g); g.connect(lp); lp.connect(output());
  setTimeout(() => lp.disconnect(), 1500);
  return pan;
}
