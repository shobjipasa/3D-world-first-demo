// RAJUK Uttara Model College, Sector 6, Uttara, Dhaka.
// Plan coordinates are metres in "map" space: x = east, n = north, origin at the OSM college node
// (23.87014 N, 90.40177 E). three.js: x = east, z = -north, y = up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch } from './geo.js';
import { T, rand, rnd } from './tex.js';
import { pbr, weather } from './pbr.js';

// ---------------------------------------------------------------- layout (from OSM + satellite)
// Campus boundary (wall line), counter-clockwise, map coords.
export const BOUNDARY = [
  [-39.0, 80.0], [44.0, 80.0], [48.0, -128.0], [-26.0, -128.0], [-26.6, -92.6],
];
export const FIELD = { x0: -21, x1: 31, n0: -102, n1: -12 };
export const COURTS = [{ x0: -22, x1: 6, n0: -3, n1: 12 }, { x0: 8, x1: 36, n0: -3, n1: 12 }];

// Academic blocks. corr = side the open verandah faces. Floors counted including ground.
export const BLOCKS = [
  { id: 'F', name: 'Main Building (Senior Section)', x0: -2, x1: 18, n0: 26, n1: 40.5, floors: 6, corr: 'N', groundOpen: true, stairs: 'none', bay: 6.7, hero: true },
  { id: 'W1', name: 'Main Building – West Wing', x0: -28, x1: -2, n0: 30, n1: 40.5, floors: 6, corr: 'N', stairs: 'start' },
  { id: 'E1', name: 'Main Building – East Wing', x0: 18, x1: 40, n0: 30, n1: 40.5, floors: 6, corr: 'N', stairs: 'end' },
  { id: 'W2', name: 'West Wing (Science Labs)', x0: -30, x1: -19.5, n0: 40.5, n1: 66.5, floors: 6, corr: 'E', stairs: 'end' },
  { id: 'E2', name: 'East Wing (Library & Labs)', x0: 22, x1: 32.5, n0: 40.5, n1: 66.5, floors: 6, corr: 'W', stairs: 'end' },
  { id: 'N', name: 'North Block (College Section)', x0: -37, x1: 34, n0: 66.5, n1: 77.5, floors: 6, corr: 'S', stairs: 'both', roofGarden: true },
  { id: 'S', name: 'English Medium / Junior Building', x0: -22, x1: 40, n0: -118, n1: -104, floors: 5, corr: 'N', stairs: 'start', bay: 7.75 },
  { id: 'E3', name: 'Admin, Canteen & Labs', x0: 36.5, x1: 45, n0: -22, n1: 12, floors: 3, corr: 'W', stairs: 'start' },
];
export const TOWER = { x0: -36.5, x1: -30, n0: 55, n1: 66.5, h: 29 };
export const MOSQUE = { x0: 31, x1: 42, n0: 14, n1: 25 };
export const MINAR = { x: -28, n: 8 };
export const GATE_W = { n0: 17, n1: 25 }; // main vehicle gate on Rajuk College Road
export const GATE_S = { x0: -12, x1: -4 }; // south gate on Road 13

export const H = 3.6, PLINTH = 0.45;
export const floorLevel = (f) => PLINTH + f * H;

// boundary wall x at a given north coordinate for the west/east edges
export function westX(n) {
  if (n < -92.6) return -26 + (n + 128) / 35.4 * (-0.6);
  return -26.6 + (n + 92.6) / 172.6 * (-12.4);
}
export function eastX(n) { return 44 + (80 - n) / 208 * 4; }

// ---------------------------------------------------------------- materials
// playground: scanned grass with worn earth, cricket pitch and chalk lines from a mask in field space
function fieldMaterial(m) {
  const d = pbr('dirt', [150, 128, 94]), F = FIELD;
  return weather(m, {
    detile: 0.9,
    uniforms: { uMask: { value: T.fieldMask(F.x1 - F.x0, F.n1 - F.n0) }, uDirt: { value: d.map }, uDirtTint: { value: d.color } },
    decl: 'uniform sampler2D uMask, uDirt; uniform vec3 uDirtTint;\n',
    extra: `vec3 mk = texture2D(uMask, vec2((vWPos.x - ${F.x0.toFixed(2)}) / ${(F.x1 - F.x0).toFixed(2)}, (-vWPos.z - ${F.n0.toFixed(2)}) / ${(F.n1 - F.n0).toFixed(2)})).rgb;
      diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uDirt, vMapUv * 2.0).rgb * uDirtTint, clamp(mk.g * 0.9 + mk.b, 0.0, 1.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.78, 0.74), mk.r);`,
  });
}

export function makeMaterials(envMap) {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const m = {
    // scanned PBR (Poly Haven via Blender), tinted to RUMC's white/cream paint; exterior walls weather
    plaster: weather(S({ ...pbr('plaster', [236, 233, 224], { normal: 0.5 }) }), { grime: 1 }),
    plasterWarm: weather(S({ ...pbr('plaster', [238, 226, 201], { normal: 0.5 }) }), { grime: 1 }),
    // interiors get a faint warm emissive: stands in for bounce light from the tube lights
    interior: weather(S({ ...pbr('plaster', [228, 222, 207], { normal: 0.6 }), emissive: 0x2a241a }), { macro: 0.5 }),
    dado: S({ color: 0x8fb59a, roughness: 0.6, emissive: 0x0e1a12 }),
    slab: weather(S({ ...pbr('plaster', [226, 223, 215], { normal: 0.6 }), emissive: 0x1c1913 }), { grime: 0.6 }),
    cap: weather(S({ ...pbr('concrete', [196, 192, 182]) }), { grime: 0.5 }),
    plinth: weather(S({ ...pbr('concrete', [128, 124, 116]) })),
    floor: S({ ...pbr('terrazzo', [184, 176, 163], { rough: 0.75 }), emissive: 0x1a1712 }),
    roof: weather(S({ ...pbr('concrete', [150, 146, 138]) })),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x9fc4c8, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.28, envMap, envMapIntensity: 1.2, side: THREE.DoubleSide, depthWrite: false }),
    frame: S({ color: 0x3b3f42, roughness: 0.4, metalness: 0.7 }),
    grille: S({ color: 0x2c2f31, roughness: 0.5, metalness: 0.6 }),
    brick: weather(S({ ...pbr('brick', [152, 84, 62]) }), { macro: 0.7 }),
    paving: weather(S({ ...pbr('paving', [176, 168, 154]) }), { detile: 0.5 }),
    asphalt: weather(S({ ...pbr('asphalt', [98, 97, 94]) })),
    grass: weather(S({ ...pbr('grass', [104, 122, 64]) }), { detile: 0.9 }),
    dirt: weather(S({ ...pbr('dirt', [132, 116, 90]) }), { detile: 0.9 }),
    wood: S({ ...pbr('wood', [128, 84, 52], { rough: 0.8 }) }),
    woodDark: S({ ...pbr('wood', [88, 56, 36], { rough: 0.7 }) }),
    metal: S({ color: 0x6d7378, roughness: 0.45, metalness: 0.8 }),
    whiteMetal: S({ color: 0xe9ecee, roughness: 0.35, metalness: 0.5 }),
    tube: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4fbff, emissiveIntensity: 2.2 }),
    blue: S({ color: 0x2c7fc4, roughness: 0.5 }),
    blueLight: S({ color: 0x2fa8d8, roughness: 0.5 }),
    maroon: S({ color: 0x8a2c22, roughness: 0.7 }),
    green: S({ color: 0x1f7a4d, roughness: 0.6 }),
    red: S({ color: 0xb30f24, roughness: 0.55, emissive: 0x2a0004 }),
    tank: S({ color: 0x1d1f20, roughness: 0.55 }),
    terracotta: S({ map: T.terracotta(), roughness: 0.85 }),
    mural: S({ map: T.mural(), roughness: 0.6 }),
    lattice: S({ map: T.lattice(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }),
    notice: S({ map: T.notice(), roughness: 0.9 }),
    board0: S({ map: T.board(0), roughness: 0.85 }), board1: S({ map: T.board(1), roughness: 0.85 }),
    board2: S({ map: T.board(2), roughness: 0.85 }), board3: S({ map: T.board(3), roughness: 0.85 }),
    signMain: S({ map: T.sign(['রাজউক উত্তরা মডেল কলেজ', 'RAJUK UTTARA MODEL COLLEGE'], { logo: true, w: 2048, h: 256 }), roughness: 0.4, emissive: 0x111111 }),
    signTower: S({ map: T.sign(['রাজউক উত্তরা মডেল কলেজ'], { logo: true, w: 1024, h: 160 }), roughness: 0.4 }),
    signMotto: S({ map: T.sign(['মানুষ হওয়ার জন্য শিক্ষা'], { w: 1024, h: 140 }), roughness: 0.4 }),
    signGate: S({ map: T.sign(['জ্ঞানের অন্বেষণে'], { bg: '#7b2a1e', fg: '#f6d78a', border: '#f6d78a', w: 768, h: 160 }), roughness: 0.5 }),
    signGateEn: S({ map: T.sign(['RAJUK UTTARA MODEL COLLEGE'], { bg: '#e9ecee', fg: '#1c3c6e', border: '#9aa4ae', w: 1024, h: 128 }), roughness: 0.5 }),
    signS: S({ map: T.sign(['রাজউক কলেজ ইংলিশ মিডিয়াম বিল্ডিং', 'RUMC English Version & Junior Section'], { w: 1536, h: 200, bg: '#14457f' }), roughness: 0.4 }),
    signMosque: S({ map: T.sign(['রাজউক কলেজ জামে মসজিদ'], { bg: '#0f5c3a', w: 1024, h: 150 }), roughness: 0.4 }),
    logo: S({ map: T.logoTex(), roughness: 0.4 }),
    field: fieldMaterial(S({ ...pbr('grass', [112, 128, 66]) })),
    court: S({ map: T.court(15, 28), roughness: 0.75 }),
    turf: S({ map: (() => { const t = T.grass().clone(); t.repeat.set(5, 3); t.needsUpdate = true; return t; })(), color: 0x86d860, roughness: 0.9 }),
  };
  Object.values(m).forEach((x) => { if (x.map) x.map.needsUpdate = true; });
  return m;
}

