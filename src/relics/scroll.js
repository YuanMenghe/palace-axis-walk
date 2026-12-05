// 清明上河图（北宋 张择端）—— 展台上半卷展开的手卷
// 布局（俯视，+Z 为观者一侧，卷首在右）：
//   天杆（卷首，细轴 + 小玉轴头）→ 包首（锦缎）→ 天头 → 隔水 → 画心（0.9 米）→ 卷尾卷筒（轴杆 + 玉轴头）
// 画面为原创的水墨淡彩意象（汴河、虹桥、舟船、屋舍、人物剪影），不临摹真迹。
import * as THREE from 'three';
import { makeCanvas, canvasTexture, pixelCanvas, heightToNormalCanvas } from '../core/texgen.js';
import { RNG } from '../core/rng.js';
import { cyl, rbox } from '../core/geo.js';
import { cached, mesh, latheArc, tubeMetric, woodMaterial } from './relicUtil.js';

const W_SCROLL = 0.248; // 画心纵高（米）
const L_MOUNT = 0.32; // 包首 + 天头 + 隔水
const L_PAINT = 0.9; // 展出的画心长度
const X_HEAD = 0.63; // 天杆（卷首）位置
const X_PAINT0 = X_HEAD - L_MOUNT; // 画心右端
const X_PAINT1 = X_PAINT0 - L_PAINT; // 画心左端（接卷筒）
const R_ROLL = 0.032; // 卷尾卷筒半径
const X_ROLL = X_PAINT1 - 0.012;

const ss = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// 纸面微起伏（保持 y > 0）
const paperY = (x, z) => 0.0012 + 0.0005 * Math.sin(x * 9 + 1.3) * Math.cos(z * 14) + 0.0003 * Math.sin(x * 23 + z * 31);

// ---------------------------------------------------------------- 画面
const PW = 2048;
const PH = 564;

// 汴河：自右上（远）流向左下（近），中段被虹桥横跨
const xL = (y) => 1450 - 450 * ss(0, 290, y) - 200 * ss(290, 564, y);
const xR = (y) => 1750 - 300 * ss(0, 290, y) - 150 * ss(290, 564, y);
// 虹桥：桥面拱起
const BX0 = 920;
const BX1 = 1520;
const BY = 300;
const BRISE = 55;
const deckTop = (x) => BY - BRISE * Math.sin((Math.PI * (x - BX0)) / (BX1 - BX0));

const INK = '44,36,30';

function silkGround(ctx, W, H, rng, base = '#8f774d') {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const x = rng.range(0, W);
    const y = rng.range(0, H);
    const r = rng.range(50, 240);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = rng.chance(0.5) ? '110,84,46' : '236,220,178';
    g.addColorStop(0, `rgba(${c},0.11)`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.strokeStyle = 'rgba(92,70,40,0.06)';
  ctx.lineWidth = 1;
  for (let y = 0.5; y < H; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let x = 0.5; x < W; x += 4) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
}

function inkStroke(ctx, pts, w = 1.4, a = 0.85, close = false) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(${INK},${Math.min(1, a * 1.25)})`;
  ctx.lineWidth = w * 1.45;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  if (close) ctx.closePath();
  ctx.stroke();
}

function hills(ctx, rng) {
  const draw = (x0, x1, yb, h, a) => {
    const pts = [];
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([x0 + (x1 - x0) * t, yb - h * (0.3 + 0.7 * Math.sin(t * Math.PI)) * (0.55 + 0.45 * rng.next())]);
    }
    ctx.beginPath();
    ctx.moveTo(x0, yb);
    pts.forEach((p) => ctx.lineTo(p[0], p[1]));
    ctx.lineTo(x1, yb);
    ctx.closePath();
    ctx.fillStyle = `rgba(104,118,112,${a})`;
    ctx.fill();
    inkStroke(ctx, pts, 1.1, 0.32);
  };
  draw(-30, 720, 118, 72, 0.22);
  draw(520, 1380, 128, 56, 0.17);
  draw(1790, 2080, 116, 62, 0.2);
}

function river(ctx, W, H, rng) {
  ctx.beginPath();
  ctx.moveTo(xL(0), 0);
  for (let y = 0; y <= H; y += 6) ctx.lineTo(xL(y), y);
  for (let y = H; y >= 0; y -= 6) ctx.lineTo(xR(y), y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(96,126,130,0.5)';
  ctx.fill();
  // 水纹
  for (let i = 0; i < 300; i++) {
    const y = rng.range(0, H);
    const x = rng.range(xL(y) + 14, xR(y) - 14);
    const len = rng.range(14, 48);
    ctx.strokeStyle = `rgba(50,60,62,${rng.range(0.1, 0.26)})`;
    ctx.lineWidth = rng.range(0.8, 1.4);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.5, y + rng.range(-2.5, 2.5), x + len, y + rng.range(-1.5, 1.5));
    ctx.stroke();
  }
  // 岸线与岸坡
  for (const [f, sgn] of [
    [xL, -1],
    [xR, 1],
  ]) {
    const pts = [];
    for (let y = 0; y <= H; y += 6) pts.push([f(y) + sgn * (1.5 + 1.5 * Math.sin(y * 0.21)), y]);
    inkStroke(ctx, pts, 1.7, 0.62);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0] + sgn * 9, pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(70,58,44,0.16)';
    ctx.fill();
  }
}

function banks(ctx, W, H) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(xL(0), 0);
  for (let y = 0; y <= H; y += 6) ctx.lineTo(xL(y), y);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fillStyle = 'rgba(178,142,94,0.2)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0);
  ctx.lineTo(xR(0), 0);
  for (let y = 0; y <= H; y += 6) ctx.lineTo(xR(y), y);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = 'rgba(152,164,112,0.18)';
  ctx.fill();
}

// 屋舍（x,y 为屋底中点）
function house(ctx, x, y, w, h, rh, rng, o = {}) {
  const x0 = x - w / 2;
  const x1 = x + w / 2;
  const yt = y - h;
  ctx.fillStyle = o.wall || 'rgba(190,168,128,0.62)';
  ctx.fillRect(x0, yt, w, h);
  inkStroke(ctx, [[x0, yt], [x1, yt], [x1, y], [x0, y]], 1.1, 0.7, true);
  ctx.fillStyle = `rgba(${INK},0.5)`;
  ctx.fillRect(x - w * 0.13, y - h * 0.62, w * 0.26, h * 0.62);
  if (w > 30) {
    ctx.fillRect(x0 + w * 0.09, yt + h * 0.24, w * 0.17, h * 0.26);
    ctx.fillRect(x1 - w * 0.26, yt + h * 0.24, w * 0.17, h * 0.26);
  }
  const e = o.eave ?? 5;
  ctx.beginPath();
  ctx.moveTo(x0 - e, yt);
  ctx.lineTo(x1 + e, yt);
  ctx.lineTo(x1 - w * 0.05, yt - rh);
  ctx.lineTo(x0 + w * 0.05, yt - rh);
  ctx.closePath();
  ctx.fillStyle = o.roof || 'rgba(58,56,54,0.78)';
  ctx.fill();
  inkStroke(
    ctx,
    [
      [x0 - e, yt],
      [x1 + e, yt],
      [x1 - w * 0.05, yt - rh],
      [x0 + w * 0.05, yt - rh],
    ],
    1.1,
    0.7,
    true
  );
  const n = Math.max(4, Math.round(w / 6));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    inkStroke(ctx, [[x0 + w * t, yt], [x0 + w * 0.05 + w * 0.9 * t, yt - rh]], 0.7, 0.3);
  }
  inkStroke(ctx, [[x0 + w * 0.03, yt - rh], [x1 - w * 0.03, yt - rh]], 1.7, 0.72);
}

// 垂柳
function willow(ctx, x, y, s, rng, green = 0.3) {
  const th = s * rng.range(0.5, 0.7);
  inkStroke(ctx, [[x, y], [x + s * 0.05, y - th * 0.6], [x - s * 0.02, y - th]], 2.2 * (s / 40), 0.7);
  const nb = 7 + Math.floor(rng.next() * 5);
  for (let i = 0; i < nb; i++) {
    const a = -Math.PI / 2 + rng.range(-1.1, 1.1);
    const l = s * rng.range(0.5, 0.95);
    const ex = x + Math.cos(a) * l * 0.8;
    const ey = y - th + Math.sin(a) * l * 0.35;
    const droop = l * rng.range(0.35, 0.7);
    ctx.strokeStyle = `rgba(${INK},${rng.range(0.35, 0.6)})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y - th);
    ctx.quadraticCurveTo(ex, ey - droop * 0.3, ex + rng.range(-3, 3), ey + droop);
    ctx.stroke();
  }
  ctx.fillStyle = `rgba(126,150,104,${green})`;
  ctx.beginPath();
  ctx.ellipse(x, y - th * 0.9, s * 0.5, s * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
}

