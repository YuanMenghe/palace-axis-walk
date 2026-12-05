// 太和门铜狮（雄：右前足踏绣球；雌：左前足抚仰面幼狮）
// 形体坐标：y=0 为铜座顶面，+Z 为正面，单位米；狮高约 1.8 m。
import {
  sphere,
  ellipsoid,
  capsule,
  roundCone,
  rbox,
  torus,
  plane,
  spheres,
  union,
  sunion,
  sub,
  inter,
  culled,
  mirrorX,
  xform,
  exclude,
  norm3,
} from './sdf.js';

const DEG = Math.PI / 180;

// 铜座：宽 1.34 × 高 0.6 × 深 1.8 的矩形须弥座式线脚
export const LION_BASE = {
  w: 1.34,
  h: 0.6,
  d: 1.8,
  profile: [
    [0.0, 0.0],
    [0.0, 0.09],
    [0.035, 0.12],
    [0.035, 0.17],
    [0.0, 0.2],
    [-0.03, 0.24],
    [-0.03, 0.36],
    [0.0, 0.4],
    [0.03, 0.44],
    [0.03, 0.5],
    [0.0, 0.53],
    [0.02, 0.56],
    [0.02, 0.6],
  ],
};

// 椭球面上按经纬网格布卷毛。rows: [极角(度), 起始方位角, 终止方位角, 是否错缝]
// 方位角绕 y 轴，0 = +Z（正面），向 +X 增大。返回 [x, y, z, r, nx, ny, nz]
function curlsOnEllipsoid(c, r3, rows, spacing, rad, embed) {
  const out = [];
  const R = (r3[0] + r3[1] + r3[2]) / 3;
  for (const [phiDeg, th0Deg, th1Deg, alt] of rows) {
    const phi = phiDeg * DEG;
    const arc = (th1Deg - th0Deg) * DEG * Math.sin(phi) * R;
    const n = Math.max(1, Math.round(arc / spacing));
    for (let i = 0; i < n; i++) {
      const th = (th0Deg + ((th1Deg - th0Deg) * (i + (alt ? 1 : 0.5))) / n) * DEG;
      const sp = Math.sin(phi);
      const dx = Math.sin(th) * sp;
      const dy = Math.cos(phi);
      const dz = Math.cos(th) * sp;
      let nx = dx / r3[0];
      let ny = dy / r3[1];
      let nz = dz / r3[2];
      const nl = Math.hypot(nx, ny, nz);
      nx /= nl;
      ny /= nl;
      nz /= nl;
      out.push([c[0] + r3[0] * dx - nx * embed, c[1] + r3[1] * dy - ny * embed, c[2] + r3[2] * dz - nz * embed, rad, nx, ny, nz]);
    }
  }
  return out;
}

// 椭球前侧（朝 +Z 的弧面）上按高度布卷毛
function curlsOnFront(c, r3, ys, thHalfDeg, spacing, rad, embed) {
  const out = [];
  for (const y of ys) {
    const t = (y - c[1]) / r3[1];
    const s = Math.sqrt(Math.max(0, 1 - t * t));
    const arc = 2 * thHalfDeg * DEG * s * ((r3[0] + r3[2]) / 2);
    const n = Math.max(1, Math.round(arc / spacing));
    for (let i = 0; i < n; i++) {
      const th = (-thHalfDeg + (2 * thHalfDeg * (i + 0.5)) / n) * DEG;
      const px = c[0] + r3[0] * s * Math.sin(th);
      const pz = c[2] + r3[2] * s * Math.cos(th);
      let nx = (px - c[0]) / (r3[0] * r3[0]);
      let ny = (y - c[1]) / (r3[1] * r3[1]);
      let nz = (pz - c[2]) / (r3[2] * r3[2]);
      const nl = Math.hypot(nx, ny, nz);
      nx /= nl;
      ny /= nl;
      nz /= nl;
      out.push([px - nx * embed, y - ny * embed, pz - nz * embed, rad, nx, ny, nz]);
    }
  }
  return out;
}

