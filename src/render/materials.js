// 材质库：CC0 PBR 贴图 + 程序化贴图；每套贴图都有程序化备用
import * as THREE from 'three';
import { loadSet } from './assets.js';
import { addPatch, worldPosPatch, weatherPatch, groundPatch, noisePatch, riverPatch, triplanarPatch, alphaCoveragePatch, ins, weatherUniforms, groundUniforms } from './patch.js';
import * as PT from './proctex.js';
import { canvasTexture, pixelCanvas, heightToNormalCanvas } from '../core/texgen.js';
import { fbm2 } from '../core/noise.js';
import { Registry } from '../core/batch.js';
import { leafCardTexture } from '../arch/kit.js';

const SET_NAMES = [
  'paving', 'slab', 'marble', 'marble2', 'wallred', 'wallpeel', 'brick',
  'woodred', 'wooddark', 'bronze', 'rock', 'bark', 'soil', 'pebble',
];

// 备用贴图的基础色（sRGB）、粗糙度、金属度
const FALLBACK = {
  paving: [128, 126, 120, 0.85, 0],
  slab: [150, 147, 138, 0.8, 0],
  marble: [214, 210, 200, 0.6, 0],
  marble2: [192, 191, 186, 0.6, 0],
  wallred: [150, 62, 48, 0.85, 0],
  wallpeel: [156, 66, 52, 0.85, 0],
  brick: [112, 108, 104, 0.9, 0],
  woodred: [150, 44, 34, 0.55, 0],
  wooddark: [70, 48, 34, 0.6, 0],
  bronze: [96, 84, 66, 0.5, 1],
  rock: [110, 108, 100, 0.9, 0],
  bark: [88, 72, 56, 0.9, 0],
  soil: [92, 84, 60, 0.95, 0],
  pebble: [110, 108, 104, 0.8, 0],
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));

function fallbackSet(name, aniso) {
  const [r, g, b, rough, metal] = FALLBACK[name];
  const S = 256;
  const hf = new Float32Array(S * S);
  const col = pixelCanvas(S, S, (x, y, o) => {
    const n = fbm2((x / S) * 8, (y / S) * 8, 5, 3, 8);
    hf[y * S + x] = n;
    const k = 0.78 + 0.44 * n;
    o[0] = r * k;
    o[1] = g * k;
    o[2] = b * k;
    o[3] = 255;
  });
  const arm = pixelCanvas(S, S, (x, y, o) => {
    const n = hf[y * S + x];
    o[0] = (0.75 + 0.25 * n) * 255;
    o[1] = clamp01(rough + (n - 0.5) * 0.3) * 255;
    o[2] = metal * 255;
    o[3] = 255;
  });
  return {
    map: canvasTexture(col, { srgb: true, aniso }),
    normalMap: canvasTexture(heightToNormalCanvas(hf, S, S, 6), { aniso }),
    arm: canvasTexture(arm, { aniso }),
  };
}

// 把贴图去饱和（用于色调过于鲜艳的素材）
function desaturate(tex, amount, gain = 1) {
  const img = tex.image;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const id = ctx.getImageData(0, 0, w, h);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    d[i] = Math.min(255, (d[i] + (l - d[i]) * amount) * gain);
    d[i + 1] = Math.min(255, (d[i + 1] + (l - d[i + 1]) * amount) * gain);
    d[i + 2] = Math.min(255, (d[i + 2] + (l - d[i + 2]) * amount) * gain);
  }
  ctx.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = tex.anisotropy;
  return t;
}

