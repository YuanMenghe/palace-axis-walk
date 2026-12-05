// 金瓯永固杯（清乾隆六十二年 / 嘉庆二年 1797 重制，北京故宫博物院藏，故 00011674）
// 形制：金质，鼎式，圆形，直口；三足皆为象首式；两侧各有一变形龙耳（夔龙耳），龙头上有珠；
// 口沿錾回纹一周，一面錾篆书「金瓯永固」、一面錾「乾隆年制」；外壁满錾宝相花，花蕊嵌珍珠与红蓝宝石。
// 尺寸：高 12.5 厘米，口径 8 厘米，足高 5 厘米。
import * as THREE from 'three';
import { makeCanvas, canvasTexture, heightToNormalCanvas } from '../core/texgen.js';
import { RNG } from '../core/rng.js';
import { sphere, rbox, torus } from '../core/geo.js';
import { cached, mesh, latheArc, tubeMetric, ellipsoid, gemMaterial, noiseSurface } from './relicUtil.js';

const R = 0.04; // 杯身半径（口径 8 厘米）
const Y_BODY0 = 0.05; // 杯底（足高 5 厘米）
const Y_WALL0 = 0.058; // 直壁起点
const Y_RIM = 0.118; // 口沿
const Y_TOP = 0.125; // 通高 12.5 厘米（龙头上宝珠顶）
const INSCRIPTION_RTL = true; // 清代横列款识自右向左读；改为 false 即按现代习惯自左向右

const TW = 2048;
const TH = 512;

const meander = (ctx, x, y, w, h) => {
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
  ctx.stroke();
};

function petal(ctx, cx, cy, a, r0, r1, fill, stroke, lw) {
  const pt = (ang, r) => [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
  const w = 0.36;
  const d = r1 - r0;
  ctx.beginPath();
  ctx.moveTo(...pt(a, r0));
  ctx.bezierCurveTo(...pt(a - w, r0 + d * 0.3), ...pt(a - w * 0.7, r1 - d * 0.25), ...pt(a, r1));
  ctx.bezierCurveTo(...pt(a + w * 0.7, r1 - d * 0.25), ...pt(a + w, r0 + d * 0.3), ...pt(a, r0));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.stroke();
}

// 宝相花：外八瓣 + 内八瓣 + 花心（花蕊处嵌宝）
function rosette(ctx, cx, cy, r, P) {
  for (let i = 0; i < 8; i++) petal(ctx, cx, cy, (i * Math.PI) / 4, r * 0.36, r, P.fill1, P.line, P.lw);
  for (let i = 0; i < 8; i++) petal(ctx, cx, cy, (i * Math.PI) / 4 + Math.PI / 8, r * 0.2, r * 0.62, P.fill2, P.line, P.lw);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = P.fill1;
  ctx.fill();
  ctx.strokeStyle = P.line;
  ctx.lineWidth = P.lw;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.13, 0, Math.PI * 2);
  ctx.fillStyle = P.line;
  ctx.fill();
}

function leaf(ctx, x, y, a, len, P) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -len * 0.32, len, 0);
  ctx.quadraticCurveTo(len * 0.5, len * 0.32, 0, 0);
  ctx.closePath();
  ctx.fillStyle = P.fill2;
  ctx.fill();
  ctx.strokeStyle = P.line;
  ctx.lineWidth = P.lw;
  ctx.stroke();
  ctx.restore();
}

