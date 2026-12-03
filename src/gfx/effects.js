// Short-lived visual effects: impact sparks and dust, bullet holes, hit puffs, muzzle flash.
// Particles live in one pooled Points object, so a busy fight costs one draw call.
import * as THREE from 'three';
import { flashSprite, bulletHole } from './textures.js';

const MAX_PARTICLES = 400, MAX_DECALS = 80;

export function createEffects(scene) {
  // ---- particles ----
  const pos = new Float32Array(MAX_PARTICLES * 3), col = new Float32Array(MAX_PARTICLES * 3);
  const vel = new Float32Array(MAX_PARTICLES * 3), life = new Float32Array(MAX_PARTICLES), maxLife = new Float32Array(MAX_PARTICLES);
  const base = new Float32Array(MAX_PARTICLES * 3), drag = new Float32Array(MAX_PARTICLES), grav = new Float32Array(MAX_PARTICLES);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.07, map: flashSprite(), vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  points.frustumCulled = false; scene.add(points);
  let next = 0;
  for (let i = 0; i < MAX_PARTICLES; i++) pos[i * 3 + 1] = -999;

  function emit(p, v, color, lifeS, { g = 9, d = 2 } = {}) {
    const i = next; next = (next + 1) % MAX_PARTICLES;
    pos.set([p.x, p.y, p.z], i * 3); vel.set([v.x, v.y, v.z], i * 3);
    base.set([color.r, color.g, color.b], i * 3);
    life[i] = maxLife[i] = lifeS; grav[i] = g; drag[i] = d;
  }

  // ---- decals ----
  const holeMat = new THREE.MeshBasicMaterial({ map: bulletHole(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const holeGeo = new THREE.PlaneGeometry(0.13, 0.13);
  const decals = [];

  const _v = new THREE.Vector3(), _c = new THREE.Color(), _t = new THREE.Vector3(), _b = new THREE.Vector3();
  const SPARK = new THREE.Color(3.2, 2.0, 0.8), DUST = new THREE.Color(0.35, 0.32, 0.28), HIT = new THREE.Color(2.4, 0.25, 0.2);

  return {
    /** bullet hits a wall or the floor */
    impact(point, normal) {
      const n = normal.clone();
      _t.set(1, 0, 0); if (Math.abs(n.x) > 0.9) _t.set(0, 1, 0);
      _t.cross(n).normalize(); _b.crossVectors(n, _t);
      for (let k = 0; k < 7; k++) { // sparks bounce out of the surface
        _v.copy(n).multiplyScalar(2 + Math.random() * 3).addScaledVector(_t, (Math.random() - 0.5) * 5).addScaledVector(_b, (Math.random() - 0.5) * 5);
        emit(point, _v, SPARK, 0.18 + Math.random() * 0.2, { g: 12, d: 1.5 });
      }
      for (let k = 0; k < 5; k++) { // slow dust
        _v.copy(n).multiplyScalar(0.6 + Math.random()).addScaledVector(_t, (Math.random() - 0.5)).addScaledVector(_b, (Math.random() - 0.5)).add({ x: 0, y: 0.4, z: 0 });
        emit(point, _v, DUST, 0.5 + Math.random() * 0.4, { g: -0.3, d: 3 });
      }
      const hole = new THREE.Mesh(holeGeo, holeMat);
      hole.position.copy(point).addScaledVector(n, 0.004);
      hole.lookAt(_v.copy(point).add(n)); hole.rotation.z = Math.random() * Math.PI;
      hole.scale.setScalar(0.8 + Math.random() * 0.5);
      scene.add(hole); decals.push(hole);
      if (decals.length > MAX_DECALS) scene.remove(decals.shift());
    },
    /** bullet hits a player */
    hitPuff(point) {
      for (let k = 0; k < 9; k++) {
        _v.set((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3);
        emit(point, _v, HIT, 0.2 + Math.random() * 0.15, { g: 6, d: 4 });
      }
    },
    /** call when the arena resets so old bullet holes disappear */
    clearDecals() { for (const d of decals) scene.remove(d); decals.length = 0; },
    update(dt) {
      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const j = i * 3, k = Math.exp(-drag[i] * dt);
        vel[j] *= k; vel[j + 1] = vel[j + 1] * k - grav[i] * dt; vel[j + 2] *= k;
        pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
        const f = Math.max(0, life[i] / maxLife[i]);
        col[j] = base[j] * f; col[j + 1] = base[j + 1] * f; col[j + 2] = base[j + 2] * f;
        if (life[i] <= 0) pos[j + 1] = -999;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    },
  };
}

/** Muzzle flash sprite for the first-person gun. Call fire() per shot and update(dt) per frame. */
export function createMuzzleFlash() {
  const mat = new THREE.SpriteMaterial({ map: flashSprite(), color: new THREE.Color(3, 2.4, 1.6), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, toneMapped: false });
  const sprite = new THREE.Sprite(mat); sprite.visible = false; sprite.renderOrder = 10;
  let t = 0;
  return {
    sprite,
    fire(big) { t = 0.05; sprite.visible = true; mat.rotation = Math.random() * Math.PI; sprite.scale.setScalar((big ? 0.34 : 0.22) * (0.8 + Math.random() * 0.4)); },
    update(dt) { t -= dt; if (t <= 0) sprite.visible = false; else mat.opacity = Math.min(1, t / 0.03); },
  };
}
