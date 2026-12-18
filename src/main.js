import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { TexturePass } from 'three/addons/postprocessing/TexturePass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildCampus, makeMaterials, BLOCKS, BOUNDARY, FIELD, COURTS, MOSQUE, MINAR, TOWER, PLINTH, H, floorLevel } from './campus.js';
import { plantTrees, updateWind } from './trees.js';
import { CollisionGrid } from './geo.js';
import { Drone } from './drone.js';
import { isTouch, touchControls } from './touch.js';

const canvas = document.querySelector('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.08, 2500);
Object.assign(window, { renderer, scene, camera });

// ---------------------------------------------------------------- sky, sun, environment
// Poly Haven pure-sky HDRIs (no landscape: the model stays the campus only). Each sky is rotated so its
// sun sits at the preset's azimuth over Uttara; the sun disc is clamped in the HDR so image lighting
// doesn't light the scene a second time on top of the shadow-casting DirectionalLight.
const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -125, right: 125, top: 125, bottom: -125, near: 1, far: 520 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
const CENTER = new THREE.Vector3(4, 0, 24);
sun.target.position.copy(CENTER); scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x8a7a5c, 0); scene.add(hemi);
scene.fog = new THREE.FogExp2(0xc9d6e0, 0.0016);

const TIMES = [
  { name: 'Morning · 8:30', hdr: 'qwantani_morning_puresky', az: 110, int: 3.0, exp: 0.62 },
  { name: 'Midday · 12:30', hdr: 'qwantani_noon_puresky', az: 170, int: 3.3, exp: 0.55 },
  { name: 'After school · 15:30', hdr: 'qwantani_late_afternoon_puresky', az: 235, int: 3.0, exp: 0.6 },
  { name: 'Golden hour · 17:15', hdr: 'qwantani_sunset_puresky', az: 250, int: 3.2, exp: 0.62, sky: 0.55, env: 0.5, sun: 0xffb877 },
  // night: the 'moon noon' sky turned right down: navy zenith, and its sun becomes a small moon the light comes from
  { name: 'Night · 20:00 (lights on)', hdr: 'qwantani_moon_noon_puresky', az: 140, int: 0.3, exp: 1.25, sky: 0.05, env: 0.025, sun: 0x9fb4ff, night: true },
];
let timeIdx = 0, onTime = null, bloomStrength = 0.14, slowT = 0;
const skyK = { value: 1 }; // background / environment intensity, for the land's horizon fade
const dirFrom = (elev, az) => {
  const phi = THREE.MathUtils.degToRad(90 - elev), th = THREE.MathUtils.degToRad(az);
  // azimuth measured from north (-z) clockwise toward east (+x)
  return new THREE.Vector3(Math.sin(phi) * Math.sin(th), Math.cos(phi), -Math.sin(phi) * Math.cos(th));
};
const hdrLoader = new HDRLoader(), skies = {};
function loadSky(name) {
  return skies[name] ??= hdrLoader.loadAsync(`hdri/${name}_2k.hdr`).then((tex) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const { width: w, height: h, data } = tex.image, half = data instanceof Uint16Array;
    const get = half ? (i) => THREE.DataUtils.fromHalfFloat(data[i]) : (i) => data[i];
    const put = half ? (i, v) => { data[i] = THREE.DataUtils.toHalfFloat(v); } : (i, v) => { data[i] = v; };
    const CAP = 16, hz = [0, 0, 0];
    let best = 0, bi = 0, hn = 0;
    for (let r = 0; r < h; r++) {
      const el = (0.5 - (r + 0.5) / h) * 180; // HDRLoader flips Y: data row 0 is the zenith
      for (let c = 0; c < w; c++) {
        const i = (r * w + c) * 4, R = get(i), G = get(i + 1), B = get(i + 2), L = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        if (L > best) { best = L; bi = i; }
        const k = L > CAP ? CAP / L : 1;
        if (k < 1) { put(i, R * k); put(i + 1, G * k); put(i + 2, B * k); }
        if (el > 0.5 && el < 6) { hz[0] += R * k; hz[1] += G * k; hz[2] += B * k; hn++; } // capped: the sun mustn't tint the haze
      }
    }
    tex.needsUpdate = true;
    const r = Math.floor(bi / 4 / w), c = (bi / 4) % w;
    const el = (0.5 - (r + 0.5) / h) * Math.PI, ph = ((c + 0.5) / w - 0.5) * 2 * Math.PI;
    const dir = new THREE.Vector3(Math.cos(el) * Math.cos(ph), Math.sin(el), Math.cos(el) * Math.sin(ph));
    return { tex, dir, horizon: new THREE.Color(hz[0] / hn, hz[1] / hn, hz[2] / hn) };
  });
}
const Y = new THREE.Vector3(0, 1, 0);
async function setTime(i) {
  timeIdx = i;
  const t = TIMES[i], s = await loadSky(t.hdr);
  if (i !== timeIdx) return; // a newer press won
  bloomStrength = t.night ? 0.5 : 0.14; slowT = 0; // a sky-load hitch mustn't count toward auto Smooth mode
  const want = dirFrom(10, t.az), rot = Math.atan2(s.dir.z, s.dir.x) - Math.atan2(want.z, want.x);
  scene.background = scene.environment = s.tex;
  scene.backgroundRotation.set(0, rot, 0); scene.environmentRotation.set(0, rot, 0);
  scene.backgroundIntensity = t.sky ?? 1; scene.environmentIntensity = t.env ?? 1;
  const dir = s.dir.clone().applyAxisAngle(Y, rot);
  skyK.value = (t.sky ?? 1) / (t.env ?? 1);
  sun.position.copy(CENTER).addScaledVector(dir, 260);
  sun.color.set(t.sun ?? 0xfff3e2); sun.intensity = t.int; hemi.intensity = t.night ? 0.08 : 0;
  renderer.toneMappingExposure = t.exp;
  scene.fog.color.copy(s.horizon).multiplyScalar(t.sky ?? 1);
  onTime?.(t);
  ui.time.textContent = t.name;
}

