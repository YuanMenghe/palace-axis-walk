// 有向距离场（SDF）基元与组合子。纯 JS，无任何依赖，Node 与浏览器通用。
// 约定：每个场是 (x, y, z) => d 的闭包；d 为到表面的近似距离（米），内部为负。
// 建模坐标：y 向上，+Z 为正面，单位米。

const { sqrt, abs, max, min, cos, sin } = Math;

const sgn = (v) => (v < 0 ? -1 : 1);

// 旋转矩阵的转置：p_local = M · p_world，其中 R = Ry(ry)·Rx(rx)·Rz(rz)（先偏航、再俯仰、再滚转）
export function rotT(rx = 0, ry = 0, rz = 0) {
  const cx = cos(rx);
  const sx = sin(rx);
  const cy = cos(ry);
  const sy = sin(ry);
  const cz = cos(rz);
  const sz = sin(rz);
  const r00 = cy * cz + sy * sx * sz;
  const r01 = -cy * sz + sy * sx * cz;
  const r02 = sy * cx;
  const r10 = cx * sz;
  const r11 = cx * cz;
  const r12 = -sx;
  const r20 = -sy * cz + cy * sx * sz;
  const r21 = sy * sz + cy * sx * cz;
  const r22 = cy * cx;
  // M = Rᵀ（行主序）
  return [r00, r10, r20, r01, r11, r21, r02, r12, r22];
}

export function sphere(c, r) {
  const cx = c[0];
  const cy = c[1];
  const cz = c[2];
  return (x, y, z) => {
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    return sqrt(dx * dx + dy * dy + dz * dz) - r;
  };
}

// 椭球（iq 的一阶近似）。rot = [rx, ry, rz] 欧拉角（弧度）
export function ellipsoid(c, r3, rot) {
  const cx = c[0];
  const cy = c[1];
  const cz = c[2];
  const ix = 1 / r3[0];
  const iy = 1 / r3[1];
  const iz = 1 / r3[2];
  const rmin = min(r3[0], r3[1], r3[2]);
  if (rot) {
    const m = rotT(rot[0], rot[1], rot[2]);
    const m0 = m[0];
    const m1 = m[1];
    const m2 = m[2];
    const m3 = m[3];
    const m4 = m[4];
    const m5 = m[5];
    const m6 = m[6];
    const m7 = m[7];
    const m8 = m[8];
    return (x, y, z) => {
      const px = x - cx;
      const py = y - cy;
      const pz = z - cz;
      const ax = (m0 * px + m1 * py + m2 * pz) * ix;
      const ay = (m3 * px + m4 * py + m5 * pz) * iy;
      const az = (m6 * px + m7 * py + m8 * pz) * iz;
      const k0 = sqrt(ax * ax + ay * ay + az * az);
      const bx = ax * ix;
      const by = ay * iy;
      const bz = az * iz;
      const k1 = sqrt(bx * bx + by * by + bz * bz);
      return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -rmin;
    };
  }
  return (x, y, z) => {
    const ax = (x - cx) * ix;
    const ay = (y - cy) * iy;
    const az = (z - cz) * iz;
    const k0 = sqrt(ax * ax + ay * ay + az * az);
    const bx = ax * ix;
    const by = ay * iy;
    const bz = az * iz;
    const k1 = sqrt(bx * bx + by * by + bz * bz);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -rmin;
  };
}

// 胶囊
export function capsule(a, b, r) {
  const ax = a[0];
  const ay = a[1];
  const az = a[2];
  const bx = b[0] - ax;
  const by = b[1] - ay;
  const bz = b[2] - az;
  const l2 = bx * bx + by * by + bz * bz;
  if (l2 < 1e-12) return sphere(a, r);
  const il2 = 1 / l2;
  return (x, y, z) => {
    const px = x - ax;
    const py = y - ay;
    const pz = z - az;
    let t = (px * bx + py * by + pz * bz) * il2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = px - bx * t;
    const qy = py - by * t;
    const qz = pz - bz * t;
    return sqrt(qx * qx + qy * qy + qz * qz) - r;
  };
}

