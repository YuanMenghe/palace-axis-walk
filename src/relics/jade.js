// 青玉大禹治水图山子（清乾隆，故宫博物院藏，故 00199323）
// 玉料：新疆和田密勒塔山青玉（一说青白玉）；底座为嵌金丝山形褐色铜铸座。
// 尺寸：玉高 224 厘米，宽 96 厘米，座高 60 厘米（通高 284 厘米），重约 5000 千克。
// 玉上雕峻岭叠嶂、瀑布急流、古木苍松、洞穴深秘，劳动者在山崖峭壁上开山治水；
// 正面中部刻「五福五代堂古稀天子宝」十字方玺，背面上部阴刻乾隆御制诗、下部刻「八徵耄念之宝」六字方玺。
import * as THREE from 'three';
import { makeCanvas, canvasTexture, pixelCanvas, heightToNormalCanvas } from '../core/texgen.js';
import { RNG } from '../core/rng.js';
import { fbm2, fbm3, smooth, clamp, lerp } from '../core/noise.js';
import { setColor, box, sphere, rectMoulding, merge } from '../core/geo.js';
import { addPatch, triplanarPatch } from '../render/patch.js';
import { cached, mesh, srgbLin, noiseSurface, ellipsoid } from './relicUtil.js';

const BASE_H = 0.6; // 铜座高
const JADE_Y0 = 0.57; // 玉山底（略嵌入座内）
const JADE_TOP = 2.84; // 玉山顶（座高 60 + 玉高 224）
const JADE_W = 0.96;
const JADE_D = 0.7;

const JADE = [196, 212, 196]; // 青白玉
const JADE_DEEP = [150, 172, 154]; // 凹处偏青
const SKIN = [172, 128, 84]; // 皮色
const WATER = [228, 236, 228]; // 瀑布

const terr = (n, k) => {
  const t = n * k;
  const f = Math.floor(t);
  return (f + smooth(0.3, 0.7, t - f)) / k;
};

// 各峰：cx/cz 中心，Rb 底半径，H 高，lean 峰顶偏移
const PEAKS = [
  { cx: -0.02, cz: -0.02, Rb: 0.34, H: JADE_TOP - JADE_Y0, nu: 108, nv: 136, seed: 1.3, lean: [0.04, -0.02], ridge: 0.55, detail: 0.85 },
  { cx: 0.22, cz: 0.08, Rb: 0.25, H: 1.5, nu: 52, nv: 70, seed: 4.1, lean: [0.04, 0.02], ridge: 0.5, detail: 0.85 },
  { cx: -0.25, cz: 0.06, Rb: 0.24, H: 1.2, nu: 48, nv: 60, seed: 7.7, lean: [-0.04, 0.0], ridge: 0.5, detail: 0.85 },
  { cx: -0.08, cz: -0.2, Rb: 0.23, H: 1.05, nu: 44, nv: 52, seed: 2.9, lean: [0.0, -0.04], ridge: 0.5, detail: 0.8 },
  { cx: 0.06, cz: 0.18, Rb: 0.2, H: 0.75, nu: 44, nv: 40, seed: 9.2, lean: [0.02, 0.03], ridge: 0.45, detail: 0.8 },
  { cx: 0.2, cz: -0.16, Rb: 0.2, H: 0.95, nu: 40, nv: 44, seed: 5.5, lean: [0.03, -0.02], ridge: 0.5, detail: 0.8 },
  { cx: 0.1, cz: 0.03, Rb: 0.17, H: 2.0, nu: 40, nv: 44, seed: 6.4, lean: [0.05, 0.02], ridge: 0.55, detail: 0.9 },
];

// 正面印面 / 背面御制诗与宝玺（都在主峰上）：th 以 +X 为 0、向 +Z 递增，π/2 为正面
const FRONT_SEAL = { th: Math.PI / 2, w: 0.1, v: 0.355 };
const BACK_POEM = { th: -Math.PI / 2, w: 0.17, v: 0.63 };
const BACK_SEAL = { th: -Math.PI / 2, w: 0.09, v: 0.5 };