// ---------------------------------------------------------------- world
const ui = {
  time: document.querySelector('#time'), zone: document.querySelector('#zone'), alt: document.querySelector('#alt'),
  spd: document.querySelector('#spd'), fps: document.querySelector('#fps'), start: document.querySelector('#start'),
  help: document.querySelector('#help'), mini: document.querySelector('#mini'), toast: document.querySelector('#toast'),
};
const mats = makeMaterials(null);
// night: classrooms, verandahs and lamps lit (emissive stands in for hundreds of tube lights)
const glow = { interior: [0x2a241a, 0x8f8670], slab: [0x1c1913, 0x6e6858], floor: [0x1a1712, 0x4a4438], dado: [0x0e1a12, 0x2e4a38] };
let leafMats = [];
onTime = (t) => {
  for (const [k, [day, night]] of Object.entries(glow)) mats[k].emissive.set(t.night ? night : day);
  mats.tube.emissiveIntensity = t.night ? 6 : 2.2;
  mats.signMain.emissive.set(t.night ? 0x262626 : 0x111111);
  for (const m of leafMats) m.emissiveIntensity = t.night ? 0 : (t.env ?? 1);
  // image light ignores occlusion: rooms take a fraction of it (bounce, not open sky)
  for (const k of ['interior', 'slab', 'floor', 'dado', 'wood', 'woodDark', 'board0', 'board1', 'board2', 'board3', 'notice']) {
    const m = mats[k]; if (!m) continue;
    if (!m.envMap) m.needsUpdate = true;
    m.envMap = scene.environment; m.envMapRotation.copy(scene.environmentRotation); m.envMapIntensity = t.night ? 0.02 : 1.5;
  }
};
const [jac] = await Promise.all([new GLTFLoader().loadAsync('models/jacaranda.glb'), setTime(timeIdx)]);

