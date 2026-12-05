// 各种釉彩大瓶（"瓷母"）—— 清乾隆，故 00154493
// 器形：洗口、长颈、长圆腹、圈足外撇，颈两侧各置一螭耳；高 86.4 / 口径 27.4 / 足径 33 厘米
// 器身自上而下十五层釉彩（层序依常见描述编排，docs/facts.md 未给出逐层顺序）：
// 珐琅彩、洋彩、仿哥釉、青花、松石绿、窑变釉、粉彩、斗彩、粉青、霁蓝描金开光粉彩、描金、仿官釉、仿汝釉、酱釉、仿哥釉
import * as THREE from 'three';
import { makeCanvas, canvasTexture, heightToNormalCanvas } from '../core/texgen.js';
import { fbm2 } from '../core/noise.js';
import { cached, mesh, clamp01, TAU, crackleSet, roundRect, pathTube, limb, ball } from './kit.js';

const H = 0.864;
const Y_MAIN0 = 0.23;
const Y_MAIN1 = 0.38;
const SEG = 96;

// 外轮廓控制点 [半径, 高度]（米）：足径 33、口径 27.4、通高 86.4
const PROFILE = [
  [0.165, 0.0],
  [0.158, 0.014],
  [0.151, 0.032],
  [0.151, 0.046],
  [0.146, 0.052],
  [0.16, 0.075],
  [0.186, 0.115],
  [0.208, 0.165],
  [0.226, 0.225],
  [0.236, 0.285],
  [0.238, 0.33],
  [0.232, 0.38],
  [0.216, 0.44],
  [0.192, 0.495],
  [0.162, 0.545],
  [0.13, 0.58],
  [0.106, 0.606],
  [0.09, 0.632],
  [0.081, 0.665],
  [0.078, 0.705],
  [0.078, 0.745],
  [0.082, 0.78],
  [0.092, 0.8],
  [0.108, 0.818],
  [0.124, 0.838],
  [0.134, 0.856],
  [0.137, 0.861],
  [0.1355, 0.864],
];

// 十五层釉彩带 [y0, y1, 键]
const BANDS = [
  [0.0, 0.055, 'ge'],
  [0.055, 0.095, 'jiang'],
  [0.095, 0.14, 'ru'],
  [0.14, 0.185, 'guan'],
  [0.185, 0.23, 'gold'],
  [0.23, 0.38, 'main'],
  [0.38, 0.435, 'fenqing'],
  [0.435, 0.49, 'doucai'],
  [0.49, 0.545, 'fencai'],
  [0.545, 0.59, 'yaobian'],
  [0.59, 0.63, 'songshi'],
  [0.63, 0.69, 'qinghua'],
  [0.69, 0.745, 'ge2'],
  [0.745, 0.8, 'yangcai'],
  [0.8, 0.864, 'falang'],
];
const BOUNDS = BANDS.map((b) => b[0]).slice(1);

function makeRadiusFn(pts) {
  const n = pts.length;
  const ys = pts.map((p) => p[1]);
  const rs = pts.map((p) => p[0]);
  const m = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) m[i] = (rs[1] - rs[0]) / (ys[1] - ys[0]);
    else if (i === n - 1) m[i] = (rs[n - 1] - rs[n - 2]) / (ys[n - 1] - ys[n - 2]);
    else m[i] = (rs[i + 1] - rs[i - 1]) / (ys[i + 1] - ys[i - 1]);
  }
  return (y) => {
    if (y <= ys[0]) return rs[0];
    if (y >= ys[n - 1]) return rs[n - 1];
    let i = 0;
    while (i < n - 2 && y > ys[i + 1]) i++;
    const h = ys[i + 1] - ys[i];
    const t = (y - ys[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * rs[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * rs[i + 1] + (t3 - t2) * h * m[i + 1]
    );
  };
}
const radiusAt = makeRadiusFn(PROFILE);

// 层间凸起的弦纹
function ridge(y) {
  let r = 0;
  for (const b of BOUNDS) {
    const d = (y - b) / 0.004;
    if (Math.abs(d) < 1) r = Math.max(r, 0.0016 * (1 - d * d));
  }
  return r;
}

function sectionProfile(y0, y1, n) {
  const set = new Set();
  for (let i = 0; i <= n; i++) set.add(+(y0 + ((y1 - y0) * i) / n).toFixed(5));
  for (const b of BOUNDS) {
    for (const d of [-0.004, -0.002, 0, 0.002, 0.004]) {
      const y = b + d;
      if (y > y0 + 1e-6 && y < y1 - 1e-6) set.add(+y.toFixed(5));
    }
  }
  const ys = [...set].sort((a, b) => a - b);
  return ys.map((y) => [radiusAt(y) + ridge(y), y]);
}

function latheSection(profile, segs, phiStart, phiLen, y0, y1) {
  const g = new THREE.LatheGeometry(
    profile.map((p) => new THREE.Vector2(p[0], p[1])),
    segs,
    phiStart,
    phiLen
  );
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setY(i, (pos.getY(i) - y0) / (y1 - y0));
  uv.needsUpdate = true;
  return g;
}

// ---------- 画笔：同一路径同时画到 颜色 / arm（粗糙度·金属度）/ 清漆 三张画布 ----------
function layers(w, h) {
  const mk = () => {
    const c = makeCanvas(w, h);
    return { c, ctx: c.getContext('2d') };
  };
  return { w, h, col: mk(), arm: mk(), cc: mk(), hgt: mk() };
}

function penOf(L) {
  const col = L.col.ctx;
  const arm = L.arm.ctx;
  const cc = L.cc.ctx;
  const hgt = L.hgt.ctx;
  const all = [col, arm, cc, hgt];
  const style = (c, color, o = {}) => {
    if (c === col) return color;
    if (c === arm) return `rgb(255,${Math.round((o.rough ?? 0.2) * 255)},${Math.round((o.metal ?? 0) * 255)})`;
    if (c === cc) return `rgb(${Math.round((o.coat ?? 1) * 255)},0,0)`;
    return o.hgt === undefined ? '#fff' : `rgb(${Math.round(o.hgt * 255)},${Math.round(o.hgt * 255)},${Math.round(o.hgt * 255)})`;
  };
  const each = (fn) => all.forEach(fn);
  const P = {
    col,
    arm,
    cc,
    hgt,
    fill(path, color, o) {
      each((c) => {
        c.fillStyle = style(c, color, o);
        c.beginPath();
        path(c);
        c.fill();
      });
      return P;
    },
    stroke(path, color, w, o) {
      each((c) => {
        c.strokeStyle = style(c, color, o);
        c.lineWidth = w;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.beginPath();
        path(c);
        c.stroke();
      });
      return P;
    },
    rect(x, y, w, h, color, o) {
      return P.fill((c) => c.rect(x, y, w, h), color, o);
    },
    // 局部坐标（厘米）：x∈[0,周长]，y∈[0,带高]
    band(rowTop, rowBot, circ, hCm, fn) {
      each((c) => {
        c.save();
        c.beginPath();
        c.rect(0, rowTop, L.w, rowBot - rowTop);
        c.clip();
        c.translate(0, rowTop);
        c.scale(L.w / circ, (rowBot - rowTop) / hCm);
      });
      fn(circ, hCm);
      each((c) => c.restore());
    },
  };
  return P;
}

// ---------- 纹样 ----------
const GOLD = '#c9a03a';
const GOLDO = { rough: 0.32, metal: 1, coat: 0.25 };

function flower(P, x, y, r, petals, center, o) {
  const n = petals.length;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    P.fill((c) => c.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.32, a, 0, TAU), petals[i], o);
  }
  P.fill((c) => c.arc(x, y, r * 0.28, 0, TAU), center, o);
}