function makePeak(p, idx) {
  const { cx, cz, Rb, H, nu, nv, seed, lean, ridge, detail } = p;
  const isMain = idx === 0;
  const y0 = JADE_Y0;
  const prof = (v) => {
    // 阶梯状收分 + 肩部起伏 + 峰顶
    const s = 1 - 0.72 * Math.pow(lerp(v, terr(v, 5), 0.45), 1.1);
    const shoulder = 1 + 0.12 * Math.sin(v * 13 + seed);
    const cap = v > 0.9 ? Math.pow(Math.max(0, 1 - Math.pow((v - 0.9) / 0.1, 1.6)), 0.8) : 1;
    return Math.max(0, s * shoulder * cap);
  };
  const angDiff = (a, b) => {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
  // 印面 / 诗面：把该处半径压平（去噪声），留出刻字的岩面
  const panelMask = (th, v, pn) => {
    const rr = Rb * prof(pn.v + pn.w / H / 2);
    const dth = Math.abs(angDiff(th, pn.th)) * rr;
    const dy = Math.abs(v - pn.v - pn.w / H / 2) * H;
    const m = Math.max(dth / (pn.w / 2), dy / (pn.w / 2));
    return smooth(1.3, 1.0, m);
  };
  const panelR = (v) => Rb * prof(v) * 1.03;

  // 局部坐标（未缩放）的表面函数
  const point = (th, v) => {
    let r = Rb * prof(v);
    r *= 1 + ridge * (0.3 * Math.cos(3 * th + seed + 2.4 * v) + 0.17 * Math.cos(5 * th + seed * 1.7 - 3.1 * v) + 0.08 * Math.cos(9 * th + seed * 2.3 + 5.3 * v));
    const nx = Math.cos(th);
    const nz = Math.sin(th);
    const lx = lean[0] * v * v;
    const lz = lean[1] * v * v;
    const px = cx + lx + nx * r;
    const pz = cz + lz + nz * r;
    const py = y0 + v * H;
    const n1 = fbm3(px * 4.2 + seed * 3, py * 2.6, pz * 4.2, 4, seed);
    const n2 = fbm3(px * 13, py * 8, pz * 13 + seed, 3, seed + 7);
    const n3 = fbm3(px * 7 + seed, py * 1.7, pz * 7, 3, seed + 13);
    const rd = 1 - Math.abs(2 * n1 - 1);
    const tt = terr(n1, 6);
    const gully = 1 - Math.abs(2 * n3 - 1);
    const amp = 0.45 + 0.55 * smooth(0, 0.12, v);
    r *= 1 + detail * amp * (0.55 * (rd - 0.6) + 0.5 * (tt - 0.5) + 0.45 * (gully - 0.6) + 0.3 * (n2 - 0.5));
    // 瀑布：正面与右前各一道
    let water = 0;
    if (isMain) {
      for (const [th0, wd, v0, v1, k] of [
        [1.18, 0.3, 0.2, 0.74, 1],
        [2.0, 0.2, 0.14, 0.5, 0.8],
        [0.7, 0.18, 0.3, 0.62, 0.7],
      ]) {
        const d = Math.abs(angDiff(th, th0));
        const streak = 0.5 + 0.5 * fbm3(px * 34 + seed, py * 3.5, pz * 34, 2, seed + 17);
        water = Math.max(water, k * smooth(wd, wd * 0.2, d) * smooth(v0, v0 + 0.07, v) * smooth(v1, v1 - 0.06, v) * (0.5 + 0.5 * streak));
      }
    } else if (idx === 1) {
      const d = Math.abs(angDiff(th, 0.9));
      water = 0.7 * smooth(0.22, 0.05, d) * smooth(0.15, 0.22, v) * smooth(0.7, 0.62, v);
    } else if (idx === 2) {
      const d = Math.abs(angDiff(th, 1.9));
      water = 0.6 * smooth(0.2, 0.05, d) * smooth(0.2, 0.28, v) * smooth(0.75, 0.66, v);
    }
    r *= 1 - 0.13 * water;
    let flat = 0;
    if (isMain) {
      flat = Math.max(panelMask(th, v, FRONT_SEAL), panelMask(th, v, BACK_POEM), panelMask(th, v, BACK_SEAL));
    }
    if (flat > 0) r = lerp(r, panelR(v), flat);
    return { x: cx + lx + nx * r, y: py + (n2 - 0.5) * 0.03 * (1 - flat), z: cz + lz + nz * r, n1, n2, rd, water, flat };
  };

  const normal = (th, v) => {
    const e = 0.012;
    const p0 = point(th, v);
    const pt = point(th + e, v);
    const pv = point(th, Math.min(0.999, v + e));
    const a = new THREE.Vector3(pt.x - p0.x, pt.y - p0.y, pt.z - p0.z);
    const b = new THREE.Vector3(pv.x - p0.x, pv.y - p0.y, pv.z - p0.z);
    const n = new THREE.Vector3().crossVectors(a, b).normalize();
    if (n.x * (p0.x - cx) + n.z * (p0.z - cz) < 0) n.negate();
    return n;
  };

  const pos = [];
  const col = [];
  const idxs = [];
  const cJ = srgbLin(...JADE);
  const cD = srgbLin(...JADE_DEEP);
  const cS = srgbLin(...SKIN);
  const cW = srgbLin(...WATER);
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const th = (i / nu) * Math.PI * 2;
      const q = point(th, v);
      pos.push(q.x, q.y, q.z);
      // 颜色：青白底 + 皮色 + 凹处偏青 + 瀑布
      const skinN = fbm3(q.x * 2.4 + seed, q.y * 1.5, q.z * 2.4, 3, seed + 31);
      const skinM = smooth(0.6, 0.8, skinN + 0.14 * (1 - v) + 0.1 * (q.n1 - 0.5)) * 0.5;
      const deepM = clamp(0.5 - (q.n1 - 0.5) * 1.6 + (q.rd - 0.5) * 0.5, 0, 1) * 0.6;
      let r = lerp(cJ[0], cD[0], deepM);
      let g = lerp(cJ[1], cD[1], deepM);
      let b = lerp(cJ[2], cD[2], deepM);
      r = lerp(r, cS[0], skinM);
      g = lerp(g, cS[1], skinM);
      b = lerp(b, cS[2], skinM);
      const wm = q.water * 0.85;
      r = lerp(r, cW[0], wm);
      g = lerp(g, cW[1], wm);
      b = lerp(b, cW[2], wm);
      const k = 0.92 + 0.16 * q.n2;
      col.push(r * k, g * k, b * k);
    }
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idxs.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idxs);
  geo.computeVertexNormals();
  return { geo, point, normal, prof, cx, cz, H, Rb };
}