// outside the wall: plain land under haze, deliberately empty (the model is the campus only)
// it dissolves into the horizon haze within a few hundred metres, so the college reads as the whole world
const landMat = new THREE.MeshStandardMaterial({ color: 0x8a8270, roughness: 1 });
landMat.onBeforeCompile = (sh) => {
  // fades into the sky's own horizon colour in each view direction (one fog colour can't match a sky
  // that is bright toward the sun and dull away from it)
  sh.uniforms.uSkyK = skyK;
  sh.vertexShader = 'varying vec2 vLand;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLand = (modelMatrix * vec4(transformed, 1.0)).xz;');
  sh.fragmentShader = 'varying vec2 vLand;\nuniform float uSkyK;\n' + sh.fragmentShader.replace('#include <fog_fragment>', `
    vec3 skyH = fogColor;
    #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
      skyH = textureLod(envMap, envMapRotation * normalize(vec3(vLand.x, 0.0, vLand.y) - cameraPosition), 0.0).rgb * envMapIntensity * uSkyK;
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, skyH, smoothstep(110.0, 520.0, length(vLand - vec2(${CENTER.x.toFixed(1)}, ${CENTER.z.toFixed(1)}))));`);
};
const land = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), landMat);
land.rotation.x = -Math.PI / 2; land.position.y = -0.02; land.receiveShadow = true; scene.add(land);

const t0 = performance.now();
const campus = buildCampus(scene, mats);
const blocked = [...BLOCKS.map((b) => [b.x0, b.x1, b.n0, b.n1]), [TOWER.x0, TOWER.x1, TOWER.n0, TOWER.n1], [MOSQUE.x0 - 1, MOSQUE.x1 + 3, MOSQUE.n0 - 1, MOSQUE.n1 + 2],
  [FIELD.x0, FIELD.x1, FIELD.n0, FIELD.n1], ...COURTS.map((c) => [c.x0, c.x1, c.n0, c.n1]), [-36, 30, 18, 24.5], [-33, -22.5, 1, 15], [3, 11, 12.8, 16.6], [-2.2, 13.2, 49.8, 58.2]];
const trees = plantTrees(scene, campus.colliders, blocked, jac);
leafMats = trees.leaves; onTime(TIMES[timeIdx]);
const grid = new CollisionGrid(campus.colliders);

console.info(`campus built in ${(performance.now() - t0).toFixed(0)} ms: ${campus.colliders.length} colliders, ${campus.rooms.length} rooms, ${trees.count} trees`);

// flag cloth animation (vertices of the instanced flag plane are shared; wave in the shader)
const windTime = { value: 0 };
const flagMesh = campus.group.children.find((o) => o.isInstancedMesh && o.name === 'flagpole' && o.material.map);
if (flagMesh) {
  const fm = flagMesh.material;
  fm.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float k = max(position.x - 0.05, 0.0);
      transformed.z += sin(position.x * 2.6 - uTime * 6.0) * 0.16 * k + sin(position.y * 3.0 - uTime * 4.0) * 0.05 * k;
      transformed.y -= 0.05 * k * k;`);
  };
}

// ---------------------------------------------------------------- post: AO, bloom, grade
// The scene renders once into an MSAA HDR target; GTAO reuses that depth (no second geometry pass,
// so alpha-cut leaves occlude correctly), then a little bloom, a film grade and the output transform.
const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
const composer = new EffectComposer(renderer);
const gtao = new GTAOPass(scene, camera, 1, 1, { depthTexture: sceneRT.depthTexture });
gtao.blendIntensity = 0.75; // full strength muddied the classrooms
gtao.updateGtaoMaterial({ radius: 2.0, distanceExponent: 1, thickness: 4, scale: 1.5, distanceFallOff: 1, samples: 12 });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 8 }); // the denoiser is the costly half of AO
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.14, 0.5, 1.6);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uSat: { value: 0.92 }, uVig: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat, uVig; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb *= mix(vec3(0.95, 0.99, 1.06), vec3(1.04, 1.0, 0.95), smoothstep(0.02, 0.9, l)); // cool shade, warm light
      vec2 d = vUv - 0.5; c.rgb *= 1.0 - uVig * dot(d, d) * 2.0;
      gl_FragColor = c;
    }`,
});
for (const p of [new TexturePass(sceneRT.texture), gtao, bloom, grade, new OutputPass()]) composer.addPass(p);
function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  const pr = renderer.getPixelRatio(); sceneRT.setSize(Math.floor(innerWidth * pr), Math.floor(innerHeight * pr));
}
resize(); addEventListener('resize', resize);
// quality: High = AO + 4k shadows at full resolution; Smooth = no AO, 2k shadows, 80% resolution (for integrated GPUs)
let smooth = false, autoQ = true;
function setQuality(s) {
  smooth = s; gtao.enabled = !s;
  sun.shadow.mapSize.setScalar(s ? 2048 : 4096); sun.shadow.map?.dispose(); sun.shadow.map = null;
  const pr = Math.min(devicePixelRatio, 1.5) * (s ? 0.8 : 1);
  renderer.setPixelRatio(pr); composer.setPixelRatio(pr); resize();
}
renderer.info.autoReset = false;
function renderFrame() {
  renderer.info.reset();
  renderer.setRenderTarget(sceneRT); renderer.render(scene, camera); renderer.setRenderTarget(null);
  window.sceneTris = renderer.info.render.triangles;
  bloom.strength = bloomStrength;
  composer.render();
}

