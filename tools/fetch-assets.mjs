// 下载 CC0 PBR 贴图（Poly Haven / ambientCG），统一成 1K JPG：<key>_col / _nor / _arm
// arm = R: AO, G: 粗糙度, B: 金属度。已存在的文件会跳过（--force 重新下载）。
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { unzipSync } from 'fflate';

const OUT = path.resolve('assets/textures');
fs.mkdirSync(OUT, { recursive: true });
const FORCE = process.argv.includes('--force');
const SIZE = 1024;

// 贴图清单：key → 来源与原始素材 id
export const SETS = [
  { key: 'paving', src: 'ph', id: 'large_floor_tiles_02', use: '广场与院落方砖地面' },
  { key: 'slab', src: 'ph', id: 'floor_tiles_04', use: '御道大石板' },
  { key: 'marble', src: 'acg', id: 'Marble025', use: '汉白玉栏杆、望柱' },
  { key: 'marble2', src: 'acg', id: 'Marble012', use: '须弥座、台基、踏跺' },
  { key: 'wallred', src: 'ph', id: 'red_plaster_weathered', use: '朱红宫墙' },
  { key: 'wallpeel', src: 'ph', id: 'peeling_painted_wall', use: '剥落墙皮' },
  { key: 'brick', src: 'ph', id: 'brick_wall_08', use: '下碱、槛墙、城台砖面' },
  { key: 'woodred', src: 'acg', id: 'PaintedWood003', use: '朱漆木构（柱、门、枋）' },
  { key: 'wooddark', src: 'ph', id: 'fine_grained_wood', use: '深色木作（宫灯、展台）' },
  { key: 'bronze', src: 'acg', id: 'Metal015', use: '铜狮、铜缸、铜鼎' },
  { key: 'rock', src: 'ph', id: 'mossy_rock', use: '堆秀山石' },
  { key: 'bark', src: 'ph', id: 'bark_brown_02', use: '古树树皮' },
  { key: 'soil', src: 'ph', id: 'forrest_ground_01', use: '花坛土面' },
  { key: 'pebble', src: 'ph', id: 'multicolored_pebble_floor', use: '花石子路' },
];

async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 90000);
      const r = await fetch(url, { signal: ac.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      console.log('  retry', i + 1, e.message, url.slice(0, 90));
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('下载失败: ' + url);
}

async function saveJpg(buf, file, quality) {
  await sharp(buf).resize(SIZE, SIZE, { fit: 'fill' }).jpeg({ quality, mozjpeg: true }).toFile(file);
}

async function packArm(rough, ao, metal, file) {
  const g = await sharp(rough).resize(SIZE, SIZE, { fit: 'fill' }).greyscale().raw().toBuffer();
  const a = ao ? await sharp(ao).resize(SIZE, SIZE, { fit: 'fill' }).greyscale().raw().toBuffer() : null;
  const m = metal ? await sharp(metal).resize(SIZE, SIZE, { fit: 'fill' }).greyscale().raw().toBuffer() : null;
  const out = Buffer.alloc(SIZE * SIZE * 3);
  for (let i = 0; i < SIZE * SIZE; i++) {
    out[i * 3] = a ? a[i] : 255;
    out[i * 3 + 1] = g[i];
    out[i * 3 + 2] = m ? m[i] : 0;
  }
  await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 3 } }).jpeg({ quality: 82, mozjpeg: true }).toFile(file);
}

const credits = [
  '# 贴图来源与许可',
  '',
  '全部贴图来自 Poly Haven（https://polyhaven.com）与 ambientCG（https://ambientcg.com），均为 CC0 1.0（公有领域贡献），可自由使用，无需署名。',
  '下载后统一缩放为 1024×1024 JPEG；`_arm` 为 R=AO、G=粗糙度、B=金属度 的合并图。',
  '',
  '| key | 来源 | 原始素材 | 用途 |',
  '|---|---|---|---|',
];

for (const s of SETS) {
  const fCol = path.join(OUT, s.key + '_col.jpg');
  const fNor = path.join(OUT, s.key + '_nor.jpg');
  const fArm = path.join(OUT, s.key + '_arm.jpg');
  credits.push(`| ${s.key} | ${s.src === 'ph' ? 'Poly Haven' : 'ambientCG'} | ${s.id} | ${s.use} |`);
  if (!FORCE && fs.existsSync(fCol) && fs.existsSync(fNor) && fs.existsSync(fArm)) {
    console.log('skip', s.key);
    continue;
  }
  console.log('fetch', s.key, s.src + ':' + s.id);
  try {
    if (s.src === 'ph') {
      const j = JSON.parse((await get('https://api.polyhaven.com/files/' + s.id)).toString());
      const pick = (k) => j[k]?.['1k']?.jpg?.url;
      const col = await get(pick('Diffuse'));
      const nor = await get(pick('nor_gl'));
      await saveJpg(col, fCol, 82);
      await saveJpg(nor, fNor, 88);
      if (pick('arm')) {
        await saveJpg(await get(pick('arm')), fArm, 82);
      } else {
        const rough = await get(pick('Rough'));
        const ao = pick('AO') ? await get(pick('AO')) : null;
        await packArm(rough, ao, null, fArm);
      }
    } else {
      const zip = unzipSync(new Uint8Array(await get('https://ambientcg.com/get?file=' + s.id + '_1K-JPG.zip')));
      const find = (re) => {
        const n = Object.keys(zip).find((k) => re.test(k));
        return n ? Buffer.from(zip[n]) : null;
      };
      const col = find(/_Color\.jpg$/i);
      const nor = find(/_NormalGL\.jpg$/i);
      const rough = find(/_Roughness\.jpg$/i);
      const ao = find(/_AmbientOcclusion\.jpg$/i);
      const metal = find(/_Metalness\.jpg$/i);
      if (!col || !nor || !rough) throw new Error('zip 缺少必要贴图: ' + Object.keys(zip).join(','));
      await saveJpg(col, fCol, 82);
      await saveJpg(nor, fNor, 88);
      await packArm(rough, ao, metal, fArm);
    }
    console.log('  ok', s.key);
  } catch (e) {
    console.log('  FAIL', s.key, e.message);
  }
}

fs.writeFileSync(path.join(OUT, 'CREDITS.md'), credits.join('\n') + '\n');
console.log('done');
