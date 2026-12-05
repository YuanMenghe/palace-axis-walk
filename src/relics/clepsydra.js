// 铜壶滴漏 —— 交泰殿东次间原状陈列（清乾隆十年始制，嘉庆三年仿原样重制）
// 尺寸依 docs/facts.md A1-a：日天壶面宽一尺九寸 / 底宽一尺三寸 / 高一尺七寸，夜天壶、平水壶依次递减一寸，
// 万水壶（受水壶）径一尺四寸、高三尺一寸，铜人抱箭长三尺一寸；清营造尺 1 尺 = 32 厘米。
// 说明：模型只做铜壶与阶梯形座架，不含「连亭通高一丈八尺」里的重檐方亭。
import * as THREE from 'three';
import { makeCanvas, canvasTexture } from '../core/texgen.js';
import { box, cyl, rectMoulding, merge, xf } from '../core/geo.js';
import { cached, mesh, Builder, metalSet, metalMat, squareLathe, limb, ball, figure, drawText, TAU } from './kit.js';

const CHI = 0.32; // 清营造尺（米）
// 整体前移量：使底面中心落在原点
const ZO = 0.625;

const PL = { hw: 0.62, z0: -2.13, z1: 0.88, h: 0.12 };
const T1 = { hw: 0.5, z0: -0.72, z1: 0.3, top: 1.1 };
const T2 = { hw: 0.5, z0: -1.39, z1: -0.72, top: 1.56 };
const T3 = { hw: 0.5, z0: -2.09, z1: -1.39, top: 2.05 };
// 播水壶：top 面宽、bot 底宽、h 高、zf 正面 z、y 壶底高度
const POT_RI = { top: 19 * CHI * 0.1, bot: 13 * CHI * 0.1, h: 17 * CHI * 0.1, zf: -1.44, y: T3.top, name: '日天壶' };
const POT_YE = { top: 18 * CHI * 0.1, bot: 12 * CHI * 0.1, h: 16 * CHI * 0.1, zf: -0.77, y: T2.top, name: '夜天壶' };
const POT_PING = { top: 17 * CHI * 0.1, bot: 11 * CHI * 0.1, h: 15 * CHI * 0.1, zf: 0.25, y: T1.top, name: '平水壶' };
// 分水壶：平水壶后稍下（口径无记载，按其功能取小壶）
const POT_FEN = { top: 0.34, bot: 0.26, h: 0.38, zc: -0.514, y: T1.top };
// 受水壶（万水壶）：径一尺四寸、高三尺一寸
const SHOU = { r: (14 * CHI) / 20, h: (31 * CHI) / 10, zc: 0.59, y: PL.h };
const ARROW_LEN = (31 * CHI) / 10;
const FIG_H = 0.36;

const POT_METAL = {
  base: [166, 114, 64],
  dark: [88, 60, 38],
  patina: [84, 112, 94],
  patinaAmt: 0.06,
  rough: 0.42,
  seed: 3,
  streak: 0.3,
  size: 512,
  bump: 1.1,
  darkAmt: 0.4,
};
const FIG_METAL = { base: [176, 128, 66], dark: [80, 56, 32], patina: [80, 104, 86], patinaAmt: 0.05, rough: 0.38, seed: 8, size: 256, bump: 2 };
const GOLD_METAL = { base: [214, 164, 66], dark: [150, 108, 42], patinaAmt: 0, rough: 0.34, seed: 12, size: 256, bump: 1.5 };