// ---------------------------------------------------------------- drone + waypoints
const drone = new Drone(camera, canvas, grid, BOUNDARY);
const v = (x, y, n) => new THREE.Vector3(x, y, -n);
const room = campus.rooms.find((r) => r.block === 'W1' && r.f === 2 && r.kind === 'class') || campus.rooms[0];
const roomPos = room.P(room.bs + 0.5, (room.d0 + room.d1) / 2 + 1.0, room.L + 2.45); // back of the room, eye over the benches
const roomYaw = Math.atan2(-room.dirU[0], -room.dirU[1]);
const lab = campus.rooms.find((r) => r.kind === 'lab') || room;
const labPos = lab.P(lab.bs + 0.8, lab.d1 - 0.7, lab.L + 1.7);
const POIS = [
  { key: '1', name: 'Bird\'s-eye over the field', pos: v(5, 70, -95), yaw: 0, pitch: -0.55 },
  { key: '2', name: 'Main entrance & courts', pos: v(8, 4.5, -4), yaw: 0, pitch: 0.12 },
  { key: '3', name: 'Inside a classroom (West Wing, 2nd floor)', pos: roomPos, yaw: roomYaw, pitch: -0.3 },
  { key: '4', name: 'Verandah, West Wing 3rd floor', pos: v(-26.5, floorLevel(3) + 1.6, 39.2), yaw: -Math.PI / 2, pitch: -0.05 },
  { key: '5', name: 'Shaheed Minar', pos: v(-17, 3.0, 8), yaw: Math.PI / 2, pitch: 0.05 },
  { key: '6', name: 'Courtyard', pos: v(1, 9, 46), yaw: Math.PI * 0.95, pitch: -0.25 },
  { key: '7', name: 'Rooftop garden, North Block', pos: v(0, floorLevel(6) + 2.2, 72), yaw: Math.PI, pitch: -0.2 },
  { key: '8', name: 'Science lab', pos: labPos, yaw: Math.atan2(-lab.dirU[0], -lab.dirU[1]) + 0.4, pitch: -0.25 },
  { key: '9', name: 'Mosque & east side', pos: v(26, 6, 4), yaw: -0.6, pitch: -0.1 },
  { key: '0', name: 'English Medium building from the field', pos: v(9, 9, -80), yaw: Math.PI, pitch: 0.02 },
];
drone.set(POIS[1].pos.clone().add(new THREE.Vector3(0, 40, 60)), POIS[1].yaw, -0.4, false);
drone.set(POIS[1].pos, POIS[1].yaw, POIS[1].pitch);