// ---------------------------------------------------------------- campus builder
export function buildCampus(scene, mats) {
  const batch = new Batch();
  const rooms = [];
  const inst = new Instancer();
  const group = new THREE.Group(); group.name = 'campus'; scene.add(group);

  // map-space box helper: x, height, north ranges
  const box = (k, xa, xb, ha, hb, na, nb, solid = true, uv = 1) => batch.box(k, xa, ha, -nb, xb, hb, -na, solid, uv);
  const ground = (k, xa, xb, na, nb, h0, h1, solid = true) => box(k, xa, xb, h0, h1, na, nb, solid);

  buildGrounds(batch, box, ground, inst);
  for (const b of BLOCKS) buildBlock(b, batch, rooms, inst);
  buildTower(box, batch);
  buildMosque(scene, group, box, batch, mats);
  buildMinar(group, box, mats);
  buildBoundary(batch, box, inst);
  furnishRooms(rooms, batch, inst);

  batch.build(mats, group, {
    glass: { cast: false, receive: false }, tube: { cast: false, receive: false },
    floor: { cast: false, receive: true }, grass: { cast: false, receive: true },
    paving: { cast: false, receive: true }, asphalt: { cast: false, receive: true },
    dirt: { cast: false, receive: true }, lattice: { cast: true, receive: false },
  });
  inst.build(mats, group);
  return { group, colliders: batch.colliders, rooms, fans: inst.fans };
}

