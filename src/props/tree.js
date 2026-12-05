// 树木：古柏、银杏、海棠、玉兰、元宝枫（树干为变半径管，叶冠为实例化面片）
import * as THREE from 'three';
import { tube, merge, mat4 } from '../core/geo.js';
import { RNG } from '../core/rng.js';

const TREE = {
  cypress: { h: 8.5, trunk: 0.5, r: 0.42, twist: 1.0, branches: 10, branchLen: 0.36, cardsPerTip: 5, spread: 1.3, card: 1.7, mat: 'leafCypress', crown: [0.55, 0.75] },
  ginkgo: { h: 9.5, trunk: 0.55, r: 0.36, twist: 0.3, branches: 9, branchLen: 0.42, cardsPerTip: 6, spread: 1.5, card: 1.5, mat: 'leafGinkgo', crown: [0.6, 0.8] },
  crabapple: { h: 4.2, trunk: 0.45, r: 0.14, twist: 0.5, branches: 9, branchLen: 0.5, cardsPerTip: 7, spread: 0.75, card: 0.9, mat: 'leafBlossom', crown: [0.55, 0.75] },
  magnolia: { h: 5.2, trunk: 0.5, r: 0.17, twist: 0.4, branches: 9, branchLen: 0.46, cardsPerTip: 7, spread: 0.8, card: 1.0, mat: 'leafMagnolia', crown: [0.55, 0.75] },
  maple: { h: 5.0, trunk: 0.45, r: 0.16, twist: 0.5, branches: 9, branchLen: 0.5, cardsPerTip: 7, spread: 0.85, card: 0.95, mat: 'leafMaple', crown: [0.55, 0.75] },
};

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

function samplePath(pts, t) {
  const f = t * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  return pts[i].clone().lerp(pts[i + 1], f - i);
}

export function buildTree(ctx, kind, x, y, z, seed) {
  const P = TREE[kind];
  const rng = new RNG(seed);
  const H = P.h * rng.range(0.85, 1.15);
  const segs = 6;
  const pts = [];
  const rad = [];
  const lx = rng.gauss() * 0.22;
  const lz = rng.gauss() * 0.22;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push(
      new THREE.Vector3(
        x + lx * H * t * t + Math.sin(t * 5 + seed) * 0.14 * P.twist,
        y - 0.15 + (H * P.trunk + 0.15) * t,
        z + lz * H * t * t + Math.cos(t * 4 + seed) * 0.14 * P.twist
      )
    );
    rad.push(P.r * (1 - 0.5 * t) * (i === 0 ? 1.3 : 1));
  }
  const geos = [tube(pts, rad, 8, { vScale: 0.45 })];
  const tips = [pts[segs], pts[segs - 1]];
  for (let b = 0; b < P.branches; b++) {
    const t0 = rng.range(0.5, 0.98);
    const base = samplePath(pts, t0);
    const ang = (b / P.branches) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const up = rng.range(0.2, 0.85);
    const len = H * P.branchLen * rng.range(0.65, 1.1) * (1.2 - t0 * 0.5);
    const dir = new THREE.Vector3(Math.cos(ang), up, Math.sin(ang)).normalize();
    const wob = new THREE.Vector3(rng.gauss(), rng.gauss() * 0.5, rng.gauss()).multiplyScalar(0.18 * len);
    const bp = [];
    const br = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      bp.push(base.clone().addScaledVector(dir, len * t).add(new THREE.Vector3(0, len * 0.22 * t * t, 0)).addScaledVector(wob, t * t));
      br.push(P.r * 0.45 * (1 - t0 * 0.5) * (1 - 0.9 * t));
    }
    geos.push(tube(bp, br, 5, { vScale: 0.45 }));
    tips.push(bp[4], bp[3], bp[2]);
  }
  ctx.geo(merge(geos), 'bark');

  const center = new THREE.Vector3(x + lx * H * 0.6, y + H * P.crown[0], z + lz * H * 0.6);
  const tint = new THREE.Color();
  for (const tip of tips) {
    for (let k = 0; k < P.cardsPerTip; k++) {
      const c = tip.clone().add(new THREE.Vector3(rng.gauss(), rng.gauss() * 0.7, rng.gauss()).multiplyScalar(P.spread * 0.5));
      _z.subVectors(c, center);
      _z.y *= 0.7;
      _z.normalize();
      _z.x += rng.gauss() * 0.7;
      _z.y += rng.gauss() * 0.7 + 0.15;
      _z.z += rng.gauss() * 0.7;
      _z.normalize();
      _x.set(rng.gauss(), rng.gauss(), rng.gauss()).cross(_z).normalize();
      _y.crossVectors(_z, _x).normalize();
      const s = P.card * rng.range(0.7, 1.25);
      _m.makeBasis(_x, _y, _z);
      _m.scale(new THREE.Vector3(s, s, s));
      _m.setPosition(c);
      // 每片叶丛深浅不一，叶冠才有层次
      const v = rng.range(0.68, 1.06);
      tint.setRGB(v * rng.range(0.96, 1.04), v, v * rng.range(0.92, 1.02));
      ctx.inst('card', P.mat, _m, tint);
    }
  }
  ctx.circle(x, z, P.r * 1.5);
}

// 低矮花灌木
export function buildShrub(ctx, x, y, z, seed, mat = 'leafBlossom', s = 0.7) {
  const rng = new RNG(seed);
  const tint = new THREE.Color();
  for (let k = 0; k < 9; k++) {
    const c = new THREE.Vector3(x + rng.gauss() * s * 0.5, y + s * rng.range(0.35, 0.75), z + rng.gauss() * s * 0.5);
    _z.set(rng.gauss(), rng.range(0.4, 1.2), rng.gauss()).normalize();
    _x.set(rng.gauss(), rng.gauss(), rng.gauss()).cross(_z).normalize();
    _y.crossVectors(_z, _x).normalize();
    const sc = s * rng.range(0.7, 1.1);
    _m.makeBasis(_x, _y, _z);
    _m.scale(new THREE.Vector3(sc, sc, sc));
    _m.setPosition(c);
    const v = rng.range(0.7, 1.05);
    tint.setRGB(v, v, v);
    ctx.inst('card', mat, _m, tint);
  }
}

export function registerTreeKit(reg) {
  reg.geo('card', new THREE.PlaneGeometry(1, 1));
}