// 圆台胶囊：两端半径不同的胶囊（iq 的 sdRoundCone）
export function roundCone(a, b, r1, r2) {
  const ax = a[0];
  const ay = a[1];
  const az = a[2];
  const bax = b[0] - ax;
  const bay = b[1] - ay;
  const baz = b[2] - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  if (l2 < 1e-12 || a2 <= 1e-9) return sphere(r1 >= r2 ? a : b, max(r1, r2));
  const il2 = 1 / l2;
  return (x, y, z) => {
    const pax = x - ax;
    const pay = y - ay;
    const paz = z - az;
    const yy = pax * bax + pay * bay + paz * baz;
    const zz = yy - l2;
    const qx = pax * l2 - bax * yy;
    const qy = pay * l2 - bay * yy;
    const qz = paz * l2 - baz * yy;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yy * yy * l2;
    const z2 = zz * zz * l2;
    const k = sgn(rr) * rr * rr * x2;
    if (sgn(zz) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
    if (sgn(yy) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
    return (sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  };
}

// 圆角盒。rot = [rx, ry, rz]
export function rbox(c, half, r, rot) {
  const cx = c[0];
  const cy = c[1];
  const cz = c[2];
  const hx = half[0] - r;
  const hy = half[1] - r;
  const hz = half[2] - r;
  const m = rot ? rotT(rot[0], rot[1], rot[2]) : null;
  return (x, y, z) => {
    let lx = x - cx;
    let ly = y - cy;
    let lz = z - cz;
    if (m) {
      const px = lx;
      const py = ly;
      const pz = lz;
      lx = m[0] * px + m[1] * py + m[2] * pz;
      ly = m[3] * px + m[4] * py + m[5] * pz;
      lz = m[6] * px + m[7] * py + m[8] * pz;
    }
    const qx = abs(lx) - hx;
    const qy = abs(ly) - hy;
    const qz = abs(lz) - hz;
    const ox = qx > 0 ? qx : 0;
    const oy = qy > 0 ? qy : 0;
    const oz = qz > 0 ? qz : 0;
    const inner = max(qx, max(qy, qz));
    return sqrt(ox * ox + oy * oy + oz * oz) + (inner < 0 ? inner : 0) - r;
  };
}

// 圆环：axis 为单位向量（环面法向）
export function torus(c, axis, R, r) {
  const cx = c[0];
  const cy = c[1];
  const cz = c[2];
  const nx = axis[0];
  const ny = axis[1];
  const nz = axis[2];
  return (x, y, z) => {
    const px = x - cx;
    const py = y - cy;
    const pz = z - cz;
    const h = px * nx + py * ny + pz * nz;
    const qx = px - nx * h;
    const qy = py - ny * h;
    const qz = pz - nz * h;
    const d = sqrt(qx * qx + qy * qy + qz * qz) - R;
    return sqrt(d * d + h * h) - r;
  };
}

// 圆柱（两端封口，round 为圆角半径）
export function cyl(a, b, r, round = 0) {
  const ax = a[0];
  const ay = a[1];
  const az = a[2];
  const bax = b[0] - ax;
  const bay = b[1] - ay;
  const baz = b[2] - az;
  const baba = bax * bax + bay * bay + baz * baz;
  if (baba < 1e-12) return sphere(a, r);
  const rr = (r - round) * baba;
  const hb = baba * 0.5 - round * sqrt(baba);
  return (x, y, z) => {
    const pax = x - ax;
    const pay = y - ay;
    const paz = z - az;
    const paba = pax * bax + pay * bay + paz * baz;
    const qx = pax * baba - bax * paba;
    const qy = pay * baba - bay * paba;
    const qz = paz * baba - baz * paba;
    const xx = sqrt(qx * qx + qy * qy + qz * qz) - rr;
    const yy = abs(paba - baba * 0.5) - hb;
    const x2 = xx * xx;
    const y2 = yy * yy * baba;
    const d = max(xx, yy) < 0 ? -min(x2, y2) : (xx > 0 ? x2 : 0) + (yy > 0 ? y2 : 0);
    return sgn(d) * sqrt(abs(d)) / baba - round;
  };
}

// 半空间：n·p - d（n 需为单位向量）
export function plane(n, d) {
  const nx = n[0];
  const ny = n[1];
  const nz = n[2];
  return (x, y, z) => nx * x + ny * y + nz * z - d;
}

// 多球并集：list = [[x, y, z, r], ...]
export function spheres(list) {
  const n = list.length;
  const a = new Float64Array(n * 4);
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let rad = 0;
  for (let i = 0; i < n; i++) {
    a[i * 4] = list[i][0];
    a[i * 4 + 1] = list[i][1];
    a[i * 4 + 2] = list[i][2];
    a[i * 4 + 3] = list[i][3];
    cx += list[i][0];
    cy += list[i][1];
    cz += list[i][2];
    rad += list[i][3];
  }
  cx /= n;
  cy /= n;
  cz /= n;
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(a[i * 4] - cx, a[i * 4 + 1] - cy, a[i * 4 + 2] - cz) + a[i * 4 + 3];
    if (d > rad) rad = d;
  }
  const R2 = (rad + 0.06) * (rad + 0.06);
  return (x, y, z) => {
    const ex = x - cx;
    const ey = y - cy;
    const ez = z - cz;
    if (ex * ex + ey * ey + ez * ez > R2) return 1e3;
    let d = 1e9;
    for (let i = 0; i < n; i++) {
      const dx = x - a[i * 4];
      const dy = y - a[i * 4 + 1];
      const dz = z - a[i * 4 + 2];
      const e = sqrt(dx * dx + dy * dy + dz * dz) - a[i * 4 + 3];
      if (e < d) d = e;
    }
    return d;
  };
}

// ---- 组合子 ----

export function union(...fs) {
  const n = fs.length;
  if (n === 1) return fs[0];
  const f0 = fs[0];
  return (x, y, z) => {
    let d = f0(x, y, z);
    for (let i = 1; i < n; i++) {
      const e = fs[i](x, y, z);
      if (e < d) d = e;
    }
    return d;
  };
}

// 平滑并集（多项式 smooth-min）
export function sunion(k, ...fs) {
  const n = fs.length;
  if (n === 1) return fs[0];
  const ik = 1 / k;
  const f0 = fs[0];
  return (x, y, z) => {
    let d = f0(x, y, z);
    for (let i = 1; i < n; i++) {
      const e = fs[i](x, y, z);
      const h = k - abs(d - e);
      if (h > 0) {
        const t = h * ik;
        d = (d < e ? d : e) - t * t * k * 0.25;
      } else if (e < d) d = e;
    }
    return d;
  };
}

// 差集 a − b（k > 0 时为平滑差集）
export function sub(a, b, k = 0) {
  if (k > 0) {
    const ik = 1 / k;
    return (x, y, z) => {
      const d = a(x, y, z);
      const e = -b(x, y, z);
      const h = k - abs(d - e);
      if (h > 0) {
        const t = h * ik;
        return (d > e ? d : e) + t * t * k * 0.25;
      }
      return d > e ? d : e;
    };
  }
  return (x, y, z) => {
    const d = a(x, y, z);
    const e = -b(x, y, z);
    return d > e ? d : e;
  };
}

// 交集
export function inter(a, b, k = 0) {
  if (k > 0) return sub(a, (x, y, z) => -b(x, y, z), k);
  return (x, y, z) => {
    const d = a(x, y, z);
    const e = b(x, y, z);
    return d > e ? d : e;
  };
}

// 外扩（d > 0）或内缩（d < 0）
export function offset(f, d) {
  return (x, y, z) => f(x, y, z) - d;
}

// 位移：f + g
export function displace(f, g) {
  return (x, y, z) => f(x, y, z) + g(x, y, z);
}

// 包围球剔除：离包围球超过 k 时不计算内部细节（返回大常数），
// 要求包围球确实包住 f 的全部形体，且 k 不小于该处平滑并集的混合半径。
export function culled(c, r, k, f) {
  const cx = c[0];
  const cy = c[1];
  const cz = c[2];
  const R = r + k;
  const R2 = R * R;
  return (x, y, z) => {
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > R2) return 1e3;
    return f(x, y, z);
  };
}

// 关于 x=0 镜像（f 只需在 x ≥ 0 一侧定义）
export function mirrorX(f) {
  return (x, y, z) => f(abs(x), y, z);
}

// 把子形体绕 c 点旋转 rot = [rx, ry, rz] 后放到世界里
export function xform(f, c, rot) {
  const m = rotT(rot[0], rot[1], rot[2]);
  const m0 = m[0];
  const m1 = m[1];
  const m2 = m[2];
  const m3 = m[3];
  const m4 = m[4];
  const m5 = m[5];
  const m6 = m[6];
  const m7 = m[7];
  const m8 = m[8];
  const cx = c[0];
  const cy = c[1];
  const cz = c[2];
  return (x, y, z) => {
    const px = x - cx;
    const py = y - cy;
    const pz = z - cz;
    return f(m0 * px + m1 * py + m2 * pz + cx, m3 * px + m4 * py + m5 * pz + cy, m6 * px + m7 * py + m8 * pz + cz);
  };
}

// 沿任意方向的位移（把 f 的形体沿 v 平移）
export function shift(f, v) {
  const vx = v[0];
  const vy = v[1];
  const vz = v[2];
  return (x, y, z) => f(x - vx, y - vy, z - vz);
}

// ---- 同一模型分多级网格化 ----
// 盒的距离场（内部为负）
export function boxDist(b) {
  const x0 = b[0][0];
  const y0 = b[0][1];
  const z0 = b[0][2];
  const x1 = b[1][0];
  const y1 = b[1][1];
  const z1 = b[1][2];
  return (x, y, z) => {
    const dx = Math.max(x0 - x, x - x1);
    const dy = Math.max(y0 - y, y - y1);
    const dz = Math.max(z0 - z, z - z1);
    const ox = dx > 0 ? dx : 0;
    const oy = dy > 0 ? dy : 0;
    const oz = dz > 0 ? dz : 0;
    return Math.min(Math.max(dx, dy, dz), 0) + Math.sqrt(ox * ox + oy * oy + oz * oz);
  };
}

// 细网格部件的表面偏移：
//   盒内：把表面外扩 taper（到盒边界降为 0），使细网格盖在粗网格之上；
//   盒外紧邻的一圈：偏移为 0，细网格与粗网格的表面完全重合（两者明暗一致，看不出接缝）；
//   再往外（裙边末端）：内缩 sink，让细网格的截断边藏到粗网格之下。
export function boxTaper(b, taper = 0.004, len = 0.04, skirt = 0.04, sink = 0.003) {
  const bd = boxDist(b);
  const half = skirt * 0.5;
  return (x, y, z) => {
    const d = -bd(x, y, z);
    if (d >= len) return taper;
    if (d >= 0) {
      const t = d / len;
      return taper * t * t * (3 - 2 * t);
    }
    if (d >= -half) return 0;
    const t = Math.min(1, (-d - half) / half);
    return -sink * t * t * (3 - 2 * t);
  };
}

// 多个细网格盒相互嵌套时：较粗的部件在较细的盒附近让到其下 1.5 mm（同样连续过渡）
export function fineTaper(box, finerBoxes) {
  const own = boxTaper(box);
  const tf = finerBoxes.map((b) => boxTaper(b));
  const bf = finerBoxes.map((b) => boxDist(b));
  const n = finerBoxes.length;
  return (x, y, z) => {
    let t = own(x, y, z);
    for (let j = 0; j < n; j++) {
      const dj = -bf[j](x, y, z);
      if (dj <= -0.05) continue;
      const lo = tf[j](x, y, z) - 0.0015;
      if (lo >= t) continue;
      // 距较细的盒 2 cm 以内完全让位，2~5 cm 平滑过渡回自身
      const u = dj >= -0.02 ? 0 : (-dj - 0.02) / 0.03;
      const k = 1 - u * u * (3 - 2 * u);
      t += (lo - t) * k;
    }
    return t;
  };
}

// 粗网格部件：整只模型，但挖掉各细网格的盒（内缩 margin，挖出的断面在细网格内部看不见）
export function exclude(f, boxes, margin = 0.03) {
  const ds = boxes.map(boxDist);
  const n = ds.length;
  return (x, y, z) => {
    let d = f(x, y, z);
    for (let i = 0; i < n; i++) {
      const e = -ds[i](x, y, z) - margin;
      if (e > d) d = e;
    }
    return d;
  };
}

export const smoothstep = (a, b, v) => {
  let t = (v - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};

export const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