// dev QA hook: jump, settle, render and save a full-resolution frame through the Vite dev server
if (import.meta.env.DEV) {
  window.shot = async (name, pos, yaw, pitch) => {
    if (typeof pos === 'number') ({ pos, yaw, pitch } = POIS[pos]);
    drone.set(pos.clone(), yaw, pitch, false); drone.apply();
    await new Promise((r) => setTimeout(r, 400));
    trees.update(camera.position); renderFrame();
    const url = renderer.domElement.toDataURL('image/jpeg', 0.88);
    await fetch('/__shot?name=' + name, { method: 'POST', body: url });
    return name;
  };
  Object.assign(window, { drone, POIS, campus, composer, gtao, bloom, grade, trees, setTime, TIMES, sun, renderFrame, sceneRT });
}
function toast(msg) { ui.toast.textContent = msg; ui.toast.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => ui.toast.classList.remove('on'), 2200); }
const nextTime = () => { const i = (timeIdx + 1) % TIMES.length; toast(TIMES[i].name); setTime(i); };
const toggleQuality = () => { autoQ = false; setQuality(!smooth); toast(smooth ? 'Smooth mode: faster, no ambient occlusion' : 'High quality'); };
let poiIdx = 1;
const goPoi = (i) => { poiIdx = i; const p = POIS[i]; drone.set(p.pos, p.yaw, p.pitch); toast(p.name); };
addEventListener('keydown', (e) => {
  const i = POIS.findIndex((q) => q.key === e.key);
  if (i >= 0) goPoi(i);
  if (e.code === 'KeyT') nextTime();
  if (e.code === 'KeyP') toggleQuality(); // Q is already "descend"
  if (e.code === 'KeyH') ui.help.classList.toggle('hidden');
  if (e.code === 'KeyM') ui.mini.classList.toggle('hidden');
  if (e.code === 'KeyG') { drone.collide = !drone.collide; toast(drone.collide ? 'Collisions on' : 'Ghost mode: collisions off'); }
});
ui.start.addEventListener('click', () => { ui.start.classList.add('gone'); if (!isTouch) canvas.requestPointerLock?.()?.catch?.(() => {}); });
if (isTouch) {
  touchControls(drone, canvas, { onTime: nextTime, onView: () => goPoi((poiIdx + 1) % POIS.length), onQuality: toggleQuality });
  ui.help.classList.add('hidden'); ui.mini.classList.add('hidden');
  setQuality(true); // phones start in Smooth mode; the Quality button switches
}