function leafShape(P, x, y, len, ang, color, o) {
  P.fill((c) => c.ellipse(x, y, len, len * 0.34, ang, 0, TAU), color, o);
}

// 缠枝花卉：沿周长重复 n 次
function scroll(P, circ, h, n, { vine, leaf, petals, center, r, amp, o, lw }) {
  const seg = circ / n;
  const amp2 = amp ?? h * 0.3;
  P.stroke(
    (c) => {
      for (let i = 0; i <= 90; i++) {
        const x = (i / 90) * circ;
        const y = h / 2 + amp2 * Math.sin((x / seg - 0.5) * TAU);
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
    },
    vine,
    lw ?? h * 0.05,
    o
  );
  for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * seg;
    const cy = h / 2;
    const pr = r ?? h * 0.26;
    flower(P, cx, cy, pr, petals[i % petals.length], center, o);
    for (const s of [-1, 1]) {
      const lx = cx + s * seg * 0.25;
      const ly = h / 2 + s * amp2;
      leafShape(P, lx - s * seg * 0.06, ly - s * amp2 * 0.35, seg * 0.11, s * 0.9, leaf, o);
      leafShape(P, lx + s * seg * 0.07, ly - s * amp2 * 0.5, seg * 0.09, -s * 0.7, leaf, o);
    }
  }
}

// 回纹带
function meander(P, x0, x1, y, h, unit, color, lw, o) {
  P.stroke(
    (c) => {
      for (let x = x0; x < x1 - 1e-6; x += unit) {
        c.moveTo(x, y + h);
        c.lineTo(x, y);
        c.lineTo(x + unit * 0.82, y);
        c.lineTo(x + unit * 0.82, y + h * 0.72);
        c.lineTo(x + unit * 0.26, y + h * 0.72);
        c.lineTo(x + unit * 0.26, y + h * 0.36);
        c.lineTo(x + unit * 0.56, y + h * 0.36);
      }
    },
    color,
    lw,
    o
  );
}

function crackleFill(P, circ, h, tile, alpha = 0.85) {
  const cs = crackleSet(4, 5, 0.05);
  const pat = (ctx) => {
    const p = ctx.createPattern(cs.canvas, 'repeat');
    p.setTransform(new DOMMatrix().scale(tile / cs.canvas.width, tile / cs.canvas.height));
    return p;
  };
  P.col.save();
  P.col.globalAlpha = alpha;
  P.col.fillStyle = pat(P.col);
  P.col.fillRect(0, 0, circ, h);
  P.col.restore();
  // 高度场：裂纹处下凹
  P.hgt.save();
  const p2 = P.hgt.createPattern(cs.canvas, 'repeat');
  p2.setTransform(new DOMMatrix().scale(tile / cs.canvas.width, tile / cs.canvas.height));
  P.hgt.fillStyle = p2;
  P.hgt.globalCompositeOperation = 'multiply';
  P.hgt.fillRect(0, 0, circ, h);
  P.hgt.restore();
}

