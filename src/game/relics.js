// 文物：场景中摆放、微弱光晕、靠近提示；近看模式用独立的叠加画布
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { glowTexture } from '../render/proctex.js';
import { RELICS_A } from '../relics/setA.js';
import { RELICS_B } from '../relics/setB.js';
import { WORLD } from '../world/layout.js';

export const RELICS = { ...RELICS_A, ...RELICS_B };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class RelicSystem {
  constructor(app) {
    this.app = app;
    this.items = [];
    this.found = new Set();
    this.focus = null;
    const tex = glowTexture(128, 1.7);
    for (const spot of WORLD.relicSpots) {
      const entry = RELICS[spot.id];
      if (!entry) continue;
      const obj = entry.build(app.M, app.reg);
      const y = spot.y + spot.stand[1] + 0.05;
      obj.rotation.order = 'YXZ';
      obj.position.set(spot.x, y, spot.z);
      obj.rotation.set(0, spot.ry, 0);
      if (spot.id === 'scroll') {
        // 手卷平铺，略微前倾便于观看
        obj.rotation.x = -0.35;
        obj.position.y += 0.06;
      }
      obj.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      app.scene.add(obj);
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, color: 0xffd6a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.14 })
      );
      halo.position.copy(sphere.center);
      halo.scale.setScalar(sphere.radius * 2.6 + 0.7);
      halo.renderOrder = 6;
      app.scene.add(halo);
      this.items.push({ id: spot.id, entry, obj, halo, center: sphere.center.clone(), radius: sphere.radius, pos: new THREE.Vector3(spot.x, obj.position.y, spot.z), ry: spot.ry, tilt: obj.rotation.x, base: halo.scale.x });
    }
    this.total = this.items.length;
  }

  // 玩家附近、正前方的那一件
  update(t, player, playing) {
    let best = null;
    let bd = 1e9;
    if (playing) {
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      for (const it of this.items) {
        const dx = it.center.x - player.pos.x;
        const dz = it.center.z - player.pos.z;
        const d = Math.hypot(dx, dz);
        const range = Math.max(2.6, it.radius + 2.0);
        if (d > range || Math.abs(it.center.y - (player.pos.y + 1.2)) > range + 1.5) continue;
        const facing = d < 1.1 ? 1 : (dx * fx + dz * fz) / d;
        if (facing < 0.35) continue;
        if (d < bd) {
          bd = d;
          best = it;
        }
      }
    }
    this.focus = best;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      const seen = this.found.has(it.id);
      const k = 0.5 + 0.5 * Math.sin(t * 1.3 + i * 1.7);
      it.halo.material.opacity = (seen ? 0.06 : 0.1) + 0.08 * k;
      it.halo.scale.setScalar(it.base * (0.96 + 0.08 * k));
    }
  }
}

// 近看模式：独立渲染器 + 影棚布光，可拖动旋转、缩放
export class Inspector {
  constructor(app) {
    this.app = app;
    this.canvas = document.getElementById('inspect-canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    this.key = new THREE.DirectionalLight(0xfff0dc, 2.4);
    this.key.position.set(2.5, 4, 3);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    const fill = new THREE.DirectionalLight(0xbcd0ff, 0.6);
    fill.position.set(-3, 2, 1);
    const rim = new THREE.DirectionalLight(0xffffff, 1.1);
    rim.position.set(0, 3, -4);
    this.scene.add(this.key, fill, rim);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 500);
    this.yaw = 0.45;
    this.pitch = 0.22;
    this.dist = 1.25;
    this.radius = 1;
    this.active = false;
    this.item = null;
    this.autoT = 0;
    this.bind();
  }

  // 预编译近看场景的着色器，避免首次打开时卡顿
  prewarm(items) {
    const saved = [];
    for (const it of items) {
      saved.push([it.obj, it.obj.position.clone(), it.obj.rotation.clone()]);
      this.scene.add(it.obj);
    }
    this.renderer.compile(this.scene, this.camera);
    for (const [obj, p, r] of saved) {
      this.app.scene.add(obj);
      obj.position.copy(p);
      obj.rotation.copy(r);
    }
  }

  open(item) {
    this.item = item;
    this.active = true;
    const obj = item.obj;
    this.scene.add(obj);
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    this.radius = Math.max(0.01, box.getBoundingSphere(new THREE.Sphere()).radius);
    obj.position.copy(c).multiplyScalar(-1);
    const r = this.radius;
    const sc = this.key.shadow.camera;
    sc.left = sc.bottom = -r * 1.6;
    sc.right = sc.top = r * 1.6;
    sc.near = r * 0.05;
    sc.far = r * 30;
    sc.updateProjectionMatrix();
    this.key.position.set(r * 2.5, r * 4, r * 3);
    this.camera.near = r * 0.02;
    this.camera.far = r * 80;
    this.yaw = 0.45;
    this.pitch = 0.22;
    this.dist = 1.25;
    this.autoT = 0;
    this.resize();
  }

  close() {
    const item = this.item;
    if (!item) return;
    this.app.scene.add(item.obj);
    item.obj.position.copy(item.pos);
    item.obj.rotation.set(item.tilt || 0, item.ry, 0);
    this.active = false;
    this.item = null;
  }

  resize() {
    const w = Math.max(2, this.canvas.clientWidth);
    const h = Math.max(2, this.canvas.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(dt) {
    if (!this.active) return;
    this.autoT += dt;
    if (this.autoT > 4) this.yaw += dt * 0.12;
    const d = (this.radius / Math.sin((this.camera.fov * Math.PI) / 360)) * this.dist;
    const cp = Math.cos(this.pitch);
    this.camera.position.set(Math.sin(this.yaw) * cp * d, Math.sin(this.pitch) * d, Math.cos(this.yaw) * cp * d);
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }

  bind() {
    const c = this.canvas;
    const pts = new Map();
    let drag = false;
    let lx = 0;
    let ly = 0;
    let pinch = 0;
    c.addEventListener('pointerdown', (e) => {
      try {
        c.setPointerCapture(e.pointerId);
      } catch (err) {
        /* 忽略 */
      }
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) {
        drag = true;
        lx = e.clientX;
        ly = e.clientY;
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
      }
      this.autoT = 0;
    });
    c.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch > 0) this.dist = clamp((this.dist * pinch) / d, 0.55, 2.2);
        pinch = d;
      } else if (drag) {
        this.yaw -= (e.clientX - lx) * 0.008;
        this.pitch = clamp(this.pitch + (e.clientY - ly) * 0.006, -0.5, 1.25);
        lx = e.clientX;
        ly = e.clientY;
      }
      this.autoT = 0;
    });
    const up = (e) => {
      pts.delete(e.pointerId);
      if (pts.size === 0) drag = false;
      pinch = 0;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.dist = clamp(this.dist * Math.exp(e.deltaY * 0.001), 0.55, 2.2);
        this.autoT = 0;
      },
      { passive: false }
    );
  }
}