// 卷毛：球 + 顶部小凹窝（远看像螺髻）
function makeCurls(list) {
  const balls = list.map(([x, y, z, r]) => [x, y, z, r]);
  const dents = list.map(([x, y, z, r, nx, ny, nz]) => [x + nx * (r + r * 0.24), y + ny * (r + r * 0.24), z + nz * (r + r * 0.24), r * 0.62]);
  return sub(spheres(balls), spheres(dents));
}

// 扁带状圆环（绶带）：rRadial 为径向厚度，rAxial 为沿轴向的宽度
function band(c, axis, R, rRadial, rAxial) {
  const t = torus(c, axis, R, 1);
  const cx = c[0];
  const cy = c[1];
  const cz = c[2];
  const nx = axis[0];
  const ny = axis[1];
  const nz = axis[2];
  const ir = 1 / rRadial;
  const ia = 1 / rAxial;
  const rmin = Math.min(rRadial, rAxial);
  return (x, y, z) => {
    const px = x - cx;
    const py = y - cy;
    const pz = z - cz;
    const h = px * nx + py * ny + pz * nz;
    const qx = px - nx * h;
    const qy = py - ny * h;
    const qz = pz - nz * h;
    const d = (Math.sqrt(qx * qx + qy * qy + qz * qz) - R) * ir;
    const e = h * ia;
    return (Math.sqrt(d * d + e * e) - 1) * rmin;
  };
}

// 绣球：球体 + 三道绶带 + 八方镂空孔
function embroideredBall(c, r) {
  const bands = union(
    torus(c, [1, 0, 0], r, 0.018),
    torus(c, [0, 1, 0], r, 0.018),
    torus(c, [0, 0, 1], r, 0.018)
  );
  const l = Math.sqrt(3);
  const holes = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    holes.push([c[0] + (sx / l) * r, c[1] + (sy / l) * r, c[2] + (sz / l) * r, r * 0.3]);
  }
  return sub(sunion(0.012, sphere(c, r - 0.008), bands), spheres(holes));
}

// 仰面幼狮（雌狮左前足下）：头朝前、四爪朝天，口衔母狮爪尖
function cub(x) {
  return sunion(
    0.035,
    ellipsoid([x + 0.03, 0.135, 0.52], [0.16, 0.13, 0.25], [0, 0.12, 0]), // 身（仰面）
    sphere([x + 0.05, 0.215, 0.775], 0.118), // 头
    ellipsoid([x + 0.06, 0.265, 0.875], [0.06, 0.046, 0.048]), // 吻
    sphere([x - 0.045, 0.335, 0.74], 0.036),
    sphere([x + 0.15, 0.335, 0.74], 0.036), // 耳
    capsule([x - 0.07, 0.2, 0.66], [x - 0.15, 0.33, 0.7], 0.04),
    capsule([x + 0.17, 0.2, 0.66], [x + 0.25, 0.33, 0.7], 0.04), // 前爪
    capsule([x - 0.08, 0.16, 0.36], [x - 0.16, 0.3, 0.31], 0.044),
    capsule([x + 0.17, 0.16, 0.36], [x + 0.25, 0.3, 0.31], 0.044), // 后爪
    capsule([x + 0.03, 0.11, 0.28], [x + 0.1, 0.19, 0.17], 0.032) // 尾
  );
}