const PAINT = {
  // 1 珐琅彩（洗口）：白地缠枝花，胭脂红 / 蓝 / 黄
  falang(P, circ, h) {
    P.rect(0, 0, circ, h, '#f5f1e8', { rough: 0.22, coat: 0.7 });
    const n = Math.round(circ / 5.6);
    scroll(P, circ, h, n, {
      vine: '#3f8a52',
      leaf: '#4f9a5c',
      petals: [
        ['#d2457c', '#e88aa8', '#d2457c', '#e88aa8', '#f0b8c8'],
        ['#2c5aa6', '#5f8fd0', '#2c5aa6', '#5f8fd0', '#a8c4ea'],
        ['#e0a422', '#f0cc60', '#e0a422', '#f0cc60', '#f6e2a0'],
      ],
      center: '#e8c040',
      r: h * 0.27,
      amp: h * 0.26,
      o: { rough: 0.22, coat: 0.7 },
    });
    P.rect(0, 0, circ, h * 0.06, GOLD, GOLDO);
    P.rect(0, h * 0.94, circ, h * 0.06, GOLD, GOLDO);
  },
  // 2 洋彩：淡黄地粉彩缠枝
  yangcai(P, circ, h) {
    P.rect(0, 0, circ, h, '#f3e4b4', { rough: 0.24, coat: 0.7 });
    const n = Math.round(circ / 5.2);
    scroll(P, circ, h, n, {
      vine: '#4a8a4a',
      leaf: '#5fa05a',
      petals: [
        ['#d8487a', '#ee9cb6', '#d8487a', '#ee9cb6', '#f6c8d6'],
        ['#3a78b8', '#7fb0dc', '#3a78b8', '#7fb0dc', '#b8d4ee'],
      ],
      center: '#f0d060',
      r: h * 0.28,
      amp: h * 0.28,
      o: { rough: 0.24, coat: 0.7 },
    });
  },
  // 3 / 15 仿哥釉：米灰地，金丝铁线开片
  ge(P, circ, h) {
    P.rect(0, 0, circ, h, '#c2b9a3', { rough: 0.42, coat: 0.35 });
    const tile = circ / Math.round(circ / 5.2);
    crackleFill(P, circ, h, tile, 0.9);
  },
  ge2(P, circ, h) {
    PAINT.ge(P, circ, h);
  },
  // 4 青花：缠枝莲
  qinghua(P, circ, h) {
    P.rect(0, 0, circ, h, '#f1f3ef', { rough: 0.14, coat: 1 });
    const n = Math.round(circ / 5.6);
    const B = '#1d3d8c';
    scroll(P, circ, h, n, {
      vine: B,
      leaf: '#2c4f9e',
      petals: [
        [B, '#3f63b0', B, '#3f63b0', '#7f9ad2'],
        [B, '#2c4f9e', B, '#2c4f9e', '#6f8ac8'],
      ],
      center: '#1d3d8c',
      r: h * 0.3,
      amp: h * 0.28,
      o: { rough: 0.14, coat: 1 },
    });
    P.rect(0, 0, circ, h * 0.07, B, { rough: 0.14 });
    P.rect(0, h * 0.93, circ, h * 0.07, B, { rough: 0.14 });
  },
  // 5 松石绿：回纹边
  songshi(P, circ, h) {
    P.rect(0, 0, circ, h, '#57b9a9', { rough: 0.18, coat: 1 });
    const u = circ / Math.round(circ / 2.6);
    meander(P, 0, circ, h * 0.12, h * 0.26, u, '#2b8276', h * 0.05, { rough: 0.2 });
    meander(P, 0, circ, h * 0.62, h * 0.26, u, '#2b8276', h * 0.05, { rough: 0.2 });
    P.rect(0, h * 0.46, circ, h * 0.08, GOLD, GOLDO);
  },
  // 6 窑变釉：紫红与蓝的流釉（像素噪声）
  yaobian(P, circ, h, L, rowTop, rowBot) {
    P.rect(0, 0, circ, h, '#5b2040', { rough: 0.14, coat: 1 });
    const w = L.w;
    const ph = Math.max(1, Math.round(rowBot - rowTop));
    const y0 = Math.round(rowTop);
    const img = P.col.getImageData(0, y0, w, ph);
    const d = img.data;
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const v = y / ph;
        const a = fbm2(u * 30, v * 2.2, 4, 91, [30, 4]);
        const b = fbm2(u * 90 + 7, v * 5, 3, 92, [90, 8]);
        const t = clamp01((a - 0.35) * 2.4);
        const s = clamp01((b - 0.45) * 3);
        const i = (y * w + x) * 4;
        // 紫红 → 蓝紫 → 暗蓝
        let r = 122 - 78 * t;
        let g = 34 + 26 * t;
        let bl = 76 + 86 * t;
        r = r * (1 - s * 0.55) + 30 * s * 0.55;
        g = g * (1 - s * 0.55) + 42 * s * 0.55;
        bl = bl * (1 - s * 0.55) + 96 * s * 0.55;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = bl;
      }
    }
    P.col.putImageData(img, 0, y0);
  },
  // 7 粉彩：白地粉彩缠枝
  fencai(P, circ, h) {
    P.rect(0, 0, circ, h, '#f4f0e6', { rough: 0.25, coat: 0.7 });
    const n = Math.round(circ / 6.2);
    scroll(P, circ, h, n, {
      vine: '#5a9a5a',
      leaf: '#6aa868',
      petals: [
        ['#e07aa0', '#f2aec6', '#e07aa0', '#f2aec6', '#f8d4e0'],
        ['#e3b23c', '#f2d478', '#e3b23c', '#f2d478', '#f8e8b8'],
        ['#4f9a5a', '#8cc490', '#4f9a5a', '#8cc490', '#c4e2c8'],
      ],
      center: '#e8c040',
      r: h * 0.27,
      amp: h * 0.27,
      o: { rough: 0.25, coat: 0.7 },
    });
  },
  // 8 斗彩：青花勾边、釉上填彩
  doucai(P, circ, h) {
    P.rect(0, 0, circ, h, '#f3f4f0', { rough: 0.16, coat: 1 });
    const n = Math.round(circ / 6.4);
    const B = '#22459a';
    const o = { rough: 0.16, coat: 1 };
    const seg = circ / n;
    const amp = h * 0.28;
    P.stroke(
      (c) => {
        for (let i = 0; i <= 90; i++) {
          const x = (i / 90) * circ;
          const y = h / 2 + amp * Math.sin((x / seg - 0.5) * TAU);
          if (i) c.lineTo(x, y);
          else c.moveTo(x, y);
        }
      },
      B,
      h * 0.055,
      o
    );
    for (let i = 0; i < n; i++) {
      const cx = (i + 0.5) * seg;
      const cy = h / 2;
      const pr = h * 0.3;
      const fillc = i % 2 ? '#c8402f' : '#e0b030';
      // 先画青花轮廓（略大），再填彩
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        const px = cx + Math.cos(a) * pr * 0.55;
        const py = cy + Math.sin(a) * pr * 0.55;
        P.col.fillStyle = B;
        P.col.beginPath();
        P.col.ellipse(px, py, pr * 0.56, pr * 0.37, a, 0, TAU);
        P.col.fill();
        P.fill((c) => c.ellipse(px, py, pr * 0.44, pr * 0.27, a, 0, TAU), fillc, o);
      }
      P.fill((c) => c.arc(cx, cy, pr * 0.26, 0, TAU), B, o);
      for (const s of [-1, 1]) {
        const lx = cx + s * seg * 0.25;
        const ly = h / 2 + s * amp;
        P.col.fillStyle = B;
        P.col.beginPath();
        P.col.ellipse(lx - s * seg * 0.06, ly - s * amp * 0.35, seg * 0.125, seg * 0.05, s * 0.9, 0, TAU);
        P.col.fill();
        P.fill((c) => c.ellipse(lx - s * seg * 0.06, ly - s * amp * 0.35, seg * 0.1, seg * 0.034, s * 0.9, 0, TAU), '#3f8f55', o);
      }
    }
  },
  // 9 粉青：蕉叶纹
  fenqing(P, circ, h) {
    P.rect(0, 0, circ, h, '#a9cbbd', { rough: 0.2, coat: 1 });
    const n = Math.round(circ / 6.6);
    const w = circ / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w;
      const leaf = (c, k) => {
        c.moveTo(x - (w * 0.4) / k, h * 0.96);
        c.quadraticCurveTo(x - (w * 0.42) / k, h * 0.4, x, h * 0.08);
        c.quadraticCurveTo(x + (w * 0.42) / k, h * 0.4, x + (w * 0.4) / k, h * 0.96);
        c.closePath();
      };
      P.fill((c) => leaf(c, 1), '#8fbca9', { rough: 0.2, coat: 1 });
      P.stroke((c) => leaf(c, 1), '#6fa592', h * 0.03, { rough: 0.22 });
      P.stroke(
        (c) => {
          c.moveTo(x, h * 0.12);
          c.lineTo(x, h * 0.94);
        },
        '#6fa592',
        h * 0.03,
        { rough: 0.22 }
      );
    }
  },
  // 11 描金：金星地回纹
  gold(P, circ, h) {
    P.rect(0, 0, circ, h, '#c39a36', { rough: 0.3, metal: 1, coat: 0.2 });
    const u = circ / Math.round(circ / 2.8);
    meander(P, 0, circ, h * 0.2, h * 0.6, u, '#6e5218', h * 0.07, { rough: 0.38, metal: 0.9, coat: 0.2 });
    P.rect(0, 0, circ, h * 0.08, '#1b2f78', { rough: 0.14 });
    P.rect(0, h * 0.92, circ, h * 0.08, '#1b2f78', { rough: 0.14 });
  },
  // 12 仿官釉：粉青灰地细开片
  guan(P, circ, h) {
    P.rect(0, 0, circ, h, '#b8c7c1', { rough: 0.34, coat: 0.4 });
    const tile = circ / Math.round(circ / 4.4);
    crackleFill(P, circ, h, tile, 0.7);
  },
  // 13 仿汝釉：天青地细开片
  ru(P, circ, h) {
    P.rect(0, 0, circ, h, '#a9c5cc', { rough: 0.3, coat: 0.45 });
    const tile = circ / Math.round(circ / 3.6);
    crackleFill(P, circ, h, tile, 0.55);
  },
  // 14 酱釉
  jiang(P, circ, h) {
    P.rect(0, 0, circ, h, '#5e3721', { rough: 0.2, coat: 1 });
  },
};