// 栈道：沿表面外推的一道平台
function ledgeGeo(pk, th0, th1, v, n, depth = 0.024, drop = 0.022) {
  const pos = [];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const th = th0 + (th1 - th0) * (i / n);
    const p = pk.point(th, v);
    const nn = pk.normal(th, v);
    const l = Math.hypot(nn.x, nn.z) || 1;
    const dx = (nn.x / l) * depth;
    const dz = (nn.z / l) * depth;
    pos.push(p.x - dx * 0.5, p.y, p.z - dz * 0.5);
    pos.push(p.x + dx, p.y, p.z + dz);
    pos.push(p.x + dx, p.y - drop, p.z + dz);
  }
  for (let i = 0; i < n; i++) {
    const a = i * 3;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    const e = a + 4;
    const f = a + 5;
    idx.push(a, d, b, b, d, e, b, e, c, c, e, f);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 人物浮雕（立姿，一手持工具）
function figureGeo(rng, tool) {
  const parts = [];
  const body = box(0.013, 0.034, 0.01);
  body.translate(0, 0.017, 0);
  parts.push(body);
  const head = sphere(0.0066, 8, 6);
  head.translate(0, 0.041, 0);
  parts.push(head);
  const arm = box(0.005, 0.024, 0.005);
  arm.rotateZ(tool ? -0.9 : 0.5);
  arm.translate(tool ? 0.011 : -0.009, 0.031, 0);
  parts.push(arm);
  if (tool) {
    const t = box(0.0032, 0.032, 0.0032);
    t.rotateZ(-0.5);
    t.translate(0.02, 0.044, 0);
    parts.push(t);
  }
  return merge(parts);
}

// 松树浮雕
function pineGeo(rng) {
  const parts = [];
  const h = rng.range(0.05, 0.085);
  const trunk = box(0.009, h, 0.009);
  trunk.translate(0, h / 2, 0);
  parts.push(trunk);
  const n = 3;
  for (let i = 0; i < n; i++) {
    const r = rng.range(0.026, 0.038) * (1 - i * 0.18);
    const f = ellipsoid(r * 1.15, r * 0.3, r * 0.85, 6, 4);
    f.translate(rng.range(-0.012, 0.012), h * (0.62 + i * 0.2), rng.range(-0.008, 0.008));
    parts.push(f);
  }
  return merge(parts);
}

function jadeDetailTex() {
  const S = 512;
  const c = pixelCanvas(S, S, (x, y, o) => {
    const u = x / S;
    const v = y / S;
    const n = fbm2(u * 5, v * 5, 5, 91, 5);
    const f = fbm2(u * 22, v * 22, 3, 92, 22);
    o[0] = clamp(0.5 + 0.5 * (n - 0.5) + 0.14 * (f - 0.5), 0, 1) * 255;
    o[1] = clamp(0.36 + 0.22 * (f - 0.5) + 0.1 * (n - 0.5), 0, 1) * 255;
    o[2] = 0;
    o[3] = 255;
  });
  // 绺裂：细而深的纹理
  const ctx = c.getContext('2d');
  const rng = new RNG(4711);
  ctx.lineCap = 'round';
  const walk = (x, y, ang, len, w, depth) => {
    const pts = [[x, y]];
    for (let i = 0; i < len; i++) {
      ang += rng.gauss() * 0.35;
      x += Math.cos(ang) * 6;
      y += Math.sin(ang) * 6;
      pts.push([x, y]);
      if (depth < 2 && rng.chance(0.04)) walk(x, y, ang + rng.sign() * rng.range(0.5, 1.2), Math.floor(len * 0.4), w * 0.7, depth + 1);
    }
    ctx.strokeStyle = `rgba(40,40,40,${0.55 * w})`;
    ctx.lineWidth = w * 1.6;
    for (let ox = -S; ox <= S; ox += S) {
      for (let oy = -S; oy <= S; oy += S) {
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0] + ox, p[1] + oy) : ctx.moveTo(p[0] + ox, p[1] + oy)));
        ctx.stroke();
      }
    }
  };
  for (let i = 0; i < 9; i++) walk(rng.range(0, S), rng.range(0, S), rng.range(0, 6.283), rng.int(25, 70), rng.range(0.6, 1.0), 0);
  return canvasTexture(c, { aniso: 8 });
}

