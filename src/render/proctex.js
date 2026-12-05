// 程序化贴图：噪声、裂纹、琉璃瓦、彩画、窗棂、匾额、树叶、光晕等
import * as THREE from 'three';
import { makeCanvas, canvasTexture, pixelCanvas, heightToNormalCanvas, hexToRgb } from '../core/texgen.js';
import { fbm2, vnoise2, hash2 } from '../core/noise.js';
import { RNG } from '../core/rng.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---------- 通用 ----------

// 着色器用的平铺噪声：R 低频、G 中频、B 高频
export function noiseTexture() {
  const S = 256;
  const c = pixelCanvas(S, S, (x, y, o) => {
    const u = x / S;
    const v = y / S;
    o[0] = clamp01((fbm2(u * 4, v * 4, 5, 11, 4) - 0.5) * 2.2 + 0.5) * 255;
    o[1] = clamp01((fbm2(u * 16, v * 16, 4, 23, 16) - 0.5) * 2.2 + 0.5) * 255;
    o[2] = fbm2(u * 64, v * 64, 3, 37, 64) * 255;
    o[3] = 255;
  });
  return canvasTexture(c, { aniso: 1 });
}

// 树叶面片用的 mipmap：颜色取平均，alpha 取 2×2 的最大值。
// 直接取平均的话，远处 alpha 会整体低于阈值，面片变稀甚至整片消失；
// 取最大值则叶丛的轮廓在中等距离上仍然保留（略变胖），不会退化成实心矩形
function leafMips(data, w, h) {
  const mips = [{ data, width: w, height: h }];
  let cw = w;
  let ch = h;
  let cur = data;
  while (cw > 1 || ch > 1) {
    const nw = Math.max(1, cw >> 1);
    const nh = Math.max(1, ch >> 1);
    const nd = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const si = (Math.min(ch - 1, y * 2 + dy) * cw + Math.min(cw - 1, x * 2 + dx)) * 4;
            r += cur[si];
            g += cur[si + 1];
            b += cur[si + 2];
            a = Math.max(a, cur[si + 3]);
          }
        }
        const di = (y * nw + x) * 4;
        nd[di] = r / 4;
        nd[di + 1] = g / 4;
        nd[di + 2] = b / 4;
        nd[di + 3] = a;
      }
    }
    mips.push({ data: nd, width: nw, height: nh });
    cur = nd;
    cw = nw;
    ch = nh;
  }
  return mips;
}

// 把带透明通道的 Canvas 转成贴图（透明像素填入平均色，避免 mipmap 出现黑边）
// fade：边缘渐隐宽度（0~1，按到边界的距离），用于树叶面片，避免露出矩形轮廓
// leafMip：按树叶方式生成 mipmap（alpha 取最大值）
export function alphaTexture(canvas, { srgb = true, aniso = 4, fade = 0, leafMip = false } = {}) {
  const w = canvas.width;
  const h = canvas.height;
  const src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (src[i * 4 + 3] > 8) {
      r += src[i * 4];
      g += src[i * 4 + 1];
      b += src[i * 4 + 2];
      n++;
    }
  }
  if (n) {
    r /= n;
    g /= n;
    b /= n;
  }
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const si = (sy * w + x) * 4;
      const di = (y * w + x) * 4;
      let a = src[si + 3];
      if (a > 8) {
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
      } else {
        out[di] = r;
        out[di + 1] = g;
        out[di + 2] = b;
      }
      if (fade > 0) {
        const u = Math.abs(((x + 0.5) / w) * 2 - 1);
        const v = Math.abs(((y + 0.5) / h) * 2 - 1);
        const k = clamp01((1 - Math.max(u, v)) / fade);
        a = Math.round(a * k * k * (3 - 2 * k));
      }
      out[di + 3] = a;
    }
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso;
  if (leafMip) {
    t.mipmaps = leafMips(out, w, h);
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  } else {
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  }
  t.needsUpdate = true;
  return t;
}

