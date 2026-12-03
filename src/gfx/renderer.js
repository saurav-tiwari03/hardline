// Renderer + post-processing, with quality presets the player can change in Settings.
//   low:    no shadows, no post, 1x resolution            (old laptops, phones)
//   medium: 1024 shadows, MSAA, tone mapping, 1.5x max     (most machines)
//   high:   2048 soft shadows, bloom, MSAA, 2x max         (gaming PCs)
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { setMaxAnisotropy } from './textures.js';

export const QUALITY = {
  low: { dpr: 1, shadows: false, shadowSize: 512, post: false, bloom: false },
  medium: { dpr: 1.5, shadows: true, shadowSize: 1024, post: true, bloom: false },
  high: { dpr: 2, shadows: true, shadowSize: 2048, post: true, bloom: true },
};
export const defaultQuality = () => (matchMedia('(pointer: coarse)').matches ? 'low' : 'high');

export function createGraphics(scene, camera) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(innerWidth, innerHeight);
  document.body.prepend(renderer.domElement);
  setMaxAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

  let composer = null, bloom = null, q = QUALITY.high, sun = null;

  function buildComposer() {
    composer?.dispose();
    const dpr = Math.min(devicePixelRatio, q.dpr);
    const target = new THREE.WebGLRenderTarget(innerWidth * dpr, innerHeight * dpr, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, target);
    composer.setPixelRatio(dpr);
    composer.setSize(innerWidth, innerHeight);
    composer.addPass(new RenderPass(scene, camera));
    bloom = q.bloom ? new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.6, 0.5, 1.0) : null; // only HDR (>1) pixels glow: flashes, emissive strips, sun
    if (bloom) composer.addPass(bloom);
    composer.addPass(new OutputPass()); // tone mapping + sRGB
  }

  return {
    renderer,
    /** Register the shadow-casting light so quality changes can resize its map. */
    setSun(light) { sun = light; },
    setQuality(name) {
      q = QUALITY[name] || QUALITY.high;
      renderer.setPixelRatio(Math.min(devicePixelRatio, q.dpr));
      renderer.setSize(innerWidth, innerHeight);
      if (renderer.shadowMap.enabled !== q.shadows) {
        renderer.shadowMap.enabled = q.shadows;
        scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
      }
      if (sun) {
        sun.castShadow = q.shadows;
        if (sun.shadow.mapSize.x !== q.shadowSize) { sun.shadow.mapSize.set(q.shadowSize, q.shadowSize); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      }
      if (q.post) buildComposer(); else { composer?.dispose(); composer = null; bloom = null; }
    },
    resize() {
      renderer.setSize(innerWidth, innerHeight);
      composer?.setSize(innerWidth, innerHeight);
      camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    },
    render() { if (composer) composer.render(); else renderer.render(scene, camera); },
  };
}