// 印面 / 御制诗：玉色底上阴刻的字
function panelTex(kind) {
  const W = kind === 'poem' ? 512 : 256;
  const H = kind === 'poem' ? 320 : 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c6d6c4';
  ctx.fillRect(0, 0, W, H);
  const rng = new RNG(kind === 'poem' ? 77 : 78);
  for (let i = 0; i < 60; i++) {
    const x = rng.range(0, W);
    const y = rng.range(0, H);
    const r = rng.range(20, 70);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng.chance(0.5) ? 'rgba(160,186,164,0.25)' : 'rgba(226,236,224,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const font = '"KaiTi","STKaiti","Kaiti SC","SimSun","Songti SC","Noto Serif CJK SC",serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (kind === 'poem') {
    const lines = ['功垂万古得万古', '为鱼谁弗钦仰视', '图画岁久或湮灭', '重器千秋难败毁'];
    const fs = 40;
    ctx.font = `bold ${fs}px ${font}`;
    const colW = W / 4.6;
    const x0 = W - colW * 0.62;
    lines.forEach((ln, ci) => {
      for (let k = 0; k < ln.length; k++) {
        const x = x0 - ci * colW;
        const y = 26 + k * ((H - 52) / (ln.length - 1));
        ctx.fillStyle = 'rgba(96,120,100,0.85)';
        ctx.fillText(ln[k], x, y);
      }
    });
  } else {
    // 方玺：右列先读
    const cols = kind === 'front' ? ['五福五代堂', '古稀天子宝'] : ['八徵耄念', '之宝'];
    const rows = cols[0].length;
    const fs = Math.min(W / 2.6, H / (rows + 0.6));
    ctx.font = `bold ${fs}px ${font}`;
    ctx.strokeStyle = 'rgba(110,134,112,0.7)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, W - 16, H - 16);
    cols.forEach((col, ci) => {
      const x = ci === 0 ? W * 0.72 : W * 0.28;
      for (let k = 0; k < col.length; k++) {
        const y = H / 2 + (k - (rows - 1) / 2) * (H / (rows + 0.4));
        ctx.fillStyle = 'rgba(92,116,96,0.88)';
        ctx.fillText(col[k], x, y);
      }
    });
  }
  return canvasTexture(c, { srgb: true, repeat: false, aniso: 8 });
}

function panelGeo(pk, pn, lift = 0.004) {
  const n = 10;
  const pos = [];
  const uv = [];
  const idx = [];
  const rr = pk.Rb * pk.prof(pn.v + pn.w / pk.H / 2);
  const dth = pn.w / 2 / rr;
  const dv = pn.w / pk.H / 2;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const v = j / n;
      const th = pn.th - (u - 0.5) * 2 * dth; // u=0 在观者左手
      const vv = pn.v + v * 2 * dv;
      const p = pk.point(th, vv);
      const nn = pk.normal(th, vv);
      pos.push(p.x + nn.x * lift, p.y + nn.y * lift, p.z + nn.z * lift);
      uv.push(u, v);
    }
  }
  const row = n + 1;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------- 铜座 ----------------