// ---------------------------------------------------------------- academic block generator
function buildBlock(spec, batch, rooms, inst) {
  const { x0, x1, n0, n1, floors, corr } = spec;
  const cw = 2.6, alongX = corr === 'N' || corr === 'S';
  const u0 = alongX ? x0 : n0, u1 = alongX ? x1 : n1, D = alongX ? n1 - n0 : x1 - x0;
  const nb = Math.max(1, Math.round((u1 - u0) / (spec.bay || 7.6))), bw = (u1 - u0) / nb;
  const stairBays = new Set(spec.stairs === 'start' ? [0] : spec.stairs === 'end' ? [nb - 1] : spec.stairs === 'both' ? [0, nb - 1] : []);

  // local (u = along, d = depth from verandah edge, h) -> map rect
  const toMap = (ua, ub, da, db) => {
    if (corr === 'S') return [ua, ub, n0 + da, n0 + db];
    if (corr === 'N') return [ua, ub, n1 - db, n1 - da];
    if (corr === 'W') return [x0 + da, x0 + db, ua, ub];
    return [x1 - db, x1 - da, ua, ub];
  };
  const B = (k, ua, ub, da, db, h0, h1, solid = true) => {
    if (ub < ua) [ua, ub] = [ub, ua]; if (db < da) [da, db] = [db, da];
    const [xa, xb, na, nb2] = toMap(ua, ub, da, db);
    batch.box(k, xa, h0, -nb2, xb, h1, -na, solid);
  };
  // directions in three.js space
  const dirD = corr === 'S' ? [0, -1] : corr === 'N' ? [0, 1] : corr === 'W' ? [1, 0] : [-1, 0]; // (x,z) of +d
  const dirU = alongX ? [1, 0] : [0, -1];
  const P = (u, d, h) => { const [xa, , na] = toMap(u, u, d, d); return new THREE.Vector3(xa, h, -na); };
  const yawU = alongX ? 0 : Math.PI / 2; // rotation taking local +X to +u

  // wall running along u (thickness across d) with rectangular openings [ua, ub, ha, hb]
  const wallU = (k, ua, ub, da, db, h0, h1, ops) => wallGen(ua, ub, h0, h1, ops, (a, b, c, d) => B(k, a, b, da, db, c, d));
  const wallD = (k, ua, ub, da, db, h0, h1, ops) => wallGen(da, db, h0, h1, ops, (a, b, c, d) => B(k, ua, ub, a, b, c, d));

  const top = floorLevel(floors);
  // plinth + ground floor surface
  B('plinth', u0, u1, 0, D, 0, PLINTH);
  for (let f = 0; f < floors; f++) {
    const L = floorLevel(f), ceil = L + H - 0.25;
    const open = f === 0 && spec.groundOpen;
    // slabs (with stairwell voids) and terrazzo floor
    for (let i = 0; i < nb; i++) {
      const bs = u0 + i * bw, be = bs + bw, dEnd = stairBays.has(i) && f > 0 ? cw + 2.0 : D;
      if (f > 0) B('slab', bs, be, 0, dEnd, L - 0.25, L);
      const [xa, xb, na, nb2] = toMap(bs, be, 0, dEnd);
      batch.quad('floor', xa, -nb2, xb, -na, L + 0.004);
    }
    // verandah: outer columns, parapet with rail, drop beam band
    for (let i = 0; i <= nb; i++) {
      const uc = Math.min(Math.max(u0 + i * bw, u0 + 0.22), u1 - 0.22);
      B('plaster', uc - 0.22, uc + 0.22, 0, 0.45, L, ceil);
      if (open) B('plaster', uc - 0.25, uc + 0.25, D - 0.5, D, L, ceil); // pilotis at the facade line
      if (open) B('plaster', uc - 0.22, uc + 0.22, cw, cw + 0.44, L, ceil);
    }
    if (f > 0) {
      B('plaster', u0, u1, 0, 0.14, L, L + 0.95);
      B('cap', u0, u1, -0.04, 0.2, L + 0.95, L + 1.03);
      for (let u = u0 + 0.6; u < u1 - 0.3; u += 0.16) B('grille', u - 0.012, u + 0.012, 0.05, 0.08, L + 1.03, L + 1.5, false); // MS grille
      B('grille', u0, u1, 0.04, 0.09, L + 1.48, L + 1.54, false);
    }
    B('plaster', u0, u1, 0, 0.3, ceil - 0.45, ceil);
    // verandah end parapets (so corridors are visibly bounded) unless the end joins another block
    if (f > 0) { B('plaster', u0, u0 + 0.14, 0.14, cw, L, L + 0.95); B('plaster', u1 - 0.14, u1, 0.14, cw, L, L + 0.95); }

    if (open) {
      lobby(spec, B, P, batch, inst, u0, u1, D, cw, L, ceil, dirD, yawU);
      continue;
    }
    // classroom front wall with door + corridor window per bay; exterior wall with ribbon window
    const front = [], ext = [];
    for (let i = 0; i < nb; i++) {
      const bs = u0 + i * bw, be = bs + bw;
      if (stairBays.has(i)) { front.push([bs, be, L - 1, ceil + 1]); ext.push([bs + bw / 2 - 0.9, bs + bw / 2 + 0.9, L + 0.5, ceil - 0.3]); continue; }
      front.push([bs + 0.7, bs + 1.8, L, L + 2.2], [bs + 2.6, be - 2.0, L + 1.1, L + 2.2]);
      ext.push([bs + 0.45, be - 0.45, L + 0.9, L + 2.55]);
    }
    wallU('interior', u0, u1, cw, cw + 0.2, L, ceil, front);
    wallU('plaster', u0, u1, D - 0.25, D, L, ceil, ext);
    // glazing, mullions, sills, sunshades (chajja) and fins on the facade
    for (const [ua, ub, ha, hb] of ext) {
      B('glass', ua, ub, D - 0.14, D - 0.12, ha, hb, true); // glass is solid: enter rooms by the doors (or G for ghost mode)
      const n = Math.max(1, Math.round((ub - ua) / 1.15));
      for (let k = 0; k <= n; k++) { const u = ua + (ub - ua) * k / n; B('frame', u - 0.03, u + 0.03, D - 0.17, D - 0.09, ha, hb, false); }
      B('frame', ua, ub, D - 0.17, D - 0.09, ha - 0.03, ha + 0.03, false);
      B('frame', ua, ub, D - 0.17, D - 0.09, hb - 0.03, hb + 0.03, false);
      B('frame', ua, ub, D - 0.17, D - 0.09, ha + (hb - ha) * 0.62, ha + (hb - ha) * 0.62 + 0.04, false);
      B('cap', ua - 0.1, ub + 0.1, D, D + 0.12, ha - 0.07, ha, false);
      B('plaster', ua - 0.25, ub + 0.25, D, D + 0.6, hb + 0.08, hb + 0.18);
    }
    for (const [ua, ub, ha, hb] of front) if (hb - ha < 2) { // corridor windows: glass behind MS safety bars
      B('glass', ua, ub, cw + 0.14, cw + 0.16, ha, hb, true);
      for (let u = ua + 0.12; u < ub - 0.05; u += 0.13) B('grille', u - 0.01, u + 0.01, cw + 0.03, cw + 0.05, ha, hb, false);
      B('frame', ua, ub, cw + 0.12, cw + 0.18, ha + (hb - ha) / 2 - 0.02, ha + (hb - ha) / 2 + 0.02, false);
    }
    for (let i = 0; i <= nb; i++) {
      const uc = Math.min(Math.max(u0 + i * bw, u0 + 0.1), u1 - 0.1);
      B('plaster', uc - 0.1, uc + 0.1, D, D + (spec.hero ? 0.9 : 0.55), L, ceil + 0.25);
      if (i > 0 && i < nb) B('interior', uc - 0.1, uc + 0.1, cw + 0.2, D - 0.25, L, ceil);
    }
    // end walls with a window
    wallD('plaster', u0, u0 + 0.25, cw, D, L, ceil, [[cw + 2.0, D - 1.8, L + 0.9, L + 2.4]]);
    wallD('plaster', u1 - 0.25, u1, cw, D, L, ceil, [[cw + 2.0, D - 1.8, L + 0.9, L + 2.4]]);
    B('glass', u0 + 0.11, u0 + 0.13, cw + 2.0, D - 1.8, L + 0.9, L + 2.4, true);
    B('glass', u1 - 0.13, u1 - 0.11, cw + 2.0, D - 1.8, L + 0.9, L + 2.4, true);

    for (let i = 0; i < nb; i++) {
      const bs = u0 + i * bw, be = bs + bw;
      if (stairBays.has(i)) { stairs(B, bs, be, cw, D, L, f === floors - 1); continue; }
      rooms.push({ block: spec.id, f, bs, be, d0: cw + 0.2, d1: D - 0.25, L, ceil, P, yawU, dirU, dirD, kind: roomKind(spec, f, i) });
      // door leaf hinged at the jamb, opened ~75 degrees into the room (model's leaf runs along local +z)
      const a = 1.3, vx = Math.cos(a) * dirU[0] + Math.sin(a) * dirD[0], vz = Math.cos(a) * dirU[1] + Math.sin(a) * dirD[1];
      inst.add('door', P(bs + 0.7, cw + 0.2, L), Math.atan2(vx, vz), 1);
    }
  }
  // roof: slab, parapet, terrace, stair rooms (mumty), water tanks
  for (let i = 0; i < nb; i++) {
    const bs = u0 + i * bw, be = bs + bw;
    B('slab', bs, be, 0, D, top - 0.25, top);
    const [xa, xb, na, nb2] = toMap(bs, be, 0, D);
    batch.quad('roof', xa, -nb2, xb, -na, top + 0.006);
    if (stairBays.has(i)) {
      B('plaster', bs, bs + 0.2, cw, D, top, top + 3); B('plaster', be - 0.2, be, cw, D, top, top + 3);
      B('plaster', bs, be, D - 0.2, D, top, top + 3);
      wallU('plaster', bs, be, cw, cw + 0.2, top, top + 3, [[bs + bw / 2 - 0.6, bs + bw / 2 + 0.6, top, top + 2.2]]);
      B('slab', bs - 0.2, be + 0.2, cw - 0.2, D + 0.2, top + 3, top + 3.2);
      inst.add('tank', P(bs + bw * 0.3, cw + (D - cw) * 0.45, top + 3.2), 0, 1.0);
      inst.add('tank', P(bs + bw * 0.7, cw + (D - cw) * 0.45, top + 3.2), 0, 1.0);
    }
  }
  B('plaster', u0, u1, 0, 0.18, top, top + 1.05); B('plaster', u0, u1, D - 0.18, D, top, top + 1.05);
  B('plaster', u0, u0 + 0.18, 0, D, top, top + 1.05); B('plaster', u1 - 0.18, u1, 0, D, top, top + 1.05);
  B('cap', u0 - 0.05, u1 + 0.05, -0.05, 0.23, top + 1.05, top + 1.12, false);
  B('cap', u0 - 0.05, u1 + 0.05, D - 0.23, D + 0.05, top + 1.05, top + 1.12, false);
  // rooftop life: tanks on stands, potted plants, a solar array on some blocks
  const nT = Math.max(1, Math.floor((u1 - u0) / 18));
  for (let k = 0; k < nT; k++) {
    const u = u0 + (k + 0.5) * (u1 - u0) / nT;
    B('cap', u - 1.2, u + 1.2, D * 0.55 - 0.9, D * 0.55 + 0.9, top, top + 0.6);
    inst.add('tank', P(u - 0.6, D * 0.55, top + 0.6), 0, 1.1); inst.add('tank', P(u + 0.6, D * 0.55, top + 0.6), 0, 1.1);
  }
  if (spec.roofGarden || spec.id === 'W2') {
    for (let u = u0 + 2; u < u1 - 2; u += 1.4) {
      inst.add('pot', P(u, D - 0.9, top), rand() * 6, rnd(0.8, 1.2));
      if (rand() < 0.6) inst.add('pot', P(u + 0.7, 0.9, top), rand() * 6, rnd(0.8, 1.2));
    }
    const um = (u0 + u1) / 2;
    B('dirt', um - 9, um + 9, cw + 1, D - 2.2, top, top + 0.4); // raised kitchen-garden bed
    for (let u = um - 8.4; u < um + 8.5; u += 0.9) for (let d = cw + 1.4; d < D - 2.4; d += 0.9) inst.add('shrub', P(u + rnd(-0.2, 0.2), d, top + 0.4), rand() * 6, rnd(0.35, 0.6));
  }
  if (spec.id === 'S' || spec.id === 'E1') {
    for (let u = u0 + 4; u < u1 - 6; u += 2.4) inst.add('solar', P(u, cw + 1.6, top + 0.3), yawU, 1);
  }
  if (spec.hero) heroFacade(spec, B, P, batch, u0, u1, D, dirD, floors);
  if (spec.id === 'S') {
    const c = P((u0 + u1) / 2, -0.25, floorLevel(1) - 0.55);
    batch.vquad('signS', c.x, c.y, c.z, 14, 1.8, -dirD[0], -dirD[1]);
  }
}

