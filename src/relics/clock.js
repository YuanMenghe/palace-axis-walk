// 铜镀金写字人钟 —— 18 世纪（英国），故 00182638，高 231 厘米、底座 77×77 厘米
// 层次依 docs/facts.md A2（以故宫藏品页为准）：
//   底层 写字机械人（单腿跪地，一手扶案、一手握笔，写「八方向化，九土来王」）
//   第二层 计时部分（钟面）
//   第三层 敲钟人（报完 3、6、9、12 时后打钟碗奏乐）
//   第四层 圆形亭内两人手举圆筒（启动后展为横幅，上书「万寿无疆」）
import * as THREE from 'three';
import { makeCanvas, canvasTexture } from '../core/texgen.js';
import { box, cyl, torus, rectMoulding, merge, xf, metricUV, scaleUV } from '../core/geo.js';
import { cached, mesh, Builder, metalSet, metalMat, flatMat, limb, ball, figure, drawText, pathTube, TAU } from './kit.js';

const HW = 0.385; // 底座 77 厘米见方
// 各层顶面高度
const L1 = 0.8;
const L2 = 1.36;
const L3 = 1.74;
const TOP = 2.31;

const GILT = { base: [226, 176, 72], dark: [176, 128, 52], patinaAmt: 0, rough: 0.27, seed: 21, size: 256, bump: 0.45, darkAmt: 0.35, varAmt: 0.45 };

// ---------- 贴图 ----------
// 铜镀金
function giltMat() {
  return cached('clock-gilt', () => metalMat('clock-gilt', metalSet(GILT), { env: 1.25, normalScale: 0.4 }));
}

// 珐琅片：蓝地 / 红地描金缠枝
function enamelTextures(kind) {
  return cached('clock-enamel-' + kind, () => {
    const S = 256;
    const col = makeCanvas(S, S);
    const arm = makeCanvas(S, S);
    const ground = kind === 'blue' ? '#1d3c86' : '#8f241c';
    const pal = [
      { ctx: col.getContext('2d'), gold: '#d6ac4c', ground, dot: '#f2ead2' },
      { ctx: arm.getContext('2d'), gold: 'rgb(255,80,235)', ground: 'rgb(255,40,0)', dot: 'rgb(255,60,0)' },
    ];
    for (const { ctx, gold, ground: gr, dot } of pal) {
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = gold;
      ctx.lineWidth = 5;
      ctx.strokeRect(7, 7, S - 14, S - 14);
      ctx.lineWidth = 2;
      ctx.strokeRect(15, 15, S - 30, S - 30);
      // 中心团花
      const cx = S / 2;
      const cy = S / 2;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        ctx.fillStyle = gold;
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30, 24, 10, a, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = dot;
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, TAU);
      ctx.fill();
      // 四角卷草
      for (const [sx, sy] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ]) {
        ctx.strokeStyle = gold;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(cx + sx * 96, cy + sy * 40);
        ctx.bezierCurveTo(cx + sx * 96, cy + sy * 96, cx + sx * 40, cy + sy * 96, cx + sx * 34, cy + sy * 62);
        ctx.stroke();
        ctx.fillStyle = gold;
        ctx.beginPath();
        ctx.arc(cx + sx * 34, cy + sy * 62, 7, 0, TAU);
        ctx.fill();
      }
    }
    return { map: canvasTexture(col, { srgb: true }), arm: canvasTexture(arm) };
  });
}

