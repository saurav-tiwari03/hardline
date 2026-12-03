// Character and first-person weapon models, built from primitives (no asset downloads).
// Characters keep invisible box hitboxes with the same sizes as before, so gameplay is unchanged.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.1, ...o });

// ---------------- characters ----------------
const M = {
  fabric: std(0x2a2f38, { roughness: 0.9 }),
  gear: std(0x23272e, { roughness: 0.55, metalness: 0.35 }),
  skin: std(0xd9a988, { roughness: 0.6 }),
  boot: std(0x121316, { roughness: 0.7 }),
  gun: std(0x16181c, { roughness: 0.35, metalness: 0.75 }),
  helmet: std(0x2e343d, { roughness: 0.45, metalness: 0.3 }),
};
const G = {
  thigh: new THREE.CapsuleGeometry(0.105, 0.32, 4, 10),
  shin: new THREE.CapsuleGeometry(0.09, 0.32, 4, 10),
  boot: new RoundedBoxGeometry(0.17, 0.11, 0.3, 2, 0.04),
  hips: new RoundedBoxGeometry(0.46, 0.2, 0.28, 2, 0.06),
  torso: new RoundedBoxGeometry(0.56, 0.62, 0.3, 3, 0.1),
  vest: new RoundedBoxGeometry(0.6, 0.4, 0.36, 3, 0.07),
  pouch: new RoundedBoxGeometry(0.11, 0.13, 0.07, 2, 0.02),
  pack: new RoundedBoxGeometry(0.38, 0.42, 0.16, 3, 0.05),
  upperArm: new THREE.CapsuleGeometry(0.08, 0.26, 4, 10),
  foreArm: new THREE.CapsuleGeometry(0.07, 0.25, 4, 10),
  hand: new THREE.SphereGeometry(0.065, 10, 8),
  neck: new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10),
  head: new THREE.SphereGeometry(0.17, 20, 16),
  helmet: new THREE.SphereGeometry(0.195, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
  visor: new RoundedBoxGeometry(0.3, 0.075, 0.08, 2, 0.03),
  rifle: new THREE.BoxGeometry(0.07, 0.11, 0.7),
  mag: new THREE.BoxGeometry(0.05, 0.16, 0.08),
  // hitboxes (match the old silhouette exactly)
  hitLegs: new THREE.BoxGeometry(0.5, 0.8, 0.3),
  hitBody: new THREE.BoxGeometry(0.7, 0.75, 0.38),
  hitHead: new THREE.SphereGeometry(0.2, 8, 6),
};

// only the big silhouette parts cast shadows: small parts cost a shadow draw call each and are invisible in it
const CASTERS = new Set([G.thigh, G.shin, G.torso, G.head, G.helmet]);
function part(geo, mat, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = CASTERS.has(geo); parent.add(m); return m;
}
function leg(side, parent) {
  const hip = new THREE.Group(); hip.position.set(side * 0.12, 0.86, 0); parent.add(hip);
  part(G.thigh, M.fabric, 0, -0.2, 0, hip);
  const knee = new THREE.Group(); knee.position.y = -0.42; hip.add(knee);
  part(G.shin, M.fabric, 0, -0.18, 0, knee);
  part(G.boot, M.boot, 0, -0.39, -0.05, knee);
  return { hip, knee };
}

/**
 * @param {number} color team/body colour
 * @returns {{ group, hitMeshes, animate(dt, speed), flash() }}
 */