function paintWall(ctx, W, H, mode) {
  const isC = mode === 'color';
  const P = {
    base: isC ? '#eeb03c' : '#7a7a7a',
    hi: isC ? '#ffd470' : '#b8b8b8',
    mid: isC ? '#d59a2e' : '#626262',
    line: isC ? '#9a661a' : '#2e2e2e',
    fill1: isC ? '#f7c254' : '#a6a6a6',
    fill2: isC ? '#e2a434' : '#8c8c8c',
    lw: 2.6,
  };
  const rng = new RNG(31337);
  ctx.fillStyle = P.base;
  ctx.fillRect(0, 0, W, H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // ---- 口沿：回纹一周 + 铭文 ----
  ctx.fillStyle = P.mid;
  ctx.fillRect(0, 10, W, 88);
  ctx.fillStyle = P.hi;
  ctx.fillRect(0, 4, W, 6);
  ctx.fillRect(0, 98, W, 6);
  const unit = W / 40;
  ctx.strokeStyle = P.hi;
  ctx.lineWidth = 5;
  for (let i = 0; i < 40; i++) {
    const cx = (i + 0.5) * unit;
    if (Math.abs(cx - 512) < 150 || Math.abs(cx - 1536) < 150) continue;
    meander(ctx, i * unit + 5, 20, unit - 10, 68);
  }
  const text = (cx, str) => {
    ctx.font = 'bold 64px "KaiTi","STKaiti","Kaiti SC","SimSun","Songti SC","Noto Serif CJK SC","Source Han Serif SC",serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) {
      const off = (i - 1.5) * 68 * (INSCRIPTION_RTL ? -1 : 1);
      ctx.fillStyle = P.line;
      ctx.fillText(str[i], cx + off + 1.5, 55.5);
      ctx.fillStyle = P.hi;
      ctx.fillText(str[i], cx + off, 54);
    }
  };
  text(512, '金瓯永固');
  text(1536, '乾隆年制');

  // ---- 外壁：宝相花 + 缠枝 ----
  const rowY = [213, 410];
  const RR = 78;
  for (const y of rowY) {
    for (let i = 0; i < 8; i++) rosette(ctx, 128 + 256 * i, y, RR, P);
  }
  // 相邻宝相花之间的缠枝
  for (let i = 0; i < 8; i++) {
    const x = 256 + 256 * i;
    ctx.strokeStyle = P.line;
    ctx.lineWidth = P.lw;
    ctx.beginPath();
    ctx.moveTo(x - 36, 150);
    ctx.bezierCurveTo(x + 46, 196, x - 46, 316, x + 36, 366);
    ctx.stroke();
    for (const [dx, dy, s] of [
      [16, 78, 1],
      [-18, 152, -1],
      [14, 232, 1],
    ]) {
      ctx.beginPath();
      ctx.arc(x + dx, 150 + dy, 13, s > 0 ? 0.2 : Math.PI + 0.2, s > 0 ? Math.PI * 1.6 : Math.PI * 2.6);
      ctx.stroke();
      leaf(ctx, x + dx, 150 + dy, s > 0 ? -0.5 : 2.6, 26, P);
    }
    // 两排之间的横卷
    ctx.beginPath();
    ctx.moveTo(x - 60, 312);
    ctx.bezierCurveTo(x - 30, 296, x + 30, 328, x + 60, 312);
    ctx.stroke();
    leaf(ctx, x - 62, 312, Math.PI + 0.4, 20, P);
    leaf(ctx, x + 62, 312, -0.4, 20, P);
  }
  // 上下边饰
  for (let i = 0; i < 64; i++) {
    const x = (i + 0.5) * (W / 64);
    leaf(ctx, x, 118, -Math.PI / 2, 16, P);
    leaf(ctx, x, 502, Math.PI / 2, 14, P);
  }
  // 细微划痕
  if (isC) {
    for (let i = 0; i < 220; i++) {
      ctx.strokeStyle = `rgba(120,80,20,${rng.range(0.05, 0.14)})`;
      ctx.lineWidth = 1;
      const x = rng.range(0, W);
      const y = rng.range(110, H);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rng.range(-14, 14), y + rng.range(-5, 5));
      ctx.stroke();
    }
  }
}

function canvasToHeight(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const hf = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) hf[i] = d[i * 4] / 255;
  return hf;
}

