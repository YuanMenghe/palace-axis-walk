// 掐丝珐琅缠枝莲纹象耳炉（元，故宫博物院藏，故 00119789）
// 形制：铜胎掐丝珐琅，圆形，鼓腹，象首卷鼻耳，圈足；颈部浅蓝釉地饰黄、白、红、紫四色菊花十二朵，
// 腹部宝蓝釉地饰红、白、黄三色缠枝莲花六朵，其下饰莲瓣纹一周；口沿与足部鎏金，炉内为錾花铜胆。
// 尺寸：通高 13.9 厘米，口径 16 厘米，足径 13.5 厘米。
import * as THREE from 'three';
import { makeCanvas, canvasTexture, heightToNormalCanvas } from '../core/texgen.js';
import { RNG } from '../core/rng.js';
import { sphere, torus } from '../core/geo.js';
import { cached, mesh, latheArc, tubeMetric, ellipsoid, giltMaterial } from './relicUtil.js';

// 外壁轮廓（自下而上）：足壁 → 鼓腹 → 颈
const PROF = [
  [0.0672, 0.006],
  [0.0668, 0.013],
  [0.0665, 0.02],
  [0.068, 0.0235],
  [0.0745, 0.031],
  [0.083, 0.043],
  [0.089, 0.055],
  [0.0915, 0.066],
  [0.09, 0.078],
  [0.086, 0.089],
  [0.0805, 0.0965],
  [0.078, 0.1],
  [0.077, 0.11],
  [0.0775, 0.12],
  [0.079, 0.128],
  [0.08, 0.132],
];
const ARC = [0];
for (let i = 1; i < PROF.length; i++) {
  ARC.push(ARC[i - 1] + Math.hypot(PROF[i][0] - PROF[i - 1][0], PROF[i][1] - PROF[i - 1][1]));
}
const TOTAL = ARC[ARC.length - 1];
const TW = 2048;
const TH = 512;
const PPM = TH / TOTAL; // 像素 / 米
const Y = (i) => ARC[i] * PPM; // 第 i 个轮廓点在贴图上的高度（自下而上）

const PAL = {
  color: {
    sapphire: '#1b3d8c',
    lightblue: '#6fa6c6',
    turquoise: '#2a8c88',
    red: '#b42c1c',
    white: '#ebe4d2',
    yellow: '#dfae2c',
    purple: '#77368a',
    green: '#2c8458',
    line: '#d8b048',
    lw: 2.4,
  },
  height: {
    sapphire: '#585858',
    lightblue: '#585858',
    turquoise: '#585858',
    red: '#606060',
    white: '#666666',
    yellow: '#5e5e5e',
    purple: '#5c5c5c',
    green: '#626262',
    line: '#f4f4f4',
    lw: 2.6,
  },
  // R=AO, G=粗糙度, B=金属度：釉面光滑非金属，掐丝为镀金铜丝
  arm: {
    sapphire: 'rgb(255,44,0)',
    lightblue: 'rgb(255,44,0)',
    turquoise: 'rgb(255,44,0)',
    red: 'rgb(255,48,0)',
    white: 'rgb(255,52,0)',
    yellow: 'rgb(255,46,0)',
    purple: 'rgb(255,46,0)',
    green: 'rgb(255,46,0)',
    line: 'rgb(255,84,255)',
    lw: 2.6,
  },
};

function stroke(ctx, P) {
  ctx.strokeStyle = P.line;
  ctx.lineWidth = P.lw;
  ctx.stroke();
}

function pointedPetal(ctx, cx, cy, a, r0, r1, fill, P, w = 0.3) {
  const pt = (ang, r) => [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
  const d = r1 - r0;
  ctx.beginPath();
  ctx.moveTo(...pt(a, r0));
  ctx.bezierCurveTo(...pt(a - w, r0 + d * 0.35), ...pt(a - w * 0.55, r1 - d * 0.22), ...pt(a, r1));
  ctx.bezierCurveTo(...pt(a + w * 0.55, r1 - d * 0.22), ...pt(a + w, r0 + d * 0.35), ...pt(a, r0));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  stroke(ctx, P);
}

// 缠枝莲花（俯视：外八瓣 + 内八瓣 + 莲蓬）
function lotus(ctx, cx, cy, r, P, outer, inner) {
  for (let i = 0; i < 8; i++) pointedPetal(ctx, cx, cy, (i * Math.PI) / 4, r * 0.3, r, outer, P, 0.34);
  for (let i = 0; i < 8; i++) pointedPetal(ctx, cx, cy, (i * Math.PI) / 4 + Math.PI / 8, r * 0.18, r * 0.6, inner, P, 0.3);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = P.yellow;
  ctx.fill();
  stroke(ctx, P);
  ctx.fillStyle = P.line;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r * 0.13, cy + Math.sin(a) * r * 0.13, r * 0.04, 0, Math.PI * 2);
    ctx.fill();
  }
}