export function makeLion({ female = false } = {}) {
  const s = female ? 1 : -1; // 抬起的前足：雄狮右足（-x），雌狮左足（+x）
  const yaw = s * 0.13; // 头略偏向抬起的那只爪
  const pawY = female ? 0.355 : 0.445; // 抬起的前爪高度：踏球高、抚幼狮低
  const pawZ = female ? 0.5 : 0.52;
  const legX = 0.29;

  // ---------------- 躯干 ----------------
  const trunk = culled(
    [0, 0.68, -0.1],
    1.15,
    0.25,
    sunion(
      0.1,
      ellipsoid([0, 0.35, -0.37], [0.42, 0.35, 0.43]), // 臀
      roundCone([0, 0.42, -0.46], [0, 1.06, -0.04], 0.33, 0.33), // 背
      ellipsoid([0, 1.0, 0.15], [0.41, 0.43, 0.35]), // 胸
      ellipsoid([0, 0.6, 0.06], [0.35, 0.33, 0.31]), // 腹
      mirrorX(sphere([0.27, 1.06, 0.13], 0.22)), // 肩
      mirrorX(ellipsoid([0.37, 0.31, -0.2], [0.2, 0.31, 0.4], [0.15, 0, 0])), // 胯
      roundCone([0, 1.1, 0.14], [0, 1.36, 0.22], 0.33, 0.31) // 颈
    )
  );

  // ---------------- 前后足 ----------------
  const paw = (c) =>
    sunion(
      0.03,
      ellipsoid(c, [0.17, 0.1, 0.2]),
      ...[-1.5, -0.5, 0.5, 1.5].map((k) => sphere([c[0] + k * 0.075, c[1] - 0.035, c[2] + 0.17], 0.06))
    );
  const frontLeg = (x, raised) => {
    const ankle = raised ? [x, pawY + 0.1, pawZ - 0.08] : [x, 0.22, 0.42];
    const pc = raised ? [x, pawY, pawZ] : [x, 0.1, 0.5];
    return culled(
      [x, 0.6, 0.38],
      0.78,
      0.2,
      sunion(0.06, roundCone([x, 1.0, 0.25], ankle, 0.19, 0.165), capsule([x, 0.72, 0.34], [x, 0.34, 0.42], 0.172), paw(pc))
    );
  };
  const hindPaw = (x) =>
    culled(
      [x, 0.1, 0.24],
      0.34,
      0.15,
      sunion(
        0.03,
        ellipsoid([x, 0.085, 0.22], [0.13, 0.085, 0.2]),
        ...[-1.5, -0.5, 0.5, 1.5].map((k) => sphere([x + k * 0.058, 0.055, 0.39], 0.048))
      )
    );
  const legs = union(frontLeg(legX, false), frontLeg(-legX, s < 0), hindPaw(0.38), hindPaw(-0.38));
  // 雄狮右前足下的绣球 / 雌狮左前足下的幼狮
  const under = female ? cub(s * 0.3) : embroideredBall([s * 0.29, 0.185, 0.47], 0.185);

  // ---------------- 尾（火焰状卷毛簇，贴着背上卷）----------------
  const TAIL = [
    [0, 0.28, -0.76],
    [0, 0.64, -0.8],
    [0, 0.83, -0.68],
    [0, 1.02, -0.55],
    [0, 1.16, -0.43],
  ];
  const tailBody = culled(
    [0, 0.72, -0.66],
    0.66,
    0.2,
    sunion(
      0.08,
      roundCone(TAIL[0], TAIL[1], 0.14, 0.125),
      roundCone(TAIL[1], TAIL[2], 0.125, 0.105),
      roundCone(TAIL[2], TAIL[3], 0.105, 0.085),
      roundCone(TAIL[3], TAIL[4], 0.085, 0.06)
    )
  );
  // 沿尾轴取点：t 为沿轴位置（0 尾根、1 尾梢），off 为外法向偏移，side 为侧向偏移
  const tailAt = (t, off, side) => {
    const n = TAIL.length - 1;
    const f = Math.min(n - 1e-6, Math.max(0, t * n));
    const i = Math.floor(f);
    const u = f - i;
    const a = TAIL[i];
    const b = TAIL[i + 1];
    const ty = b[1] - a[1];
    const tz = b[2] - a[2];
    const tl = Math.hypot(ty, tz) || 1;
    const ny = tz / tl;
    const nz = -ty / tl;
    return [side, a[1] + ty * u + ny * off, a[2] + tz * u + nz * off, 0, ny, nz];
  };
  const tailCurlList = [];
  for (const [t, off, r] of [
    [0.97, 0.07, 0.072],
    [0.79, 0.09, 0.07],
    [0.61, 0.1, 0.068],
    [0.43, 0.1, 0.066],
    [0.25, 0.1, 0.062],
  ]) {
    const c = tailAt(t, off, 0);
    tailCurlList.push([c[0], c[1], c[2], r, 0, c[4], c[5]]);
  }
  for (const [t, off] of [
    [0.88, 0.06],
    [0.7, 0.065],
    [0.52, 0.065],
  ]) {
    for (const sx of [-1, 1]) {
      const c = tailAt(t, off, sx * 0.118);
      tailCurlList.push([c[0], c[1], c[2], 0.062, sx * 0.62, c[4] * 0.78, c[5] * 0.78]);
    }
  }
  const tailCurls = makeCurls(tailCurlList);

  // ---------------- 头 ----------------
  const skull = ellipsoid([0, 1.49, 0.27], [0.34, 0.31, 0.32]);
  const jowls = mirrorX(sphere([0.215, 1.37, 0.45], 0.155));
  const muzzle = rbox([0, 1.375, 0.56], [0.185, 0.105, 0.11], 0.085);
  const bridge = capsule([0, 1.5, 0.56], [0, 1.44, 0.67], 0.078);
  const nose = ellipsoid([0, 1.43, 0.73], [0.105, 0.058, 0.05]);
  const lips = mirrorX(capsule([0.03, 1.385, 0.78], [0.16, 1.33, 0.665], 0.04));
  const brows = mirrorX(capsule([0.04, 1.6, 0.63], [0.245, 1.645, 0.51], 0.054));
  const eyes = mirrorX(sphere([0.145, 1.528, 0.605], 0.068));
  const jaw = ellipsoid([0, 1.24, 0.56], [0.16, 0.062, 0.15]);
  const chin = sphere([0, 1.2, 0.62], 0.068);
  const earR = [0, 0, -0.28];
  const ears = mirrorX(
    sub(ellipsoid([0.31, 1.7, 0.19], [0.075, 0.125, 0.045], earR), ellipsoid([0.305, 1.705, 0.235], [0.045, 0.085, 0.03], earR), 0.01)
  );
  let head = sunion(0.05, skull, jowls, muzzle, bridge, nose, lips, brows, eyes, jaw, chin, ears);
  // 张口（露出下颌）与鼻孔
  head = sub(head, union(ellipsoid([0, 1.305, 0.72], [0.145, 0.052, 0.16]), mirrorX(sphere([0.048, 1.415, 0.775], 0.024))), 0.012);
  // 口含珠
  head = union(head, sphere([0, 1.305, 0.625], 0.066));
  head = culled([0, 1.42, 0.26], 0.72, 0.2, head);

  // ---------------- 卷毛（螺髻）----------------
  const MC = [0, 1.48, 0.14]; // 头部鬃毛椭球中心
  const MR = [0.42, 0.4, 0.34];
  const BC = [0, 1.2, 0.17]; // 胸前鬃毛椭球中心
  const BR = [0.43, 0.26, 0.31];
  const headRows = [];
  for (let phi = 10; phi <= 130; phi += 20) {
    const gap = phi > 52 ? 62 : 0; // 面部留空
    headRows.push([phi, gap, 360 - gap, Math.round(phi / 20) % 2 === 0]);
  }
  const earC = [0.31, 1.7, 0.19];
  const maneList = curlsOnEllipsoid(MC, MR, headRows, 0.115, 0.064, 0.014).filter(
    (c) => Math.hypot(c[0] - earC[0], c[1] - earC[1], c[2] - earC[2]) > 0.13 && Math.hypot(c[0] + earC[0], c[1] - earC[1], c[2] - earC[2]) > 0.13
  );
  // 发际线（眉上）与两颊的卷毛
  const faceCurls = [];
  for (let i = -2; i <= 2; i++) {
    faceCurls.push([i * 0.092, 1.7 - Math.abs(i) * 0.014, 0.5 - Math.abs(i) * 0.022, 0.06, 0, 0.5, 0.87]);
  }
  for (const sx of [-1, 1]) {
    faceCurls.push([sx * 0.3, 1.46, 0.5, 0.058, sx * 0.62, 0.2, 0.76]);
    faceCurls.push([sx * 0.315, 1.36, 0.46, 0.058, sx * 0.75, 0.0, 0.66]);
    faceCurls.push([sx * 0.295, 1.26, 0.47, 0.056, sx * 0.68, -0.25, 0.69]);
  }
  const bibList = curlsOnFront(BC, BR, [1.34, 1.22, 1.1], 100, 0.115, 0.062, 0.014);

  // ---------------- 颈铃与绶带 ----------------
  // 绶带：贴着胸肩表面的一圈带子（躯干表面外扩的一层薄壳，水平截成 9 cm 宽，向两侧渐隐）
  const collar = (x, y, z) => {
    const fade = Math.min(1, Math.max(0, (z + 0.05) / 0.25));
    const d = trunk(x, y, z);
    const shell = Math.max(d - 0.034 * fade, -d - 0.006);
    const slab = Math.abs(y - 1.03) - 0.045;
    // 平滑交集：带子的上下缘略带圆角
    const k = 0.045;
    const h = Math.max(k - Math.abs(shell - slab), 0) / k;
    return Math.max(shell, slab) + h * h * k * 0.25;
  };
  const bow = union(
    ellipsoid([0.078, 1.035, 0.535], [0.078, 0.05, 0.03], [0, 0.25, 0.35]),
    ellipsoid([-0.078, 1.035, 0.535], [0.078, 0.05, 0.03], [0, -0.25, -0.35]),
    sphere([0, 1.03, 0.548], 0.034)
  );
  const bellBody = sub(sphere([0, 0.895, 0.545], 0.084), rbox([0, 0.825, 0.56], [0.075, 0.026, 0.095], 0.01), 0.008);
  const bellTop = torus([0, 0.985, 0.545], [0, 0, 1], 0.025, 0.013);
  const bell = sunion(0.012, bellBody, bellTop, bow);

  // ---------------- 组装 ----------------
  // 头整体略偏转（雄狮头偏右、雌狮头偏左）
  const pivot = [0, 1.3, 0.2];
  const rot = [0, yaw, 0];
  const headR = xform(head, pivot, rot);
  const maneR = xform(
    sunion(0.025, ellipsoid(MC, MR), ellipsoid(BC, BR), makeCurls(maneList.concat(faceCurls, bibList)), collar),
    pivot,
    rot
  );
  const bellR = xform(bell, pivot, rot);

  // 完整体形（不含卷毛）
  const rest = inter(
    sunion(0.07, trunk, legs, under, tailBody, headR),
    plane([0, -1, 0], 0.012) // 底面略沉入铜座
  );
  const tailFull = sunion(0.03, rest, tailCurls);

  // 细网格的盒（形体坐标）
  const BOX = {
    head: [[-0.5, 1.1, 0.1], [0.5, 1.9, 0.86]],
    face: [[-0.23, 1.15, 0.38], [0.23, 1.67, 0.86]],
    mane: [[-0.6, 0.86, -0.34], [0.6, 1.92, 0.6]],
    bell: [[-0.17, 0.78, 0.42], [0.17, 1.1, 0.68]],
    paws: [[-0.56, -0.04, 0.26], [0.56, 0.48, 0.94]],
    tail: [[-0.26, 0.36, -1.02], [0.26, 1.3, -0.4]],
  };

  const parts = [
    { name: 'body', cell: 0.044, box: null, sdf: exclude(rest, [BOX.head, BOX.paws, BOX.tail]) },
    { name: 'head', cell: 0.023, box: BOX.head, sdf: exclude(headR, [BOX.face], 0.02) },
    { name: 'face', cell: 0.0145, box: BOX.face, sdf: headR },
    { name: 'mane', cell: 0.03, box: BOX.mane, sdf: maneR },
    // 铃铛是贴在胸前的独立形体，不需要粗网格让位
    { name: 'bell', cell: 0.012, box: BOX.bell, sdf: bellR },
    { name: 'paws', cell: 0.021, box: BOX.paws, sdf: rest },
    { name: 'tail', cell: 0.024, box: BOX.tail, sdf: tailFull },
  ];

  // 形体整体前移并缩到 1.8 m 高，使包围盒在铜座上居中（通高约 2.4 m）
  return { baseH: 0.6, base: LION_BASE, shift: [0, 0, 0.1], scale: 0.93, parts, hint: { min: [-0.78, -0.08, -1.1], max: [0.78, 2.0, 0.95] } };
}
