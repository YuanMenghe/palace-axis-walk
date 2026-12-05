// 雕塑模型注册表：铜狮（雄 / 雌）、铜鹤、铜龟
// 网格由有向距离场 + 表面网格化生成（见 ./sdf/），构建期预计算成 assets/models/<id>.bin，
// 运行时解码；bin 缺失时现场生成（慢，但保证可用）。
import * as THREE from 'three';
import { loadBinary } from '../render/assets.js';
import { addPatch, worldPosPatch, noisePatch, weatherPatch, triplanarPatch } from '../render/patch.js';
import { buildModel } from './sdf/index.js';
import { decodeMesh } from './sdf/codec.js';

const geoCache = new Map();
const matCache = new Map();

// 解码 .bin（缺失则现场生成）→ THREE.BufferGeometry（只含 position / normal / index，无 UV）
function geometryFor(id) {
  let g = geoCache.get(id);
  if (g) return g;
  let mesh = null;
  const bin = loadBinary(`models/${id}.bin`);
  if (bin) {
    try {
      mesh = decodeMesh(bin);
    } catch (e) {
      console.warn(`模型 ${id}.bin 解码失败，改为现场生成：`, e);
    }
  }
  if (!mesh) {
    console.warn(`未找到预计算网格 models/${id}.bin，现场生成（较慢）`);
    mesh = buildModel(id);
  }
  const n = mesh.positions.length / 3;
  let normals = mesh.normals;
  if (!(normals instanceof Float32Array)) {
    const f = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) f[i] = normals[i] / 127;
    normals = f;
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  geoCache.set(id, g);
  return g;
}

const srgb2lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

// 贴图平均色（sRGB 0..1 三个通道）
function avgTex(tex) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(tex.image, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    const out = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) out[k] += d[i + k];
    return out.map((v) => v / (d.length / 4) / 255);
  } catch (e) {
    return null;
  }
}

// 无 UV 网格用的青铜材质：从 M.bronze 派生，颜色 / 粗糙度 / 金属度取贴图平均值，
// 细节用 patch.js 的三平面投影采样同一套青铜 arm 贴图。
function bronzeTri(M) {
  if (matCache.has(M)) return matCache.get(M);
  const base = M.bronze;
  let m = base;
  if (base && base.map) {
    const arm = base.roughnessMap || null;
    const col = avgTex(base.map);
    const a = arm ? avgTex(arm) : null;
    m = new THREE.MeshStandardMaterial({
      color: col
        ? new THREE.Color(srgb2lin(col[0]) * base.color.r, srgb2lin(col[1]) * base.color.g, srgb2lin(col[2]) * base.color.b)
        : base.color.clone(),
      roughness: base.roughness * (a ? a[1] : 0.5),
      metalness: base.metalness * (a ? a[2] : 1),
      envMapIntensity: base.envMapIntensity,
    });
    m.name = 'bronzeTri';
    if (arm) {
      const tri = triplanarPatch(arm, 1.5, 1);
      addPatch(m, tri.name, tri.fn);
    }
    addPatch(m, 'wpos', worldPosPatch);
    addPatch(m, 'noise', noisePatch);
    const w = weatherPatch({ snow: 0.8 });
    addPatch(m, w.name, w.fn);
  }
  matCache.set(M, m);
  return m;
}

function buildAnimal(id, M, reg) {
  const geo = geometryFor(id);
  if (reg) {
    reg.geo(id, geo);
    if (M.bronze && !reg.mats.has('bronzeTri')) reg.mat('bronzeTri', bronzeTri(M));
  }
  const mesh = new THREE.Mesh(geo, bronzeTri(M));
  mesh.name = 'sculpture:' + id;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.name = 'animal:' + id;
  g.add(mesh);
  return g;
}

// size = 包围盒 [宽, 高, 深]（米，含铜座；y=0 为底，+Z 为正面）
export const ANIMALS = {
  lion: { id: 'lion', size: [1.46, 2.42, 1.94], geo: 'lion', build: (M, reg) => buildAnimal('lion', M, reg) },
  lioness: { id: 'lioness', size: [1.46, 2.42, 1.94], geo: 'lioness', build: (M, reg) => buildAnimal('lioness', M, reg) },
  crane: { id: 'crane', size: [0.62, 1.9, 0.86], geo: 'crane', build: (M, reg) => buildAnimal('crane', M, reg) },
  tortoise: { id: 'tortoise', size: [0.86, 0.72, 1.36], geo: 'tortoise', build: (M, reg) => buildAnimal('tortoise', M, reg) },
};
