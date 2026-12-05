// 中轴线总平面：午门 → 内金水桥 → 太和门 → 太和殿广场 → 三大殿 → 乾清门 → 后三宫 → 御花园 → 神武门
// 坐标：北 = -Z，东 = +X，单位米。实景距离做了压缩，建筑尺度接近实景。
import * as THREE from 'three';
import { box, metricUV, planeXZ, mat4, rectMoulding } from '../core/geo.js';
import { buildHall, xumizuoProfile } from '../arch/hall.js';
import { buildTier } from '../arch/platform.js';
import { buildGateBase, buildWallBlock, corniceRun } from '../arch/gate.js';
import { buildCorridor, buildWall } from '../arch/corridor.js';
import { buildRiver } from '../arch/river.js';
import { registerProps, placeVat, placeDing, placeRiguang, placeJialiang, placeJinshandian } from '../props/props.js';
import { registerTreeKit, buildTree, buildShrub } from '../props/tree.js';
import { buildRockery } from '../props/rockery.js';
import { buildRoofMap } from './roofmap.js';

const PI = Math.PI;
const WALLS = Array(3).fill('wall');
const OPEN3 = Array(3).fill('open');
// 中轴线上的殿宇：明间前后开门，殿内可穿行
const axisDoors = (n) => Array.from({ length: n }, (_, k) => (k === (n - 1) / 2 ? 'dooropen' : 'door'));

