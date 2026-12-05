// 实例化批处理：把大量重复构件（望柱、栏板、椽子、斗拱、窗棂……）按区块合并成 InstancedMesh
import * as THREE from 'three';

export class Batcher {
  constructor(root) {
    this.root = root;
    this.chunks = new Map();
    this.lods = new Map();
  }

  // 区块中心用于视锥剔除与 LOD 距离判定；区块组在创建时就挂到根节点上
  chunk(id, cx = 0, cy = 0, cz = 0) {
    let ch = this.chunks.get(id);
    if (!ch) {
      const group = new THREE.Group();
      group.name = 'chunk:' + id;
      group.position.set(cx, cy, cz);
      if (this.root) this.root.add(group);
      ch = { center: new THREE.Vector3(cx, cy, cz), items: new Map(), group };
      this.chunks.set(id, ch);
    }
    return id;
  }

  // geoKey / matKey 指向 Registry 中的几何体与材质；matrix 为世界矩阵；color 为逐实例颜色（可空）
  add(chunkId, geoKey, matKey, matrix, color = null) {
    const ch = this.chunks.get(chunkId);
    if (!ch) throw new Error('未知区块 ' + chunkId);
    const key = geoKey + '|' + matKey + '|' + (color ? 'c' : '');
    let it = ch.items.get(key);
    if (!it) {
      it = { geoKey, matKey, mats: [], colors: color ? [] : null };
      ch.items.set(key, it);
    }
    it.mats.push(matrix.clone());
    if (it.colors) it.colors.push(color.clone());
  }

  // LOD 对：近处用 near，dist 之外用 far
  addPair(chunkId, nearGeo, nearMat, farGeo, farMat, matrix, dist) {
    const ch = this.chunks.get(chunkId);
    if (!ch) throw new Error('未知区块 ' + chunkId);
    const key = nearGeo + '|' + nearMat + '|' + farGeo + '|' + farMat;
    let it = ch.items.get(key);
    if (!it) {
      it = { nearGeo, nearMat, farGeo, farMat, mats: [], dist };
      ch.items.set(key, it);
    }
    it.mats.push(matrix.clone());
  }

  build(parent, registry, { castShadow = true, receiveShadow = true } = {}) {
    const off = new THREE.Matrix4();
    const m = new THREE.Matrix4();
    const make = (geoKey, matKey, mats, colors) => {
      const geo = registry.geo(geoKey);
      const mat = registry.mat(matKey);
      const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
      for (let i = 0; i < mats.length; i++) {
        m.multiplyMatrices(off, mats[i]);
        mesh.setMatrixAt(i, m);
        if (colors) mesh.setColorAt(i, colors[i]);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.computeBoundingBox();
      mesh.castShadow = castShadow && !registry.noCast.has(geoKey);
      mesh.receiveShadow = receiveShadow;
      return mesh;
    };
    let total = 0;
    for (const [id, ch] of this.chunks) {
      const group = ch.group;
      off.makeTranslation(-ch.center.x, -ch.center.y, -ch.center.z);
      for (const it of ch.items.values()) {
        total += it.mats.length;
        if (it.nearGeo) {
          const lod = new THREE.LOD();
          lod.addLevel(make(it.nearGeo, it.nearMat, it.mats, null), 0);
          lod.addLevel(make(it.farGeo, it.farMat, it.mats, null), it.dist, 0.06);
          group.add(lod);
        } else {
          group.add(make(it.geoKey, it.matKey, it.mats, it.colors));
        }
      }
      ch.items.clear();
    }
    return total;
  }
}

// 几何体 / 材质注册表
export class Registry {
  constructor() {
    this.geos = new Map();
    this.mats = new Map();
    this.noCast = new Set(); // 这些几何体不投射阴影（檐下细碎构件）
  }
  geo(key, g) {
    if (g !== undefined) this.geos.set(key, g);
    const v = this.geos.get(key);
    if (!v) throw new Error('未注册的几何体 ' + key);
    return v;
  }
  mat(key, m) {
    if (m !== undefined) this.mats.set(key, m);
    const v = this.mats.get(key);
    if (!v) throw new Error('未注册的材料 ' + key);
    return v;
  }
  hasGeo(key) {
    return this.geos.has(key);
  }
}
