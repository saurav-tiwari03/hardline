// Renderer + post-processing with quality presets.
//
// Cost is dominated by pixel count (fill rate): a Retina screen at 2x is ~6M pixels, each running
// PBR lighting + soft shadows, then MSAA and bloom. So presets mainly set the render scale, and
// "auto" (the default) adjusts it every couple of seconds to hold the frame rate:
//   lower resolution first, then drop bloom, then soft shadows, then shadows entirely;
//   step back up once there is headroom.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { setMaxAnisotropy } from './textures.js';

// scale = render pixels per CSS pixel (capped by the screen's devicePixelRatio)
export const QUALITY = {
  low: { scale: 0.75, shadows: false, softShadows: false, shadowSize: 512, post: false, bloom: false, samples: 0 },
  medium: { scale: 1, shadows: true, softShadows: false, shadowSize: 1024, post: true, bloom: false, samples: 2 },
  high: { scale: 1.5, shadows: true, softShadows: true, shadowSize: 2048, post: true, bloom: true, samples: 4 },
};
export const QUALITY_NAMES = ['auto', 'low', 'medium', 'high'];
export const defaultQuality = () => (matchMedia('(pointer: coarse)').matches ? 'low' : 'auto');

// auto mode: steps from best to cheapest
const AUTO_STEPS = [
  { ...QUALITY.high },
  { ...QUALITY.high, scale: 1.25 },
  { ...QUALITY.high, scale: 1 },
  { ...QUALITY.high, scale: 1, bloom: false, samples: 2 },
  { ...QUALITY.medium, scale: 0.85 },
  { ...QUALITY.medium, scale: 0.75, shadowSize: 512 },
  { ...QUALITY.low, scale: 0.65 },
];
// frames are capped at the display refresh, so 'fast' means holding ~60 fps steadily
const SLOW_MS = 1000 / 50, FAST_MS = 1000 / 58;

export function createGraphics(scene, camera) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setSize(innerWidth, innerHeight);
  document.body.prepend(renderer.domElement);
  setMaxAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

  let composer = null, q = null, sun = null, mode = 'auto', autoIdx = 2;
  const perf = { frames: 0, time: 0, fastStreak: 0, cooldown: 1.5 };
  const blockedUntil = AUTO_STEPS.map(() => 0), penalty = AUTO_STEPS.map(() => 20000); // don't retry a level that was too slow

  const pixelRatio = () => Math.min(devicePixelRatio, q.scale);

  function buildComposer() {
    composer?.dispose(); composer = null;
    if (!q.post) return;
    const pr = pixelRatio();
    const target = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType, samples: q.samples });
    composer = new EffectComposer(renderer, target);
    composer.setPixelRatio(pr);
    composer.setSize(innerWidth, innerHeight);
    composer.addPass(new RenderPass(scene, camera));
    if (q.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.6, 0.5, 1.0)); // only HDR (>1) pixels glow
    composer.addPass(new OutputPass()); // tone mapping + sRGB
  }

  function apply(preset) {
    const prev = q; q = preset;
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(innerWidth, innerHeight);
    const shadowType = q.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (renderer.shadowMap.enabled !== q.shadows || renderer.shadowMap.type !== shadowType) {
      renderer.shadowMap.enabled = q.shadows; renderer.shadowMap.type = shadowType;
      scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
    }
    if (sun) {
      sun.castShadow = q.shadows;
      if (sun.shadow.mapSize.x !== q.shadowSize) { sun.shadow.mapSize.set(q.shadowSize, q.shadowSize); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    }
    if (!prev || prev.post !== q.post || prev.bloom !== q.bloom || prev.samples !== q.samples || prev.scale !== q.scale) buildComposer();
  }

  return {
    renderer,
    setSun(light) { sun = light; if (q) apply(q); },
    setQuality(name) {
      mode = QUALITY_NAMES.includes(name) ? name : 'auto';
      perf.frames = perf.time = perf.fastStreak = 0; perf.cooldown = 1.5;
      apply(mode === 'auto' ? AUTO_STEPS[autoIdx] : QUALITY[mode]);
    },
    /** Call once per frame with the real (unclamped) frame time in ms. */
    track(frameMs) {
      if (mode !== 'auto' || document.hidden || frameMs > 250) return; // ignore tab switches / stalls
      if (perf.cooldown > 0) { perf.cooldown -= frameMs / 1000; return; } // let a change settle
      perf.frames++; perf.time += frameMs;
      if (perf.time < 2000) return;
      const avg = perf.time / perf.frames;
      perf.frames = perf.time = 0;
      const now = performance.now();
      if (avg > SLOW_MS && autoIdx < AUTO_STEPS.length - 1) {
        blockedUntil[autoIdx] = now + penalty[autoIdx]; penalty[autoIdx] *= 2; // too slow here: back off longer each time
        autoIdx++; perf.fastStreak = 0;
      } else if (avg < FAST_MS && autoIdx > 0 && now > blockedUntil[autoIdx - 1] && ++perf.fastStreak >= 3) { autoIdx--; perf.fastStreak = 0; }
      else return;
      perf.cooldown = 1;
      apply(AUTO_STEPS[autoIdx]);
    },
    get status() { return { mode, step: mode === 'auto' ? autoIdx : null, scale: pixelRatio(), bloom: q.bloom, shadows: q.shadows }; },
    resize() {
      renderer.setSize(innerWidth, innerHeight);
      composer?.setSize(innerWidth, innerHeight);
      camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    },
    render() { if (composer) composer.render(); else renderer.render(scene, camera); },
  };
}