// ---------- 贴图 ----------
function potTextures() {
  return cached('clep-pot-tex', () => {
    const set = metalSet(POT_METAL);
    const W = 1024;
    const H = 512;
    const col = makeCanvas(W, H);
    const arm = makeCanvas(W, H);
    const cc = col.getContext('2d');
    const ac = arm.getContext('2d');
    // 金属底（横向 4 个周期，与法线贴图 repeat 对应）
    for (const [ctx, src] of [
      [cc, set.map.image],
      [ac, set.arm.image],
    ]) {
      const p = ctx.createPattern(src, 'repeat');
      p.setTransform(new DOMMatrix().scale(0.25, 1));
      ctx.fillStyle = p;
      ctx.fillRect(0, 0, W, H);
    }
    const dark = (a) => `rgba(34,24,14,${a})`;
    const light = (a) => `rgba(226,186,118,${a})`;
    const line = (y, h, a) => {
      cc.fillStyle = dark(a);
      cc.fillRect(0, y, W, h);
      ac.fillStyle = 'rgba(255,170,220,0.35)';
      ac.fillRect(0, y, W, h);
    };
    // 弦纹
    line(H * 0.055, 3, 0.6);
    line(H * 0.066, 2, 0.4);
    line(H * 0.92, 3, 0.6);
    line(H * 0.935, 2, 0.4);
    // 近口沿的回纹带
    const u = W / 32;
    const y0 = H * 0.76;
    const hh = H * 0.075;
    cc.strokeStyle = dark(0.5);
    cc.lineWidth = 2.2;
    ac.strokeStyle = 'rgba(255,170,220,0.4)';
    ac.lineWidth = 2.2;
    for (const ctx of [cc, ac]) {
      ctx.beginPath();
      for (let x = 0; x < W; x += u) {
        ctx.moveTo(x, y0 + hh);
        ctx.lineTo(x, y0);
        ctx.lineTo(x + u * 0.82, y0);
        ctx.lineTo(x + u * 0.82, y0 + hh * 0.72);
        ctx.lineTo(x + u * 0.26, y0 + hh * 0.72);
        ctx.lineTo(x + u * 0.26, y0 + hh * 0.36);
        ctx.lineTo(x + u * 0.56, y0 + hh * 0.36);
      }
      ctx.stroke();
    }
    // 乾隆御铭（+Z 面，u∈[0,0.22]）：「较自鸣钟，淫巧徒传」
    const fx = W * 0.11;
    cc.strokeStyle = dark(0.45);
    cc.lineWidth = 2;
    cc.strokeRect(fx - 78, H * 0.2, 156, H * 0.5);
    const cols = ['较自鸣钟', '淫巧徒传'];
    cols.forEach((t, i) => {
      drawText(cc, t, fx + 36 - i * 72, H * 0.225, 40, dark(0.72), { vertical: true, gap: 1.22 });
      drawText(ac, t, fx + 36 - i * 72, H * 0.225, 40, 'rgba(255,190,200,0.6)', { vertical: true, gap: 1.22 });
    });
    // 其余三面：素面，只留一道浅浮雕边框
    for (const k of [1, 2, 3]) {
      const cx = W * (0.25 + 0.25 * (k - 1)) + W * 0.11;
      cc.strokeStyle = dark(0.35);
      cc.lineWidth = 2;
      cc.strokeRect(cx - 78, H * 0.2, 156, H * 0.5);
    }
    set.normalMap.repeat.set(4, 1);
    return { map: canvasTexture(col, { srgb: true }), arm: canvasTexture(arm) };
  });
}

// 漏箭刻度：十二时辰、九十六刻，两昼夜
function arrowTexture() {
  return cached('clep-arrow-tex', () => {
    const W = 64;
    const H = 1024;
    const c = makeCanvas(W, H);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#b08a48';
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(60,40,20,0.35)');
    g.addColorStop(0.5, 'rgba(240,210,150,0.25)');
    g.addColorStop(1, 'rgba(60,40,20,0.35)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const SHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
    const n = 24; // 两昼夜
    const seg = H / n;
    ctx.strokeStyle = '#2a1c10';
    ctx.fillStyle = '#2a1c10';
    for (let i = 0; i <= n; i++) {
      const y = H - i * seg;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      // 每时辰八刻
      for (let k = 1; k < 8; k++) {
        const yy = y - (k * seg) / 8;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(k % 4 === 0 ? W * 0.5 : W * 0.3, yy);
        ctx.stroke();
      }
      if (i < n) drawText(ctx, SHI[i % 12], W / 2, y - seg / 2, 26, '#2a1c10', { gap: 1 });
    }
    return canvasTexture(c, { srgb: true, aniso: 8 });
  });
}

// 团寿纹（座架侧面）
function medallionTextures() {
  return cached('clep-medal-tex', () => {
    const S = 256;
    const col = makeCanvas(S, S);
    const arm = makeCanvas(S, S);
    const pal = [
      { ctx: col.getContext('2d'), gold: '#c9a24a', red: '#7a1c14', dark: '#3a0e0a' },
      { ctx: arm.getContext('2d'), gold: 'rgb(255,84,235)', red: 'rgb(255,96,0)', dark: 'rgb(255,120,0)' },
    ];
    for (const { ctx, gold, red, dark } of pal) {
      ctx.fillStyle = red;
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = gold;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S * 0.43, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S * 0.37, 0, TAU);
      ctx.stroke();
      drawText(ctx, '寿', S / 2, S / 2 + 2, S * 0.46, gold, { gap: 1 });
      ctx.strokeStyle = dark;
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, S - 8, S - 8);
    }
    return { map: canvasTexture(col, { srgb: true }), arm: canvasTexture(arm) };
  });
}

