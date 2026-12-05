// 台基、踏跺（含御路石）、汉白玉栏杆与螭首
import * as THREE from 'three';
import { box, mat4, rectMoulding, planeXZ, stairs, extrudeAlongX, scaleUV } from '../core/geo.js';
import { xumizuoProfile } from './hall.js';

const MARBLE = 'marble';

// 一段栏杆：自 (ax,az,y0) 到 (bx,bz,y1)，可沿坡
export function balustradeRun(ctx, ax, az, bx, bz, y0, y1 = y0, o = {}) {
  const dx = bx - ax;
  const dz = bz - az;
  const L = Math.hypot(dx, dz);
  if (L < 0.6) return;
  const mat = o.mat || MARBLE;
  const n = Math.max(1, Math.round(L / (o.spacing || 1.45)));
  const span = L / n;
  const ux = dx / L;
  const uz = dz / L;
  const yaw = Math.atan2(-uz, ux);
  const slope = Math.atan2(y1 - y0, L);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = ax + dx * t;
    const z = az + dz * t;
    const y = y0 + (y1 - y0) * t;
    ctx.inst('post', mat, mat4(x, y, z, 0, yaw, 0));
    if (o.chishou && o.out) {
      ctx.inst('chishou', mat, mat4(x + o.out[0] * 0.02, y - 0.32, z + o.out[1] * 0.02, 0, Math.atan2(o.out[0], o.out[1]), 0));
    }
  }
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const M = mat4(ax + dx * t, y0 + (y1 - y0) * t, az + dz * t, 0, yaw, slope);
    const sx = span - 0.2;
    ctx.inst('panel', mat, M.clone().multiply(mat4(0, 0, 0, 0, 0, 0, sx, 1, 1)));
    ctx.inst('rail', mat, M.clone().multiply(mat4(0, 0.98, 0, 0, 0, 0, sx, 1, 1)));
    for (const vx of [-0.3, 0, 0.3]) ctx.inst('vase', mat, M.clone().multiply(mat4((vx * sx) / 1.25, 0.68, 0)));
  }
  if (o.collide !== false) {
    const ex = 0.18 * Math.abs(uz);
    const ez = 0.18 * Math.abs(ux);
    ctx.box(Math.min(ax, bx) - ex, Math.min(az, bz) - ez, Math.max(ax, bx) + ex, Math.max(az, bz) + ez, Math.max(y0, y1) + 1.1);
  }
}

function buildStair(ctx, o, s) {
  const h = o.y1 - o.y0;
  const run = s.run || h * 1.65;
  const n = Math.max(2, Math.round(h / 0.15));
  const mat = o.mat || 'marble2';
  let edge;
  let rot;
  if (s.side === 'front') {
    edge = Math.max(...o.rects.filter((r) => s.at >= r.x0 && s.at <= r.x1).map((r) => r.z1));
    rot = 0;
  } else if (s.side === 'back') {
    edge = Math.min(...o.rects.filter((r) => s.at >= r.x0 && s.at <= r.x1).map((r) => r.z0));
    rot = Math.PI;
  } else if (s.side === 'right') {
    edge = Math.max(...o.rects.filter((r) => s.at >= r.z0 && s.at <= r.z1).map((r) => r.x1));
    rot = Math.PI / 2;
  } else {
    edge = Math.min(...o.rects.filter((r) => s.at >= r.z0 && s.at <= r.z1).map((r) => r.x0));
    rot = -Math.PI / 2;
  }
  const M = mat4(s.at, o.y0, edge, 0, rot, 0);
  const g = stairs(s.w, h, run, n, 2);
  g.applyMatrix4(M);
  ctx.geo(g, mat);
  // 行走面（坡道）
  const hw = s.w / 2;
  if (s.side === 'front') ctx.floor(s.at - hw, edge, s.at + hw, edge + run, 0, { axis: 'z', a: edge + run, b: edge, h0: o.y0, h1: o.y1 });
  else if (s.side === 'back') ctx.floor(s.at - hw, edge - run, s.at + hw, edge, 0, { axis: 'z', a: edge - run, b: edge, h0: o.y0, h1: o.y1 });
  else if (s.side === 'right') ctx.floor(edge, s.at - hw, edge + run, s.at + hw, 0, { axis: 'x', a: edge + run, b: edge, h0: o.y0, h1: o.y1 });
  else ctx.floor(edge - run, s.at - hw, edge, s.at + hw, 0, { axis: 'x', a: edge - run, b: edge, h0: o.y0, h1: o.y1 });

  // 垂带与随坡栏杆
  const wedge = new THREE.Shape();
  wedge.moveTo(0, 0);
  wedge.lineTo(run, 0);
  wedge.lineTo(run, 0.1);
  wedge.lineTo(0, h + 0.1);
  wedge.closePath();
  for (const sx of [-1, 1]) {
    const xo = sx * (hw + 0.2);
    const w = extrudeAlongX(wedge, 0.4, 2);
    w.applyMatrix4(M.clone().multiply(mat4(xo, 0, 0)));
    ctx.geo(w, mat);
    const p0 = new THREE.Vector3(xo, h + 0.1, -0.05).applyMatrix4(M);
    const p1 = new THREE.Vector3(xo, 0.1, run + 0.05).applyMatrix4(M);
    balustradeRun(ctx, p0.x, p0.z, p1.x, p1.z, p0.y, p1.y, { chishou: false, spacing: 1.5 });
  }
  // 御路石
  if (s.yulu) {
    const a = Math.atan2(h, run);
    const L = Math.hypot(run, h);
    const slab = box(s.yulu, 0.34, L);
    scaleUV(slab, 1, Math.max(1, Math.round(L / 5)));
    slab.applyMatrix4(M.clone().multiply(mat4(0, h / 2 - 0.13 * Math.cos(a), run / 2 - 0.13 * Math.sin(a), a, 0, 0)));
    ctx.geo(slab, 'yulu');
  }
}