// ---------- 腹部主带：霁蓝描金开光粉彩，十二开光 ----------
const PIC = { rough: 0.28, coat: 0.85 };

function sun(P, x, y, r, color) {
  P.fill((c) => c.arc(x, y, r, 0, TAU), color, PIC);
}
function cloud(P, x, y, s, color) {
  P.fill((c) => {
    c.arc(x, y, s * 0.5, 0, TAU);
    c.arc(x + s * 0.55, y - s * 0.12, s * 0.42, 0, TAU);
    c.arc(x - s * 0.55, y - s * 0.1, s * 0.38, 0, TAU);
    c.rect(x - s * 0.9, y, s * 1.8, s * 0.3);
  }, color, PIC);
}
function sheep(P, x, y, s, dir) {
  // 身体
  P.fill((c) => c.ellipse(x, y, s * 0.62, s * 0.4, 0, 0, TAU), '#fbfaf4', PIC);
  // 腿
  P.stroke(
    (c) => {
      for (const dx of [-0.38, -0.14, 0.16, 0.4]) {
        c.moveTo(x + dx * s, y + s * 0.25);
        c.lineTo(x + dx * s, y + s * 0.62);
      }
    },
    '#e8e2d2',
    s * 0.1,
    PIC
  );
  // 头
  const hx = x + dir * s * 0.62;
  const hy = y - s * 0.32;
  P.fill((c) => c.ellipse(hx, hy, s * 0.24, s * 0.2, dir * 0.3, 0, TAU), '#fbfaf4', PIC);
  // 角
  P.stroke(
    (c) => {
      c.arc(hx - dir * s * 0.1, hy - s * 0.12, s * 0.16, dir > 0 ? Math.PI * 0.6 : Math.PI * 0.2, dir > 0 ? Math.PI * 1.6 : Math.PI * 0.4);
    },
    '#b08a52',
    s * 0.07,
    PIC
  );
}
function fish(P, x, y, s, dir, color) {
  P.fill((c) => {
    c.ellipse(x, y, s * 0.62, s * 0.3, 0, 0, TAU);
  }, color, PIC);
  P.fill((c) => {
    c.moveTo(x - dir * s * 0.55, y);
    c.lineTo(x - dir * s * 1.0, y - s * 0.32);
    c.lineTo(x - dir * s * 0.85, y);
    c.lineTo(x - dir * s * 1.0, y + s * 0.32);
    c.closePath();
  }, color, PIC);
  P.fill((c) => c.arc(x + dir * s * 0.36, y - s * 0.08, s * 0.05, 0, TAU), '#2a2a2a', PIC);
}