// ---------- 构件 ----------
// 渐缩方块：+Z 端收窄
function taperBox(w, h, d, kx, ky) {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) > 0) {
      p.setX(i, p.getX(i) * kx);
      p.setY(i, p.getY(i) * ky);
    }
  }
  g.translate(0, 0, d / 2);
  g.computeVertexNormals();
  return g;
}

// 龙口（龙头 + 玉管）：zf 为壶正面 z，y 为高度，len 为伸出长度
function dragonSpout(B, zf, y, len) {
  const k = len / 0.185;
  const at = (g) => g.translate(0, y, zf);
  B.add('bronze', at(xf(cyl(0.05, 0.058, 0.024, 16), 0, 0, 0.011, Math.PI / 2, 0, 0)));
  B.add('bronze', at(xf(taperBox(0.084, 0.068, 0.09 * k, 0.72, 0.78), 0, 0, 0.015)));
  B.add('bronze', at(xf(taperBox(0.062, 0.024, 0.078 * k, 0.58, 0.7), 0, 0.015, 0.098 * k)));
  B.add('bronze', at(xf(taperBox(0.052, 0.016, 0.062 * k, 0.6, 0.7), 0, -0.02, 0.098 * k, 0.22, 0, 0)));
  B.add('bronze', at(ball([0, 0.027, 0.168 * k], 0.015, 8, 6)));
  for (const s of [-1, 1]) {
    B.add('bronze', at(ball([s * 0.033, 0.022, 0.066 * k], 0.012, 8, 6)));
    B.add('bronze', at(limb([s * 0.028, 0.03, 0.04 * k], [s * 0.05, 0.066, -0.012], 0.009, 0.003, 6)));
    B.add('bronze', at(limb([s * 0.026, -0.004, 0.15 * k], [s * 0.05, -0.016, 0.1 * k], 0.005, 0.002, 5)));
  }
  // 玉管
  const tip = [0, -0.058, 0.186 * k];
  B.add('jade', at(limb([0, -0.004, 0.146 * k], tip, 0.0095, 0.0085, 10)));
  return [tip[0], tip[1] + y, tip[2] + zf];
}

// 铜壶：敞口敛底方壶
function squarePot(B, p, zc, waterY) {
  const a = p.top / 2;
  const b = p.bot / 2;
  const h = p.h;
  const wt = 0.026;
  const outer = [
    [b, 0],
    [b + 0.006, 0.008],
    [b + 0.006, 0.034],
    [b, 0.04],
    [a, h - 0.05],
    [a + 0.008, h - 0.044],
    [a + 0.008, h - 0.02],
    [a + 0.016, h - 0.013],
    [a + 0.016, h],
    [a - wt, h],
  ];
  B.add('pot', xf(squareLathe(outer, { chamfer: 0.012 }), 0, p.y, zc));
  const inner = [
    [a - wt, h],
    [a - wt, h - 0.03],
    [b - wt + 0.006, 0.046],
    [0, 0.046],
  ];
  B.add('potIn', xf(squareLathe(inner, { chamfer: 0.008 }), 0, p.y, zc));
  // 壶内水面
  const wy = waterY ?? h - 0.09;
  const ww = (a - wt) * 0.98;
  B.add('water', xf(box(ww * 2, 0.004, ww * 2), 0, p.y + wy, zc));
  return { a, b, h };
}

