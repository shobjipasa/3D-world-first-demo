// Instanced procedural trees with wind sway: rain trees / mahogany belts, debdaru (Polyalthia)
// columns along the field, krishnachura (flame trees) and palms.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T, rand, rnd } from './tex.js';
import { FIELD, westX, eastX } from './campus.js';

const windUniform = { value: 0 };
export function updateWind(t) { windUniform.value = t; }

function swayMaterial(opts) { return addSway(new THREE.MeshStandardMaterial(opts)); }
function addSway(m, k = 1, leaf = false) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windUniform;
    // leaf cards carry crown-outward normals (baked in Blender): don't flip them on back faces
    if (leaf) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n faceDirection = 1.0;');
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ip = vec3(0.0);
      #endif
      float hgt = max(position.y - 2.0, 0.0);
      float ph = ip.x * 0.37 + ip.z * 0.23;
      transformed.x += sin(uTime * 1.3 + ph) * 0.018 * hgt + sin(uTime * 3.7 + position.y * 2.0 + ph) * 0.02;
      transformed.z += cos(uTime * 1.1 + ph * 1.3) * 0.014 * hgt;`.replaceAll('0.018', (0.018 * k).toFixed(4)).replaceAll('0.014', (0.014 * k).toFixed(4)).replaceAll('0.02;', (0.02 * k).toFixed(4) + ';'));
  };
  m.customProgramCacheKey = () => 'sway' + k + leaf;
  return m;
}

// noisy blob for canopy volumes, coloured per vertex for depth variation
// Canopy core: lumpy sphere with smooth (radial) normals so it shades like foliage, not faceted rock.
function blob(r, detail, cx, cy, cz, sy = 1, hue = [0.24, 0.3], light = [0.18, 0.34]) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position, nrm = g.attributes.normal, col = [];
  const k1 = rand() * 10, k2 = rand() * 10;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const l = Math.hypot(x, y, z) || 1;
    nrm.setXYZ(i, x / l, y / l, z / l);
    const n = 1 + 0.2 * Math.sin(x * 2.1 + k1) * Math.cos(z * 1.7 + k2) + 0.1 * Math.sin(y * 3.3 + k2);
    x *= n; y *= n * sy; z *= n;
    p.setXYZ(i, x + cx, y + cy, z + cz);
    const shade = THREE.MathUtils.clamp((y / (r * sy) + 1) / 2, 0, 1); // darker underside
    const c = new THREE.Color().setHSL(rnd(hue[0], hue[1]), rnd(0.45, 0.6), light[0] + (light[1] - light[0]) * shade * rnd(0.9, 1.05), THREE.SRGBColorSpace);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g; // polyhedra are already non-indexed
}

// Leaf cards scattered over a canopy volume: give a soft, broken silhouette.
function cards(n, r, cx, cy, cz, sy, size, tint) {
  const arr = [];
  for (let i = 0; i < n; i++) {
    const u = rand() * 2 - 1, a = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u), rr = r * rnd(0.75, 1.08);
    const px = Math.cos(a) * s * rr, py = u * rr * sy, pz = Math.sin(a) * s * rr;
    const g = new THREE.PlaneGeometry(size, size);
    g.rotateX(rnd(-1.2, 1.2)); g.rotateY(rand() * Math.PI); g.rotateZ(rnd(-0.5, 0.5));
    g.translate(px + cx, py + cy, pz + cz);
    // normals point outward from the crown centre: cards light like part of one leafy mass
    const nr = g.attributes.normal, l = Math.hypot(px, py, pz) || 1;
    for (let k = 0; k < nr.count; k++) nr.setXYZ(k, px / l, py / l, pz / l);
    const c = new THREE.Color(tint).offsetHSL(rnd(-0.02, 0.02), rnd(-0.05, 0.05), rnd(-0.06, 0.04)), col = [];
    for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b);
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    arr.push(g);
  }
  return arr;
}

function trunk(h, r0, r1, bend = 0) {
  const g = new THREE.CylinderGeometry(r1, r0, h, 9, 6, true).translate(0, h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + bend * (y / h) ** 2); }
  g.computeVertexNormals();
  return g;
}

function branchSet(n, y0, len, r) {
  const arr = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(), tilt = rnd(0.6, 1.0);
    const b = new THREE.CylinderGeometry(r * 0.4, r, len, 6).translate(0, len / 2, 0);
    b.rotateZ(tilt); b.rotateY(a); b.translate(0, y0 + rnd(-0.5, 0.5), 0);
    arr.push(b);
  }
  return arr;
}

function variants() {
  const V = {};
  // rain tree / mahogany: wide umbrella crown
  V.rain = [0, 1, 2].map(() => {
    const h = rnd(6, 8);
    const wood = mergeGeometries([trunk(h, 0.45, 0.3, rnd(-0.6, 0.6)), ...branchSet(5, h * 0.75, 3.5, 0.22)]);
    const leaves = [], cs = [];
    for (let i = 0; i < 9; i++) {
      const a = rand() * 6.28, d = rnd(0, 3.6), r = rnd(2.2, 3.2), x = Math.cos(a) * d, y = h + rnd(0.6, 2.4), z = Math.sin(a) * d;
      leaves.push(blob(r * 0.72, 2, x, y, z, 0.6, [0.23, 0.28], [0.12, 0.3]));
      cs.push(...cards(34, r, x, y, z, 0.6, 1.8, 0x4f8a36));
    }
    return { wood, leaves: mergeGeometries(leaves), cards: mergeGeometries(cs), h };
  });
  // debdaru (Polyalthia longifolia, "false ashoka"): narrow drooping column
  V.debdaru = [0, 1].map(() => {
    const h = rnd(9, 11);
    const wood = trunk(h, 0.18, 0.08);
    const leaves = [], cs = [];
    for (let i = 0; i < 9; i++) {
      const t = i / 8, y = 1.2 + t * (h - 1.2), r = (1 - t) * 1.25 + 0.3;
      leaves.push(blob(r * 0.7, 1, rnd(-0.1, 0.1), y, rnd(-0.1, 0.1), 0.9, [0.26, 0.32], [0.1, 0.24]));
      cs.push(...cards(Math.round(10 + r * 14), r, 0, y, 0, 0.9, 1.0, 0x2f6a2a));
    }
    return { wood, leaves: mergeGeometries(leaves), cards: mergeGeometries(cs), h };
  });
  // krishnachura (Delonix regia): flat umbrella crown speckled with red blossom
  V.flame = [0, 1].map(() => {
    const h = rnd(5, 6.5);
    const wood = mergeGeometries([trunk(h, 0.35, 0.22, rnd(-0.4, 0.4)), ...branchSet(4, h * 0.8, 3, 0.16)]);
    const leaves = [], cs = [];
    for (let i = 0; i < 8; i++) {
      const a = rand() * 6.28, d = rnd(0, 3.2), red = rand() < 0.55, r = rnd(1.6, 2.4), x = Math.cos(a) * d, y = h + rnd(0.6, 1.6), z = Math.sin(a) * d;
      leaves.push(blob(r * 0.72, 2, x, y, z, 0.5, red ? [0.0, 0.03] : [0.22, 0.29], red ? [0.32, 0.48] : [0.14, 0.3]));
      cs.push(...cards(22, r, x, y, z, 0.5, 1.4, red ? 0xd8432a : 0x5a9a3a));
    }
    return { wood, leaves: mergeGeometries(leaves), cards: mergeGeometries(cs), h };
  });
  // palm: slender trunk and arching fronds
  V.palm = [0].map(() => {
    const h = 8.5;
    const wood = trunk(h, 0.2, 0.15, 0.6);
    const fr = [];
    for (let i = 0; i < 11; i++) {
      const g = new THREE.PlaneGeometry(0.9, 3.4, 1, 6).translate(0, 1.7, 0);
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) { const y = p.getY(k); p.setZ(k, -((y / 3.4) ** 2) * 1.6); }
      g.rotateX(-0.9); g.rotateY((i / 11) * Math.PI * 2); g.translate(0.6, h, 0);
      fr.push(g);
    }
    const leaves = mergeGeometries(fr);
    leaves.computeVertexNormals();
    return { wood, leaves, h, card: true };
  });
  return V;
}

export function plantTrees(scene, colliders, blockedRects, jac) {
  const V = variants();
  const spots = { rain: [], debdaru: [], flame: [], palm: [] };
  const free = (x, n, r) => !blockedRects.some(([a, b, c, d]) => x > a - r && x < b + r && n > c - r && n < d + r);
  const put = (type, x, n, s = 1) => { if (free(x, n, type === 'debdaru' ? 0.8 : 2)) spots[type].push([x, n, s]); };

  // west belt along Rajuk College Road (dense, tall)
  for (let n = -98; n <= 14; n += rnd(5, 7)) put('rain', westX(n) + rnd(2.6, 3.6), n, rnd(0.9, 1.25));
  for (let n = -94; n <= 0; n += rnd(9, 13)) put(rand() < 0.3 ? 'flame' : 'rain', -24.0 + rnd(-0.4, 0.4), n, rnd(0.8, 1.0));
  // east belt beside the field
  for (let n = -100; n <= -24; n += rnd(5, 7)) put('rain', eastX(n) - rnd(2.5, 3.5), n, rnd(0.9, 1.2));
  for (let n = -96; n <= -28; n += rnd(8, 12)) put('rain', 34.5 + rnd(-0.5, 0.5), n, rnd(0.8, 1.0));
  // debdaru line between the courts and the field (as in the photos)
  for (let x = -20; x <= 35; x += 3.1) put('debdaru', x, -8.6, rnd(0.9, 1.1));
  // along the west gate drive and the courtyard
  for (const [x, n] of [[-30.5, 15], [-30.5, 27.5], [-15, 44], [18, 44], [-15, 62], [18, 62]]) put('flame', x, n, 0.8);
  for (const [x, n] of [[-6, 45], [16, 45], [-6, 63], [9.5, 63], [44, 26], [29, 27.5], [-3.5, 26.8], [19.5, 26.8]]) put('palm', x, n, rnd(0.85, 1.0));
  // south side around the English-medium building
  for (let x = -20; x <= 44; x += rnd(8, 11)) put('rain', x, -125, rnd(0.7, 0.9));
  put('flame', 44.5, -108, 0.8); put('rain', 45, -60, 0.9);
  // north footpath (small street trees)
  for (let x = -34; x <= 40; x += 12) put('flame', x, 79.0, 0.45);

  const group = new THREE.Group(); group.name = 'trees'; scene.add(group);
  // broad-crowned species (rain tree, krishnachura) become scanned Poly Haven jacarandas
  const big = jac ? [...spots.rain.map(([x, n, s]) => [x, n, s * 0.55]), ...spots.flame.map(([x, n, s]) => [x, n, s * 0.47])] : [];
  if (jac) spots.rain = spots.flame = [];
  const woodMat = new THREE.MeshStandardMaterial({ map: T.bark(), color: 0x8d7a66, roughness: 0.95 });
  const leafMat = swayMaterial({ vertexColors: true, roughness: 0.9 });
  const palmMat = swayMaterial({ map: T.leaves(), alphaTest: 0.45, side: THREE.DoubleSide, color: 0x9ccf6a, roughness: 0.85 });
  const cardMat = swayMaterial({ map: T.leaves(), alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85 });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let count = 0;
  for (const [type, list] of Object.entries(spots)) {
    const vars = V[type];
    vars.forEach((v, vi) => {
      const mine = list.filter((_, i) => i % vars.length === vi);
      if (!mine.length) return;
      const wood = new THREE.InstancedMesh(v.wood, woodMat, mine.length);
      const leaves = new THREE.InstancedMesh(v.leaves, v.card ? palmMat : leafMat, mine.length);
      const fol = v.cards ? new THREE.InstancedMesh(v.cards, cardMat, mine.length) : null;
      mine.forEach(([x, n, s], i) => {
        q.setFromAxisAngle(up, rand() * Math.PI * 2);
        m4.compose(new THREE.Vector3(x, 0.05, -n), q, new THREE.Vector3(s, s * rnd(0.9, 1.1), s));
        wood.setMatrixAt(i, m4); leaves.setMatrixAt(i, m4); fol?.setMatrixAt(i, m4);
        const tr = (type === 'debdaru' ? 0.2 : 0.4) * s;
        colliders.push([x - tr, 0, -n - tr, x + tr, v.h * s * 0.8, -n + tr]);
        count++;
      });
      for (const im of [wood, leaves, fol].filter(Boolean)) { im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); group.add(im); }
    });
  }
  const lod = big.length ? jacaranda(group, jac, big, colliders) : null;
  return { group, count: count + big.length, update: lod ? lod.update : () => {}, leaves: lod ? lod.leaves : [] };
}

// Instanced jacarandas: two LODs from the Blender export; the nearest trees get LOD0, re-picked as the
// drone moves (cheap: ~70 instances, only rewritten when the near set changes).
function jacaranda(group, gltf, list, colliders) {
  gltf.scene.updateMatrixWorld(true);
  const parts = [[], []], leaves = new Set();
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    let p = o; while (p && !/^lod\d/.test(p.name)) p = p.parent;
    const m = o.material;
    const leaf = /leaf|leaves/i.test(m.name);
    // low alpha cut: the atlas's averaged alpha falls in the far mips and would strip distant crowns bare
    if (leaf) {
      Object.assign(m, { transparent: false, alphaTest: 0.22, alphaToCoverage: true, side: THREE.DoubleSide, depthWrite: true, normalScale: new THREE.Vector2(0.5, 0.5) });
      // translucency stand-in: sunlight through the leaves keeps shaded crowns green instead of sky-blue grey
      // the atlas albedo is very dark (sRGB ~43,52,14) and its ORM maps made the leaves mirror the sky:
      // fully rough, non-metal, albedo lifted to real foliage (~sRGB 70,88,40), plus a little translucency glow
      Object.assign(m, { roughnessMap: null, metalnessMap: null, roughness: 0.95, metalness: 0, emissiveMap: m.map, emissive: new THREE.Color(0.5, 0.6, 0.3) });
      m.color.setRGB(2.6, 2.7, 3.2);
      leaves.add(m);
    }
    addSway(m, 0.6, leaf);
    parts[+p.name[3]].push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), material: m });
  });
  const N = list.length, M = [], C = [], pos = [];
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const [x, n, k] of list) {
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    const ks = k * rnd(0.92, 1.08);
    M.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0.05, -n), q, new THREE.Vector3(ks, ks * rnd(0.9, 1.1), ks)));
    C.push(new THREE.Color(rnd(0.86, 1.02), rnd(0.92, 1.04), rnd(0.8, 0.95)));
    pos.push(new THREE.Vector3(x, 6 * k, -n));
    const tr = 0.55 * k;
    colliders.push([x - tr, 0, -n - tr, x + tr, 8 * k, -n + tr]);
  }
  const meshes = parts.map((ps) => ps.map(({ geometry, material }) => {
    const im = new THREE.InstancedMesh(geometry, material, N);
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.count = 0;
    group.add(im); return im;
  }));
  let key = null;
  const d2 = new Float32Array(N), idx = [...Array(N).keys()];
  return {
    leaves: [...leaves],
    update(cam) {
      for (let i = 0; i < N; i++) d2[i] = pos[i].distanceToSquared(cam);
      idx.sort((a, b) => d2[a] - d2[b]);
      const near = new Set(idx.slice(0, 14).filter((i) => d2[i] < 75 * 75));
      const k = [...near].sort().join();
      if (k === key) return; key = k;
      const c = [0, 0];
      for (let i = 0; i < N; i++) {
        const l = near.has(i) ? 0 : 1;
        for (const im of meshes[l]) { im.setMatrixAt(c[l], M[i]); im.setColorAt(c[l], C[i]); }
        c[l]++;
      }
      meshes.forEach((ms, l) => ms.forEach((im) => { im.count = c[l]; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }));
    },
  };
}