const mountainY = (x) => 0.36 + 0.2 * (0.5 + 0.5 * Math.cos(x * 13.5)) * (0.62 + 0.38 * Math.cos(x * 5.1 + 1.1));

function baseTextures() {
  return cached('jade.base.tex', () => {
    const W = 1024;
    const H = 512;
    const mk = (mode) => {
      const c = makeCanvas(W, H);
      const ctx = c.getContext('2d');
      const s = W / 0.98; // 像素 / 米（横向）
      ctx.save();
      ctx.translate(W / 2, H);
      ctx.scale(W / 0.98, -H / 0.4);
      ctx.translate(0, -0.2);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const bronze = mode === 'color' ? '#4b3424' : '#6a6a6a';
      const gold = mode === 'color' ? '#e0b050' : '#f0f0f0';
      ctx.fillStyle = bronze;
      ctx.fillRect(-0.5, 0.2, 1.0, 0.42);
      ctx.strokeStyle = gold;
      // 山形等高线（与浮雕山形一致）
      for (let k = 0; k < 5; k++) {
        ctx.lineWidth = 0.0035 - k * 0.0003;
        ctx.beginPath();
        for (let x = -0.48; x <= 0.48; x += 0.006) {
          const y = mountainY(x) - k * 0.034;
          if (x === -0.48) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // 云纹
      for (const [cx, cy, r] of [
        [-0.36, 0.3, 0.03],
        [-0.28, 0.27, 0.024],
        [0.34, 0.3, 0.03],
        [0.26, 0.27, 0.024],
        [0.0, 0.27, 0.026],
      ]) {
        ctx.lineWidth = 0.003;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + r * 0.9, cy - r * 0.2, r * 0.6, 0.3, Math.PI * 1.8);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx - r * 0.9, cy - r * 0.2, r * 0.6, Math.PI * 1.2, Math.PI * 2.7);
        ctx.stroke();
      }
      // 底部回纹带
      ctx.lineWidth = 0.003;
      for (let i = 0; i < 40; i++) {
        const x = -0.49 + i * 0.0245;
        ctx.beginPath();
        ctx.moveTo(x + 0.002, 0.208);
        ctx.lineTo(x + 0.002, 0.238);
        ctx.lineTo(x + 0.022, 0.238);
        ctx.lineTo(x + 0.022, 0.214);
        ctx.lineTo(x + 0.007, 0.214);
        ctx.lineTo(x + 0.007, 0.231);
        ctx.lineTo(x + 0.017, 0.231);
        ctx.lineTo(x + 0.017, 0.221);
        ctx.stroke();
      }
      ctx.restore();
      return c;
    };
    const col = mk('color');
    const hgt = mk('height');
    const d = hgt.getContext('2d').getImageData(0, 0, W, H).data;
    const hf = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) hf[i] = d[i * 4] / 255;
    const arm = pixelCanvas(256, 128, (x, y, o) => {
      const n = fbm2((x / 256) * 8, (y / 128) * 8, 4, 61, [8, 8]);
      o[0] = 255;
      o[1] = clamp(0.5 + 0.3 * (n - 0.5), 0, 1) * 255;
      o[2] = 255;
      o[3] = 255;
    });
    return {
      map: canvasTexture(col, { srgb: true, repeat: false, aniso: 8 }),
      normal: canvasTexture(heightToNormalCanvas(hf, W, H, 4), { repeat: false, aniso: 8 }),
      arm: canvasTexture(arm),
    };
  });
}

