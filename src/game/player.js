// 第一人称慢行：平面碰撞 + 地面高度跟随 + 轻微的步伐起伏
import * as THREE from 'three';

export class Player {
  constructor(app) {
    this.app = app;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector2();
    this.yaw = 0;
    this.pitch = 0;
    this.eye = 1.65;
    this.eyeY = 1.65;
    this.radius = 0.36;
    this.walk = 1.75;
    this.fast = 3.0;
    this.input = { fwd: 0, right: 0, run: false };
    this.sens = 1;
    this.invertY = false;
    this.stride = 0;
    this.bobPhase = 0;
    this.bobAmt = 0;
    this.moving = false;
    this.dist = 0;
  }

  reset(x, z, yaw = 0) {
    this.pos.set(x, this.app.col.ground(x, z, 100), z);
    this.yaw = yaw;
    this.pitch = 0;
    this.vel.set(0, 0);
    this.eyeY = this.pos.y + this.eye;
    this.stride = 0;
    this.apply();
  }

  look(dx, dy) {
    const k = 0.0022 * this.sens;
    this.yaw -= dx * k;
    this.pitch -= dy * k * (this.invertY ? -1 : 1);
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch));
  }

  surface() {
    const z = this.pos.z;
    const snow = this.app.weather && this.app.weather.snow > 0.5;
    if (z < -436 && z > -512 && this.pos.y < 0.3) return snow ? 'snow' : 'earth';
    return snow ? 'snow' : 'stone';
  }

  update(dt) {
    const col = this.app.col;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let mx = this.input.right;
    let mz = this.input.fwd;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    const sp = this.input.run ? this.fast : this.walk;
    const tx = (-sin * mz + cos * mx) * sp;
    const tz = (-cos * mz - sin * mx) * sp;
    const k = Math.min(1, dt * 9);
    this.vel.x += (tx - this.vel.x) * k;
    this.vel.y += (tz - this.vel.y) * k;
    const speed = this.vel.length();
    const steps = Math.max(1, Math.ceil((speed * dt) / 0.12));
    let moved = 0;
    for (let i = 0; i < steps; i++) {
      const p = { x: this.pos.x + (this.vel.x * dt) / steps, z: this.pos.z + (this.vel.y * dt) / steps };
      col.resolve(p, this.radius, this.pos.y);
      if (!col.inZone(p.x, p.z)) break;
      moved += Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      this.pos.x = p.x;
      this.pos.z = p.z;
      this.pos.y = col.ground(p.x, p.z, this.pos.y);
    }
    this.dist += moved;
    this.moving = moved > 0.0005;
    this.eyeY += (this.pos.y + this.eye - this.eyeY) * Math.min(1, dt * 10);
    const strideLen = this.input.run ? 0.92 : 0.72;
    this.stride += moved;
    if (this.stride >= strideLen) {
      this.stride -= strideLen;
      if (this.app.onFootstep) this.app.onFootstep(this.surface(), this.input.run);
    }
    this.bobAmt += ((this.moving ? 1 : 0) - this.bobAmt) * Math.min(1, dt * 6);
    this.bobPhase += (moved / strideLen) * Math.PI;
    this.apply();
  }

  apply() {
    const bob = Math.sin(this.bobPhase) * 0.011 * this.bobAmt;
    this.app.camera.position.set(this.pos.x, this.eyeY + bob, this.pos.z);
    this.app.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}
