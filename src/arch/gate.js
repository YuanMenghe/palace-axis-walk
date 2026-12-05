// 城台（带券洞）、城墙块、檐口与宇墙
import * as THREE from 'three';
import { box, mat4, metricUV, planeXZ } from '../core/geo.js';
import { addRoof } from '../world/roofmap.js';

// 把 ExtrudeGeometry 按组拆成独立几何体（0 = 前后立面，1 = 侧面与券洞内壁）
function splitExtrude(g) {
  const out = [];
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = g.attributes.uv;
  for (const grp of g.groups) {
    const n = grp.count;
    const p = new Float32Array(n * 3);
    const nn = new Float32Array(n * 3);
    const u = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const s = grp.start + i;
      p[i * 3] = pos.getX(s);
      p[i * 3 + 1] = pos.getY(s);
      p[i * 3 + 2] = pos.getZ(s);
      nn[i * 3] = nor.getX(s);
      nn[i * 3 + 1] = nor.getY(s);
      nn[i * 3 + 2] = nor.getZ(s);
      u[i * 2] = uv.getX(s);
      u[i * 2 + 1] = uv.getY(s);
    }
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.BufferAttribute(p, 3));
    b.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
    b.setAttribute('uv', new THREE.BufferAttribute(u, 2));
    out[grp.materialIndex] = b;
  }
  return out;
}

function quad(a, b, c, d, uvs) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...uvs[0], ...uvs[1], ...uvs[2], ...uvs[0], ...uvs[2], ...uvs[3]], 2));
  g.computeVertexNormals();
  return g;
}

// 一段檐口：冰盘檐（石）+ 琉璃瓦檐 + 宇墙。(cx,cz) 为墙面中点，(ox,oz) 为外法线
export function corniceRun(ctx, cx, cz, L, ox, oz, h, tile = 'roofQing') {
  const X = new THREE.Vector3(oz, 0, -ox);
  const Z = new THREE.Vector3(ox, 0, oz);
  const M = new THREE.Matrix4().makeBasis(X, new THREE.Vector3(0, 1, 0), Z).setPosition(cx, 0, cz);
  const put = (g, m) => {
    g.applyMatrix4(M);
    ctx.geo(g, m);
  };
  const hl = L / 2;
  put(metricUV(box(L, 0.85, 0.16), 2).translate(0, h - 0.425, 0.08), 'marble2');
  // 瓦檐
  const e = 0.75;
  put(
    quad([-hl, h + 0.2, e], [hl, h + 0.2, e], [hl, h + 0.82, -e], [-hl, h + 0.82, -e], [
      [0, 0],
      [L / 0.6, 0],
      [L / 0.6, 2.75],
      [0, 2.75],
    ]),
    tile
  );
  put(quad([-hl, h + 0.05, e], [hl, h + 0.05, e], [hl, h + 0.2, e], [-hl, h + 0.2, e], [[0, 0], [L, 0], [L, 0.15], [0, 0.15]]), 'woodred');
  // 宇墙
  put(metricUV(box(L - 1.4, 1.05, 0.45), 3).translate(0, h + 0.525, -0.95), 'wallred');
  const len = hl - 0.7;
  const pcx = cx - ox * 0.95;
  const pcz = cz - oz * 0.95;
  const ex = Math.abs(oz) * len + Math.abs(ox) * 0.24;
  const ez = Math.abs(ox) * len + Math.abs(oz) * 0.24;
  ctx.box(pcx - ex, pcz - ez, pcx + ex, pcz + ez, h + 1.3, h - 0.5);
}

export function corniceRing(ctx, hw, hd, h, tile, skip = {}) {
  if (!skip.front) corniceRun(ctx, 0, hd, 2 * hw + 1.5, 0, 1, h, tile);
  if (!skip.back) corniceRun(ctx, 0, -hd, 2 * hw + 1.5, 0, -1, h, tile);
  if (!skip.right) corniceRun(ctx, hw, 0, 2 * hd + 1.5, 1, 0, h, tile);
  if (!skip.left) corniceRun(ctx, -hw, 0, 2 * hd + 1.5, -1, 0, h, tile);
}

