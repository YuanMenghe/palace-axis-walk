// 铜座：矩形须弥座式线脚（纯 JS 几何，平面着色，不带 UV）。
// spec = { w, h, d, profile }：w/d 为最大外廓宽深，profile 为自下而上的 [外扩量, 高度] 序列。

export function pedestal(spec) {
  const { w, h, d, profile } = spec;
  let omax = 0;
  for (const [o] of profile) if (o > omax) omax = o;
  const hw = w / 2 - omax;
  const hd = d / 2 - omax;
  const pos = [];
  const nor = [];
  const idx = [];
  const quad = (a, b, c, d2, n) => {
    const base = pos.length / 3;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d2[0], d2[1], d2[2]);
    for (let i = 0; i < 4; i++) nor.push(n[0], n[1], n[2]);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < profile.length - 1; i++) {
    const [o0, y0] = profile[i];
    const [o1, y1] = profile[i + 1];
    const seg = Math.hypot(o1 - o0, y1 - y0) || 1;
    const nu = (y1 - y0) / seg; // 沿外扩方向的分量
    const nv = -(o1 - o0) / seg; // 沿高度方向的分量
    // +Z 面
    quad([-hw - o0, y0, hd + o0], [hw + o0, y0, hd + o0], [hw + o1, y1, hd + o1], [-hw - o1, y1, hd + o1], [0, nv, nu]);
    // +X 面
    quad([hw + o0, y0, hd + o0], [hw + o0, y0, -hd - o0], [hw + o1, y1, -hd - o1], [hw + o1, y1, hd + o1], [nu, nv, 0]);
    // -Z 面
    quad([hw + o0, y0, -hd - o0], [-hw - o0, y0, -hd - o0], [-hw - o1, y1, -hd - o1], [hw + o1, y1, -hd - o1], [0, nv, -nu]);
    // -X 面
    quad([-hw - o0, y0, -hd - o0], [-hw - o0, y0, hd + o0], [-hw - o1, y1, hd + o1], [-hw - o1, y1, -hd - o1], [-nu, nv, 0]);
  }
  // 顶面
  const ot = profile[profile.length - 1][0];
  const yt = profile[profile.length - 1][1];
  quad([-hw - ot, yt, hd + ot], [hw + ot, yt, hd + ot], [hw + ot, yt, -hd - ot], [-hw - ot, yt, -hd - ot], [0, 1, 0]);
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nor),
    indices: new Uint32Array(idx),
    height: h,
  };
}
