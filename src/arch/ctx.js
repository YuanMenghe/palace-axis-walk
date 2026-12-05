// 建造上下文：把局部坐标下的几何体 / 实例 / 碰撞体变换到世界，并按区块合并
import * as THREE from 'three';
import { merge } from '../core/geo.js';

const _m = new THREE.Matrix4();

export class Ctx {
  constructor(app) {
    this.app = app;
    this.reg = app.reg;
    this.batch = app.batch;
    this.col = app.col;
    this.chunkId = null;
    this.M = new THREE.Matrix4();
    this.rot = 0;
    this.statics = new Map();
    this.lods = new Map();
    this.noCast = new Set(['water', 'paper', 'lanternSilk', 'glow']);
  }

  // 开始一栋建筑：center 为区块中心（世界坐标），(x,y,z,rotY) 为建筑变换
  begin(chunkId, center, x, y, z, rotY = 0) {
    this.chunkId = this.batch.chunk(chunkId, center[0], center[1], center[2]);
    this.M.makeRotationY(rotY).setPosition(x, y, z);
    this.rot = rotY;
    this.statics = new Map();
    this.lods = new Map();
    return this;
  }

  // 静态几何体（局部坐标），按材质合并
  geo(g, matKey) {
    if (!g) return;
    let l = this.statics.get(matKey);
    if (!l) this.statics.set(matKey, (l = []));
    l.push(g);
  }

  // 近景 / 远景两级几何体。opts.cast=false 时不投射阴影（瓦垄等细碎构件）；opts.tag 用于区分同一材质的不同组
  geoLOD(near, far, matKey, dist, opts = {}) {
    const key = matKey + (opts.tag ? '|' + opts.tag : '');
    let l = this.lods.get(key);
    if (!l) this.lods.set(key, (l = { near: [], far: [], dist, matKey, cast: opts.cast !== false }));
    l.near.push(near);
    l.far.push(far);
  }

  inst(geoKey, matKey, local, color = null) {
    this.batch.add(this.chunkId, geoKey, matKey, new THREE.Matrix4().multiplyMatrices(this.M, local), color);
  }

  instPair(nearGeo, nearMat, farGeo, farMat, local, dist) {
    this.batch.addPair(this.chunkId, nearGeo, nearMat, farGeo, farMat, new THREE.Matrix4().multiplyMatrices(this.M, local), dist);
  }

  // 把局部点（x,z）变换到世界
  wp(x, z) {
    const e = this.M.elements;
    return [e[0] * x + e[8] * z + e[12], e[2] * x + e[10] * z + e[14]];
  }

  box(x0, z0, x1, z1, h, y0) {
    const a = this.wp(x0, z0);
    const b = this.wp(x1, z1);
    this.col.box(a[0], a[1], b[0], b[1], h, y0);
  }

  circle(x, z, r, y0) {
    const p = this.wp(x, z);
    this.col.circle(p[0], p[1], r, y0);
  }

  // 建筑局部坐标下的矩形（m 为建筑局部矩阵）
  boxM(m, x0, z0, x1, z1, h, y0) {
    const e = m.elements;
    this.box(e[0] * x0 + e[8] * z0 + e[12], e[2] * x0 + e[10] * z0 + e[14], e[0] * x1 + e[8] * z1 + e[12], e[2] * x1 + e[10] * z1 + e[14], h, y0);
  }

  // 直接挂一个 Object3D（局部矩阵）
  object(obj, local) {
    const ch = this.batch.chunks.get(this.chunkId);
    const off = new THREE.Matrix4().makeTranslation(-ch.center.x, -ch.center.y, -ch.center.z);
    obj.matrixAutoUpdate = false;
    obj.matrix.multiplyMatrices(off, _m.multiplyMatrices(this.M, local));
    obj.matrixWorldNeedsUpdate = true;
    ch.group.add(obj);
  }

  // 平台 / 坡道。ramp: { axis:'x'|'z', a, b, h0, h1 }（局部坐标）；soft: 不阻挡下方的行人
  floor(x0, z0, x1, z1, h = 0, ramp = null, soft = false) {
    const a = this.wp(x0, z0);
    const b = this.wp(x1, z1);
    let wr = null;
    if (ramp) {
      const p0 = ramp.axis === 'x' ? this.wp(ramp.a, 0) : this.wp(0, ramp.a);
      const p1 = ramp.axis === 'x' ? this.wp(ramp.b, 0) : this.wp(0, ramp.b);
      if (Math.abs(p1[0] - p0[0]) > Math.abs(p1[1] - p0[1])) wr = { axis: 'x', a: p0[0], b: p1[0], h0: ramp.h0, h1: ramp.h1 };
      else wr = { axis: 'z', a: p0[1], b: p1[1], h0: ramp.h0, h1: ramp.h1 };
    }
    this.col.floor(a[0], a[1], b[0], b[1], h, wr, soft);
  }

  // 结束：把累积的静态几何体合并成网格，挂到区块组上
  end() {
    const ch = this.batch.chunks.get(this.chunkId);
    const off = new THREE.Matrix4().makeTranslation(-ch.center.x, -ch.center.y, -ch.center.z);
    _m.multiplyMatrices(off, this.M);
    const add = (g, matKey) => {
      const mesh = new THREE.Mesh(g, this.reg.mat(matKey));
      mesh.castShadow = !this.noCast.has(matKey);
      mesh.receiveShadow = true;
      return mesh;
    };
    for (const [matKey, list] of this.statics) {
      const g = merge(list);
      g.applyMatrix4(_m);
      ch.group.add(add(g, matKey));
    }
    for (const l of this.lods.values()) {
      const near = merge(l.near);
      near.applyMatrix4(_m);
      const far = merge(l.far);
      far.applyMatrix4(_m);
      const lod = new THREE.LOD();
      const mn = add(near, l.matKey);
      const mf = add(far, l.matKey);
      if (!l.cast) {
        mn.castShadow = false;
        mf.castShadow = false;
      }
      lod.addLevel(mn, 0);
      lod.addLevel(mf, l.dist, 0.05);
      ch.group.add(lod);
    }
    this.statics.clear();
    this.lods.clear();
  }
}