function baseMaterials() {
  return cached('jade.base.mat', () => {
    const T = baseTextures();
    const s = noiseSurface(67, { rough: 0.52, roughVar: 0.25, bump: 3 });
    const inlay = new THREE.MeshStandardMaterial({
      map: T.map,
      normalMap: T.normal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: T.arm,
      metalness: 1,
      roughness: 1,
      envMapIntensity: 1.1,
    });
    const bronze = new THREE.MeshStandardMaterial({
      color: 0x5c4130,
      metalness: 1,
      roughness: 1,
      roughnessMap: s.arm,
      normalMap: s.normal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      envMapIntensity: 1.0,
    });
    return { inlay, bronze };
  });
}

function buildBase() {
  const { inlay, bronze } = baseMaterials();
  const g = new THREE.Group();
  g.name = 'jade:base';
  // 须弥座式基座
  const prof = [
    [0.03, 0],
    [0.03, 0.035],
    [0.012, 0.05],
    [0.012, 0.12],
    [0.03, 0.135],
    [0.03, 0.17],
    [0.008, 0.19],
    [0.008, 0.2],
  ];
  const plinth = rectMoulding(0.48, 0.35, prof, 0.4);
  g.add(mesh(plinth, bronze));
  const cap = box(0.976, 0.012, 0.716);
  cap.translate(0, 0.196, 0);
  g.add(mesh(cap, bronze));
  const bottom = box(1.02, 0.006, 0.76);
  bottom.translate(0, 0.003, 0);
  g.add(mesh(bottom, bronze));
  // 座身
  const body = box(0.96, 0.4, 0.7);
  body.translate(0, 0.4, 0);
  const uv = body.attributes.uv;
  const nor = body.attributes.normal;
  const pos = body.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(nor.getZ(i)) > 0.5) uv.setXY(i, (pos.getX(i) + 0.48) / 0.96, (pos.getY(i) - 0.2) / 0.4);
    else uv.setXY(i, 0.02 + pos.getX(i) * 0.02, 0.02 + pos.getZ(i) * 0.02);
  }
  g.add(mesh(body, [bronze, bronze, bronze, bronze, inlay, inlay]));
  // 山形浮雕（前后各一）
  const sh = new THREE.Shape();
  sh.moveTo(-0.48, 0.2);
  sh.lineTo(-0.48, 0.3);
  for (let x = -0.48; x <= 0.4801; x += 0.007) sh.lineTo(x, mountainY(x));
  sh.lineTo(0.48, 0.3);
  sh.lineTo(0.48, 0.2);
  sh.closePath();
  for (const sgn of [1, -1]) {
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 4 });
    const u = geo.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) + 0.48) / 0.96, (u.getY(i) - 0.2) / 0.4);
    geo.translate(0, 0, sgn > 0 ? 0.35 : -0.374);
    g.add(mesh(geo, [inlay, bronze]));
  }
  return g;
}