const MOTIF = {
  // 三阳开泰
  sanyang(P, w, h) {
    P.rect(0, 0, w, h, '#d6ebc8', PIC);
    P.rect(0, h * 0.58, w, h * 0.42, '#93c68c', PIC);
    sun(P, w * 0.76, h * 0.15, 0.85, '#d8402c');
    cloud(P, w * 0.26, h * 0.13, 0.95, '#ffffff');
    sheep(P, w * 0.28, h * 0.6, 2.0, 1);
    sheep(P, w * 0.7, h * 0.55, 1.75, -1);
    sheep(P, w * 0.48, h * 0.8, 2.3, 1);
  },
  // 吉庆有余
  jiqing(P, w, h) {
    P.rect(0, 0, w, h, '#cfe2ee', PIC);
    P.rect(0, h * 0.7, w, h * 0.3, '#7fb0cf', PIC);
    // 磬
    P.stroke(
      (c) => {
        c.moveTo(w * 0.5, h * 0.04);
        c.lineTo(w * 0.5, h * 0.14);
        c.moveTo(w * 0.18, h * 0.36);
        c.lineTo(w * 0.5, h * 0.14);
        c.lineTo(w * 0.82, h * 0.36);
        c.lineTo(w * 0.66, h * 0.48);
        c.lineTo(w * 0.5, h * 0.36);
        c.lineTo(w * 0.34, h * 0.48);
        c.closePath();
      },
      '#c9a03a',
      0.2,
      PIC
    );
    P.stroke(
      (c) => {
        c.moveTo(w * 0.5, h * 0.04);
        c.lineTo(w * 0.5, h * 0.14);
      },
      '#c8402f',
      0.16,
      PIC
    );
    fish(P, w * 0.34, h * 0.64, 2.3, 1, '#d8442c');
    fish(P, w * 0.66, h * 0.84, 1.9, -1, '#e07a2c');
    cloud(P, w * 0.2, h * 0.52, 0.75, '#ffffff');
    cloud(P, w * 0.82, h * 0.44, 0.65, '#ffffff');
  },
  // 丹凤朝阳
  danfeng(P, w, h) {
    P.rect(0, 0, w, h, '#f5e6b8', PIC);
    sun(P, w * 0.22, h * 0.14, 0.9, '#d8402c');
    cloud(P, w * 0.76, h * 0.12, 0.85, '#ffffff');
    // 凤
    const k = 1.45;
    const bx = w * 0.52;
    const by = h * 0.42;
    P.fill((c) => c.ellipse(bx, by, 1.0 * k, 0.62 * k, -0.35, 0, TAU), '#e0762c', PIC);
    P.fill((c) => c.ellipse(bx + 0.75 * k, by - 0.85 * k, 0.36 * k, 0.3 * k, 0, 0, TAU), '#e0762c', PIC);
    P.fill((c) => {
      c.moveTo(bx + 1.05 * k, by - 0.9 * k);
      c.lineTo(bx + 1.5 * k, by - 0.82 * k);
      c.lineTo(bx + 1.08 * k, by - 0.7 * k);
      c.closePath();
    }, '#e0b030', PIC);
    // 尾羽
    const tail = ['#d8442c', '#e0a030', '#2f6fb0', '#3f9a5a', '#d8442c'];
    tail.forEach((col, i) => {
      P.stroke(
        (c) => {
          c.moveTo(bx - 0.7 * k, by + 0.3 * k);
          c.bezierCurveTo(
            bx - 1.5 * k,
            by + (0.9 + i * 0.3) * k,
            bx - 1.1 * k,
            by + (2.2 + i * 0.25) * k,
            bx - (2.0 - i * 0.45) * k,
            by + (2.8 + i * 0.22) * k
          );
        },
        col,
        0.3,
        PIC
      );
    });
    // 翅
    P.fill((c) => c.ellipse(bx - 0.1 * k, by - 0.1 * k, 0.85 * k, 0.36 * k, 0.5, 0, TAU), '#f0b048', PIC);
  },
  // 太平有象
  taiping(P, w, h) {
    P.rect(0, 0, w, h, '#d2e6e0', PIC);
    P.rect(0, h * 0.72, w, h * 0.28, '#8fbfa8', PIC);
    const ex = w * 0.44;
    const ey = h * 0.54;
    const k = 1.12;
    // 身
    P.fill((c) => c.ellipse(ex, ey, 1.9 * k, 1.35 * k, 0, 0, TAU), '#eef0ee', PIC);
    // 腿
    P.rect(ex - 1.5 * k, ey + 0.6 * k, 0.55 * k, 1.9 * k, '#e4e8e6', PIC);
    P.rect(ex - 0.6 * k, ey + 0.8 * k, 0.55 * k, 1.7 * k, '#eef0ee', PIC);
    P.rect(ex + 0.4 * k, ey + 0.8 * k, 0.55 * k, 1.7 * k, '#e4e8e6', PIC);
    P.rect(ex + 1.1 * k, ey + 0.6 * k, 0.55 * k, 1.9 * k, '#eef0ee', PIC);
    // 头与鼻
    P.fill((c) => c.ellipse(ex + 1.9 * k, ey - 0.5 * k, 0.85 * k, 0.8 * k, 0, 0, TAU), '#eef0ee', PIC);
    P.stroke(
      (c) => {
        c.moveTo(ex + 2.5 * k, ey - 0.3 * k);
        c.bezierCurveTo(ex + 3.1 * k, ey + 0.5 * k, ex + 2.9 * k, ey + 1.7 * k, ex + 2.3 * k, ey + 1.9 * k);
      },
      '#eef0ee',
      0.42 * k,
      PIC
    );
    P.fill((c) => c.ellipse(ex + 1.55 * k, ey - 0.55 * k, 0.5 * k, 0.62 * k, 0.3, 0, TAU), '#d8dcd8', PIC);
    P.fill((c) => c.arc(ex + 2.15 * k, ey - 0.7 * k, 0.1, 0, TAU), '#2a2a2a', PIC);
    // 背上的瓶
    P.fill((c) => c.ellipse(ex - 0.1 * k, ey - 1.75 * k, 0.5 * k, 0.62 * k, 0, 0, TAU), '#c8402f', PIC);
    P.rect(ex - 0.34 * k, ey - 2.6 * k, 0.28 * k, 0.5 * k, '#c8402f', PIC);
    P.fill((c) => c.ellipse(ex - 0.1 * k, ey - 1.2 * k, 0.85 * k, 0.22 * k, 0, 0, TAU), '#c9a03a', PIC);
  },
  // 仙山琼阁
  xianshan(P, w, h) {
    P.rect(0, 0, w, h, '#d8e8f0', PIC);
    const peak = (x, top, half, col) => {
      P.fill((c) => {
        c.moveTo(x - half, h);
        c.lineTo(x - half * 0.35, top + (h - top) * 0.45);
        c.lineTo(x, top);
        c.lineTo(x + half * 0.4, top + (h - top) * 0.5);
        c.lineTo(x + half, h);
        c.closePath();
      }, col, PIC);
    };
    peak(w * 0.3, h * 0.32, w * 0.42, '#6fa8b8');
    peak(w * 0.72, h * 0.26, w * 0.4, '#5a98a8');
    peak(w * 0.5, h * 0.46, w * 0.36, '#3f8a8a');
    // 琼阁
    P.rect(w * 0.4, h * 0.52, w * 0.2, h * 0.16, '#c8402f', PIC);
    P.fill((c) => {
      c.moveTo(w * 0.32, h * 0.53);
      c.lineTo(w * 0.5, h * 0.42);
      c.lineTo(w * 0.68, h * 0.53);
      c.closePath();
    }, '#c9a03a', PIC);
    cloud(P, w * 0.22, h * 0.16, 0.7, '#ffffff');
    cloud(P, w * 0.78, h * 0.12, 0.6, '#ffffff');
    cloud(P, w * 0.5, h * 0.8, 0.8, '#eef6f8');
  },
  // 博古九鼎
  bogu(P, w, h) {
    P.rect(0, 0, w, h, '#f2e6c4', PIC);
    P.rect(0, h * 0.8, w, h * 0.2, '#8a6a3a', PIC);
    // 鼎
    const dx = w * 0.3;
    const dy = h * 0.56;
    P.fill((c) => c.ellipse(dx, dy, 1.0, 0.8, 0, 0, TAU), '#4f8a6a', PIC);
    P.rect(dx - 0.95, dy - 0.95, 1.9, 0.3, '#4f8a6a', PIC);
    P.rect(dx - 0.85, dy - 1.5, 0.22, 0.6, '#4f8a6a', PIC);
    P.rect(dx + 0.63, dy - 1.5, 0.22, 0.6, '#4f8a6a', PIC);
    P.rect(dx - 0.75, dy + 0.5, 0.24, 1.1, '#3f7a5a', PIC);
    P.rect(dx + 0.51, dy + 0.5, 0.24, 1.1, '#3f7a5a', PIC);
    P.rect(dx - 0.12, dy + 0.6, 0.24, 1.0, '#3f7a5a', PIC);
    // 瓶
    const vx = w * 0.62;
    P.fill((c) => c.ellipse(vx, h * 0.6, 0.62, 0.85, 0, 0, TAU), '#c8402f', PIC);
    P.rect(vx - 0.2, h * 0.36, 0.4, 0.75, '#c8402f', PIC);
    P.fill((c) => c.ellipse(vx, h * 0.35, 0.38, 0.12, 0, 0, TAU), '#c9a03a', PIC);
    // 觚
    const gx = w * 0.84;
    P.fill((c) => {
      c.moveTo(gx - 0.5, h * 0.8);
      c.lineTo(gx - 0.16, h * 0.52);
      c.lineTo(gx - 0.42, h * 0.28);
      c.lineTo(gx + 0.42, h * 0.28);
      c.lineTo(gx + 0.16, h * 0.52);
      c.lineTo(gx + 0.5, h * 0.8);
      c.closePath();
    }, '#2f5fa8', PIC);
  },
  // 锦地：卍字
  wan(P, w, h) {
    P.rect(0, 0, w, h, '#b8322a', PIC);
    const u = w / 6;
    for (let j = 0; j < Math.ceil(h / u) + 1; j++) {
      for (let i = 0; i < 6; i++) {
        const x = (i + 0.5) * u;
        const y = (j + 0.5) * u;
        P.stroke(
          (c) => {
            c.moveTo(x - u * 0.3, y);
            c.lineTo(x + u * 0.3, y);
            c.moveTo(x, y - u * 0.3);
            c.lineTo(x, y + u * 0.3);
            c.moveTo(x - u * 0.3, y);
            c.lineTo(x - u * 0.3, y - u * 0.3);
            c.moveTo(x + u * 0.3, y);
            c.lineTo(x + u * 0.3, y + u * 0.3);
            c.moveTo(x, y - u * 0.3);
            c.lineTo(x + u * 0.3, y - u * 0.3);
            c.moveTo(x, y + u * 0.3);
            c.lineTo(x - u * 0.3, y + u * 0.3);
          },
          '#e0b84a',
          u * 0.08,
          PIC
        );
      }
    }
  },
  // 锦地：蝙蝠
  bianfu(P, w, h) {
    P.rect(0, 0, w, h, '#e8c84a', PIC);
    const u = w / 4;
    for (let j = 0; j < Math.ceil(h / (u * 0.8)) + 1; j++) {
      for (let i = 0; i < 4; i++) {
        const x = (i + 0.5 + (j % 2) * 0.5) * u;
        const y = (j + 0.5) * u * 0.8;
        P.fill((c) => {
          c.ellipse(x, y, u * 0.09, u * 0.14, 0, 0, TAU);
          c.moveTo(x, y - u * 0.05);
          c.quadraticCurveTo(x - u * 0.22, y - u * 0.3, x - u * 0.36, y - u * 0.02);
          c.quadraticCurveTo(x - u * 0.26, y + u * 0.02, x - u * 0.24, y + u * 0.14);
          c.quadraticCurveTo(x - u * 0.12, y + u * 0.04, x, y + u * 0.1);
          c.quadraticCurveTo(x + u * 0.12, y + u * 0.04, x + u * 0.24, y + u * 0.14);
          c.quadraticCurveTo(x + u * 0.26, y + u * 0.02, x + u * 0.36, y - u * 0.02);
          c.quadraticCurveTo(x + u * 0.22, y - u * 0.3, x, y - u * 0.05);
        }, '#c8322a', PIC);
      }
    }
  },
  // 锦地：如意
  ruyi(P, w, h) {
    P.rect(0, 0, w, h, '#2f5fa8', PIC);
    const u = w / 4;
    for (let j = 0; j < Math.ceil(h / (u * 0.75)) + 1; j++) {
      for (let i = 0; i < 4; i++) {
        const x = (i + 0.5 + (j % 2) * 0.5) * u;
        const y = (j + 0.5) * u * 0.75;
        P.fill((c) => {
          c.arc(x, y, u * 0.17, 0, TAU);
          c.arc(x - u * 0.2, y + u * 0.1, u * 0.13, 0, TAU);
          c.arc(x + u * 0.2, y + u * 0.1, u * 0.13, 0, TAU);
          c.rect(x - u * 0.05, y + u * 0.1, u * 0.1, u * 0.26);
        }, '#e0b84a', PIC);
      }
    }
  },
  // 锦地：蟠螭
  panchi(P, w, h) {
    P.rect(0, 0, w, h, '#3f8a5a', PIC);
    const u = w / 3;
    for (let j = 0; j < Math.ceil(h / (u * 0.9)) + 1; j++) {
      for (let i = 0; i < 3; i++) {
        const x = (i + 0.5 + (j % 2) * 0.5) * u;
        const y = (j + 0.5) * u * 0.9;
        P.stroke(
          (c) => {
            c.moveTo(x - u * 0.34, y + u * 0.2);
            c.bezierCurveTo(x - u * 0.1, y - u * 0.42, x + u * 0.34, y - u * 0.3, x + u * 0.24, y + u * 0.06);
            c.bezierCurveTo(x + u * 0.16, y + u * 0.32, x - u * 0.16, y + u * 0.3, x - u * 0.1, y + u * 0.06);
          },
          '#e0b84a',
          u * 0.09,
          PIC
        );
        P.fill((c) => c.arc(x - u * 0.34, y + u * 0.2, u * 0.08, 0, TAU), '#e0b84a', PIC);
      }
    }
  },
  // 锦地：灵芝
  lingzhi(P, w, h) {
    P.rect(0, 0, w, h, '#f0b8c4', PIC);
    const u = w / 4;
    for (let j = 0; j < Math.ceil(h / (u * 0.8)) + 1; j++) {
      for (let i = 0; i < 4; i++) {
        const x = (i + 0.5 + (j % 2) * 0.5) * u;
        const y = (j + 0.5) * u * 0.8;
        P.fill((c) => c.ellipse(x, y - u * 0.08, u * 0.24, u * 0.16, 0, Math.PI, TAU), '#a8422c', PIC);
        P.fill((c) => c.rect(x - u * 0.24, y - u * 0.1, u * 0.48, u * 0.1), '#a8422c', PIC);
        P.stroke(
          (c) => {
            c.moveTo(x, y);
            c.quadraticCurveTo(x + u * 0.06, y + u * 0.2, x - u * 0.04, y + u * 0.32);
          },
          '#8a3420',
          u * 0.07,
          PIC
        );
        P.fill((c) => c.ellipse(x, y - u * 0.14, u * 0.15, u * 0.06, 0, 0, TAU), '#d8806a', PIC);
      }
    }
  },
  // 锦地：花卉
  huahui(P, w, h) {
    P.rect(0, 0, w, h, '#bcd8ea', PIC);
    const u = w / 4;
    for (let j = 0; j < Math.ceil(h / (u * 0.8)) + 1; j++) {
      for (let i = 0; i < 4; i++) {
        const x = (i + 0.5 + (j % 2) * 0.5) * u;
        const y = (j + 0.5) * u * 0.8;
        leafShape(P, x - u * 0.2, y + u * 0.12, u * 0.16, 0.5, '#5a9a5a', PIC);
        leafShape(P, x + u * 0.2, y + u * 0.12, u * 0.16, -0.5, '#5a9a5a', PIC);
        flower(P, x, y, u * 0.2, ['#e07aa0', '#f2aec6', '#e07aa0', '#f2aec6', '#f8d4e0'], '#e8c040', PIC);
      }
    }
  },
};