export const WORLD = {
  spawn: [0, 30],
  endZ: -517.5,
  // 风铃发声点（各殿檐角）
  chimes: [
    [0, 12, 6], [0, 10, -88], [0, 14, -190], [0, 13, -231], [0, 14, -250], [0, 10, -309], [0, 12, -358],
    [0, 10, -390], [0, 11, -405], [0, 9, -452], [26, 6, -447], [-26, 6, -447], [0, 9, -509], [0, 12, -524],
  ],
  // 地点提示：进入矩形范围时浮现地名
  places: [
    { name: '午门', sub: '紫禁城正南门 · 明三暗五', x0: -37, x1: 37, z0: 6, z1: 48 },
    { name: '太和门广场', sub: '内金水河 · 五座内金水桥', x0: -45, x1: 45, z0: -83, z1: -8 },
    { name: '太和门', sub: '紫禁城内最大的宫门 · 重檐歇山顶', x0: -30, x1: 30, z0: -105, z1: -83 },
    { name: '太和殿广场', sub: '御道 · 铜缸 · 东西廊庑', x0: -56, x1: 56, z0: -176, z1: -105 },
    { name: '太和殿', sub: '重檐庑殿顶 · 面阔十一间 · 殿内悬「建極綏猷」', x0: -50, x1: 50, z0: -224, z1: -176 },
    { name: '中和殿', sub: '单檐四角攒尖顶 · 殿内悬「允執厥中」', x0: -41, x1: 41, z0: -246, z1: -224 },
    { name: '保和殿', sub: '重檐歇山顶 · 殿内悬「皇建有極」', x0: -36, x1: 36, z0: -290, z1: -246 },
    { name: '乾清门广场', sub: '内廷正门 · 琉璃影壁', x0: -48, x1: 48, z0: -322, z1: -290 },
    { name: '乾清宫', sub: '重檐庑殿顶 · 殿内悬「正大光明」', x0: -48, x1: 48, z0: -386, z1: -322 },
    { name: '交泰殿', sub: '单檐四角攒尖顶 · 殿内悬「無為」', x0: -48, x1: 48, z0: -404, z1: -386 },
    { name: '坤宁宫', sub: '重檐庑殿顶 · 明代为皇后寝宫', x0: -48, x1: 48, z0: -440, z1: -404 },
    { name: '御花园', sub: '古柏 · 花石子路 · 钦安殿', x0: -42, x1: 42, z0: -512, z1: -440 },
    { name: '神武门', sub: '紫禁城北门 · 中轴线终点', x0: -50, x1: 50, z0: -545, z1: -514 },
  ],
  // 文物展位（y 为展台顶面高度）
  relicSpots: [
    { id: 'clock', x: 25.2, y: 3.4, z: -85.6, ry: 0.5, stand: [1.5, 0.25, 1.2] },
    { id: 'vase', x: -38, y: 8.1, z: -197, ry: 0.6, stand: [0.9, 0.95, 0.9] },
    { id: 'scroll', x: -31, y: 0, z: -300, ry: 0.9, stand: [2.2, 0.85, 1.1] },
    { id: 'clepsydra', x: -19, y: 0, z: -395, ry: 0.6, stand: [1.7, 0.3, 3.4], standRot: true },
    { id: 'cup', x: 27.6, y: 2.5, z: -357.5, ry: -0.5, stand: [0.6, 1.0, 0.6] },
    { id: 'censer', x: 7.5, y: 1.6, z: -464.2, ry: -0.4, stand: [0.7, 0.95, 0.7] },
    { id: 'jade', x: -17, y: 0, z: -501, ry: 0.5, stand: [1.6, 0.35, 1.3] },
  ],
  // 舆图（北在右）：形状为 [类型, x0, x1, z0, z1]（世界坐标），节点为可前往的地点
  map: {
    vb: [-50, -68, 600, 136],
    shapes: [
      // 外城墙与午门
      ['wall', -64, -63, -546, 48], ['wall', 63, 64, -546, 48], ['wall', -64, 64, 46.8, 48], ['wall', -64, 64, -546, -544.8],
      ['gate', -55, 55, -8, 8], ['wall', -55, -37, 8, 48], ['wall', 37, 55, 8, 48],
      // 太和门
      ['platform', -30, 30, -105, -83], ['hall', -23.4, 23.4, -102.6, -85.4],
      // 太和殿广场两侧：弘义阁、体仁阁与廊庑
      ['hall', -63, -50, -152, -129], ['hall', 50, 63, -152, -129],
      ['hall', -60.5, -55.5, -127, -108], ['hall', 55.5, 60.5, -127, -108],
      ['hall', -60.5, -55.5, -173, -154], ['hall', 55.5, 60.5, -173, -154],
      // 三台与三大殿
      ['platform', -50, 50, -246, -176], ['platform', -36, 36, -286, -246],
      ['platform', -45.5, 45.5, -246, -180.5], ['platform', -31.5, 31.5, -281.5, -246],
      ['platform', -41, 41, -246, -185], ['platform', -27, 27, -277, -246],
      ['hall', -30.2, 30.2, -219, -191], ['hall', -6, 6, -242, -230], ['hall', -23, 23, -270, -251],
      // 乾清门广场
      ['hall', -50.5, -45.5, -310, -290], ['hall', 45.5, 50.5, -310, -290],
      ['wall', -50, -16, -315.5, -314.5], ['wall', 16, 50, -315.5, -314.5],
      ['platform', -16, 16, -322, -308], ['hall', -12, 12, -320, -310],
      // 后三宫
      ['platform', -4, 4, -352, -322], ['platform', -30, 30, -386, -352],
      ['hall', -21.5, 21.5, -381.2, -358.8],
      ['platform', -9, 9, -404, -386], ['hall', -5.7, 5.7, -400.7, -389.3],
      ['platform', -28, 28, -430, -404], ['hall', -21.5, 21.5, -427, -406],
      ['hall', -52.5, -47.5, -431, -325], ['hall', 47.5, 52.5, -431, -325],
      ['wall', -52, -12.6, -440.4, -439.6], ['wall', 12.6, 52, -440.4, -439.6],
      ['gate', -10.4, 10.4, -444.3, -435.7],
      // 御花园
      ['green', -42, 42, -514, -440],
      ['wall', -42.4, -41.6, -514, -440], ['wall', 41.6, 42.4, -514, -440],
      ['wall', -42, -12.6, -514.4, -513.6], ['wall', 12.6, 42, -514.4, -513.6],
      ['wall', -17.3, -16.7, -488, -454], ['wall', 16.7, 17.3, -488, -454],
      ['wall', -17, -5.2, -454.3, -453.7], ['wall', 5.2, 17, -454.3, -453.7],
      ['wall', -17, -4.8, -488.3, -487.7], ['wall', 4.8, 17, -488.3, -487.7],
      ['gate', -5.1, 5.1, -457.9, -450.1], ['platform', -15, 15, -482.6, -462], ['hall', -11.8, 11.8, -480.2, -467.8],
      ['gate', -4.8, 4.8, -490.4, -485.6],
      ['hall', 21.5, 30.5, -452.5, -441.5], ['hall', -30.5, -21.5, -452.5, -441.5],
      ['hall', 24.2, 33.8, -491.4, -480.6], ['hall', -33.8, -24.2, -491.4, -480.6],
      ['rock', 20, 37, -511.5, -496],
      ['hall', -39.8, -20.2, -511, -501],
      ['hall', -39.2, -28.8, -481.8, -462.2], ['hall', 28.8, 39.2, -481.8, -462.2],
      // 顺贞门与神武门
      ['gate', -10.4, 10.4, -518.3, -509.7], ['gate', -30, 30, -538, -524],
      ['wall', -64, -30, -531.7, -530.3], ['wall', 30, 64, -531.7, -530.3],
    ],
    river: { z: -56, curve: 3.5, half: 5.5, halfX: 45, bridges: [[-21, 5], [-10.5, 5], [0, 6.5], [10.5, 5], [21, 5]] },
    trees: [
      [-9, -447.5, 3.2], [9, -447.5, 3.2], [-36, -451, 3.2], [37, -449, 3.2], [-25.5, -459, 3.2], [25.5, -459, 3.2], [-38, -457, 3.2],
      [-24, -474, 3.2], [24, -474, 3.2], [-38, -486, 3.2], [38, -484, 3.2], [-12, -497.5, 3.2], [12, -497.5, 3.2], [-38, -500, 3.2],
      [9, -505, 3.2], [-8, -505, 3.2], [-23, -503, 3.2], [37, -492, 3.2],
      [-14, -446.5, 2.2], [14, -446.5, 2.2], [-31, -456.5, 2.2], [31, -456.5, 2.2], [-6, -454.5, 2.2], [6, -454.5, 2.2],
      [-18.5, -489.5, 2.4], [18.5, -489.5, 2.4], [-35, -497, 2.4],
      [-38, -492, 2.4], [15, -490.5, 2.4], [36, -459, 2.4], [-36, -466, 2.4],
      [-36, -456, 2.6], [36, -456, 2.6], [-37, -492, 2.6], [37, -492, 2.6],
    ],
    // 可前往的地点（yaw：0 朝北，-π/2 朝东，π/2 朝西，π 朝南）
    nodes: [
      { id: 'wumen', name: '午门', x: 0, z: 30, yaw: 0, dy: -7 },
      { id: 'jinshui', name: '内金水桥', x: 0, z: -40, yaw: 0, dy: -7 },
      { id: 'taihemen', name: '太和门', x: 0, z: -75, yaw: 0, dy: 12 },
      { id: 'plaza', name: '太和殿广场', x: 0, z: -140, yaw: 0, dy: -7 },
      { id: 'hongyi', name: '弘义阁', x: -44, z: -140.5, yaw: Math.PI / 2, dy: -6 },
      { id: 'tiren', name: '体仁阁', x: 44, z: -140.5, yaw: -Math.PI / 2, dy: 12 },
      { id: 'taihe', name: '太和殿', x: 0, z: -186, yaw: 0, dy: -7 },
      { id: 'riguang', name: '日晷', x: 33, z: -187, yaw: -0.876, dy: 12 },
      { id: 'jialiang', name: '嘉量', x: -33, z: -187, yaw: 0.876, dy: -6 },
      { id: 'zhonghe', name: '中和殿', x: 0, z: -226, yaw: 0, dy: 12 },
      { id: 'baohe', name: '保和殿', x: 0, z: -247, yaw: 0, dy: -7 },
      { id: 'qqplaza', name: '乾清门广场', x: 0, z: -295, yaw: 0, dy: -7 },
      { id: 'qianqingmen', name: '乾清门', x: 0, z: -305, yaw: 0, dy: 12 },
      { id: 'qianqinggong', name: '乾清宫', x: 0, z: -353, yaw: 0, dy: -7 },
      { id: 'jiaotai', name: '交泰殿', x: 0, z: -388.5, yaw: 0, dy: 12 },
      { id: 'kunninggong', name: '坤宁宫', x: 0, z: -405.6, yaw: 0, dy: -7 },
      { id: 'kunningmen', name: '坤宁门', x: 0, z: -436, yaw: 0, dy: 12 },
      { id: 'garden', name: '御花园', x: 0, z: -447, yaw: 0, dy: -7 },
      { id: 'qinan', name: '钦安殿', x: 0, z: -463, yaw: 0, dy: 12 },
      { id: 'wanchun', name: '万春亭', x: 26, z: -447, yaw: Math.PI / 2, dy: -6 },
      { id: 'fubi', name: '浮碧亭', x: 29, z: -486, yaw: Math.PI / 2, dy: 12 },
      { id: 'rockery', name: '堆秀山', x: 21, z: -493, yaw: -Math.PI / 2, dy: -6 },
      { id: 'yanhui', name: '延晖阁', x: -30, z: -497.5, yaw: 0, dy: -6 },
      { id: 'shunzhen', name: '顺贞门', x: 0, z: -505, yaw: 0, dy: -7 },
      { id: 'shenwu', name: '神武门', x: 0, z: -516.8, yaw: 0, dy: 12 },
    ],
  },
};

const slab = (x0, x1, z0, z1) => metricUV(box(x1 - x0, 0.08, z1 - z0), 3).translate((x0 + x1) / 2, 0.02, (z0 + z1) / 2);
const path = (x0, x1, z0, z1) => metricUV(box(x1 - x0, 0.06, z1 - z0), 2.4).translate((x0 + x1) / 2, 0.05, (z0 + z1) / 2);

function pavilion(ctx, id, x, y, z, o = {}) {
  buildHall(ctx, {
    id,
    x,
    y,
    z,
    baysX: [3.4, 3.4, 3.4],
    baysZ: [3.4, 3.4, 3.4],
    colH: 4.2,
    colR: 0.26,
    baseH: 0.3,
    baseOut: 0.9,
    steps: 'none',
    roof: 'cuanjian',
    roofH: 4.2,
    overhang: 1.5,
    double: true,
    inset: 1.9,
    finial: 1.5,
    beasts: 3,
    lanterns: false,
    detail: 1,
    sides: { front: OPEN3, back: OPEN3, left: OPEN3, right: OPEN3 },
    ...o,
  });
}