function roomKind(spec, f, i) {
  if (spec.id === 'W2' && f >= 1 && f <= 3) return 'lab';
  if (spec.id === 'E2' && f === 1) return 'library';
  if (spec.id === 'E3' && f === 0) return 'canteen';
  if (spec.id === 'E3' && f === 1) return 'office';
  if (spec.id === 'E2' && f === 2) return 'computer';
  return 'class';
}

// generic wall-with-openings generator along one axis
function wallGen(a0, a1, h0, h1, ops, emit) {
  const cuts = new Set([a0, a1]);
  for (const o of ops) { cuts.add(Math.min(Math.max(o[0], a0), a1)); cuts.add(Math.min(Math.max(o[1], a0), a1)); }
  const xs = [...cuts].sort((p, q) => p - q);
  for (let i = 0; i < xs.length - 1; i++) {
    const s = xs[i], e = xs[i + 1], mid = (s + e) / 2;
    if (e - s < 1e-3) continue;
    const cov = ops.filter((o) => o[0] < mid && o[1] > mid).sort((p, q) => p[2] - q[2]);
    let cur = h0;
    for (const o of cov) { if (o[2] > cur) emit(s, e, cur, Math.min(o[2], h1)); cur = Math.max(cur, o[3]); }
    if (cur < h1) emit(s, e, cur, h1);
  }
}

function stairs(B, bs, be, cw, D, L, toRoof) {
  const bw = be - bs, n = 10, rise = H / 2 / n, dA = cw + 2.0, dB = D - 1.5, run = (dB - dA) / n;
  for (let i = 0; i < n; i++) {
    B('cap', bs + 0.35, bs + bw / 2 - 0.1, dA + i * run, dA + (i + 1) * run, L + i * rise - 0.12, L + (i + 1) * rise, false);
    B('cap', bs + bw / 2 + 0.1, be - 0.35, dB - (i + 1) * run, dB - i * run, L + H / 2 + i * rise - 0.12, L + H / 2 + (i + 1) * rise, false);
  }
  B('slab', bs + 0.3, be - 0.3, dB, D - 0.25, L + H / 2 - 0.18, L + H / 2);
  B('interior', bs + bw / 2 - 0.1, bs + bw / 2 + 0.1, dA, dB, L, L + H - 0.25);
  B('metal', bs + 0.35, bs + bw / 2 - 0.1, dA, dB, L + 1.0, L + 1.05, false);
}

// ground-floor lobby of the hero block: pilotis, cars, lattice screen, terracotta plaque, reception
function lobby(spec, B, P, batch, inst, u0, u1, D, cw, L, ceil, dirD, yawU) {
  const um = (u0 + u1) / 2;
  B('interior', u0 + 1.2, um - 2.2, cw + 0.4, cw + 0.6, L, ceil); // back wall with notice boards
  B('interior', um + 2.2, u1 - 1.2, cw + 0.4, cw + 0.6, L, ceil);
  const nb = P(um - 6, cw + 0.62, L + 1.6); batch.vquad('notice', nb.x, nb.y, nb.z, 3.2, 1.6, dirD[0], dirD[1]);
  const nb2 = P(um + 6, cw + 0.62, L + 1.6); batch.vquad('notice', nb2.x, nb2.y, nb2.z, 3.2, 1.6, dirD[0], dirD[1]);
  // jali screen and terracotta plaque standing in the portico (seen in photos)
  B('plaster', um - 0.3, um + 2.3, D - 1.6, D - 1.4, L, L + 0.15);
  const lt = P(um + 1.0, D - 1.5, L + 1.4); batch.vquad('lattice', lt.x, lt.y, lt.z, 2.4, 2.4, dirD[0], dirD[1]);
  B('brick', um - 3.2, um - 0.6, D - 1.6, D - 1.4, L, L + 1.0);
  const tc = P(um - 1.9, D - 1.38, L + 1.8); batch.vquad('terracotta', tc.x, tc.y, tc.z, 2.4, 1.6, dirD[0], dirD[1]);
  B('woodDark', um - 1.2, um + 1.2, cw + 1.2, cw + 1.8, L, L + 1.05); // reception desk
  // cars parked under the building
  inst.add('car', P(u0 + 3, D - 3.5, L), yawU + Math.PI / 2, 1, 0);
  inst.add('car', P(u1 - 3, D - 3.5, L), yawU + Math.PI / 2, 1, 1);
  inst.add('car', P(u1 - 6.2, D - 3.8, L), yawU + Math.PI / 2, 1, 2);
}

// front facade of the hero block: mural band, big blue name sign, logo
function heroFacade(spec, B, P, batch, u0, u1, D, dirD, floors) {
  const um = (u0 + u1) / 2, nx = -dirD[0], nz = -dirD[1];
  // the facade (exterior) faces +d, so outward normal is +dirD
  const out = [dirD[0], dirD[1]];
  const m = P(um, D + 0.03, floorLevel(1) - 0.7); batch.vquad('mural', m.x, m.y, m.z, u1 - u0 - 1.6, 1.2, out[0], out[1]);
  B('plaster', u0 + 0.5, u1 - 0.5, D, D + 1.0, floorLevel(3) - 0.3, floorLevel(3) + 0.05);
  const s = P(um, D + 1.02, floorLevel(3) - 1.15); batch.vquad('signMain', s.x, s.y, s.z, 17, 2.1, out[0], out[1]);
  B('blue', u0 + 1.2, u1 - 1.2, D + 0.9, D + 1.0, floorLevel(3) - 2.25, floorLevel(3) - 0.05, false);
  // parapet crown with logo
  const top = floorLevel(floors);
  B('plaster', um - 2.2, um + 2.2, D - 0.3, D, top, top + 3.2);
  const lg = P(um, D + 0.02, top + 1.8); batch.vquad('logo', lg.x, lg.y, lg.z, 2.4, 2.4, out[0], out[1]);
}

function buildTower(box, batch) {
  const { x0, x1, n0, n1, h } = TOWER;
  box('plaster', x0, x1, 0, h, n0, n1);
  // window bands on the west (road) face and motto/name signs like the photo
  for (let f = 0; f < 7; f++) {
    const L = floorLevel(f);
    for (let n = n0 + 1.5; n < n1 - 1.5; n += 2.7) {
      box('glass', x0 - 0.02, x0 - 0.01, L + 1.0, L + 2.4, n, n + 1.8, false);
      box('frame', x0 - 0.06, x0 - 0.0, L + 0.95, L + 1.0, n, n + 1.8, false);
      box('plaster', x0 - 0.6, x0, L + 2.45, L + 2.55, n - 0.2, n + 2.0, false);
    }
  }
  const nm = (n0 + n1) / 2;
  batch.vquad('signTower', x0 - 0.05, h - 1.4, -nm, 10.5, 1.65, -1, 0);
  batch.vquad('signMotto', x0 - 0.05, floorLevel(3) + 0.2, -nm, 10.5, 1.45, -1, 0);
  box('cap', x0 - 0.2, x1 + 0.2, h, h + 0.25, n0 - 0.2, n1 + 0.2);
}

