// 路线行走测试（在页面里运行）：用真实的玩家控制器沿中轴线走一遍，检查每一段能否通过
// 用法：node tools/shot.mjs '[{"name":"route","runFile":"tools/route.js","timeout":600000}]' --gpu
(async () => {
  const g = window.__game;
  g.start();
  const p = g.player;
  // 中轴线直穿：各殿明间前后开门，殿内绕过宝座
  const pts = [
    [0, 9], [0, -9], [0, -45], [0, -66], [0, -77], [0, -85], [0, -94], [0, -104], [0, -112],
    [0, -170], [0, -186], [0, -193],
    // 太和殿
    [2.9, -200], [2.9, -211], [0, -216], [0, -221], [0, -226],
    // 中和殿
    [0, -231], [2.2, -236], [2.2, -240], [0, -243], [0, -247],
    // 保和殿
    [0, -252], [2.4, -258], [2.4, -266], [0, -269], [0, -275],
    // 三台后阶 → 乾清门
    [0, -283], [0, -305], [0, -312], [0, -320], [0, -348], [0, -353],
    // 乾清宫
    [0, -356], [0, -361], [2.4, -367], [2.4, -376], [0, -380], [0, -385],
    // 交泰殿
    [0, -389], [0, -392], [2.0, -395], [2.0, -399], [0, -401], [0, -404],
    // 坤宁宫
    [0, -406], [0, -408.5], [2.4, -414], [2.4, -422], [0, -426], [0, -430], [0, -436],
    // 坤宁门 → 天一门 → 钦安殿
    [0, -440], [0, -447], [0, -454], [0, -460], [0, -463], [0, -466], [0, -470.5],
    [2.0, -474], [2.0, -478], [0, -480], [0, -482], [0, -485],
    // 承光门 → 顺贞门 → 神武门
    [0, -488], [0, -492], [0, -510], [0, -518.5],
  ];
  const log = [];
  let frames = 0;
  p.fast = 9; // 测试时加速行走
  for (const [x, z] of pts) {
    let ok = false;
    for (let i = 0; i < 900; i++) {
      const dx = x - p.pos.x;
      const dz = z - p.pos.z;
      if (Math.hypot(dx, dz) < 0.5 || g.ended) {
        ok = true;
        break;
      }
      p.yaw = Math.atan2(-dx, -dz);
      p.input.fwd = 1;
      p.input.run = true;
      await g.frames(1);
      frames++;
      if (frames % 200 === 0) console.log(`  .. frame ${frames} z=${p.pos.z.toFixed(1)} state=${g.state} t=${(performance.now() / 1000).toFixed(1)}s`);
    }
    const line = `${ok ? 'ok ' : 'FAIL'} (${x},${z}) -> (${p.pos.x.toFixed(1)},${p.pos.y.toFixed(2)},${p.pos.z.toFixed(1)})`;
    log.push(line);
    console.log(line);
    if (!ok) break;
  }
  p.input.fwd = 0;
  return { frames, seconds: +(frames / 60).toFixed(1), dist: +p.dist.toFixed(1), ended: g.ended, state: g.state, log };
})()