export function buildCharacter(color) {
  const group = new THREE.Group();
  const team = std(color, { roughness: 0.75 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: color, emissiveIntensity: 2.4, roughness: 0.2 });
  const L = leg(-1, group), R = leg(1, group);
  part(G.hips, M.gear, 0, 0.9, 0, group);
  const chest = new THREE.Group(); chest.position.y = 1.02; group.add(chest);
  part(G.torso, team, 0, 0.3, 0, chest);
  part(G.vest, M.gear, 0, 0.26, 0, chest);
  for (const x of [-0.15, 0, 0.15]) part(G.pouch, M.gear, x, 0.18, -0.2, chest);
  part(G.pack, M.gear, 0, 0.32, 0.22, chest);
  part(G.neck, M.skin, 0, 0.64, 0, chest);
  const head = new THREE.Group(); head.position.y = 0.8; chest.add(head);
  part(G.head, M.skin, 0, 0, 0, head);
  part(G.helmet, M.helmet, 0, 0.02, 0.01, head).scale.set(1, 1, 1.05);
  part(G.visor, visorMat, 0, 0.01, -0.15, head);
  // arms hold a rifle pointing forward (-Z)
  const armR = new THREE.Group(); armR.position.set(0.33, 0.5, 0); chest.add(armR);
  part(G.upperArm, team, 0, -0.14, 0, armR).rotation.x = 0.5;
  part(G.foreArm, M.fabric, 0, -0.26, -0.2, armR).rotation.x = 1.4;
  part(G.hand, M.gear, 0.0, -0.27, -0.38, armR);
  const armL = new THREE.Group(); armL.position.set(-0.33, 0.5, 0); chest.add(armL);
  part(G.upperArm, team, 0, -0.14, -0.04, armL).rotation.set(0.9, 0, -0.35);
  part(G.foreArm, M.fabric, 0.12, -0.24, -0.3, armL).rotation.set(1.45, 0, -0.9);
  part(G.hand, M.gear, 0.27, -0.23, -0.47, armL);
  const gun = new THREE.Group(); gun.position.set(0.17, 0.24, -0.4); chest.add(gun);
  part(G.rifle, M.gun, 0, 0, 0, gun);
  part(G.mag, M.gun, 0, -0.11, -0.08, gun).rotation.x = 0.25;

  // invisible hitboxes for raycasts
  const hit = (geo, y, isHead) => { const m = new THREE.Mesh(geo); m.position.y = y; m.visible = false; m.userData = { head: isHead }; group.add(m); return m; };
  const hitMeshes = [hit(G.hitLegs, 0.4, false), hit(G.hitBody, 1.15, false), hit(G.hitHead, 1.7, true)];

  let phase = 0, flashT = 0, amount = 0;
  return {
    group, hitMeshes,
    /** speed in m/s from the owner's movement */
    animate(dt, speed) {
      amount += (Math.min(1, speed / 5) - amount) * Math.min(1, dt * 8);
      phase += dt * (4 + speed * 1.3);
      const s = Math.sin(phase) * 0.7 * amount;
      L.hip.rotation.x = s; R.hip.rotation.x = -s;
      L.knee.rotation.x = Math.max(0, -Math.sin(phase - 0.6)) * 0.9 * amount;
      R.knee.rotation.x = Math.max(0, Math.sin(phase - 0.6)) * 0.9 * amount;
      chest.position.y = 1.02 + Math.abs(Math.cos(phase)) * 0.04 * amount;
      chest.rotation.y = Math.sin(phase) * 0.08 * amount;
      if (flashT > 0) { flashT -= dt; team.emissive.setRGB(1, 1, 1).multiplyScalar(Math.max(0, flashT) * 5); }
    },
    /** brief white flash when taking damage */
    flash() { flashT = 0.12; },
    /** lean the upper body with the aim (radians, + = up) */
    setPitch(p) { chest.rotation.x = Math.max(-0.6, Math.min(0.6, p)) * 0.7; },
  };
}

// ---------------- first-person weapons ----------------
const W = {
  metal: std(0x23262c, { roughness: 0.32, metalness: 0.85 }),
  dark: std(0x121316, { roughness: 0.45, metalness: 0.6 }),
  poly: std(0x2c2f35, { roughness: 0.75, metalness: 0.05 }),
  wood: std(0x6b4024, { roughness: 0.55, metalness: 0.0 }),
  woodDark: std(0x3f2614, { roughness: 0.6 }),
  glove: std(0x1d2026, { roughness: 0.85 }),
  lens: new THREE.MeshStandardMaterial({ color: 0x0a1a2a, roughness: 0.05, metalness: 1 }),
  dot: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2e44, emissiveIntensity: 4 }),
  sight: std(0xff2e44, { roughness: 0.4 }),
};
const box = (w, h, d, mat, x, y, z, parent, r = 0) => {
  const m = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); parent.add(m); return m;
};
const tube = (r, len, mat, x, y, z, parent, seg = 14) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.rotation.x = Math.PI / 2; m.position.set(x, y, z); parent.add(m); return m;
};
function hands(g, gripZ, foreZ, foreY = -0.035) {
  // right hand on the grip, left hand under the barrel, sleeves going back toward the camera
  box(0.075, 0.09, 0.1, W.glove, 0.0, -0.085, gripZ, g, 0.03);
  if (foreZ === null) return;
  box(0.08, 0.07, 0.11, W.glove, -0.01, foreY - 0.04, foreZ, g, 0.03);
}

