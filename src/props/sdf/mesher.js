// 表面网格化：朴素 surface nets（对偶方法，不查表）+ SDF 梯度法线。
// 纯 JS，无依赖，Node 与浏览器通用。
//
// 做法：
//   1) 在规则网格上采样 SDF（按 8³ 的块先粗判，远离表面的块整块跳过）；
//   2) 每个有符号变化的格子生成一个顶点（各条棱上零点的平均），再沿梯度
//      做两步牛顿投影，把顶点贴到真实等值面上 —— 这样轮廓圆顺、没有体素锯齿；
//   3) 每条有符号变化的网格棱连接它周围 4 个格子的顶点，生成一个四边形；
//   4) 法线取顶点处的 SDF 梯度（四面体差分），平滑。

const CORNER_OFF = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];
// 12 条棱（角点对）
const EDGES = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

/**
 * @param {(x:number,y:number,z:number)=>number} sdf
 * @param {number[]} bmin 采样包围盒下角（米）
 * @param {number[]} bmax 采样包围盒上角（米）
 * @param {number} cell 目标格距（米）
 * @returns {{positions:Float32Array, normals:Float32Array, indices:Uint32Array, touched:boolean}}
 */
export function meshSDF(sdf, bmin, bmax, cell, opts = {}) {
  const project = opts.project ?? 2;
  const B = opts.block ?? 8;
  // open：表面允许被采样盒截断（细网格部件的边界由粗网格接手）
  const open = !!opts.open;
  // nrm：求法线用的场（默认与 sdf 相同）。细网格部件的表面被外扩/内缩过，
  // 法线仍取原模型，避免与粗网格交界处出现明暗跳变。
  const nrm = opts.nrm || sdf;
  const nx = Math.max(1, Math.round((bmax[0] - bmin[0]) / cell));
  const ny = Math.max(1, Math.round((bmax[1] - bmin[1]) / cell));
  const nz = Math.max(1, Math.round((bmax[2] - bmin[2]) / cell));
  const hx = (bmax[0] - bmin[0]) / nx;
  const hy = (bmax[1] - bmin[1]) / ny;
  const hz = (bmax[2] - bmin[2]) / nz;
  const sx = nx + 1;
  const sy = ny + 1;
  const sz = nz + 1;
  const hmax = Math.max(hx, hy, hz);
  const vals = new Float32Array(sx * sy * sz);

  // ---- 1) 采样：先按块粗判 ----
  const bx = Math.ceil(nx / B);
  const by = Math.ceil(ny / B);
  const bz = Math.ceil(nz / B);
  const blockR = 0.5 * B * Math.sqrt(hx * hx + hy * hy + hz * hz);
  const skipR = 2.5 * blockR + hmax; // 安全系数：SDF 不是严格距离时也不会漏面
  const bval = new Float32Array(bx * by * bz);
  const bmark = new Uint8Array(bx * by * bz);
  for (let bk = 0; bk < bz; bk++) {
    for (let bj = 0; bj < by; bj++) {
      for (let bi = 0; bi < bx; bi++) {
        const d = sdf(
          bmin[0] + (bi * B + B * 0.5) * hx,
          bmin[1] + (bj * B + B * 0.5) * hy,
          bmin[2] + (bk * B + B * 0.5) * hz
        );
        const idx = bi + bx * (bj + by * bk);
        bval[idx] = d;
        bmark[idx] = Math.abs(d) > skipR ? 0 : 1;
      }
    }
  }
  // 跳过的块：整块填同一个值（符号正确即可）
  for (let bk = 0; bk < bz; bk++) {
    for (let bj = 0; bj < by; bj++) {
      for (let bi = 0; bi < bx; bi++) {
        const idx = bi + bx * (bj + by * bk);
        if (bmark[idx]) continue;
        const v = bval[idx];
        const i1 = Math.min(bi * B + B, nx);
        const j1 = Math.min(bj * B + B, ny);
        const k1 = Math.min(bk * B + B, nz);
        for (let k = bk * B; k <= k1; k++) {
          for (let j = bj * B; j <= j1; j++) {
            const row = sx * (j + sy * k);
            for (let i = bi * B; i <= i1; i++) vals[row + i] = v;
          }
        }
      }
    }
  }
  // 标记的块：精确采样
  for (let bk = 0; bk < bz; bk++) {
    for (let bj = 0; bj < by; bj++) {
      for (let bi = 0; bi < bx; bi++) {
        if (!bmark[bi + bx * (bj + by * bk)]) continue;
        const i1 = Math.min(bi * B + B, nx);
        const j1 = Math.min(bj * B + B, ny);
        const k1 = Math.min(bk * B + B, nz);
        for (let k = bk * B; k <= k1; k++) {
          const z = bmin[2] + k * hz;
          for (let j = bj * B; j <= j1; j++) {
            const y = bmin[1] + j * hy;
            const row = sx * (j + sy * k);
            for (let i = bi * B; i <= i1; i++) vals[row + i] = sdf(bmin[0] + i * hx, y, z);
          }
        }
      }
    }
  }

  // ---- 2) 顶点 ----
  const vidx = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const coff = [0, 1, sx, sx + 1, sx * sy, sx * sy + 1, sx * sy + sx, sx * sy + sx + 1];
  const cv = new Float64Array(8);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const base = i + sx * (j + sy * k);
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = vals[base + coff[c]];
          cv[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let px = 0;
        let py = 0;
        let pz = 0;
        let n = 0;
        for (let e = 0; e < 12; e++) {
          const a = EDGES[e][0];
          const b = EDGES[e][1];
          if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
          const va = cv[a];
          const vb = cv[b];
          const t = va / (va - vb);
          const pa = CORNER_OFF[a];
          const pb = CORNER_OFF[b];
          px += pa[0] + (pb[0] - pa[0]) * t;
          py += pa[1] + (pb[1] - pa[1]) * t;
          pz += pa[2] + (pb[2] - pa[2]) * t;
          n++;
        }
        vidx[i + nx * (j + ny * k)] = pos.length / 3;
        pos.push(bmin[0] + (i + px / n) * hx, bmin[1] + (j + py / n) * hy, bmin[2] + (k + pz / n) * hz);
      }
    }
  }
  const nvert = pos.length / 3;
  const positions = new Float32Array(pos);
  const normals = new Float32Array(nvert * 3);

  // ---- 3) 投影到等值面 + 梯度法线 ----
  const e = hmax * 0.35;
  const maxStep = hmax * 0.8;
  for (let v = 0; v < nvert; v++) {
    let x = positions[v * 3];
    let y = positions[v * 3 + 1];
    let z = positions[v * 3 + 2];
    let gx = 0;
    let gy = 1;
    let gz = 0;
    for (let it = 0; it <= project; it++) {
      const d1 = sdf(x + e, y - e, z - e);
      const d2 = sdf(x - e, y - e, z + e);
      const d3 = sdf(x - e, y + e, z - e);
      const d4 = sdf(x + e, y + e, z + e);
      gx = d1 - d2 - d3 + d4;
      gy = -d1 - d2 + d3 + d4;
      gz = -d1 + d2 - d3 + d4;
      const gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
      if (gl < 1e-12) break;
      gx /= gl;
      gy /= gl;
      gz /= gl;
      if (it === project) break;
      let st = sdf(x, y, z);
      if (st > maxStep) st = maxStep;
      else if (st < -maxStep) st = -maxStep;
      x -= gx * st;
      y -= gy * st;
      z -= gz * st;
    }
    if (nrm !== sdf) {
      const n1 = nrm(x + e, y - e, z - e);
      const n2 = nrm(x - e, y - e, z + e);
      const n3 = nrm(x - e, y + e, z - e);
      const n4 = nrm(x + e, y + e, z + e);
      const nx = n1 - n2 - n3 + n4;
      const ny = -n1 - n2 + n3 + n4;
      const nz = -n1 + n2 - n3 + n4;
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nl > 1e-12) {
        gx = nx / nl;
        gy = ny / nl;
        gz = nz / nl;
      }
    }
    positions[v * 3] = x;
    positions[v * 3 + 1] = y;
    positions[v * 3 + 2] = z;
    normals[v * 3] = gx;
    normals[v * 3 + 1] = gy;
    normals[v * 3 + 2] = gz;
  }

  // ---- 4) 四边形 ----
  const idx = [];
  let touched = false;
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) {
      if (!open) touched = true;
      return;
    }
    const ax = positions[a * 3];
    const ay = positions[a * 3 + 1];
    const az = positions[a * 3 + 2];
    const cx = positions[c * 3];
    const cy = positions[c * 3 + 1];
    const cz = positions[c * 3 + 2];
    const bx = positions[b * 3];
    const by = positions[b * 3 + 1];
    const bz = positions[b * 3 + 2];
    const dx = positions[d * 3];
    const dy = positions[d * 3 + 1];
    const dz = positions[d * 3 + 2];
    const ac = (ax - cx) * (ax - cx) + (ay - cy) * (ay - cy) + (az - cz) * (az - cz);
    const bd = (bx - dx) * (bx - dx) + (by - dy) * (by - dy) + (bz - dz) * (bz - dz);
    if (flip) {
      if (ac <= bd) idx.push(a, d, c, a, c, b);
      else idx.push(a, d, b, b, d, c);
    } else if (ac <= bd) idx.push(a, b, c, a, c, d);
    else idx.push(a, b, d, b, c, d);
  };
  // x 方向棱
  for (let k = 1; k < nz; k++) {
    for (let j = 1; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const v0 = vals[i + sx * (j + sy * k)];
        const v1 = vals[i + 1 + sx * (j + sy * k)];
        if (v0 < 0 === v1 < 0) continue;
        quad(
          vidx[i + nx * (j - 1 + ny * (k - 1))],
          vidx[i + nx * (j + ny * (k - 1))],
          vidx[i + nx * (j + ny * k)],
          vidx[i + nx * (j - 1 + ny * k)],
          !(v0 < 0)
        );
      }
    }
  }
  // y 方向棱
  for (let k = 1; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 1; i < nx; i++) {
        const v0 = vals[i + sx * (j + sy * k)];
        const v1 = vals[i + sx * (j + 1 + sy * k)];
        if (v0 < 0 === v1 < 0) continue;
        quad(
          vidx[i - 1 + nx * (j + ny * (k - 1))],
          vidx[i - 1 + nx * (j + ny * k)],
          vidx[i + nx * (j + ny * k)],
          vidx[i + nx * (j + ny * (k - 1))],
          !(v0 < 0)
        );
      }
    }
  }
  // z 方向棱
  for (let k = 0; k < nz; k++) {
    for (let j = 1; j < ny; j++) {
      for (let i = 1; i < nx; i++) {
        const v0 = vals[i + sx * (j + sy * k)];
        const v1 = vals[i + sx * (j + sy * (k + 1))];
        if (v0 < 0 === v1 < 0) continue;
        quad(
          vidx[i - 1 + nx * (j - 1 + ny * k)],
          vidx[i + nx * (j - 1 + ny * k)],
          vidx[i + nx * (j + ny * k)],
          vidx[i - 1 + nx * (j + ny * k)],
          !(v0 < 0)
        );
      }
    }
  }

  return { positions, normals, indices: new Uint32Array(idx), touched };
}