// 菊花（细长花瓣）
function chrysanth(ctx, cx, cy, r, P, col, center) {
  const n = 18;
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((i / n) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(r * 0.22, 0);
    ctx.quadraticCurveTo(r * 0.62, -r * 0.115, r, 0);
    ctx.quadraticCurveTo(r * 0.62, r * 0.115, r * 0.22, 0);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = P.line;
    ctx.lineWidth = P.lw * 0.8;
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.27, 0, Math.PI * 2);
  ctx.fillStyle = center;
  ctx.fill();
  stroke(ctx, P);
}

function curlLeaf(ctx, x, y, a, s, P, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(s * 0.3, -s * 0.5, s * 0.9, -s * 0.45, s, -s * 0.05);
  ctx.bezierCurveTo(s * 0.95, s * 0.2, s * 0.6, s * 0.1, s * 0.62, -s * 0.08);
  ctx.bezierCurveTo(s * 0.5, s * 0.25, s * 0.15, s * 0.3, 0, 0);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  stroke(ctx, P);
  ctx.restore();
}

function meander(ctx, x, y, w, h, P) {
  const p = [
    [0.06, 1],
    [0.06, 0.04],
    [0.94, 0.04],
    [0.94, 0.96],
    [0.26, 0.96],
    [0.26, 0.3],
    [0.74, 0.3],
    [0.74, 0.7],
    [0.46, 0.7],
    [0.46, 0.5],
    [0.6, 0.5],
  ];
  ctx.beginPath();
  p.forEach(([u, v], i) => (i ? ctx.lineTo(x + u * w, y + v * h) : ctx.moveTo(x + u * w, y + v * h)));
  stroke(ctx, P);
}

