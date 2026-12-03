// The arena's look: sky, lighting, environment reflections, textured geometry and backdrop.
// Gameplay only needs the returned collision boxes and raycast meshes.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as tex from './textures.js';

const SKY = { zenith: '#16304f', mid: '#4f79a8', horizon: '#f2b98a', sun: '#ffd9a8' };
const SUN_DIR = new THREE.Vector3(0.55, 0.62, 0.36).normalize();

// ---- sky dome: gradient + sun disc, follows the camera ----
function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(SKY.zenith) }, mid: { value: new THREE.Color(SKY.mid) },
      horizon: { value: new THREE.Color(SKY.horizon) }, sunColor: { value: new THREE.Color(SKY.sun) },
      sunDir: { value: SUN_DIR },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: /* glsl */`
      uniform vec3 zenith, mid, horizon, sunColor, sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0 ? mix(mix(horizon, mid, smoothstep(0.0, 0.22, h)), zenith, smoothstep(0.18, 0.85, h))
                           : mix(horizon, horizon * 0.55, smoothstep(0.0, -0.25, h));
        float s = max(dot(d, sunDir), 0.0);
        col += sunColor * (pow(s, 6.0) * 0.35 + pow(s, 64.0) * 0.6) + sunColor * smoothstep(0.9993, 0.9997, s) * 6.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), mat);
  sky.frustumCulled = false; sky.renderOrder = -1;
  return sky;
}

// ---- boxes with UVs in world units, so textures keep their scale on any size ----
function worldBox(w, h, d, unit) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  // face order: +x, -x (d by h), +y, -y (w by d), +z, -z (w by h)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    uv.setXY(i, uv.getX(i) * dims[f][0] / unit, uv.getY(i) * dims[f][1] / unit);
  }
  return geo;
}

/**
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} renderer
 * @param {{ half:number, wallHeight:number, cover:number[][] }} map  cover rows are [x, z, w, h, d]
 */
export function buildArena(scene, renderer, map) {
  const { half, wallHeight: WH } = map;
  const boxes = [], meshes = [];

  // ---- atmosphere ----
  scene.background = new THREE.Color(SKY.horizon);
  scene.fog = new THREE.FogExp2(new THREE.Color(SKY.horizon).lerp(new THREE.Color(SKY.mid), 0.25), 0.0095);
  const sky = makeSky(); scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  // ---- light ----
  scene.add(new THREE.HemisphereLight(0xbcd6ff, 0x6b5442, 1.35));
  const sun = new THREE.DirectionalLight(SKY.sun, 3.2);
  sun.position.copy(SUN_DIR).multiplyScalar(60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -half - 6, right: half + 6, top: half + 6, bottom: -half - 6, near: 5, far: 140 });
  scene.add(sun, sun.target);

  // ---- floor + painted markings ----
  const floorMap = tex.concreteFloor(); floorMap.repeat.set((half * 2) / 16, (half * 2) / 16);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 + 2, half * 2 + 2),
    new THREE.MeshStandardMaterial({ map: floorMap, bumpMap: floorMap, bumpScale: 1.2, roughness: 0.82, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  meshes.push(floor); // shots stop at the ground (sparks + bullet holes)
  const marks = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2),
    new THREE.MeshStandardMaterial({ map: tex.floorMarkings(half), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  marks.rotation.x = -Math.PI / 2; marks.position.y = 0.005; marks.receiveShadow = true; scene.add(marks);

  // ---- materials ----
  const panelMap = tex.metalPanels(), blockMap = tex.concreteBlock(), crateMap = tex.crateFace();
  const wallMat = new THREE.MeshStandardMaterial({ map: panelMap, bumpMap: panelMap, bumpScale: 1.5, color: 0x9aa1ab, roughness: 0.6, metalness: 0.25 });
  const blockMats = [0xb9b6ae, 0xa7aab0, 0xc2b8a5].map((c) => new THREE.MeshStandardMaterial({ map: blockMap, bumpMap: blockMap, bumpScale: 1, color: c, roughness: 0.9 }));
  const crateMats = [0x9c3434, 0x4f6a85, 0x6b7350, 0xb5652a].map((c) => new THREE.MeshStandardMaterial({ map: crateMap, bumpMap: crateMap, bumpScale: 2, color: c, roughness: 0.5, metalness: 0.45 }));

  function solid(mesh, x, z, w, h, d, y0 = 0) {
    mesh.position.set(x, y0 + h / 2, z); mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh); meshes.push(mesh);
    boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: y0 + h });
  }

  // ---- perimeter walls with a hazard base and a glowing red trim ----
  const hazardMap = tex.hazardStripes();
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x220205, emissive: 0xff2e44, emissiveIntensity: 3 });
  const L = half * 2 + 2;
  for (const [x, z, w, d] of [[0, -half, L, 1], [0, half, L, 1], [-half, 0, 1, L], [half, 0, 1, L]]) {
    solid(new THREE.Mesh(worldBox(w, WH, d, 4), wallMat), x, z, w, WH, d);
    const along = w > d, inward = { x: -Math.sign(x) * 0.52, z: -Math.sign(z) * 0.52 };
    const hz = hazardMap.clone(); hz.repeat.set((along ? w : d) / 2, 1); hz.needsUpdate = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(along ? w - 2 : 0.04, 0.45, along ? 0.04 : d - 2), new THREE.MeshStandardMaterial({ map: hz, roughness: 0.7 }));
    base.position.set(x + inward.x, 0.225, z + inward.z); base.receiveShadow = true; scene.add(base);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(along ? w - 2 : 0.06, 0.08, along ? 0.06 : d - 2), trimMat);
    trim.position.set(x + inward.x, WH - 0.5, z + inward.z); scene.add(trim);
  }

  // ---- cover: near-cubes become cargo crates, the rest cast concrete ----
  map.cover.forEach(([x, z, w, h, d], i) => {
    const cubeish = Math.max(w, h, d) / Math.min(w, h, d) < 1.6 && h > 1.2;
    const mesh = cubeish
      ? new THREE.Mesh(new THREE.BoxGeometry(w, h, d), crateMats[i % crateMats.length])
      : new THREE.Mesh(worldBox(w, h, d, 2), blockMats[i % blockMats.length]);
    solid(mesh, x, z, w, h, d);
    if (!cubeish && h < 2.5) { // steel cap on low walls
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.06, d + 0.06), new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.35, metalness: 0.8 }));
      cap.position.set(x, h + 0.03, z); cap.castShadow = true; scene.add(cap);
    }
  });

  // ---- floodlight towers in the corners (visual only, outside the play space) ----
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.4, metalness: 0.8 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d6, emissiveIntensity: 4 });
  for (const [sx, sz] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 16, 10), poleMat); pole.position.y = 8;
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 0.5), poleMat); head.position.y = 16.2;
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.65), lampMat); lamp.position.set(0, 16.2, 0.26);
    g.add(pole, head, lamp); pole.castShadow = head.castShadow = true;
    g.position.set(sx * (half + 2.5), 0, sz * (half + 2.5));
    g.lookAt(0, 0, 0);
    scene.add(g);
  }

  // ---- distant city skyline: silhouettes in the haze ----
  const winMap = tex.windows();
  const cityMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 1, emissive: 0xffffff, emissiveMap: winMap, emissiveIntensity: 1.4 });
  const rand = (() => { let s = 99; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; })();
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rand() * 0.08, r = 62 + rand() * 40;
    const w = 6 + rand() * 10, h = 12 + rand() * 38, d = 6 + rand() * 10;
    const geo = worldBox(w, h, d, 16);
    const b = new THREE.Mesh(geo, cityMat);
    b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r); b.rotation.y = rand() * Math.PI;
    scene.add(b);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; scene.add(ground);

  return {
    boxes, meshes, sun,
    /** Keep the sky centred on the camera and the shadow map over the arena. */
    update(camera) { sky.position.copy(camera.position); },
  };
}