// ---------------- 玉山 ----------------
let _jade = null;
function jadeGeo() {
  if (_jade) return _jade;
  const peaks = PEAKS.map((p, i) => makePeak(p, i));
  const rng = new RNG(8848);
  const parts = [];
  for (const pk of peaks) parts.push(pk.geo);
  // 栈道与人物（主峰正面三道、右侧一道）
  const ledges = [
    [peaks[0], 0.55, 1.75, 0.3, 26],
    [peaks[0], 0.75, 2.1, 0.475, 30],
    [peaks[0], 1.3, 2.6, 0.52, 24],
    [peaks[1], 0.2, 1.4, 0.42, 18],
    [peaks[2], 1.6, 2.9, 0.5, 16],
  ];
  const figGeos = [];
  const ledgeGeos = [];
  for (const [pk, t0, t1, v, n] of ledges) {
    ledgeGeos.push(ledgeGeo(pk, t0, t1, v, n));
    const cnt = Math.max(3, Math.round((t1 - t0) * 5));
    for (let k = 0; k < cnt; k++) {
      const th = lerp(t0, t1, (k + 0.5) / cnt) + rng.gauss() * 0.02;
      const p = pk.point(th, v);
      const nn = pk.normal(th, v);
      const f = figureGeo(rng, rng.chance(0.6));
      f.rotateY(Math.atan2(nn.x, nn.z) + rng.range(-0.8, 0.8));
      f.translate(p.x + nn.x * 0.018, p.y, p.z + nn.z * 0.018);
      figGeos.push(f);
    }
  }
  // 苍松
  const treeGeos = [];
  let tries = 0;
  while (treeGeos.length < 30 && tries++ < 900) {
    const pk = peaks[rng.int(0, peaks.length - 1)];
    const th = rng.range(0, Math.PI * 2);
    const v = rng.range(0.06, 0.86);
    const nn = pk.normal(th, v);
    if (nn.y < 0.3) continue;
    const p = pk.point(th, v);
    if (p.water > 0.2 || p.flat > 0.05) continue;
    const t = pineGeo(rng);
    t.rotateY(rng.range(0, 6.28));
    t.translate(p.x - nn.x * 0.006, p.y - 0.004, p.z - nn.z * 0.006);
    treeGeos.push(t);
  }
  const lg = merge(ledgeGeos);
  const cL = srgbLin(112, 136, 116);
  setColor(lg, cL[0], cL[1], cL[2]);
  const fg = merge([...figGeos, ...treeGeos]);
  const cE = srgbLin(...JADE_DEEP);
  setColor(fg, cE[0] * 1.15, cE[1] * 1.15, cE[2] * 1.15);
  parts.push(lg, fg);
  _jade = { geo: merge(parts), peaks };
  return _jade;
}

// 凿痕法线贴图（可平铺）：脊状噪声 + 细碎刀痕
function jadeChiselNormal() {
  const S = 512;
  const hf = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const a = fbm2(u * 7, v * 7, 4, 131, 7);
      const b = 1 - Math.abs(2 * fbm2(u * 18, v * 18, 3, 137, 18) - 1);
      const c = fbm2(u * 48, v * 48, 2, 139, 48);
      hf[y * S + x] = 0.5 * a + 0.35 * b * b + 0.15 * c;
    }
  }
  return canvasTexture(heightToNormalCanvas(hf, S, S, 9), { aniso: 8 });
}

