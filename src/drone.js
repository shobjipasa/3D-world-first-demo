// Drone flight: WASD/arrows translate, mouse looks, E/Space up, Q/C down, Shift boost,
// wheel sets cruise speed. Sphere collision against building boxes, soft clamp to the campus wall.
import * as THREE from 'three';

export class Drone {
  constructor(camera, dom, grid, boundary) {
    this.cam = camera; this.dom = dom; this.grid = grid;
    this.poly = boundary.map(([x, n]) => [x, -n]); // three.js x,z
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.speed = 8; this.radius = 0.32; this.keys = new Set(); this.axis = { f: 0, r: 0, u: 0 }; // analog input (touch joystick)
    this.tween = null; this.enabled = true; this.collide = true;
    this.cx = this.poly.reduce((s, p) => s + p[0], 0) / this.poly.length;
    this.cz = this.poly.reduce((s, p) => s + p[1], 0) / this.poly.length;

    addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; this.keys.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    dom.addEventListener('wheel', (e) => { e.preventDefault(); this.speed = THREE.MathUtils.clamp(this.speed * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 1, 45); }, { passive: false });
    // mouse look: pointer lock when available, click-drag otherwise
    let drag = false;
    dom.addEventListener('mousedown', (e) => { drag = true; if (e.button === 0 && dom.requestPointerLock && !matchMedia('(pointer: coarse)').matches) dom.requestPointerLock()?.catch?.(() => {}); });
    addEventListener('mouseup', () => { drag = false; });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === dom || drag) this.look(e.movementX, e.movementY);
    });
  }
  look(dx, dy) {
    this.tween = null;
    this.yaw -= dx * 0.0022; this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0022, -1.5, 1.4);
  }
  set(pos, yaw, pitch, animate = true) {
    if (!animate) { this.pos.copy(pos); this.yaw = yaw; this.pitch = pitch; this.vel.set(0, 0, 0); this.tween = null; return; }
    let dy = yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.tween = { t: 0, p0: this.pos.clone(), p1: pos.clone(), y0: this.yaw, y1: this.yaw + dy, q0: this.pitch, q1: pitch };
  }
  inside(x, z) {
    let c = false; const P = this.poly;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, zi] = P[i], [xj, zj] = P[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
    }
    return c;
  }
  clampBoundary(p) {
    const m = 0.8; // keep the drone this far inside the wall
    let best = null, bd = Infinity;
    const P = this.poly;
    for (let i = 0; i < P.length; i++) {
      const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
      const vx = bx - ax, vz = bz - az, t = THREE.MathUtils.clamp(((p.x - ax) * vx + (p.z - az) * vz) / (vx * vx + vz * vz), 0, 1);
      const qx = ax + vx * t, qz = az + vz * t, d = (p.x - qx) ** 2 + (p.z - qz) ** 2;
      if (d < bd) { bd = d; best = [qx, qz, vx, vz]; }
    }
    const inside = this.inside(p.x, p.z), dist = Math.sqrt(bd);
    if (inside && dist >= m) return false;
    // inward normal of the closest edge
    let [qx, qz, vx, vz] = best, nx = -vz, nz = vx; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    if ((this.cx - qx) * nx + (this.cz - qz) * nz < 0) { nx = -nx; nz = -nz; }
    p.x = qx + nx * m; p.z = qz + nz * m;
    return true;
  }
  update(dt) {
    if (this.tween) {
      const tw = this.tween; tw.t = Math.min(1, tw.t + dt / 1.6);
      const e = tw.t < 0.5 ? 4 * tw.t ** 3 : 1 - (-2 * tw.t + 2) ** 3 / 2;
      this.pos.lerpVectors(tw.p0, tw.p1, e);
      // lift over the campus while travelling so the camera never cuts through buildings
      if (tw.p0.distanceTo(tw.p1) > 20) this.pos.y += Math.sin(e * Math.PI) * Math.min(45, tw.p0.distanceTo(tw.p1) * 0.35);
      this.yaw = tw.y0 + (tw.y1 - tw.y0) * e; this.pitch = tw.q0 + (tw.q1 - tw.q0) * e;
      this.vel.set(0, 0, 0);
      if (tw.t >= 1) this.tween = null;
      this.apply(dt, 0);
      return;
    }
    const k = this.keys, A = this.axis, f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + A.f;
    const r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + A.r;
    const u = (k.has('KeyE') || k.has('Space') ? 1 : 0) - (k.has('KeyQ') || k.has('KeyC') ? 1 : 0) + A.u;
    if (f || r || u) this.tween = null;
    const boost = k.has('ShiftLeft') || k.has('ShiftRight') ? 3 : 1;
    const sp = this.speed * boost;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const want = new THREE.Vector3((-sy * f + cy * r) * sp, u * sp * 0.7, (-cy * f - sy * r) * sp);
    // drone-like inertia: quick to respond, glides to a stop
    const a = 1 - Math.exp(-dt * (f || r || u ? 5 : 3.2));
    this.vel.lerp(want, a);
    const lateral = this.vel.x * cy - this.vel.z * sy; // signed sideways speed
    this.roll += ((-lateral / 45) - this.roll) * (1 - Math.exp(-dt * 4));
    const step = this.vel.clone().multiplyScalar(dt), n = Math.max(1, Math.ceil(step.length() / 0.15));
    step.divideScalar(n);
    for (let i = 0; i < n; i++) {
      this.pos.add(step);
      if (this.collide) for (let it = 0; it < 3; it++) if (!this.grid.resolve(this.pos, this.radius)) break;
      if (this.pos.y < 0.5) { this.pos.y = 0.5; if (this.vel.y < 0) this.vel.y = 0; }
      if (this.pos.y > 160) { this.pos.y = 160; if (this.vel.y > 0) this.vel.y = 0; }
      if (this.clampBoundary(this.pos)) { this.vel.x *= 0.5; this.vel.z *= 0.5; }
    }
    this.apply(dt, lateral);
  }
  apply() {
    this.cam.position.copy(this.pos);
    this.cam.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
  }
}
