// 路线行走测试（在页面里运行）：用真实的玩家控制器沿中轴线走一遍，检查每一段能否通过
// 用法：node tools/shot.mjs '[{"name":"route","runFile":"tools/route.js"}]' --gpu
(async () => {
  const g = window.__game;
  g.start();
  const p = g.player;
  const pts = [
    [0, 9], [0, -9], [0, -45], [0, -66], [0, -77], [0, -85], [0, -94], [0, -104], [0, -112],
    [0, -170], [0, -186.2], [-33.5, -187], [-33.5, -192], [-33.5, -224], [-9, -225], [-9, -246.5], [0, -246.5],
    [25.7, -248], [25.7, -274], [0, -274.6], [0, -277], [0, -290.5], [0, -305], [0, -308], [0, -315], [0, -322],
    [0, -348], [0, -352], [25.8, -353], [25.8, -360], [25.8, -384], [7.75, -385], [7.75, -386.6], [7.75, -395],
    [13, -395], [33.5, -395], [33.5, -417], [27.5, -417], [25.6, -417], [25.6, -429.3], [0, -429.3], [0, -434.6],
    [0, -440], [0, -446.5], [0, -449], [15, -450.3], [18.7, -453.2], [21, -454.5], [21, -493],
    // 登堆秀山
    [17.5, -498.6], [27, -498.6], [29, -498.6], [29, -503.6], [28, -505.5],
    [29, -503.6], [29, -498.6], [27, -498.6], [17.5, -498.6],
    [21, -493], [0, -493], [0, -510], [0, -518.5],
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
      if (frames % 150 === 0) console.log(`  .. frame ${frames} z=${p.pos.z.toFixed(1)} state=${g.state} t=${(performance.now() / 1000).toFixed(1)}s`);
    }
    const line = `${ok ? 'ok ' : 'FAIL'} (${x},${z}) -> (${p.pos.x.toFixed(1)},${p.pos.y.toFixed(2)},${p.pos.z.toFixed(1)})`;
    log.push(line);
    console.log(line);
    if (!ok) break;
  }
  p.input.fwd = 0;
  return { frames, seconds: +(frames / 60).toFixed(1), dist: +p.dist.toFixed(1), ended: g.ended, state: g.state, log };
})()
