// 殿宇生成器：台基、柱网、额枋、斗拱、屋面、隔扇门窗、匾额、宫灯、碰撞
import * as THREE from 'three';
import { buildRoof } from './roof.js';
import { makePlaque } from './kit.js';
import { box, merge, mat4, metricUV, rectMoulding, planeXZ, stairs, xf } from '../core/geo.js';
import { addRoof } from '../world/roofmap.js';

const cum = (arr) => {
  const out = [0];
  for (const v of arr) out.push(out[out.length - 1] + v);
  const total = out[out.length - 1];
  return out.map((v) => v - total / 2);
};

const C_BLUE = new THREE.Color(0x2e4f8c);
const C_GREEN = new THREE.Color(0x2e6a56);
const DOUGONG_SPACING = 1.12;

// 斗拱一圈（含垫拱板、挑檐枋、角科）
function bracketRing(ctx, hw, hd, yB, bh, sp = DOUGONG_SPACING) {
  const lines = [
    { a: [-hw, hd], b: [hw, hd], ry: 0 },
    { a: [hw, -hd], b: [-hw, -hd], ry: Math.PI },
    { a: [hw, hd], b: [hw, -hd], ry: Math.PI / 2 },
    { a: [-hw, -hd], b: [-hw, hd], ry: -Math.PI / 2 },
  ];
  let i = 0;
  for (const ln of lines) {
    const L = Math.hypot(ln.b[0] - ln.a[0], ln.b[1] - ln.a[1]);
    const n = Math.max(2, Math.round(L / sp));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = ln.a[0] + (ln.b[0] - ln.a[0]) * t;
      const z = ln.a[1] + (ln.b[1] - ln.a[1]) * t;
      ctx.inst('dougong', 'dougong', mat4(x, yB, z, 0, ln.ry, 0, bh, bh, bh), i++ % 2 ? C_BLUE : C_GREEN);
    }
    const cx = (ln.a[0] + ln.b[0]) / 2;
    const cz = (ln.a[1] + ln.b[1]) / 2;
    const board = box(L, bh * 0.8, 0.05);
    board.translate(0, bh * 0.4, 0.05);
    board.applyMatrix4(mat4(cx, yB, cz, 0, ln.ry, 0));
    ctx.geo(board, 'woodred');
    const tie = box(L - 1.5 * bh, 0.2, 0.16);
    tie.translate(0, bh * 0.86, 0.98 * bh);
    tie.applyMatrix4(mat4(cx, yB, cz, 0, ln.ry, 0));
    ctx.geo(tie, 'caihua');
    const plate = box(L + 0.5, 0.12, 0.5); // 平板枋
    plate.translate(0, -0.06, 0);
    plate.applyMatrix4(mat4(cx, yB, cz, 0, ln.ry, 0));
    ctx.geo(plate, 'woodred');
  }
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ]) {
    ctx.inst('dougong', 'dougong', mat4(sx * hw, yB, sz * hd, 0, Math.atan2(sx, sz), 0, bh * 1.25, bh, bh * 1.25), C_BLUE);
  }
}

// 额枋：每间一段，彩画一间一循环
function beamLine(ctx, pts, y, h, t = 0.3) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    const L = Math.hypot(x1 - x0, z1 - z0);
    const g = box(L - 0.12, h, t);
    g.applyMatrix4(mat4((x0 + x1) / 2, y, (z0 + z1) / 2, 0, Math.atan2(-(z1 - z0), x1 - x0), 0));
    ctx.geo(g, 'caihua');
  }
}

// 须弥座线脚
export function xumizuoProfile(h, w = 0.1) {
  return [
    [0, 0],
    [w, 0],
    [w, h * 0.14],
    [w * 0.4, h * 0.2],
    [0, h * 0.26],
    [0, h * 0.62],
    [w * 0.4, h * 0.68],
    [w, h * 0.76],
    [w, h * 0.94],
    [w * 0.6, h],
  ];
}

