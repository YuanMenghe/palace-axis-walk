// 平面碰撞与地面高度：圆柱体玩家 vs 轴对齐盒 / 圆 / 平台
export const STEP_UP = 0.5;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Collision {
  constructor() {
    this.boxes = [];
    this.circles = [];
    this.floors = [];
    this.zones = [];
  }

  // 阻挡盒；h 为顶面高度、y0 为底面高度（脚底高于 h 或头顶低于 y0 时可越过，默认无限高）
  box(x0, z0, x1, z1, h = 1e9, y0 = -1e9) {
    this.boxes.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), h, y0 });
  }

  circle(x, z, r, y0 = -1e9) {
    this.circles.push({ x, z, r, y0 });
  }

  // 平台或坡道。ramp: { axis:'x'|'z', a, b, h0, h1 } 表示沿该轴从坐标 a（高 h0）线性过渡到 b（高 h1）
  // soft: 只提供落脚高度、不阻挡下方的行人（用于悬在通道上方的平台）
  floor(x0, z0, x1, z1, h = 0, ramp = null, soft = false) {
    this.floors.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), h, ramp, soft });
  }

  // 可行走范围（多个矩形的并集），用于兜底防止走出场景
  zone(x0, z0, x1, z1) {
    this.zones.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) });
  }

  floorHeight(f, x, z) {
    if (!f.ramp) return f.h;
    const c = f.ramp.axis === 'x' ? x : z;
    const t = clamp((c - f.ramp.a) / (f.ramp.b - f.ramp.a), 0, 1);
    return f.ramp.h0 + (f.ramp.h1 - f.ramp.h0) * t;
  }

  // 脚底高度：取不高于 curY + STEP_UP 的最高平台
  ground(x, z, curY) {
    let g = 0;
    for (const f of this.floors) {
      if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue;
      const h = this.floorHeight(f, x, z);
      if (h <= curY + STEP_UP && h > g) g = h;
    }
    return g;
  }

  inZone(x, z) {
    if (!this.zones.length) return true;
    for (const q of this.zones) if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1) return true;
    return false;
  }

  // 把半径 r 的圆推出所有阻挡物；p 为 {x, z}，会被就地修改
  resolve(p, r, curY) {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const b of this.boxes) {
        if (curY >= b.h || curY + 1.7 <= b.y0) continue;
        if (pushOutBox(p, r, b)) moved = true;
      }
      for (const f of this.floors) {
        if (f.soft) continue;
        if (p.x < f.x0 - r || p.x > f.x1 + r || p.z < f.z0 - r || p.z > f.z1 + r) continue;
        if (this.floorHeight(f, p.x, p.z) > curY + STEP_UP) {
          if (pushOutBox(p, r, f)) moved = true;
        }
      }
      for (const c of this.circles) {
        if (curY + 1.7 <= c.y0) continue;
        const dx = p.x - c.x;
        const dz = p.z - c.z;
        const rr = r + c.r;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 1e-4;
          p.x = c.x + (dx / d) * rr;
          p.z = c.z + (dz / d) * rr;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
}

function pushOutBox(p, r, b) {
  const cx = clamp(p.x, b.x0, b.x1);
  const cz = clamp(p.z, b.z0, b.z1);
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    p.x = cx + (dx / d) * r;
    p.z = cz + (dz / d) * r;
  } else {
    const l = p.x - b.x0;
    const rr = b.x1 - p.x;
    const t = p.z - b.z0;
    const bb = b.z1 - p.z;
    const m = Math.min(l, rr, t, bb);
    if (m === l) p.x = b.x0 - r;
    else if (m === rr) p.x = b.x1 + r;
    else if (m === t) p.z = b.z0 - r;
    else p.z = b.z1 + r;
  }
  return true;
}