export async function createMaterials({ aniso = 8, maxTex = 0 } = {}) {
  const sets = {};
  await Promise.all(
    SET_NAMES.map(async (n) => {
      sets[n] = await loadSet(n, { aniso, maxSize: maxTex });
    })
  );
  const usedFallback = [];
  for (const n of SET_NAMES) {
    if (!sets[n].map || !sets[n].normalMap || !sets[n].arm) {
      sets[n] = fallbackSet(n, aniso);
      usedFallback.push(n);
    }
  }

  weatherUniforms.uNoiseTex.value = PT.noiseTexture();
  groundUniforms.uCrackTex.value = PT.crackTexture();

  const reg = new Registry();
  const M = {};

  const std = (set, p = {}) => {
    const ns = p.normalScale ?? 1;
    const m = new THREE.MeshStandardMaterial({
      map: set.map,
      normalMap: set.normalMap,
      roughnessMap: set.arm,
      aoMap: set.arm,
      metalnessMap: set.arm,
      roughness: p.roughness ?? 1,
      metalness: p.metalness ?? 1,
      color: p.color ?? 0xffffff,
      normalScale: new THREE.Vector2(ns, ns),
      aoMapIntensity: p.ao ?? 1,
      envMapIntensity: p.env ?? 1,
    });
    if (p.side) m.side = p.side;
    return m;
  };
  const wx = (m, o = {}) => {
    addPatch(m, 'wpos', worldPosPatch);
    addPatch(m, 'noise', noisePatch);
    const w = weatherPatch(o);
    addPatch(m, w.name, w.fn);
    return m;
  };
  const regMat = (key, m) => {
    reg.mat(key, m);
    M[key] = m;
    return m;
  };

  // 纯色材质（带缓存）
  const flats = new Map();
  M.flat = (hex, rough = 0.7, metal = 0, extra = {}) => {
    const key = hex + '|' + rough + '|' + metal + '|' + JSON.stringify(extra);
    if (!flats.has(key)) {
      flats.set(key, wx(new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, ...extra })));
    }
    return flats.get(key);
  };

  // ---- 石作 ----
  const paving = std(sets.paving, { color: 0xdcd8d0 });
  addPatch(paving, 'wpos', worldPosPatch);
  addPatch(paving, 'noise', noisePatch);
  const gp = groundPatch({ cracks: 1, wear: 1 });
  addPatch(paving, gp.name, gp.fn);
  const wp = weatherPatch();
  addPatch(paving, wp.name, wp.fn);
  regMat('paving', paving);

  // 主地面：带内金水河开槽
  const ground = std(sets.paving, { color: 0xdcd8d0 });
  addPatch(ground, 'wpos', worldPosPatch);
  addPatch(ground, 'noise', noisePatch);
  const gp2 = groundPatch({ cracks: 1, wear: 1 });
  addPatch(ground, gp2.name, gp2.fn);
  addPatch(ground, 'river', riverPatch);
  const wp2 = weatherPatch();
  addPatch(ground, wp2.name, wp2.fn);
  regMat('ground', ground);

  // 御道石板：原素材偏黄，去饱和成暖灰
  sets.slab.map = desaturate(sets.slab.map, 0.74, 1.1);
  regMat('slab', wx(std(sets.slab, { color: 0xc4bfb2 })));
  regMat('marble', wx(std(sets.marble, { color: 0xe9e4d8, roughness: 0.9 })));
  regMat('marble2', wx(std(sets.marble2, { color: 0xe2ddd0, roughness: 0.9 })));
  regMat('yulu', wx(std(PT.yuluTextures(), { color: 0xe8e2d4 })));
  regMat('brick', wx(std(sets.brick, { color: 0xcfcac4 })));
  regMat('brickIn', std(sets.brick, { color: 0xcfcac4 }));

  // ---- 墙与木作 ----
  regMat('wallred', wx(std(sets.wallred, { color: 0xe9cfc6 })));
  regMat('wallpeel', wx(std(sets.wallpeel, { color: 0xdcc0b8 })));
  regMat('woodred', wx(std(sets.woodred, { color: 0xc8dcdc, roughness: 0.9, normalScale: 0.6 })));
  regMat('wooddark', wx(std(sets.wooddark, { color: 0xc8c0b8 })));
  regMat('woodredIn', std(sets.woodred, { color: 0xc8dcdc, roughness: 0.9, normalScale: 0.6 }));
  regMat('wooddarkIn', std(sets.wooddark, { color: 0xc8c0b8 }));

  // ---- 金属 ----
  regMat('bronze', wx(std(sets.bronze, { color: 0xb8ac98, env: 1.0 }), { snow: 0.8 }));
  regMat('gilt', wx(std(sets.bronze, { color: 0xffc86a, roughness: 0.62, env: 1.25 }), { snow: 0.6 }));
  // 室内宝座、嘉量等用的亮金（不依赖铜锈贴图）
  regMat('gold', M.flat(0xd9a441, 0.42, 0.6));
  regMat('goldIn', new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.42, metalness: 0.6 }));
  // 无 UV 的雕塑（铜狮等）用三平面投影材质
  const giltTri = new THREE.MeshStandardMaterial({ color: 0xffc86a, roughness: 0.5, metalness: 1, envMapIntensity: 1.2 });
  const tri = triplanarPatch(sets.bronze.arm, 1.5, 1);
  addPatch(giltTri, tri.name, tri.fn);
  addPatch(giltTri, 'wpos', worldPosPatch);
  addPatch(giltTri, 'noise', noisePatch);
  const gw = weatherPatch({ snow: 0.6 });
  addPatch(giltTri, gw.name, gw.fn);
  regMat('giltTri', giltTri);

  // ---- 琉璃瓦 ----
  const roofQing = PT.roofTileSet(0x4c7f7a, { rough: 0.3, dirt: 0.4, seed: 1 });
  regMat('roofQing', wx(std(roofQing, { metalness: 0, env: 1.15 })));
  const roofGrey = PT.roofTileSet(0x6f7d72, { rough: 0.55, dirt: 0.5, seed: 2 });
  regMat('roofGrey', wx(std(roofGrey, { metalness: 0 })));

  // ---- 园林 ----
  regMat('rock', wx(std(sets.rock, { color: 0xd8d6d0 })));
  regMat('bark', wx(std(sets.bark, { color: 0xc8c0b4 })));
  regMat('soil', wx(std(sets.soil, { color: 0xb8b0a0 })));
  regMat('pebble', wx(std(sets.pebble, { color: 0xd0ccc4 })));

  // ---- 水 ----
  const water = new THREE.MeshStandardMaterial({
    color: 0x26342f,
    roughness: 0.07,
    metalness: 0.0,
    normalMap: PT.waterNormalTexture(),
    normalScale: new THREE.Vector2(0.22, 0.22),
    envMapIntensity: 1.25,
  });
  regMat('water', water);

  // ---- 彩画、木作细节、灯 ----
  regMat('caihua', wx(new THREE.MeshStandardMaterial({ map: PT.caihuaTexture(), roughness: 0.62, metalness: 0 })));
  regMat('soffit', M.flat(0x4a221c, 0.85));
  regMat('gable', M.flat(0x7a3327, 0.8));
  regMat('dougong', wx(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 })));
  regMat('paper', new THREE.MeshStandardMaterial({ color: 0xb9ae94, roughness: 0.95, emissive: 0xffa050, emissiveIntensity: 0 }));
  // 远景隔扇贴图本身不透明，不需要 alpha 测试（部分驱动上 alphaToCoverage 会把不透明区域整片丢掉）
  const cardMat = (tex) => wx(new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.75 }));
  regMat('leafCardMat', cardMat(leafCardTexture(0.95, 2.6, 'door')));
  regMat('winCardMat', cardMat(leafCardTexture(0.95, 1.8, 'window')));
  regMat('lanternFrame', M.flat(0x3a2418, 0.55));
  regMat('tassel', M.flat(0x8a2a22, 0.85));
  regMat('tasselIn', new THREE.MeshStandardMaterial({ color: 0x8a2a22, roughness: 0.85, metalness: 0 }));
  regMat(
    'lanternSilk',
    new THREE.MeshStandardMaterial({ color: 0xe6d6ac, roughness: 0.85, emissive: 0xffb050, emissiveIntensity: 0, side: THREE.DoubleSide })
  );

  // ---- 树叶（颜色随季节变化，由天气系统逐帧设置） ----
  const leafMat = (tex, color) => {
    const m = new THREE.MeshStandardMaterial({ map: tex, color, alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 });
    addPatch(m, 'wpos', worldPosPatch);
    addPatch(m, 'noise', noisePatch);
    addPatch(m, 'a2c', alphaCoveragePatch);
    const w = weatherPatch({ snow: 0.9, wet: 0.3 });
    addPatch(m, w.name, w.fn);
    // 叶片法线统一朝外，不随正反面翻转
    addPatch(m, 'leafnormal', (shader) => {
      shader.fragmentShader = ins(shader.fragmentShader, '#include <normal_fragment_begin>', 'normal = normalize( vNormal );');
    });
    return m;
  };
  regMat('leafCypress', leafMat(PT.cypressLeafTexture(), 0x46603e));
  regMat('leafGinkgo', leafMat(PT.ginkgoLeafTexture(), 0x7a9a44));
  regMat('leafBlossom', leafMat(PT.blossomLeafTexture(), 0xffffff));
  regMat('leafMagnolia', leafMat(PT.magnoliaLeafTexture(), 0xffffff));
  regMat('leafMaple', leafMat(PT.mapleLeafTexture(), 0x6a9040));

  // ---- 远景 ----
  regMat('hill', M.flat(0x4a5546, 1.0));
  regMat('hillRoof', M.flat(0x4c7f7a, 0.6));
  regMat('hillRed', M.flat(0x8a3a2e, 0.8));

  return { M, reg, sets, usedFallback };
}
