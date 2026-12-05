// 屋顶生成器：举折曲面、瓦垄（近景实体 / 远景法线贴图）、檐口、望板、椽子、屋脊、吻兽
import * as THREE from 'three';
import { merge, mat4 } from '../core/geo.js';
import { ROOF_ROW_SPACING as SP, ROOF_COURSE as COURSE, ROOF_ROW_RADIUS as RR } from '../render/proctex.js';

const Y = new THREE.Vector3(0, 1, 0);
const GA = 0.62; // 举折：檐口平缓、屋脊陡峻
const ARC = 1.1; // 坡面弧长与水平投影的近似比
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// 远景级别的占位几何体（退化三角形，不产生像素）
const EMPTY_GEO = new THREE.BufferGeometry();
EMPTY_GEO.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
EMPTY_GEO.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
EMPTY_GEO.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2));

// 屋面曲线：水平进深 d → 升高
export function makeProfile(H, D, round = false) {
  if (round) {
    return {
      H,
      D,
      rise: (d) => H * Math.sin(Math.min(1, d / D) * Math.PI * 0.5),
      slope: (d) => (H / D) * Math.cos(Math.min(1, d / D) * Math.PI * 0.5) * Math.PI * 0.5,
    };
  }
  return {
    H,
    D,
    rise: (d) => {
      const u = d / D;
      return H * (GA * u + (1 - GA) * u * u);
    },
    slope: (d) => (H / D) * (GA + 2 * (1 - GA) * (d / D)),
  };
}

// 翼角起翘：靠近檐角处檐口抬高
function makeLift(amount, lc, lc2) {
  if (!amount) return () => 0;
  return (e, d) => {
    const w = Math.max(0, 1 - e / lc);
    const w2 = Math.max(0, 1 - d / lc2);
    return amount * w * w * w2 * w2;
  };
}

// 四个坡面：O 檐口起点，E 沿檐口方向，I 水平进深方向（向上坡），dmax(s) 为该处进深上限
function makeSlopes(A, B, type, o) {
  const front = { O: V(-A, 0, B), E: V(1, 0, 0), I: V(0, 0, -1), L: 2 * A, name: 'front' };
  const back = { O: V(A, 0, -B), E: V(-1, 0, 0), I: V(0, 0, 1), L: 2 * A, name: 'back' };
  const east = { O: V(A, 0, B), E: V(0, 0, -1), I: V(-1, 0, 0), L: 2 * B, name: 'east' };
  const west = { O: V(-A, 0, -B), E: V(0, 0, 1), I: V(1, 0, 0), L: 2 * B, name: 'west' };
  const hip = (L, half) => (s) => Math.max(0, Math.min(half, s, L - s));
  const cap = (fn, c) => (s) => Math.min(c, fn(s));
  let list;
  if (type === 'wudian') {
    front.dmax = hip(2 * A, B);
    back.dmax = front.dmax;
    east.dmax = hip(2 * B, B);
    west.dmax = east.dmax;
    list = [front, back, east, west];
  } else if (type === 'cuanjian') {
    front.dmax = hip(2 * A, A);
    back.dmax = front.dmax;
    east.dmax = hip(2 * B, B);
    west.dmax = east.dmax;
    list = [front, back, east, west];
  } else if (type === 'luding') {
    const tr = o.topRun ?? Math.min(A, B) * 0.5;
    front.dmax = cap(hip(2 * A, A), tr);
    back.dmax = front.dmax;
    east.dmax = cap(hip(2 * B, B), tr);
    west.dmax = east.dmax;
    list = [front, back, east, west];
  } else if (type === 'skirt') {
    front.dmax = cap(hip(2 * A, A), o.run);
    back.dmax = front.dmax;
    east.dmax = cap(hip(2 * B, B), o.run);
    west.dmax = east.dmax;
    list = [front, back, east, west];
  } else if (type === 'xieshan') {
    const er = o.endRun ?? B * 0.5;
    const xg = A - er;
    front.dmax = (s) => {
      const e = Math.min(s, 2 * A - s);
      return e >= xg ? B : Math.min(e, er);
    };
    back.dmax = front.dmax;
    east.dmax = cap(hip(2 * B, B), er);
    west.dmax = east.dmax;
    front.breaks = [xg, 2 * A - xg];
    back.breaks = front.breaks;
    list = [front, back, east, west];
  } else {
    // 悬山 / 卷棚：只有前后两坡
    front.dmax = () => B;
    back.dmax = front.dmax;
    list = [front, back];
  }
  return list;
}