/*
  城台。o = {
    hw, hd, h, mat, tile,
    tunnels: [{ x, w, h }],       券洞（沿 Z 贯通）
    doors: true,                 券洞内的门扇（九路门钉）
    skip: { front, back, left, right }   不做檐口的面
  }
*/
export function buildGateBase(ctx, o) {
  const { hw, hd, h } = o;
  const mat = o.mat || 'wallpeel';
  const ts = [...(o.tunnels || [])].sort((a, b) => a.x - b.x);
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  for (const t of ts) {
    const r = t.w / 2;
    s.lineTo(t.x - r, 0);
    s.lineTo(t.x - r, t.h - r);
    s.absarc(t.x, t.h - r, r, Math.PI, 0, true);
    s.lineTo(t.x + r, 0);
  }
  s.lineTo(hw, 0);
  s.lineTo(hw, h);
  s.lineTo(-hw, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: hd * 2, bevelEnabled: false, curveSegments: 14 });
  g.translate(0, 0, -hd);
  for (const p of splitExtrude(g)) if (p) ctx.geo(metricUV(p, 3), mat);

  // 券洞在城台之内：登记为平顶，洞内不落雨雪
  const wc = ctx.wp(0, 0);
  addRoof({ cx: wc[0], cz: wc[1], ax: hw, az: hd, yE: ctx.M.elements[13] + h, prof: { H: 0, D: 1 } });

  // 下碱与碰撞
  let cur = -hw;
  const segs = [];
  for (const t of ts) {
    segs.push([cur, t.x - t.w / 2]);
    cur = t.x + t.w / 2;
  }
  segs.push([cur, hw]);
  for (const [a, b] of segs) {
    for (const sz of [-1, 1]) {
      ctx.geo(metricUV(box(b - a, 1.2, 0.1), 1.6).translate((a + b) / 2, 0.6, sz * (hd + 0.05)), 'brick');
    }
    ctx.box(a, -hd, b, hd);
  }
  for (const t of ts) ctx.box(t.x - t.w / 2, -hd, t.x + t.w / 2, hd, h + 1.2, t.h - 0.4);

  // 门扇：贴在券洞内壁，九路门钉
  if (o.doors) {
    for (const t of ts) {
      const r = t.w / 2;
      const lw = r - 0.08;
      const lh = t.h - 0.6;
      const zc = -hd + 0.5 + lw / 2;
      for (const sx of [-1, 1]) {
        ctx.geo(metricUV(box(0.16, lh, lw), 2).translate(t.x + sx * (r - 0.1), lh / 2, zc), 'woodred');
        for (let i = 0; i < 9; i++) {
          for (let j = 0; j < 9; j++) {
            ctx.inst(
              'stud',
              'gilt',
              mat4(t.x + sx * (r - 0.18), 0.9 + (j * (lh - 1.4)) / 8, zc - lw / 2 + 0.35 + (i * (lw - 0.7)) / 8, 0, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0.06, 0.06, 0.06)
            );
          }
        }
      }
    }
  }

  ctx.geo(planeXZ(hw * 2, hd * 2, 2.4, h), 'paving');
  // 台顶：实心段为普通平台，券洞上方为不阻挡下方行人的平台
  for (const [a, b] of segs) ctx.floor(a, -hd, b, hd, h);
  for (const t of ts) ctx.floor(t.x - t.w / 2, -hd, t.x + t.w / 2, hd, h, null, true);
  corniceRing(ctx, hw, hd, h, o.tile || 'roofQing', o.skip || {});
}

/*
  实心城墙块（午门两翼等）。o = { x0, x1, z0, z1, h, mat, tile, faces: 'fblr' }
*/
export function buildWallBlock(ctx, o) {
  const hw = (o.x1 - o.x0) / 2;
  const hd = (o.z1 - o.z0) / 2;
  const cx = (o.x0 + o.x1) / 2;
  const cz = (o.z0 + o.z1) / 2;
  ctx.geo(metricUV(box(hw * 2, o.h, hd * 2), 3).translate(cx, o.h / 2, cz), o.mat || 'wallred');
  ctx.geo(metricUV(box(hw * 2 + 0.1, 1.2, hd * 2 + 0.1), 1.6).translate(cx, 0.6, cz), 'brick');
  ctx.box(o.x0, o.z0, o.x1, o.z1);
  ctx.geo(planeXZ(hw * 2, hd * 2, 2.4, o.h).translate(cx, 0, cz), 'paving');
  ctx.floor(o.x0, o.z0, o.x1, o.z1, o.h);
  const f = o.faces || 'fblr';
  if (f.includes('f')) corniceRun(ctx, cx, o.z1, hw * 2 + 1.5, 0, 1, o.h, o.tile);
  if (f.includes('b')) corniceRun(ctx, cx, o.z0, hw * 2 + 1.5, 0, -1, o.h, o.tile);
  if (f.includes('r')) corniceRun(ctx, o.x1, cz, hd * 2 + 1.5, 1, 0, o.h, o.tile);
  if (f.includes('l')) corniceRun(ctx, o.x0, cz, hd * 2 + 1.5, -1, 0, o.h, o.tile);
}
