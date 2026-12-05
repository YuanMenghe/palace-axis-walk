// 文物模型共用工具：程序化贴图与材质的模块级缓存、几何小工具、人偶
// 注意：build() 会被调用两次（场景里一次、近看模式一次），所有贴图/材质/几何体都必须走 cached()
import * as THREE from 'three';
import { merge } from '../core/geo.js';
import { makeCanvas, canvasTexture, pixelCanvas, heightToNormalCanvas } from '../core/texgen.js';
import { fbm2, worley2 } from '../core/noise.js';

const CACHE = new Map();
export function cached(key, fn) {
  if (!CACHE.has(key)) CACHE.set(key, fn());
  return CACHE.get(key);
}

export const FONT = '"Noto Serif SC","Source Han Serif SC","Songti SC","STSong","SimSun","Microsoft YaHei",serif';
export const TAU = Math.PI * 2;
export const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function mesh(geo, mat, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

// 按材质键收集几何体，最后每种材质合并成一个网格
export class Builder {
  constructor() {
    this.parts = new Map();
  }
  add(key, ...geos) {
    if (!this.parts.has(key)) this.parts.set(key, []);
    for (const g of geos) if (g) this.parts.get(key).push(g);
    return this;
  }
  // 把另一组 { 键: [几何体] } 并入（可带变换）
  addParts(parts, m4) {
    for (const k of Object.keys(parts)) {
      for (const g of parts[k]) {
        const gg = m4 ? g.clone().applyMatrix4(m4) : g;
        this.add(k, gg);
      }
    }
    return this;
  }
  build(mats, group = new THREE.Group()) {
    for (const [k, list] of this.parts) {
      if (!mats[k]) throw new Error('缺少材质 ' + k);
      const g = list.length === 1 ? list[0] : merge(list);
      group.add(mesh(g, mats[k]));
    }
    return group;
  }
}

// ---------- 几何小工具 ----------

// 锥形圆柱段：从 a 到 b（a、b 为 [x,y,z]）
export function limb(a, b, ra, rb, seg = 10) {
  const A = new THREE.Vector3(a[0], a[1], a[2]);
  const B = new THREE.Vector3(b[0], b[1], b[2]);
  const d = B.clone().sub(A);
  const len = d.length();
  const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}

export function ball(c, r, ws = 12, hs = 8) {
  const g = new THREE.SphereGeometry(r, ws, hs);
  g.translate(c[0], c[1], c[2]);
  return g;
}

// 沿路径的变半径管（截面可为多边形），返回几何体
export function pathTube(pts, radii, radial = 8, closed = false) {
  const curve = new THREE.CatmullRomCurve3(
    pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    closed,
    'catmullrom',
    0.5
  );
  const n = Math.max(2, pts.length * 4);
  const frames = curve.computeFrenetFrames(n, closed);
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPointAt(Math.min(1, t));
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const rr = typeof radii === 'function' ? radii(t) : radii[Math.min(radii.length - 1, Math.round(t * (radii.length - 1)))];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      const cx = Math.cos(a);
      const sx = Math.sin(a);
      const nx = N.x * cx + B.x * sx;
      const ny = N.y * cx + B.y * sx;
      const nz = N.z * cx + B.z * sx;
      pos.push(p.x + nx * rr, p.y + ny * rr, p.z + nz * rr);
      nor.push(nx, ny, nz);
      uv.push(j / radial, t * 4);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// 方形车削：profile 为 [半宽, y] 序列（自下而上），绕 Y 轴做成四棱台形；带小倒角
// UV：u 沿周长（四面各占 1/4，+Z 面为 u∈[0,0.25]），v = y / 高度范围
export function squareLathe(profile, { chamfer = 0.012, v0 = 0, v1 = 1 } = {}) {
  const pos = [];
  const uv = [];
  const ring = (hw, y) => {
    const c = Math.min(chamfer, hw * 0.3);
    return [
      [-hw + c, hw],
      [hw - c, hw],
      [hw, hw - c],
      [hw, -hw + c],
      [hw - c, -hw],
      [-hw + c, -hw],
      [-hw, -hw + c],
      [-hw, hw - c],
    ].map((p) => [p[0], y, p[1]]);
  };
  // 面的顺序：0:+Z 主面 1:倒角 2:+X 主面 3:倒角 4:-Z 主面 5:倒角 6:-X 主面 7:倒角
  const useg = [0, 0.22, 0.25, 0.47, 0.5, 0.72, 0.75, 0.97, 1.0];
  for (let i = 0; i < profile.length - 1; i++) {
    const [w0, y0] = profile[i];
    const [w1, y1] = profile[i + 1];
    const r0 = ring(w0, y0);
    const r1 = ring(w1, y1);
    const va = v0 + ((y0 - profile[0][1]) / (profile[profile.length - 1][1] - profile[0][1])) * (v1 - v0);
    const vb = v0 + ((y1 - profile[0][1]) / (profile[profile.length - 1][1] - profile[0][1])) * (v1 - v0);
    for (let k = 0; k < 8; k++) {
      const k1 = (k + 1) % 8;
      const a = r0[k];
      const b = r0[k1];
      const c = r1[k1];
      const d = r1[k];
      const ua = useg[k];
      const ub = useg[k + 1];
      const tri = [
        [a, ua, va],
        [b, ub, va],
        [c, ub, vb],
        [a, ua, va],
        [c, ub, vb],
        [d, ua, vb],
      ];
      for (const [p, u, v] of tri) {
        pos.push(p[0], p[1], p[2]);
        uv.push(u, v);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// ---------- 金属（青铜 / 鎏金 / 铜）----------

// 可平铺的金属贴图组：map（sRGB）、normalMap、arm（R=AO G=粗糙度 B=金属度）
export function metalSet(o = {}) {
  const {
    base = [150, 108, 60],
    dark = [64, 46, 28],
    patina = [72, 104, 88],
    patinaAmt = 0.1,
    rough = 0.42,
    metal = 1,
    seed = 1,
    size = 512,
    bump = 3,
    streak = 0,
    darkAmt = 0.75,
    varAmt = 1,
  } = o;
  const key = 'metalSet|' + JSON.stringify(o);
  return cached(key, () => {
    const S = size;
    const hf = new Float32Array(S * S);
    const col = pixelCanvas(S, S, (x, y, out) => {
      const u = x / S;
      const v = y / S;
      const n1 = fbm2(u * 4, v * 4, 5, seed, 4);
      const n2 = fbm2(u * 24, v * 24, 4, seed + 7, 24);
      const n3 = fbm2(u * 96, v * 96, 2, seed + 13, 96);
      const pn = fbm2(u * 6 + 3.3, v * 6 + 1.7, 4, seed + 21, 6);
      const p = clamp01((pn - 0.5) * 7) * patinaAmt * 4;
      const st = streak ? fbm2(u * 40, v * 3, 3, seed + 31, [40, 3]) : 0.5;
      const k = clamp01(0.55 + (n1 - 0.5) * 0.9 + (n2 - 0.5) * 0.4 + (st - 0.5) * streak);
      const kv = 0.975 + varAmt * (k - 0.5) * 0.55;
      const d = clamp01((0.46 - n1) * 3);
      let r = base[0] * kv;
      let g = base[1] * kv;
      let b = base[2] * kv;
      r += (dark[0] - r) * d * darkAmt;
      g += (dark[1] - g) * d * darkAmt;
      b += (dark[2] - b) * d * darkAmt;
      r += (patina[0] - r) * p;
      g += (patina[1] - g) * p;
      b += (patina[2] - b) * p;
      const sp = 0.93 + 0.14 * n3;
      out[0] = r * sp;
      out[1] = g * sp;
      out[2] = b * sp;
      out[3] = 255;
      hf[y * S + x] = n2 * 0.6 + n3 * 0.25 + p * 0.9;
    });
    const arm = pixelCanvas(S, S, (x, y, out) => {
      const u = x / S;
      const v = y / S;
      const n1 = fbm2(u * 4, v * 4, 5, seed, 4);
      const n2 = fbm2(u * 24, v * 24, 4, seed + 7, 24);
      const pn = fbm2(u * 6 + 3.3, v * 6 + 1.7, 4, seed + 21, 6);
      const p = clamp01((pn - 0.5) * 7) * patinaAmt * 4;
      out[0] = 255 * (0.82 + 0.18 * n2);
      out[1] = 255 * clamp01(rough + varAmt * ((n1 - 0.5) * 0.32 + (n2 - 0.5) * 0.22) + p * 0.5);
      out[2] = 255 * clamp01(metal * (1 - p * 0.7));
      out[3] = 255;
    });
    return {
      map: canvasTexture(col, { srgb: true }),
      normalMap: canvasTexture(heightToNormalCanvas(hf, S, S, bump)),
      arm: canvasTexture(arm),
    };
  });
}

export function metalMat(key, set, o = {}) {
  return cached(
    'metalMat|' + key + '|' + JSON.stringify(o),
    () =>
      new THREE.MeshStandardMaterial({
        map: set.map,
        normalMap: set.normalMap,
        roughnessMap: set.arm,
        metalnessMap: set.arm,
        aoMap: set.arm,
        roughness: 1,
        metalness: 1,
        color: o.color ?? 0xffffff,
        normalScale: new THREE.Vector2(o.normalScale ?? 1, o.normalScale ?? 1),
        envMapIntensity: o.env ?? 1,
        side: o.side ?? THREE.FrontSide,
      })
  );
}

// 纯色材质（带缓存）
export function flatMat(hex, rough = 0.6, metal = 0, extra = null) {
  return cached('flat|' + hex + '|' + rough + '|' + metal + '|' + (extra ? JSON.stringify(extra) : ''), () =>
    new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, ...(extra || {}) })
  );
}

// ---------- 开片（哥窑 / 官窑 / 汝窑）----------

// 可平铺的开片纹：返回 { canvas（深色裂纹，透明底）、normal（法线贴图） }
export function crackleSet(cells = 7, seed = 5, line = 0.055) {
  return cached('crackle|' + cells + '|' + seed + '|' + line, () => {
    const S = 512;
    const hf = new Float32Array(S * S);
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const w = worley2((x / S) * cells, (y / S) * cells, seed, cells);
        const a = clamp01(1 - (w.f2 - w.f1) / line);
        hf[y * S + x] = 1 - a;
        const i = (y * S + x) * 4;
        d[i] = 52;
        d[i + 1] = 40;
        d[i + 2] = 30;
        d[i + 3] = a * 235;
      }
    }
    ctx.putImageData(img, 0, 0);
    return { canvas: c, normal: canvasTexture(heightToNormalCanvas(hf, S, S, 2.2)), hf };
  });
}

// ---------- 文字 ----------

// 竖排或横排写字；返回文字总尺寸
export function drawText(ctx, text, x, y, size, color, { vertical = false, weight = 700, gap = 1.08 } = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  const chars = [...text];
  chars.forEach((ch, i) => {
    if (vertical) ctx.fillText(ch, x, y + (i + 0.5) * size * gap);
    else ctx.fillText(ch, x + (i + 0.5) * size * gap, y);
  });
  ctx.restore();
  return vertical ? chars.length * size * gap : chars.length * size * gap;
}

// 圆角矩形路径
export function roundRect(c, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  c.moveTo(x + rr, y);
  c.lineTo(x + w - rr, y);
  c.quadraticCurveTo(x + w, y, x + w, y + rr);
  c.lineTo(x + w, y + h - rr);
  c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  c.lineTo(x + rr, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - rr);
  c.lineTo(x, y + rr);
  c.quadraticCurveTo(x, y, x + rr, y);
  c.closePath();
}

// ---------- 人偶 ----------
// 单位高度 = 1，由调用方按实际身高缩放。返回 { 材质键: [几何体] }
// 关节坐标均为 [x,y,z]（+Z 为正面，+X 为人偶的左手边？——约定：+X 为观者右侧）
export function figure(o = {}) {
  const {
    hip = [0, 0.5, 0],
    lKnee = [-0.05, 0.27, 0.01],
    lFoot = [-0.05, 0.035, 0.0],
    rKnee = [0.05, 0.27, 0.01],
    rFoot = [0.05, 0.035, 0.0],
    chest = [0, 0.8, 0],
    lSh,
    lEl = [-0.16, 0.6, 0.02],
    lHand = [-0.14, 0.45, 0.08],
    rSh,
    rEl = [0.16, 0.6, 0.02],
    rHand = [0.14, 0.45, 0.08],
    head = [0, 0.9, 0],
    hat = 'tricorn',
    wig = false,
    skirt = 0.26,
    shoeFwd = 0.03,
    K = { skin: 'skin', coat: 'coat', leg: 'leg', stock: 'stock', shoe: 'shoe', hat: 'hat', hair: 'hair', eye: 'eye' },
  } = o;
  const P = {};
  const add = (k, g) => {
    (P[k] = P[k] || []).push(g);
  };
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const hipV = V(hip);
  const chestV = V(chest);
  const up = chestV.clone().sub(hipV);
  const tl = up.length();
  up.normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  const place = (g) => g.applyQuaternion(q).translate(hipV.x, hipV.y, hipV.z);

  // 躯干（前后略扁）
  let g = new THREE.CylinderGeometry(0.105, 0.088, tl, 14, 1);
  g.scale(1, 1, 0.74);
  g.translate(0, tl / 2, 0);
  add(K.coat, place(g));
  // 肩
  g = new THREE.SphereGeometry(0.1, 12, 8);
  g.scale(1.15, 0.42, 0.74);
  g.translate(0, tl, 0);
  add(K.coat, place(g));
  // 衣摆
  if (skirt > 0) {
    const pts = [
      [0.09, 0.02],
      [0.1, -skirt * 0.45],
      [0.128, -skirt],
      [0.118, -skirt],
      [0.09, -skirt * 0.45],
      [0.08, 0.02],
    ].map((p) => new THREE.Vector2(p[0], p[1]));
    g = new THREE.LatheGeometry(pts, 14);
    g.scale(1, 1, 0.8);
    add(K.coat, place(g));
  }
  // 腿
  const leg = (side, knee, foot) => {
    const hj = [hip[0] + side * 0.052, hip[1] - 0.01, hip[2]];
    add(K.leg, limb(hj, knee, 0.052, 0.042, 8));
    add(K.leg, ball(knee, 0.043, 8, 6));
    add(K.stock, limb(knee, foot, 0.04, 0.03, 8));
    const sh = new THREE.BoxGeometry(0.05, 0.034, 0.105);
    sh.translate(foot[0], foot[1] - 0.012, foot[2] + shoeFwd);
    add(K.shoe, sh);
  };
  leg(-1, lKnee, lFoot);
  leg(1, rKnee, rFoot);
  // 手臂
  const arm = (sh, el, hd) => {
    add(K.coat, limb(sh, el, 0.04, 0.032, 8));
    add(K.coat, ball(el, 0.033, 8, 6));
    add(K.coat, limb(el, hd, 0.032, 0.026, 8));
    add(K.skin, ball(hd, 0.028, 8, 6));
  };
  const shL = lSh || [chest[0] - 0.115, chest[1] - 0.035, chest[2]];
  const shR = rSh || [chest[0] + 0.115, chest[1] - 0.035, chest[2]];
  arm(shL, lEl, lHand);
  arm(shR, rEl, rHand);
  // 颈与头
  add(K.skin, limb([chest[0], chest[1] + 0.01, chest[2]], [head[0], head[1] - 0.04, head[2]], 0.032, 0.03, 8));
  add(K.skin, ball(head, 0.066, 14, 10));
  add(K.skin, ball([head[0], head[1] - 0.008, head[2] + 0.062], 0.014, 6, 5));
  add(K.eye, ball([head[0] - 0.026, head[1] + 0.012, head[2] + 0.057], 0.009, 6, 5));
  add(K.eye, ball([head[0] + 0.026, head[1] + 0.012, head[2] + 0.057], 0.009, 6, 5));
  // 假发
  if (wig) {
    const w = new THREE.SphereGeometry(0.072, 12, 8);
    w.scale(1, 1, 0.95);
    w.translate(head[0], head[1] - 0.004, head[2] - 0.02);
    add(K.hair, w);
    add(K.hair, ball([head[0] - 0.06, head[1] - 0.04, head[2] - 0.012], 0.03, 8, 6));
    add(K.hair, ball([head[0] + 0.06, head[1] - 0.04, head[2] - 0.012], 0.03, 8, 6));
  }
  // 帽
  if (hat === 'tricorn') {
    const h1 = new THREE.CylinderGeometry(0.055, 0.118, 0.045, 3);
    h1.rotateY(Math.PI / 6);
    h1.translate(head[0], head[1] + 0.062, head[2]);
    add(K.hat, h1);
    const h2 = new THREE.CylinderGeometry(0.05, 0.056, 0.03, 10);
    h2.translate(head[0], head[1] + 0.09, head[2]);
    add(K.hat, h2);
  } else if (hat === 'guan') {
    const h1 = new THREE.CylinderGeometry(0.03, 0.088, 0.05, 12);
    h1.translate(head[0], head[1] + 0.07, head[2]);
    add(K.hat, h1);
    add(K.hat, ball([head[0], head[1] + 0.105, head[2]], 0.016, 8, 6));
  } else if (hat === 'top') {
    const h1 = new THREE.CylinderGeometry(0.05, 0.05, 0.09, 12);
    h1.translate(head[0], head[1] + 0.085, head[2]);
    add(K.hat, h1);
    const h2 = new THREE.CylinderGeometry(0.085, 0.085, 0.012, 12);
    h2.translate(head[0], head[1] + 0.045, head[2]);
    add(K.hat, h2);
  }
  return P;
}