function placeLion(ctx, geo, x, y, z, ry, s, mat, pedH) {
  if (!ctx.reg.hasGeo(geo)) return;
  const hw = 1.2 * s + 0.2;
  const hd = 1.45 * s + 0.2;
  const g = rectMoulding(hw, hd, xumizuoProfile(pedH, 0.12), 2);
  g.translate(x, y, z);
  ctx.geo(g, 'marble');
  ctx.geo(planeXZ(hw * 2, hd * 2, 2, pedH).translate(x, 0, z), 'marble');
  ctx.inst(geo, mat, mat4(x, y + pedH, z, 0, ry, 0, s, s, s));
  ctx.box(x - hw, z - hd, x + hw, z + hd);
}

function placeAnimal(ctx, geo, x, y, z, ry, s, mat) {
  if (!ctx.reg.hasGeo(geo)) return;
  ctx.inst(geo, mat, mat4(x, y, z, 0, ry, 0, s, s, s));
  ctx.circle(x, z, 0.7 * s);
}

function lampPost(ctx, x, y, z, ry = 0) {
  ctx.inst('lampPost', 'wooddark', mat4(x, y, z, 0, ry, 0));
  const sc = 0.9;
  const lx = x + Math.sin(ry) * 0.7;
  const lz = z + Math.cos(ry) * 0.7;
  ctx.app.lanterns.push({ x: lx, y: y + 2.45, z: lz, s: sc });
  const L = mat4(lx, y + 2.9, lz, 0, 0, 0, sc, sc, sc);
  ctx.inst('lanternFrame', 'lanternFrame', L);
  ctx.inst('lanternSilk', 'lanternSilk', L);
  ctx.inst('lanternTassel', 'tassel', L);
  ctx.circle(x, z, 0.3);
}

