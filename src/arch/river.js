// 内金水河与五座内金水桥
import * as THREE from 'three';
import { extrudeAlongX } from '../core/geo.js';
import { balustradeRun } from './platform.js';

export const RIVER = { z: -56, curve: 3.5, half: 5.5, halfX: 45, depth: 2.4, water: -1.25 };
export const BRIDGES = [
  { x: -21, w: 5 },
  { x: -10.5, w: 5 },
  { x: 0, w: 6.5 },
  { x: 10.5, w: 5 },
  { x: 21, w: 5 },
];

export function riverZ(x) {
  const u = x / RIVER.halfX;
  return RIVER.z + RIVER.curve * u * u;
}

// 桥面拱起高度
const camber = (z) => 0.6 * (1 - (z / 8) * (z / 8));

export function buildRiver(ctx) {
  const { half, halfX, depth } = RIVER;
  const N = 36;
  const pos = [];
  const uv = [];
  const idx = [];
  const tri = (a, b, c, want) => {
    // 按期望法线方向确定绕序
    const ax = pos[a * 3];
    const ay = pos[a * 3 + 1];
    const az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax;
    const uy = pos[b * 3 + 1] - ay;
    const uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax;
    const vy = pos[c * 3 + 1] - ay;
    const vz = pos[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    if (nx * want[0] + ny * want[1] + nz * want[2] >= 0) idx.push(a, b, c);
    else idx.push(a, c, b);
  };
  const quad = (a, b, c, d, want) => {
    tri(a, b, c, want);
    tri(a, c, d, want);
  };
  for (let i = 0; i <= N; i++) {
    const x = -halfX + (2 * halfX * i) / N;
    const zc = riverZ(x);
    pos.push(x, 0, zc + half, x, -depth, zc + half, x, -depth, zc - half, x, 0, zc - half);
    uv.push(x / 2, 0, x / 2, depth / 2, x / 2, (depth + 2 * half) / 2, x / 2, (2 * depth + 2 * half) / 2);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 4;
    const b = a + 4;
    quad(a, a + 1, b + 1, b, [0, 0, -1]); // 南岸（朝北）
    quad(a + 3, a + 2, b + 2, b + 3, [0, 0, 1]); // 北岸（朝南）
    quad(a + 1, a + 2, b + 2, b + 1, [0, 1, 0]); // 河床
  }
  // 两端
  quad(0, 1, 2, 3, [1, 0, 0]);
  const e = N * 4;
  quad(e, e + 1, e + 2, e + 3, [-1, 0, 0]);
  const bank = new THREE.BufferGeometry();
  bank.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  bank.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  bank.setIndex(idx);
  bank.computeVertexNormals();
  ctx.geo(bank, 'marble2');

  // 水面
  const wpos = [];
  const wuv = [];
  const widx = [];
  for (let i = 0; i <= N; i++) {
    const x = -halfX + (2 * halfX * i) / N;
    const zc = riverZ(x);
    wpos.push(x, RIVER.water, zc + half, x, RIVER.water, zc - half);
    wuv.push(x / 5, (zc + half) / 5, x / 5, (zc - half) / 5);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2;
    widx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const water = new THREE.BufferGeometry();
  water.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
  water.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
  water.setIndex(widx);
  water.computeVertexNormals();
  ctx.geo(water, 'water');

  // 桥
  for (const b of BRIDGES) {
    const zc = riverZ(b.x);
    const s = new THREE.Shape();
    s.moveTo(-8, 0);
    s.quadraticCurveTo(0, 1.2, 8, 0);
    s.lineTo(8, -depth);
    s.lineTo(5.2, -depth);
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      s.lineTo(5.2 * Math.cos(Math.PI * t), -depth + 2.05 * Math.sin(Math.PI * t));
    }
    s.lineTo(-5.2, -depth);
    s.lineTo(-8, -depth);
    s.closePath();
    const g = extrudeAlongX(s, b.w, 2);
    g.translate(b.x, 0, zc);
    ctx.geo(g, 'marble2');
    const h = camber(2.6);
    ctx.floor(b.x - b.w / 2, zc - 8, b.x + b.w / 2, zc - 2.6, 0, { axis: 'z', a: zc - 8, b: zc - 2.6, h0: 0, h1: h });
    ctx.floor(b.x - b.w / 2, zc - 2.6, b.x + b.w / 2, zc + 2.6, h);
    ctx.floor(b.x - b.w / 2, zc + 2.6, b.x + b.w / 2, zc + 8, 0, { axis: 'z', a: zc + 8, b: zc + 2.6, h0: 0, h1: h });
    for (const sx of [-1, 1]) {
      const x = b.x + sx * (b.w / 2 - 0.22);
      balustradeRun(ctx, x, zc - 8, x, zc - 2.6, 0, h, { chishou: false });
      balustradeRun(ctx, x, zc - 2.6, x, zc + 2.6, h, h, { chishou: false });
      balustradeRun(ctx, x, zc + 2.6, x, zc + 8, h, 0, { chishou: false });
    }
  }

  // 河岸栏杆（桥位处留空）
  const gaps = BRIDGES.map((b) => [b.x - b.w / 2 - 0.35, b.x + b.w / 2 + 0.35]).sort((p, q) => p[0] - q[0]);
  for (const side of [-1, 1]) {
    let cur = -halfX;
    const ends = [...gaps, [halfX, halfX]];
    for (const [g0, g1] of ends) {
      const seg = (x0, x1) => {
        const n = Math.max(1, Math.ceil((x1 - x0) / 6));
        for (let i = 0; i < n; i++) {
          const xa = x0 + ((x1 - x0) * i) / n;
          const xb = x0 + ((x1 - x0) * (i + 1)) / n;
          balustradeRun(ctx, xa, riverZ(xa) + side * (half + 0.3), xb, riverZ(xb) + side * (half + 0.3), 0, 0, { chishou: false });
        }
      };
      if (g0 - cur > 0.6) seg(cur, g0);
      cur = Math.max(cur, g1);
    }
  }
}
