// 建筑构件库：柱、斗拱、隔扇、匾额、宫灯、脊兽等的几何体
import * as THREE from 'three';
import { box, cyl, sphere, lathe, merge, xf, setColor } from '../core/geo.js';
import { canvasTexture, makeCanvas } from '../core/texgen.js';
import { alphaTexture } from '../render/proctex.js';

const V2 = (x, y) => new THREE.Vector2(x, y);

// ---------- 屋顶构件 ----------

function wenGeo() {
  const s = new THREE.Shape();
  s.moveTo(0.02, 0);
  s.lineTo(-0.5, 0);
  s.bezierCurveTo(-0.66, 0.1, -0.66, 0.5, -0.6, 0.7);
  s.bezierCurveTo(-0.58, 0.95, -0.42, 1.08, -0.22, 1.02);
  s.bezierCurveTo(-0.06, 0.98, 0.0, 0.86, -0.06, 0.76);
  s.bezierCurveTo(-0.1, 0.84, -0.2, 0.86, -0.26, 0.8);
  s.bezierCurveTo(-0.3, 0.72, -0.26, 0.62, -0.16, 0.6);
  s.bezierCurveTo(-0.06, 0.58, 0.04, 0.54, 0.06, 0.46);
  s.lineTo(-0.06, 0.42);
  s.lineTo(0.05, 0.34);
  s.bezierCurveTo(0.02, 0.26, -0.02, 0.2, 0.02, 0.12);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.3,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
    curveSegments: 8,
  });
  g.translate(0, 0, -0.15);
  return g;
}

function baodingGeo() {
  return lathe(
    [
      [0.001, 0],
      [0.42, 0],
      [0.46, 0.06],
      [0.4, 0.14],
      [0.26, 0.2],
      [0.2, 0.28],
      [0.3, 0.36],
      [0.38, 0.48],
      [0.36, 0.6],
      [0.24, 0.7],
      [0.12, 0.76],
      [0.1, 0.82],
      [0.18, 0.88],
      [0.14, 0.94],
      [0.001, 1.0],
    ],
    20
  );
}

function xuanyuGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(-0.2, -0.04, -0.3, -0.3, -0.16, -0.6);
  s.lineTo(-0.32, -0.96);
  s.lineTo(0, -0.8);
  s.lineTo(0.32, -0.96);
  s.lineTo(0.16, -0.6);
  s.bezierCurveTo(0.3, -0.3, 0.2, -0.04, 0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -0.03);
  return g;
}