const LEAF = {
  leaf24: { h: 2.4, y0: 0.96, y1: 2.33 },
  leaf30: { h: 3.0, y0: 1.2, y1: 2.93 },
  leaf36: { h: 3.6, y0: 1.44, y1: 3.53 },
  win16: { h: 1.6, y0: 0.07, y1: 1.53 },
  win20: { h: 2.0, y0: 0.07, y1: 1.93 },
};
const LEAF_W = 0.95;
const LEAF_IW = 0.81;

function leafVariant(h) {
  if (h < 2.75) return 'leaf24';
  if (h < 3.35) return 'leaf30';
  return 'leaf36';
}
function winVariant(h) {
  return h < 1.85 ? 'win16' : 'win20';
}

// 一扇隔扇（门扇或槛窗）。Mb：间内局部矩阵；lx：扇中心（开启时为门轴位置）；open：开启（绕门轴向内转）
function leaf(ctx, Mb, key, lx, y, lw, h, open, cardMat) {
  const info = LEAF[key];
  const sx = lw / LEAF_W;
  const sy = h / info.h;
  let M;
  if (!open) {
    M = Mb.clone().multiply(mat4(lx, y, 0, 0, 0, 0, sx, sy, 1));
  } else {
    const left = lx < 0;
    M = Mb.clone()
      .multiply(mat4(lx, y, 0, 0, left ? Math.PI / 2 : -Math.PI / 2, 0))
      .multiply(mat4(left ? lw / 2 : -lw / 2, 0, 0));
    M.scale(new THREE.Vector3(sx, sy, 1));
  }
  ctx.instPair(key, 'woodred', 'leafCard', cardMat, M, 40);
  // 窗纸：正反两面各一层，贴在棂条背面
  const ym = (info.y0 + info.y1) / 2;
  const hh = info.y1 - info.y0;
  ctx.inst('leafPaper', 'paper', M.clone().multiply(mat4(0, ym, -0.022, 0, 0, 0, LEAF_IW, hh, 1)));
  ctx.inst('leafPaper', 'paper', M.clone().multiply(mat4(0, ym, -0.022, 0, Math.PI, 0, LEAF_IW, hh, 1)));
}

// 宝座：须弥座 + 座椅 + 五扇屏风（面朝 +Z）
function throne(ctx, x, y, z, s = 1, yLo = -1e9) {
  const hw = 1.8 * s;
  const hd = 1.15 * s;
  const ph = 0.5 * s;
  const rim = 0.042 * s;
  const base = rectMoulding(hw, hd, xumizuoProfile(ph, 0.07 * s), 2);
  base.translate(x, y, z);
  ctx.geo(base, 'woodredIn');
  ctx.geo(planeXZ((hw + rim) * 2, (hd + rim) * 2, 2, y + ph).translate(x, 0, z), 'woodredIn');
  ctx.geo(planeXZ(hw * 2 - 0.3 * s, hd * 2 - 0.3 * s, 2, y + ph + 0.012).translate(x, 0, z), 'tasselIn'); // 座毯
  const y0 = y + ph;
  const g = [];
  const d = []; // 深色漆板
  g.push(xf(box(1.5 * s, 0.16 * s, 1.0 * s), x, y0 + 0.08 * s, z + 0.15 * s));
  g.push(xf(box(1.3 * s, 0.4 * s, 0.85 * s), x, y0 + 0.36 * s, z + 0.15 * s));
  g.push(xf(box(1.3 * s, 1.25 * s, 0.12 * s), x, y0 + 1.185 * s, z - 0.3 * s));
  g.push(xf(box(1.56 * s, 0.16 * s, 0.18 * s), x, y0 + 1.86 * s, z - 0.3 * s));
  d.push(xf(box(0.98 * s, 0.86 * s, 0.15 * s), x, y0 + 1.15 * s, z - 0.3 * s));
  for (const sx of [-1, 1]) {
    g.push(xf(box(0.12 * s, 0.5 * s, 0.85 * s), x + sx * 0.65 * s, y0 + 0.81 * s, z + 0.15 * s));
    g.push(xf(box(0.16 * s, 0.16 * s, 0.16 * s), x + sx * 0.65 * s, y0 + 1.1 * s, z + 0.55 * s));
  }
  g.push(xf(box(0.9 * s, 0.14 * s, 0.45 * s), x, y0 + 0.07 * s, z + 0.85 * s)); // 脚踏
  // 五扇屏风：金边深色板心
  for (let i = -2; i <= 2; i++) {
    const px = x + i * 0.72 * s;
    const pz = z - 0.72 * s + Math.abs(i) * 0.09 * s;
    g.push(xf(box(0.74 * s, 2.06 * s, 0.05 * s), px, y0 + 1.03 * s, pz));
    d.push(xf(box(0.58 * s, 1.78 * s, 0.075 * s), px, y0 + 1.0 * s, pz));
  }
  ctx.geo(merge(g), 'goldIn');
  ctx.geo(merge(d), 'wooddarkIn');
  ctx.geo(xf(box(1.08 * s, 0.08 * s, 0.68 * s), x, y0 + 0.6 * s, z + 0.17 * s), 'tasselIn'); // 座垫
  ctx.box(x - hw, z - hd, x + hw, z + hd, 1e9, yLo);
}

