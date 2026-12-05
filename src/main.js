// 入口：系统装配、状态机与主循环
import * as THREE from 'three';
import { patchFog } from './render/fog.js';
import { Sky } from './render/sky.js';
import { PostFX } from './render/post.js';
import { createMaterials } from './render/materials.js';
import { LanternSystem } from './render/lanterns.js';
import { Weather, SEASON_NAMES } from './render/weather.js';
import { Batcher } from './core/batch.js';
import { Collision } from './core/collide.js';
import { Ctx } from './arch/ctx.js';
import { registerKit } from './arch/kit.js';
import { buildWorld, WORLD } from './world/layout.js';
import { ANIMALS } from './props/animals.js';
import { Player } from './game/player.js';
import { Input } from './game/input.js';
import { UI, timeLabel } from './game/ui.js';
import { AudioSystem } from './game/audio.js';
import { RelicSystem, Inspector } from './game/relics.js';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const AUTOSTART = params.has('autostart');
const FREEZE = params.has('freeze'); // 调试：时间不自动流逝

const QUALITY = {
  high: { shadow: 4096, range: 70, msaa: 4, scale: 1.0, aniso: 8, maxTex: 0, lights: 8, density: 1.0 },
  medium: { shadow: 2048, range: 55, msaa: 4, scale: 0.85, aniso: 4, maxTex: 1024, lights: 6, density: 0.7 },
  low: { shadow: 2048, range: 42, msaa: 2, scale: 0.7, aniso: 2, maxTex: 512, lights: 4, density: 0.45 },
};
const LEVELS = ['high', 'medium', 'low'];

const setLoad = (p, text) => {
  const f = document.getElementById('ld-fill');
  if (f) f.style.width = Math.round(p * 100) + '%';
  if (text) document.getElementById('ld-text').textContent = text;
};
const nextTick = () => new Promise((r) => setTimeout(r, 0));