// 三平面投影的法线扰动（雕凿的刀痕），与 patch.js 的 triplanarPatch（云絮 / 粗糙度）叠加使用
function jadeChiselPatch(tex, scale, strength) {
  const ins = (src, anchor, code) => (src.includes(anchor) ? src.replace(anchor, anchor + '\n' + code) : src);
  return (shader) => {
    shader.uniforms.uJadeN = { value: tex };
    shader.uniforms.uJadeScale = { value: scale };
    shader.uniforms.uJadeStr = { value: strength };
    shader.vertexShader = ins(shader.vertexShader, '#include <common>', 'varying vec3 vJP;\nvarying vec3 vJN;');
    shader.vertexShader = ins(shader.vertexShader, '#include <begin_vertex>', 'vJP = position;\nvJN = normal;');
    shader.fragmentShader = ins(
      shader.fragmentShader,
      '#include <common>',
      'uniform sampler2D uJadeN;\nuniform float uJadeScale;\nuniform float uJadeStr;\nvarying vec3 vJP;\nvarying vec3 vJN;'
    );
    shader.fragmentShader = ins(
      shader.fragmentShader,
      '#include <normal_fragment_maps>',
      /* glsl */ `{
	vec3 jw = abs( normalize( vJN ) );
	jw = pow( jw, vec3( 4.0 ) );
	jw /= ( jw.x + jw.y + jw.z );
	vec3 jp = vJP * uJadeScale;
	vec3 jx = texture2D( uJadeN, jp.zy ).xyz * 2.0 - 1.0;
	vec3 jy = texture2D( uJadeN, jp.xz ).xyz * 2.0 - 1.0;
	vec3 jz = texture2D( uJadeN, jp.xy ).xyz * 2.0 - 1.0;
	vec3 jN = normalize( vJN );
	jx = vec3( jx.xy * uJadeStr + jN.zy, abs( jx.z ) * jN.x );
	jy = vec3( jy.xy * uJadeStr + jN.xz, abs( jy.z ) * jN.y );
	jz = vec3( jz.xy * uJadeStr + jN.xy, abs( jz.z ) * jN.z );
	vec3 jObj = normalize( jx.zyx * jw.x + jy.xzy * jw.y + jz.xyz * jw.z );
	normal = normalize( ( viewMatrix * vec4( jObj, 0.0 ) ).xyz );
}`
    );
  };
}

function jadeMaterials() {
  return cached('jade.mat', () => {
    const detail = jadeDetailTex();
    const chisel = jadeChiselNormal();
    const mk = (o) => {
      const m = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0,
        clearcoat: 0.2,
        clearcoatRoughness: 0.4,
        sheen: 0.25,
        sheenRoughness: 0.5,
        sheenColor: new THREE.Color(0xe4eee0),
        envMapIntensity: 1.0,
        ...o,
      });
      const tp = triplanarPatch(detail, 2.4, 0.85);
      addPatch(m, tp.name, tp.fn);
      addPatch(m, 'jadeChisel', jadeChiselPatch(chisel, 4.2, 0.34));
      return m;
    };
    return {
      body: mk({ vertexColors: true }),
      panels: {
        front: mk({ map: panelTex('front'), roughness: 0.4 }),
        poem: mk({ map: panelTex('poem'), roughness: 0.4 }),
        back: mk({ map: panelTex('back'), roughness: 0.4 }),
      },
    };
  });
}

export function buildJade() {
  const Mt = jadeMaterials();
  const { geo, peaks } = jadeGeo();
  const g = new THREE.Group();
  g.name = 'relic:jade';

  const jade = new THREE.Group();
  jade.name = 'jade:mountain';
  const body = mesh(geo.clone(), Mt.body);
  jade.add(body);
  // 印面与御制诗
  const panels = [
    [FRONT_SEAL, 'front'],
    [BACK_POEM, 'poem'],
    [BACK_SEAL, 'back'],
  ];
  for (const [pn, kind] of panels) {
    const pgeo = panelGeo(peaks[0], pn);
    jade.add(mesh(pgeo, Mt.panels[kind], false, false));
  }
  // 归一化到实测尺寸（宽 96、厚约 70、高 224）
  const bb = new THREE.Box3().setFromObject(jade);
  const sx = JADE_W / (bb.max.x - bb.min.x);
  const sz = JADE_D / (bb.max.z - bb.min.z);
  const sy = (JADE_TOP - JADE_Y0) / (bb.max.y - bb.min.y);
  jade.scale.set(sx, sy, sz);
  jade.position.set(-((bb.max.x + bb.min.x) / 2) * sx, JADE_Y0 - bb.min.y * sy, -((bb.max.z + bb.min.z) / 2) * sz);
  g.add(jade);
  g.add(buildBase());
  return g;
}
