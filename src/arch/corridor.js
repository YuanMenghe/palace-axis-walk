// 廊庑与宫墙
import * as THREE from 'three';
import { box, mat4, metricUV, extrudeAlongX } from '../core/geo.js';
import { buildRoof } from './roof.js';
import { addRoof } from '../world/roofmap.js';

/*
  廊庑：沿局部 X 方向延伸，+Z 为开敞面。
  o = { id, x, y, z, rot, bays, bayW, depth, colH, colR, floorH, mat, tile, detail,
        back: 'wall' | 'none', ends: bool, bench: bool, openBays: [i], lanterns: n（每隔 n 间一盏，0 为不挂） }
*/
export function buildCorridor(ctx, o) {
  const n = o.bays;
  const bw = o.bayW || 3.6;
  const depth = o.depth || 4.4;
  const colH = o.colH || 3.5;
  const colR = o.colR || 0.19;
  const fh = o.floorH ?? 0.3;
  const L = n * bw;
  const hw = L / 2;
  const hd = depth / 2;
  const mat = o.mat || 'wallred';
  // 区块中心取本廊自身的位置（LOD 距离按区块中心判定）
  ctx.begin(o.id, [o.x, o.y + colH, o.z], o.x, o.y, o.z, o.rot || 0);
  const yLo = o.y - 0.6;

  if (fh > 0) {
    ctx.geo(metricUV(box(L + 0.5, fh, depth + 0.9), 2).translate(0, fh / 2, 0.1), 'marble2');
    ctx.floor(-hw - 0.25, -hd - 0.35, hw + 0.25, hd + 0.55, o.y + fh, null, o.y > 1);
  }
  if (o.back !== 'none') {
    ctx.geo(metricUV(box(L + 0.5, colH, 0.4), 3).translate(0, fh + colH / 2, -hd), mat);
    ctx.geo(metricUV(box(L + 0.5, 0.9, 0.46), 1.6).translate(0, fh + 0.45, -hd), 'brick');
    ctx.box(-hw - 0.25, -hd - 0.25, hw + 0.25, -hd + 0.2, 1e9, yLo);
  }
  if (o.ends) {
    for (const sx of [-1, 1]) {
      ctx.geo(metricUV(box(0.4, colH, depth), 3).translate(sx * hw, fh + colH / 2, 0), mat);
      ctx.box(sx * hw - 0.2, -hd, sx * hw + 0.2, hd, 1e9, yLo);
    }
  }
  for (let i = 0; i <= n; i++) {
    const x = -hw + i * bw;
    ctx.inst('column', 'woodred', mat4(x, fh, hd, 0, 0, 0, colR, colH, colR));
    ctx.inst('columnBase', 'marble', mat4(x, fh, hd, 0, 0, 0, colR, colR * 1.2, colR));
    ctx.circle(x, hd, colR * 1.4, yLo);
  }
  // 额枋与倒挂楣子
  const top = fh + colH;
  const beamH = 0.42;
  const lattice = [];
  const seat = [];
  for (let i = 0; i < n; i++) {
    const cx = -hw + (i + 0.5) * bw;
    ctx.geo(box(bw - 0.1, beamH, 0.22).translate(cx, top - beamH / 2, hd), 'caihua');
    const y0 = top - beamH - 0.42;
    lattice.push(box(bw - 0.42, 0.04, 0.04).translate(cx, y0, hd));
    lattice.push(box(bw - 0.42, 0.03, 0.03).translate(cx, y0 + 0.2, hd));
    const nb = Math.max(3, Math.round((bw - 0.5) / 0.3));
    for (let k = 0; k <= nb; k++) lattice.push(box(0.028, 0.42, 0.028).translate(cx - (bw - 0.5) / 2 + ((bw - 0.5) * k) / nb, y0 + 0.21, hd));
    // 坐凳栏杆
    if (o.bench && !(o.openBays || []).includes(i)) {
      seat.push(box(bw - 0.44, 0.07, 0.36).translate(cx, fh + 0.47, hd));
      seat.push(box(bw - 0.44, 0.06, 0.06).translate(cx, fh + 0.16, hd));
      for (const sx of [-1, 1]) seat.push(box(0.07, 0.44, 0.3).translate(cx + sx * (bw / 2 - 0.32), fh + 0.22, hd));
      ctx.box(cx - bw / 2 + 0.2, hd - 0.2, cx + bw / 2 - 0.2, hd + 0.2, 1e9, yLo);
    }
  }
  if (lattice.length) {
    for (const g of lattice) ctx.geo(g, 'woodred');
  }
  if (seat.length) for (const g of seat) ctx.geo(g, 'woodred');

  // 屋顶
  const ov = 1.05;
  const B = hd + ov;
  const H = B * 0.52;
  const yE = top + 0.3 - (H / B) * 0.62 * 0.25;
  buildRoof(ctx, {
    A: hw + 0.45,
    B,
    yE,
    type: 'xuanshan',
    H,
    overhang: ov,
    purlinD: 0.3,
    soffit: ov + 0.4,
    detail: o.detail ?? 1,
    tileMat: o.tile || 'roofGrey',
    lift: 0,
    wen: o.wen ?? 0.9,
    beasts: 0,
    ridgeH: 0.32,
    ridgeW: 0.26,
    lodDist: 55,
  });
  // 登记屋面高度（廊下不落雨雪、不积雪）
  const rot90 = Math.abs(Math.sin(o.rot || 0)) > 0.5;
  addRoof({ cx: o.x, cz: o.z, ax: rot90 ? B : hw + 0.45, az: rot90 ? hw + 0.45 : B, yE: o.y + yE, prof: { H, D: B }, mode: rot90 ? 'z' : 'x' });

  // 宫灯
  const every = o.lanterns ?? 2;
  if (every > 0) {
    const sc = o.lanternScale || 0.95;
    const hangY = top - beamH - 0.08;
    for (let i = 0; i < n; i++) {
      if (i % every !== Math.floor(every / 2) % every) continue;
      const lx = -hw + (i + 0.5) * bw;
      const lz = hd - 0.75;
      const e = ctx.M.clone().multiply(mat4(lx, hangY, lz)).elements;
      ctx.app.lanterns.push({ x: e[12], y: e[13] - 0.5 * sc, z: e[14], s: sc });
      const L = mat4(lx, hangY, lz, 0, 0, 0, sc, sc, sc);
      ctx.inst('lanternFrame', 'lanternFrame', L);
      ctx.inst('lanternSilk', 'lanternSilk', L);
      ctx.inst('lanternTassel', 'tassel', L);
    }
  }
  ctx.end();
  return { L, hw, hd };
}