// 十二开光：奇数位为写实图画，偶数位为锦地纹（正面居中的第 7 号开光是「三阳开泰」）
const PANELS = [
  'wan',
  'taiping',
  'bianfu',
  'xianshan',
  'ruyi',
  'bogu',
  'panchi',
  'sanyang',
  'lingzhi',
  'jiqing',
  'huahui',
  'danfeng',
];

function paintMain(L, quad) {
  const P = penOf(L);
  const W = L.w;
  const Hc = L.h;
  const rMid = radiusAt((Y_MAIN0 + Y_MAIN1) / 2);
  // 每个象限贴图只覆盖四分之一周长
  const circ = (TAU * rMid * 100) / 4;
  const hCm = (Y_MAIN1 - Y_MAIN0) * 100;
  // 霁蓝地
  P.band(0, Hc, circ, hCm, (c, h) => {
    const g = P.col.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#22398a');
    g.addColorStop(0.5, '#1a2f78');
    g.addColorStop(1, '#15286a');
    P.col.fillStyle = g;
    P.col.fillRect(0, 0, c, h);
    P.arm.fillStyle = 'rgb(255,34,0)';
    P.arm.fillRect(0, 0, c, h);
    P.cc.fillStyle = 'rgb(255,0,0)';
    P.cc.fillRect(0, 0, c, h);
    // 上下描金边
    P.rect(0, 0, c, h * 0.035, GOLD, GOLDO);
    P.rect(0, h * 0.965, c, h * 0.035, GOLD, GOLDO);
    // 开光之间的描金缠枝
    const n = 3;
    const seg = c / n;
    for (let i = 0; i < n; i++) {
      const x0 = i * seg;
      P.stroke(
        (cc2) => {
          for (let k = 0; k <= 20; k++) {
            const t = k / 20;
            const x = x0 + seg * (0.02 + t * 0.96);
            const y = h / 2 + Math.sin(t * TAU * 2) * h * 0.36;
            if (k) cc2.lineTo(x, y);
            else cc2.moveTo(x, y);
          }
        },
        GOLD,
        0.12,
        GOLDO
      );
      for (let k = 0; k < 4; k++) {
        const t = (k + 0.5) / 4;
        const x = x0 + seg * (0.02 + t * 0.96);
        const y = h / 2 + Math.sin(t * TAU * 2) * h * 0.36;
        leafShape(P, x, y, 0.34, t * TAU * 2 + 1.2, GOLD, GOLDO);
      }
    }
  });
  // 十二开光（每个象限三开光）
  const slot = W / 3;
  const pw = slot * 0.78;
  const ph = Hc * 0.84;
  for (let p = 0; p < 3; p++) {
    const idx = quad * 3 + p;
    const cx = (p + 0.5) * slot;
    const x = cx - pw / 2;
    const y = (Hc - ph) / 2;
    // 金边 + 白地
    const frame = (c, k) => roundRect(c, x - k, y - k, pw + 2 * k, ph + 2 * k, pw * 0.14);
    P.fill((c) => frame(c, 5), GOLD, GOLDO);
    P.fill((c) => frame(c, 0), '#f6f2e6', PIC);
    // 画面（厘米坐标）
    const wCm = (pw / W) * circ;
    const hCmP = (ph / Hc) * hCm;
    const all = [P.col, P.arm, P.cc, P.hgt];
    all.forEach((c) => {
      c.save();
      c.beginPath();
      c.rect(x + 6, y + 6, pw - 12, ph - 12);
      c.clip();
      c.translate(x + 6, y + 6);
      c.scale((pw - 12) / wCm, (ph - 12) / hCmP);
    });
    MOTIF[PANELS[idx]](P, wCm, hCmP);
    all.forEach((c) => c.restore());
    // 内金线
    P.stroke((c) => roundRect(c, x + 4, y + 4, pw - 8, ph - 8, pw * 0.12), GOLD, 1.6, GOLDO);
  }
}