// 径向光晕
export function glowTexture(size = 128, power = 2.2) {
  const c = pixelCanvas(size, size, (x, y, o) => {
    const dx = (x + 0.5) / size - 0.5;
    const dy = (y + 0.5) / size - 0.5;
    const d = Math.sqrt(dx * dx + dy * dy) * 2;
    const v = Math.pow(clamp01(1 - d), power) * 255;
    o[0] = o[1] = o[2] = 255;
    o[3] = v;
  });
  return alphaTexture(c, { aniso: 1 });
}

// ---------- 地面裂纹 ----------

// R = 裂缝深度，G/B = 法线扰动
export function crackTexture() {
  const S = 1024;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, S, S);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fff';
  const rng = new RNG(77);
  const walk = (x, y, ang, len, w, depth) => {
    const pts = [[x, y]];
    for (let i = 0; i < len; i++) {
      ang += rng.gauss() * 0.4;
      x += Math.cos(ang) * 7;
      y += Math.sin(ang) * 7;
      pts.push([x, y]);
      if (depth < 2 && rng.chance(0.035)) {
        walk(x, y, ang + rng.sign() * rng.range(0.5, 1.2), Math.floor(len * 0.35), w * 0.7, depth + 1);
      }
    }
    let minX = 1e9;
    let maxX = -1e9;
    let minY = 1e9;
    let maxY = -1e9;
    for (const p of pts) {
      minX = Math.min(minX, p[0]);
      maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    }
    ctx.lineWidth = w;
    for (let ox = -S; ox <= S; ox += S) {
      for (let oy = -S; oy <= S; oy += S) {
        if (maxX + ox < 0 || minX + ox > S || maxY + oy < 0 || minY + oy > S) continue;
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0] + ox, p[1] + oy) : ctx.moveTo(p[0] + ox, p[1] + oy)));
        ctx.stroke();
      }
    }
  };
  for (let i = 0; i < 11; i++) {
    walk(rng.range(0, S), rng.range(0, S), rng.range(0, 6.283), rng.int(40, 130), rng.range(1.0, 2.0), 0);
  }
  const d = ctx.getImageData(0, 0, S, S).data;
  const hf = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) hf[i] = d[i * 4] / 255;
  const out = pixelCanvas(S, S, (x, y, o) => {
    const h = hf[y * S + x];
    const dx = (hf[y * S + ((x + 1) % S)] - hf[y * S + ((x + S - 1) % S)]) * 0.5;
    const dy = (hf[((y + 1) % S) * S + x] - hf[((y + S - 1) % S) * S + x]) * 0.5;
    o[0] = h * 255;
    o[1] = clamp01(0.5 + dx * 3) * 255;
    o[2] = clamp01(0.5 + dy * 3) * 255;
    o[3] = 255;
  });
  return canvasTexture(out, { aniso: 4 });
}

// ---------- 琉璃瓦 ----------

// 贴图覆盖 2 垄 × 2 排瓦。u 方向一垄 = ROW_SPACING 米，v 方向一排 = COURSE 米。
export const ROOF_ROW_SPACING = 0.3;
export const ROOF_COURSE = 0.3;
export const ROOF_ROW_RADIUS = 0.075;

