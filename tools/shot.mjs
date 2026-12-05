// 无头 Chrome 截图自检。
// 用法：node tools/shot.mjs <shots.json | 内联JSON数组> [--q=high] [--w=1280] [--h=720] [--mobile] [--gpu]
// 每个 shot：{ name, pos:[x,z], y?, yaw?, pitch?, time?, season?, snow?, wet?, rain?, wind?, ui?, eval? }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(root, 'shots');
fs.mkdirSync(outDir, { recursive: true });

const argv = process.argv.slice(2);
const flags = Object.fromEntries(argv.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const positional = argv.filter((a) => !a.startsWith('--'));
let shots = [];
if (positional.length) {
  const raw = positional[0];
  shots = JSON.parse(fs.existsSync(raw) ? fs.readFileSync(raw, 'utf8') : raw);
}
const W = +(flags.w || 1280);
const H = +(flags.h || 720);
const Q = flags.q || 'high';
const MOBILE = 'mobile' in flags;
const GPU = 'gpu' in flags;

const chromeArgs = [
  '--ignore-gpu-blocklist',
  '--enable-webgl',
  '--enable-unsafe-swiftshader',
  '--autoplay-policy=no-user-gesture-required',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
];
// --strict：按普通用户双击打开的方式（不加任何放宽 file:// 限制的开关）
if (!('strict' in flags)) chromeArgs.push('--allow-file-access-from-files');
if (GPU) chromeArgs.push('--use-angle=d3d11', '--enable-gpu', '--enable-features=Vulkan');
else chromeArgs.push('--use-angle=swiftshader');

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: chromeArgs,
});
let closing = false;
const closeBrowser = async () => {
  if (closing) return;
  closing = true;
  await browser.close().catch(() => {});
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(sig, () => {
    closeBrowser().finally(() => process.exit(130));
  });
}

try {
const ctx = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  hasTouch: MOBILE,
  isMobile: MOBILE,
});
// 截图与路线自检不需要真实鼠标锁定；在页面脚本执行前拦截原生 requestPointerLock，防止新版无头 Chrome 调用 user32!ClipCursor 锁住双屏实体鼠标
await ctx.addInitScript(() => {
  Element.prototype.requestPointerLock = function requestPointerLockDisabled() {
    return Promise.resolve();
  };
  Document.prototype.exitPointerLock = function exitPointerLockDisabled() {};
});
const page = await ctx.newPage();
const logs = [];
const emit = (s) => {
  logs.push(s);
  if (!flags.quiet) console.log(s.slice(0, 1200));
};
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error' || t === 'warning' || 'log' in flags) emit(`[${t}] ${m.text()}`);
});
page.on('pageerror', (e) => emit('[pageerror] ' + e.message + '\n' + (e.stack || '')));
page.on('crash', () => emit('[crash] 页面进程崩溃'));
browser.on('disconnected', () => emit('[disconnected] 浏览器已断开'));

const url = pathToFileURL(path.join(root, 'dist', (flags.page || 'index') + '.html')).href + `?debug=1&nolock=1&q=${Q}&autostart=1${MOBILE ? '&touch=1' : ''}`;
const t0 = Date.now();
await page.goto(url);
try {
  await page.waitForFunction(() => window.__game && window.__game.isReady === true, null, { timeout: 90000 });
} catch (e) {
  console.log('等待就绪超时');
  await closeBrowser();
  process.exit(1);
}
console.log('ready in', ((Date.now() - t0) / 1000).toFixed(1), 's');

const info = await page.evaluate(() => (window.__game && window.__game.info ? window.__game.info() : null));
if (info) console.log('info', JSON.stringify(info));

for (const s of shots) {
  const t1 = Date.now();
  try {
    if (s.model) {
      await page.goto(url + '&model=' + encodeURIComponent(s.model));
      await page.waitForFunction(() => window.__game && window.__game.isReady === true, null, { timeout: 60000 });
      const inf = await page.evaluate(() => window.__game.info());
      console.log('model', s.model, JSON.stringify(inf));
    }
    await Promise.race([
      page.evaluate(
        async ({ code, wait, shot }) => {
          if (code) {
            // 直接驱动游戏（用于界面截图、路线测试）
            const r = await (0, eval)(code);
            if (wait) await window.__game.frames(wait);
            if (r !== undefined) console.log('result ' + JSON.stringify(r, null, 1));
          } else {
            await window.__game.shot(shot);
          }
        },
        { code: s.runFile ? fs.readFileSync(path.resolve(s.runFile), 'utf8') : s.run || null, wait: s.wait || 0, shot: s }
      ),
      new Promise((_, rej) => setTimeout(() => rej(new Error('shot 超时')), s.timeout || 90000)),
    ]);
    if (s.eval) {
      const r = await page.evaluate(s.eval);
      console.log('eval', s.name, JSON.stringify(r));
    }
    const file = path.join(outDir, (flags.page ? flags.page + '_' : '') + s.name + '.png');
    await page.screenshot({ path: file });
    console.log('shot', s.name, ((Date.now() - t1) / 1000).toFixed(1) + 's');
  } catch (e) {
    console.log('shot FAIL', s.name, e.message);
  }
}

if (logs.length) {
  console.log('--- console (' + logs.length + ') ---');
  for (const l of logs.slice(0, 60)) console.log(l.slice(0, 600));
} else {
  console.log('console: 无错误或警告');
}
} finally {
  await closeBrowser();
  process.exit(process.exitCode || 0);
}