// 座架正面的金线框
function frameOn(geos, axis, pos, a0, a1, b0, b1, w = 0.014, t = 0.006) {
  const bar = (a, b, la, lb) => {
    const g = axis === 'x' ? box(t, lb, la) : box(la, lb, t);
    if (axis === 'x') g.translate(pos, b, a);
    else g.translate(a, b, pos);
    geos.push(g);
  };
  bar((a0 + a1) / 2, b0 + w / 2, a1 - a0, w);
  bar((a0 + a1) / 2, b1 - w / 2, a1 - a0, w);
  bar(a0 + w / 2, (b0 + b1) / 2, w, b1 - b0 - 2 * w);
  bar(a1 - w / 2, (b0 + b1) / 2, w, b1 - b0 - 2 * w);
}

function tier(B, T) {
  const d = T.z1 - T.z0;
  const zc = (T.z0 + T.z1) / 2;
  const h = T.top - PL.h;
  B.add('lacquer', xf(box(T.hw * 2, h, d), 0, PL.h + h / 2, zc));
  // 下线脚（外扩在下）与上线脚（外扩在上）
  const base = [
    [0.03, PL.h],
    [0.03, PL.h + 0.03],
    [0.012, PL.h + 0.045],
    [0.012, PL.h + 0.06],
    [0, PL.h + 0.075],
  ];
  const cornice = [
    [0, T.top - 0.075],
    [0.012, T.top - 0.06],
    [0.012, T.top - 0.045],
    [0.03, T.top - 0.03],
    [0.03, T.top],
  ];
  B.add('lacquer', xf(rectMoulding(T.hw, d / 2, base), 0, 0, zc));
  B.add('lacquer', xf(rectMoulding(T.hw, d / 2, cornice), 0, 0, zc));
  // 台面（盖住线脚顶口）
  B.add('lacquer', xf(box(T.hw * 2 + 0.06, 0.012, d + 0.06), 0, T.top - 0.006, zc));
  // 侧面金线框 + 团寿
  const geos = [];
  for (const s of [-1, 1]) {
    frameOn(geos, 'x', s * (T.hw + 0.001), T.z0 + 0.07, T.z1 - 0.07, PL.h + 0.12, T.top - 0.12);
    frameOn(geos, 'x', s * (T.hw + 0.001), T.z0 + 0.11, T.z1 - 0.11, PL.h + 0.16, T.top - 0.16, 0.008, 0.006);
  }
  // 正面与背面金线框
  frameOn(geos, 'z', T.z1 + 0.001, -T.hw + 0.07, T.hw - 0.07, PL.h + 0.12, T.top - 0.12);
  frameOn(geos, 'z', T.z0 - 0.001, -T.hw + 0.07, T.hw - 0.07, PL.h + 0.12, T.top - 0.12);
  B.add('gold', ...geos);
  // 团寿（两侧 + 背面）
  const mg = [];
  const ms = Math.min(d - 0.3, 0.42);
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(ms, ms);
    g.rotateY((s * Math.PI) / 2);
    g.translate(s * (T.hw + 0.004), PL.h + h * 0.5, zc);
    mg.push(g);
  }
  const gb = new THREE.PlaneGeometry(Math.min(T.hw * 2 - 0.3, 0.42), Math.min(T.hw * 2 - 0.3, 0.42));
  gb.rotateY(Math.PI);
  gb.translate(0, PL.h + h * 0.5, T.z0 - 0.004);
  mg.push(gb);
  B.add('medal', ...mg);
}

