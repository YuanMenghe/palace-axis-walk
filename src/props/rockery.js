// 堆秀山：噪声高度场 + 散石 + 登道
import * as THREE from 'three';
import { fbm2, ridged2, fbm3 } from '../core/noise.js';
import { stairs, box } from '../core/geo.js';
import { RNG } from '../core/rng.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function boulder(seed, r) {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm3(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3, 4, seed);
    const k = 0.72 + 0.62 * n;
    p.setXYZ(i, v.x * k * r, v.y * k * r, v.z * k * r);
  }
  g.computeVertexNormals();
  return g;
}

/*
  o = { x0, x1, z0, z1, top, topRect: {x0,x1,z0,z1}, seed,
        ramps: [{ x0, x1, z0, z1, axis: 'x'|'z', a, b, h0, h1 }] }
*/
export function buildRockery(ctx, o) {
  const { x0, x1, z0, z1, top, topRect: T, ramps = [], seed = 7 } = o;
  const rampH = (r, x, z) => {
    const c = r.axis === 'x' ? x : z;
    return r.h0 + (r.h1 - r.h0) * clamp((c - r.a) / (r.b - r.a), 0, 1);
  };
  const H = (x, z) => {
    const e = clamp(Math.min(x - x0, x1 - x, z - z0, z1 - z) / 3.5, 0, 1);
    const env = e * e * (3 - 2 * e);
    const n = fbm2(x * 0.2, z * 0.2, 4, seed);
    const r = ridged2(x * 0.28 + 7, z * 0.28 + 3, 3, seed + 5);
    let h = (top * (0.5 + 0.5 * n) + r * 2.4) * env;
    const t = clamp(Math.min(x - T.x0, T.x1 - x, z - T.z0, T.z1 - z) / 1.4 + 0.5, 0, 1);
    h = lerp(h, top, t);
    for (const rp of ramps) {
      if (x > rp.x0 - 0.5 && x < rp.x1 + 0.5 && z > rp.z0 - 0.5 && z < rp.z1 + 0.5) {
        h = Math.min(h, rampH(rp, x, z) - 0.3);
      }
    }
    return Math.max(0, h);
  };
  const step = 0.5;
  const nx = Math.round((x1 - x0) / step);
  const nz = Math.round((z1 - z0) / step);
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      const z = z0 + ((z1 - z0) * j) / nz;
      pos.push(x, H(x, z), z);
      uv.push(x / 3, z / 3);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  ctx.geo(g, 'rock');

  // 散石
  const rng = new RNG(seed * 31 + 5);
  for (let i = 0; i < 12; i++) {
    const x = rng.range(x0 + 1, x1 - 1);
    const z = rng.range(z0 + 1, z1 - 1);
    if (ramps.some((r) => x > r.x0 - 1.5 && x < r.x1 + 1.5 && z > r.z0 - 1.5 && z < r.z1 + 1.5)) continue;
    if (x > T.x0 - 1 && x < T.x1 + 1 && z > T.z0 - 1 && z < T.z1 + 1) continue;
    const r = rng.range(0.7, 1.5);
    const b = boulder(seed + i * 13, r);
    b.scale(1, rng.range(0.8, 1.5), 1);
    b.translate(x, H(x, z) + r * 0.3, z);
    ctx.geo(b, 'rock');
    ctx.circle(x, z, r * 0.9);
  }

  // 登道
  for (const r of ramps) {
    ctx.floor(r.x0, r.z0, r.x1, r.z1, 0, { axis: r.axis, a: r.a, b: r.b, h0: r.h0, h1: r.h1 });
    const run = Math.abs(r.b - r.a);
    const rise = r.h1 - r.h0;
    const width = r.axis === 'x' ? r.z1 - r.z0 : r.x1 - r.x0;
    const dir = Math.sign(r.b - r.a);
    if (rise < 0.05) {
      // 平台：铺一块石板
      const slab = box(r.axis === 'x' ? run : width, 0.25, r.axis === 'x' ? width : run);
      slab.translate((r.x0 + r.x1) / 2, r.h0 - 0.125, (r.z0 + r.z1) / 2);
      ctx.geo(slab, 'marble2');
      continue;
    }
    const st = stairs(width, rise, run, Math.max(2, Math.round(rise / 0.18)), 2);
    const ry = r.axis === 'x' ? Math.atan2(-dir, 0) : Math.atan2(0, -dir);
    const hx = r.axis === 'x' ? r.b : (r.x0 + r.x1) / 2;
    const hz = r.axis === 'x' ? (r.z0 + r.z1) / 2 : r.b;
    st.rotateY(ry);
    st.translate(hx, r.h0, hz);
    ctx.geo(st, 'marble2');
    // 登道两侧的岩壁：防止从侧面跌落或钻入（open 可去掉某一侧）
    const top = Math.max(r.h0, r.h1) + 1.1;
    const open = r.open || [];
    if (r.axis === 'x') {
      if (!open.includes('z0')) ctx.box(r.x0, r.z0 - 0.3, r.x1, r.z0, top);
      if (!open.includes('z1')) ctx.box(r.x0, r.z1, r.x1, r.z1 + 0.3, top);
      if (r.capB) ctx.box(r.x1, r.z0 - 0.3, r.x1 + 0.3, r.z1 + 0.3, top);
    } else {
      if (!open.includes('x0')) ctx.box(r.x0 - 0.3, r.z0, r.x0, r.z1, top);
      if (!open.includes('x1')) ctx.box(r.x1, r.z0, r.x1 + 0.3, r.z1, top);
    }
  }

  // 碰撞：按高度场分格（登道及其两侧的范围不设格）
  const cs = 1.5;
  const nearRamp = (x0, z0, x1, z1) => ramps.some((r) => x1 > r.x0 - 0.45 && x0 < r.x1 + 0.45 && z1 > r.z0 - 0.45 && z0 < r.z1 + 0.45);
  for (let x = x0; x < x1; x += cs) {
    for (let z = z0; z < z1; z += cs) {
      const xe = Math.min(x + cs, x1);
      const ze = Math.min(z + cs, z1);
      if (nearRamp(x, z, xe, ze)) continue;
      const h = H((x + xe) / 2, (z + ze) / 2);
      if (h > 0.35) ctx.floor(x, z, xe, ze, h);
    }
  }
  return H;
}