function rifle() {
  const g = new THREE.Group();
  box(0.07, 0.09, 0.42, W.metal, 0, 0, -0.08, g, 0.012);       // receiver
  box(0.065, 0.075, 0.26, W.poly, 0, -0.005, -0.4, g, 0.015);  // handguard
  tube(0.014, 0.2, W.dark, 0, 0.01, -0.6, g);                   // barrel
  box(0.03, 0.03, 0.05, W.dark, 0, 0.01, -0.71, g);             // muzzle brake
  box(0.045, 0.15, 0.08, W.dark, 0, -0.11, -0.12, g).rotation.x = 0.25; // magazine
  box(0.045, 0.1, 0.05, W.poly, 0, -0.08, 0.06, g).rotation.x = -0.35;  // grip
  box(0.055, 0.08, 0.2, W.poly, 0, -0.015, 0.22, g, 0.02);     // stock
  box(0.02, 0.012, 0.36, W.dark, 0, 0.052, -0.12, g);           // rail
  box(0.04, 0.045, 0.07, W.dark, 0, 0.08, -0.08, g, 0.008);     // red-dot housing
  box(0.008, 0.008, 0.004, W.dot, 0, 0.087, -0.044, g);
  hands(g, 0.06, -0.4);
  g.userData.muzzleZ = -0.76 * 0.52;
  return g;
}
function pistol() {
  const g = new THREE.Group();
  box(0.05, 0.055, 0.24, W.metal, 0, 0.02, -0.08, g, 0.01);   // slide
  box(0.045, 0.035, 0.2, W.poly, 0, -0.02, -0.07, g, 0.008);  // frame
  box(0.045, 0.12, 0.06, W.poly, 0, -0.09, 0.02, g, 0.012).rotation.x = -0.25; // grip
  box(0.01, 0.012, 0.01, W.sight, 0, 0.053, -0.19, g);
  tube(0.009, 0.02, W.dark, 0, 0.02, -0.205, g);
  box(0.075, 0.09, 0.1, W.glove, 0.0, -0.09, 0.04, g, 0.03);
  box(0.07, 0.08, 0.09, W.glove, -0.035, -0.1, 0.02, g, 0.03); // support hand
  g.userData.muzzleZ = -0.23 * 0.52;
  return g;
}
function sniper() {
  const g = new THREE.Group();
  box(0.065, 0.08, 0.36, W.metal, 0, 0, -0.06, g, 0.012);
  tube(0.017, 0.62, W.dark, 0, 0.01, -0.55, g);
  box(0.04, 0.04, 0.07, W.dark, 0, 0.01, -0.88, g, 0.006);
  box(0.06, 0.09, 0.5, W.poly, 0, -0.03, -0.05, g, 0.02).position.z = -0.02; // chassis
  box(0.055, 0.11, 0.24, W.poly, 0, -0.02, 0.26, g, 0.025);  // stock
  box(0.045, 0.1, 0.05, W.poly, 0, -0.09, 0.08, g).rotation.x = -0.35;
  box(0.04, 0.07, 0.07, W.dark, 0, -0.08, -0.08, g);         // mag
  tube(0.026, 0.3, W.dark, 0, 0.085, -0.1, g, 18);           // scope body
  tube(0.032, 0.06, W.dark, 0, 0.085, -0.27, g, 18);         // objective bell
  tube(0.03, 0.05, W.dark, 0, 0.085, 0.06, g, 18);           // eyepiece
  const lens = tube(0.027, 0.005, W.lens, 0, 0.085, -0.302, g, 18);
  lens.material = W.lens;
  box(0.02, 0.035, 0.02, W.dark, 0, 0.05, -0.18, g); box(0.02, 0.035, 0.02, W.dark, 0, 0.05, -0.02, g);
  box(0.012, 0.03, 0.012, W.metal, 0.045, 0.02, 0.02, g).rotation.z = -0.9; // bolt
  hands(g, 0.08, -0.32);
  g.userData.muzzleZ = -0.93 * 0.52;
  return g;
}
function shotgun() {
  const g = new THREE.Group();
  box(0.07, 0.09, 0.3, W.metal, 0, 0, -0.04, g, 0.012);      // receiver
  tube(0.022, 0.62, W.metal, 0, 0.025, -0.48, g);             // barrel
  tube(0.018, 0.48, W.dark, 0, -0.025, -0.4, g);              // magazine tube
  const pump = new THREE.Group(); pump.position.set(0, -0.03, -0.38); g.add(pump);
  box(0.075, 0.06, 0.2, W.woodDark, 0, 0, 0, pump, 0.02);
  for (let i = -2; i <= 2; i++) box(0.078, 0.006, 0.012, W.dark, 0, 0.0, i * 0.035, pump);
  box(0.06, 0.1, 0.28, W.wood, 0, -0.04, 0.24, g, 0.03).rotation.x = 0.12; // stock
  box(0.045, 0.1, 0.05, W.wood, 0, -0.08, 0.07, g).rotation.x = -0.4;
  box(0.012, 0.012, 0.012, W.sight, 0, 0.05, -0.78, g);     // bead
  hands(g, 0.07, null);
  box(0.08, 0.07, 0.11, W.glove, -0.01, -0.075, 0, pump, 0.03); // left hand rides the pump
  g.userData.muzzleZ = -0.8 * 0.52; g.userData.pump = pump;
  return g;
}

/** One model per weapon, in the same order as WEAPONS in main.js. */
export function buildViewmodels() {
  const models = [rifle(), pistol(), sniper(), shotgun()];
  for (const m of models) {
    m.scale.setScalar(0.52); // sized to sit in the lower-right corner without filling the view
    m.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  }
  return models;
}
