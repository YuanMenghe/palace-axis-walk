// 值噪声 / 分形噪声 / 细胞噪声（可平铺）
const mod = (a, n) => ((a % n) + n) % n;

export function hash2(ix, iy, seed = 0) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hash3(ix, iy, iz, seed = 0) {
  let h =
    Math.imul(ix, 374761393) ^
    Math.imul(iy, 668265263) ^
    Math.imul(iz, 1274126177) ^
    Math.imul(seed + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// period > 0 时在 x、y 方向按该周期平铺
export function vnoise2(x, y, seed = 0, px = 0, py = 0) {
  let ix = Math.floor(x);
  let iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  let ix1 = ix + 1;
  let iy1 = iy + 1;
  if (px > 0) {
    ix = mod(ix, px);
    ix1 = mod(ix1, px);
  }
  if (py > 0) {
    iy = mod(iy, py);
    iy1 = mod(iy1, py);
  }
  const u = fade(fx);
  const v = fade(fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix1, iy, seed);
  const c = hash2(ix, iy1, seed);
  const d = hash2(ix1, iy1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// period 可为数字（x、y 同周期）或 [px, py]
export function fbm2(x, y, oct = 4, seed = 0, period = 0, lac = 2, gain = 0.5) {
  let amp = 0.5;
  let f = 1;
  let sum = 0;
  let norm = 0;
  const p0 = Array.isArray(period) ? period[0] : period;
  const p1 = Array.isArray(period) ? period[1] : period;
  for (let i = 0; i < oct; i++) {
    const px = p0 ? Math.round(p0 * f) : 0;
    const py = p1 ? Math.round(p1 * f) : 0;
    sum += amp * vnoise2(x * f, y * f, seed + i * 131, px, py);
    norm += amp;
    amp *= gain;
    f *= lac;
  }
  return sum / norm;
}

// 脊状噪声（岩石棱线）
export function ridged2(x, y, oct = 4, seed = 0, period = 0) {
  let amp = 0.5;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    const p = period ? Math.round(period * f) : 0;
    const n = 1 - Math.abs(vnoise2(x * f, y * f, seed + i * 71, p, p) * 2 - 1);
    sum += amp * n * n;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

// 细胞噪声：返回最近、次近距离与胞元随机值
export function worley2(x, y, seed = 0, period = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i;
      const cy = iy + j;
      const hx = period > 0 ? mod(cx, period) : cx;
      const hy = period > 0 ? mod(cy, period) : cy;
      const px = cx + hash2(hx, hy, seed);
      const py = cy + hash2(hx, hy, seed + 57);
      const d = Math.hypot(px - x, py - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash2(hx, hy, seed + 113);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return { f1, f2, id };
}

export function vnoise3(x, y, z, seed = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const u = fade(fx);
  const v = fade(fy);
  const w = fade(fz);
  const l = (a, b, t) => a + (b - a) * t;
  const c000 = hash3(ix, iy, iz, seed);
  const c100 = hash3(ix + 1, iy, iz, seed);
  const c010 = hash3(ix, iy + 1, iz, seed);
  const c110 = hash3(ix + 1, iy + 1, iz, seed);
  const c001 = hash3(ix, iy, iz + 1, seed);
  const c101 = hash3(ix + 1, iy, iz + 1, seed);
  const c011 = hash3(ix, iy + 1, iz + 1, seed);
  const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);
  return l(
    l(l(c000, c100, u), l(c010, c110, u), v),
    l(l(c001, c101, u), l(c011, c111, u), v),
    w
  );
}

export function fbm3(x, y, z, oct = 4, seed = 0, lac = 2, gain = 0.5) {
  let amp = 0.5;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise3(x * f, y * f, z * f, seed + i * 97);
    norm += amp;
    amp *= gain;
    f *= lac;
  }
  return sum / norm;
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