function textures() {
  return cached('cup.tex', () => {
    const mk = (mode) => {
      const m = makeCanvas(TW, TH);
      paintWall(m.getContext('2d'), TW, TH, mode);
      return m;
    };
    const col = mk('color');
    const hgt = mk('height');
    const half = (src, sx, fn) => {
      const c = makeCanvas(TW / 2, TH);
      c.getContext('2d').drawImage(src, sx, 0, TW / 2, TH, 0, 0, TW / 2, TH);
      return fn(c);
    };
    const colTex = (sx) => half(col, sx, (c) => canvasTexture(c, { srgb: true, repeat: false, aniso: 16 }));
    const norTex = (sx) =>
      half(hgt, sx, (c) => {
        const t = canvasTexture(heightToNormalCanvas(canvasToHeight(c), TW / 2, TH, 5), { repeat: false, aniso: 16 });
        return t;
      });
    return { colF: colTex(0), colB: colTex(TW / 2), norF: norTex(0), norB: norTex(TW / 2) };
  });
}

function materials() {
  return cached('cup.mat', () => {
    const T = textures();
    const s = noiseSurface(41, { rough: 0.3, roughVar: 0.2, bump: 1.6 });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xf6b840,
      metalness: 1,
      roughness: 1,
      roughnessMap: s.arm,
      normalMap: s.normal,
      normalScale: new THREE.Vector2(0.25, 0.25),
      envMapIntensity: 1.6,
    });
    const wall = (map, normalMap) =>
      new THREE.MeshStandardMaterial({
        map,
        normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        metalness: 1,
        roughness: 0.3,
        envMapIntensity: 1.6,
      });
    return {
      gold,
      wallF: wall(T.colF, T.norF),
      wallB: wall(T.colB, T.norB),
      eye: new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.25, metalness: 0.2 }),
    };
  });
}

// 宝石：戒面（扁球）+ 金托
function gemAt(pos, normal, r, kind, gold) {
  const grp = new THREE.Group();
  const g = new THREE.SphereGeometry(1, 14, 10);
  g.scale(r, r, r * 0.62);
  const m = mesh(g, gemMaterial(kind));
  grp.add(m);
  const bz = torus(r * 1.02, r * 0.24, 6, 16);
  bz.translate(0, 0, -r * 0.1);
  grp.add(mesh(bz, gold));
  grp.position.copy(pos);
  grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().normalize());
  return grp;
}

// 象首足（局部坐标：+X 朝外，y 向上）
function elephantLeg(Mt, gems) {
  const grp = new THREE.Group();
  const { gold } = Mt;
  // 颅（贴杯底下缘向外鼓出，不得穿入内壁）
  const head = ellipsoid(0.0088, 0.0098, 0.0114, 20, 14);
  head.translate(0.0478, 0.0565, 0);
  grp.add(mesh(head, gold));
  // 面部（鼻根）
  const face = ellipsoid(0.0068, 0.0068, 0.0072, 16, 12);
  face.translate(0.0528, 0.0532, 0);
  grp.add(mesh(face, gold));
  // 耳（略小）
  for (const s of [1, -1]) {
    const ear = ellipsoid(0.0028, 0.0080, 0.0062, 12, 10);
    ear.rotateY(s * 0.55);
    ear.translate(0.0448, 0.0590, s * 0.0140);
    grp.add(mesh(ear, gold));
  }
  // 鼻：下垂并卷曲，卷底着地
  const tp = [
    [0.0548, 0.0522, 0.0048],
    [0.0572, 0.0458, 0.0045],
    [0.0580, 0.0380, 0.0042],
    [0.0578, 0.0295, 0.0039],
    [0.0562, 0.0210, 0.0036],
    [0.0532, 0.0135, 0.0034],
    [0.0488, 0.0066, 0.0032],
    [0.0438, 0.0032, 0.0030],
    [0.0398, 0.0048, 0.0028],
    [0.0380, 0.0092, 0.0026],
    [0.0390, 0.0140, 0.0024],
  ];
  const trunk = tubeMetric(
    tp.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    tp.map((p) => p[2]),
    14,
    0.02,
    { capEnd: true }
  );
  grp.add(mesh(trunk, gold));
  // 长牙
  for (const s of [1, -1]) {
    const tk = tubeMetric(
      [
        new THREE.Vector3(0.0528, 0.0508, s * 0.0048),
        new THREE.Vector3(0.0562, 0.0458, s * 0.0056),
        new THREE.Vector3(0.0580, 0.0402, s * 0.0060),
      ],
      [0.0013, 0.0010, 0.0004],
      8,
      0.02,
      { capEnd: true }
    );
    grp.add(mesh(tk, gold));
  }
  // 目
  for (const s of [1, -1]) {
    const eye = sphere(0.0011, 8, 6);
    eye.translate(0.0540, 0.0602, s * 0.0064);
    grp.add(mesh(eye, Mt.eye));
  }
  // 额顶与双目间嵌宝
  grp.add(gemAt(new THREE.Vector3(0.0512, 0.0656, 0), new THREE.Vector3(0.55, 0.83, 0), 0.0019, gems[0], gold));
  grp.add(gemAt(new THREE.Vector3(0.0562, 0.0592, 0), new THREE.Vector3(0.96, 0.28, 0), 0.0017, gems[1], gold));
  return grp;
}

