// 文物模型共用工具：旋转体 / 管状体（按米计 UV）、模块级材质缓存、玉 / 鎏金 / 宝石 / 木材质
import * as THREE from 'three';
import { canvasTexture, pixelCanvas, heightToNormalCanvas } from '../core/texgen.js';
import { fbm2 } from '../core/noise.js';
import { tube } from '../core/geo.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// 模块级缓存：build() 会被调用两次（场景 + 近看），贴图与材质必须复用
const _cache = new Map();
export function cached(key, fn) {
  if (!_cache.has(key)) _cache.set(key, fn());
  return _cache.get(key);
}

export function mesh(geo, mat, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

// 椭球（单位球缩放后重算法线）
export function ellipsoid(rx, ry, rz, ws = 14, hs = 10) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  g.scale(rx, ry, rz);
  g.computeVertexNormals();
  return g;
}

// 旋转体：pts = [[r, y], ...]（自下而上 → 法线朝外；自上而下 → 法线朝内）
// phiStart = 0 时 u = 0 在 +Z，向 +X 递增。vMode: 'arc' 按弧长、'y' 按高度归一化；
// tile > 0 时输出按米计的 UV（每 tile 米重复一次），用于噪声类贴图
export function latheArc(
  pts,
  seg,
  { phiStart = 0, phiLen = Math.PI * 2, v0 = 0, v1 = 1, vMode = 'arc', tile = 0 } = {}
) {
  const n = pts.length;
  const arc = [0];
  for (let j = 1; j < n; j++) {
    arc.push(arc[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
  }
  const total = arc[n - 1] || 1e-9;
  let yMin = Infinity;
  let yMax = -Infinity;
  let rMax = 0;
  for (const [r, y] of pts) {
    yMin = Math.min(yMin, y);
    yMax = Math.max(yMax, y);
    rMax = Math.max(rMax, r);
  }
  const nrm = [];
  for (let j = 0; j < n; j++) {
    const a = pts[Math.max(0, j - 1)];
    const b = pts[Math.min(n - 1, j + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    nrm.push([dy / l, -dx / l]);
  }
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= seg; i++) {
    const phi = phiStart + (i / seg) * phiLen;
    const s = Math.sin(phi);
    const c = Math.cos(phi);
    for (let j = 0; j < n; j++) {
      const [r, y] = pts[j];
      pos.push(r * s, y, r * c);
      nor.push(nrm[j][0] * s, nrm[j][1], nrm[j][0] * c);
      if (tile > 0) {
        uv.push((phi * rMax) / tile, arc[j] / tile);
      } else {
        const t = vMode === 'y' ? (y - yMin) / (yMax - yMin || 1) : arc[j] / total;
        uv.push(i / seg, v0 + (v1 - v0) * t);
      }
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < n - 1; j++) {
      const base = j + i * n;
      const a = base;
      const b = base + n;
      const c = base + n + 1;
      const d = base + 1;
      idx.push(a, b, d, c, d, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// 变半径管，UV 按米计（每 tile 米重复一次）
export function tubeMetric(pts, radii, radial = 10, tile = 0.05, opts = {}) {
  const g = tube(pts, radii, radial, opts);
  const rAvg = radii.reduce((a, b) => a + b, 0) / radii.length;
  const uv = g.attributes.uv;
  const k = (2 * Math.PI * rAvg) / tile;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) / tile);
  return g;
}

// sRGB(0..255) → 线性 [r,g,b]（顶点色用）
export function srgbLin(r, g, b) {
  const f = (v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return [f(r), f(g), f(b)];
}

// 细微的表面噪声（法线 + 粗糙度），用于金属、玉、木等，避免塑料感
export function noiseSurface(seed, { size = 256, freq = 10, detail = 40, bump = 3, rough = 0.4, roughVar = 0.2 } = {}) {
  const S = size;
  const hf = new Float32Array(S * S);
  const arm = pixelCanvas(S, S, (x, y, o) => {
    const n = fbm2((x / S) * freq, (y / S) * freq, 4, seed, freq);
    const f = fbm2((x / S) * detail, (y / S) * detail, 3, seed + 9, detail);
    hf[y * S + x] = n * 0.6 + f * 0.4;
    o[0] = 255;
    o[1] = clamp01(rough + (n - 0.5) * roughVar + (f - 0.5) * roughVar * 0.6) * 255;
    o[2] = 255;
    o[3] = 255;
  });
  return {
    normal: canvasTexture(heightToNormalCanvas(hf, S, S, bump)),
    arm: canvasTexture(arm),
  };
}

// 鎏金 / 铜镀金
export function giltMaterial({ color = 0xd8a23c, rough = 0.36, seed = 7, bump = 0.5, env = 1.25 } = {}) {
  return cached(`gilt|${color}|${rough}|${seed}|${bump}|${env}`, () => {
    const s = noiseSurface(seed, { rough, roughVar: 0.24, bump: 3 * bump });
    return new THREE.MeshStandardMaterial({
      color,
      metalness: 1,
      roughness: 1,
      roughnessMap: s.arm,
      normalMap: s.normal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      envMapIntensity: env,
    });
  });
}

// 宝石（珍珠 / 红宝石 / 蓝宝石 / 碧玺）
const GEMS = {
  pearl: { color: 0xf1eadc, rough: 0.22, clearcoat: 0.6, sheen: 0.6, emissive: 0x2a2620 },
  ruby: { color: 0xa30f28, rough: 0.06, clearcoat: 1, emissive: 0x3a0208 },
  sapphire: { color: 0x123a9c, rough: 0.06, clearcoat: 1, emissive: 0x020a34 },
  tourmaline: { color: 0xc9467a, rough: 0.07, clearcoat: 1, emissive: 0x2a0414 },
};
export function gemMaterial(kind) {
  return cached('gem|' + kind, () => {
    const g = GEMS[kind];
    const m = new THREE.MeshPhysicalMaterial({
      color: g.color,
      roughness: g.rough,
      metalness: 0,
      clearcoat: g.clearcoat,
      clearcoatRoughness: 0.06,
      emissive: g.emissive,
      emissiveIntensity: 1,
      envMapIntensity: 1.6,
    });
    if (g.sheen) {
      m.sheen = g.sheen;
      m.sheenRoughness = 0.35;
      m.sheenColor = new THREE.Color(0xfff4ea);
    }
    return m;
  });
}

// 深色硬木（轴杆）
export function woodMaterial({ color = 0x4a2c1c, rough = 0.5, seed = 21 } = {}) {
  return cached(`wood|${color}|${rough}|${seed}`, () => {
    const S = 256;
    const hf = new Float32Array(S * S);
    const col = pixelCanvas(S, S, (x, y, o) => {
      const u = x / S;
      const v = y / S;
      const warp = fbm2(u * 4, v * 2, 3, seed, [4, 2]);
      const g = fbm2(u * 26 + warp * 3, v * 2.5, 4, seed + 5, [26, 0]);
      hf[y * S + x] = g;
      const k = 0.72 + 0.5 * g;
      o[0] = 255 * k;
      o[1] = 255 * k;
      o[2] = 255 * k;
      o[3] = 255;
    });
    return new THREE.MeshStandardMaterial({
      color,
      map: canvasTexture(col, { srgb: true }),
      roughness: rough,
      metalness: 0,
      normalMap: canvasTexture(heightToNormalCanvas(hf, S, S, 2)),
      normalScale: new THREE.Vector2(0.3, 0.3),
    });
  });
}
