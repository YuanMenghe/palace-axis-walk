// 铜龟（龙龟，太和殿月台）：龟甲隆起带甲片纹，龙头昂首，四足。
// 形体坐标：y=0 为底座顶面，+Z 为正面，单位米。
import { sphere, ellipsoid, roundCone, sunion, union, inter, plane, mirrorX, displace, smoothstep } from './sdf.js';

export const TORTOISE_BASE = {
  w: 0.86,
  h: 0.06,
  d: 1.36,
  profile: [
    [0.0, 0.0],
    [0.0, 0.035],
    [0.012, 0.045],
    [0.012, 0.06],
  ],
};

// 六边形甲片：到最近边线的距离（三组相隔 60° 的平行线）
const HEX = 0.17;
const K = Math.sqrt(3) / 2;
function hexEdge(x, z) {
  const fr = (v) => Math.abs((((v % 1) + 1) % 1) - 0.5);
  return Math.min(fr(x / HEX), fr((x * 0.5 + z * K) / HEX), fr((-x * 0.5 + z * K) / HEX)) * HEX;
}

export function makeTortoise() {
  // ---- 龟甲 ----
  const dome = inter(ellipsoid([0, 0.2, -0.08], [0.35, 0.27, 0.45]), plane([0, -1, 0], -0.105));
  const rim = ellipsoid([0, 0.125, -0.08], [0.385, 0.045, 0.485]);
  const shell0 = sunion(0.02, dome, rim);
  const shell = displace(shell0, (x, y, z) => smoothstep(0.014, 0.0, hexEdge(x, z + 0.08)) * 0.009 * smoothstep(0.14, 0.2, y));
  const plastron = ellipsoid([0, 0.115, -0.08], [0.33, 0.05, 0.43]);

  // ---- 颈与头（龙头） ----
  const neck = roundCone([0, 0.2, 0.3], [0, 0.4, 0.45], 0.095, 0.07);
  const head = ellipsoid([0, 0.455, 0.5], [0.075, 0.068, 0.1]);
  const snout = ellipsoid([0, 0.44, 0.59], [0.052, 0.042, 0.065]);
  const nose = sphere([0, 0.465, 0.64], 0.02);
  const brow = mirrorX(ellipsoid([0.04, 0.5, 0.55], [0.03, 0.018, 0.04]));
  const eyes = mirrorX(sphere([0.055, 0.478, 0.565], 0.016));
  const horns = mirrorX(roundCone([0.04, 0.52, 0.47], [0.075, 0.63, 0.36], 0.018, 0.006));
  const headAll = sunion(0.012, head, snout, nose, brow, eyes, horns);

  // ---- 四足与尾 ----
  const limbs = [];
  for (const sx of [-1, 1]) {
    const fLeg = roundCone([sx * 0.24, 0.17, 0.2], [sx * 0.29, 0.05, 0.27], 0.075, 0.06);
    const fFoot = ellipsoid([sx * 0.295, 0.035, 0.3], [0.07, 0.035, 0.085]);
    const hLeg = roundCone([sx * 0.25, 0.16, -0.32], [sx * 0.3, 0.05, -0.28], 0.08, 0.062);
    const hFoot = ellipsoid([sx * 0.305, 0.035, -0.25], [0.07, 0.035, 0.085]);
    const claws = [];
    for (const dx of [-0.04, 0, 0.04]) {
      claws.push(roundCone([sx * 0.295 + dx, 0.03, 0.36], [sx * 0.295 + dx * 1.6, 0.012, 0.42], 0.016, 0.005));
      claws.push(roundCone([sx * 0.305 + dx, 0.03, -0.19], [sx * 0.305 + dx * 1.6, 0.012, -0.13], 0.016, 0.005));
    }
    limbs.push(sunion(0.015, fLeg, fFoot, hLeg, hFoot, ...claws));
  }
  const tail = sunion(0.02, roundCone([0, 0.17, -0.5], [0, 0.1, -0.64], 0.055, 0.015), roundCone([0, 0.1, -0.64], [0.03, 0.12, -0.67], 0.015, 0.008));
  const feet = union(...limbs, tail);

  const whole = sunion(0.03, shell, plastron, neck, headAll, feet);

  return {
    baseH: 0.06,
    base: TORTOISE_BASE,
    parts: [
      { name: 'body', cell: 0.022, box: null, sdf: whole },
      { name: 'shell', cell: 0.014, box: [[-0.42, 0.05, -0.62], [0.42, 0.52, 0.46]], sdf: shell },
      { name: 'head', cell: 0.007, box: [[-0.13, 0.33, 0.36], [0.13, 0.68, 0.7]], sdf: headAll },
      { name: 'feet', cell: 0.012, box: [[-0.42, -0.03, -0.72], [0.42, 0.26, 0.46]], sdf: feet },
    ],
    hint: { min: [-0.6, -0.05, -0.8], max: [0.6, 0.9, 0.8] },
  };
}