// ---------------------------------------------------------------- grounds
function buildGrounds(batch, box, ground, inst) {
  // base earth everywhere inside the wall, then layered surfaces each raised a few cm (no z-fighting)
  const g = (k, xa, xb, na, nb, top) => ground(k, xa, xb, na, nb, 0, top, false);
  g('dirt', -40, 49, -129, 81, 0.02);
  // playground (unique worn texture) with kerb
  const F = FIELD;
  box('cap', F.x0 - 0.3, F.x1 + 0.3, 0, 0.12, F.n0 - 0.3, F.n1 + 0.3, false);
  batch.quad('field', F.x0, -F.n1, F.x1, -F.n0, 0.125);
  // assembly plaza and courts
  g('paving', -32, 41, -10, 29.5, 0.1);
  for (const c of COURTS) { box('cap', c.x0 - 0.15, c.x1 + 0.15, 0.1, 0.16, c.n0 - 0.15, c.n1 + 0.15, false); batch.quad('court', c.x0, -c.n1, c.x1, -c.n0, 0.165, true); }
  // driveway from the west gate along the building fronts (stops short of the mosque)
  g('asphalt', -36, 29.5, 18, 24.5, 0.115);
  // courtyard: lawn, paths and a turf court
  g('grass', -19.5, 22, 40.5, 66.5, 0.06);
  g('paving', -19.5, 22, 52.5, 55.5, 0.1); g('paving', -0.5, 2.5, 40.5, 66.5, 0.1);
  box('cap', -2.2, 13.2, 0.06, 0.14, 49.8, 58.2, false); batch.quad('turf', -2, -58, 13, -50, 0.145, true);
  // west strip lawn (Shaheed Minar garden) and tree belts on earth
  g('grass', -34, -22.5, -100, 16, 0.05);
  g('grass', 32, 45, -102, -12, 0.05);
  g('grass', -22, 40, -103.8, -102.5, 0.05);
  // south service road and north sidewalk
  g('paving', -25, 47, -127.5, -118, 0.08);
  g('paving', -38, 43.5, 77.5, 79.8, 0.08);
  // front gardens with clipped shrubs (photo: row of round shrubs in front of the main block)
  g('grass', -28, -2.5, 24.5, 29.8, 0.13); g('grass', 18.5, 30, 24.5, 29.8, 0.13);
  for (let x = -27.3; x < 30; x += 1.6) if (x < -2.8 || x > 18.8) inst.add('shrub', new THREE.Vector3(x, 0.13, -25.4), rand() * 6, rnd(0.8, 1.0));
  // assembly stage with the national flag, right in front of the main entrance
  box('cap', 3, 11, 0.1, 0.7, 12.8, 16.6, true);
  box('cap', 3.6, 10.4, 0.7, 0.75, 13.3, 16.2, false);
  inst.add('flagpole', new THREE.Vector3(7, 0.75, -15.6), 0, 1);
  // basketball hoops (2 per court), football goals, cricket stumps
  for (const c of COURTS) {
    const nm = (c.n0 + c.n1) / 2;
    inst.add('hoop', new THREE.Vector3(c.x0 + 0.3, 0.165, -nm), 0, 1);
    inst.add('hoop', new THREE.Vector3(c.x1 - 0.3, 0.165, -nm), Math.PI, 1);
  }
  const fx = (F.x0 + F.x1) / 2;
  inst.add('goal', new THREE.Vector3(fx, 0.125, -(F.n1 - 2)), 0, 1);
  inst.add('goal', new THREE.Vector3(fx, 0.125, -(F.n0 + 2)), Math.PI, 1);
  // benches facing the field and in the courtyard
  for (let x = -18; x <= 30; x += 6) inst.add('parkbench', new THREE.Vector3(x + 1.5, 0.1, 5.6), Math.PI / 2, 1);
  for (let x = -14; x <= 18; x += 8) inst.add('parkbench', new THREE.Vector3(x, 0.06, -47), -Math.PI / 2, 1);
  // lamp posts along the field edge and the west strip
  for (let x = -26; x <= 38; x += 12) inst.add('lamp', new THREE.Vector3(x, 0.1, 7.2), -Math.PI / 2, 1);
  for (let n = -95; n <= 0; n += 15) inst.add('lamp', new THREE.Vector3(-23.2, 0.05, -n), 0, 1);
  // bicycles and a rickshaw at the gate, dustbins
  for (let i = 0; i < 8; i++) inst.add('cycle', new THREE.Vector3(-30 + i * 0.55, 0.1, -27.5), 0.25, 1);
  for (const [x, n] of [[-24, 16], [31, 16], [1.5, 16], [-20, -5], [33, -40], [-5, 52], [14, 52]]) inst.add('bin', new THREE.Vector3(x, 0.1, -n), 0, 1);
}

// ---------------------------------------------------------------- boundary wall & gates
function buildBoundary(batch, box, inst) {
  const Hh = 2.3, t = 0.3;
  const segs = [];
  for (let i = 0; i < BOUNDARY.length; i++) segs.push([BOUNDARY[i], BOUNDARY[(i + 1) % BOUNDARY.length]]);
  const gaps = [ // [segment index, along-from, along-to] in metres
    [4, null, null],
  ];
  for (const [a, b] of segs) {
    const dx = b[0] - a[0], dn = b[1] - a[1], len = Math.hypot(dx, dn);
    const ry = Math.atan2(dn, dx); // rotation of the wall's local x toward b (three: z = -n)
    const openings = [];
    // west gate opening, south gate opening, north pedestrian gate
    if (Math.abs(dx) < 15 && a[1] > 0 && b[1] > 0) { /* north-west diagonal handled below */ }
    const isWest = a[0] < -20 && b[0] < -20, isSouth = a[1] < -120 && b[1] < -120, isNorth = a[1] > 70 && b[1] > 70;
    const proj = (n) => (n - a[1]) / dn * len;
    if (isWest && dn !== 0 && Math.min(a[1], b[1]) < GATE_W.n0 && Math.max(a[1], b[1]) > GATE_W.n1) openings.push([proj(GATE_W.n0), proj(GATE_W.n1)].sort((p, q) => p - q));
    if (isSouth) openings.push([(GATE_S.x0 - a[0]) / dx * len, (GATE_S.x1 - a[0]) / dx * len].sort((p, q) => p - q));
    if (isNorth) openings.push([(-1 - a[0]) / dx * len, (1.5 - a[0]) / dx * len].sort((p, q) => p - q));
    const pieces = []; let s = 0;
    for (const [o0, o1] of openings.sort((p, q) => p[0] - q[0])) { pieces.push([s, o0]); s = o1; }
    pieces.push([s, len]);
    for (const [p0, p1] of pieces) {
      if (p1 - p0 < 0.05) continue;
      const mid = (p0 + p1) / 2, cx = a[0] + dx / len * mid, cn = a[1] + dn / len * mid, L = p1 - p0;
      batch.obox('brick', cx, Hh / 2, -cn, L, Hh, t, ry);
      batch.obox('cap', cx, Hh + 0.05, -cn, L + 0.02, 0.1, t + 0.1, ry);
      // pillars every 3 m and an MS grille on top
      for (let d = p0; d <= p1 + 0.01; d += 3) {
        const px = a[0] + dx / len * d, pn = a[1] + dn / len * d;
        batch.obox('brick', px, (Hh + 0.5) / 2, -pn, 0.5, Hh + 0.5, 0.5, ry);
        batch.obox('cap', px, Hh + 0.55, -pn, 0.6, 0.1, 0.6, ry);
      }
      for (let d = p0 + 0.15; d < p1; d += 0.2) {
        const px = a[0] + dx / len * d, pn = a[1] + dn / len * d;
        batch.obox('grille', px, Hh + 0.45, -pn, 0.025, 0.7, 0.025, ry);
      }
      batch.obox('grille', cx, Hh + 0.78, -cn, L, 0.04, 0.04, ry);
    }
  }
  // main gate (west): blue gate tower with emblem + maroon motto board, sliding MS gates
  const gx = westX((GATE_W.n0 + GATE_W.n1) / 2);
  box('blueLight', gx - 1.4, gx + 1.4, 0, 8.5, GATE_W.n1, GATE_W.n1 + 3.2);
  box('whiteMetal', gx - 1.5, gx + 1.5, 8.5, 8.8, GATE_W.n1 - 0.1, GATE_W.n1 + 3.3);
  box('blueLight', gx - 1.1, gx + 1.1, 0, 6.2, GATE_W.n0 - 2.2, GATE_W.n0);
  box('maroon', gx - 1.6, gx + 0.6, 4.6, 6.0, GATE_W.n0 - 0.5, GATE_W.n1 + 0.4);
  batch.vquad('signGate', gx - 1.62, 5.3, -(GATE_W.n0 + GATE_W.n1) / 2, GATE_W.n1 - GATE_W.n0 + 0.6, 1.3, -1, 0);
  batch.vquad('logo', gx - 1.42, 7.0, -(GATE_W.n1 + 1.6), 2.2, 2.2, -1, 0);
  batch.vquad('signGateEn', gx - 1.42, 3.0, -(GATE_W.n1 + 1.6), 3.1, 0.5, -1, 0);
  for (let n = GATE_W.n0 + 0.2; n < GATE_W.n0 + 3.2; n += 0.14) box('grille', gx - 0.05, gx + 0.05, 0.1, 2.0, n, n + 0.03, false);
  box('grille', gx - 0.06, gx + 0.06, 0.1, 0.18, GATE_W.n0, GATE_W.n0 + 3.3, false);
  box('grille', gx - 0.06, gx + 0.06, 1.9, 2.0, GATE_W.n0, GATE_W.n0 + 3.3, false);
  // guard booth
  box('plasterWarm', gx + 1.2, gx + 3.4, 0, 2.6, GATE_W.n1 + 3.3, GATE_W.n1 + 5.3);
  box('cap', gx + 1.0, gx + 3.6, 2.6, 2.8, GATE_W.n1 + 3.1, GATE_W.n1 + 5.5);
  // south gate pillars
  for (const x of [GATE_S.x0, GATE_S.x1]) { box('brick', x - 0.5, x + 0.5, 0, 3.4, -128.5, -127.5); box('cap', x - 0.6, x + 0.6, 3.4, 3.6, -128.6, -127.4); }
}

