// 预计算雕塑网格：读 src/props/sdf/index.js 的清单，生成 assets/models/<id>.bin
// 用法：node tools/gen-models.mjs [--only=lion,crane] [--no-compress]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODEL_IDS, buildModel } from '../src/props/sdf/index.js';
import { encodeMesh, decodeMesh } from '../src/props/sdf/codec.js';
import { meshStats } from '../src/props/sdf/mesher.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(root, 'assets', 'models');
fs.mkdirSync(outDir, { recursive: true });

const argv = process.argv.slice(2);
const only = (argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const compress = !argv.includes('--no-compress');
const ids = only.length ? only : MODEL_IDS;

let failed = false;
for (const id of ids) {
  const t0 = Date.now();
  console.log(`== ${id}`);
  const mesh = buildModel(id, { log: (s) => console.log(s) });
  const st = meshStats(mesh);
  const bin = encodeMesh(mesh, { compress });
  // 自检：解码后应与原网格一致
  const back = decodeMesh(bin);
  let maxErr = 0;
  for (let i = 0; i < back.positions.length; i++) {
    const e = Math.abs(back.positions[i] - mesh.positions[i]);
    if (e > maxErr) maxErr = e;
  }
  let bad = 0;
  for (let i = 0; i < back.indices.length; i++) if (back.indices[i] !== mesh.indices[i]) bad++;
  const file = path.join(outDir, id + '.bin');
  fs.writeFileSync(file, bin);
  const kb = (bin.length / 1024).toFixed(0);
  console.log(
    `  合计 ${st.tris} 三角形 / ${st.verts} 顶点，${kb} KB，用时 ${Date.now() - t0} ms；绕向一致性 ${st.winding.toFixed(3)}，退化三角形 ${st.degenerate}，解码误差 ${(maxErr * 1000).toFixed(3)} mm，索引错位 ${bad}`
  );
  if (st.winding < 0.6) {
    console.error(`  ✗ ${id}：面法线与顶点法线不一致（绕向有误）`);
    failed = true;
  }
  if (st.tris > 60000) {
    console.error(`  ✗ ${id}：三角形数超过 6 万`);
    failed = true;
  }
  if (mesh.parts.some((p) => p.touched)) {
    console.error(`  ✗ ${id}：有部件的表面碰到了采样边界（会出现破洞）`);
    failed = true;
  }
  if (bad || maxErr > 1e-3) {
    console.error(`  ✗ ${id}：编码 / 解码不一致`);
    failed = true;
  }
}
if (failed) process.exit(1);