class App {
  constructor() {
    this.canvas = document.getElementById('view');
    this.touchMode = params.has('touch') || (navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches);
    this.qName = params.get('q') || 'auto';
    this.autoLevel = this.touchMode ? 1 : 0;
    this.scaleMul = 1;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xbfcad6, 0.0022);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2600);
    this.camera.rotation.order = 'YXZ';
    this.hour = params.has('t') ? parseFloat(params.get('t')) : 14.2;
    this.season = params.has('s') ? parseFloat(params.get('s')) : 0;
    this.autoTime = true;
    this.autoSeason = true;
    this.state = 'loading';
    this.time = 0;
    this.last = 0;
    this.frameCount = 0;
    this.paused = false;
    this._wait = 0;
    this._waitRes = null;
    this.focus = new THREE.Vector3();
    this.playTime = 0;
    this.ended = false;
    this.place = null;
    this.seasonsSeen = new Set();
    this.fpsT = 0;
    this.fpsN = 0;
    this.fpsWarm = 5;
  }

  async init() {
    this.q = QUALITY[LEVELS[this.autoLevel]] || QUALITY.high;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.q.scale);
    patchFog();

    setLoad(0.08, '正在研墨……');
    await nextTick();
    const mats = await createMaterials({ aniso: this.q.aniso, maxTex: this.q.maxTex });
    this.M = mats.M;
    this.reg = mats.reg;
    if (mats.usedFallback.length) console.warn('以下贴图使用了程序化备用贴图：', mats.usedFallback.join(', '));

    setLoad(0.3, '正在铺墁地砖……');
    await nextTick();
    this.sky = new Sky(this.renderer, this.scene);
    this.post = new PostFX(this.renderer, this.q.msaa);

    this.worldRoot = new THREE.Group();
    this.scene.add(this.worldRoot);
    this.batch = new Batcher(this.worldRoot);
    this.col = new Collision();
    this.lanterns = [];
    this.ctx = new Ctx(this);
    registerKit(this.reg);
    try {
      for (const k in ANIMALS) ANIMALS[k].build(this.M, this.reg);
    } catch (e) {
      console.warn('雕塑模型载入失败：', e);
    }
    setLoad(0.45, '正在营造殿宇……');
    await nextTick();
    buildWorld(this);
    setLoad(0.8, '正在点亮宫灯……');
    await nextTick();

    this.lanternSys = new LanternSystem(this.scene, this.lanterns, this.q.lights);
    this.weather = new Weather(this.scene, this.q.density);
    // 记录各级 LOD 的原始距离，便于按画质档位整体缩放
    this.lods = [];
    this.worldRoot.traverse((o) => {
      if (o.isLOD) {
        for (const l of o.levels) if (l.distance > 0) l.base = l.distance;
        this.lods.push(o);
      }
    });
    this.player = new Player(this);
    this.audio = new AudioSystem();
    this.audio.emitters = WORLD.chimes.map((c) => ({ x: c[0], y: c[1], z: c[2] }));
    this.relics = new RelicSystem(this);
    this.inspector = new Inspector(this);
    this.ui = new UI(this);
    this.input = new Input(this, this.canvas);
    this.onFootstep = (surface, run) => this.audio.footstep(surface, run);

    this.applyQuality(LEVELS[this.autoLevel]);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });
    this.player.reset(WORLD.spawn[0], WORLD.spawn[1], 0);
    this.seasonsSeen.add(SEASON_NAMES[Math.floor(this.season) % 4]);

    setLoad(0.9, '正在点亮宫灯……');
    await nextTick();
    // 预编译全部着色器（按实际渲染目标的状态），避免行进中首次看到某栋建筑时卡顿
    this.renderer.setRenderTarget(this.post.rt);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.inspector.prewarm(this.relics.items);

    setLoad(1, '请稍候……');
    await nextTick();
    this.renderer.setAnimationLoop((t) => this.frame(t));
    if (AUTOSTART) this.start();
    else this.setState('title');
  }

  // ---------- 状态 ----------
  setState(s) {
    this.state = s;
    this.ui.setState(s);
  }

  start() {
    this.audio.start();
    this.audio.resume();
    this.ui.fadeIn();
    this.player.reset(WORLD.spawn[0], WORLD.spawn[1], 0);
    this.hourStart = this.hour;
    this.place = null;
    this.setState('playing');
    if (!this.touchMode) this.input.lock();
    this.ui.setCount(0, this.relics.total);
    this.ui.setPlace('午门', '紫禁城正南门 · 明三暗五');
  }

  pause() {
    if (this.state !== 'playing') return;
    this.setState('paused');
    this.input.unlock();
    this.audio.suspend();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.setState('playing');
    this.audio.resume();
    if (!this.touchMode) this.input.lock();
  }

  restart() {
    this.player.reset(WORLD.spawn[0], WORLD.spawn[1], 0);
    this.ended = false;
    this.place = null;
    this.resume();
  }

  // ---------- 舆图与传送 ----------
  openMap() {
    if (this.state !== 'playing') return;
    this.setState('map');
    this.input.unlock();
    this.audio.suspend();
  }

  closeMap() {
    if (this.state !== 'map') return;
    this.setState('playing');
    this.audio.resume();
    if (!this.touchMode) this.input.lock();
  }

  teleport(node) {
    if (this.state !== 'map' && this.state !== 'playing') return;
    this.player.reset(node.x, node.z, node.yaw || 0);
    this.place = null;
    this.ui.fadeIn();
    this.setState('playing');
    this.audio.resume();
    if (!this.touchMode) this.input.lock();
  }

  interact() {
    const f = this.relics.focus;
    if (this.state === 'playing' && f) this.openInspect(f);
  }

  openInspect(item) {
    this.setState('inspect');
    this.input.unlock();
    this.inspector.open(item);
    this.ui.showCard(item.entry);
    if (!this.relics.found.has(item.id)) {
      this.relics.found.add(item.id);
      this.ui.setCount(this.relics.found.size, this.relics.total);
    }
    this.audio.chime();
  }

  closeInspect() {
    if (this.state !== 'inspect') return;
    this.inspector.close();
    this.setState('playing');
    if (!this.touchMode) this.input.lock();
  }

  finish() {
    this.ended = true;
    this.setState('ending');
    this.input.unlock();
    this.ui.showEnding({
      time: this.playTime,
      from: timeLabel(this.hourStart),
      to: timeLabel(this.hour),
      seasons: [...this.seasonsSeen],
      found: this.relics.items.filter((i) => this.relics.found.has(i.id)).map((i) => i.entry.name),
      total: this.relics.total,
    });
  }

  continueAfterEnd() {
    if (this.state !== 'ending') return;
    this.setState('playing');
    if (!this.touchMode) this.input.lock();
  }

  // ---------- 设置 ----------
  setHour(h) {
    this.hour = ((h % 24) + 24) % 24;
    this.sky.envTimer = 0;
  }

  setSeason(s) {
    this.season = ((s % 4) + 4) % 4;
  }

  setQuality(name) {
    this.qName = name;
    if (name === 'auto') {
      this.scaleMul = 1;
      this.applyQuality(LEVELS[this.autoLevel]);
    } else {
      this.applyQuality(name);
    }
    this.fpsWarm = 4;
  }

  applyQuality(name) {
    this.q = QUALITY[name];
    this.qLevel = name;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.q.scale * this.scaleMul);
    this.sky.configureShadow(this.q.shadow, this.q.range);
    this.post.setSamples(this.q.msaa);
    const lodScale = { high: 1, medium: 0.75, low: 0.5 }[this.qLevel] || 1;
    for (const o of this.lods) for (const l of o.levels) if (l.base) l.distance = l.base * lodScale;
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const pr = this.renderer.getPixelRatio();
    this.post.setSize(w * pr, h * pr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.inspector) this.inspector.resize();
  }

  // ---------- 主循环 ----------
  frame(t) {
    const rdt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    const st = this.state;
    const sim = (st === 'playing' || st === 'title') && !this.paused;
    const dt = sim ? rdt : 0;
    this.time += dt;

    if (st === 'playing') {
      this.player.update(dt);
      this.playTime += dt;
    } else if (st === 'title') {
      this.player.yaw = Math.sin(t * 0.00005) * 0.2;
      this.player.pitch = 0.06;
      this.player.apply();
    }
    if (this.autoTime && !FREEZE) this.hour = (this.hour + (dt * 24) / 900) % 24;
    if (this.autoSeason && !FREEZE) this.season = (this.season + dt / 300) % 4;

    const cam = this.camera;
    this.focus.copy(cam.position);
    this.renderer.info.reset();
    this.sky.update(dt, this.hour, this.season, this.weather.state, this.focus, cam);
    this.post.exposure = this.sky.state.exposure;
    const viewH = this.renderer.domElement.height;
    this.weather.update(dt, this.season, this.hour, this.sky, cam, this.player.pos.y, viewH, this.M);
    const on = Math.max(0, Math.min(1, (-this.sky.state.altDeg - 1) / 5));
    this.lanternSys.update(rdt, on, cam, viewH, this.scene.fog.density, this.time);
    this.M.paper.emissiveIntensity = on * 0.28;
    this.M.lanternSilk.emissiveIntensity = on * 2.6;

    const playing = st === 'playing';
    this.relics.update(this.time, this.player, playing);
    const f = this.relics.focus;
    if (f !== this._focus) {
      this._focus = f;
      this.ui.setPrompt(f ? f.entry.name : null);
    }
    if (playing) {
      this.seasonsSeen.add(SEASON_NAMES[Math.floor(this.season) % 4]);
      const p = this.player.pos;
      let here = null;
      for (const pl of WORLD.places) {
        if (p.x >= pl.x0 && p.x <= pl.x1 && p.z >= pl.z0 && p.z <= pl.z1) {
          here = pl;
          break;
        }
      }
      if (here && here !== this.place) {
        this.place = here;
        this.ui.setPlace(here.name, here.sub);
      }
      this.ui.setProgress((WORLD.spawn[1] - p.z) / (WORLD.spawn[1] - WORLD.endZ));
      this.ui.setLockHint(!this.touchMode && !this.input.locked);
      if (!this.ended && p.z < WORLD.endZ) this.finish();
    }

    if (sim) {
      const w = this.weather.state;
      const hh = this.hour;
      this.audio.update(rdt, {
        wind: w.wind,
        rain: w.rain,
        night: this.sky.state.night,
        dawn: Math.max(0, 1 - Math.abs(hh - 6.3) / 2.2),
        w: w.w,
        px: this.player.pos.x,
        py: this.player.pos.y + 1.6,
        pz: this.player.pos.z,
        yaw: this.player.yaw,
      });
    }

    this.post.render(this.scene, cam, this.time);
    this.inspector.render(rdt);
    this.frameCount++;

    // 自动画质：帧率持续偏低时降档
    if (playing && this.qName === 'auto' && !DEBUG) {
      if (this.fpsWarm > 0) this.fpsWarm -= rdt;
      else {
        this.fpsT += rdt;
        this.fpsN++;
        if (this.fpsT >= 2.5) {
          const fps = this.fpsN / this.fpsT;
          this.fpsT = 0;
          this.fpsN = 0;
          if (fps < 27) {
            if (this.autoLevel < 2) {
              this.autoLevel++;
              this.applyQuality(LEVELS[this.autoLevel]);
            } else if (this.scaleMul > 0.55) {
              this.scaleMul *= 0.85;
              this.applyQuality('low');
            }
            this.fpsWarm = 3;
          }
        }
      }
    }

    if (this._wait > 0 && --this._wait === 0 && this._waitRes) {
      const r = this._waitRes;
      this._waitRes = null;
      r();
    }
  }

  // ---------- 调试 / 截图 ----------
  frames(n) {
    return new Promise((res) => {
      this._wait = n;
      this._waitRes = res;
    });
  }

  async shot(s) {
    this.paused = true;
    this.input.unlock();
    this.ui.setLockHint(false);
    this.setState('debug');
    const ld = document.getElementById('loading');
    if (ld) ld.style.display = 'none';
    if (s.pos) {
      const gy = this.col.ground(s.pos[0], s.pos[1], s.y ?? 100);
      this.player.pos.set(s.pos[0], gy, s.pos[1]);
      this.player.eyeY = gy + 1.65;
    }
    if (s.yaw !== undefined) this.player.yaw = s.yaw;
    if (s.pitch !== undefined) this.player.pitch = s.pitch;
    this.player.apply();
    if (s.time !== undefined) this.hour = s.time;
    if (s.season !== undefined) this.season = s.season;
    if (s.snow !== undefined) {
      this.weather.snow = s.snow;
      if (s.snow > 0 && s.season === undefined) this.season = 3;
    }
    if (s.wet !== undefined) this.weather.wet = s.wet;
    if (s.hud !== undefined) this.ui.el.hud.classList.toggle('hidden', !s.hud);
    this.sky.envTimer = 0;
    await this.frames(s.wait || 4);
  }

  info() {
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
      calls: this.renderer.info.render.calls,
      tris: this.renderer.info.render.triangles,
      lanterns: this.lanterns.length,
      boxes: this.col.boxes.length,
      floors: this.col.floors.length,
      relics: this.relics ? this.relics.total : 0,
      state: this.state,
      quality: this.qName,
    };
  }
}

const app = new App();
app.THREE = THREE;
app.WORLD = WORLD;
window.__game = app;
app
  .init()
  .then(() => {
    app.isReady = true;
    document.getElementById('loading').classList.add('hide');
  })
  .catch((e) => {
    console.error(e && e.stack ? e.stack : e);
    setLoad(0, '启动失败：' + (e && e.message ? e.message : e));
  });