// ---------------------------------------------------------------- mosque & Shaheed Minar
function buildMosque(scene, group, box, batch, mats) {
  const { x0, x1, n0, n1 } = MOSQUE, h = 5.2;
  box('plinth', x0 - 0.5, x1 + 0.5, 0, 0.6, n0 - 0.5, n1 + 0.5);
  wallGen(x0, x1, 0.6, h, [[x0 + 1.5, x0 + 3.2, 1.4, 3.8], [x0 + 4.5, x0 + 6.5, 0.6, 3.4], [x1 - 3.2, x1 - 1.5, 1.4, 3.8]], (a, b, c, d) => box('plaster', a, b, c, d, n0, n0 + 0.3));
  wallGen(x0, x1, 0.6, h, [[x0 + 2, x0 + 3.5, 1.4, 3.8], [x1 - 3.5, x1 - 2, 1.4, 3.8]], (a, b, c, d) => box('plaster', a, b, c, d, n1 - 0.3, n1));
  wallGen(n0, n1, 0.6, h, [[n0 + 2, n0 + 4, 1.4, 3.8], [n1 - 4, n1 - 2, 1.4, 3.8]], (a, b, c, d) => box('plaster', x1 - 0.3, x1, c, d, a, b));
  box('plaster', x0, x0 + 0.3, 0.6, h, n0, n1); // qibla wall faces west (Mecca from Dhaka)
  box('woodDark', x0 + 0.3, x0 + 0.6, 0.6, 1.6, (n0 + n1) / 2 + 0.8, (n0 + n1) / 2 + 1.6); // minbar
  box('green', x0 + 0.31, x0 + 0.33, 0.6, 3.2, (n0 + n1) / 2 - 0.7, (n0 + n1) / 2 + 0.7, false); // mihrab panel
  box('floor', x0, x1, 0.6, 0.62, n0, n1, false);
  box('slab', x0 - 0.6, x1 + 0.6, h, h + 0.35, n0 - 0.6, n1 + 0.6);
  box('green', x0 - 0.62, x1 + 0.62, h + 0.1, h + 0.25, n0 - 0.62, n1 + 0.62, false);
  // glass in window openings + green carpet
  box('glass', x0 + 1.5, x0 + 3.2, 1.4, 3.8, n0 + 0.14, n0 + 0.16, false); box('glass', x1 - 3.2, x1 - 1.5, 1.4, 3.8, n0 + 0.14, n0 + 0.16, false);
  box('green', x0 + 0.5, x1 - 0.5, 0.62, 0.64, n0 + 0.5, n1 - 0.5, false);
  // dome + minaret
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.2, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), mats.whiteMetal);
  dome.position.set((x0 + x1) / 2, h + 0.35, -(n0 + n1) / 2); dome.castShadow = true; group.add(dome);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.8, 32), mats.plaster); drum.position.set(dome.position.x, h + 0.35, dome.position.z); group.add(drum);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.4, 8), mats.metal); fin.position.set(dome.position.x, h + 4.2, dome.position.z); group.add(fin);
  const mx = x0 + 0.9, mn = n1 + 0.9;
  const mn1 = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 13, 12), mats.plaster); mn1.position.set(mx, 6.5, -mn); mn1.castShadow = true; group.add(mn1);
  const bal = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.3, 12), mats.cap); bal.position.set(mx, 10.5, -mn); group.add(bal);
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.green); cup.position.set(mx, 13, -mn); group.add(cup);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 1.1, 8), mats.metal); cone.position.set(mx, 14.2, -mn); group.add(cone);
  batch.vquad('signMosque', (x0 + x1) / 2, h - 0.6, -(n0 - 0.02), 7, 1.0, 0, 1);
  // wudu (ablution) bench on the east side
  box('cap', x1 + 1.6, x1 + 2.2, 0, 0.8, n0 + 1, n1 - 1);
  for (let n = n0 + 1.5; n < n1 - 1; n += 1.1) box('metal', x1 + 1.75, x1 + 1.9, 0.8, 1.1, n - 0.03, n + 0.03, false);
}

function buildMinar(group, box, mats) {
  // Shaheed Minar replica: stepped plinth, five white frames (centre one bowed), red sun disc
  const { x, n } = MINAR, g = new THREE.Group();
  g.position.set(x, 0.1, -n); g.rotation.y = Math.PI / 2; group.add(g); // faces east toward the plaza
  const add = (geo, mat, px, py, pz, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.rotation.x = rx; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  for (let s = 0; s < 3; s++) add(new THREE.BoxGeometry(11 - s * 1.2, 0.3, 6.5 - s * 0.9), mats.cap, 0, 0.15 + s * 0.3, 0);
  const frame = (w, h, px, pz, bow = 0) => {
    const f = new THREE.Group(); f.position.set(px, 0.9, pz); g.add(f);
    const post = new THREE.BoxGeometry(0.22, h, 0.22), bar = new THREE.BoxGeometry(w, 0.18, 0.18);
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(post, mats.whiteMetal); p.position.set(sx * w / 2, h / 2, 0); p.castShadow = true; f.add(p); }
    for (let k = 0.2; k < 1.0; k += 0.2) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.06), mats.grille); b.position.set(0, h * k, 0); f.add(b); }
    const top = new THREE.Mesh(bar, mats.whiteMetal); top.position.set(0, h, 0); f.add(top);
    if (bow) { // the bowed head of the mother figure
      const head = new THREE.Group(); head.position.set(0, h, 0); head.rotation.x = bow; f.add(head);
      for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, h * 0.35, 0.22), mats.whiteMetal); p.position.set(sx * w / 2, h * 0.175, 0); head.add(p); }
      const t = new THREE.Mesh(bar, mats.whiteMetal); t.position.set(0, h * 0.35, 0); head.add(t);
    }
  };
  frame(2.0, 4.6, 0, 0.6, 0.55);
  frame(1.2, 3.6, -1.9, 0.9); frame(1.2, 3.6, 1.9, 0.9);
  frame(1.0, 2.9, -3.3, 1.3); frame(1.0, 2.9, 3.3, 1.3);
  add(new THREE.CircleGeometry(2.1, 40), mats.red, 0, 3.6, -1.2).material = mats.red;
  add(new THREE.CylinderGeometry(2.15, 2.15, 0.1, 40), mats.red, 0, 3.6, -1.28, Math.PI / 2);
}

