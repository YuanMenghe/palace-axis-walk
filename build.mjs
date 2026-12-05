// 构建：把 src/ 打包成一个 IIFE，并把贴图/模型以 base64 内嵌，输出单文件 dist/index.html
// 用法：node build.mjs [--dev] [--no-assets]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const DEV = args.includes('--dev');
const NO_ASSETS = args.includes('--no-assets');
const NO_RELICS = args.includes('--no-relics'); // 调试：跳过文物模型
// --preview=a|b|c：构建模型预览台 dist/preview-a.html 等
const PV = (args.find((a) => a.startsWith('--preview=')) || '').split('=')[1];
const ENTRY = PV ? `src/preview-${PV}.js` : 'src/main.js';
const OUT = PV ? `preview-${PV}.html` : 'index.html';

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2',
};

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const t0 = Date.now();

// 1) 打包脚本
const result = await build({
  entryPoints: [path.join(root, ENTRY)],
  bundle: true,
  format: 'iife',
  minify: !DEV,
  target: ['es2020'],
  write: false,
  legalComments: 'none',
  loader: { '.glsl': 'text' },
  logLevel: 'warning',
  plugins: NO_RELICS
    ? [
        {
          name: 'no-relics',
          setup(b) {
            b.onResolve({ filter: /relics[\\/]set[AB]\.js$/ }, () => ({ path: path.join(root, 'src/relics/empty.js') }));
          },
        },
      ]
    : [],
});
let js = result.outputFiles[0].text;
js = js.replace(/<\/script/gi, '<\\/script');
if (js.includes('<!--')) console.warn('警告：打包结果中含有 "<!--"，可能影响内联脚本');

// 2) 资源内嵌
const assetScripts = [];
let assetBytes = 0;
if (!NO_ASSETS) {
  const files = [
    ...walk(path.join(root, 'assets/textures')),
    ...walk(path.join(root, 'assets/models')),
    ...walk(path.join(root, 'assets/fonts')),
  ].filter((f) => MIME[path.extname(f).toLowerCase()]);
  for (const f of files) {
    const rel = path.relative(path.join(root, 'assets'), f).split(path.sep).join('/');
    const buf = fs.readFileSync(f);
    assetBytes += buf.length;
    const mime = MIME[path.extname(f).toLowerCase()];
    assetScripts.push(
      `<script>window.__A=window.__A||{};window.__A[${JSON.stringify(rel)}]="data:${mime};base64,${buf.toString('base64')}";</script>`
    );
  }
}

// 3) 组装 HTML
let html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/style.css'), 'utf8');
html = html.replace('/*__CSS__*/', () => css);
html = html.replace(
  '<!--__SCRIPTS__-->',
  () => assetScripts.join('\n') + '\n<script>\n' + js + '\n</script>'
);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const outFile = path.join(root, 'dist', OUT);
fs.writeFileSync(outFile, html);

const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
console.log(
  `构建完成 ${path.relative(root, outFile)}  总计 ${mb(fs.statSync(outFile).size)}（脚本 ${mb(js.length)}，资源 ${mb(assetBytes)} / ${assetScripts.length} 个）  用时 ${Date.now() - t0} ms`
);