// ---------- 贴图 ----------
function paintSection(L, y0, y1) {
  const P = penOf(L);
  const rowOf = (y) => L.h * (1 - (y - y0) / (y1 - y0));
  for (const [b0, b1, key] of BANDS) {
    if (b0 < y0 - 1e-6 || b1 > y1 + 1e-6) continue;
    const rowTop = rowOf(b1);
    const rowBot = rowOf(b0);
    const rMid = radiusAt((b0 + b1) / 2);
    const circ = TAU * rMid * 100;
    const hCm = (b1 - b0) * 100;
    P.band(rowTop, rowBot, circ, hCm, (c, h) => {
      if (key === 'yaobian') PAINT.yaobian(P, c, h, L, rowTop, rowBot);
      else PAINT[key](P, c, h);
    });
  }
}

function sectionTextures() {
  return cached('vase-tex', () => {
    const up = layers(1024, 1024);
    const lo = layers(1024, 512);
    paintSection(up, Y_MAIN1, H);
    paintSection(lo, 0, Y_MAIN0);
    const quads = [0, 1, 2, 3].map((q) => {
      const L = layers(1024, 256);
      paintMain(L, q);
      return L;
    });
    const toTex = (L) => {
      // 高度场 → 法线
      const id = L.hgt.ctx.getImageData(0, 0, L.w, L.h).data;
      const hf = new Float32Array(L.w * L.h);
      for (let i = 0; i < L.w * L.h; i++) hf[i] = id[i * 4] / 255;
      return {
        map: canvasTexture(L.col.c, { srgb: true }),
        arm: canvasTexture(L.arm.c),
        cc: canvasTexture(L.cc.c),
        normal: canvasTexture(heightToNormalCanvas(hf, L.w, L.h, 2.4)),
      };
    };
    return { up: toTex(up), lo: toTex(lo), quads: quads.map(toTex) };
  });
}