// 走兽（单位高度约 1，朝向 +Z）
function beastGeo(kind) {
  const parts = [];
  const S = (r, x, y, z, sx = 1, sy = 1, sz = 1) => parts.push(xf(sphere(r, 8, 6), x, y, z, 0, 0, 0, sx, sy, sz));
  const Bx = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => parts.push(xf(box(w, h, d), x, y, z, rx, ry, rz));
  const C = (rt, rb, h, x, y, z, rx = 0, rz = 0, seg = 6) => parts.push(xf(cyl(rt, rb, h, seg), x, y, z, rx, 0, rz));
  if (kind === 'A') {
    // 狮形
    S(0.5, 0, 0.42, -0.05, 0.42, 0.5, 0.55);
    S(0.3, 0, 0.64, 0.2);
    S(0.31, 0, 0.86, 0.3, 1, 0.95, 1);
    Bx(0.26, 0.17, 0.2, 0, 0.8, 0.56);
    S(0.09, -0.2, 1.08, 0.24);
    S(0.09, 0.2, 1.08, 0.24);
    C(0.08, 0.09, 0.46, -0.16, 0.23, 0.38);
    C(0.08, 0.09, 0.46, 0.16, 0.23, 0.38);
    C(0.0, 0.11, 0.42, 0, 0.8, -0.5, -0.5);
  } else if (kind === 'B') {
    // 角兽（带角与翼）
    S(0.5, 0, 0.42, -0.05, 0.36, 0.46, 0.62);
    C(0.13, 0.17, 0.5, 0, 0.74, 0.28, 0.5);
    Bx(0.2, 0.2, 0.4, 0, 0.98, 0.5, 0.15);
    C(0.0, 0.05, 0.3, -0.09, 1.16, 0.42, -0.4);
    C(0.0, 0.05, 0.3, 0.09, 1.16, 0.42, -0.4);
    Bx(0.04, 0.34, 0.5, -0.3, 0.66, -0.12, 0, 0.35, 0.3);
    Bx(0.04, 0.34, 0.5, 0.3, 0.66, -0.12, 0, -0.35, -0.3);
    C(0.07, 0.08, 0.46, -0.14, 0.23, 0.4);
    C(0.07, 0.08, 0.46, 0.14, 0.23, 0.4);
  } else if (kind === 'C') {
    // 凤形
    S(0.5, 0, 0.4, -0.02, 0.4, 0.46, 0.56);
    C(0.09, 0.13, 0.5, 0, 0.78, 0.26, 0.45);
    S(0.17, 0, 1.0, 0.4);
    C(0.0, 0.06, 0.2, 0, 0.98, 0.6, 1.57);
    C(0.0, 0.04, 0.24, 0, 1.2, 0.34, -0.3);
    C(0.0, 0.04, 0.2, -0.08, 1.18, 0.3, -0.3, 0.3);
    C(0.0, 0.04, 0.2, 0.08, 1.18, 0.3, -0.3, -0.3);
    Bx(0.05, 0.6, 0.12, 0, 0.74, -0.5, -0.6);
    Bx(0.05, 0.52, 0.1, -0.14, 0.66, -0.48, -0.6, 0, 0.3);
    Bx(0.05, 0.52, 0.1, 0.14, 0.66, -0.48, -0.6, 0, -0.3);
    C(0.05, 0.06, 0.36, -0.12, 0.18, 0.3);
    C(0.05, 0.06, 0.36, 0.12, 0.18, 0.3);
  } else {
    // 骑凤仙人
    S(0.5, 0, 0.34, 0.0, 0.36, 0.4, 0.72);
    C(0.08, 0.11, 0.4, 0, 0.6, 0.42, 0.7);
    S(0.13, 0, 0.82, 0.58);
    C(0.0, 0.05, 0.16, 0, 0.8, 0.72, 1.57);
    C(0.16, 0.2, 0.44, 0, 0.76, -0.02);
    S(0.14, 0, 1.06, 0.0);
    C(0.02, 0.14, 0.12, 0, 1.2, 0.0);
    Bx(0.05, 0.4, 0.3, 0, 0.5, -0.52, -0.5);
  }
  return merge(parts);
}

// ---------- 柱与斗拱 ----------

function columnGeo() {
  const g = cyl(0.92, 1.0, 1, 20, true);
  g.translate(0, 0.5, 0);
  return g;
}

function columnBaseGeo() {
  const plinth = xf(box(2.7, 0.1, 2.7), 0, 0.05, 0);
  const drum = lathe(
    [
      [1.0, 0.1],
      [1.36, 0.12],
      [1.42, 0.2],
      [1.32, 0.3],
      [1.06, 0.36],
      [1.0, 0.4],
    ],
    20
  );
  return merge([plinth, drum]);
}

// 斗拱攒（单位：层高 1，+Z 朝外）
function dougongGeo() {
  const parts = [];
  const B = (w, h, d, x, y, z) => parts.push(xf(box(w, h, d), x, y, z));
  B(0.36, 0.22, 0.36, 0, 0.11, 0);
  B(0.14, 0.15, 1.0, 0, 0.3, 0.25);
  B(0.72, 0.14, 0.14, 0, 0.3, 0);
  B(0.22, 0.12, 0.22, 0, 0.43, 0.66);
  B(0.22, 0.12, 0.22, -0.3, 0.43, 0);
  B(0.22, 0.12, 0.22, 0.3, 0.43, 0);
  B(0.14, 0.15, 1.35, 0, 0.52, 0.42);
  B(1.0, 0.14, 0.14, 0, 0.52, 0.15);
  B(0.22, 0.12, 0.22, 0, 0.65, 0.98);
  B(1.2, 0.14, 0.14, 0, 0.68, 0.98);
  B(0.22, 0.12, 0.22, -0.5, 0.8, 0.98);
  B(0.22, 0.12, 0.22, 0.5, 0.8, 0.98);
  B(0.16, 0.16, 0.5, 0, 0.84, 0.9);
  return merge(parts);
}

// ---------- 隔扇（门扇 / 槛窗） ----------