// ---------------------------------------------------------------- HUD: zone + minimap
const ORD = ['Ground', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th'];
function zoneAt(p) {
  const x = p.x, n = -p.z;
  for (const b of BLOCKS) if (x >= b.x0 && x <= b.x1 && n >= b.n0 && n <= b.n1) {
    const f = Math.floor((p.y - PLINTH) / H);
    return f >= b.floors ? `${b.name} · rooftop` : `${b.name} · ${ORD[Math.max(0, f)]} floor`;
  }
  if (x >= MOSQUE.x0 && x <= MOSQUE.x1 && n >= MOSQUE.n0 && n <= MOSQUE.n1) return 'RUMC Mosque';
  if (x >= FIELD.x0 && x <= FIELD.x1 && n >= FIELD.n0 && n <= FIELD.n1) return 'Playground (RUMC field)';
  if (COURTS.some((c) => x >= c.x0 && x <= c.x1 && n >= c.n0 && n <= c.n1)) return 'Basketball courts';
  if (Math.hypot(x - MINAR.x, n - MINAR.n) < 8) return 'Shaheed Minar';
  if (n > 40.5 && n < 66.5 && x > -19.5 && x < 22) return 'Inner courtyard';
  if (n > -12 && n < 30) return 'Assembly ground & driveway';
  if (n < -102) return 'South side · Road 13 gate';
  return 'Campus grounds';
}

const mc = ui.mini, mx = mc.getContext('2d');
const MAP = { x0: -42, x1: 50, n0: -131, n1: 83 };
const mscale = mc.width / (MAP.x1 - MAP.x0);
const mp = (x, n) => [(x - MAP.x0) * mscale, (MAP.n1 - n) * mscale];
const base = document.createElement('canvas'); base.width = mc.width; base.height = mc.height;
(function drawBase() {
  const c = base.getContext('2d');
  c.fillStyle = '#6f6650'; c.fillRect(0, 0, base.width, base.height);
  c.beginPath(); BOUNDARY.forEach(([x, n], i) => { const [a, b] = mp(x, n); i ? c.lineTo(a, b) : c.moveTo(a, b); }); c.closePath();
  c.fillStyle = '#b9ab8c'; c.fill(); c.strokeStyle = '#8b3a2a'; c.lineWidth = 2; c.stroke();
  const rect = (r, col) => { const [a, b] = mp(r.x0, r.n1), [d, e] = mp(r.x1, r.n0); c.fillStyle = col; c.fillRect(a, b, d - a, e - b); };
  rect({ x0: -32, x1: 41, n0: -10, n1: 29.5 }, '#c7bfae');
  rect(FIELD, '#6e9a45'); COURTS.forEach((r) => rect(r, '#2f8f83'));
  rect({ x0: -19.5, x1: 22, n0: 40.5, n1: 66.5 }, '#7fae58');
  BLOCKS.forEach((b) => rect(b, '#f1efe8')); rect(TOWER, '#e1e6ee'); rect(MOSQUE, '#d8eadf');
  c.fillStyle = '#c33'; const [sx, sy] = mp(MINAR.x, MINAR.n); c.beginPath(); c.arc(sx, sy, 3, 0, 7); c.fill();
  c.fillStyle = '#2d3a4a'; c.font = 'bold 9px Segoe UI'; c.textAlign = 'center';
  BLOCKS.forEach((b) => { const [a, bb] = mp((b.x0 + b.x1) / 2, (b.n0 + b.n1) / 2); c.fillText(b.id, a, bb + 3); });
})();
function drawMini() {
  mx.drawImage(base, 0, 0);
  const [a, b] = mp(drone.pos.x, -drone.pos.z);
  mx.save(); mx.translate(a, b); mx.rotate(-drone.yaw);
  mx.fillStyle = 'rgba(255,214,64,0.25)'; mx.beginPath(); mx.moveTo(0, 0); mx.arc(0, 0, 26, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); mx.fill();
  mx.fillStyle = '#ffd640'; mx.strokeStyle = '#222'; mx.lineWidth = 1.5;
  mx.beginPath(); mx.moveTo(0, -7); mx.lineTo(5, 5); mx.lineTo(0, 2.5); mx.lineTo(-5, 5); mx.closePath(); mx.fill(); mx.stroke();
  mx.restore();
}

// ---------------------------------------------------------------- loop
const timer = new THREE.Timer(); timer.connect(document);
const fanQ = new THREE.Quaternion(), fanM = new THREE.Matrix4(), fanS = new THREE.Vector3(1, 1, 1), upY = new THREE.Vector3(0, 1, 0);
let fanAngle = 0, frames = 0, fpsT = 0, hudT = 0, treeT = 1;
renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(Math.max(timer.getDelta(), 0), 0.1), el = timer.getElapsed();
  drone.update(dt);
  updateWind(el); windTime.value = el;
  // ceiling fans: only spin the ones near the drone (cheap, and nobody sees the rest)
  if (campus.fans) {
    fanAngle += dt * 9;
    const { mesh, list } = campus.fans;
    let dirty = false;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (it.pos.distanceToSquared(drone.pos) > 900) continue;
      fanQ.setFromAxisAngle(upY, fanAngle + i); fanM.compose(it.pos, fanQ, fanS); mesh.setMatrixAt(i, fanM); dirty = true;
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
  }
  if ((treeT += dt) > 0.25) { treeT = 0; trees.update(camera.position); }
  renderFrame();
  frames++; fpsT += dt; hudT += dt;
  if (fpsT >= 0.5) {
    const f = frames / fpsT; ui.fps.textContent = `${Math.round(f)} fps`; frames = 0; fpsT = 0;
    // a GPU that can't hold ~28 fps for 3 s gets Smooth mode once (throttled background tabs, under 6 fps, don't count)
    if (autoQ && !smooth && el > 5 && document.visibilityState === 'visible' && f > 6) {
      slowT = f < 28 ? slowT + 0.5 : 0;
      if (slowT >= 3) { autoQ = false; setQuality(true); toast('Smooth mode for this GPU · press P for high quality'); }
    }
  }
  if (hudT >= 0.1) {
    hudT = 0;
    ui.alt.textContent = `ALT ${(drone.pos.y).toFixed(1)} m`;
    ui.spd.textContent = `SPD ${drone.vel.length().toFixed(1)} m/s · cruise ${drone.speed.toFixed(0)}`;
    ui.zone.textContent = zoneAt(drone.pos);
    if (!ui.mini.classList.contains('hidden')) drawMini();
  }
});
