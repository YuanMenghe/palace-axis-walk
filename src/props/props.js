// 陈设：铜缸、铜鼎、日晷、嘉量、江山社稷金殿
import * as THREE from 'three';
import { box, cyl, lathe, sphere, torus, merge, xf, mat4, metricUV } from '../core/geo.js';
import { balustradeRun } from '../arch/platform.js';

// 铜缸（门海）
function vatGeo() {
  const body = lathe(
    [
      [0.001, 0.0],
      [0.52, 0.0],
      [0.6, 0.05],
      [0.74, 0.3],
      [0.82, 0.62],
      [0.8, 0.9],
      [0.72, 1.1],
      [0.69, 1.2],
      [0.74, 1.26],
      [0.77, 1.32],
      [0.72, 1.34],
      [0.66, 1.26],
      [0.66, 1.1],
      [0.7, 0.8],
      [0.6, 0.3],
      [0.001, 0.12],
    ],
    28
  );
  const parts = [body];
  for (const sx of [-1, 1]) {
    parts.push(xf(sphere(0.14, 10, 8), sx * 0.8, 0.92, 0, 0, 0, 0, 0.6, 1, 1));
    parts.push(xf(torus(0.11, 0.022, 6, 14), sx * 0.87, 0.8, 0, 0, Math.PI / 2, 0));
  }
  return merge(parts);
}

// 铜鼎（带盖香炉）
function dingGeo() {
  const body = lathe(
    [
      [0.001, 0.5],
      [0.3, 0.5],
      [0.5, 0.58],
      [0.58, 0.76],
      [0.56, 0.95],
      [0.5, 1.05],
      [0.55, 1.1],
      [0.55, 1.14],
      [0.49, 1.14],
    ],
    24
  );
  const parts = [body];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    parts.push(xf(cyl(0.1, 0.07, 0.56, 8), Math.cos(a) * 0.38, 0.28, Math.sin(a) * 0.38, Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12));
  }
  for (const sx of [-1, 1]) parts.push(xf(torus(0.13, 0.03, 6, 12, Math.PI), sx * 0.5, 1.14, 0, 0, Math.PI / 2, 0));
  parts.push(
    lathe(
      [
        [0.5, 1.14],
        [0.46, 1.22],
        [0.3, 1.32],
        [0.12, 1.37],
        [0.1, 1.44],
        [0.16, 1.5],
        [0.1, 1.58],
        [0.001, 1.62],
      ],
      20
    )
  );
  return merge(parts);
}

// 日晷：石座 + 斜置圆盘（盘面垂直于极轴）+ 铜指针
const LAT_ELEV = (39.9 * Math.PI) / 180;
function riguangStoneGeo() {
  const parts = [];
  parts.push(xf(box(1.0, 0.22, 1.0), 0, 0.11, 0));
  parts.push(xf(box(0.8, 0.14, 0.8), 0, 0.29, 0));
  parts.push(xf(box(0.36, 1.05, 0.36), 0, 0.88, 0));
  parts.push(xf(box(0.62, 0.12, 0.62), 0, 1.46, 0));
  // 圆盘：法线指向北天极（仰角 = 纬度）
  const disk = cyl(0.56, 0.56, 0.07, 36);
  disk.rotateX(-(Math.PI / 2 - LAT_ELEV));
  disk.translate(0, 1.46 + 0.06 + 0.56 * Math.sin(LAT_ELEV), 0.56 * Math.cos(LAT_ELEV) * 0.0);
  parts.push(disk);
  // 托架
  parts.push(xf(box(0.12, 0.5, 0.5), 0, 1.66, 0));
  return merge(parts);
}

function riguangBronzeGeo() {
  const rod = cyl(0.014, 0.014, 1.0, 8);
  rod.rotateX(-(Math.PI / 2 - LAT_ELEV));
  rod.translate(0, 1.46 + 0.06 + 0.56 * Math.sin(LAT_ELEV), 0);
  return rod;
}