/*
  宫墙：自 (x0,z0) 到 (x1,z1)（建筑局部坐标，须沿轴向）
  o = { x0, z0, x1, z1, y, h, t, mat, cap, collide }
*/
export function buildWall(ctx, o) {
  const dx = o.x1 - o.x0;
  const dz = o.z1 - o.z0;
  const L = Math.hypot(dx, dz);
  const h = o.h || 4.6;
  const t = o.t || 0.7;
  const cx = (o.x0 + o.x1) / 2;
  const cz = (o.z0 + o.z1) / 2;
  const M = mat4(cx, o.y || 0, cz, 0, Math.atan2(-dz, dx), 0);
  const put = (g, m) => {
    g.applyMatrix4(M);
    ctx.geo(g, m);
  };
  put(metricUV(box(L, h - 1.0, t), 3).translate(0, 1.0 + (h - 1.0) / 2, 0), o.mat || 'wallred');
  put(metricUV(box(L, 1.0, t + 0.08), 1.6).translate(0, 0.5, 0), 'brick');
  const w = t / 2 + 0.28;
  const s = new THREE.Shape();
  s.moveTo(-w, 0);
  s.lineTo(w, 0);
  s.lineTo(w, 0.1);
  s.lineTo(0, 0.46);
  s.lineTo(-w, 0.1);
  s.closePath();
  const cap = o.cap || 'roofGrey';
  put(extrudeAlongX(s, L + 0.2, 0.6).translate(0, h, 0), cap);
  put(box(L + 0.2, 0.14, 0.2).translate(0, h + 0.5, 0), cap);
  if (o.collide !== false) {
    const ex = (Math.abs(dz) / L) * (t / 2) + 0.05;
    const ez = (Math.abs(dx) / L) * (t / 2) + 0.05;
    ctx.box(Math.min(o.x0, o.x1) - ex, Math.min(o.z0, o.z1) - ez, Math.max(o.x0, o.x1) + ex, Math.max(o.z0, o.z1) + ez);
  }
}
