// 预览入口 B（文物二组的模型）
import { runPreview } from './preview.js';
import { RELICS_B } from './relics/setB.js';

runPreview(RELICS_B).catch((e) => {
  console.error(e);
  const t = document.getElementById('ld-text');
  if (t) t.textContent = '预览失败：' + (e && e.message ? e.message : e);
});