// 返回构件矩形列表：[中心x, 中心y, 宽, 高, 旋转角, 厚度]
function leafParts(w, h, kind) {
  const parts = [];
  const T = 0.06;
  const sw = 0.07;
  const R = (cx, cy, bw, bh, rz = 0, t = T) => parts.push([cx, cy, bw, bh, rz, t]);
  R(-w / 2 + sw / 2, h / 2, sw, h);
  R(w / 2 - sw / 2, h / 2, sw, h);
  const iw = w - 2 * sw;
  const rail = (y, hh = 0.07) => R(0, y, iw, hh);
  rail(0.035);
  rail(h - 0.035);
  let y0;
  let y1;
  if (kind === 'window') {
    y0 = 0.07;
    y1 = h - 0.07;
  } else {
    y0 = h * 0.4;
    y1 = h - 0.07;
    const yT = h * 0.3;
    rail(y0 - 0.035);
    rail(yT, 0.06);
    R(0, (0.07 + yT - 0.03) / 2, iw, yT - 0.03 - 0.07, 0, 0.028); // 绦环板
    const ph = y0 - 0.07 - yT - 0.03;
    const py = (y0 - 0.07 + yT + 0.03) / 2;
    R(0, py, iw, ph, 0, 0.028); // 裙板
    R(0, py, iw - 0.18, ph - 0.16, 0, 0.05); // 裙板浮雕
  }
  // 棂心
  const H = y1 - y0;
  const m = Math.sqrt(3);
  const bar = 0.026;
  if (kind === 'grid') {
    const nx = Math.max(2, Math.round(iw / 0.12));
    for (let i = 1; i < nx; i++) R(-iw / 2 + (iw * i) / nx, (y0 + y1) / 2, bar, H, 0, 0.032);
    const ny = Math.max(2, Math.round(H / 0.14));
    for (let i = 1; i < ny; i++) R(0, y0 + (H * i) / ny, iw, bar, 0, 0.032);
  } else {
    const step = 0.115;
    for (let c = -iw / 2 - H / m; c < iw / 2 + 0.01; c += step) {
      // 正向斜棂：y = y0 + m (x - c)
      let xa = Math.max(-iw / 2, c);
      let xb = Math.min(iw / 2, c + H / m);
      if (xb - xa > 0.05) R((xa + xb) / 2, y0 + (m * (xa + xb)) / 2 - (m * c), (xb - xa) * 2, bar, Math.PI / 3, 0.032);
      // 反向斜棂：y = y0 - m (x - c)
      xa = Math.max(-iw / 2, c - H / m);
      xb = Math.min(iw / 2, c);
      if (xb - xa > 0.05) R((xa + xb) / 2, y0 - (m * (xa + xb)) / 2 + m * c, (xb - xa) * 2, bar, -Math.PI / 3, 0.032);
    }
    R(0, (y0 + y1) / 2, bar * 1.2, H, 0, 0.034); // 中梃
  }
  return { parts, iw, y0, y1 };
}

function leafGeo(w, h, kind) {
  const { parts } = leafParts(w, h, kind);
  const list = [];
  for (const [cx, cy, bw, bh, rz, t] of parts) {
    const g = box(bw, bh, t);
    if (rz) g.rotateZ(rz);
    g.translate(cx, cy, 0);
    list.push(g);
  }
  return merge(list);
}

// 远景用的整扇贴图（带透明通道）
export function leafCardTexture(w, h, kind) {
  const S = 4; // 像素 / 厘米
  const c = makeCanvas(Math.round(w * 100 * S), Math.round(h * 100 * S));
  const ctx = c.getContext('2d');
  const X = (x) => (x + w / 2) * 100 * S;
  const Yc = (y) => (h - y) * 100 * S;
  const { parts, iw, y0, y1 } = leafParts(w, h, kind);
  // 先铺窗纸，再画棂条与边框（否则窗纸会把棂条盖住）
  ctx.fillStyle = 'rgb(206,196,172)';
  ctx.fillRect(X(-iw / 2), Yc(y1), iw * 100 * S, (y1 - y0) * 100 * S);
  for (const [cx, cy, bw, bh, rz, t] of parts) {
    ctx.save();
    ctx.translate(X(cx), Yc(cy));
    ctx.rotate(-rz);
    const g = 118 + Math.round(18 * Math.sin(cx * 40 + cy * 17));
    ctx.fillStyle = t < 0.04 ? `rgb(${g + 8},${Math.round(g * 0.36)},${Math.round(g * 0.3)})` : `rgb(${g},${Math.round(g * 0.3)},${Math.round(g * 0.25)})`;
    ctx.fillRect((-bw / 2) * 100 * S, (-bh / 2) * 100 * S, bw * 100 * S, bh * 100 * S);
    ctx.restore();
  }
  return alphaTexture(c, { aniso: 8 });
}