// 人物剪影
function figure(ctx, x, y, s, rng, o = {}) {
  const tone = o.tone || `rgba(${INK},0.94)`;
  ctx.save();
  ctx.translate(x, y);
  if (o.lean) ctx.rotate(o.lean);
  ctx.fillStyle = o.robe || tone;
  ctx.beginPath();
  ctx.moveTo(-s * 0.19, 0);
  ctx.quadraticCurveTo(-s * 0.27, -s * 0.48, -s * 0.12, -s * 0.76);
  ctx.lineTo(s * 0.12, -s * 0.76);
  ctx.quadraticCurveTo(s * 0.27, -s * 0.48, s * 0.19, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = tone;
  ctx.beginPath();
  ctx.arc(0, -s * 0.9, s * 0.145, 0, Math.PI * 2);
  ctx.fill();
  if (o.pole) {
    ctx.strokeStyle = tone;
    ctx.lineWidth = Math.max(0.8, s * 0.05);
    ctx.beginPath();
    ctx.moveTo(-s * 0.35, -s * 0.62);
    ctx.lineTo(s * 0.35, -s * 0.42);
    ctx.stroke();
  }
  if (o.arm) {
    ctx.strokeStyle = tone;
    ctx.lineWidth = Math.max(0.8, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(s * 0.1, -s * 0.62);
    ctx.lineTo(s * 0.34, -s * 0.84);
    ctx.stroke();
  }
  ctx.restore();
}

const ROBES = [null, null, 'rgba(96,118,132,0.8)', 'rgba(150,164,130,0.8)', 'rgba(176,150,110,0.8)', 'rgba(160,74,58,0.8)', 'rgba(226,218,200,0.85)'];

function cityGate(ctx, rng) {
  const yb = 268; // 城墙底线
  const wt = 62;
  // 城墙
  ctx.fillStyle = 'rgba(150,140,124,0.5)';
  ctx.fillRect(-10, yb - wt, 640, wt);
  inkStroke(ctx, [[-10, yb - wt], [630, yb - wt]], 1.4, 0.7);
  inkStroke(ctx, [[-10, yb], [630, yb]], 1.4, 0.7);
  // 砖缝
  for (let y = yb - wt + 8; y < yb; y += 9) inkStroke(ctx, [[-10, y], [630, y]], 0.6, 0.22);
  for (let x = 0; x < 630; x += 22) {
    for (let y = yb - wt + 8; y < yb; y += 9) {
      const xx = x + ((Math.round((y - yb) / 9) & 1) ? 11 : 0);
      inkStroke(ctx, [[xx, y - 9], [xx, y]], 0.6, 0.2);
    }
  }
  // 垛口
  for (let x = -10; x < 630; x += 20) {
    ctx.fillStyle = 'rgba(150,140,124,0.5)';
    ctx.fillRect(x, yb - wt - 7, 12, 7);
    inkStroke(ctx, [[x, yb - wt - 7], [x + 12, yb - wt - 7], [x + 12, yb - wt]], 0.9, 0.6);
  }
  // 门洞
  const gx = 300;
  ctx.beginPath();
  ctx.moveTo(gx - 28, yb);
  ctx.lineTo(gx - 28, yb - 34);
  ctx.quadraticCurveTo(gx, yb - 58, gx + 28, yb - 34);
  ctx.lineTo(gx + 28, yb);
  ctx.closePath();
  ctx.fillStyle = `rgba(${INK},0.72)`;
  ctx.fill();
  // 城楼
  const ty = yb - wt - 7;
  ctx.fillStyle = 'rgba(206,190,156,0.55)';
  ctx.fillRect(gx - 86, ty - 44, 172, 44);
  for (let i = 0; i <= 6; i++) inkStroke(ctx, [[gx - 86 + i * 28.6, ty - 44], [gx - 86 + i * 28.6, ty]], 1.6, 0.75);
  inkStroke(ctx, [[gx - 86, ty - 44], [gx + 86, ty - 44]], 1.4, 0.7);
  // 斗拱枋
  ctx.fillStyle = 'rgba(96,92,86,0.5)';
  ctx.fillRect(gx - 92, ty - 52, 184, 8);
  // 重檐
  const roof = (y, hw, rh) => {
    ctx.beginPath();
    ctx.moveTo(gx - hw - 12, y);
    ctx.quadraticCurveTo(gx - hw - 4, y - 2, gx - hw + 6, y - rh * 0.5);
    ctx.lineTo(gx - hw * 0.55, y - rh);
    ctx.lineTo(gx + hw * 0.55, y - rh);
    ctx.lineTo(gx + hw - 6, y - rh * 0.5);
    ctx.quadraticCurveTo(gx + hw + 4, y - 2, gx + hw + 12, y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(70,68,66,0.7)';
    ctx.fill();
    inkStroke(ctx, [[gx - hw - 12, y], [gx + hw + 12, y]], 1.5, 0.75);
    inkStroke(ctx, [[gx - hw * 0.55, y - rh], [gx + hw * 0.55, y - rh]], 2, 0.8);
    for (let i = -5; i <= 5; i++) inkStroke(ctx, [[gx + i * hw * 0.16, y], [gx + i * hw * 0.09, y - rh]], 0.7, 0.28);
  };
  roof(ty - 52, 96, 34);
  ctx.fillStyle = 'rgba(206,190,156,0.5)';
  ctx.fillRect(gx - 56, ty - 86, 112, 22);
  for (let i = 0; i <= 4; i++) inkStroke(ctx, [[gx - 56 + i * 28, ty - 86], [gx - 56 + i * 28, ty - 64]], 1.5, 0.75);
  roof(ty - 86, 72, 36);
}

function city(ctx, rng) {
  cityGate(ctx, rng);
  // 街市屋舍（自左向右，靠近画面下方更大）
  const row = [
    [70, 470, 62, 30, 20],
    [150, 486, 74, 34, 22],
    [246, 470, 58, 28, 18],
    [330, 492, 84, 38, 24],
    [430, 474, 60, 30, 20],
    [520, 494, 78, 34, 22],
    [640, 476, 64, 30, 20],
    [730, 496, 72, 32, 22],
    [820, 470, 56, 28, 18],
  ];
  for (const [x, y, w, h, rh] of row) house(ctx, x, y, w, h, rh, rng);
  // 酒楼（两层）
  const lx = 420;
  const ly = 420;
  house(ctx, lx, ly, 96, 34, 20, rng, { eave: 7 });
  ctx.fillStyle = 'rgba(96,92,86,0.55)';
  ctx.fillRect(lx - 54, ly - 34 - 20 - 6, 108, 6);
  house(ctx, lx, ly - 34 - 26, 84, 28, 22, rng, { eave: 8 });
  // 酒旗
  inkStroke(ctx, [[lx + 52, ly - 96], [lx + 52, ly - 34]], 1.4, 0.75);
  ctx.beginPath();
  ctx.moveTo(lx + 52, ly - 96);
  ctx.lineTo(lx + 76, ly - 88);
  ctx.lineTo(lx + 52, ly - 80);
  ctx.closePath();
  ctx.fillStyle = 'rgba(160,74,58,0.75)';
  ctx.fill();
  inkStroke(ctx, [[lx + 52, ly - 96], [lx + 76, ly - 88], [lx + 52, ly - 80]], 0.9, 0.6, true);
  // 街边摊棚
  for (const [x, y] of [
    [200, 410],
    [560, 428],
    [700, 420],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x - 22, y - 22);
    ctx.lineTo(x + 22, y - 26);
    ctx.lineTo(x + 26, y - 18);
    ctx.lineTo(x - 20, y - 14);
    ctx.closePath();
    ctx.fillStyle = 'rgba(222,212,190,0.7)';
    ctx.fill();
    inkStroke(ctx, [[x - 22, y - 22], [x + 22, y - 26], [x + 26, y - 18], [x - 20, y - 14]], 0.9, 0.6, true);
    inkStroke(ctx, [[x - 18, y - 15], [x - 18, y]], 0.9, 0.6);
    inkStroke(ctx, [[x + 20, y - 19], [x + 20, y]], 0.9, 0.6);
  }
  // 城内树
  willow(ctx, 96, 398, 46, rng);
  willow(ctx, 610, 372, 40, rng);
  willow(ctx, 866, 400, 44, rng);
}

function country(ctx, rng) {
  // 田垄
  for (let i = 0; i < 5; i++) {
    const y = 150 + i * 16;
    ctx.beginPath();
    ctx.moveTo(1840, y);
    ctx.quadraticCurveTo(1940, y - 8, 2050, y + 4);
    ctx.strokeStyle = 'rgba(104,120,84,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  // 茅舍
  const hx = 1850;
  const hy = 470;
  ctx.fillStyle = 'rgba(206,190,156,0.55)';
  ctx.fillRect(hx - 32, hy - 26, 64, 26);
  inkStroke(ctx, [[hx - 32, hy - 26], [hx + 32, hy - 26], [hx + 32, hy], [hx - 32, hy]], 1.1, 0.7, true);
  ctx.beginPath();
  ctx.moveTo(hx - 42, hy - 24);
  ctx.lineTo(hx + 42, hy - 24);
  ctx.lineTo(hx + 14, hy - 54);
  ctx.lineTo(hx - 14, hy - 54);
  ctx.closePath();
  ctx.fillStyle = 'rgba(168,146,104,0.7)';
  ctx.fill();
  inkStroke(ctx, [[hx - 42, hy - 24], [hx + 42, hy - 24], [hx + 14, hy - 54], [hx - 14, hy - 54]], 1.1, 0.7, true);
  for (let i = -3; i <= 3; i++) inkStroke(ctx, [[hx + i * 11, hy - 24], [hx + i * 4, hy - 54]], 0.7, 0.3);
  ctx.fillStyle = `rgba(${INK},0.55)`;
  ctx.fillRect(hx - 8, hy - 20, 16, 20);
  // 篱笆
  for (let i = 0; i < 9; i++) inkStroke(ctx, [[hx - 70 + i * 9, hy + 4], [hx - 70 + i * 9, hy - 12]], 0.9, 0.55);
  inkStroke(ctx, [[hx - 74, hy - 6], [hx + 4, hy - 6]], 0.9, 0.55);
  // 沿河垂柳
  for (const [y, s] of [
    [80, 34],
    [130, 38],
    [196, 42],
    [420, 50],
    [500, 54],
  ]) {
    willow(ctx, xR(y) + rng.range(26, 52), y, s, rng, 0.34);
  }
  willow(ctx, 1960, 250, 46, rng, 0.3);
  willow(ctx, 1700, 546, 52, rng, 0.34);
  // 远村
  house(ctx, 1900, 210, 40, 20, 14, rng);
  house(ctx, 1966, 226, 34, 18, 12, rng);
}

function bridge(ctx, rng) {
  const DECK = 48; // 桥面进深
  const top = (x) => deckTop(x);
  const under = (x) => {
    const t = (x - BX0) / (BX1 - BX0);
    return top(x) + DECK + 20 + 46 * Math.pow(Math.abs(2 * t - 1), 1.6);
  };
  // 桥下水面暗部
  ctx.beginPath();
  for (let x = BX0 + 70; x <= BX1 - 70; x += 6) ctx.lineTo(x, top(x) + DECK);
  for (let x = BX1 - 70; x >= BX0 + 70; x -= 6) ctx.lineTo(x, under(x) + 16);
  ctx.closePath();
  ctx.fillStyle = 'rgba(60,74,78,0.34)';
  ctx.fill();
  // 桥台（石）
  for (const [xa, xb] of [
    [BX0 - 26, BX0 + 74],
    [BX1 - 74, BX1 + 26],
  ]) {
    ctx.beginPath();
    ctx.moveTo(xa, top(xa) + DECK - 4);
    ctx.lineTo(xb, top(xb) + DECK - 4);
    ctx.lineTo(xb, under(xb) + 22);
    ctx.lineTo(xa, under(xa) + 22);
    ctx.closePath();
    ctx.fillStyle = 'rgba(156,150,138,0.6)';
    ctx.fill();
    inkStroke(
      ctx,
      [
        [xa, top(xa) + DECK - 4],
        [xb, top(xb) + DECK - 4],
        [xb, under(xb) + 22],
        [xa, under(xa) + 22],
      ],
      1.2,
      0.7,
      true
    );
  }
  // 桥身正面（木拱）
  ctx.beginPath();
  for (let x = BX0; x <= BX1; x += 6) ctx.lineTo(x, top(x) + DECK);
  for (let x = BX1; x >= BX0; x -= 6) ctx.lineTo(x, under(x));
  ctx.closePath();
  ctx.fillStyle = 'rgba(132,104,72,0.62)';
  ctx.fill();
  inkStroke(ctx, [[BX0, top(BX0) + DECK], [BX1, top(BX1) + DECK]], 1.5, 0.75);
  const arcPts = (k) => {
    const p = [];
    for (let x = BX0; x <= BX1; x += 8) p.push([x, top(x) + DECK + (under(x) - top(x) - DECK) * k]);
    return p;
  };
  for (const k of [0.33, 0.66, 1]) inkStroke(ctx, arcPts(k), k === 1 ? 1.8 : 1.1, k === 1 ? 0.8 : 0.5);
  for (let x = BX0 + 60; x < BX1 - 40; x += 42) {
    inkStroke(ctx, [[x, top(x) + DECK], [x, under(x)]], 1, 0.5);
  }
  // 桥面
  ctx.beginPath();
  for (let x = BX0; x <= BX1; x += 6) ctx.lineTo(x, top(x));
  for (let x = BX1; x >= BX0; x -= 6) ctx.lineTo(x, top(x) + DECK);
  ctx.closePath();
  ctx.fillStyle = 'rgba(206,186,150,0.62)';
  ctx.fill();
  // 栏杆
  for (const off of [0, DECK]) {
    const rail = [];
    for (let x = BX0; x <= BX1; x += 8) rail.push([x, top(x) + off]);
    inkStroke(ctx, rail, 1.4, 0.78);
    const rail2 = rail.map((p) => [p[0], p[1] - 7]);
    inkStroke(ctx, rail2, 1, 0.6);
    for (let x = BX0; x <= BX1; x += 20) inkStroke(ctx, [[x, top(x) + off], [x, top(x) + off - 8]], 1.3, 0.72);
  }
  // 桥头摊棚
  for (const [x, sgn] of [
    [BX0 - 20, -1],
    [BX1 + 20, 1],
  ]) {
    const y = top(sgn < 0 ? BX0 : BX1) + 30;
    ctx.beginPath();
    ctx.moveTo(x - 24, y - 26);
    ctx.lineTo(x + 24, y - 30);
    ctx.lineTo(x + 28, y - 20);
    ctx.lineTo(x - 20, y - 16);
    ctx.closePath();
    ctx.fillStyle = 'rgba(222,212,190,0.72)';
    ctx.fill();
    inkStroke(ctx, [[x - 24, y - 26], [x + 24, y - 30], [x + 28, y - 20], [x - 20, y - 16]], 0.9, 0.6, true);
    inkStroke(ctx, [[x - 18, y - 17], [x - 18, y]], 0.9, 0.6);
    inkStroke(ctx, [[x + 22, y - 21], [x + 22, y]], 0.9, 0.6);
  }
}

function boat(ctx, x, y, len, ang, o, rng) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  const hl = len / 2;
  // 船身
  ctx.beginPath();
  ctx.moveTo(-hl, 0);
  ctx.quadraticCurveTo(-hl * 0.3, len * 0.15, hl, len * 0.03);
  ctx.lineTo(hl, -len * 0.06);
  ctx.quadraticCurveTo(0, -len * 0.01, -hl, -len * 0.07);
  ctx.closePath();
  ctx.fillStyle = 'rgba(126,100,72,0.6)';
  ctx.fill();
  inkStroke(
    ctx,
    [
      [-hl, 0],
      [hl, len * 0.03],
      [hl, -len * 0.06],
      [-hl, -len * 0.07],
    ],
    1.4,
    0.78,
    true
  );
  inkStroke(ctx, [[-hl * 0.9, -len * 0.03], [hl * 0.9, -len * 0.015]], 0.8, 0.45);
  // 舱棚
  if (o.cabin) {
    const cw = len * 0.42;
    const ch = len * 0.17;
    ctx.beginPath();
    ctx.moveTo(-cw * 0.6, -len * 0.05);
    ctx.quadraticCurveTo(-cw * 0.6, -len * 0.05 - ch, -cw * 0.2, -len * 0.05 - ch);
    ctx.lineTo(cw * 0.5, -len * 0.05 - ch);
    ctx.quadraticCurveTo(cw * 0.75, -len * 0.05 - ch * 0.6, cw * 0.75, -len * 0.045);
    ctx.closePath();
    ctx.fillStyle = 'rgba(188,170,132,0.72)';
    ctx.fill();
    inkStroke(
      ctx,
      [
        [-cw * 0.6, -len * 0.05],
        [-cw * 0.6, -len * 0.05 - ch * 0.7],
        [cw * 0.75, -len * 0.05 - ch * 0.7],
        [cw * 0.75, -len * 0.045],
      ],
      1.1,
      0.7
    );
    for (let i = 0; i <= 6; i++) inkStroke(ctx, [[-cw * 0.6 + (cw * 1.35 * i) / 6, -len * 0.05], [-cw * 0.6 + (cw * 1.35 * i) / 6, -len * 0.05 - ch * 0.7]], 0.6, 0.3);
  }
  // 桅杆
  if (o.mast === 'up') {
    inkStroke(ctx, [[0, -len * 0.03], [0, -len * 0.62]], 1.8, 0.8);
    inkStroke(ctx, [[-len * 0.14, -len * 0.46], [len * 0.14, -len * 0.46]], 1.1, 0.7);
  } else if (o.mast === 'down') {
    inkStroke(ctx, [[-hl * 0.7, -len * 0.11], [hl * 0.85, -len * 0.2]], 1.8, 0.8);
    inkStroke(ctx, [[-hl * 0.7, -len * 0.11], [-hl * 0.72, -len * 0.03]], 1.1, 0.7);
  }
  // 舵
  inkStroke(ctx, [[-hl, -len * 0.03], [-hl - len * 0.1, len * 0.05]], 1.6, 0.75);
  ctx.restore();
  // 船上人物（不随船旋转）
  const n = o.crew || 4;
  for (let i = 0; i < n; i++) {
    const t = rng.range(-0.4, 0.42);
    const px = x + Math.cos(ang) * len * t;
    const py = y + Math.sin(ang) * len * t - len * 0.03;
    figure(ctx, px, py, (o.fs || 18) * rng.range(0.85, 1.05), rng, { robe: rng.pick(ROBES), pole: rng.chance(0.4), arm: rng.chance(0.3) });
  }
}

function boats(ctx, rng) {
  boat(ctx, 1160, 420, 210, -0.5, { cabin: true, mast: 'down', crew: 7, fs: 20 }, rng);
  boat(ctx, 872, 486, 150, -0.3, { cabin: true, mast: 'up', crew: 4, fs: 19 }, rng);
  boat(ctx, 1570, 140, 110, 0.5, { cabin: false, mast: 'up', crew: 3, fs: 14 }, rng);
  boat(ctx, 1010, 210, 96, 0.4, { cabin: true, mast: 'up', crew: 3, fs: 14 }, rng);
}

function people(ctx, rng) {
  // 桥上
  for (let i = 0; i < 30; i++) {
    const x = rng.range(BX0 + 30, BX1 - 30);
    figure(ctx, x, deckTop(x) + rng.range(14, 44), rng.range(17, 21), rng, {
      robe: rng.pick(ROBES),
      pole: rng.chance(0.25),
      arm: rng.chance(0.2),
    });
  }
  // 桥上轿子
  const sx = 1180;
  const sy = deckTop(sx) + 30;
  ctx.fillStyle = 'rgba(150,120,84,0.8)';
  ctx.fillRect(sx - 12, sy - 22, 24, 16);
  inkStroke(ctx, [[sx - 12, sy - 22], [sx + 12, sy - 22], [sx + 12, sy - 6], [sx - 12, sy - 6]], 1, 0.7, true);
  inkStroke(ctx, [[sx - 22, sy - 10], [sx + 22, sy - 10]], 1.2, 0.7);
  figure(ctx, sx - 24, sy, 18, rng, {});
  figure(ctx, sx + 24, sy, 18, rng, {});
  // 左岸街道
  for (let i = 0; i < 36; i++) {
    const t = rng.next();
    const x = 300 + 640 * t + rng.gauss() * 26;
    const y = 312 + 26 * t + rng.gauss() * 14;
    figure(ctx, x, y, rng.range(16, 20), rng, { robe: rng.pick(ROBES), pole: rng.chance(0.3), arm: rng.chance(0.15) });
  }
  // 街市
  for (let i = 0; i < 22; i++) {
    figure(ctx, rng.range(40, 860), rng.range(400, 520), rng.range(18, 23), rng, { robe: rng.pick(ROBES), pole: rng.chance(0.3) });
  }
  // 右岸道路
  for (let i = 0; i < 16; i++) {
    const t = rng.next();
    const x = 1540 + 480 * t;
    const y = 330 + 70 * t + rng.gauss() * 16;
    figure(ctx, x, y, rng.range(16, 21), rng, { robe: rng.pick(ROBES), pole: rng.chance(0.4) });
  }
  // 城外踏青
  for (let i = 0; i < 6; i++) figure(ctx, rng.range(1640, 2040), rng.range(90, 200), rng.range(12, 15), rng, { robe: rng.pick(ROBES) });
}

function aging(ctx, W, H, rng) {
  for (let i = 0; i < 26; i++) {
    const x = rng.range(0, W);
    const y = rng.range(0, H);
    const r = rng.range(8, 46);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(96,72,40,0.16)');
    g.addColorStop(1, 'rgba(96,72,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // 上下边沿略深
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(90,66,36,0.2)');
  g.addColorStop(0.08, 'rgba(90,66,36,0)');
  g.addColorStop(0.92, 'rgba(90,66,36,0)');
  g.addColorStop(1, 'rgba(90,66,36,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function paintPainting(ctx, W, H) {
  const rng = new RNG(4242);
  silkGround(ctx, W, H, rng);
  hills(ctx, rng);
  river(ctx, W, H, rng);
  banks(ctx, W, H);
  city(ctx, rng);
  country(ctx, rng);
  bridge(ctx, rng);
  boats(ctx, rng);
  people(ctx, rng);
  aging(ctx, W, H, rng);
}

// ---------------------------------------------------------------- 裱件（隔水 / 天头 / 包首）
function paintMount(ctx, W, H) {
  const S = W / L_MOUNT; // 像素 / 米
  const m = W_SCROLL;
  ctx.save();
  ctx.scale(S, S);
  const rng = new RNG(909);
  const x1 = 0.04; // 隔水右缘
  const x2 = 0.17; // 天头右缘（包首起点）
  // 天头：青灰绢
  ctx.fillStyle = '#6c7a72';
  ctx.fillRect(0, 0, L_MOUNT, m);
  // 细密菱格纹
  ctx.strokeStyle = 'rgba(190,204,190,0.22)';
  ctx.lineWidth = 0.0005;
  for (let i = -20; i < 60; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 0.008, 0);
    ctx.lineTo(i * 0.008 + m, m);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i * 0.008 + m, 0);
    ctx.lineTo(i * 0.008, m);
    ctx.stroke();
  }
  // 隔水：牙黄绫
  ctx.fillStyle = '#a89a72';
  ctx.fillRect(0, 0, x1, m);
  ctx.strokeStyle = 'rgba(140,120,80,0.3)';
  ctx.lineWidth = 0.0004;
  for (let y = 0; y < m; y += 0.004) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
  }
  // 隔水上的鉴藏印（示意）
  const seal = (cx, cy, s) => {
    ctx.fillStyle = 'rgba(168,44,34,0.82)';
    ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    ctx.strokeStyle = 'rgba(226,214,186,0.75)';
    ctx.lineWidth = s * 0.08;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.32, cy - s * 0.28 + i * s * 0.28);
      ctx.lineTo(cx + s * 0.32, cy - s * 0.28 + i * s * 0.28);
      ctx.stroke();
    }
  };
  seal(0.02, 0.05, 0.014);
  seal(0.02, 0.2, 0.014);
  // 牙色纸隔条
  ctx.fillStyle = '#e2d6b8';
  for (const x of [x1 - 0.001, x2 - 0.001]) ctx.fillRect(x, 0, 0.002, m);
  // 包首：藏蓝锦缎，团花
  ctx.fillStyle = '#26365c';
  ctx.fillRect(x2, 0, L_MOUNT - x2, m);
  const gold = 'rgba(206,170,92,0.9)';
  const roundel = (cx, cy, r) => {
    ctx.strokeStyle = gold;
    ctx.lineWidth = 0.0007;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * r * 0.4, cy + Math.sin(a) * r * 0.4, r * 0.26, r * 0.13, a, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
  };
  const R = 0.0135;
  for (let j = 0; j < 9; j++) {
    for (let i = 0; i < 6; i++) {
      const cx = x2 + 0.02 + i * 0.034 + (j % 2 ? 0.017 : 0);
      const cy = -0.01 + j * 0.034;
      if (cx > x2 + 0.008 && cx < L_MOUNT + 0.01) roundel(cx, cy, R);
    }
  }
  // 云纹填充
  ctx.strokeStyle = 'rgba(206,170,92,0.55)';
  ctx.lineWidth = 0.0005;
  for (let j = 0; j < 26; j++) {
    for (let i = 0; i < 10; i++) {
      const cx = x2 + 0.006 + i * 0.017 + (j % 2 ? 0.0085 : 0);
      const cy = j * 0.0098;
      if (cx > L_MOUNT) continue;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.0022, Math.PI * 0.2, Math.PI * 1.7);
      ctx.stroke();
    }
  }
  // 织物色差
  for (let i = 0; i < 40; i++) {
    const x = rng.range(0, L_MOUNT);
    const y = rng.range(0, m);
    const r = rng.range(0.01, 0.05);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,0.035)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.restore();
}