// 白珐琅钟面：罗马数字
function dialTexture() {
  return cached('clock-dial', () => {
    const S = 512;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, S / 2);
    g.addColorStop(0, '#fbf8ef');
    g.addColorStop(1, '#ece6d6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const cx = S / 2;
    const cy = S / 2;
    ctx.strokeStyle = '#1c1a18';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, S * 0.47, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, S * 0.44, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, S * 0.33, 0, TAU);
    ctx.stroke();
    // 分刻
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      const r0 = i % 5 === 0 ? S * 0.44 : S * 0.455;
      ctx.lineWidth = i % 5 === 0 ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
      ctx.lineTo(cx + Math.sin(a) * S * 0.47, cy - Math.cos(a) * S * 0.47);
      ctx.stroke();
    }
    // 罗马数字
    const R = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    ctx.fillStyle = '#1c1a18';
    ctx.font = `700 ${S * 0.075}px "Times New Roman","Songti SC",serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    R.forEach((t, i) => {
      const a = (i / 12) * TAU;
      ctx.save();
      ctx.translate(cx + Math.sin(a) * S * 0.385, cy - Math.cos(a) * S * 0.385);
      ctx.rotate(a);
      ctx.fillText(t, 0, 0);
      ctx.restore();
    });
    // 内圈金线与中心
    ctx.strokeStyle = '#b08a3c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, S * 0.2, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#b08a3c';
    ctx.beginPath();
    ctx.arc(cx, cy, S * 0.03, 0, TAU);
    ctx.fill();
    return canvasTexture(c, { srgb: true, aniso: 8 });
  });
}

// 横幅「万寿无疆」
function bannerTexture() {
  return cached('clock-banner', () => {
    const W = 256;
    const H = 96;
    const c = makeCanvas(W, H);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#a32a20';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#e0b84a';
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, W - 10, H - 10);
    drawText(ctx, '万寿无疆', W / 2, H / 2 + 1, 44, '#f0cc60', { gap: 1.18 });
    return canvasTexture(c, { srgb: true, aniso: 8 });
  });
}

// 案上纸「八方向化，九土来王」（两列，右起）
function paperTexture() {
  return cached('clock-paper', () => {
    const W = 192;
    const H = 224;
    const c = makeCanvas(W, H);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f3ecd8';
    ctx.fillRect(0, 0, W, H);
    drawText(ctx, '八方向化', W * 0.72, H * 0.1, 40, '#1a1612', { vertical: true, gap: 1.1 });
    drawText(ctx, '九土来王', W * 0.28, H * 0.1, 40, '#1a1612', { vertical: true, gap: 1.1 });
    return canvasTexture(c, { srgb: true, aniso: 8 });
  });
}

// ---------- 构件 ----------
function latheOf(pts, seg = 24) {
  return new THREE.LatheGeometry(
    pts.map((p) => new THREE.Vector2(p[0], p[1])),
    seg
  );
}

// 檐口线脚 + 顶板
function cornice(B, hw, y0, y1, key = 'gilt') {
  const h = y1 - y0;
  const prof = [
    [0, y0],
    [0.012, y0 + h * 0.2],
    [0.012, y0 + h * 0.55],
    [0.028, y0 + h * 0.7],
    [0.028, y1],
  ];
  B.add(key, rectMoulding(hw, hw, prof));
  B.add(key, xf(metricUV(box((hw + 0.028) * 2, 0.008, (hw + 0.028) * 2), 0.6), 0, y1 - 0.004, 0));
}

// 大块平面：按米计 UV，避免贴图被拉伸
function mbox(w, h, d) {
  return metricUV(box(w, h, d), 0.6);
}

function clockGeo() {
  return cached('clock-geo', () => {
    const B = new Builder();
    const G = 'gilt';

    // ===== 第一层：柜体与写字人 =====
    // 须弥座（外廓 77×77）
    const plinth = [
      [0.025, 0],
      [0.025, 0.03],
      [0.012, 0.04],
      [0, 0.05],
      [0, 0.07],
      [0.012, 0.08],
      [0.025, 0.09],
      [0.025, 0.1],
    ];
    B.add(G, rectMoulding(HW - 0.025, HW - 0.025, plinth));
    B.add(G, xf(box(HW * 2, 0.01, HW * 2), 0, 0.095, 0));
    // 柜体：后、左右三面墙 + 底板
    const cw = 0.34;
    const y0 = 0.1;
    const y1 = 0.72;
    const ch = y1 - y0;
    B.add(G, xf(mbox(cw * 2, ch, 0.02), 0, y0 + ch / 2, -cw + 0.01));
    B.add(G, xf(mbox(0.02, ch, cw * 2 - 0.04), -cw + 0.01, y0 + ch / 2, 0));
    B.add(G, xf(mbox(0.02, ch, cw * 2 - 0.04), cw - 0.01, y0 + ch / 2, 0));
    B.add('dark', xf(box(cw * 2 - 0.04, 0.012, cw * 2 - 0.04), 0, y0 + 0.006, 0));
    // 正面：带拱形门洞的墙板
    const sh = new THREE.Shape();
    sh.moveTo(-cw, y0);
    sh.lineTo(-0.21, y0);
    sh.lineTo(-0.21, 0.46);
    sh.absellipse(0, 0.46, 0.21, 0.16, Math.PI, 0, true);
    sh.lineTo(0.21, y0);
    sh.lineTo(cw, y0);
    sh.lineTo(cw, y1);
    sh.lineTo(-cw, y1);
    sh.closePath();
    const front = new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false, curveSegments: 20 });
    front.translate(0, 0, cw - 0.02);
    B.add(G, front);
    // 拱券金边
    const arch = [];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI - (i / 16) * Math.PI;
      arch.push([Math.cos(a) * 0.21, 0.46 + Math.sin(a) * 0.16, cw + 0.004]);
    }
    arch.unshift([-0.21, y0, cw + 0.004]);
    arch.push([0.21, y0, cw + 0.004]);
    B.add(G, pathTube(arch, () => 0.009, 8));
    // 四角立柱
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        B.add(G, xf(cyl(0.026, 0.026, ch, 16), sx * (cw + 0.006), y0 + ch / 2, sz * (cw + 0.006)));
        B.add(G, xf(cyl(0.036, 0.036, 0.03, 16), sx * (cw + 0.006), y0 + 0.015, sz * (cw + 0.006)));
        B.add(G, xf(cyl(0.036, 0.03, 0.03, 16), sx * (cw + 0.006), y1 - 0.015, sz * (cw + 0.006)));
      }
    }
    // 柜内后壁珐琅
    B.add('enamelBlue', xf(new THREE.PlaneGeometry(0.6, 0.56), 0, y0 + ch / 2 + 0.01, -cw + 0.022));
    // 两侧外墙珐琅片
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(0.5, 0.46);
      g.rotateY((s * Math.PI) / 2);
      g.translate(s * (cw + 0.001), y0 + ch / 2, 0);
      B.add('enamelBlue', g);
    }
    // 柜顶檐口
    cornice(B, cw, y1, L1);

    // 案几（面板前倾，便于观看）
    const dz = 0.15;
    const dTop = 0.235;
    B.add('wood', xf(box(0.26, 0.014, 0.2), 0, dTop, dz));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        B.add('wood', xf(box(0.016, dTop - y0 - 0.01, 0.016), sx * 0.115, (dTop + y0) / 2, dz + sz * 0.085));
      }
    }
    // 倾斜的书写板与纸
    const tilt = 0.2;
    const board = xf(box(0.24, 0.008, 0.19), 0, dTop + 0.03, dz, tilt, 0, 0);
    B.add('wood', board);
    const paper = new THREE.PlaneGeometry(0.15, 0.17);
    paper.rotateX(-Math.PI / 2);
    paper.translate(0, 0.0055, 0);
    xf(paper, 0, dTop + 0.03, dz, tilt, 0, 0);
    B.add('paper', paper);
    // 墨池
    B.add('dark', xf(cyl(0.016, 0.018, 0.014, 16), 0.095, dTop + 0.014, dz - 0.06));
    // 写字机械人：单腿跪地，一手扶案、一手握笔
    const wr = figure({
      hip: [0, 0.34, 0],
      lKnee: [-0.06, 0.05, 0.02],
      lFoot: [-0.06, 0.04, -0.17],
      rKnee: [0.07, 0.3, 0.13],
      rFoot: [0.07, 0.035, 0.15],
      chest: [0, 0.62, 0.03],
      head: [0, 0.72, 0.06],
      lEl: [-0.15, 0.47, 0.13],
      lHand: [-0.11, 0.43, 0.27],
      rEl: [0.15, 0.5, 0.15],
      rHand: [0.055, 0.45, 0.3],
      hat: 'tricorn',
      wig: true,
      skirt: 0.2,
      shoeFwd: 0.02,
      K: { skin: 'skin', coat: 'coat', leg: 'coat', stock: 'white', shoe: 'black', hat: 'black', hair: 'white', eye: 'black' },
    });
    const sc = 0.38;
    B.addParts(wr, new THREE.Matrix4().makeScale(sc, sc, sc).setPosition(-0.01, y0 + 0.012, dz - 0.2));
    // 毛笔
    const hand = [-0.01 + 0.055 * sc, y0 + 0.012 + 0.45 * sc, dz - 0.2 + 0.3 * sc];
    B.add('wood', limb([hand[0], hand[1] + 0.05, hand[2] - 0.012], [hand[0], hand[1] - 0.03, hand[2] + 0.006], 0.004, 0.003, 6));
    B.add('black', limb([hand[0], hand[1] - 0.03, hand[2] + 0.006], [hand[0], hand[1] - 0.048, hand[2] + 0.009], 0.003, 0.0008, 6));

    // ===== 第二层：计时部分 =====
    const c2 = 0.27;
    const y20 = L1;
    const y21 = 1.28;
    cornice(B, c2, y20, y20 + 0.06);
    B.add(G, xf(mbox(c2 * 2, y21 - (y20 + 0.06), c2 * 2), 0, (y21 + y20 + 0.06) / 2, 0));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        B.add(G, xf(cyl(0.02, 0.02, y21 - y20 - 0.06, 14), sx * (c2 + 0.004), (y21 + y20 + 0.06) / 2, sz * (c2 + 0.004)));
      }
    }
    // 钟面
    const dy = (y21 + y20 + 0.06) / 2;
    const dial = new THREE.CircleGeometry(0.155, 48);
    dial.translate(0, dy, c2 + 0.006);
    B.add('dial', dial);
    B.add(G, xf(torus(0.158, 0.012, 8, 48), 0, dy, c2 + 0.006));
    B.add(G, xf(torus(0.05, 0.005, 6, 24), 0, dy, c2 + 0.007));
    // 指针（十点十分）
    const dialHand = (ang, len, w) => {
      const g = new THREE.BoxGeometry(w, len, 0.004);
      g.translate(0, len / 2 - 0.012, 0);
      g.rotateZ(-ang);
      g.translate(0, dy, c2 + 0.012);
      return g;
    };
    B.add('black', dialHand((10.2 / 12) * TAU, 0.085, 0.012));
    B.add('black', dialHand((2 / 12) * TAU, 0.125, 0.008));
    B.add(G, xf(cyl(0.012, 0.012, 0.012, 12), 0, dy, c2 + 0.014, Math.PI / 2, 0, 0));
    // 两侧珐琅片
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(0.36, 0.32);
      g.rotateY((s * Math.PI) / 2);
      g.translate(s * (c2 + 0.001), dy, 0);
      B.add('enamelRed', g);
    }
    const back2 = new THREE.PlaneGeometry(0.36, 0.32);
    back2.rotateY(Math.PI);
    back2.translate(0, dy, -c2 - 0.001);
    B.add('enamelRed', back2);
    cornice(B, c2, y21, L2);

    // ===== 第三层：敲钟人 =====
    B.add(G, xf(mbox(0.56, 0.04, 0.56), 0, L2 + 0.02, 0));
    const fy = L2 + 0.04;
    // 钟架
    const bz = 0.15;
    for (const s of [-1, 1]) {
      B.add(G, xf(cyl(0.008, 0.008, 0.25, 8), s * 0.2, fy + 0.125, bz));
      B.add(G, xf(cyl(0.016, 0.018, 0.016, 10), s * 0.2, fy + 0.008, bz));
    }
    B.add(G, xf(box(0.42, 0.012, 0.012), 0, fy + 0.25, bz));
    // 五个钟碗
    const bell = [
      [0.03, -0.05],
      [0.028, -0.044],
      [0.02, -0.028],
      [0.012, -0.008],
      [0.006, 0.002],
      [0, -0.004],
      [0.004, -0.006],
      [0.012, -0.02],
      [0.022, -0.044],
      [0.026, -0.05],
    ];
    for (let i = 0; i < 5; i++) {
      const x = -0.16 + i * 0.08;
      B.add(G, xf(latheOf(bell, 16), x, fy + 0.243, bz));
      B.add(G, xf(cyl(0.002, 0.002, 0.012, 5), x, fy + 0.25, bz));
    }
    // 敲钟人
    const br = figure({
      chest: [0, 0.8, 0],
      head: [0, 0.9, 0],
      rEl: [0.17, 0.72, 0.09],
      rHand: [0.14, 0.84, 0.22],
      lEl: [-0.15, 0.62, 0.05],
      lHand: [-0.1, 0.5, 0.12],
      hat: 'tricorn',
      wig: true,
      skirt: 0.26,
      K: { skin: 'skin', coat: 'red', leg: 'coat2', stock: 'white', shoe: 'black', hat: 'black', hair: 'white', eye: 'black' },
    });
    const sc2 = 0.25;
    B.addParts(br, new THREE.Matrix4().makeScale(sc2, sc2, sc2).setPosition(0, fy, 0.02));
    // 槌
    const hh = [0.14 * sc2, fy + 0.84 * sc2, 0.02 + 0.22 * sc2];
    B.add('wood', limb([hh[0], hh[1] - 0.01, hh[2] - 0.03], [hh[0], hh[1] + 0.02, hh[2] + 0.05], 0.003, 0.003, 6));
    B.add(G, ball([hh[0], hh[1] + 0.024, hh[2] + 0.06], 0.008, 8, 6));
    // 围栏
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        B.add(G, xf(cyl(0.007, 0.007, 0.06, 8), sx * 0.25, fy + 0.03, sz * 0.25));
        B.add(G, ball([sx * 0.25, fy + 0.066, sz * 0.25], 0.01, 8, 6));
      }
    }
    for (const s of [-1, 1]) {
      B.add(G, xf(box(0.5, 0.006, 0.006), 0, fy + 0.05, s * 0.25));
      B.add(G, xf(box(0.006, 0.006, 0.5), s * 0.25, fy + 0.05, 0));
    }
    // 顶板（承托第四层）
    B.add(G, xf(mbox(0.5, 0.04, 0.5), 0, L3 - 0.02, 0));

    // ===== 第四层：圆形亭 =====
    const py = L3;
    B.add(G, xf(scaleUV(cyl(0.245, 0.25, 0.04, 48), 6, 1), 0, py + 0.02, 0));
    const cy0 = py + 0.04;
    const cy1 = py + 0.24;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + TAU / 16;
      const x = Math.sin(a) * 0.212;
      const z = Math.cos(a) * 0.212;
      B.add(G, xf(cyl(0.01, 0.011, cy1 - cy0, 10), x, (cy0 + cy1) / 2, z));
      B.add(G, xf(cyl(0.016, 0.016, 0.012, 10), x, cy0 + 0.006, z));
      B.add(G, xf(cyl(0.016, 0.016, 0.012, 10), x, cy1 - 0.006, z));
    }
    // 额枋环
    B.add(G, xf(scaleUV(cyl(0.25, 0.25, 0.035, 48), 6, 1), 0, cy1 + 0.0175, 0));
    // 攒尖顶
    const roof = [
      [0.3, cy1 + 0.035],
      [0.295, cy1 + 0.048],
      [0.21, cy1 + 0.09],
      [0.12, cy1 + 0.15],
      [0.055, cy1 + 0.2],
      [0.028, cy1 + 0.232],
      [0.0, cy1 + 0.24],
    ];
    B.add(G, scaleUV(latheOf(roof, 48), 8, 2));
    // 宝顶
    B.add(G, ball([0, cy1 + 0.262, 0], 0.022, 12, 8));
    B.add(G, xf(cyl(0.004, 0.012, 0.05, 8), 0, cy1 + 0.3, 0));
    B.add(G, ball([0, cy1 + 0.32, 0], 0.01, 8, 6));
    // 亭内两人手举圆筒
    const dsc = 0.17;
    const K = { skin: 'skin', coat: 'coat2', leg: 'coat', stock: 'white', shoe: 'black', hat: 'black', hair: 'white', eye: 'black' };
    const dl = figure({
      chest: [0, 0.8, 0],
      head: [0, 0.9, 0],
      rEl: [0.2, 0.72, 0.04],
      rHand: [0.29, 0.86, 0.02],
      lEl: [-0.18, 0.84, 0.04],
      lHand: [-0.22, 0.98, 0.06],
      lKnee: [-0.08, 0.27, 0.07],
      lFoot: [-0.11, 0.035, -0.05],
      rKnee: [0.06, 0.27, -0.02],
      rFoot: [0.05, 0.035, 0.07],
      hat: 'none',
      wig: true,
      skirt: 0.3,
      K,
    });
    const dr = figure({
      chest: [0, 0.8, 0],
      head: [0, 0.9, 0],
      lEl: [-0.2, 0.72, 0.04],
      lHand: [-0.29, 0.86, 0.02],
      rEl: [0.18, 0.84, 0.04],
      rHand: [0.22, 0.98, 0.06],
      lKnee: [-0.06, 0.27, -0.02],
      lFoot: [-0.05, 0.035, 0.07],
      rKnee: [0.08, 0.27, 0.07],
      rFoot: [0.11, 0.035, -0.05],
      hat: 'none',
      wig: true,
      skirt: 0.3,
      K,
    });
    B.addParts(dl, new THREE.Matrix4().makeScale(dsc, dsc, dsc).setPosition(-0.15, cy0, 0));
    B.addParts(dr, new THREE.Matrix4().makeScale(dsc, dsc, dsc).setPosition(0.15, cy0, 0));
    // 圆筒与横幅
    const ty = cy0 + 0.86 * dsc;
    B.add('red', xf(cyl(0.017, 0.017, 0.21, 16), 0, ty, 0, 0, 0, Math.PI / 2));
    B.add(G, xf(cyl(0.019, 0.019, 0.012, 16), -0.105, ty, 0, 0, 0, Math.PI / 2));
    B.add(G, xf(cyl(0.019, 0.019, 0.012, 16), 0.105, ty, 0, 0, 0, Math.PI / 2));
    const banner = new THREE.PlaneGeometry(0.2, 0.075);
    banner.translate(0, ty - 0.055, 0.004);
    B.add('banner', banner);

    const out = {};
    for (const [k, list] of B.parts) out[k] = list.length === 1 ? list[0] : merge(list);
    return out;
  });
}

export function buildClock() {
  const G = clockGeo();
  const mats = cached('clock-mats', () => {
    const eb = enamelTextures('blue');
    const er = enamelTextures('red');
    const m = {};
    m.gilt = giltMat();
    m.dark = flatMat(0x241a16, 0.6, 0);
    m.wood = flatMat(0x4a2a1c, 0.45, 0);
    m.enamelBlue = cached('clock-eb', () => new THREE.MeshStandardMaterial({ map: eb.map, roughnessMap: eb.arm, metalnessMap: eb.arm, roughness: 1, metalness: 1, envMapIntensity: 1.2 }));
    m.enamelRed = cached('clock-er', () => new THREE.MeshStandardMaterial({ map: er.map, roughnessMap: er.arm, metalnessMap: er.arm, roughness: 1, metalness: 1, envMapIntensity: 1.2 }));
    m.dial = cached('clock-dialmat', () => new THREE.MeshPhysicalMaterial({ map: dialTexture(), roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.1, envMapIntensity: 1.2 }));
    m.banner = cached('clock-bannermat', () => new THREE.MeshStandardMaterial({ map: bannerTexture(), roughness: 0.75, metalness: 0, side: THREE.DoubleSide }));
    m.paper = cached('clock-papermat', () => new THREE.MeshStandardMaterial({ map: paperTexture(), roughness: 0.9, metalness: 0 }));
    m.skin = flatMat(0xe2b08c, 0.35, 0);
    m.coat = flatMat(0x1f3a7a, 0.3, 0);
    m.coat2 = flatMat(0x8f241c, 0.3, 0);
    m.red = flatMat(0xa32a20, 0.35, 0);
    m.white = flatMat(0xf2efe6, 0.35, 0);
    m.black = flatMat(0x16161a, 0.3, 0);
    return m;
  });
  const g = new THREE.Group();
  g.name = 'clock';
  for (const k of Object.keys(G)) {
    if (!mats[k]) throw new Error('钟缺少材质 ' + k);
    g.add(mesh(G[k], mats[k]));
  }
  return g;
}
