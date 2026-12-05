// 预览候选材质：下载 1K 漫反射图并拼成带标签的联系表，供人工挑选
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { unzipSync } from 'fflate';

const outDir = path.resolve('assets/_preview');
fs.mkdirSync(outDir, { recursive: true });

async function phColor(id) {
  const res = await fetch('https://api.polyhaven.com/files/' + id);
  const j = await res.json();
  const d = j.Diffuse || j.diffuse || j.Color || j.col;
  if (!d) throw new Error('no diffuse for ' + id + ' keys=' + Object.keys(j).join(','));
  const u = d['1k'].jpg.url;
  const r = await fetch(u);
  return Buffer.from(await r.arrayBuffer());
}

async function acgColor(id) {
  const r = await fetch('https://ambientcg.com/get?file=' + id + '_1K-JPG.zip');
  if (!r.ok) throw new Error('acg ' + id + ' ' + r.status);
  const zip = unzipSync(new Uint8Array(await r.arrayBuffer()));
  const name = Object.keys(zip).find((n) => /_Color\.jpg$/i.test(n));
  if (!name) throw new Error('no color in ' + id + ': ' + Object.keys(zip).join(','));
  return Buffer.from(zip[name]);
}

const list = process.argv.slice(2); // 形如 ph:large_floor_tiles_02 或 acg:Marble012
const TH = 360;
const COLS = 4;
const cells = [];
for (const item of list) {
  const [src, id] = item.split(':');
  try {
    const buf = src === 'ph' ? await phColor(id) : await acgColor(id);
    const file = path.join(outDir, src + '_' + id + '.jpg');
    fs.writeFileSync(file, buf);
    const thumb = await sharp(buf).resize(TH, TH, { fit: 'cover' }).jpeg({ quality: 85 }).toBuffer();
    const label = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${TH}" height="26"><rect width="100%" height="100%" fill="rgba(0,0,0,0.65)"/><text x="6" y="18" font-family="Arial" font-size="14" fill="#fff">${src}:${id}</text></svg>`
    );
    cells.push(await sharp(thumb).composite([{ input: label, left: 0, top: 0 }]).toBuffer());
    console.log('ok', item);
  } catch (e) {
    console.log('FAIL', item, e.message);
  }
}
const rows = Math.ceil(cells.length / COLS);
const comp = [];
for (let i = 0; i < cells.length; i++) {
  comp.push({ input: cells[i], left: (i % COLS) * TH, top: Math.floor(i / COLS) * TH });
}
const sheet = path.join(outDir, 'sheet.jpg');
await sharp({ create: { width: COLS * TH, height: rows * TH, channels: 3, background: '#222' } })
  .composite(comp)
  .jpeg({ quality: 82 })
  .toFile(sheet);
console.log('sheet', sheet, cells.length);
