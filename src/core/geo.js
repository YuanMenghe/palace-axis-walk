// 几何体工具
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();

export function mat4(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
}

// 就地变换几何体并返回
export function xf(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  geo.applyMatrix4(mat4(x, y, z, rx, ry, rz, sx, sy, sz));
  return geo;
}

export function box(w, h, d) {
  return new THREE.BoxGeometry(w, h, d);
}
export function rbox(w, h, d, r = 0.03, seg = 2) {
  return new RoundedBoxGeometry(w, h, d, seg, r);
}
export function cyl(rt, rb, h, seg = 16, open = false) {
  return new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
}
export function sphere(r, ws = 16, hs = 12) {
  return new THREE.SphereGeometry(r, ws, hs);
}
export function lathe(pts, seg = 24, phiStart = 0, phiLen = Math.PI * 2) {
  return new THREE.LatheGeometry(
    pts.map((p) => new THREE.Vector2(p[0], p[1])),
    seg,
    phiStart,
    phiLen
  );
}
export function torus(R, r, rs = 8, ts = 20, arc = Math.PI * 2) {
  return new THREE.TorusGeometry(R, r, rs, ts, arc);
}

// 把 UV 改成按米计（按法线主轴做平面投影）；tex = 一次贴图重复对应的米数
export function metricUV(geo, tex = 2, ou = 0, ov = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    let u;
    let v;
    if (ny >= nx && ny >= nz) {
      u = pos.getX(i);
      v = pos.getZ(i);
    } else if (nx >= nz) {
      u = pos.getZ(i);
      v = pos.getY(i);
    } else {
      u = pos.getX(i);
      v = pos.getY(i);
    }
    uv[i * 2] = u / tex + ou;
    uv[i * 2 + 1] = v / tex + ov;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function scaleUV(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return geo;
}

export function setColor(geo, r, g, b) {
  const n = geo.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c[i * 3] = r;
    c[i * 3 + 1] = g;
    c[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}

// 合并多个几何体（统一为非索引、只保留 position/normal/uv/color）
export function merge(list) {
  const arr = [];
  for (const g0 of list) {
    if (!g0) continue;
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.attributes.normal) g.computeVertexNormals();
    const cnt = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
    }
    g.morphAttributes = {};
    arr.push(g);
  }
  if (!arr.length) return new THREE.BufferGeometry();
  if (arr.some((g) => g.attributes.color)) {
    for (const g of arr) {
      if (!g.attributes.color) {
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
      }
    }
  }
  return mergeGeometries(arr, false);
}

// 水平朝上的矩形面（带按米计的 UV）
export function planeXZ(w, d, tex = 2, y = 0) {
  const g = new THREE.PlaneGeometry(w, d, 1, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return metricUV(g, tex);
}

// 矩形环状线脚（如须弥座）：hw/hd 为半宽半深，profile 为自下而上的 [外扩量, 高度] 序列
export function rectMoulding(hw, hd, profile, tex = 2) {
  const pos = [];
  const uv = [];
  const corner = (k, o, y) => {
    const sx = k === 0 || k === 3 ? 1 : -1;
    const sz = k === 0 || k === 1 ? 1 : -1;
    return [sx * (hw + o), y, sz * (hd + o)];
  };
  let vlen = 0;
  for (let i = 0; i < profile.length - 1; i++) {
    const [o0, y0] = profile[i];
    const [o1, y1] = profile[i + 1];
    const seg = Math.hypot(o1 - o0, y1 - y0);
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      const a = corner(k, o0, y0);
      const b = corner(k, o1, y1);
      const c = corner(k1, o1, y1);
      const d = corner(k1, o0, y0);
      // 边长（取平均外扩）
      const len = k % 2 === 0 ? 2 * (hw + (o0 + o1) / 2) : 2 * (hd + (o0 + o1) / 2);
      const u0 = k % 2 === 0 ? 0 : 2 * hw;
      const u1 = u0 + len;
      const v0 = vlen / tex;
      const v1 = (vlen + seg) / tex;
      const tri = [
        [a, u0, v0],
        [b, u0, v1],
        [c, u1, v1],
        [a, u0, v0],
        [c, u1, v1],
        [d, u1, v0],
      ];
      for (const [p, u, v] of tri) {
        pos.push(p[0], p[1], p[2]);
        uv.push(u / tex, v);
      }
    }
    vlen += seg;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// 变半径管（树干、树枝等）。pts: Vector3[]，radii: number[]
export function tube(pts, radii, radial = 8, { capEnd = false, vScale = 1 } = {}) {
  const n = pts.length;
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  let len = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    T.subVectors(b, a).normalize();
    if (i === 0) {
      N.set(1, 0, 0);
      if (Math.abs(T.x) > 0.9) N.set(0, 0, 1);
    } else {
      len += pts[i].distanceTo(pts[i - 1]);
    }
    N.addScaledVector(T, -N.dot(T)).normalize();
    B.crossVectors(T, N).normalize();
    const r = radii[i];
    for (let j = 0; j <= radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const nx = N.x * c + B.x * s;
      const ny = N.y * c + B.y * s;
      const nz = N.z * c + B.z * s;
      pos.push(pts[i].x + nx * r, pts[i].y + ny * r, pts[i].z + nz * r);
      nor.push(nx, ny, nz);
      uv.push(j / radial, len * vScale);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  if (capEnd) {
    const base = pos.length / 3;
    const last = pts[n - 1];
    const prev = pts[n - 2];
    T.subVectors(last, prev).normalize();
    pos.push(last.x, last.y, last.z);
    nor.push(T.x, T.y, T.z);
    uv.push(0.5, len * vScale);
    const ring = (n - 1) * row;
    for (let j = 0; j < radial; j++) idx.push(ring + j, ring + j + 1, base);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// 把 XY 平面内的截面轮廓沿 X 方向拉伸成实体（截面 X 对应世界 Z），再按米计 UV
export function extrudeAlongX(shape, width, tex = 2) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, steps: 1, curveSegments: 10 });
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.PI / 2);
  return metricUV(g, tex);
}

// 台阶实体：自 (z=0,y=0) 向 +z 方向下降？ 约定：台阶从 z=0（顶，高 rise）延伸到 z=run（底，y=0）
export function stairs(width, rise, run, steps, tex = 2) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.lineTo(0, rise);
  const dz = run / steps;
  const dy = rise / steps;
  for (let i = 0; i < steps; i++) {
    sh.lineTo((i + 1) * dz, rise - i * dy);
    sh.lineTo((i + 1) * dz, rise - (i + 1) * dy);
  }
  sh.lineTo(run, 0);
  sh.closePath();
  return extrudeAlongX(sh, width, tex);
}