// ---------------------------------------------------------------- classroom furniture
function furnishRooms(rooms, batch, inst) {
  let v = 0;
  for (const r of rooms) {
    const { bs, be, d0, d1, L, ceil, P, yawU, dirU, kind } = r;
    const len = be - bs - 0.2, dep = d1 - d0, dm = (d0 + d1) / 2;
    // lights and fans for every room
    for (const fu of [0.3, 0.7]) inst.add('fan', P(bs + 0.1 + len * fu, dm, ceil), 0, 1);
    for (const fu of [0.25, 0.75]) {
      const a = P(bs + 0.1 + len * fu, d0 + 0.08, ceil - 0.35), b = P(bs + 0.1 + len * fu, d1 - 0.08, ceil - 0.35);
      inst.add('tube', a, yawU + Math.PI / 2, 1); inst.add('tube', b, yawU + Math.PI / 2, 1);
    }
    // painted dado band (oil-paint skirting) on all four walls of the room
    const rbox = (k, ua, ub, da, db, h0, h1) => { const a = P(ua, da, h0), b = P(ub, db, h1); batch.box(k, Math.min(a.x, b.x), h0, Math.min(a.z, b.z), Math.max(a.x, b.x), h1, Math.max(a.z, b.z), false); };
    rbox('dado', bs + 0.1, be - 0.1, d0, d0 + 0.015, L, L + 1.1);
    rbox('dado', bs + 0.1, be - 0.1, d1 - 0.015, d1, L, L + 1.1);
    rbox('dado', bs + 0.1, bs + 0.115, d0, d1, L, L + 1.1);
    rbox('dado', be - 0.115, be - 0.1, d0, d1, L, L + 1.1);
    if (kind === 'canteen') {
      for (let u = bs + 1.2; u < be - 1; u += 2.2) for (let d = d0 + 1.2; d < d1 - 0.8; d += 2.4) { inst.add('table', P(u, d, L), yawU, 1); }
      continue;
    }
    if (kind === 'library') {
      for (let u = bs + 0.9; u < be - 0.6; u += 1.6) inst.add('shelf', P(u, d0 + 0.3, L), yawU, 1);
      for (let u = bs + 1.5; u < be - 1; u += 2.4) inst.add('table', P(u, dm + 1.0, L), yawU, 1);
      continue;
    }
    if (kind === 'lab' || kind === 'computer') {
      for (let d = d0 + 1.3; d < d1 - 0.9; d += 2.0) {
        const a = P(bs + 0.9, d - 0.35, L + 0.9), b = P(be - 2.4, d + 0.35, L);
        batch.box(kind === 'lab' ? 'cap' : 'woodDark', Math.min(a.x, b.x), L, Math.min(a.z, b.z), Math.max(a.x, b.x), L + 0.9, Math.max(a.z, b.z), false);
        for (let u = bs + 1.2; u < be - 2.6; u += 1.1) inst.add(kind === 'lab' ? 'flask' : 'pc', P(u, d, L + 0.9), yawU, 1);
      }
    } else {
      // classic Bangladeshi high-bench + desk pairs, students face the board at the +u end
      r.benches = [];
      for (let u = bs + 0.9; u < be - 2.7; u += 1.0)
        for (let d = d0 + 0.9; d <= d1 - 0.9; d += 2.05) { const p = P(u, d, L); inst.add('bench', p, yawU, 1, 1); r.benches.push({ pos: p, yaw: yawU }); }
    }
    // board wall: blackboard, dais, teacher's table and chair
    const bwU = be - 0.1 - 0.015;
    const bc = P(bwU, dm, L + 1.65);
    batch.vquad('board' + (v++ % 4), bc.x, bc.y, bc.z, Math.min(3.6, dep - 1.2), 1.3, -dirU[0], -dirU[1]);
    const f0 = P(bwU, dm - 1.9, L + 0.95), f1 = P(bwU + 0.01, dm + 1.9, L + 1.0);
    batch.box('woodDark', Math.min(f0.x, f1.x) - 0.01, L + 0.95, Math.min(f0.z, f1.z) - 0.01, Math.max(f0.x, f1.x) + 0.01, L + 1.0, Math.max(f0.z, f1.z) + 0.01, false);
    const da = P(be - 2.1, d0 + 0.3, L), db = P(be - 0.1, d1 - 0.3, L + 0.18);
    batch.box('woodDark', Math.min(da.x, db.x), L, Math.min(da.z, db.z), Math.max(da.x, db.x), L + 0.18, Math.max(da.z, db.z), false);
    inst.add('teacher', P(be - 1.3, dm + 0.8, L + 0.18), yawU + Math.PI, 1);
    // notice board on the back wall
    const nb = P(bs + 0.115, dm, L + 1.7);
    batch.vquad('notice', nb.x, nb.y, nb.z, 1.8, 1.1, dirU[0], dirU[1]);
  }
}

// ---------------------------------------------------------------- instanced props
class Instancer {
  constructor() { this.items = new Map(); this.fans = null; }
  add(kind, pos, yaw = 0, s = 1, variant = 0) {
    if (!this.items.has(kind)) this.items.set(kind, []);
    this.items.get(kind).push({ pos, yaw, s, variant });
  }
  build(mats, parent) {
    const lib = propLibrary(mats);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [kind, list] of this.items) {
      const parts = lib[kind]; if (!parts) continue;
      for (const part of parts) {
        const subset = part.variant === undefined ? list : list.filter((it) => it.variant === part.variant);
        if (!subset.length) continue;
        const im = new THREE.InstancedMesh(part.geo, part.mat, subset.length);
        subset.forEach((it, i) => { q.setFromAxisAngle(up, it.yaw); sc.setScalar(it.s); m4.compose(it.pos, q, sc); im.setMatrixAt(i, m4); });
        im.castShadow = part.cast ?? true; im.receiveShadow = true; im.name = kind;
        im.computeBoundingSphere();
        parent.add(im);
        if (kind === 'fan' && part.spin) this.fans = { mesh: im, list: subset };
      }
    }
  }
}