/*
  一层台基。o = {
    rects: [{ x0, x1, z0, z1, skip?: {front,back,left,right}, gaps?: { front: [[a,b]], ... } }],
    y0, y1, mat, top, rail, chishou,
    stairs: [{ side: 'front'|'back'|'left'|'right', at, w, yulu, run }]
  }
*/
export function buildTier(ctx, o) {
  const h = o.y1 - o.y0;
  const mat = o.mat || 'marble2';
  for (const r of o.rects) {
    const hw = (r.x1 - r.x0) / 2;
    const hd = (r.z1 - r.z0) / 2;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    const g = rectMoulding(hw, hd, xumizuoProfile(h, Math.min(0.22, h * 0.08)), 2);
    g.translate(cx, o.y0, cz);
    ctx.geo(g, mat);
    const top = planeXZ(hw * 2, hd * 2, 2.4, o.y1);
    top.translate(cx, 0, cz);
    ctx.geo(top, o.top || 'paving');
    ctx.floor(r.x0, r.z0, r.x1, r.z1, o.y1);
    if (o.rail === false) continue;
    const gapsFor = (side) => {
      const list = ((r.gaps && r.gaps[side]) || []).map((q) => [q[0], q[1]]);
      for (const s of o.stairs || []) if (s.side === side) list.push([s.at - s.w / 2 - 0.6, s.at + s.w / 2 + 0.6]);
      return list;
    };
    const ins = 0.24;
    const edges = {
      front: [r.x0 + ins, r.z1 - ins, r.x1 - ins, r.z1 - ins, 0, 1, 'x'],
      back: [r.x0 + ins, r.z0 + ins, r.x1 - ins, r.z0 + ins, 0, -1, 'x'],
      left: [r.x0 + ins, r.z0 + ins, r.x0 + ins, r.z1 - ins, -1, 0, 'z'],
      right: [r.x1 - ins, r.z0 + ins, r.x1 - ins, r.z1 - ins, 1, 0, 'z'],
    };
    for (const side of ['front', 'back', 'left', 'right']) {
      if (r.skip && r.skip[side]) continue;
      const [ax, az, bx, bz, ox, oz, axis] = edges[side];
      const a0 = axis === 'x' ? ax : az;
      const a1 = axis === 'x' ? bx : bz;
      const gaps = gapsFor(side)
        .map(([g0, g1]) => [Math.max(g0, a0), Math.min(g1, a1)])
        .filter(([g0, g1]) => g1 > g0)
        .sort((p, q) => p[0] - q[0]);
      const seg = (s0, s1) => {
        if (s1 - s0 < 0.5) return;
        if (axis === 'x') balustradeRun(ctx, s0, az, s1, bz, o.y1, o.y1, { out: [ox, oz], chishou: o.chishou !== false });
        else balustradeRun(ctx, ax, s0, ax, s1, o.y1, o.y1, { out: [ox, oz], chishou: o.chishou !== false });
      };
      let cur = a0;
      for (const [g0, g1] of gaps) {
        seg(cur, g0);
        cur = Math.max(cur, g1);
      }
      seg(cur, a1);
    }
  }
  for (const s of o.stairs || []) buildStair(ctx, o, s);
}