// ---------- 匾额 ----------

const PLAQUE_FONT = '"KaiTi","STKaiti","Kaiti SC","AR PL UKai CN","Songti SC","SimSun",serif';

// 竖匾（斗匾）：文字自上而下
export function plaqueTexture(text, { w = 1.5, h = 2.6, bg = '#1c2f5c', gold = '#d9b45c' } = {}) {
  const S = 300;
  const c = makeCanvas(Math.round(w * S), Math.round(h * S));
  const ctx = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, bg);
  g.addColorStop(1, '#15244a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // 边框：金色回纹
  const b = Math.round(W * 0.085);
  ctx.strokeStyle = gold;
  ctx.lineWidth = b * 0.55;
  ctx.strokeRect(b * 0.5, b * 0.5, W - b, H - b);
  ctx.lineWidth = b * 0.12;
  ctx.strokeRect(b * 1.15, b * 1.15, W - b * 2.3, H - b * 2.3);
  ctx.fillStyle = gold;
  const n = 26;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    for (const [x, y] of [
      [b * 0.5 + t * (W - b), b * 0.5],
      [b * 0.5 + t * (W - b), H - b * 0.5],
      [b * 0.5, b * 0.5 + t * (H - b)],
      [W - b * 0.5, b * 0.5 + t * (H - b)],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, b * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 文字
  const chars = [...text];
  const inner = H - b * 3.0;
  const size = Math.min((W - b * 3.2) * 0.92, (inner / chars.length) * 0.9);
  ctx.font = `bold ${Math.round(size)}px ${PLAQUE_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  chars.forEach((ch, i) => {
    const y = b * 1.5 + (inner * (i + 0.5)) / chars.length;
    ctx.lineWidth = size * 0.06;
    ctx.strokeStyle = 'rgba(60,36,8,0.9)';
    ctx.strokeText(ch, W / 2, y);
    ctx.fillStyle = gold;
    ctx.fillText(ch, W / 2, y);
  });
  const t = canvasTexture(c, { srgb: true, repeat: false, aniso: 8 });
  return t;
}

// 匾额网格：蓝底金字，带金色边框
export function makePlaque(text, w = 1.5, h = 2.6) {
  const tex = plaqueTexture(text, { w, h });
  const g = new THREE.Group();
  const frame = new THREE.Mesh(box(w + 0.16, h + 0.16, 0.12), null);
  frame.geometry.translate(0, 0, -0.07);
  frame.name = 'frame';
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.25 }));
  face.position.z = 0.001;
  g.add(frame, face);
  g.userData.face = face;
  return g;
}

// ---------- 宫灯 ----------

// 悬挂式六角宫灯（原点在悬挂点，向下延伸）
function lanternFrameGeo() {
  const parts = [];
  parts.push(xf(cyl(0.012, 0.012, 0.26, 6), 0, -0.13, 0));
  parts.push(xf(cyl(0.03, 0.21, 0.13, 6), 0, -0.19, 0));
  parts.push(xf(cyl(0.21, 0.21, 0.03, 6), 0, -0.27, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    parts.push(xf(box(0.022, 0.42, 0.022), Math.cos(a) * 0.19, -0.495, Math.sin(a) * 0.19, 0, -a, 0));
  }
  parts.push(xf(cyl(0.21, 0.21, 0.03, 6), 0, -0.72, 0));
  parts.push(xf(cyl(0.2, 0.05, 0.1, 6), 0, -0.785, 0));
  return merge(parts);
}

function lanternTasselGeo() {
  return xf(cyl(0.03, 0.012, 0.34, 6), 0, -1.0, 0);
}

function lanternSilkGeo() {
  return xf(cyl(0.178, 0.178, 0.42, 6, true), 0, -0.495, 0);
}

// 灯杆：石座 + 木杆 + 挑头（原点在地面）
function lampPostGeo() {
  const parts = [];
  parts.push(xf(box(0.5, 0.16, 0.5), 0, 0.08, 0));
  parts.push(xf(cyl(0.2, 0.24, 0.3, 10), 0, 0.31, 0));
  parts.push(xf(cyl(0.055, 0.075, 2.7, 10), 0, 1.8, 0));
  parts.push(xf(box(0.1, 0.1, 0.9), 0, 3.1, 0.3));
  parts.push(xf(box(0.06, 0.3, 0.06), 0, 2.98, 0.7));
  return merge(parts);
}

// ---------- 栏杆 ----------

// 望柱
function postGeo() {
  const shaft = xf(box(0.2, 1.05, 0.2), 0, 0.525, 0);
  const cap = lathe(
    [
      [0.001, 1.05],
      [0.075, 1.05],
      [0.075, 1.1],
      [0.115, 1.13],
      [0.12, 1.27],
      [0.095, 1.35],
      [0.045, 1.4],
      [0.001, 1.41],
    ],
    10
  );
  return merge([shaft, cap]);
}

// 栏板（单位长度 1）
function panelGeo() {
  return merge([
    xf(box(1, 0.5, 0.09), 0, 0.38, 0),
    xf(box(1, 0.07, 0.14), 0, 0.115, 0),
    xf(box(1, 0.07, 0.14), 0, 0.645, 0),
    xf(box(0.62, 0.26, 0.125), 0, 0.38, 0),
  ]);
}

// 螭首（排水口），沿 +Z 伸出
function chishouGeo() {
  return merge([
    xf(box(0.2, 0.18, 0.42), 0, 0, 0.21),
    xf(box(0.15, 0.12, 0.14), 0, -0.02, 0.47),
    xf(box(0.13, 0.05, 0.2), 0, -0.1, 0.38),
    xf(box(0.04, 0.04, 0.22), -0.06, 0.12, 0.12, 0.5, 0, 0),
    xf(box(0.04, 0.04, 0.22), 0.06, 0.12, 0.12, 0.5, 0, 0),
  ]);
}

// ---------- 注册 ----------

export function registerKit(reg) {
  reg.geo('rafter', box(1, 1, 1));
  reg.geo('bar', cyl(1, 1, 1, 10).rotateX(Math.PI / 2));
  reg.geo('post', postGeo());
  reg.geo('panel', panelGeo());
  reg.geo('rail', cyl(0.055, 0.055, 1, 8).rotateZ(Math.PI / 2));
  reg.geo('chishou', chishouGeo());
  reg.geo('stud', new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2));
  reg.geo('vase', lathe([[0.001, 0], [0.07, 0], [0.05, 0.05], [0.09, 0.11], [0.06, 0.19], [0.04, 0.24], [0.001, 0.24]], 8));
  reg.geo('wen', wenGeo());
  reg.geo('baoding', baodingGeo());
  reg.geo('xuanyu', xuanyuGeo());
  reg.geo('beastA', beastGeo('A'));
  reg.geo('beastB', beastGeo('B'));
  reg.geo('beastC', beastGeo('C'));
  reg.geo('xianren', beastGeo('X'));
  reg.geo('column', columnGeo());
  reg.geo('columnBase', columnBaseGeo());
  reg.geo('dougong', dougongGeo());
  // 隔扇：门扇（高 2.4 / 3.0 / 3.6）、槛窗（高 1.6 / 2.0）
  for (const [key, w, h, kind] of [
    ['leaf24', 0.95, 2.4, 'door'],
    ['leaf30', 0.95, 3.0, 'door'],
    ['leaf36', 0.95, 3.6, 'door'],
    ['win16', 0.95, 1.6, 'window'],
    ['win20', 0.95, 2.0, 'window'],
  ]) {
    reg.geo(key, leafGeo(w, h, kind));
  }
  reg.geo('leafPaper', new THREE.PlaneGeometry(1, 1));
  reg.geo('leafCard', new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0));
  reg.geo('lanternFrame', lanternFrameGeo());
  reg.geo('lanternTassel', lanternTasselGeo());
  reg.geo('lanternSilk', lanternSilkGeo());
  reg.geo('lampPost', lampPostGeo());
  // 檐下与细碎构件不投射阴影，节省阴影通道的开销
  for (const k of ['rafter', 'dougong', 'stud', 'vase', 'rail', 'lanternFrame', 'lanternTassel', 'leafPaper', 'xuanyu']) reg.noCast.add(k);
  return { leafCardTexture };
}

export { setColor, V2 };
