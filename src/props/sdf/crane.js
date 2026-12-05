// 铜鹤（太和殿月台）：立姿，长颈微曲，喙、冠羽、翅羽、尾羽、细腿分层。
// 形体坐标：y=0 为底座顶面，+Z 为正面，单位米。
import { sphere, ellipsoid, roundCone, sunion, union, mirrorX, displace, smoothstep } from './sdf.js';

export const CRANE_BASE = {
  w: 0.62,
  h: 0.06,
  d: 0.86,
  profile: [
    [0.0, 0.0],
    [0.0, 0.035],
    [0.012, 0.045],
    [0.012, 0.06],
  ],
};

export function makeCrane() {
  // ---- 躯干与翅、尾 ----
  const torso = ellipsoid([0, 1.0, -0.04], [0.165, 0.185, 0.34], [-0.42, 0, 0]);
  const chest = ellipsoid([0, 1.1, 0.2], [0.13, 0.15, 0.14]);
  const rump = ellipsoid([0, 0.88, -0.33], [0.1, 0.09, 0.13]);
  const thigh = mirrorX(ellipsoid([0.075, 0.8, -0.02], [0.045, 0.09, 0.06]));
  const wing = mirrorX(ellipsoid([0.14, 1.02, -0.1], [0.045, 0.14, 0.3], [-0.5, 0.12, 0]));
  const wingTip = mirrorX(ellipsoid([0.1, 0.86, -0.4], [0.03, 0.05, 0.17], [-0.5, 0.1, 0]));
  const tail = ellipsoid([0, 0.84, -0.47], [0.085, 0.035, 0.12], [-0.35, 0, 0]);
  const tailSide = mirrorX(ellipsoid([0.05, 0.83, -0.48], [0.04, 0.03, 0.11], [-0.4, 0.25, 0]));
  const body = sunion(0.05, torso, chest, rump, thigh, wing, wingTip, tail, tailSide);

  // ---- 颈：自胸前向上前伸，再微向后收（样条细分，避免圆台接头处出现竹节状起伏） ----
  const N = [
    [[0, 1.14, 0.22], 0.085],
    [[0, 1.32, 0.33], 0.06],
    [[0, 1.5, 0.34], 0.042],
    [[0, 1.64, 0.27], 0.034],
    [[0, 1.74, 0.25], 0.032],
  ];
  const SUB = 4;
  const samples = [];
  for (let i = 0; i < N.length - 1; i++) {
    const p0 = N[Math.max(0, i - 1)][0];
    const p1 = N[i][0];
    const p2 = N[i + 1][0];
    const p3 = N[Math.min(N.length - 1, i + 2)][0];
    for (let k = 0; k < SUB; k++) {
      const t = k / SUB;
      const t2 = t * t;
      const t3 = t2 * t;
      const pt = [0, 1, 2].map((a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3));
      const st = t * t * (3 - 2 * t);
      samples.push([pt, N[i][1] + (N[i + 1][1] - N[i][1]) * st]);
    }
  }
  samples.push(N[N.length - 1]);
  const segs = [];
  for (let i = 0; i < samples.length - 1; i++) segs.push(roundCone(samples[i][0], samples[i + 1][0], samples[i][1], samples[i + 1][1]));
  const neck = sunion(0.02, ...segs);
  const whole = sunion(0.04, body, neck);

  // ---- 头、喙、冠羽（细网格） ----
  const head = sphere([0, 1.775, 0.275], 0.048);
  const beak = roundCone([0, 1.775, 0.31], [0, 1.735, 0.56], 0.024, 0.005);
  const crest = ellipsoid([0, 1.815, 0.25], [0.03, 0.022, 0.045]);
  const headAll = sunion(0.012, head, beak, crest);

  // ---- 腿与足（细网格） ----
  const legParts = [];
  for (const sx of [-1, 1]) {
    const hip = [sx * 0.075, 0.84, -0.02];
    const knee = [sx * 0.08, 0.44, 0.035];
    const ankle = [sx * 0.08, 0.035, -0.01];
    const upper = roundCone(hip, knee, 0.03, 0.02);
    const joint = sphere(knee, 0.028);
    const lower = roundCone(knee, ankle, 0.018, 0.014);
    const a2 = [ankle[0], 0.02, ankle[2]];
    const toes = [];
    for (const a of [-0.6, 0, 0.6]) {
      toes.push(roundCone(a2, [ankle[0] + Math.sin(a) * 0.15, 0.012, ankle[2] + Math.cos(a) * 0.15], 0.013, 0.008));
    }
    toes.push(roundCone(a2, [ankle[0], 0.012, ankle[2] - 0.05], 0.011, 0.007));
    legParts.push(sunion(0.012, upper, joint, lower, ...toes));
  }
  const legs = union(...legParts);

  return {
    baseH: 0.06,
    base: CRANE_BASE,
    parts: [
      { name: 'body', cell: 0.016, box: null, sdf: whole },
      { name: 'legs', cell: 0.007, box: [[-0.2, -0.03, -0.2], [0.2, 0.9, 0.26]], sdf: legs },
      { name: 'neck', cell: 0.008, box: [[-0.13, 1.0, 0.08], [0.13, 1.79, 0.47]], sdf: neck },
      { name: 'head', cell: 0.006, box: [[-0.1, 1.62, 0.14], [0.1, 1.9, 0.64]], sdf: headAll },
    ],
    hint: { min: [-0.4, -0.05, -0.8], max: [0.4, 2.0, 0.8] },
  };
}