function bodyMat(key, t, o = {}) {
  return cached('vase-mat|' + key, () => {
    const m = new THREE.MeshPhysicalMaterial({
      map: t.map,
      roughnessMap: t.arm,
      metalnessMap: t.arm,
      normalMap: t.normal,
      normalScale: new THREE.Vector2(o.ns ?? 0.6, o.ns ?? 0.6),
      roughness: 1,
      metalness: 1,
      clearcoat: 1,
      clearcoatMap: t.cc,
      clearcoatRoughness: 0.06,
      envMapIntensity: o.env ?? 1.5,
    });
    return m;
  });
}

// 螭耳：沿瓶颈攀爬的螭龙
function chiHandle(side) {
  const g = [];
  const ys = [0.63, 0.648, 0.684, 0.722, 0.754, 0.776];
  const off = [0.004, 0.046, 0.074, 0.064, 0.04, 0.014];
  const pts = ys.map((y, i) => [side * (radiusAt(y) + off[i]), y, 0]);
  g.push(pathTube(pts, (t) => 0.0125 + 0.0065 * Math.sin(t * Math.PI), 10));
  // 头
  const hx = side * (radiusAt(0.778) + 0.016);
  g.push(ball([hx, 0.778, 0], 0.021, 12, 9));
  const snout = new THREE.BoxGeometry(0.03, 0.016, 0.022);
  snout.translate(hx - side * 0.018, 0.774, 0);
  g.push(snout);
  // 角（向后掠，贴瓶颈）
  for (const s of [-1, 1]) {
    g.push(limb([hx + side * 0.004, 0.786, s * 0.012], [hx + side * 0.03, 0.768, s * 0.026], 0.005, 0.002, 6));
  }
  // 足
  g.push(limb([side * (radiusAt(0.69) + 0.07), 0.69, 0.012], [side * (radiusAt(0.675) + 0.004), 0.672, 0.02], 0.008, 0.006, 6));
  g.push(limb([side * (radiusAt(0.73) + 0.055), 0.735, -0.012], [side * (radiusAt(0.72) + 0.004), 0.716, -0.02], 0.008, 0.006, 6));
  // 卷尾
  const tail = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 1.6;
    const r = 0.026 - i * 0.0016;
    tail.push([side * (radiusAt(0.63) + 0.03 + Math.cos(a) * r), 0.628 + Math.sin(a) * r, 0]);
  }
  g.push(pathTube(tail, (t) => 0.009 * (1 - t * 0.6), 8));
  return g;
}

// 几何体缓存（build 每次新建 Group，但几何体与材质复用）
function vaseGeo() {
  return cached('vase-geo', () => {
    const qp = sectionProfile(Y_MAIN0, Y_MAIN1, 18);
    const inner = [
      [0.1355, 0.864],
      [0.131, 0.86],
      [0.12, 0.848],
      [0.104, 0.83],
      [0.09, 0.812],
      [0.08, 0.795],
      [0.072, 0.765],
      [0.068, 0.72],
      [0.0, 0.715],
    ];
    // 圈足内与底（轮廓自上而下，法线朝内 / 朝下）
    const footIn = [
      [0.0, 0.042],
      [0.14, 0.04],
      [0.142, 0.006],
      [0.148, 0.0],
      [0.165, 0.0],
    ];
    return {
      up: latheSection(sectionProfile(Y_MAIN1, H, 44), SEG, Math.PI, TAU, Y_MAIN1, H),
      lo: latheSection(sectionProfile(0, Y_MAIN0, 24), SEG, Math.PI, TAU, 0, Y_MAIN0),
      quads: [0, 1, 2, 3].map((k) => latheSection(qp, SEG / 4, Math.PI * 0.75 + (k * Math.PI) / 2, Math.PI / 2, Y_MAIN0, Y_MAIN1)),
      inner: new THREE.LatheGeometry(inner.map((p) => new THREE.Vector2(p[0], p[1])), 48),
      foot: new THREE.LatheGeometry(footIn.map((p) => new THREE.Vector2(p[0], p[1])), 48),
      handles: [...chiHandle(1), ...chiHandle(-1)],
    };
  });
}

export function buildVase() {
  const T = sectionTextures();
  const G = vaseGeo();
  const g = new THREE.Group();
  g.name = 'vase';
  g.add(mesh(G.up, bodyMat('up', T.up)));
  g.add(mesh(G.lo, bodyMat('lo', T.lo)));
  for (let k = 0; k < 4; k++) g.add(mesh(G.quads[k], bodyMat('q' + k, T.quads[k], { ns: 0.4 })));
  // 瓶内与圈足内（松石绿）
  const songshi = cached('vase-songshi', () =>
    new THREE.MeshPhysicalMaterial({ color: 0x57b9a9, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 })
  );
  g.add(mesh(G.inner, songshi, false, true));
  g.add(mesh(G.foot, songshi, false, true));
  // 螭耳
  const chiMat = cached('vase-chi', () =>
    new THREE.MeshPhysicalMaterial({ color: 0x6a3c20, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 1.1 })
  );
  for (const geo of G.handles) g.add(mesh(geo, chiMat));
  return g;
}