function clepGeo() {
  return cached('clep-geo', () => {
    const B = new Builder();
    // ---- 须弥座 ----
    const plD = (PL.z1 - PL.z0) / 2;
    const plC = (PL.z0 + PL.z1) / 2;
    const plProf = [
      [0.035, 0],
      [0.035, 0.022],
      [0.022, 0.03],
      [0.012, 0.042],
      [0.0, 0.048],
      [0.0, 0.074],
      [0.012, 0.08],
      [0.024, 0.094],
      [0.035, 0.1],
      [0.035, PL.h],
    ];
    B.add('lacquer', xf(rectMoulding(PL.hw, plD, plProf), 0, 0, plC));
    B.add('lacquer', xf(box(PL.hw * 2 + 0.07, 0.012, plD * 2 + 0.07), 0, PL.h - 0.006, plC));
    // 束腰金线
    const pl = [];
    frameOn(pl, 'x', PL.hw + 0.002, PL.z0 + 0.1, PL.z1 - 0.1, 0.05, 0.072, 0.01, 0.006);
    frameOn(pl, 'z', PL.z1 + 0.002, -PL.hw + 0.1, PL.hw - 0.1, 0.05, 0.072, 0.01, 0.006);
    frameOn(pl, 'z', PL.z0 - 0.002, -PL.hw + 0.1, PL.hw - 0.1, 0.05, 0.072, 0.01, 0.006);
    B.add('gold', ...pl);

    // ---- 三层阶梯座架 ----
    tier(B, T1);
    tier(B, T2);
    tier(B, T3);

    // ---- 播水壶 ----
    const zcOf = (p) => p.zf - p.top / 2;
    squarePot(B, POT_RI, zcOf(POT_RI));
    squarePot(B, POT_YE, zcOf(POT_YE));
    squarePot(B, POT_PING, zcOf(POT_PING));
    squarePot(B, POT_FEN, POT_FEN.zc, POT_FEN.h - 0.07);
    // 龙口玉管 + 滴水
    const tips = [
      dragonSpout(B, POT_RI.zf, POT_RI.y + 0.09, 0.18),
      dragonSpout(B, POT_YE.zf, POT_YE.y + 0.09, 0.18),
      dragonSpout(B, POT_PING.zf, POT_PING.y + 0.09, 0.26),
    ];
    const drops = [POT_YE.y + POT_YE.h - 0.09, POT_PING.y + POT_PING.h - 0.09, SHOU.y + SHOU.h - 0.12];
    tips.forEach((t, i) => {
      B.add('thread', limb(t, [t[0], drops[i], t[2]], 0.0028, 0.0022, 6));
    });
    // 平水壶后上部的泄水孔 → 分水壶
    const zb = POT_PING.zf - POT_PING.top;
    const yo = POT_PING.y + POT_PING.h - 0.07;
    B.add('bronze', limb([0, yo, zb + 0.01], [0, yo - 0.014, zb - 0.1], 0.012, 0.009, 8));
    B.add('thread', limb([0, yo - 0.014, zb - 0.1], [0, POT_FEN.y + POT_FEN.h - 0.07, zb - 0.1], 0.0026, 0.002, 6));

    // ---- 受水壶 ----
    const sy = SHOU.y;
    const sr = SHOU.r;
    const sh = SHOU.h;
    const shOuter = [
      [sr + 0.018, 0],
      [sr + 0.018, 0.03],
      [sr + 0.006, 0.04],
      [sr, 0.055],
      [sr, sh - 0.1],
      [sr + 0.008, sh - 0.09],
      [sr + 0.008, sh - 0.04],
      [sr + 0.018, sh - 0.03],
      [sr + 0.018, sh],
      [sr - 0.02, sh],
    ];
    const latheOf = (pts, seg = 48) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg);
    B.add('bronzeCyl', xf(latheOf(shOuter), 0, sy, SHOU.zc));
    B.add('potIn', xf(latheOf([[sr - 0.02, sh], [sr - 0.02, 0.06], [0, 0.055]]), 0, sy, SHOU.zc));
    // 壶盖（环形，中间留孔可见箭舟）
    const lid = [
      [sr + 0.024, sh + 0.004],
      [sr + 0.024, sh + 0.014],
      [sr - 0.01, sh + 0.022],
      [0.14, sh + 0.02],
      [0.13, sh + 0.012],
      [0.13, sh + 0.004],
    ];
    B.add('bronzeCyl', xf(latheOf(lid), 0, sy, SHOU.zc));
    // 铜人立板（横跨壶口，铜人立于漏箭左侧）
    B.add('bronzeCyl', xf(box(0.27, 0.014, 0.05), 0, sy + sh + 0.027, SHOU.zc));
    // 水面与箭舟
    const wy = sy + 0.48;
    B.add('water', xf(cyl(sr - 0.022, sr - 0.022, 0.004, 40), 0, wy, SHOU.zc));
    const boat = [
      [0, -0.05],
      [0.085, -0.05],
      [0.122, -0.024],
      [0.13, 0],
      [0.122, 0.024],
      [0.085, 0.05],
      [0, 0.05],
    ];
    B.add('bronzeFig', xf(latheOf(boat, 32), 0, wy + 0.012, SHOU.zc));
    // 漏箭（长三尺一寸，镌两昼夜时刻）
    B.add('arrow', xf(box(0.018, ARROW_LEN, 0.018), 0, wy + 0.012 + ARROW_LEN / 2, SHOU.zc));
    // 铜人抱箭（立于漏箭左侧，双手向右握箭）
    const fig = figure({
      hip: [0, 0.5, 0],
      chest: [0, 0.8, 0],
      head: [0, 0.9, 0],
      rEl: [0.175, 0.69, 0.04],
      rHand: [0.152, 0.615, 0.02],
      lEl: [0.0, 0.69, 0.1],
      lHand: [0.19, 0.655, -0.01],
      hat: 'guan',
      skirt: 0.47,
      K: { skin: 'bronzeFig', coat: 'bronzeFig', leg: 'bronzeFig', stock: 'bronzeFig', shoe: 'bronzeFig', hat: 'bronzeFig', hair: 'bronzeFig', eye: 'bronzeFig' },
    });
    const m4 = new THREE.Matrix4().makeScale(FIG_H, FIG_H, FIG_H).setPosition(-0.062, sy + sh + 0.034, SHOU.zc);
    B.addParts(fig, m4);

    const out = {};
    for (const [k, list] of B.parts) {
      const g = list.length === 1 ? list[0] : merge(list);
      g.translate(0, 0, ZO);
      out[k] = g;
    }
    return out;
  });
}