function stand(ctx, x, y, z, w, h, d, ry = 0) {
  const g1 = metricUV(box(w, h, d), 2);
  g1.rotateY(ry);
  g1.translate(x, y + h / 2, z);
  ctx.geo(g1, 'marble2');
  const g2 = box(w + 0.08, 0.05, d + 0.08);
  g2.rotateY(ry);
  g2.translate(x, y + h + 0.025, z);
  ctx.geo(g2, 'wooddark');
  if (ry === 0) ctx.box(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
  else ctx.circle(x, z, Math.hypot(w, d) / 2);
}

// ---------------- 午门 ----------------
function wumen(ctx) {
  ctx.begin('wumen-base', [0, 6, 10], 0, 0, 0, 0);
  buildGateBase(ctx, {
    hw: 55,
    hd: 8,
    h: 12,
    tunnels: [
      { x: 0, w: 6, h: 8.2 },
      { x: -11.5, w: 4.6, h: 6.8 },
      { x: 11.5, w: 4.6, h: 6.8 },
    ],
    doors: true,
    skip: { front: true, back: true, left: true, right: true },
  });
  corniceRun(ctx, 0, 8, 75.5, 0, 1, 12);
  corniceRun(ctx, 0, -8, 111.5, 0, -1, 12);
  corniceRun(ctx, 55, 0, 17.5, 1, 0, 12);
  corniceRun(ctx, -55, 0, 17.5, -1, 0, 12);
  buildWallBlock(ctx, { x0: 37, x1: 55, z0: 8, z1: 48, h: 12, faces: 'rfl' });
  buildWallBlock(ctx, { x0: -55, x1: -37, z0: 8, z1: 48, h: 12, faces: 'lfr' });
  ctx.end();
  buildHall(ctx, {
    id: 'wumen',
    x: 0,
    y: 12,
    z: 0,
    baysX: [5, 6.5, 6.5, 7.5, 8.4, 7.5, 6.5, 6.5, 5],
    baysZ: [3.2, 5.6, 3.2],
    colH: 6.2,
    colR: 0.4,
    baseH: 0.3,
    baseOut: 1.0,
    steps: 'none',
    roof: 'wudian',
    roofH: 8.2,
    overhang: 2.3,
    double: true,
    inset: 3.0,
    beasts: 9,
    wen: 2.2,
    plaque: '午門',
    upperWallH: 1.9,
    lanterns: false,
    sides: { front: ['wall', 'door', 'door', 'door', 'door', 'door', 'door', 'door', 'wall'], back: Array(9).fill('wall'), left: WALLS, right: WALLS },
  });
  for (const [sx, z] of [
    [1, 2],
    [-1, 2],
    [1, 42],
    [-1, 42],
  ]) {
    pavilion(ctx, `wumen-ting-${sx > 0 ? 'e' : 'w'}-${z}`, sx * 46, 12, z);
  }
  for (const sx of [-1, 1]) {
    buildCorridor(ctx, { id: `wumen-yc-${sx > 0 ? 'e' : 'w'}`, x: sx * 46, y: 12, z: 22, rot: (-sx * PI) / 2, bays: 8, bayW: 3.5, depth: 5.5, colH: 3.8, floorH: 0.25, lanterns: 3, detail: 1, tile: 'roofQing' });
  }
}

// ---------------- 午门内广场与内金水河 ----------------
function wumenInner(ctx) {
  ctx.begin('inner', [0, 0, -46], 0, 0, 0, 0);
  buildRiver(ctx);
  ctx.geo(slab(-3, 3, -50.2, -8), 'slab');
  ctx.geo(slab(-3, 3, -80.5, -61.9), 'slab');
  ctx.end();
  for (const sx of [-1, 1]) {
    buildCorridor(ctx, { id: `chaofang-${sx > 0 ? 'e' : 'w'}`, x: sx * 47.5, y: 0, z: -46, rot: (-sx * PI) / 2, bays: 18, bayW: 3.55, depth: 5, lanterns: 3, detail: 1 });
  }
}

// ---------------- 太和门 ----------------
function taihemen(ctx) {
  ctx.begin('taihemen-base', [0, 3, -94], 0, 0, 0, 0);
  buildTier(ctx, {
    rects: [{ x0: -30, x1: 30, z0: -105, z1: -83 }],
    y0: 0,
    y1: 3.4,
    stairs: [
      { side: 'front', at: 0, w: 9, yulu: 3.4 },
      { side: 'front', at: -19, w: 5 },
      { side: 'front', at: 19, w: 5 },
      { side: 'back', at: 0, w: 9, yulu: 3.4 },
      { side: 'back', at: -19, w: 5 },
      { side: 'back', at: 19, w: 5 },
    ],
  });
  placeLion(ctx, 'lion', 13, 0, -78.6, 0.12, 1.0, 'bronzeTri', 1.4);
  placeLion(ctx, 'lioness', -13, 0, -78.6, -0.12, 1.0, 'bronzeTri', 1.4);
  for (const sx of [-1, 1]) {
    placeDing(ctx, sx * 22, 0, -79.4, sx * 0.4);
    placeVat(ctx, sx * 24, 0, -108.5);
    placeVat(ctx, sx * 12, 0, -108.5);
  }
  ctx.end();
  const side = ['wall', 'window', 'door', 'dooropen', 'dooropen', 'dooropen', 'door', 'window', 'wall'];
  buildHall(ctx, {
    id: 'taihemen',
    x: 0,
    y: 3.4,
    z: -94,
    baysX: [4.4, 5, 5.2, 5.6, 6.4, 5.6, 5.2, 5, 4.4],
    baysZ: [3.4, 5.2, 5.2, 3.4],
    colH: 6.0,
    colR: 0.4,
    baseH: 0.3,
    baseOut: 1.2,
    steps: 'none',
    roof: 'xieshan',
    endRun: 5.2,
    roofH: 7.4,
    overhang: 2.3,
    double: true,
    inset: 3.2,
    beasts: 9,
    wen: 2.2,
    plaque: '太和門',
    upperWallH: 2.0,
    lanterns: true,
    lanternEvery: 2,
    backPorch: true,
    sides: { front: side, back: side, left: Array(4).fill('wall'), right: Array(4).fill('wall') },
  });
}

// ---------------- 太和殿广场 ----------------
function taihePlaza(ctx) {
  ctx.begin('taihe-plaza', [0, 0, -140], 0, 0, 0, 0);
  ctx.geo(slab(-3.2, 3.2, -171.4, -105.2), 'slab');
  for (const sx of [-1, 1]) {
    placeVat(ctx, sx * 26, 0, -124);
    placeVat(ctx, sx * 26, 0, -160);
  }
  ctx.end();
  for (const sx of [-1, 1]) {
    const e = sx > 0 ? 'e' : 'w';
    buildCorridor(ctx, { id: `taihe-c1-${e}`, x: sx * 58, y: 0, z: -117.5, rot: (-sx * PI) / 2, bays: 5, bayW: 3.8, depth: 5, lanterns: 2 });
    buildCorridor(ctx, { id: `taihe-c2-${e}`, x: sx * 58, y: 0, z: -163.5, rot: (-sx * PI) / 2, bays: 5, bayW: 3.8, depth: 5, lanterns: 2 });
    buildHall(ctx, {
      id: sx > 0 ? 'tirenge' : 'hongyige',
      x: sx * 56.5,
      y: 0,
      z: -140.5,
      rot: (-sx * PI) / 2,
      baysX: [4.2, 4.8, 5.2, 4.8, 4.2],
      baysZ: [4, 5, 4],
      colH: 5.2,
      colR: 0.34,
      baseH: 1.2,
      baseOut: 1.5,
      steps: 'front',
      roof: 'xieshan',
      endRun: 4.4,
      roofH: 5.6,
      overhang: 2.0,
      double: true,
      inset: 2.6,
      beasts: 7,
      wen: 1.7,
      plaque: sx > 0 ? '體仁閣' : '弘義閣',
      upperWallH: 1.8,
      lanternEvery: 2,
      detail: 1,
      sides: { front: ['window', 'door', 'door', 'door', 'window'], back: Array(5).fill('wall'), left: WALLS, right: WALLS },
    });
  }
}

// ---------------- 三台与三大殿 ----------------
function santai(ctx) {
  ctx.begin('santai', [0, 4, -230], 0, 0, 0, 0);
  for (let k = 0; k < 3; k++) {
    const y0 = k * 2.7;
    const ins = k * 4.5;
    buildTier(ctx, {
      rects: [
        { x0: -50 + ins, x1: 50 - ins, z0: -246, z1: -176 - ins, gaps: { back: [[-36 + ins, 36 - ins]] } },
        { x0: -36 + ins, x1: 36 - ins, z0: -286 + ins, z1: -246, skip: { front: true } },
      ],
      y0,
      y1: y0 + 2.7,
      stairs: [
        { side: 'front', at: 0, w: 13, yulu: 4.2 },
        { side: 'front', at: -24, w: 6 },
        { side: 'front', at: 24, w: 6 },
        { side: 'left', at: -205, w: 6 },
        { side: 'right', at: -205, w: 6 },
        { side: 'back', at: 0, w: 12, yulu: 4.6 },
        { side: 'back', at: -18, w: 5 },
        { side: 'back', at: 18, w: 5 },
      ],
    });
    for (const x of [-39, -15, 15, 39]) if (k < 2) placeDing(ctx, x, y0 + 2.7, -176 - ins - 1.6, x > 0 ? 0.5 : -0.5);
    if (k === 2) for (const x of [-39.3, 39.3]) placeDing(ctx, x, y0 + 2.7, -186.9, x > 0 ? 0.5 : -0.5);
  }
  placeRiguang(ctx, 36, 8.1, -190.5);
  placeJialiang(ctx, -36, 8.1, -190.5);
  placeAnimal(ctx, 'crane', 21, 8.1, -188.6, 0.3, 1.0, 'bronzeTri');
  placeAnimal(ctx, 'tortoise', -21, 8.1, -188.6, -0.3, 1.0, 'bronzeTri');
  for (const sx of [-1, 1]) {
    placeVat(ctx, sx * 35.4, 8.1, -200);
    placeVat(ctx, sx * 35.4, 8.1, -214);
  }
  ctx.end();

  buildHall(ctx, {
    id: 'taihedian',
    x: 0,
    y: 8.1,
    z: -205,
    baysX: [3.6, 5.6, 5.6, 5.6, 5.6, 8.4, 5.6, 5.6, 5.6, 5.6, 3.6],
    baysZ: [3.2, 5.8, 10, 5.8, 3.2],
    colH: 7.5,
    colR: 0.45,
    baseH: 0.9,
    baseOut: 2.4,
    steps: 'frontback',
    roof: 'wudian',
    roofH: 10.5,
    overhang: 2.6,
    double: true,
    inset: 3.2,
    beasts: 10,
    wen: 2.8,
    plaque: '太和殿',
    upperWallH: 3.0,
    lift: 0.4,
    interior: true,
    throne: 1.0,
    lanternEvery: 2,
    sides: { front: axisDoors(11), back: axisDoors(11), left: Array(5).fill('wall'), right: Array(5).fill('wall') },
  });
  buildHall(ctx, {
    id: 'zhonghedian',
    x: 0,
    y: 8.1,
    z: -236,
    baysX: [3.8, 4.4, 3.8],
    baysZ: [3.8, 4.4, 3.8],
    colH: 5.6,
    colR: 0.36,
    baseH: 0.5,
    baseOut: 1.6,
    steps: 'frontback',
    roof: 'cuanjian',
    roofH: 6.2,
    overhang: 2.0,
    finial: 2.3,
    beasts: 9,
    plaque: '中和殿',
    lanterns: true,
    lanternEvery: 2,
    interior: true,
    innerCols: false,
    throne: 0.72,
    sides: { front: ['window', 'dooropen', 'window'], back: ['window', 'dooropen', 'window'], left: ['window', 'door', 'window'], right: ['window', 'door', 'window'] },
  });
  buildHall(ctx, {
    id: 'baohedian',
    x: 0,
    y: 8.1,
    z: -260.5,
    baysX: [4.2, 4.8, 5.2, 5.6, 6.4, 5.6, 5.2, 4.8, 4.2],
    baysZ: [2.8, 4.4, 4.6, 4.4, 2.8],
    colH: 6.6,
    colR: 0.42,
    baseH: 0.6,
    baseOut: 1.8,
    steps: 'frontback',
    roof: 'xieshan',
    endRun: 5.4,
    roofH: 8.0,
    overhang: 2.4,
    double: true,
    inset: 3.0,
    beasts: 9,
    wen: 2.4,
    plaque: '保和殿',
    upperWallH: 2.2,
    lanterns: true,
    lanternEvery: 2,
    interior: true,
    throne: 0.85,
    sides: { front: axisDoors(9), back: axisDoors(9), left: Array(5).fill('wall'), right: Array(5).fill('wall') },
  });
}

// ---------------- 乾清门广场与乾清门 ----------------
function qianqingmen(ctx) {
  ctx.begin('qianqingmen-plaza', [0, 0, -300], 0, 0, 0, 0);
  ctx.geo(slab(-3, 3, -305.4, -290.6), 'slab');
  for (const sx of [-1, 1]) {
    placeVat(ctx, sx * 13, 0, -302.5);
    placeLion(ctx, sx > 0 ? 'lion' : 'lioness', sx * 8.6, 0, -303.6, -sx * 0.15, 0.62, 'giltTri', 1.2);
    buildWall(ctx, { x0: sx * 16, z0: -315, x1: sx * 50, z1: -315, h: 6.2, t: 0.9, cap: 'roofQing' });
  }
  buildTier(ctx, {
    rects: [{ x0: -16, x1: 16, z0: -322, z1: -308, gaps: { back: [[-4.2, 4.2]] } }],
    y0: 0,
    y1: 1.5,
    stairs: [
      { side: 'front', at: 0, w: 8, yulu: 3 },
      { side: 'front', at: -10.5, w: 4 },
      { side: 'front', at: 10.5, w: 4 },
    ],
  });
  ctx.end();
  for (const sx of [-1, 1]) {
    buildCorridor(ctx, { id: `qianqingmen-c-${sx > 0 ? 'e' : 'w'}`, x: sx * 48, y: 0, z: -300, rot: (-sx * PI) / 2, bays: 5, bayW: 4.0, depth: 5, lanterns: 2 });
  }
  const side = ['wall', 'window', 'dooropen', 'window', 'wall'];
  buildHall(ctx, {
    id: 'qianqingmen',
    x: 0,
    y: 1.5,
    z: -315,
    baysX: [4.4, 4.8, 5.6, 4.8, 4.4],
    baysZ: [3, 4, 3],
    colH: 5.0,
    colR: 0.34,
    baseH: 0.25,
    baseOut: 1.0,
    steps: 'none',
    roof: 'xieshan',
    endRun: 4.2,
    roofH: 5.6,
    overhang: 2.0,
    beasts: 5,
    wen: 1.6,
    plaque: '乾清門',
    backPorch: true,
    sides: { front: side, back: side, left: WALLS, right: WALLS },
  });
}

// ---------------- 后三宫 ----------------
function qianqing(ctx) {
  ctx.begin('qianqing', [0, 2, -380], 0, 0, 0, 0);
  // 甬路
  buildTier(ctx, {
    rects: [{ x0: -4, x1: 4, z0: -352, z1: -322, gaps: { back: [[-4, 4]], front: [[-4, 4]] } }],
    y0: 0,
    y1: 1.5,
    stairs: [
      { side: 'left', at: -337, w: 4 },
      { side: 'right', at: -337, w: 4 },
    ],
  });
  buildTier(ctx, {
    rects: [{ x0: -4.5, x1: 4.5, z0: -352, z1: -350.4 }],
    y0: 1.5,
    y1: 2.5,
    rail: false,
    stairs: [{ side: 'front', at: 0, w: 8, yulu: 3, run: 1.65 }],
  });
  // 乾清宫台基
  buildTier(ctx, {
    rects: [{ x0: -30, x1: 30, z0: -386, z1: -352, gaps: { front: [[-5, 5]], back: [[-9, 9]] } }],
    y0: 0,
    y1: 2.5,
    stairs: [
      { side: 'front', at: -19, w: 5 },
      { side: 'front', at: 19, w: 5 },
      { side: 'left', at: -370, w: 5 },
      { side: 'right', at: -370, w: 5 },
    ],
  });
  // 交泰殿台基
  buildTier(ctx, {
    rects: [{ x0: -9, x1: 9, z0: -404, z1: -386, skip: { front: true, back: true } }],
    y0: 0,
    y1: 2.0,
    stairs: [
      { side: 'left', at: -395, w: 4 },
      { side: 'right', at: -395, w: 4 },
    ],
  });
  // 坤宁宫台基
  buildTier(ctx, {
    rects: [{ x0: -28, x1: 28, z0: -430, z1: -404, gaps: { front: [[-9, 9]] } }],
    y0: 0,
    y1: 2.5,
    stairs: [
      { side: 'back', at: 0, w: 9, yulu: 3.4 },
      { side: 'back', at: -17, w: 4.5 },
      { side: 'back', at: 17, w: 4.5 },
      { side: 'left', at: -417, w: 5 },
      { side: 'right', at: -417, w: 5 },
    ],
  });
  for (const sx of [-1, 1]) {
    placeJinshandian(ctx, sx * 22, 0, -346.3);
    placeVat(ctx, sx * 14, 0, -331);
    placeVat(ctx, sx * 14, 0, -342.5);
    placeDing(ctx, sx * 10, 2.5, -354.4, 0, 0.9);
    placeDing(ctx, sx * 27.5, 2.5, -354.4, 0, 0.9);
  }
  placeRiguang(ctx, 23.5, 2.5, -356.2);
  placeJialiang(ctx, -23.5, 2.5, -356.2);
  placeAnimal(ctx, 'crane', 15.5, 2.5, -355.4, 0.3, 0.85, 'bronzeTri');
  placeAnimal(ctx, 'tortoise', -15.5, 2.5, -355.4, -0.3, 0.85, 'bronzeTri');
  ctx.end();

  buildHall(ctx, {
    id: 'qianqinggong',
    x: 0,
    y: 2.5,
    z: -370,
    baysX: [3.8, 4.6, 4.8, 5.2, 6.2, 5.2, 4.8, 4.6, 3.8],
    baysZ: [3.2, 5, 6, 5, 3.2],
    colH: 6.2,
    colR: 0.4,
    baseH: 0.4,
    baseOut: 1.8,
    steps: 'none',
    roof: 'wudian',
    roofH: 8.6,
    overhang: 2.4,
    double: true,
    inset: 3.2,
    beasts: 9,
    wen: 2.4,
    plaque: '乾清宮',
    upperWallH: 2.2,
    lanternEvery: 2,
    interior: true,
    throne: 0.85,
    sides: { front: axisDoors(9), back: axisDoors(9), left: Array(5).fill('wall'), right: Array(5).fill('wall') },
  });
  buildHall(ctx, {
    id: 'jiaotaidian',
    x: 0,
    y: 2.0,
    z: -395,
    baysX: [3.6, 4.2, 3.6],
    baysZ: [3.6, 4.2, 3.6],
    colH: 5.2,
    colR: 0.34,
    baseH: 0.4,
    baseOut: 1.2,
    steps: 'none',
    roof: 'cuanjian',
    roofH: 5.6,
    overhang: 1.9,
    finial: 2.1,
    beasts: 9,
    plaque: '交泰殿',
    lanterns: true,
    lanternEvery: 2,
    interior: true,
    innerCols: false,
    throne: 0.72,
    sides: { front: ['window', 'dooropen', 'window'], back: ['window', 'dooropen', 'window'], left: ['window', 'door', 'window'], right: ['window', 'door', 'window'] },
  });
  buildHall(ctx, {
    id: 'kunninggong',
    x: 0,
    y: 2.5,
    z: -416.5,
    baysX: [3.8, 4.6, 4.8, 5.2, 6.2, 5.2, 4.8, 4.6, 3.8],
    baysZ: [3, 4.8, 5.4, 4.8, 3],
    colH: 6.0,
    colR: 0.4,
    baseH: 0.4,
    baseOut: 1.8,
    steps: 'none',
    roof: 'wudian',
    roofH: 8.2,
    overhang: 2.4,
    double: true,
    inset: 3.0,
    beasts: 9,
    wen: 2.3,
    plaque: '坤寧宮',
    upperWallH: 2.1,
    lanterns: true,
    lanternEvery: 2,
    interior: true,
    throne: 0.85,
    sides: { front: axisDoors(9), back: axisDoors(9), left: Array(5).fill('wall'), right: Array(5).fill('wall') },
  });
  for (const sx of [-1, 1]) {
    buildCorridor(ctx, {
      id: `qianqing-c-${sx > 0 ? 'e' : 'w'}`,
      x: sx * 50,
      y: 0,
      z: -378,
      rot: (-sx * PI) / 2,
      bays: 29,
      bayW: 3.65,
      depth: 5,
      lanterns: 2,
      bench: true,
      openBays: [2, 8, 14, 20, 26],
      detail: 1,
    });
    buildWall(ctx, { x0: sx * 12.6, z0: -440, x1: sx * 52, z1: -440, h: 5.2, t: 0.8, cap: 'roofQing' });
  }
  const side = ['wall', 'window', 'dooropen', 'window', 'wall'];
  buildHall(ctx, {
    id: 'kunningmen',
    x: 0,
    y: 0,
    z: -440,
    baysX: [3.6, 4.2, 5.2, 4.2, 3.6],
    baysZ: [2.6, 3.4, 2.6],
    colH: 4.4,
    colR: 0.28,
    baseH: 0.5,
    baseOut: 1.2,
    steps: 'none',
    roof: 'xieshan',
    endRun: 3.6,
    roofH: 4.6,
    overhang: 1.7,
    beasts: 5,
    wen: 1.3,
    backPorch: true,
    detail: 1,
    sides: { front: side, back: side, left: WALLS, right: WALLS },
  });
}

// ---------------- 御花园 ----------------
function garden(ctx) {
  ctx.begin('garden', [0, 0, -474], 0, 0, 0, 0);
  ctx.geo(metricUV(box(84, 0.06, 74), 3).translate(0, 0.01, -477), 'soil');
  // 花石子路
  ctx.geo(path(-1.6, 1.6, -450.4, -446), 'pebble');
  ctx.geo(path(-19, 19, -450.6, -447.4), 'pebble');
  for (const sx of [-1, 1]) {
    ctx.geo(path(sx * 21 - 1.5, sx * 21 + 1.5, -493, -450.6), 'pebble');
    ctx.geo(path(sx * 21 - 1.5, sx * 21 + 1.5, -500, -493), 'pebble');
  }
  ctx.geo(path(-40, 40, -494.6, -491.4), 'pebble');
  ctx.geo(path(-1.6, 1.6, -510, -494.6), 'pebble');
  // 围墙
  for (const sx of [-1, 1]) {
    buildWall(ctx, { x0: sx * 42, z0: -440, x1: sx * 42, z1: -514, h: 5.0, t: 0.8, cap: 'roofQing' });
    buildWall(ctx, { x0: sx * 12.6, z0: -514, x1: sx * 42, z1: -514, h: 5.0, t: 0.8, cap: 'roofQing' });
    // 钦安殿院墙（北面开承光门）
    buildWall(ctx, { x0: sx * 5.2, z0: -454, x1: sx * 17, z1: -454, h: 4.2, t: 0.6, cap: 'roofQing' });
    buildWall(ctx, { x0: sx * 17, z0: -454, x1: sx * 17, z1: -488, h: 4.2, t: 0.6, cap: 'roofQing' });
    buildWall(ctx, { x0: sx * 4.8, z0: -488, x1: sx * 17, z1: -488, h: 4.2, t: 0.6, cap: 'roofQing' });
  }
  // 钦安殿台基
  buildTier(ctx, {
    rects: [{ x0: -15, x1: 15, z0: -482.6, z1: -462 }],
    y0: 0,
    y1: 1.6,
    stairs: [
      { side: 'front', at: 0, w: 7, yulu: 2.6 },
      { side: 'front', at: -10, w: 3.5 },
      { side: 'front', at: 10, w: 3.5 },
      { side: 'back', at: 0, w: 5, run: 1.3 },
      { side: 'left', at: -473, w: 3.5 },
      { side: 'right', at: -473, w: 3.5 },
    ],
  });
  // 浮碧亭、澄瑞亭：石桥横跨水池
  for (const sx of [-1, 1]) {
    const cx = sx * 29;
    const cz = -486;
    ctx.geo(metricUV(box(11, 0.5, 0.5), 2).translate(cx, 0.25, cz - 4.6), 'marble2');
    ctx.geo(metricUV(box(11, 0.5, 0.5), 2).translate(cx, 0.25, cz + 4.6), 'marble2');
    ctx.geo(metricUV(box(0.5, 0.5, 9.7), 2).translate(cx - 5.5, 0.25, cz), 'marble2');
    ctx.geo(metricUV(box(0.5, 0.5, 9.7), 2).translate(cx + 5.5, 0.25, cz), 'marble2');
    ctx.geo(metricUV(box(4.6, 0.75, 9.7), 2).translate(cx, 0.375, cz), 'marble2');
    for (const s2 of [-1, 1]) {
      const w = new THREE.PlaneGeometry(3.2, 8.7);
      w.rotateX(-PI / 2);
      w.translate(cx + s2 * 3.2, 0.3, cz);
      ctx.geo(w, 'water');
      ctx.box(cx + s2 * 3.2 - 1.6, cz - 4.35, cx + s2 * 3.2 + 1.6, cz + 4.35, 0.4);
    }
  }
  // 堆秀山
  buildRockery(ctx, {
    x0: 20,
    x1: 37,
    z0: -511.5,
    z1: -496,
    top: 8,
    topRect: { x0: 24, x1: 32, z0: -509.5, z1: -502 },
    seed: 11,
    ramps: [
      { x0: 18.5, x1: 27, z0: -499.6, z1: -497.6, axis: 'x', a: 18.5, b: 27, h0: 0, h1: 5 },
      { x0: 27, x1: 30, z0: -499.6, z1: -497.6, axis: 'x', a: 27, b: 30, h0: 5, h1: 5, capB: true, open: ['z0'] },
      { x0: 28, x1: 30, z0: -503.4, z1: -499.6, axis: 'z', a: -499.6, b: -503.4, h0: 5, h1: 8 },
      { x0: 28, x1: 30, z0: -504.5, z1: -503.4, axis: 'z', a: -503.4, b: -504.5, h0: 8, h1: 8 },
    ],
  });
  ctx.box(27, -499.9, 28, -499.6, 6.1);
  // 古树
  const cy = [
    [-9, -447.5], [9, -447.5], [-36, -451], [37, -449], [-25.5, -459], [25.5, -459], [-38, -457], [-24, -474], [24, -474],
    [-38, -486], [38, -484], [-12, -497.5], [12, -497.5], [-38, -500], [9, -505], [-8, -505], [-23, -503], [37, -492],
  ];
  cy.forEach(([x, z], i) => buildTree(ctx, 'cypress', x, 0, z, 100 + i * 7));
  [[-14, -446.5], [14, -446.5], [-31, -456.5], [31, -456.5], [-6, -454.5], [6, -454.5]].forEach(([x, z], i) => buildTree(ctx, 'crabapple', x, 0, z, 300 + i * 5));
  [[-18.5, -489.5], [18.5, -489.5], [-35, -497]].forEach(([x, z], i) => buildTree(ctx, 'magnolia', x, 0, z, 400 + i * 3));
  [[-38, -492], [15, -490.5], [36, -459], [-36, -466]].forEach(([x, z], i) => buildTree(ctx, 'maple', x, 0, z, 500 + i * 3));
  [[-36, -456], [36, -456], [-37, -492], [37, -492]].forEach(([x, z], i) => buildTree(ctx, 'ginkgo', x, 0, z, 600 + i * 3));
  // 花坛
  for (const [x, z, m] of [
    [-5, -459.5, 'leafBlossom'], [5, -459.5, 'leafBlossom'], [-19, -456.5, 'leafMaple'], [19, -456.5, 'leafMaple'],
    [-24, -495.5, 'leafBlossom'], [24, -495.5, 'leafBlossom'], [-5, -497, 'leafMagnolia'], [5, -497, 'leafMagnolia'],
  ]) {
    ctx.geo(metricUV(box(3.4, 0.16, 1.4), 2).translate(x, 0.08, z), 'soil');
    for (let i = 0; i < 4; i++) buildShrub(ctx, x - 1.2 + i * 0.8, 0.1, z, 700 + i + x * 3, m, 0.6);
  }
  // 灯杆
  for (const [x, z, ry] of [
    [-3.4, -451.5, PI / 2], [3.4, -446.8, -PI / 2], [-17, -449, PI], [17, -449, PI], [-23, -470, PI / 2], [23, -470, -PI / 2],
    [-23, -493, PI / 2], [23, -493, -PI / 2], [-3.4, -503, PI / 2], [3.4, -496, -PI / 2], [-12, -448.4, 0], [12, -448.4, 0],
  ]) {
    lampPost(ctx, x, 0, z, ry);
  }
  for (const s of WORLD.relicSpots) stand(ctx, s.x, s.y, s.z, s.stand[0], s.stand[1], s.stand[2], s.standRot ? s.ry : 0);
  ctx.end();

  const gateSide = ['wall', 'dooropen', 'wall'];
  buildHall(ctx, {
    id: 'tianyimen',
    x: 0,
    y: 0,
    z: -454,
    baysX: [3.2, 3.8, 3.2],
    baysZ: [2.4, 3, 2.4],
    colH: 4.0,
    colR: 0.26,
    baseH: 0.4,
    baseOut: 1.0,
    steps: 'frontback',
    roof: 'xieshan',
    endRun: 3.4,
    roofH: 4.0,
    overhang: 1.6,
    beasts: 5,
    wen: 1.2,
    plaque: '天一門',
    plaqueH: 1.3,
    plaqueW: 0.8,
    backPorch: true,
    detail: 1,
    sides: { front: gateSide, back: gateSide, left: WALLS, right: WALLS },
  });
  buildHall(ctx, {
    id: 'qinandian',
    x: 0,
    y: 1.6,
    z: -474,
    baysX: [4.2, 4.8, 5.6, 4.8, 4.2],
    baysZ: [3.4, 5.6, 3.4],
    colH: 5.2,
    colR: 0.34,
    baseH: 0.3,
    baseOut: 1.2,
    steps: 'none',
    roof: 'luding',
    topRun: 4.0,
    roofH: 5.4,
    overhang: 2.0,
    double: true,
    inset: 2.6,
    finial: 1.9,
    beasts: 9,
    wen: 1.8,
    plaque: '欽安殿',
    upperWallH: 1.9,
    lanternEvery: 2,
    interior: true,
    throne: 0.75,
    sides: { front: ['window', 'door', 'dooropen', 'door', 'window'], back: ['wall', 'wall', 'dooropen', 'wall', 'wall'], left: WALLS, right: WALLS },
  });
  buildHall(ctx, {
    id: 'chengguangmen',
    x: 0,
    y: 0,
    z: -488,
    baysX: [3.0, 3.6, 3.0],
    baysZ: [1.4, 2.0, 1.4],
    colH: 3.8,
    colR: 0.24,
    baseH: 0.35,
    baseOut: 0.5,
    steps: 'none',
    roof: 'wudian',
    roofH: 3.4,
    overhang: 1.5,
    beasts: 3,
    wen: 1.1,
    backPorch: true,
    detail: 1,
    sides: { front: ['wall', 'dooropen', 'wall'], back: ['wall', 'dooropen', 'wall'], left: WALLS, right: WALLS },
  });
  for (const sx of [-1, 1]) {
    const e = sx > 0 ? 'e' : 'w';
    pavilion(ctx, `wanchunting-${e}`, sx * 26, 0, -447, { baseH: 0.8, baseOut: 1.4, steps: 'frontback', lanterns: true, lanternScale: 1.0, finial: 1.7, detail: 2 });
    buildHall(ctx, {
      id: `fubiting-${e}`,
      x: sx * 29,
      y: 0.75,
      z: -486,
      baysX: [3.2, 3.2, 3.2],
      baysZ: [3.2, 3.2, 3.2],
      colH: 3.6,
      colR: 0.22,
      baseH: 0.2,
      baseOut: 0.8,
      steps: 'frontback',
      roof: 'cuanjian',
      roofH: 3.6,
      overhang: 1.3,
      finial: 1.3,
      beasts: 3,
      lanterns: true,
      lanternScale: 0.9,
      detail: 1,
      sides: { front: OPEN3, back: OPEN3, left: OPEN3, right: OPEN3 },
    });
  }
  buildHall(ctx, {
    id: 'yujingting',
    x: 28,
    y: 8,
    z: -505.6,
    baysX: [3.2],
    baysZ: [3.2],
    colH: 3.2,
    colR: 0.18,
    baseH: 0.25,
    baseOut: 0.5,
    steps: 'none',
    roof: 'cuanjian',
    roofH: 2.8,
    overhang: 1.1,
    finial: 1.0,
    beasts: 3,
    lanterns: true,
    lanternScale: 0.9,
    detail: 1,
    sides: { front: ['open'], back: ['open'], left: ['open'], right: ['open'] },
  });
  buildHall(ctx, {
    id: 'yanhuige',
    x: -30,
    y: 0,
    z: -506,
    baysX: [3.6, 4, 4.4, 4, 3.6],
    baysZ: [3, 4, 3],
    colH: 6.4,
    colR: 0.3,
    baseH: 0.6,
    baseOut: 1.2,
    steps: 'front',
    roof: 'xieshan',
    endRun: 3.6,
    roofH: 4.8,
    overhang: 1.8,
    double: true,
    inset: 2.2,
    beasts: 5,
    wen: 1.4,
    detail: 1,
    sides: { front: ['window', 'door', 'door', 'door', 'window'], back: Array(5).fill('wall'), left: WALLS, right: WALLS },
  });
  for (const sx of [-1, 1]) {
    buildHall(ctx, {
      id: sx > 0 ? 'jiangxuexuan' : 'yangxingzhai',
      x: sx * 34,
      y: 0,
      z: -472,
      rot: (-sx * PI) / 2,
      baysX: [3.6, 4, 4.4, 4, 3.6],
      baysZ: [3, 4.4, 3],
      colH: 4.4,
      colR: 0.28,
      baseH: 0.5,
      baseOut: 1.2,
      steps: 'front',
      roof: 'xieshan',
      endRun: 3.8,
      roofH: 4.4,
      overhang: 1.7,
      beasts: 5,
      wen: 1.3,
      lanternEvery: 2,
      detail: 1,
      sides: { front: ['window', 'door', 'door', 'door', 'window'], back: Array(5).fill('wall'), left: WALLS, right: WALLS },
    });
  }
  const side = ['wall', 'window', 'dooropen', 'window', 'wall'];
  buildHall(ctx, {
    id: 'shunzhenmen',
    x: 0,
    y: 0,
    z: -514,
    baysX: [3.6, 4.2, 5.2, 4.2, 3.6],
    baysZ: [2.6, 3.4, 2.6],
    colH: 4.4,
    colR: 0.28,
    baseH: 0.5,
    baseOut: 1.2,
    steps: 'frontback',
    roof: 'xieshan',
    endRun: 3.6,
    roofH: 4.6,
    overhang: 1.7,
    beasts: 5,
    wen: 1.3,
    backPorch: true,
    detail: 1,
    sides: { front: side, back: side, left: WALLS, right: WALLS },
  });
}

// ---------------- 神武门 ----------------
function shenwu(ctx) {
  ctx.begin('shenwu-base', [0, 5, -531], 0, 0, -531, 0);
  buildGateBase(ctx, {
    hw: 30,
    hd: 7,
    h: 10,
    tunnels: [
      { x: 0, w: 6, h: 7.6 },
      { x: -10.5, w: 4.4, h: 6.4 },
      { x: 10.5, w: 4.4, h: 6.4 },
    ],
    doors: true,
  });
  ctx.box(-3, -7, 3, -6.4);
  for (const sx of [-1, 1]) buildWall(ctx, { x0: sx * 30, z0: 0, x1: sx * 64, z1: 0, h: 7.5, t: 1.4 });
  ctx.end();
  buildHall(ctx, {
    id: 'shenwumen',
    x: 0,
    y: 10,
    z: -531,
    baysX: [4.4, 5, 5.6, 5, 4.4],
    baysZ: [3, 4.4, 3],
    colH: 5.6,
    colR: 0.38,
    baseH: 0.3,
    baseOut: 1.0,
    steps: 'none',
    roof: 'wudian',
    roofH: 7.4,
    overhang: 2.2,
    double: true,
    inset: 2.8,
    beasts: 9,
    wen: 2.0,
    plaque: '神武門',
    upperWallH: 1.9,
    lanterns: false,
    sides: { front: ['wall', 'door', 'door', 'door', 'wall'], back: Array(5).fill('wall'), left: WALLS, right: WALLS },
  });
}

// ---------------- 外围与远景 ----------------
function surround(ctx) {
  ctx.begin('surround', [0, 0, -245], 0, 0, 0, 0);
  for (const sx of [-1, 1]) {
    buildWall(ctx, { x0: sx * 64, z0: 48, x1: sx * 64, z1: -546, h: 8, t: 1.4 });
    buildWall(ctx, { x0: sx * 55, z0: 48, x1: sx * 64, z1: 48, h: 8, t: 1.4 });
  }
  buildWall(ctx, { x0: -64, z0: -546, x1: 64, z1: -546, h: 8, t: 1.4 });
  // 远景：景山五峰与万春亭
  const hill = (cx, cz, rx, rz, h, seed) => {
    const g = new THREE.PlaneGeometry(rx * 2, rz * 2, 28, 28);
    g.rotateX(-PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const d = Math.min(1, Math.hypot(x / rx, z / rz));
      const k = Math.cos(d * PI * 0.5);
      p.setY(i, h * k * k * (0.86 + 0.14 * Math.sin(x * 0.05 + seed) * Math.cos(z * 0.07 + seed)));
    }
    g.translate(cx, -1, cz);
    g.computeVertexNormals();
    ctx.geo(g, 'hill');
  };
  hill(0, -800, 150, 95, 46, 1);
  hill(-120, -790, 100, 70, 34, 2);
  hill(120, -790, 100, 70, 34, 3);
  hill(-215, -780, 80, 60, 24, 4);
  hill(215, -780, 80, 60, 24, 5);
  ctx.end();
  ctx.begin('jingshan', [0, 46, -800], 0, 0, 0, 0);
  // 万春亭（远景简化）
  const parts = [];
  parts.push(box(12, 5, 12).translate(0, 48.5, -800));
  const r1 = new THREE.CylinderGeometry(5, 11, 3.2, 4);
  r1.rotateY(PI / 4);
  parts.push(r1.translate(0, 52.6, -800));
  parts.push(box(6, 2.2, 6).translate(0, 55.2, -800));
  const r2 = new THREE.CylinderGeometry(0.4, 6.2, 4.6, 4);
  r2.rotateY(PI / 4);
  parts.push(r2.translate(0, 58.6, -800));
  for (const g of parts) ctx.geo(g, 'hillRoof');
  ctx.geo(box(12.4, 5.2, 12.4).translate(0, 48.5, -800), 'hillRed');
  ctx.end();
}

export function buildWorld(app) {
  const ctx = app.ctx;
  const M = app.M;
  registerProps(app.reg);
  registerTreeKit(app.reg);

  // 地面
  const ground = new THREE.Mesh(planeXZ(150, 620, 2.4, 0), M.ground);
  ground.position.set(0, 0, -245);
  ground.receiveShadow = true;
  app.worldRoot.add(ground);

  wumen(ctx);
  wumenInner(ctx);
  taihemen(ctx);
  taihePlaza(ctx);
  santai(ctx);
  qianqingmen(ctx);
  qianqing(ctx);
  garden(ctx);
  shenwu(ctx);
  surround(ctx);

  // 可行走范围（兜底）
  const c = app.col;
  c.zone(-37, 8, 37, 48);
  c.zone(-3, -8, 3, 8);
  c.zone(-45, -83, 45, -8);
  c.zone(-30, -105, 30, -83);
  c.zone(-56, -176, 56, -105);
  c.zone(-50, -290, 50, -176);
  c.zone(-48, -322, 48, -290);
  c.zone(-48, -440, 48, -322);
  c.zone(-3, -446, 3, -440);
  c.zone(-40, -512, 40, -446);
  c.zone(-3, -518, 3, -512);
  c.zone(-50, -523, 50, -516);

  app.batch.build(app.worldRoot, app.reg);
  buildRoofMap();
}
