// 雕塑模型清单（构建期预计算与运行时兜底共用）。纯 JS，不依赖 DOM / three。
// 每个模型：{ baseH, base, shift, scale, parts: [{ name, cell, box, sdf }], hint }
//   baseH  铜座高度（米）；铜座由 base.js 生成，形体坐落在铜座顶面之上
//   shift  形体整体平移（米），用来让形体在铜座上居中
//   scale  形体整体缩放（形体坐标 → 模型坐标：先缩放、再平移）
//   parts  同一只模型的各个分辨率分区：
//          box 为 null 的部件网格化整只模型（并挖掉其余细网格的盒）；
//          box = [下角, 上角] 的部件只网格化盒内的表面，盒内表面略微外扩，
//          由粗网格在盒边界处接手 —— 这样头、脸、爪等细节可以用小得多的格距。
//   hint   形体所在的粗略范围（米）
import { meshSDF, mergeMeshes } from './mesher.js';
import { pedestal } from './base.js';
import { fineTaper } from './sdf.js';
import { makeLion } from './lion.js';
import { makeCrane } from './crane.js';
import { makeTortoise } from './tortoise.js';

export const MODEL_IDS = ['lion', 'lioness', 'crane', 'tortoise'];

const makers = {
  lion: () => makeLion({ female: false }),
  lioness: () => makeLion({ female: true }),
  crane: () => makeCrane(),
  tortoise: () => makeTortoise(),
};

const cache = {};
export function getModel(id) {
  if (!makers[id]) throw new Error('未知雕塑模型 ' + id);
  return cache[id] || (cache[id] = makers[id]());
}

/**
 * 网格化一只模型（雕塑本体 + 铜座），返回 { positions, normals, indices, parts }。
 * cellScale > 1 时整体放粗（运行时兜底可用）。
 */
export function buildModel(id, { cellScale = 1, log = null } = {}) {
  const m = getModel(id);
  const y0 = m.baseH;
  const sh = m.shift || [0, 0, 0];
  const sc = m.scale ?? 1;
  const meshes = [];
  const info = [];
  // 形体坐标 → 模型坐标：先缩放、再平移、最后抬到铜座顶面
  const toModel = (b) => [
    [b[0][0] * sc + sh[0], b[0][1] * sc + y0 + sh[1], b[0][2] * sc + sh[2]],
    [b[1][0] * sc + sh[0], b[1][1] * sc + y0 + sh[1], b[1][2] * sc + sh[2]],
  ];
  const SKIRT = 0.04;
  const SHRINK = 0.002; // 粗网格整体内缩：细网格的表面始终在它之上
  const fineParts = m.parts.filter((p) => p.box);
  for (const p of m.parts) {
    if (p.name === (globalThis.__skip || '')) continue;
    let sdf;
    let nrm;
    let bmin;
    let bmax;
    const raw = (x, y, z) => p.sdf((x - sh[0]) / sc, (y - y0 - sh[1]) / sc, (z - sh[2]) / sc) * sc;
    if (p.box) {
      const box = toModel(p.box);
      // 与自己相交、且格距更细的盒：让到它们的表面之下
      const finer = fineParts
        .filter((q) => q !== p && q.cell < p.cell)
        .map((q) => toModel(q.box))
        .filter((b) => b[0][0] < box[1][0] && b[1][0] > box[0][0] && b[0][1] < box[1][1] && b[1][1] > box[0][1] && b[0][2] < box[1][2] && b[1][2] > box[0][2]);
      const taper = fineTaper(box, finer);
      sdf = (x, y, z) => raw(x, y, z) + SHRINK - taper(x, y, z);
      nrm = raw;
      bmin = [box[0][0] - SKIRT, box[0][1] - SKIRT, box[0][2] - SKIRT];
      bmax = [box[1][0] + SKIRT, box[1][1] + SKIRT, box[1][2] + SKIRT];
    } else {
      sdf = (x, y, z) => raw(x, y, z) + (p.shrink ?? SHRINK);
      nrm = raw;
      const hb = toModel([m.hint.min, m.hint.max]);
      bmin = hb[0];
      bmax = hb[1];
    }
    const t0 = Date.now();
    const mesh = meshSDF(sdf, bmin, bmax, p.cell * cellScale, { open: !!p.box, nrm });
    meshes.push(mesh);
    info.push({ name: p.name, cell: p.cell, tris: mesh.indices.length / 3, touched: mesh.touched });
    if (log) {
      log(
        `  ${p.name.padEnd(6)} 格距 ${(p.cell * 100).toFixed(1).padStart(4)} cm  ${String(mesh.indices.length / 3).padStart(6)} 三角形  ${String(Date.now() - t0).padStart(5)} ms${mesh.touched ? '  ⚠ 表面碰到采样边界' : ''}`
      );
    }
  }
  meshes.push(pedestal(m.base));
  const out = mergeMeshes(meshes);
  out.parts = info;
  return out;
}