export function buildClepsydra() {
  const G = clepGeo();
  const pot = potTextures();
  const medal = medallionTextures();
  const mats = cached('clep-mats', () => {
    const pm = metalSet(POT_METAL);
    const fm = metalSet(FIG_METAL);
    const gm = metalSet(GOLD_METAL);
    const m = {};
    m.lacquer = cached('clep-lacquer', () => new THREE.MeshPhysicalMaterial({ color: 0x5e140e, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.9 }));
    m.gold = metalMat('clep-gold', gm, { env: 1.2 });
    m.pot = cached('clep-potmat', () => new THREE.MeshStandardMaterial({ map: pot.map, normalMap: pm.normalMap, roughnessMap: pot.arm, metalnessMap: pot.arm, aoMap: pot.arm, roughness: 1, metalness: 1, envMapIntensity: 1.15 }));
    m.potIn = metalMat('clep-potin', pm, { color: 0x6a6258, env: 0.6 });
    m.bronze = metalMat('clep-bronze', pm, { env: 1.1 });
    m.bronzeCyl = metalMat('clep-bronzecyl', pm, { env: 1.1 });
    m.bronzeFig = metalMat('clep-fig', fm, { env: 1.2 });
    m.jade = cached('clep-jade', () => new THREE.MeshPhysicalMaterial({ color: 0xdce8d6, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.1, envMapIntensity: 1.2 }));
    m.water = cached('clep-water', () => new THREE.MeshStandardMaterial({ color: 0x0e1a1a, roughness: 0.04, metalness: 0, envMapIntensity: 1.4 }));
    m.thread = cached('clep-thread', () => new THREE.MeshStandardMaterial({ color: 0xd6e6e6, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.5, envMapIntensity: 1.5 }));
    m.arrow = cached('clep-arrowmat', () => new THREE.MeshStandardMaterial({ map: arrowTexture(), roughness: 0.42, metalness: 0.9, envMapIntensity: 1.1 }));
    m.medal = cached('clep-medalmat', () => new THREE.MeshStandardMaterial({ map: medal.map, roughnessMap: medal.arm, metalnessMap: medal.arm, roughness: 1, metalness: 1, envMapIntensity: 1.1 }));
    return m;
  });
  const g = new THREE.Group();
  g.name = 'clepsydra';
  for (const k of Object.keys(G)) {
    if (!mats[k]) throw new Error('铜壶滴漏缺少材质 ' + k);
    g.add(mesh(G[k], mats[k]));
  }
  return g;
}