function sampleS(sl, maxStep = 1.6) {
  const L = sl.L;
  const set = new Set([0, L]);
  if (sl.breaks) for (const b of sl.breaks) set.add(b);
  const n = Math.max(2, Math.ceil(L / maxStep));
  for (let i = 1; i < n; i++) set.add((L * i) / n);
  const lc = Math.min(6, L * 0.3);
  for (let i = 1; i <= 4; i++) {
    set.add((lc * i) / 4);
    set.add(L - (lc * i) / 4);
  }
  return [...set].filter((v) => v >= 0 && v <= L).sort((a, b) => a - b);
}

function pt(sl, s, d, P, yE, lift, out) {
  out.copy(sl.O).addScaledVector(sl.E, s).addScaledVector(sl.I, d);
  out.y = yE + P.rise(d) + lift(Math.min(s, sl.L - s), d);
  return out;
}

// 坡面在进深 d 处的切向 T 与外法线 N
function frame(sl, d, P) {
  const T = sl.I.clone().addScaledVector(Y, P.slope(d)).normalize();
  const N = new THREE.Vector3().crossVectors(sl.E, T).normalize();
  return { T, N };
}

function deckGeo(sl, P, yE, lift, nd) {
  const ss = sampleS(sl);
  const ns = ss.length;
  const cols = nd + 1;
  const pos = new Float32Array(ns * cols * 3);
  const uv = new Float32Array(ns * cols * 2);
  const idx = [];
  const p = V();
  for (let i = 0; i < ns; i++) {
    const s = ss[i];
    const dm = sl.dmax(s);
    for (let j = 0; j <= nd; j++) {
      const d = (dm * j) / nd;
      pt(sl, s, d, P, yE, lift, p);
      const k = i * cols + j;
      pos[k * 3] = p.x;
      pos[k * 3 + 1] = p.y;
      pos[k * 3 + 2] = p.z;
      uv[k * 2] = s / (2 * SP);
      uv[k * 2 + 1] = (d * ARC) / (2 * COURSE);
    }
  }
  for (let i = 0; i < ns - 1; i++) {
    for (let j = 0; j < nd; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 实体瓦垄（筒瓦）+ 瓦当 + 滴水
function rowsGeo(sl, P, yE, lift, detail) {
  const nRows = Math.floor(sl.L / SP + 1e-6);
  const nj = detail >= 2 ? 7 : 4;
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const C = V();
  const p = V();
  for (let k = 0; k < nRows; k++) {
    const s = (k + 0.5) * SP;
    const dm = sl.dmax(s);
    if (dm < 0.35) continue;
    const dEnd = dm - 0.08;
    const base = pos.length / 3;
    for (let j = 0; j <= nj; j++) {
      const d = (dEnd * j) / nj;
      pt(sl, s, d, P, yE, lift, C);
      const { N } = frame(sl, d, P);
      for (let q = 0; q <= 4; q++) {
        const th = (q / 4) * Math.PI;
        const c = Math.cos(th);
        const sn = Math.sin(th);
        const off = RR * sn - 0.004;
        pos.push(C.x + sl.E.x * RR * c + N.x * off, C.y + sl.E.y * RR * c + N.y * off, C.z + sl.E.z * RR * c + N.z * off);
        nor.push(sl.E.x * c + N.x * sn, sl.E.y * c + N.y * sn, sl.E.z * c + N.z * sn);
        uv.push((s + RR * c) / (2 * SP), (d * ARC) / (2 * COURSE));
      }
    }
    for (let j = 0; j < nj; j++) {
      for (let q = 0; q < 4; q++) {
        const a = base + j * 5 + q;
        const b = a + 1;
        const c2 = a + 5;
        const d2 = c2 + 1;
        idx.push(a, c2, b, b, c2, d2);
      }
    }
    // 瓦当
    pt(sl, s, 0, P, yE, lift, C);
    const f0 = frame(sl, 0, P);
    const cc = C.clone().addScaledVector(f0.N, -RR * 0.25).addScaledVector(f0.T, -0.012);
    const cb = pos.length / 3;
    pos.push(cc.x, cc.y, cc.z);
    nor.push(-f0.T.x, -f0.T.y, -f0.T.z);
    uv.push(0.25, 0.5);
    for (let q = 0; q <= 8; q++) {
      const ph = (q / 8) * Math.PI * 2;
      const c = Math.cos(ph);
      const sn = Math.sin(ph);
      pos.push(cc.x + (sl.E.x * c + f0.N.x * sn) * RR, cc.y + (sl.E.y * c + f0.N.y * sn) * RR, cc.z + (sl.E.z * c + f0.N.z * sn) * RR);
      nor.push(-f0.T.x, -f0.T.y, -f0.T.z);
      uv.push(0.25, 0.5);
    }
    for (let q = 0; q < 8; q++) idx.push(cb, cb + 1 + q, cb + 2 + q);
  }
  // 滴水
  const w = SP / 2 - RR;
  const nrm = sl.I.clone().multiplyScalar(-1).addScaledVector(Y, -0.25).normalize();
  for (let k = 0; k < nRows - 1; k++) {
    const st = (k + 1) * SP;
    if (sl.dmax(st) < 0.35) continue;
    const a = pt(sl, st - w, 0, P, yE, lift, V());
    const b = pt(sl, st + w, 0, P, yE, lift, V());
    const c = pt(sl, st, 0, P, yE, lift, p).addScaledVector(Y, -0.13).addScaledVector(sl.I, -0.015);
    const base = pos.length / 3;
    pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    for (let q = 0; q < 3; q++) {
      nor.push(nrm.x, nrm.y, nrm.z);
      uv.push(0.25, 0.3);
    }
    idx.push(base, base + 1, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// 连檐：檐口下方的木条
function fasciaGeo(sl, P, yE, lift) {
  const ss = sampleS(sl, 2.5);
  const pos = [];
  const uv = [];
  const idx = [];
  const p = V();
  for (const s of ss) {
    pt(sl, s, 0, P, yE, lift, p);
    pos.push(p.x, p.y - 0.01, p.z, p.x, p.y - 0.15, p.z);
    uv.push(s, 0, s, 0.14);
  }
  for (let i = 0; i < ss.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 望板：檐下望进去的木板面
function soffitGeo(sl, P, yE, lift, ds) {
  const ss = sampleS(sl, 2.5);
  const pos = [];
  const uv = [];
  const idx = [];
  const p = V();
  for (const s of ss) {
    const dm = sl.dmax(s);
    const d1 = Math.max(0.06, Math.min(ds, dm - 0.05));
    for (const d of [0.03, d1]) {
      pt(sl, s, d, P, yE, lift, p);
      const { N } = frame(sl, d, P);
      p.addScaledVector(N, -0.125);
      pos.push(p.x, p.y, p.z);
      uv.push(s, d);
    }
  }
  for (let i = 0; i < ss.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function rafters(ctx, sl, P, yE, lift, ds, dp) {
  const p0 = V();
  const p1 = V();
  const Z = V();
  const m = new THREE.Matrix4();
  const sc = V();
  const n = Math.floor(sl.L / 0.3);
  const place = (s, dA, dB, drop, w) => {
    pt(sl, s, dA, P, yE, lift, p0);
    pt(sl, s, dB, P, yE, lift, p1);
    const len = p0.distanceTo(p1);
    if (len < 0.3) return;
    Z.subVectors(p0, p1).normalize();
    const { N } = frame(sl, (dA + dB) / 2, P);
    m.makeBasis(sl.E, N, Z);
    m.scale(sc.set(w, w, len));
    m.setPosition((p0.x + p1.x) / 2 - N.x * drop, (p0.y + p1.y) / 2 - N.y * drop, (p0.z + p1.z) / 2 - N.z * drop);
    ctx.inst('rafter', 'woodred', m);
  };
  for (let k = 0; k < n; k++) {
    const s = 0.15 + k * 0.3;
    const dm = sl.dmax(s);
    if (dm < dp + 0.6) continue;
    place(s, dp + 0.1, Math.min(ds, dm - 0.05), 0.31, 0.11); // 檐椽
    place(s, 0.03, Math.min(dp + 0.75, dm - 0.05), 0.19, 0.1); // 飞椽
  }
  // 挑檐桁
  const L = sl.L - 2 * dp;
  if (L > 1) {
    const C = pt(sl, sl.L / 2, dp, P, yE, lift, V());
    const { T, N } = frame(sl, dp, P);
    m.makeBasis(T, N, sl.E);
    m.scale(sc.set(0.15, 0.15, L));
    m.setPosition(C.x - N.x * 0.5, C.y - N.y * 0.5, C.z - N.z * 0.5);
    ctx.inst('bar', 'woodred', m);
  }
}

// 沿路径扫掠截面（屋脊、博风板等）。prof: [[横向, 竖向], ...] 闭合多边形
export function sweep(path, prof, { capStart = true, capEnd = true } = {}) {
  const n = path.length;
  const m = prof.length;
  if (n < 2) return new THREE.BufferGeometry();
  let cx = 0;
  let cy = 0;
  for (const p of prof) {
    cx += p[0];
    cy += p[1];
  }
  cx /= m;
  cy /= m;
  const pos = [];
  const uv = [];
  const frames = [];
  let len = 0;
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(n - 1, i + 1)];
    const T = new THREE.Vector3().subVectors(b, a).normalize();
    const U = new THREE.Vector3().copy(Y).addScaledVector(T, -Y.dot(T)).normalize();
    const S = new THREE.Vector3().crossVectors(T, U).normalize();
    if (i > 0) len += path[i].distanceTo(path[i - 1]);
    frames.push({ P: path[i], S, U, T, len });
  }
  const pt2 = (f, p) => [
    f.P.x + f.S.x * p[0] + f.U.x * p[1],
    f.P.y + f.S.y * p[0] + f.U.y * p[1],
    f.P.z + f.S.z * p[0] + f.U.z * p[1],
  ];
  const push = (v, u, w) => {
    pos.push(v[0], v[1], v[2]);
    uv.push(u, w);
  };
  for (let i = 0; i < n - 1; i++) {
    const f0 = frames[i];
    const f1 = frames[i + 1];
    for (let j = 0; j < m; j++) {
      const p0 = prof[j];
      const p1 = prof[(j + 1) % m];
      const a = pt2(f0, p0);
      const b = pt2(f0, p1);
      const c = pt2(f1, p1);
      const d = pt2(f1, p0);
      const mx = (p0[0] + p1[0]) / 2 - cx;
      const my = (p0[1] + p1[1]) / 2 - cy;
      let nx = p1[1] - p0[1];
      let ny = -(p1[0] - p0[0]);
      if (nx * mx + ny * my < 0) {
        nx = -nx;
        ny = -ny;
      }
      const ow = [f0.S.x * nx + f0.U.x * ny, f0.S.y * nx + f0.U.y * ny, f0.S.z * nx + f0.U.z * ny];
      const ux = b[0] - a[0];
      const uy = b[1] - a[1];
      const uz = b[2] - a[2];
      const vx = c[0] - a[0];
      const vy = c[1] - a[1];
      const vz = c[2] - a[2];
      const dot = (uy * vz - uz * vy) * ow[0] + (uz * vx - ux * vz) * ow[1] + (ux * vy - uy * vx) * ow[2];
      const u0 = f0.len;
      const u1 = f1.len;
      const v0 = j / m;
      const v1 = (j + 1) / m;
      if (dot >= 0) {
        push(a, u0, v0);
        push(b, u0, v1);
        push(c, u1, v1);
        push(a, u0, v0);
        push(c, u1, v1);
        push(d, u1, v0);
      } else {
        push(a, u0, v0);
        push(c, u1, v1);
        push(b, u0, v1);
        push(a, u0, v0);
        push(d, u1, v0);
        push(c, u1, v1);
      }
    }
  }
  const cap = (f, sign) => {
    const cen = pt2(f, [cx, cy]);
    const nrm = [f.T.x * sign, f.T.y * sign, f.T.z * sign];
    for (let j = 0; j < m; j++) {
      const a = pt2(f, prof[j]);
      const b = pt2(f, prof[(j + 1) % m]);
      const ux = a[0] - cen[0];
      const uy = a[1] - cen[1];
      const uz = a[2] - cen[2];
      const vx = b[0] - cen[0];
      const vy = b[1] - cen[1];
      const vz = b[2] - cen[2];
      const dot = (uy * vz - uz * vy) * nrm[0] + (uz * vx - ux * vz) * nrm[1] + (ux * vy - uy * vx) * nrm[2];
      if (dot >= 0) {
        push(cen, 0.5, 0.5);
        push(a, 0, 0);
        push(b, 1, 0);
      } else {
        push(cen, 0.5, 0.5);
        push(b, 1, 0);
        push(a, 0, 0);
      }
    }
  };
  if (capStart) cap(frames[0], -1);
  if (capEnd) cap(frames[n - 1], 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function gableWall(x, zHalf, yBot, topFn, sign) {
  const n = 12;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const z = -zHalf + (2 * zHalf * i) / n;
    const yt = topFn(z);
    pos.push(x, yt, z, x, yBot, z);
    uv.push(z, yt, z, yBot);
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    if (sign > 0) idx.push(a, c, b, b, c, d);
    else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/*
  o = {
    A, B          檐口边缘的半宽、半深
    yE            檐口高度
    type          'wudian' | 'xieshan' | 'cuanjian' | 'luding' | 'skirt' | 'xuanshan' | 'juanpeng'
    H, D          屋面总高、曲线基准进深（默认 B）
    endRun        歇山：山面博脊以下的进深
    run           腰檐：进深
    topRun        盝顶：平顶的进深
    lift          翼角起翘高度
    tileMat       瓦面材质；ridgeMat 屋脊材质
    detail        0 只有法线贴图屋面；1/2 实体瓦垄（2 更密）
    overhang      出檐（用于望板、椽子、挑檐桁的位置）
    beasts        走兽数量；beastSize 走兽尺寸；ridgeW / ridgeH 屋脊截面
    wen           正吻尺寸（0 表示不要）；finial 宝顶尺寸
  }
*/
export function buildRoof(ctx, o) {
  const { A, B, yE, type } = o;
  const tileMat = o.tileMat || 'roofQing';
  const ridgeMat = o.ridgeMat || tileMat;
  const detail = o.detail ?? 2;
  const P = makeProfile(o.H, o.D ?? B, type === 'juanpeng');
  const lift = makeLift(o.lift || 0, o.liftLen || Math.min(7, A * 0.45), 3.6);
  const slopes = makeSlopes(A, B, type, o);
  const decks = [];
  const rows = [];
  const ds = o.soffit ?? (o.overhang || 2) + 0.5;
  const dp = o.purlinD ?? Math.max(0.6, (o.overhang || 2) - 0.8);

  for (const sl of slopes) {
    const deck = deckGeo(sl, P, yE, lift, o.nd || 8);
    decks.push(deck);
    if (detail >= 1) rows.push(rowsGeo(sl, P, yE, lift, detail));
    ctx.geo(fasciaGeo(sl, P, yE, lift), 'woodred');
    if (o.soffit !== 0) {
      ctx.geo(soffitGeo(sl, P, yE, lift, ds), 'soffit');
      rafters(ctx, sl, P, yE, lift, ds, dp);
    }
  }
  const lodDist = o.lodDist || 75;
  ctx.geoLOD(merge(decks), merge(decks.map((g) => g.clone())), tileMat, lodDist);
  // 实体瓦垄只在近景显示，且不参与阴影（阴影由屋面承担）
  if (rows.length) ctx.geoLOD(merge(rows), EMPTY_GEO, tileMat, lodDist, { cast: false, tag: 'rows' });

  // ---- 屋脊 ----
  const rw = o.ridgeW || 0.34;
  const rh = o.ridgeH || 0.5;
  const prof = [
    [-rw / 2, -0.14],
    [rw / 2, -0.14],
    [rw / 2, rh * 0.45],
    [rw * 0.32, rh * 0.52],
    [rw * 0.32, rh],
    [-rw * 0.32, rh],
    [-rw * 0.32, rh * 0.52],
    [-rw / 2, rh * 0.45],
  ];
  let Lr = 0;
  if (type === 'wudian') Lr = Math.max(0.4, A - B);
  else if (type === 'xieshan') Lr = A - o.endRun;
  else if (type === 'xuanshan') Lr = A + 0.15;
  const yTop = yE + P.rise(B);
  if (Lr > 0) {
    const path = [];
    for (let i = 0; i <= 6; i++) path.push(V(-Lr + (2 * Lr * i) / 6, yTop - 0.02, 0));
    ctx.geo(sweep(path, prof), ridgeMat);
    if (o.wen !== 0) {
      const s = o.wen || rh * 1.7;
      ctx.inst('wen', ridgeMat, mat4(Lr + 0.02, yTop - 0.12, 0, 0, Math.PI, 0, s, s, s));
      ctx.inst('wen', ridgeMat, mat4(-Lr - 0.02, yTop - 0.12, 0, 0, 0, 0, s, s, s));
    }
  }
  // 垂脊（歇山）：沿山面檐边从正脊到博脊
  if (type === 'xieshan') {
    const xg = A - o.endRun;
    const fr = slopes[0];
    const bk = slopes[1];
    for (const sx of [-1, 1]) {
      for (const sl of [fr, bk]) {
        const s = sl === fr ? A + sx * xg : A - sx * xg;
        const path = [];
        for (let i = 0; i <= 6; i++) {
          const d = B - ((B - o.endRun) * i) / 6;
          path.push(pt(sl, s, d, P, yE, lift, V()).addScaledVector(Y, 0.03));
        }
        ctx.geo(sweep(path, prof), ridgeMat);
      }
    }
  }
  // 角脊 / 戗脊
  const hipTop =
    type === 'wudian' ? B : type === 'cuanjian' ? A : type === 'luding' ? o.topRun : type === 'skirt' ? o.run : type === 'xieshan' ? o.endRun : 0;
  const hipPt = (sx, sz, d) => V(sx * (A - d), yE + P.rise(d) + lift(d, d) + 0.03, sz * (B - d));
  if (hipTop > 0) {
    const bs = o.beastSize || 0.42;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const path = [];
        const n = Math.max(4, Math.ceil(hipTop / 1.2));
        for (let i = 0; i <= n; i++) {
          const d = hipTop - ((hipTop - 0.14) * i) / n;
          path.push(hipPt(sx, sz, d));
        }
        ctx.geo(sweep(path, prof), ridgeMat);
        const nb = o.beasts || 0;
        const ry = Math.atan2(sx, sz);
        for (let i = 0; i < nb; i++) {
          const d = 0.5 + i * (o.beastGap || 0.42);
          if (d > hipTop - 0.5) break;
          const p = hipPt(sx, sz, d);
          ctx.inst(['beastA', 'beastB', 'beastC'][i % 3], ridgeMat, mat4(p.x, p.y + rh * 0.9, p.z, 0, ry, 0, bs, bs, bs));
        }
        if (nb > 0) {
          const p = hipPt(sx, sz, 0.16);
          ctx.inst('xianren', ridgeMat, mat4(p.x, p.y + rh * 0.9, p.z, 0, ry, 0, bs * 1.15, bs * 1.15, bs * 1.15));
        }
      }
    }
  }
  // 盝顶：平顶与围脊
  if (type === 'luding') {
    const a = A - o.topRun;
    const b = B - o.topRun;
    const y = yE + P.rise(o.topRun);
    const top = new THREE.PlaneGeometry(2 * a, 2 * b, 1, 1);
    top.rotateX(-Math.PI / 2);
    top.translate(0, y, 0);
    ctx.geo(top, tileMat);
    const loop = [V(-a, y, -b), V(a, y, -b), V(a, y, b), V(-a, y, b), V(-a, y, -b)];
    ctx.geo(sweep(loop, prof, { capStart: false, capEnd: false }), ridgeMat);
    if (o.finial) ctx.inst('baoding', o.finialMat || 'gilt', mat4(0, y, 0, 0, 0, 0, o.finial, o.finial, o.finial));
  }
  if (type === 'cuanjian' && o.finial) {
    ctx.inst('baoding', o.finialMat || 'gilt', mat4(0, yTop - 0.15, 0, 0, 0, 0, o.finial, o.finial, o.finial));
  }
  // 山花与博风板
  if (type === 'xieshan' || type === 'xuanshan') {
    const xg = type === 'xieshan' ? A - o.endRun : A;
    const zh = type === 'xieshan' ? B - o.endRun : B;
    const yBot = type === 'xieshan' ? yE + P.rise(o.endRun) - 0.3 : yE - 0.5;
    const topFn = (z) => yE + P.rise(B - Math.abs(z)) - 0.1;
    for (const sx of [-1, 1]) {
      ctx.geo(gableWall(sx * xg, zh, yBot, topFn, sx), 'gable');
      const path = [];
      for (let i = 0; i <= 12; i++) {
        const z = -zh + (2 * zh * i) / 12;
        path.push(V(sx * (xg + 0.09), topFn(z) + 0.06, z));
      }
      ctx.geo(sweep(path, [[-0.05, -0.5], [0.05, -0.5], [0.05, 0.05], [-0.05, 0.05]]), 'woodred');
      // 悬鱼
      ctx.inst('xuanyu', 'gilt', mat4(sx * (xg + 0.16), yTop - 0.25, 0, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0, rh * 1.6, rh * 1.6, rh * 1.6));
    }
  }
  return { P, lift, slopes, yTop };
}
