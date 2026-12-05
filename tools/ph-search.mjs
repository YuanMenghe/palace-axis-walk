// 临时检索脚本：按关键词列出 Poly Haven / ambientCG 的候选材质
const src = process.argv[2];
const kws = process.argv.slice(3).map((s) => s.toLowerCase());

if (src === 'ph') {
  const res = await fetch('https://api.polyhaven.com/assets?t=textures');
  const data = await res.json();
  for (const [id, a] of Object.entries(data)) {
    const hay = (id + ' ' + a.name + ' ' + (a.categories || []).join(' ') + ' ' + (a.tags || []).join(' ')).toLowerCase();
    if (kws.some((k) => hay.includes(k))) {
      console.log(id + ' | ' + (a.categories || []).join(',') + ' | ' + (a.tags || []).slice(0, 14).join(','));
    }
  }
} else if (src === 'acg') {
  for (const k of kws) {
    const url = 'https://ambientcg.com/api/v2/full_json?type=Material&limit=40&sort=Popular&q=' + encodeURIComponent(k);
    const res = await fetch(url);
    const data = await res.json();
    console.log('## ' + k + ' (' + (data.numberOfResults ?? '?') + ')');
    for (const a of data.foundAssets || []) {
      console.log(a.assetId + ' | ' + (a.displayName || '') + ' | ' + (a.tags || []).slice(0, 10).join(','));
    }
  }
}
