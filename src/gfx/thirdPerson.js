// Third-person view: your own soldier model plus an over-the-shoulder camera that
// pulls in when a wall or the floor is behind you, so it never clips through geometry.
import * as THREE from 'three';
import { buildCharacter } from './models.js';

const HIP = { right: 0.62, up: 0.2, back: 2.7 };   // camera offset from the head, hip-fire
const AIM = { right: 0.45, up: 0.12, back: 1.35 }; // aiming down sights: tighter over the shoulder
const HEAD = 1.62, MARGIN = 0.25;

export function createThirdPerson(scene, color) {
  const body = buildCharacter(color);
  body.group.visible = false;
  body.hitMeshes.forEach((m) => body.group.remove(m)); // never a shot target
  scene.add(body.group);

  const ray = new THREE.Raycaster();
  const pivot = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), shoulder = new THREE.Vector3(), back = new THREE.Vector3();
  let dist = HIP.back, blend = 0; // blend 0 = hip offset, 1 = aim offset

  return {
    body,
    /** distance from the camera to the player's head, used to start aim rays past the player */
    get distance() { return dist; },
    /**
     * Place the camera behind the player and animate the body.
     * @param {object} s  { pos, yaw, pitch, ads, dt, speed, showBody, walls }
     */
    update(camera, s) {
      body.group.visible = s.showBody;
      body.group.position.copy(s.pos); body.group.rotation.set(0, s.yaw, 0);
      body.setPitch(s.pitch); body.animate(s.dt, s.speed);

      blend += ((s.ads ? 1 : 0) - blend) * Math.min(1, s.dt * 12);
      const off = { right: THREE.MathUtils.lerp(HIP.right, AIM.right, blend), up: THREE.MathUtils.lerp(HIP.up, AIM.up, blend), back: THREE.MathUtils.lerp(HIP.back, AIM.back, blend) };
      const cp = Math.cos(s.pitch);
      fwd.set(-Math.sin(s.yaw) * cp, Math.sin(s.pitch), -Math.cos(s.yaw) * cp);
      right.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
      pivot.set(s.pos.x, s.pos.y + HEAD, s.pos.z);

      // shoulder point, kept out of walls the player is hugging
      shoulder.copy(pivot).addScaledVector(right, off.right).y += off.up;
      ray.set(pivot, back.copy(shoulder).sub(pivot).normalize()); ray.far = off.right + MARGIN;
      const side = ray.intersectObjects(s.walls, false)[0];
      if (side) shoulder.copy(pivot).addScaledVector(back, Math.max(0, side.distance - MARGIN));

      // pull the camera in when something is behind it; ease back out
      back.copy(fwd).negate();
      ray.set(shoulder, back); ray.far = off.back + MARGIN;
      const hit = ray.intersectObjects(s.walls, false)[0];
      const max = hit ? Math.max(0.2, hit.distance - MARGIN) : off.back;
      dist = max < dist ? max : dist + (max - dist) * Math.min(1, s.dt * 6);

      camera.position.copy(shoulder).addScaledVector(back, dist);
      camera.rotation.set(s.pitch, s.yaw, 0);
    },
    /** world position of the body's gun barrel, for tracers */
    muzzle(out) {
      return out.copy(pivot).addScaledVector(right, 0.2).addScaledVector(fwd, 0.75).add({ x: 0, y: -0.36, z: 0 });
    },
    hide() { body.group.visible = false; },
  };
}