// 嘉量：汉白玉石亭 + 鎏金铜嘉量
function jialiangStoneGeo() {
  const parts = [];
  parts.push(xf(box(2.3, 0.3, 2.3), 0, 0.15, 0));
  parts.push(xf(box(1.9, 0.3, 1.9), 0, 0.45, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(xf(box(0.2, 1.5, 0.2), sx * 0.72, 1.35, sz * 0.72));
  parts.push(xf(box(1.75, 0.16, 1.75), 0, 2.18, 0));
  const roof = cyl(0.62, 1.3, 0.5, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 2.51, 0);
  parts.push(roof);
  parts.push(xf(box(0.95, 0.1, 0.95), 0, 2.8, 0));
  parts.push(xf(box(0.8, 0.7, 0.8), 0, 0.95, 0)); // 石座
  return merge(parts);
}

function jialiangBronzeGeo() {
  const parts = [];
  parts.push(xf(cyl(0.27, 0.27, 0.5, 20), 0, 1.65, 0));
  parts.push(xf(cyl(0.3, 0.3, 0.04, 20), 0, 1.92, 0));
  for (const sx of [-1, 1]) parts.push(xf(box(0.06, 0.4, 0.16), sx * 0.31, 1.65, 0));
  return merge(parts);
}

export function registerProps(reg) {
  reg.geo('vat', vatGeo());
  reg.geo('ding', dingGeo());
  reg.geo('riguangStone', riguangStoneGeo());
  reg.geo('riguangBronze', riguangBronzeGeo());
  reg.geo('jialiangStone', jialiangStoneGeo());
  reg.geo('jialiangBronze', jialiangBronzeGeo());
}

export function placeVat(ctx, x, y, z, s = 1) {
  ctx.geo(metricUV(box(1.9 * s, 0.32, 1.9 * s), 2).translate(x, y + 0.16, z), 'marble2');
  ctx.inst('vat', 'bronze', mat4(x, y + 0.32, z, 0, 0, 0, s, s, s));
  ctx.circle(x, z, 1.0 * s);
}

export function placeDing(ctx, x, y, z, ry = 0, s = 1.15) {
  ctx.inst('ding', 'bronze', mat4(x, y, z, 0, ry, 0, s, s, s));
  ctx.circle(x, z, 0.7 * s);
}

// 日晷：正面（+Z）朝南
export function placeRiguang(ctx, x, y, z) {
  ctx.inst('riguangStone', 'marble2', mat4(x, y, z));
  ctx.inst('riguangBronze', 'bronze', mat4(x, y, z));
  ctx.circle(x, z, 0.65);
}

export function placeJialiang(ctx, x, y, z) {
  ctx.inst('jialiangStone', 'marble', mat4(x, y, z));
  ctx.inst('jialiangBronze', 'gilt', mat4(x, y, z));
  ctx.circle(x, z, 1.35);
}

// 江山社稷金殿：文石台 + 鎏金小殿
export function placeJinshandian(ctx, x, y, z) {
  const stone = [];
  stone.push(metricUV(box(4.6, 0.3, 4.6), 2).translate(x, y + 0.15, z));
  stone.push(metricUV(box(4.0, 1.95, 4.0), 2).translate(x, y + 1.275, z));
  stone.push(metricUV(box(1.3, 1.2, 1.3), 2).translate(x, y + 2.85, z));
  for (const g of stone) ctx.geo(g, 'marble2');
  const top = y + 2.25;
  const i = 1.85;
  balustradeRun(ctx, x - i, z + i, x - 0.7, z + i, top, top, { spacing: 1.15, collide: false });
  balustradeRun(ctx, x + 0.7, z + i, x + i, z + i, top, top, { spacing: 1.15, collide: false });
  balustradeRun(ctx, x + i, z + i, x + i, z - i, top, top, { spacing: 1.15, collide: false });
  balustradeRun(ctx, x + i, z - i, x - i, z - i, top, top, { spacing: 1.15, collide: false });
  balustradeRun(ctx, x - i, z - i, x - i, z + i, top, top, { spacing: 1.15, collide: false });
  // 鎏金小殿：方身、重檐、上圆攒尖
  const g = [];
  const by = y + 3.45;
  g.push(xf(box(0.82, 0.5, 0.82), x, by + 0.25, z));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.push(xf(cyl(0.035, 0.035, 0.5, 8), x + sx * 0.42, by + 0.25, z + sz * 0.42));
  const r1 = cyl(0.5, 0.9, 0.2, 4);
  r1.rotateY(Math.PI / 4);
  g.push(xf(r1, x, by + 0.6, z));
  g.push(xf(cyl(0.3, 0.3, 0.22, 12), x, by + 0.8, z));
  g.push(xf(cyl(0.04, 0.62, 0.34, 16), x, by + 1.08, z));
  g.push(xf(sphere(0.075, 10, 8), x, by + 1.3, z));
  for (const q of g) ctx.geo(q, 'gilt');
  ctx.box(x - 2.3, z - 2.3, x + 2.3, z + 2.3);
}
