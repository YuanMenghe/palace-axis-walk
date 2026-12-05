// 屋顶高度图：把各殿、廊、门楼的屋面高度栅格化成一张贴图，
// 供材质与粒子着色器判断"是否在屋檐之下"——殿内不落雨雪、不积雪、不湿
import * as THREE from 'three';
import { makeProfile } from '../arch/roof.js';

export const ROOFMAP = { x0: -80, z0: -560, cell: 1, w: 160, h: 620, scale: 6, max: 255 / 6 };

export const roofUniforms = {
  uRoofMap: { value: null },
  uRoofO: { value: new THREE.Vector2(ROOFMAP.x0, ROOFMAP.z0) },
  uRoofS: { value: new THREE.Vector2(1 / ROOFMAP.w, 1 / ROOFMAP.h) },
};

const list = [];

/*
  登记一处屋面。r = {
    cx, cz, ax, az,      世界坐标下的中心与半宽、半深（檐口边缘）
    yE,                  檐口高度（世界坐标）
    prof: { H, D },      屋面曲线：水平进深 d → 升高 H·(0.62u + 0.38u²)，u = d / D
    cap?,                盝顶：进深超过 cap 后为平顶
    run?, yM?, prof2?, cap2?   重檐：进深超过 run 后为上檐（檐口高度 yM，曲线 prof2）
    mode?                'hip'（默认）：d = 到最近檐口的水平距离；'x' / 'z'（悬山廊）：d = 到前/后檐的距离
  }
*/
export function addRoof(r) {
  list.push(r);
}

export function buildRoofMap() {
  const { x0, z0, w, h, scale } = ROOFMAP;
  const data = new Uint8Array(w * h);
  for (const r of list) {
    const p1 = makeProfile(r.prof.H, r.prof.D);
    const p2 = r.prof2 ? makeProfile(r.prof2.H, r.prof2.D) : null;
    const run = r.run ?? Infinity;
    const ix0 = Math.max(0, Math.floor(r.cx - r.ax - x0 - 0.5));
    const ix1 = Math.min(w - 1, Math.ceil(r.cx + r.ax - x0 + 0.5));
    const iz0 = Math.max(0, Math.floor(r.cz - r.az - z0 - 0.5));
    const iz1 = Math.min(h - 1, Math.ceil(r.cz + r.az - z0 + 0.5));
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const dx = Math.abs(x0 + ix + 0.5 - r.cx);
        const dz = Math.abs(z0 + iz + 0.5 - r.cz);
        if (dx > r.ax + 0.5 || dz > r.az + 0.5) continue;
        let d;
        if (r.mode === 'x') d = r.az - dz;
        else if (r.mode === 'z') d = r.ax - dx;
        else d = Math.min(r.ax - dx, r.az - dz);
        d = Math.max(0, d);
        let y;
        if (d < run) y = r.yE + p1.rise(Math.min(d, r.cap ?? Infinity));
        else y = r.yM + p2.rise(Math.min(d - run, r.cap2 ?? Infinity));
        const v = Math.min(255, Math.round(y * scale));
        const i = iz * w + ix;
        if (v > data[i]) data[i] = v;
      }
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  roofUniforms.uRoofMap.value = t;
  list.length = 0;
  return t;
}
