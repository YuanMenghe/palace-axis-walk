// 预览入口 A（文物一组的模型）
import { runPreview } from './preview.js';
import { RELICS_A } from './relics/setA.js';

runPreview(RELICS_A).catch((e) => {
  console.error(e);
  const t = document.getElementById('ld-text');
  if (t) t.textContent = '预览失败：' + (e && e.message ? e.message : e);
});