// 夔龙耳：沿中心线挤出的扁带 + 龙头（口衔口沿、头上有珠）+ 卷尾
function dragonHandle(Mt) {
  const { gold } = Mt;
  const grp = new THREE.Group();
  const C = [
    [0.0400, 0.1160],
    [0.0455, 0.1178],
    [0.0508, 0.1150],
    [0.0546, 0.1080],
    [0.0564, 0.0980],
    [0.0558, 0.0875],
    [0.0528, 0.0778],
    [0.0480, 0.0700],
    [0.0432, 0.0652],
    [0.0398, 0.0628],
  ];
  const hw = [0.0030, 0.0031, 0.0033, 0.0035, 0.0036, 0.0036, 0.0034, 0.0032, 0.0030, 0.0028];
  const outer = [];
  const inner = [];
  for (let i = 0; i < C.length; i++) {
    const a = C[Math.max(0, i - 1)];
    const b = C[Math.min(C.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    const nx = -dy / l;
    const ny = dx / l;
    outer.push([C[i][0] + nx * hw[i], C[i][1] + ny * hw[i]]);
    inner.push([C[i][0] - nx * hw[i], C[i][1] - ny * hw[i]]);
  }
  const sh = new THREE.Shape();
  sh.moveTo(outer[0][0], outer[0][1]);
  for (let i = 1; i < outer.length; i++) sh.lineTo(outer[i][0], outer[i][1]);
  for (let i = inner.length - 1; i >= 0; i--) sh.lineTo(inner[i][0], inner[i][1]);
  sh.closePath();
  const band = new THREE.ExtrudeGeometry(sh, {
    depth: 0.0066,
    bevelEnabled: true,
    bevelThickness: 0.0009,
    bevelSize: 0.0009,
    bevelSegments: 2,
    curveSegments: 6,
  });
  band.translate(0, 0, -0.0033);
  scaleUVs(band, 50);
  grp.add(mesh(band, gold));
  // 龙头
  const head = rbox(0.0118, 0.0070, 0.0090, 0.0016);
  head.rotateZ(-0.12);
  head.translate(0.0456, 0.1178, 0);
  grp.add(mesh(head, gold));
  const snout = rbox(0.0052, 0.0046, 0.0072, 0.0012);
  snout.translate(0.0418, 0.1190, 0);
  grp.add(mesh(snout, gold));
  // 角
  for (const s of [1, -1]) {
    const horn = tubeMetric(
      [new THREE.Vector3(0.0500, 0.1196, s * 0.0030), new THREE.Vector3(0.0538, 0.1226, s * 0.0036), new THREE.Vector3(0.0560, 0.1228, s * 0.0036)],
      [0.0010, 0.0008, 0.0004],
      6,
      0.02,
      { capEnd: true }
    );
    grp.add(mesh(horn, gold));
  }
  // 目
  for (const s of [1, -1]) {
    const eye = sphere(0.0010, 8, 6);
    eye.translate(0.0440, 0.1206, s * 0.0040);
    grp.add(mesh(eye, Mt.eye));
  }
  // 头上宝珠（顶到 12.5 厘米）
  const pearl = sphere(0.0025, 16, 12);
  pearl.translate(0.0472, Y_TOP - 0.0025, 0);
  grp.add(mesh(pearl, gemMaterial('pearl')));
  // 卷尾
  const vol = torus(0.0030, 0.0012, 8, 18);
  vol.translate(0.0520, 0.0650, 0);
  grp.add(mesh(vol, gold));
  const vol2 = torus(0.0030, 0.0012, 8, 18);
  vol2.scale(1, 1, 2.6);
  vol2.translate(0.0520, 0.0650, 0);
  grp.add(mesh(vol2, gold));
  return grp;
}

function scaleUVs(geo, k) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k);
  return geo;
}