// 卷筒外表面（画心正面，卷尾卷入）
function paintRollSide(ctx, W, H) {
  const rng = new RNG(5150);
  silkGround(ctx, W, H, rng, '#8f774d');
  ctx.fillStyle = 'rgba(96,126,130,0.5)';
  ctx.fillRect(0, H * 0.36, W, H * 0.2);
  for (let i = 0; i < 40; i++) {
    const x = rng.range(0, W);
    const y = rng.range(H * 0.38, H * 0.54);
    ctx.strokeStyle = `rgba(50,60,62,${rng.range(0.12, 0.28)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(10, 30), y + rng.range(-1.5, 1.5));
    ctx.stroke();
  }
  inkStroke(ctx, [[0, H * 0.36], [W, H * 0.36]], 1.2, 0.5);
  inkStroke(ctx, [[0, H * 0.56], [W, H * 0.56]], 1.2, 0.5);
  for (let i = 0; i < 4; i++) {
    const x = rng.range(20, W - 20);
    house(ctx, x, H * 0.26, 26, 12, 9, rng);
    house(ctx, x + 8, H * 0.84, 30, 14, 10, rng);
  }
  for (let i = 0; i < 12; i++) figure(ctx, rng.range(10, W - 10), rng.range(H * 0.62, H * 0.8), 12, rng, { robe: rng.pick(ROBES) });
}

// 卷筒端面（纸层螺旋）
function paintSpiral(ctx, S) {
  ctx.fillStyle = '#c9b48c';
  ctx.fillRect(0, 0, S, S);
  const c = S / 2;
  ctx.strokeStyle = 'rgba(88,68,42,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let t = 0; t <= 1.0001; t += 0.002) {
    const a = t * Math.PI * 2 * 11;
    const r = t * c * 0.96;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    if (t === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(60,40,24,0.9)');
  g.addColorStop(0.2, 'rgba(60,40,24,0.85)');
  g.addColorStop(0.24, 'rgba(60,40,24,0)');
  g.addColorStop(1, 'rgba(60,40,24,0.12)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
}

function weaveNormal() {
  const S = 64;
  const hf = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      hf[y * S + x] = 0.5 + 0.25 * Math.sin((x / S) * Math.PI * 2 * 8) * Math.sin((y / S) * Math.PI * 2 * 8) + 0.2 * Math.sin((x / S) * Math.PI * 2 * 16);
    }
  }
  const t = canvasTexture(heightToNormalCanvas(hf, S, S, 2.2));
  t.repeat.set(90, 50);
  return t;
}

function textures() {
  return cached('scroll.tex', () => {
    const master = makeCanvas(PW, PH);
    paintPainting(master.getContext('2d'), PW, PH);
    const half = (sx) => {
      const c = makeCanvas(PW / 2, PH);
      c.getContext('2d').drawImage(master, sx, 0, PW / 2, PH, 0, 0, PW / 2, PH);
      return canvasTexture(c, { srgb: true, repeat: false, aniso: 16 });
    };
    const paintA = half(PW / 2); // 画心右半（近卷首）
    const paintB = half(0); // 画心左半（近卷尾）
    const mc = makeCanvas(1024, Math.round((1024 * W_SCROLL) / L_MOUNT));
    paintMount(mc.getContext('2d'), mc.width, mc.height);
    const mount = canvasTexture(mc, { srgb: true, repeat: false, aniso: 16 });
    const rc = makeCanvas(512, 256);
    paintRollSide(rc.getContext('2d'), 512, 256);
    const rollSide = canvasTexture(rc, { srgb: true, aniso: 8 });
    const sc = makeCanvas(128, 128);
    paintSpiral(sc.getContext('2d'), 128);
    const spiral = canvasTexture(sc, { srgb: true, repeat: false, aniso: 4 });
    const weave = weaveNormal();
    return { paintA, paintB, mount, rollSide, spiral, weave };
  });
}

function materials() {
  return cached('scroll.mat', () => {
    const T = textures();
    const silk = (map, sheenColor) =>
      new THREE.MeshPhysicalMaterial({
        map,
        normalMap: T.weave,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughness: 0.8,
        metalness: 0,
        sheen: 0.22,
        sheenRoughness: 0.55,
        sheenColor: new THREE.Color(sheenColor),
      });
    const back = pixelCanvas(64, 64, (x, y, o) => {
      const k = 0.9 + 0.1 * ((x * 7 + y * 13) % 5) / 5;
      o[0] = 196 * k;
      o[1] = 180 * k;
      o[2] = 148 * k;
      o[3] = 255;
    });
    return {
      paintA: silk(T.paintA, 0xd9cba8),
      paintB: silk(T.paintB, 0xd9cba8),
      mount: silk(T.mount, 0xb9c4c0),
      rollSide: silk(T.rollSide, 0xd9cba8),
      rollCap: new THREE.MeshStandardMaterial({ map: T.spiral, roughness: 0.85, metalness: 0 }),
      back: new THREE.MeshStandardMaterial({ map: canvasTexture(back, { srgb: true }), roughness: 0.9, metalness: 0 }),
      jade: new THREE.MeshPhysicalMaterial({
        color: 0xe4ecdf,
        roughness: 0.18,
        metalness: 0,
        clearcoat: 0.5,
        clearcoatRoughness: 0.2,
        sheen: 0.3,
        sheenColor: new THREE.Color(0xffffff),
      }),
      cord: new THREE.MeshStandardMaterial({ color: 0x7a2420, roughness: 0.85, metalness: 0 }),
    };
  });
}

// 平铺的纸段：x0→x1，u 沿 x 递增，v=1 在 -Z（画面上缘）
function strip(x0, x1, yOff, flip) {
  const nx = Math.max(2, Math.round((x1 - x0) / 0.02));
  const nz = 6;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = x0 + (x1 - x0) * (i / nx);
    for (let j = 0; j <= nz; j++) {
      const z = -W_SCROLL / 2 + W_SCROLL * (j / nz);
      pos.push(x, paperY(x, z) + yOff, z);
      uv.push((x - x0) / (x1 - x0), 1 - j / nz);
    }
  }
  const row = nz + 1;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const a = i * row + j;
      const b = a + row;
      const c = a + 1;
      const d = b + 1;
      if (flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 玉轴头（沿 +Y 建模，再转到 ±Z）
function knob(scale) {
  const p = [
    [0.0055, 0],
    [0.0055, 0.004],
    [0.0072, 0.0062],
    [0.0102, 0.009],
    [0.0114, 0.012],
    [0.0108, 0.015],
    [0.0084, 0.018],
    [0.0048, 0.0196],
    [0.0, 0.02],
  ].map(([r, y]) => [r * scale, y * scale]);
  return latheArc(p, 20);
}

export function buildScroll() {
  const Mt = materials();
  const g = new THREE.Group();
  g.name = 'relic:scroll';

  // ---- 平铺段：画心两半 + 裱件 ----
  const half = L_PAINT / 2;
  const segs = [
    [X_PAINT1, X_PAINT1 + half, Mt.paintB],
    [X_PAINT1 + half, X_PAINT0, Mt.paintA],
    [X_PAINT0, X_HEAD, Mt.mount],
  ];
  for (const [x0, x1, mat] of segs) {
    g.add(mesh(strip(x0, x1, 0, false), mat));
    g.add(mesh(strip(x0, x1, -0.0003, true), Mt.back, false, false));
  }

  // ---- 卷尾卷筒 ----
  const roll = new THREE.CylinderGeometry(R_ROLL, R_ROLL, W_SCROLL, 44, 1, false);
  roll.rotateX(Math.PI / 2);
  roll.translate(X_ROLL, R_ROLL, 0);
  g.add(mesh(roll, [Mt.rollSide, Mt.rollCap, Mt.rollCap]));
  // 纸边
  const edge = new THREE.BoxGeometry(0.0008, 0.0006, W_SCROLL);
  edge.translate(X_ROLL + Math.cos(2.2) * (R_ROLL + 0.0002), R_ROLL + Math.sin(2.2) * (R_ROLL + 0.0002), 0);
  g.add(mesh(edge, Mt.back, false, false));

  // ---- 卷尾轴杆与玉轴头 ----
  const rodR = 0.0068;
  const rod = cyl(rodR, rodR, W_SCROLL + 0.026, 14);
  rod.rotateX(Math.PI / 2);
  rod.translate(X_ROLL, R_ROLL, 0);
  g.add(mesh(rod, woodMaterial()));
  for (const s of [1, -1]) {
    const k = knob(1.25);
    k.rotateX((s * Math.PI) / 2);
    k.translate(X_ROLL, R_ROLL, s * (W_SCROLL / 2 + 0.011));
    g.add(mesh(k, Mt.jade));
  }

  // ---- 卷首天杆与小玉轴头 ----
  const hr = 0.004;
  const hy = 0.0053; // 轴头着地，杆身略悬
  const hrod = cyl(hr, hr, W_SCROLL + 0.014, 12);
  hrod.rotateX(Math.PI / 2);
  hrod.translate(X_HEAD, hy, 0);
  g.add(mesh(hrod, woodMaterial()));
  for (const s of [1, -1]) {
    const k = knob(0.46);
    k.rotateX((s * Math.PI) / 2);
    k.translate(X_HEAD, hy, s * (W_SCROLL / 2 + 0.006));
    g.add(mesh(k, Mt.jade));
  }

  // ---- 包首上的玉别子与丝绦 ----
  const clasp = rbox(0.078, 0.0036, 0.011, 0.0014);
  clasp.rotateY(0.32);
  clasp.translate(X_HEAD - 0.088, 0.0036, 0.05);
  g.add(mesh(clasp, Mt.jade));
  const cx = X_HEAD - 0.088;
  const cord = tubeMetric(
    [
      new THREE.Vector3(cx + 0.03, 0.003, 0.062),
      new THREE.Vector3(cx + 0.05, 0.0026, 0.05),
      new THREE.Vector3(X_HEAD - 0.004, 0.004, 0.03),
    ],
    [0.0011, 0.0011, 0.0011],
    6,
    0.02,
    { capEnd: true }
  );
  g.add(mesh(cord, Mt.cord));

  return g;
}