// Low-poly prop models; each prop is 1..n parts (geometry + material) sharing instance matrices.
function propLibrary(m) {
  const bx = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const cyl = (r0, r1, h, seg, x = 0, y = 0, z = 0) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z);
  const merge = (arr) => mergeGeometries(arr.map((g) => g.index ? g.toNonIndexed() : g));
  const P = (geo, mat, extra = {}) => ({ geo, mat, ...extra });

  // student bench + desk (local +X = facing the board)
  const benchWood = merge([bx(0.42, 0.04, 1.5, 0.28, 0.78, 0), bx(0.04, 0.42, 1.5, 0.48, 0.56, 0), bx(0.3, 0.04, 1.5, -0.25, 0.45, 0), bx(0.04, 0.4, 1.5, -0.42, 0.68, 0)]);
  const benchLegs = merge([-0.7, 0.7].flatMap((z) => [bx(0.05, 0.78, 0.05, 0.45, 0.39, z), bx(0.05, 0.78, 0.05, 0.1, 0.39, z), bx(0.05, 0.45, 0.05, -0.37, 0.225, z), bx(0.05, 0.45, 0.05, -0.12, 0.225, z), bx(0.9, 0.04, 0.04, 0.0, 0.12, z)]));
  const fanGeo = merge([cyl(0.02, 0.02, 0.5, 6, 0, -0.25, 0), cyl(0.12, 0.12, 0.12, 12, 0, -0.55, 0), bx(0.6, 0.012, 0.11, 0.42, -0.56, 0), bx(0.6, 0.012, 0.11, 0.42, -0.56, 0).rotateY(2.094), bx(0.6, 0.012, 0.11, 0.42, -0.56, 0).rotateY(4.189)]);
  const carBody = merge([bx(4.3, 0.75, 1.75, 0, 0.6, 0), bx(2.3, 0.6, 1.6, -0.2, 1.25, 0)]);
  const wheels = merge([[-1.35, 0.8], [1.35, 0.8], [-1.35, -0.8], [1.35, -0.8]].map(([x, z]) => cyl(0.33, 0.33, 0.22, 14).rotateX(Math.PI / 2).translate(x, 0.33, z)));
  const carGlass = merge([bx(2.0, 0.5, 1.62, -0.2, 1.25, 0)]);
  const carMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.6 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f7a2e, roughness: 0.9 });
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xd64a2a, roughness: 0.8 });
  const flagMat = new THREE.MeshStandardMaterial({ map: T.flagBD(), side: THREE.DoubleSide, roughness: 0.8 });
  const netMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.9, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  const rim = new THREE.MeshStandardMaterial({ color: 0xd2521f, roughness: 0.5, metalness: 0.4 });
  const glassC = new THREE.MeshStandardMaterial({ color: 0x223038, roughness: 0.1, metalness: 0.4 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
  const screen = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x1b3550, emissiveIntensity: 0.6 });
  const books = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const bookGeo = (() => {
    const arr = [];
    for (let s = 0; s < 5; s++) for (let k = 0; k < 14; k++) {
      const h = rnd(0.22, 0.32), g = bx(0.18, h, 0.055, 0, 0.2 + s * 0.4 + h / 2, -0.65 + k * 0.095);
      const c = new THREE.Color().setHSL(rand(), 0.5, rnd(0.25, 0.55), THREE.SRGBColorSpace), col = [];
      for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); arr.push(g);
    }
    return mergeGeometries(arr.map((g) => g.toNonIndexed()));
  })();

  return {
    bench: [P(benchWood, m.wood, { cast: false }), P(benchLegs, m.metal, { cast: false })],
    fan: [P(fanGeo, m.whiteMetal, { cast: false, spin: true })],
    tube: [P(bx(0.06, 0.05, 1.2), m.tube, { cast: false })],
    door: [P(bx(0.04, 2.15, 1.05, 0, 1.075, 0.53), m.woodDark, { cast: false })],
    teacher: [P(merge([bx(1.2, 0.05, 0.6, 0, 0.75, 0), bx(0.05, 0.73, 0.55, -0.55, 0.37, 0), bx(0.05, 0.73, 0.55, 0.55, 0.37, 0), bx(0.45, 0.04, 0.45, 0, 0.45, 0.7), bx(0.45, 0.45, 0.04, 0, 0.68, 0.92)]), m.woodDark, { cast: false })],
    table: [P(merge([bx(1.6, 0.05, 0.9, 0, 0.74, 0), bx(0.06, 0.72, 0.06, -0.7, 0.36, -0.38), bx(0.06, 0.72, 0.06, 0.7, 0.36, -0.38), bx(0.06, 0.72, 0.06, -0.7, 0.36, 0.38), bx(0.06, 0.72, 0.06, 0.7, 0.36, 0.38), bx(1.5, 0.04, 0.32, 0, 0.45, 0.75), bx(1.5, 0.04, 0.32, 0, 0.45, -0.75)]), m.wood, { cast: false })],
    shelf: [P(merge([bx(0.4, 2.1, 0.04, 0, 1.05, -0.73), bx(0.4, 2.1, 0.04, 0, 1.05, 0.73), ...[0, 1, 2, 3, 4, 5].map((s) => bx(0.4, 0.03, 1.5, 0, 0.18 + s * 0.4, 0))]), m.woodDark, { cast: false }), P(bookGeo, books, { cast: false })],
    flask: [P(merge([cyl(0.05, 0.12, 0.22, 10, 0, 0.11, 0), cyl(0.03, 0.03, 0.12, 8, 0, 0.28, 0)]), new THREE.MeshStandardMaterial({ color: 0xbde6f0, transparent: true, opacity: 0.6, roughness: 0.1 }), { cast: false })],
    pc: [P(merge([bx(0.05, 0.35, 0.5, 0.0, 0.35, 0), bx(0.18, 0.04, 0.18, 0.05, 0.02, 0), bx(0.18, 0.02, 0.45, -0.3, 0.01, 0)]), m.frame, { cast: false }), P(bx(0.005, 0.3, 0.45, -0.03, 0.35, 0), screen, { cast: false })],
    car: [P(carBody, carMat(0xe8e8e8), { variant: 0 }), P(carBody, carMat(0x7d1f22), { variant: 1 }), P(carBody, carMat(0x24384f), { variant: 2 }), P(carGlass, glassC), P(wheels, tyre)],
    tank: [P(merge([cyl(0.62, 0.62, 1.4, 16, 0, 0.7, 0), cyl(0.3, 0.35, 0.15, 12, 0, 1.47, 0)]), m.tank)],
    pot: [P(cyl(0.22, 0.16, 0.35, 10, 0, 0.175, 0), m.terracotta, { cast: false }), P(new THREE.IcosahedronGeometry(0.35, 1).translate(0, 0.62, 0), leafMat)],
    shrub: [P(new THREE.IcosahedronGeometry(0.55, 1).scale(1, 0.85, 1).translate(0, 0.45, 0), new THREE.MeshStandardMaterial({ color: 0x2f6b2a, roughness: 0.95, flatShading: true }))],
    solar: [P(bx(1.0, 0.04, 2.0, 0, 0.6, 0).rotateZ(0.0).rotateX(0), new THREE.MeshStandardMaterial({ color: 0x1b2a48, roughness: 0.2, metalness: 0.5 })), P(merge([bx(0.05, 0.6, 0.05, 0.4, 0.3, 0.9), bx(0.05, 0.6, 0.05, -0.4, 0.3, 0.9), bx(0.05, 0.4, 0.05, 0.4, 0.2, -0.9), bx(0.05, 0.4, 0.05, -0.4, 0.2, -0.9)]), m.metal)],
    flagpole: [P(cyl(0.06, 0.08, 11, 10, 0, 5.5, 0), m.whiteMetal), P(new THREE.PlaneGeometry(2.4, 1.44, 12, 6).translate(1.25, 10.2, 0), flagMat, { flag: true })],
    hoop: [P(merge([cyl(0.1, 0.1, 3.0, 10, -0.9, 1.5, 0), bx(1.0, 0.1, 0.1, -0.45, 3.0, 0)]), m.metal), P(bx(0.05, 1.05, 1.8, 0, 3.4, 0), m.whiteMetal), P(new THREE.TorusGeometry(0.23, 0.02, 6, 16).rotateX(Math.PI / 2).translate(0.3, 3.05, 0), rim), P(cyl(0.23, 0.15, 0.4, 12, 0.3, 2.85, 0).scale(1, 1, 1), netMat, { cast: false })],
    goal: [P(merge([cyl(0.06, 0.06, 2.44, 8, 0, 1.22, -3.66), cyl(0.06, 0.06, 2.44, 8, 0, 1.22, 3.66), cyl(0.06, 0.06, 7.32, 8, 0, 2.44, 0).rotateX(Math.PI / 2).translate(0, 0, 0)]), m.whiteMetal), P(merge([new THREE.PlaneGeometry(7.32, 2.44).rotateY(Math.PI / 2).translate(-1.5, 1.22, 0)]), netMat, { cast: false })],
    parkbench: [P(merge([bx(0.45, 0.05, 1.8, 0, 0.45, 0), bx(0.05, 0.45, 1.8, -0.22, 0.75, 0)]), m.wood), P(merge([bx(0.4, 0.45, 0.06, 0, 0.22, -0.8), bx(0.4, 0.45, 0.06, 0, 0.22, 0.8)]), m.frame)],
    lamp: [P(merge([cyl(0.06, 0.09, 6, 8, 0, 3, 0), bx(1.2, 0.06, 0.06, 0.55, 5.95, 0)]), m.metal), P(bx(0.5, 0.12, 0.25, 1.1, 5.9, 0), m.tube, { cast: false })],
    cycle: [P(merge([new THREE.TorusGeometry(0.33, 0.03, 6, 18).translate(-0.5, 0.35, 0), new THREE.TorusGeometry(0.33, 0.03, 6, 18).translate(0.5, 0.35, 0), bx(0.9, 0.04, 0.04, 0, 0.6, 0), bx(0.04, 0.5, 0.04, -0.2, 0.6, 0), bx(0.06, 0.04, 0.4, 0.45, 0.95, 0)]).rotateY(Math.PI / 2), m.frame)],
    bin: [P(cyl(0.25, 0.2, 0.7, 12, 0, 0.35, 0), m.green)],
  };
}