export function buildCup() {
  const Mt = materials();
  const { gold } = Mt;
  const g = new THREE.Group();
  g.name = 'relic:cup';

  // ---- 杯身 ----
  // 底部（素金）
  g.add(
    mesh(
      latheArc(
        [
          [0, Y_BODY0],
          [0.030, Y_BODY0],
          [0.0355, Y_BODY0 + 0.0012],
          [0.0388, Y_BODY0 + 0.0045],
          [R, Y_WALL0],
        ],
        72,
        { tile: 0.02 }
      ),
      gold
    )
  );
  // 外壁（錾花，分前后两半各用一张贴图）
  g.add(mesh(latheArc([[R, Y_WALL0], [R, Y_RIM]], 40, { phiStart: -Math.PI / 2, phiLen: Math.PI }), Mt.wallF));
  g.add(mesh(latheArc([[R, Y_WALL0], [R, Y_RIM]], 40, { phiStart: Math.PI / 2, phiLen: Math.PI }), Mt.wallB));
  // 口沿与内壁
  g.add(
    mesh(
      latheArc(
        [
          [R, Y_RIM],
          [R + 0.0004, Y_RIM + 0.0016],
          [R - 0.0004, Y_RIM + 0.0024],
          [R - 0.0013, Y_RIM + 0.0016],
          [R - 0.0015, Y_RIM],
          [R - 0.0015, 0.060],
          [0.0358, 0.0545],
          [0.030, 0.052],
          [0, 0.052],
        ],
        72,
        { tile: 0.02 }
      ),
      gold
    )
  );
  // 弦纹
  const ring = (y, r, t) => {
    const t2 = torus(r, t, 8, 72);
    t2.rotateX(Math.PI / 2);
    t2.translate(0, y, 0);
    return mesh(t2, gold);
  };
  g.add(ring(0.106, R + 0.0002, 0.0009));
  g.add(ring(Y_WALL0, R + 0.0002, 0.0008));
  g.add(ring(Y_RIM + 0.0012, R + 0.0002, 0.0011));

  // ---- 夔龙耳 ----
  for (const s of [1, -1]) {
    const h = dragonHandle(Mt);
    h.rotation.y = s > 0 ? 0 : Math.PI;
    g.add(h);
  }

  // ---- 象首足 ----
  const legGems = [
    ['sapphire', 'tourmaline'],
    ['ruby', 'pearl'],
    ['sapphire', 'tourmaline'],
  ];
  [60, 180, 300].forEach((deg, i) => {
    const leg = elephantLeg(Mt, legGems[i]);
    leg.rotation.y = (deg * Math.PI) / 180 - Math.PI / 2; // 局部 +X 指向 (sin, 0, cos)
    g.add(leg);
  });

  // ---- 外壁宝相花蕊的嵌宝 ----
  const kinds = [
    ['ruby', 'sapphire', 'pearl', 'sapphire', 'ruby', 'tourmaline', 'sapphire', 'pearl'],
    ['sapphire', 'ruby', 'pearl', 'sapphire', 'tourmaline', 'sapphire', 'ruby', 'pearl'],
  ];
  const rowY = [0.093, 0.07];
  rowY.forEach((y, r) => {
    for (let i = 0; i < 8; i++) {
      const th = ((22.5 + 45 * i) * Math.PI) / 180;
      const n = new THREE.Vector3(Math.sin(th), 0, Math.cos(th));
      const p = new THREE.Vector3(n.x * (R + 0.0004), y, n.z * (R + 0.0004));
      g.add(gemAt(p, n, 0.0024, kinds[r][i], gold));
    }
  });

  return g;
}