/*
  spec = {
    id, x, y, z, rot,
    baysX, baysZ,            各间开间（米）
    colH, colR, baseH, baseOut, steps,
    roof, roofH, overhang, lift,
    double, inset, skirtRise, upperWallH,
    tile, beasts, wen, finial, ridgeH,
    porch, backPorch,
    sides: { front, back, left, right }   每间：'door' | 'dooropen' | 'window' | 'wall' | 'open'
    plaque, lanterns, lanternScale, detail
  }
*/
export function buildHall(ctx, s) {
  const app = ctx.app;
  const xs = cum(s.baysX);
  const zs = cum(s.baysZ);
  const nx = xs.length - 1;
  const nz = zs.length - 1;
  const W = xs[nx] - xs[0];
  const D = zs[nz] - zs[0];
  const baseH = s.baseH ?? 0.6;
  const baseOut = s.baseOut ?? 1.6;
  const colH = s.colH;
  const colR = s.colR ?? 0.32;
  const colTop = baseH + colH;
  const beamH = s.beamH ?? Math.min(0.9, colH * 0.15);
  const bracketH = s.bracketH ?? 1.0;
  const ov = s.overhang ?? 2.2;
  const tile = s.tile || 'roofQing';
  const porch = s.porch ?? nz >= 3;
  // 正面朝 +Z（南）；zs[0] 是后檐，zs[nz] 是前檐
  const zf = porch ? zs[nz - 1] : zs[nz];
  const zb = s.backPorch ? zs[1] : zs[0];
  const xl = xs[0];
  const xr = xs[nx];
  const sides = s.sides || {};
  const front = sides.front || Array(nx).fill('door');
  const back = sides.back || Array(nx).fill('wall');
  const left = sides.left || Array(nz).fill('wall');
  const right = sides.right || Array(nz).fill('wall');
  const hw = W / 2 + baseOut;
  const hd = D / 2 + baseOut;
  // 碰撞体只作用于站在本殿台基高度及以上的行人（城楼等架空建筑不阻挡下方通道）
  const yLo = s.y - 0.6;
  const yB0 = s.y;

  // 区块中心必须取本殿自身的位置：LOD 距离是按区块中心判定的
  ctx.begin(s.id, [s.x, s.y + colTop, s.z], s.x, s.y, s.z, s.rot || 0);

  // ---- 殿座 ----
  if (baseH > 0) {
    const prof = baseH >= 0.8 ? xumizuoProfile(baseH, 0.1) : [[0.05, 0], [0.05, baseH - 0.05], [0, baseH]];
    ctx.geo(rectMoulding(hw - 0.05, hd - 0.05, prof, 2), 'marble2');
    ctx.geo(planeXZ(hw * 2, hd * 2, 2, baseH), 'marble2');
    ctx.floor(-hw, -hd, hw, hd, yB0 + baseH, null, s.y > 1);
    const stepW = Math.min(s.baysX[Math.floor(nx / 2)] * 0.9, hw * 1.2);
    const run = baseH * 1.7;
    const nSteps = Math.max(2, Math.round(baseH / 0.15));
    const steps = s.steps || 'front';
    if (baseH > 0.45) {
      if (steps === 'front' || steps === 'frontback') {
        const g = stairs(stepW, baseH, run, nSteps, 2);
        g.translate(0, 0, hd);
        ctx.geo(g, 'marble2');
        ctx.floor(-stepW / 2, hd, stepW / 2, hd + run, 0, { axis: 'z', a: hd + run, b: hd, h0: yB0, h1: yB0 + baseH }, s.y > 1);
      }
      if (steps === 'frontback') {
        const g = stairs(stepW, baseH, run, nSteps, 2);
        g.rotateY(Math.PI);
        g.translate(0, 0, -hd);
        ctx.geo(g, 'marble2');
        ctx.floor(-stepW / 2, -hd - run, stepW / 2, -hd, 0, { axis: 'z', a: -hd - run, b: -hd, h0: yB0, h1: yB0 + baseH }, s.y > 1);
      }
    }
  }

  // ---- 柱 ----
  const colAt = (x, z) => {
    ctx.inst('column', 'woodred', mat4(x, baseH, z, 0, 0, 0, colR, colH, colR));
    ctx.inst('columnBase', 'marble', mat4(x, baseH, z, 0, 0, 0, colR, colR * 1.25, colR));
    ctx.circle(x, z, colR * 1.3, yLo);
  };
  for (let j = 0; j <= nz; j++) {
    colAt(xl, zs[j]);
    colAt(xr, zs[j]);
  }
  for (let i = 1; i < nx; i++) {
    colAt(xs[i], zs[0]);
    colAt(xs[i], zs[nz]);
    if (porch) colAt(xs[i], zf);
    if (s.backPorch) colAt(xs[i], zb);
  }
  // 室内柱网（殿内可穿行时；小方殿不设金柱，留出宝座周围的空间）
  const innerRows = [];
  if (s.interior && s.innerCols !== false) {
    for (let j = 1; j < nz; j++) {
      if (Math.abs(zs[j] - zf) < 0.01 || Math.abs(zs[j] - zb) < 0.01) continue;
      innerRows.push(zs[j]);
      for (let i = 1; i < nx; i++) colAt(xs[i], zs[j]);
    }
  }

  // ---- 额枋 ----
  const beamY = colTop - beamH / 2;
  const line = (z) => xs.map((x) => [x, z]);
  beamLine(ctx, line(zs[0]), beamY, beamH);
  beamLine(ctx, line(zs[nz]), beamY, beamH);
  if (porch) beamLine(ctx, line(zf), beamY, beamH);
  if (s.backPorch) beamLine(ctx, line(zb), beamY, beamH);
  beamLine(ctx, zs.map((z) => [xl, z]), beamY, beamH);
  beamLine(ctx, zs.map((z) => [xr, z]), beamY, beamH);
  for (const z of innerRows) beamLine(ctx, line(z), beamY, beamH);

  // ---- 斗拱与屋面 ----
  const yB = colTop + 0.12;
  bracketRing(ctx, W / 2, D / 2, yB, bracketH);
  const dp = ov - 0.8;
  const common = {
    tileMat: tile,
    ridgeMat: tile,
    detail: s.detail ?? 2,
    lift: s.lift ?? 0.3,
    beasts: s.beasts || 0,
    wen: s.wen,
    finial: s.finial,
    ridgeH: s.ridgeH,
    ridgeW: s.ridgeW,
    beastSize: s.beastSize,
    lodDist: s.lodDist,
  };
  let upperHw = W / 2;
  let upperHd = D / 2;
  // 登记屋面高度（雨雪遮挡、殿内不积雪不湿用）。rot90：殿身转了 90°，长边沿世界 Z
  const rot90 = Math.abs(Math.sin(s.rot || 0)) > 0.5;
  const roofRec = (A, B, yE, H, D, extra = {}) =>
    addRoof({ cx: s.x, cz: s.z, ax: rot90 ? B : A, az: rot90 ? A : B, yE: s.y + yE, prof: { H, D }, ...extra });
  if (s.double) {
    const inset = s.inset ?? 3.2;
    const R = ov + inset;
    const Hs = s.skirtRise ?? R * 0.42;
    const yEl = yB + bracketH + 0.37 - (Hs / R) * 0.62 * dp;
    buildRoof(ctx, { ...common, A: W / 2 + ov, B: D / 2 + ov, yE: yEl, type: 'skirt', H: Hs, D: R, run: R, overhang: ov, purlinD: dp, beasts: Math.min(5, s.beasts || 3), wen: 0 });
    upperHw = W / 2 - inset;
    upperHd = D / 2 - inset;
    const wallH = s.upperWallH ?? 1.5;
    const ySk = yEl + Hs;
    // 上檐柱间的额枋与走马板
    for (const [zc, ry] of [
      [upperHd, 0],
      [-upperHd, Math.PI],
    ]) {
      const g = box(upperHw * 2, wallH + 0.5, 0.3);
      g.translate(0, wallH / 2 - 0.2, 0);
      g.applyMatrix4(mat4(0, ySk, zc, 0, ry, 0));
      ctx.geo(g, 'caihua');
    }
    for (const [xc, ry] of [
      [upperHw, Math.PI / 2],
      [-upperHw, -Math.PI / 2],
    ]) {
      const g = box(upperHd * 2, wallH + 0.5, 0.3);
      g.translate(0, wallH / 2 - 0.2, 0);
      g.applyMatrix4(mat4(xc, ySk, 0, 0, ry, 0));
      ctx.geo(g, 'caihua');
    }
    const yBu = ySk + wallH + 0.12;
    bracketRing(ctx, upperHw, upperHd, yBu, bracketH);
    const ovU = s.overhangUpper ?? ov * 0.92;
    const BU = upperHd + ovU;
    const dpU = ovU - 0.8;
    const yEu = yBu + bracketH + 0.37 - (s.roofH / BU) * 0.62 * dpU;
    buildRoof(ctx, { ...common, A: upperHw + ovU, B: BU, yE: yEu, type: s.roof, H: s.roofH, overhang: ovU, purlinD: dpU, endRun: s.endRun, topRun: s.topRun });
    roofRec(W / 2 + ov, D / 2 + ov, yEl, Hs, R, { run: R - ovU, yM: s.y + yEu, prof2: { H: s.roofH, D: BU }, cap2: s.roof === 'luding' ? s.topRun : undefined });
  } else {
    const B = D / 2 + ov;
    const yE = yB + bracketH + 0.37 - (s.roofH / B) * 0.62 * dp;
    buildRoof(ctx, { ...common, A: W / 2 + ov, B, yE, type: s.roof, H: s.roofH, overhang: ov, purlinD: dp, endRun: s.endRun, topRun: s.topRun });
    roofRec(W / 2 + ov, B, yE, s.roofH, B, { cap: s.roof === 'luding' ? s.topRun : undefined });
  }

  // ---- 隔扇、槛窗、墙 ----
  const top = colTop - beamH;
  const openH = top - baseH;
  const bay = (side, i) => {
    if (side === 'front') return { cx: (xs[i] + xs[i + 1]) / 2, cz: zf, len: xs[i + 1] - xs[i], ry: 0 };
    if (side === 'back') return { cx: (xs[i] + xs[i + 1]) / 2, cz: zb, len: xs[i + 1] - xs[i], ry: Math.PI };
    if (side === 'right') return { cx: xr, cz: (zs[i] + zs[i + 1]) / 2, len: zs[i + 1] - zs[i], ry: Math.PI / 2 };
    return { cx: xl, cz: (zs[i] + zs[i + 1]) / 2, len: zs[i + 1] - zs[i], ry: -Math.PI / 2 };
  };
  const inWall = (side, i) => {
    if (side === 'front' || side === 'back') return true;
    const z0 = zs[i];
    const z1 = zs[i + 1];
    return z0 >= Math.min(zf, zb) - 0.01 && z1 <= Math.max(zf, zb) + 0.01;
  };
  const sideList = [
    ['front', front, nx],
    ['back', back, nx],
    ['left', left, nz],
    ['right', right, nz],
  ];
  for (const [side, kinds, count] of sideList) {
    for (let i = 0; i < count; i++) {
      const kind = inWall(side, i) ? kinds[i] || 'wall' : 'open';
      if (kind === 'open') continue;
      const b = bay(side, i);
      const Mb = mat4(b.cx, 0, b.cz, 0, b.ry, 0);
      const cw = b.len - colR * 1.7;
      const local = (g) => g.applyMatrix4(Mb);
      if (kind === 'wall') {
        const g = metricUV(box(b.len, openH, 0.5), 3);
        g.translate(0, baseH + openH / 2, 0);
        ctx.geo(local(g), 'wallred');
        const base = metricUV(box(b.len, 1.0, 0.56), 1.6);
        base.translate(0, baseH + 0.5, 0);
        ctx.geo(local(base), 'brick');
      } else if (kind === 'window') {
        const sh = 1.1;
        const sill = metricUV(box(cw, sh, 0.4), 1.6);
        sill.translate(0, baseH + sh / 2, 0);
        ctx.geo(local(sill), 'brick');
        const cap = metricUV(box(cw + 0.06, 0.08, 0.5), 2);
        cap.translate(0, baseH + sh + 0.04, 0);
        ctx.geo(local(cap), 'marble');
        const wh = openH - sh - 0.12;
        const key = winVariant(wh);
        const n = Math.max(2, Math.round(cw / 0.98));
        const lw = cw / n;
        for (let k = 0; k < n; k++) leaf(ctx, Mb, key, -cw / 2 + lw * (k + 0.5), baseH + sh + 0.08, lw, wh, false, 'winCardMat');
      } else {
        const isOpen = kind === 'dooropen';
        const th = isOpen ? 0 : 0.12;
        const lintelY = baseH + openH * 0.74;
        const lh = lintelY - baseH - th - 0.07;
        const key = leafVariant(lh);
        const n = Math.max(2, Math.round(cw / 0.98));
        const lw = cw / n;
        for (let k = 0; k < n; k++) {
          // 开启的门扇全部叠到门框两侧（lx 为门轴位置）
          const lx = isOpen ? (k < n / 2 ? -cw / 2 + 0.12 + k * 0.13 : cw / 2 - 0.12 - (n - 1 - k) * 0.13) : -cw / 2 + lw * (k + 0.5);
          leaf(ctx, Mb, key, lx, baseH + th, lw, lh, isOpen, 'leafCardMat');
        }
        const lintel = box(cw, 0.14, 0.14);
        lintel.translate(0, lintelY + 0.07, 0);
        ctx.geo(local(lintel), 'woodred');
        if (!isOpen) {
          const thr = box(cw, th, 0.12);
          thr.translate(0, baseH + th / 2, 0);
          ctx.geo(local(thr), 'woodred');
        }
        // 门簪
        const np = n >= 4 ? 4 : 2;
        for (let k = 0; k < np; k++) {
          const px = -cw / 2 + (cw * (k + 0.5)) / np;
          ctx.inst('bar', 'gilt', Mb.clone().multiply(mat4(px, lintelY + 0.07, 0.1, 0, 0, 0, 0.085, 0.085, 0.16)));
        }
        // 横披窗
        const wh = top - lintelY - 0.2;
        if (wh > 0.4) {
          const wk = winVariant(wh);
          for (let k = 0; k < n; k++) leaf(ctx, Mb, wk, -cw / 2 + lw * (k + 0.5), lintelY + 0.14, lw, wh, false, 'winCardMat');
        }
        if (isOpen) {
          // 叠在门框两侧的门扇
          const stack = 0.12 + (n / 2 - 1) * 0.13 + 0.1;
          ctx.boxM(Mb, -cw / 2, -lw, -cw / 2 + stack, 0, 1e9, yLo);
          ctx.boxM(Mb, cw / 2 - stack, -lw, cw / 2, 0, 1e9, yLo);
        }
      }
      // 碰撞：墙面
      if (kind !== 'dooropen') {
        const hx = (b.len / 2) * Math.abs(Math.cos(b.ry)) + 0.25 * Math.abs(Math.sin(b.ry));
        const hz = (b.len / 2) * Math.abs(Math.sin(b.ry)) + 0.25 * Math.abs(Math.cos(b.ry));
        ctx.box(b.cx - hx, b.cz - hz, b.cx + hx, b.cz + hz, 1e9, yLo);
      }
    }
  }

  // ---- 天花（廊下与室内顶面） ----
  const ceil = planeXZ(W, D, 2, 0);
  ceil.rotateX(Math.PI);
  ceil.computeVertexNormals();
  ceil.translate(0, top + 0.02, 0);
  ctx.geo(ceil, 'soffit');

  // ---- 室内地面与宝座 ----
  if (s.interior) {
    const zi = (zf + zb) / 2;
    ctx.geo(planeXZ(W - 0.1, zf - zb - 0.1, 1.6, baseH + 0.012).translate(0, 0, zi), 'brickIn');
    if (s.throne) throne(ctx, 0, baseH, zi, s.throne, yLo);
  }

  // ---- 匾额 ----
  // 统一挂在正面前檐的额枋上（明间正中）：上沿贴着额枋上沿，整体略向前倾；背面用两根铜钩挂在额枋上
  if (s.plaque) {
    const tilt = 0.1;
    const ph = s.plaqueH || Math.max(1.5, Math.min(3.0, colH * 0.4));
    const pw = s.plaqueW || ph * 0.62;
    const py = colTop - 0.04 - ph / 2;
    const pz = zs[nz] + 0.15 + 0.13 + 0.03 + Math.sin(tilt) * (ph / 2);
    const p = makePlaque(s.plaque, pw, ph);
    p.children[0].material = ctx.reg.mat('gilt');
    const Mp = mat4(0, py, pz, tilt, 0, 0);
    ctx.object(p, Mp);
    const hl = Math.sin(tilt) * (ph - 0.12) + 0.08;
    for (const sx of [-1, 1]) {
      const hook = box(0.05, 0.05, hl);
      hook.translate(sx * pw * 0.3, ph / 2 - 0.12, -0.13 - hl / 2 + 0.02);
      hook.applyMatrix4(Mp);
      ctx.geo(hook, 'gilt');
    }
  }

  // ---- 宫灯 ----
  if (s.lanterns !== false) {
    const sc = s.lanternScale || 1.25;
    const mid = Math.floor(nx / 2);
    const hang = (lx, y, zl) => {
      const M = ctx.M.clone().multiply(mat4(lx, y, zl));
      const e = M.elements;
      app.lanterns.push({ x: e[12], y: e[13] - 0.5 * sc, z: e[14], s: sc });
      const L = mat4(lx, y, zl, 0, 0, 0, sc, sc, sc);
      ctx.inst('lanternFrame', 'lanternFrame', L);
      ctx.inst('lanternSilk', 'lanternSilk', L);
      ctx.inst('lanternTassel', 'tassel', L);
    };
    // 檐下：挂在檐柱间的额枋下皮；悬匾的明间让开
    const rows = [];
    if (porch) rows.push(zs[nz]);
    if (s.backPorch) rows.push(zs[0]);
    if (!rows.length) rows.push(zs[nz]);
    for (const zl of rows) {
      for (let i = 0; i < nx; i++) {
        if (s.lanternEvery && i % s.lanternEvery !== 0) continue;
        if (s.plaque && zl === zs[nz] && i === mid) continue;
        hang((xs[i] + xs[i + 1]) / 2, colTop - beamH, zl);
      }
    }
    // 殿内：挂在天花下
    if (s.interior) {
      const zi = (zf + zb) / 2;
      for (let i = 0; i < nx; i++) {
        if (s.lanternEvery && i % s.lanternEvery !== 0) continue;
        hang((xs[i] + xs[i + 1]) / 2, top + 0.02, zi);
      }
    }
  }

  ctx.end();
  return { W, D, hw, hd, colTop, zf, zb, xs, zs };
}