function paintEnamel(ctx, W, H, mode) {
  const P = PAL[mode];
  const rng = new RNG(6180);
  ctx.save();
  ctx.translate(0, H);
  ctx.scale(1, -1); // y 自下而上 = 沿轮廓的弧长
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const yFoot = Y(2); // 足壁顶
  const yPetal0 = Y(3) + 4;
  const yPetal1 = yPetal0 + 72;
  const yBelly0 = yPetal1;
  const yBelly1 = Y(10) - 4;
  const yNeck0 = Y(11) + 4;
  const yNeck1 = H;

  // ---- 底色 ----
  ctx.fillStyle = P.sapphire;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = P.turquoise;
  ctx.fillRect(0, 0, W, yFoot + 12);
  ctx.fillStyle = P.lightblue;
  ctx.fillRect(0, yNeck0 - 10, W, H - yNeck0 + 10);

  // ---- 足壁：回纹一周 ----
  const mu = W / 48;
  ctx.strokeStyle = P.line;
  ctx.lineWidth = P.lw;
  for (let i = 0; i < 48; i++) meander(ctx, i * mu + 4, 8, mu - 8, yFoot - 14, P);

  // ---- 莲瓣纹一周 ----
  const np = 24;
  const pw = W / np;
  for (let i = 0; i < np; i++) {
    const x = i * pw;
    const h = yPetal1 - yPetal0;
    ctx.beginPath();
    ctx.moveTo(x + 2, yPetal0);
    ctx.bezierCurveTo(x + 2, yPetal0 + h * 0.6, x + pw * 0.28, yPetal1 - 8, x + pw / 2, yPetal1);
    ctx.bezierCurveTo(x + pw * 0.72, yPetal1 - 8, x + pw - 2, yPetal0 + h * 0.6, x + pw - 2, yPetal0);
    ctx.closePath();
    ctx.fillStyle = i % 3 === 0 ? P.white : i % 3 === 1 ? P.red : P.yellow;
    ctx.fill();
    stroke(ctx, P);
    ctx.beginPath();
    ctx.moveTo(x + pw * 0.26, yPetal0);
    ctx.bezierCurveTo(x + pw * 0.26, yPetal0 + h * 0.45, x + pw * 0.4, yPetal1 - 20, x + pw / 2, yPetal1 - 14);
    ctx.bezierCurveTo(x + pw * 0.6, yPetal1 - 20, x + pw * 0.74, yPetal0 + h * 0.45, x + pw * 0.74, yPetal0);
    ctx.closePath();
    ctx.fillStyle = i % 3 === 0 ? P.lightblue : i % 3 === 1 ? P.yellow : P.red;
    ctx.fill();
    stroke(ctx, P);
  }

  // ---- 腹部：缠枝莲花六朵 ----
  const nL = 6;
  const lx = W / nL;
  const yc = (yBelly0 + yBelly1) / 2 + 4;
  const amp = (yBelly1 - yBelly0) * 0.3;
  // 主茎：绿釉地 + 两侧掐丝
  const stemPath = () => {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const y = yc + amp * Math.sin((Math.PI * (x - lx / 2)) / lx);
      if (x) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  };
  stemPath();
  ctx.strokeStyle = P.line;
  ctx.lineWidth = 12;
  ctx.stroke();
  stemPath();
  ctx.strokeStyle = P.green;
  ctx.lineWidth = 7;
  ctx.stroke();
  // 卷叶（主茎的波峰 / 波谷）
  for (let i = 0; i < nL; i++) {
    const x = i * lx;
    const s = -Math.cos(Math.PI * i) > 0 ? 1 : -1;
    const y = yc + s * amp;
    curlLeaf(ctx, x, y, s > 0 ? 0.5 : -0.5, 58, P, P.green);
    curlLeaf(ctx, x + 16, y, s > 0 ? 2.5 : -2.5, 50, P, P.green);
    curlLeaf(ctx, x - 34, yc + s * amp * 0.5, s > 0 ? -0.9 : 0.9, 38, P, P.green);
    curlLeaf(ctx, x + 40, yc + s * amp * 0.55, s > 0 ? 2.0 : -2.0, 34, P, P.green);
  }
  const cols = [
    [P.red, P.white],
    [P.white, P.red],
    [P.yellow, P.red],
  ];
  for (let i = 0; i < nL; i++) lotus(ctx, i * lx + lx / 2, yc, 86, P, cols[i % 3][0], cols[i % 3][1]);

  // ---- 颈部：四色菊花十二朵 ----
  const nC = 12;
  const cxw = W / nC;
  const ycn = (yNeck0 + yNeck1) / 2 + 2;
  const ccols = [P.yellow, P.white, P.red, P.purple];
  for (let i = 0; i < nC; i++) {
    chrysanth(ctx, i * cxw + cxw / 2, ycn, 52, P, ccols[i % 4], i % 4 === 0 ? P.red : P.yellow);
    // 花间小叶
    curlLeaf(ctx, i * cxw + 6, ycn - 40, 0.4, 26, P, P.green);
    curlLeaf(ctx, i * cxw + cxw - 6, ycn + 40, Math.PI + 0.4, 26, P, P.green);
  }

  // ---- 弦纹（掐丝镀金） ----
  ctx.fillStyle = P.line;
  for (const y of [yFoot + 6, yPetal0 - 4, yBelly1 + 4, yNeck0 - 4]) ctx.fillRect(0, y - 2, W, 4);

  // ---- 釉面变化 ----
  if (mode === 'color') {
    for (let i = 0; i < 900; i++) {
      const x = rng.range(0, W);
      const y = rng.range(0, H);
      const r = rng.range(3, 16);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const c = rng.chance(0.5) ? '255,255,255' : '0,0,20';
      g.addColorStop(0, `rgba(${c},0.07)`);
      g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(20,20,30,${rng.range(0.05, 0.16)})`;
      ctx.beginPath();
      ctx.arc(rng.range(0, W), rng.range(0, H), rng.range(0.6, 1.8), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function canvasToHeight(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const hf = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) hf[i] = d[i * 4] / 255;
  return hf;
}

// 錾花铜胆的纹样（菱格 + 小团花）
function chasedTextures() {
  const S = 512;
  const h = makeCanvas(S, S);
  const hx = h.getContext('2d');
  hx.fillStyle = '#808080';
  hx.fillRect(0, 0, S, S);
  hx.strokeStyle = '#d0d0d0';
  hx.lineWidth = 3;
  const n = 8;
  const d = S / n;
  for (let i = -n; i < n * 2; i++) {
    hx.beginPath();
    hx.moveTo(i * d, 0);
    hx.lineTo(i * d + S, S);
    hx.stroke();
    hx.beginPath();
    hx.moveTo(i * d, 0);
    hx.lineTo(i * d - S, S);
    hx.stroke();
  }
  hx.fillStyle = '#e8e8e8';
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      hx.beginPath();
      hx.arc(i * d, j * d, 7, 0, Math.PI * 2);
      hx.fill();
      hx.beginPath();
      hx.arc(i * d + d / 2, j * d + d / 2, 7, 0, Math.PI * 2);
      hx.fill();
    }
  }
  const col = makeCanvas(S, S);
  const cx = col.getContext('2d');
  cx.fillStyle = '#a8673c';
  cx.fillRect(0, 0, S, S);
  cx.globalAlpha = 0.55;
  cx.drawImage(h, 0, 0);
  cx.globalCompositeOperation = 'multiply';
  cx.fillStyle = '#c98a5a';
  cx.fillRect(0, 0, S, S);
  return {
    map: canvasTexture(col, { srgb: true }),
    normal: canvasTexture(heightToNormalCanvas(canvasToHeight(h), S, S, 4)),
  };
}

function textures() {
  return cached('censer.tex', () => {
    const mk = (mode) => {
      const c = makeCanvas(TW, TH);
      paintEnamel(c.getContext('2d'), TW, TH, mode);
      return c;
    };
    const col = mk('color');
    const hgt = mk('height');
    const arm = mk('arm');
    const half = (src, sx, fn) => {
      const c = makeCanvas(TW / 2, TH);
      c.getContext('2d').drawImage(src, sx, 0, TW / 2, TH, 0, 0, TW / 2, TH);
      return fn(c);
    };
    const colTex = (sx) => half(col, sx, (c) => canvasTexture(c, { srgb: true, repeat: false, aniso: 16 }));
    const norTex = (sx) =>
      half(hgt, sx, (c) => canvasTexture(heightToNormalCanvas(canvasToHeight(c), TW / 2, TH, 4), { repeat: false, aniso: 16 }));
    const armTex = (sx) => half(arm, sx, (c) => canvasTexture(c, { repeat: false, aniso: 8 }));
    return {
      colF: colTex(0),
      colB: colTex(TW / 2),
      norF: norTex(0),
      norB: norTex(TW / 2),
      armF: armTex(0),
      armB: armTex(TW / 2),
      chased: chasedTextures(),
    };
  });
}

function materials() {
  return cached('censer.mat', () => {
    const T = textures();
    const enamel = (map, normalMap, arm) =>
      new THREE.MeshStandardMaterial({
        map,
        normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: arm,
        metalnessMap: arm,
        aoMap: arm,
        roughness: 1,
        metalness: 1,
        envMapIntensity: 1.15,
      });
    const copper = new THREE.MeshStandardMaterial({
      map: T.chased.map,
      normalMap: T.chased.normal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      metalness: 1,
      roughness: 0.44,
      envMapIntensity: 1.1,
    });
    return {
      enamelF: enamel(T.colF, T.norF, T.armF),
      enamelB: enamel(T.colB, T.norB, T.armB),
      gilt: giltMaterial({ color: 0xc9963a, rough: 0.42, seed: 23, bump: 0.6, env: 1.3 }),
      copper,
      eye: new THREE.MeshStandardMaterial({ color: 0x16110c, roughness: 0.3, metalness: 0.3 }),
    };
  });
}

// 象首卷鼻耳（局部坐标：+X 朝外）
function elephantHandle(Mt) {
  const { gilt } = Mt;
  const grp = new THREE.Group();
  const head = ellipsoid(0.0122, 0.0116, 0.0134, 20, 14);
  head.translate(0.0908, 0.1128, 0);
  grp.add(mesh(head, gilt));
  const face = ellipsoid(0.0088, 0.0086, 0.0092, 16, 12);
  face.translate(0.0968, 0.1068, 0);
  grp.add(mesh(face, gilt));
  for (const s of [1, -1]) {
    const ear = ellipsoid(0.0034, 0.0098, 0.0076, 12, 10);
    ear.rotateY(s * 0.6);
    ear.translate(0.0878, 0.1160, s * 0.0160);
    grp.add(mesh(ear, gilt));
  }
  // 鼻：外垂后卷回炉腹，形成可以穿指的耳
  const tp = [
    [0.1000, 0.1040, 0.0064],
    [0.1058, 0.0962, 0.0059],
    [0.1086, 0.0856, 0.0054],
    [0.1080, 0.0746, 0.0050],
    [0.1038, 0.0660, 0.0046],
    [0.0980, 0.0610, 0.0042],
    [0.0940, 0.0592, 0.0038],
    [0.0924, 0.0626, 0.0034],
    [0.0938, 0.0662, 0.0030],
  ];
  grp.add(
    mesh(
      tubeMetric(
        tp.map(([x, y]) => new THREE.Vector3(x, y, 0)),
        tp.map((p) => p[2]),
        14,
        0.03,
        { capEnd: true }
      ),
      gilt
    )
  );
  for (const s of [1, -1]) {
    grp.add(
      mesh(
        tubeMetric(
          [
            new THREE.Vector3(0.0988, 0.1030, s * 0.0052),
            new THREE.Vector3(0.1030, 0.0974, s * 0.0060),
            new THREE.Vector3(0.1052, 0.0910, s * 0.0064),
          ],
          [0.0015, 0.0012, 0.0004],
          8,
          0.03,
          { capEnd: true }
        ),
        gilt
      )
    );
    const eye = sphere(0.0013, 8, 6);
    eye.translate(0.0982, 0.1150, s * 0.0074);
    grp.add(mesh(eye, Mt.eye));
  }
  return grp;
}

export function buildCenser() {
  const Mt = materials();
  const { gilt } = Mt;
  const g = new THREE.Group();
  g.name = 'relic:censer';
  const SEG = 96;

  // ---- 珐琅外壁（前后两半各用一张贴图） ----
  g.add(mesh(latheArc(PROF, SEG / 2, { phiStart: -Math.PI / 2, phiLen: Math.PI }), Mt.enamelF));
  g.add(mesh(latheArc(PROF, SEG / 2, { phiStart: Math.PI / 2, phiLen: Math.PI }), Mt.enamelB));

  // ---- 足端鎏金 ----
  g.add(
    mesh(
      latheArc(
        [
          [0.0675, 0],
          [0.0678, 0.002],
          [0.0674, 0.006],
        ],
        SEG,
        { tile: 0.03 }
      ),
      gilt
    )
  );
  // 圈足内壁与器底（自下可见）
  g.add(
    mesh(
      latheArc(
        [
          [0, 0.022],
          [0.05, 0.022],
          [0.058, 0.018],
          [0.06, 0],
          [0.0675, 0],
        ],
        SEG,
        { tile: 0.03 }
      ),
      gilt
    )
  );
  // ---- 铜镀金弦纹（拼装接口） ----
  const ring = (y, r, t) => {
    const t2 = torus(r, t, 8, SEG);
    t2.rotateX(Math.PI / 2);
    t2.translate(0, y, 0);
    return mesh(t2, gilt);
  };
  g.add(ring(0.0215, 0.0674, 0.0017));
  g.add(ring(0.0985, 0.0796, 0.0017));
  // ---- 口沿鎏金 ----
  g.add(
    mesh(
      latheArc(
        [
          [0.08, 0.1315],
          [0.0816, 0.1335],
          [0.082, 0.1365],
          [0.0812, 0.1388],
          [0.0792, 0.1394],
          [0.0772, 0.1388],
          [0.0762, 0.1366],
          [0.076, 0.132],
        ],
        SEG,
        { tile: 0.03 }
      ),
      gilt
    )
  );
  // ---- 錾花铜胆 ----
  g.add(
    mesh(
      latheArc(
        [
          [0.076, 0.132],
          [0.0755, 0.112],
          [0.0762, 0.1],
          [0.0828, 0.082],
          [0.0862, 0.066],
          [0.0832, 0.05],
          [0.0742, 0.036],
          [0.06, 0.03],
          [0.03, 0.028],
          [0, 0.028],
        ],
        SEG,
        { tile: 0.085 }
      ),
      Mt.copper
    )
  );

  // ---- 象首卷鼻耳 ----
  for (const s of [1, -1]) {
    const h = elephantHandle(Mt);
    h.rotation.y = s > 0 ? 0 : Math.PI;
    g.add(h);
  }
  return g;
}
