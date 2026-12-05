// 预览入口 C（雕塑：铜狮、铜鹤、铜龟）
import { runPreview } from './preview.js';
import { ANIMALS } from './props/animals.js';

runPreview(ANIMALS).catch((e) => {
  console.error(e);
  const t = document.getElementById('ld-text');
  if (t) t.textContent = '预览失败：' + (e && e.message ? e.message : e);
});
