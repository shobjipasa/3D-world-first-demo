// Box batching: thousands of wall/slab boxes merged into one mesh per material,
// with world-scale UVs so procedural textures keep a constant texel density.
import * as THREE from 'three';

export class Batch {
  constructor() { this.buf = new Map(); this.colliders = []; }

  _b(key) {
    if (!this.buf.has(key)) this.buf.set(key, { p: [], n: [], u: [] });
    return this.buf.get(key);
  }

  // Axis-aligned box from min/max corners (three.js coords: x east, y up, z south).
  box(key, x0, y0, z0, x1, y1, z1, solid = true, uvScale = 1) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    this.obox(key, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0, uvScale);
    if (solid) this.colliders.push([x0, y0, z0, x1, y1, z1]);
  }

  // Oriented box rotated about Y. UVs come from the box's own axes (texture follows the wall).
  obox(key, cx, cy, cz, sx, sy, sz, ry = 0, uvScale = 1, faces = 63) {
    const b = this._b(key), c = Math.cos(ry), s = Math.sin(ry);
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const tr = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const rn = (x, y, z) => [x * c + z * s, y, -x * s + z * c];
    // centre projected on the box's own axes, so UVs are world-anchored and neighbours line up
    const pcx = cx * c - cz * s, pcz = cx * s + cz * c, k = 1 / (3 * uvScale);
    // [normal, corner(u,v) in local coords, uv(local) ]
    const F = [
      [[1, 0, 0], (u, v) => [hx, v * hy, -u * hz], (l) => [-(pcz + l[2]), cy + l[1]]],
      [[-1, 0, 0], (u, v) => [-hx, v * hy, u * hz], (l) => [pcz + l[2], cy + l[1]]],
      [[0, 1, 0], (u, v) => [u * hx, hy, -v * hz], (l) => [pcx + l[0], -(pcz + l[2])]],
      [[0, -1, 0], (u, v) => [u * hx, -hy, v * hz], (l) => [pcx + l[0], pcz + l[2]]],
      [[0, 0, 1], (u, v) => [u * hx, v * hy, hz], (l) => [pcx + l[0], cy + l[1]]],
      [[0, 0, -1], (u, v) => [-u * hx, v * hy, -hz], (l) => [-(pcx + l[0]), cy + l[1]]],
    ];
    const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    F.forEach(([nrm, gen, uvf], fi) => {
      if (!(faces & (1 << fi))) return;
      const nn = rn(...nrm);
      for (const [u, v] of q) {
        const l = gen(u, v), w = uvf(l);
        b.p.push(...tr(...l)); b.n.push(...nn); b.u.push(w[0] * k, w[1] * k);
      }
    });
  }

  // Horizontal quad facing up. stretch=true maps the texture once over the quad (field, courts);
  // otherwise UVs are world-scale (3 m per tile) like the boxes.
  quad(key, x0, z0, x1, z1, y, stretch = false) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    const b = this._b(key);
    const pts = [[x0, z1], [x1, z1], [x1, z0], [x0, z1], [x1, z0], [x0, z0]];
    for (const [x, z] of pts) {
      b.p.push(x, y, z); b.n.push(0, 1, 0);
      if (stretch) b.u.push((x - x0) / (x1 - x0), 1 - (z - z0) / (z1 - z0)); else b.u.push(x / 3, -z / 3);
    }
  }

  // Vertical quad with 0..1 UVs (signs, boards, murals). Normal points along (nx, nz).
  vquad(key, cx, cy, cz, w, h, nx, nz, uRepeat = 1) {
    const b = this._b(key);
    const tx = nz, tz = -nx; // tangent: viewer's right when facing the quad's front
    const P = (u, v) => [cx + tx * (u - 0.5) * w, cy + (v - 0.5) * h, cz + tz * (u - 0.5) * w];
    const q = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
    for (const [u, v] of q) { b.p.push(...P(u, v)); b.n.push(nx, 0, nz); b.u.push(u * uRepeat, v); }
  }

  build(materials, parent, shadows = {}) {
    for (const [key, b] of this.buf) {
      if (!b.p.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, materials[key] || materials.default);
      m.name = key;
      const sh = shadows[key] ?? { cast: true, receive: true };
      m.castShadow = sh.cast; m.receiveShadow = sh.receive;
      parent.add(m);
    }
    this.buf.clear();
  }
}

// Uniform grid over the campus for fast sphere-vs-box drone collisions.
export class CollisionGrid {
  constructor(boxes, cell = 4) {
    this.cell = cell; this.map = new Map(); this.boxes = boxes;
    boxes.forEach((bx, i) => {
      const [a, , c, d, , f] = bx;
      for (let gx = Math.floor(a / cell); gx <= Math.floor(d / cell); gx++)
        for (let gz = Math.floor(c / cell); gz <= Math.floor(f / cell); gz++) {
          const k = gx * 73856093 ^ gz * 19349663;
          if (!this.map.has(k)) this.map.set(k, []);
          this.map.get(k).push(i);
        }
    });
  }
  // Push a sphere out of all overlapping boxes. Returns true if it touched anything.
  resolve(p, r) {
    const cell = this.cell, seen = new Set();
    let hit = false;
    for (let gx = Math.floor((p.x - r) / cell); gx <= Math.floor((p.x + r) / cell); gx++)
      for (let gz = Math.floor((p.z - r) / cell); gz <= Math.floor((p.z + r) / cell); gz++) {
        const list = this.map.get(gx * 73856093 ^ gz * 19349663);
        if (!list) continue;
        for (const i of list) {
          if (seen.has(i)) continue; seen.add(i);
          const [x0, y0, z0, x1, y1, z1] = this.boxes[i];
          const cx = Math.max(x0, Math.min(p.x, x1)), cy = Math.max(y0, Math.min(p.y, y1)), cz = Math.max(z0, Math.min(p.z, z1));
          let dx = p.x - cx, dy = p.y - cy, dz = p.z - cz, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= r * r) continue;
          hit = true;
          if (d2 > 1e-10) {
            const d = Math.sqrt(d2), k = (r - d) / d;
            p.x += dx * k; p.y += dy * k; p.z += dz * k;
          } else { // centre inside the box: exit through the nearest face
            const opts = [[p.x - x0 + r, -1, 0, 0], [x1 - p.x + r, 1, 0, 0], [p.y - y0 + r, 0, -1, 0], [y1 - p.y + r, 0, 1, 0], [p.z - z0 + r, 0, 0, -1], [z1 - p.z + r, 0, 0, 1]];
            opts.sort((a, b) => a[0] - b[0]);
            const [dd, ax, ay, az] = opts[0];
            p.x += ax * dd; p.y += ay * dd; p.z += az * dd;
          }
        }
      }
    return hit;
  }
}