// 合并多个网格
export function mergeMeshes(list) {
  let nv = 0;
  let ni = 0;
  for (const m of list) {
    nv += m.positions.length / 3;
    ni += m.indices.length;
  }
  const positions = new Float32Array(nv * 3);
  const normals = new Float32Array(nv * 3);
  const indices = new Uint32Array(ni);
  let vo = 0;
  let io = 0;
  for (const m of list) {
    positions.set(m.positions, vo * 3);
    normals.set(m.normals, vo * 3);
    for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i] + vo;
    vo += m.positions.length / 3;
    io += m.indices.length;
  }
  return { positions, normals, indices };
}

// 网格自检：面法线与顶点法线是否一致（返回平均点积）、是否有退化三角形
export function meshStats(mesh) {
  const { positions: P, normals: N, indices: I } = mesh;
  let dot = 0;
  let deg = 0;
  const n = I.length / 3;
  for (let t = 0; t < n; t++) {
    const a = I[t * 3];
    const b = I[t * 3 + 1];
    const c = I[t * 3 + 2];
    const ux = P[b * 3] - P[a * 3];
    const uy = P[b * 3 + 1] - P[a * 3 + 1];
    const uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3];
    const vy = P[c * 3 + 1] - P[a * 3 + 1];
    const vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy;
    const fy = uz * vx - ux * vz;
    const fz = ux * vy - uy * vx;
    const fl = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (fl < 1e-12) {
      deg++;
      continue;
    }
    const nx = N[a * 3] + N[b * 3] + N[c * 3];
    const ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1];
    const nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    dot += (fx * nx + fy * ny + fz * nz) / (fl * Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-20);
  }
  return { tris: n, verts: P.length / 3, winding: dot / Math.max(1, n - deg), degenerate: deg };
}