export function roofTileSet(baseHex, { rough = 0.3, dirt = 0.4, seed = 1 } = {}) {
  const W = 512;
  const H = 512;
  const SP = ROOF_ROW_SPACING;
  const R = ROOF_ROW_RADIUS;
  const base = hexToRgb(baseHex);
  const hf = new Float32Array(W * H);
  const col = makeCanvas(W, H);
  const cctx = col.getContext('2d');
  const cimg = cctx.createImageData(W, H);
  const cd = cimg.data;
  const arm = makeCanvas(W, H);
  const actx = arm.getContext('2d');
  const aimg = actx.createImageData(W, H);
  const ad = aimg.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = ((x + 0.5) / W) * 2;
      const vv = 2 - ((y + 0.5) / H) * 2; // 画布底部 = 坡面下端
      const rowIdx = Math.floor(u) % 2;
      const cIdx = Math.floor(vv) % 2;
      const ur = u - Math.floor(u);
      const vr = vv - Math.floor(vv);
      const xm = (ur - 0.5) * SP;
      const ax = Math.abs(xm);
      let h;
      let ao;
      if (ax <= R) {
        h = Math.sqrt(R * R - xm * xm);
        ao = 0.72 + 0.28 * Math.sqrt(Math.max(0, 1 - (xm / R) * (xm / R)));
      } else {
        const t = (ax - R) / (SP / 2 - R);
        h = -0.04 * (1 - (1 - t) * (1 - t));
        ao = 0.45 + 0.4 * Math.min(1, (ax - R) / 0.03);
      }
      h += 0.012 * (1 - vr);
      h += 0.0015 * (vnoise2(u * 40, vv * 40, 5 + seed) - 0.5);
      hf[y * W + x] = h;
      const tv = hash2(rowIdx, cIdx, 9 + seed);
      const streak = fbm2(u * 4, vv * 1, 3, 3 + seed, [8, 2]);
      let k = (0.84 + 0.22 * tv) * (0.5 + 0.5 * ao) * (0.8 + 0.4 * streak);
      const dirtAmt = dirt * (1 - ao) * (0.4 + streak);
      const i = (y * W + x) * 4;
      cd[i] = base[0] * k * (1 - dirtAmt) + 46 * dirtAmt;
      cd[i + 1] = base[1] * k * (1 - dirtAmt) + 50 * dirtAmt;
      cd[i + 2] = base[2] * k * (1 - dirtAmt) + 46 * dirtAmt;
      cd[i + 3] = 255;
      ad[i] = ao * 255;
      ad[i + 1] = clamp01(rough + (1 - ao) * 0.3 + dirtAmt * 0.55 + (streak - 0.5) * 0.2) * 255;
      ad[i + 2] = 0;
      ad[i + 3] = 255;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  actx.putImageData(aimg, 0, 0);
  return {
    map: canvasTexture(col, { srgb: true }),
    normalMap: canvasTexture(heightToNormalCanvas(hf, W, H, 300)),
    arm: canvasTexture(arm),
  };
}

// ---------- 水面 ----------

export function waterNormalTexture() {
  const S = 256;
  const hf = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      hf[y * S + x] = fbm2((x / S) * 8, (y / S) * 8, 4, 5, 8);
    }
  }
  return canvasTexture(heightToNormalCanvas(hf, S, S, 14));
}

// ---------- 树叶 ----------

function leafCanvas() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  return { c, ctx };
}

// 树叶面片：边缘渐隐 + 保轮廓的 mipmap + 较高的各向异性（斜看时不至于糊成一片）
const LEAF_OPT = { fade: 0.22, leafMip: true, aniso: 8 };

// 在画布内取点：中间密、四周疏，且保证元素不越出边界
function leafSpot(rng, margin, R = 104) {
  for (let i = 0; i < 30; i++) {
    const a = rng.range(0, Math.PI * 2);
    const rr = Math.pow(rng.range(0, 1), 0.7) * R;
    const x = 128 + Math.cos(a) * rr;
    const y = 128 + Math.sin(a) * rr;
    if (x > margin && x < 256 - margin && y > margin && y < 256 - margin) return [x, y];
  }
  return [128, 128];
}

// 侧柏/桧柏：带鳞叶的小枝
export function cypressLeafTexture() {
  const { c, ctx } = leafCanvas();
  const rng = new RNG(301);
  const twig = (x, y, ang, len, w, depth) => {
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    ctx.strokeStyle = 'rgb(96,84,70)';
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const steps = Math.floor(len / 5);
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const px = x + (x2 - x) * t;
      const py = y + (y2 - y) * t;
      for (const s of [-1, 1]) {
        const a2 = ang + s * rng.range(0.5, 1.0);
        const l = rng.range(7, 12) * (depth === 0 ? 1 : 0.8);
        const g = Math.floor(rng.range(150, 235));
        ctx.fillStyle = `rgb(${Math.floor(g * 0.82)},${g},${Math.floor(g * 0.78)})`;
        ctx.beginPath();
        ctx.ellipse(px + Math.cos(a2) * l * 0.5, py + Math.sin(a2) * l * 0.5, l * 0.5, 2.6, a2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (depth < 2 && rng.chance(0.3)) {
        twig(px, py, ang + rng.sign() * rng.range(0.5, 0.9), len * rng.range(0.3, 0.5), w * 0.7, depth + 1);
      }
    }
  };
  twig(128, 236, -Math.PI / 2, 180, 4, 0);
  for (let i = 0; i < 11; i++) {
    const t = rng.range(0.1, 0.9);
    twig(128, 236 - 180 * t, -Math.PI / 2 + rng.sign() * rng.range(0.55, 1.0), rng.range(55, 100), 2.6, 1);
  }
  return alphaTexture(c, LEAF_OPT);
}

// 银杏：扇形叶
export function ginkgoLeafTexture() {
  const { c, ctx } = leafCanvas();
  const rng = new RNG(302);
  const fan = (x, y, ang, s) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    const g = Math.floor(rng.range(175, 245));
    ctx.fillStyle = `rgb(${g},${g},${Math.floor(g * 0.82)})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-s * 0.25, -s * 0.5, -s * 0.95, -s * 0.55, -s * 0.9, -s * 0.95);
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI / 2 + (i / 8 - 0.5) * 1.75;
      const rr = s * (0.98 + 0.06 * Math.sin(i * 2.3));
      ctx.lineTo(Math.sin(a) * rr, -Math.cos(a) * rr * 0.95);
    }
    ctx.bezierCurveTo(s * 0.95, -s * 0.55, s * 0.25, -s * 0.5, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,120,90,0.5)';
    ctx.lineWidth = 0.8;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.1);
      ctx.lineTo(i * s * 0.25, -s * 0.9);
      ctx.stroke();
    }
    ctx.restore();
  };
  ctx.strokeStyle = 'rgb(110,96,78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(128, 240);
  ctx.quadraticCurveTo(120, 170, 132, 92);
  ctx.stroke();
  for (let i = 0; i < 78; i++) {
    const t = rng.range(0.08, 1);
    const x = 128 + rng.gauss() * 52 * t;
    const y = 236 - t * 176 + rng.gauss() * 12;
    if (x < 34 || x > 222 || y < 34 || y > 222) continue;
    fan(x, y, rng.gauss() * 1.2, rng.range(14, 22));
  }
  return alphaTexture(c, LEAF_OPT);
}

// 海棠/桃李：五瓣花
export function blossomLeafTexture(petal = [246, 196, 206], seed = 303) {
  const { c, ctx } = leafCanvas();
  const rng = new RNG(seed);
  // 少量嫩叶
  for (let i = 0; i < 16; i++) {
    const [x, y] = leafSpot(rng, 40);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng.range(0, 6.28));
    ctx.fillStyle = `rgb(${Math.floor(rng.range(120, 160))},${Math.floor(rng.range(160, 200))},${Math.floor(rng.range(90, 120))})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const flower = (x, y, r) => {
    const a0 = rng.range(0, 6.28);
    for (let i = 0; i < 5; i++) {
      const a = a0 + (i / 5) * Math.PI * 2;
      const px = x + Math.cos(a) * r * 0.55;
      const py = y + Math.sin(a) * r * 0.55;
      const g = ctx.createRadialGradient(x, y, r * 0.1, px, py, r * 0.7);
      g.addColorStop(0, `rgba(${petal[0]},${petal[1]},${petal[2]},1)`);
      g.addColorStop(1, 'rgba(255,246,248,1)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(px, py, r * 0.55, r * 0.42, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgb(236,196,84)';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  };
  for (let i = 0; i < 76; i++) {
    const [x, y] = leafSpot(rng, 30);
    flower(x, y, rng.range(10, 15));
  }
  for (let i = 0; i < 22; i++) {
    const [x, y] = leafSpot(rng, 28);
    ctx.fillStyle = `rgb(${petal[0]},${Math.floor(petal[1] * 0.8)},${Math.floor(petal[2] * 0.85)})`;
    ctx.beginPath();
    ctx.arc(x, y, rng.range(3, 5), 0, Math.PI * 2);
    ctx.fill();
  }
  return alphaTexture(c, LEAF_OPT);
}

// 玉兰：杯状白花
export function magnoliaLeafTexture() {
  const { c, ctx } = leafCanvas();
  const rng = new RNG(304);
  const flower = (x, y, s, rot) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7 - 0.5) * 1.5;
      ctx.save();
      ctx.rotate(a);
      const g = ctx.createLinearGradient(0, 0, 0, -s);
      g.addColorStop(0, 'rgb(214,170,186)');
      g.addColorStop(0.35, 'rgb(244,238,236)');
      g.addColorStop(1, 'rgb(255,255,252)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-s * 0.34, -s * 0.35, -s * 0.26, -s * 0.9, 0, -s);
      ctx.bezierCurveTo(s * 0.26, -s * 0.9, s * 0.34, -s * 0.35, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };
  for (let i = 0; i < 34; i++) {
    const [x, y] = leafSpot(rng, 48);
    flower(x, y, rng.range(22, 31), rng.gauss() * 0.5);
  }
  return alphaTexture(c, LEAF_OPT);
}

// 元宝枫/黄栌：掌状叶
export function mapleLeafTexture() {
  const { c, ctx } = leafCanvas();
  const rng = new RNG(305);
  const leaf = (x, y, s, rot) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const g = Math.floor(rng.range(170, 245));
    ctx.fillStyle = `rgb(${g},${Math.floor(g * 0.92)},${Math.floor(g * 0.8)})`;
    ctx.beginPath();
    const lobes = 5;
    ctx.moveTo(0, s * 0.25);
    for (let i = 0; i <= lobes * 2; i++) {
      const a = -Math.PI / 2 + (i / (lobes * 2) - 0.5) * 2.5;
      const rr = i % 2 === 0 ? s * (0.95 - Math.abs(i / (lobes * 2) - 0.5) * 0.5) : s * 0.38;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  for (let i = 0; i < 96; i++) {
    const [x, y] = leafSpot(rng, 32);
    leaf(x, y, rng.range(11, 17), rng.range(0, 6.28));
  }
  return alphaTexture(c, LEAF_OPT);
}

// 竹叶
export function bambooLeafTexture() {
  const { c, ctx } = leafCanvas();
  const rng = new RNG(306);
  for (let i = 0; i < 34; i++) {
    const x = rng.range(30, 226);
    const y = rng.range(30, 226);
    const a = rng.range(0.2, 2.9) + Math.PI / 2;
    const l = rng.range(46, 84);
    const g = Math.floor(rng.range(160, 240));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.85)},${g},${Math.floor(g * 0.72)})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(l * 0.4, -l * 0.11, l, 0);
    ctx.quadraticCurveTo(l * 0.4, l * 0.11, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  return alphaTexture(c);
}

// ---------- 彩画（额枋） ----------

// 一间一循环：箍头 / 找头（旋子）/ 枋心（行龙），下段为垫板与小额枋
export function caihuaTexture() {
  const W = 1024;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const BLUE = '#22407a';
  const GREEN = '#1f5d4c';
  const GOLD = '#c8a650';
  const LIGHT = '#dccb8c';
  const RED = '#8a2e25';
  const y1 = H * 0.64;
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, W, y1);
  ctx.fillStyle = BLUE;
  ctx.fillRect(W * 0.27, 0, W * 0.46, y1);
  ctx.strokeStyle = GOLD;
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  for (const x of [0.045, 0.27, 0.73, 0.955]) {
    ctx.beginPath();
    ctx.moveTo(W * x, 0);
    ctx.lineTo(W * x, y1);
    ctx.stroke();
  }
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, W - 6, y1 - 6);
  // 枋心行龙
  const dragon = (xa, xb, cy, amp) => {
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const x = xa + (xb - xa) * t;
      const y = cy + amp * Math.sin(t * Math.PI * 5) * (1 - 0.3 * t);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = LIGHT;
    for (let i = 3; i < 40; i += 4) {
      const t = i / 40;
      const x = xa + (xb - xa) * t;
      const y = cy + amp * Math.sin(t * Math.PI * 5) * (1 - 0.3 * t);
      ctx.beginPath();
      ctx.arc(x, y - 7, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(xb, cy, 9, 0, Math.PI * 2);
    ctx.fill();
  };
  dragon(W * 0.3, W * 0.47, y1 * 0.5, y1 * 0.2);
  dragon(W * 0.7, W * 0.53, y1 * 0.5, y1 * 0.2);
  ctx.fillStyle = LIGHT;
  ctx.beginPath();
  ctx.arc(W * 0.5, y1 * 0.5, y1 * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(W * 0.5 + Math.cos(a) * y1 * 0.12, y1 * 0.5 + Math.sin(a) * y1 * 0.12);
    ctx.lineTo(W * 0.5 + Math.cos(a) * y1 * 0.2, y1 * 0.5 + Math.sin(a) * y1 * 0.2);
    ctx.stroke();
  }
  // 找头旋子
  const rosette = (cx, cy, r) => {
    ctx.fillStyle = BLUE;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = LIGHT;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.32, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  };
  rosette(W * 0.157, y1 * 0.5, y1 * 0.3);
  rosette(W * 0.843, y1 * 0.5, y1 * 0.3);
  // 箍头
  for (const x of [0.0225, 0.9775]) {
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.strokeRect(W * x - 12, y1 * 0.3, 24, y1 * 0.4);
  }
  // 垫板（红地金花）与小额枋
  ctx.fillStyle = RED;
  ctx.fillRect(0, y1, W, H * 0.2);
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, y1 + H * 0.2, W, H * 0.16);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 4;
  for (const y of [y1, y1 + H * 0.2, H - 3]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const cx = (W * (i + 0.5)) / 12;
    const cy = y1 + H * 0.1;
    ctx.fillStyle = GOLD;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7, 6, 3.5, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return canvasTexture(c, { srgb: true, aniso: 8 });
}

// ---------- 御路石（云龙浮雕意象） ----------

export function yuluTextures() {
  const W = 256;
  const H = 512;
  const hf = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const v = (y + 0.5) / H;
      const wx = fbm2(u * 4, v * 8, 3, 21, [4, 8]) - 0.5;
      const wy = fbm2(u * 4 + 3.1, v * 8 + 1.7, 3, 22, [4, 8]) - 0.5;
      const n = fbm2(u * 6 + wx * 2.2, v * 12 + wy * 2.2, 4, 23, [6, 12]);
      const hgt = Math.pow(1 - Math.abs(n * 2 - 1), 1.4);
      const frame = Math.min(u, 1 - u) < 0.07 || Math.min(v, 1 - v) < 0.035;
      hf[y * W + x] = frame ? 1 : 0.2 + 0.65 * hgt;
    }
  }
  const col = pixelCanvas(W, H, (x, y, o) => {
    const k = 0.68 + 0.32 * hf[y * W + x];
    o[0] = 208 * k;
    o[1] = 203 * k;
    o[2] = 190 * k;
    o[3] = 255;
  });
  const arm = pixelCanvas(W, H, (x, y, o) => {
    o[0] = (0.5 + 0.5 * hf[y * W + x]) * 255;
    o[1] = 200;
    o[2] = 0;
    o[3] = 255;
  });
  return {
    map: canvasTexture(col, { srgb: true }),
    normalMap: canvasTexture(heightToNormalCanvas(hf, W, H, 5)),
    arm: canvasTexture(arm),
  };
}
