// 宫灯：光晕精灵 + 就近分配的点光源池
import * as THREE from 'three';
import { glowTexture } from './proctex.js';

export class LanternSystem {
  constructor(scene, list, count = 6) {
    this.list = list;
    const n = list.length;
    const pos = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const phase = new Float32Array(n);
    list.forEach((l, i) => {
      pos.set([l.x, l.y, l.z], i * 3);
      size[i] = 2.0 * l.s;
      phase[i] = (i * 2.399) % 6.283;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: glowTexture(128, 2.0) },
        uOn: { value: 0 },
        uTime: { value: 0 },
        uScale: { value: 600 },
        uColor: { value: new THREE.Color(1.0, 0.6, 0.28) },
        uFog: { value: 0.002 },
      },
      vertexShader: /* glsl */ `
attribute float aSize;
attribute float aPhase;
uniform float uScale;
uniform float uTime;
uniform float uFog;
varying float vK;
void main() {
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mv;
	float d = max( - mv.z, 0.1 );
	gl_PointSize = min( aSize * uScale / d, 420.0 );
	float flick = 0.9 + 0.1 * sin( uTime * 7.0 + aPhase * 5.0 ) * sin( uTime * 2.3 + aPhase );
	vK = flick * exp( - uFog * uFog * d * d * 1.5 ) * smoothstep( 0.3, 1.6, d );
}
`,
      fragmentShader: /* glsl */ `
uniform sampler2D uMap;
uniform float uOn;
uniform vec3 uColor;
varying float vK;
void main() {
	float a = texture2D( uMap, gl_PointCoord ).a;
	gl_FragColor = vec4( uColor * a * uOn * vK * 0.85, 1.0 );
}
`,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);

    this.lights = [];
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight(0xffa25a, 0, 17, 2);
      scene.add(light);
      this.lights.push({ light, idx: -1, fade: 0 });
    }
    this.timer = 0;
    this.on = 0;
  }

  // on: 0..1 亮灯程度；viewH: 绘制缓冲高度
  update(dt, on, camera, viewH, fogDensity, time) {
    this.on = on;
    const u = this.mat.uniforms;
    u.uOn.value = on;
    u.uTime.value = time;
    u.uFog.value = fogDensity;
    u.uScale.value = viewH / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.points.visible = on > 0.01;

    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.25;
      const cp = camera.position;
      const near = [];
      for (let i = 0; i < this.list.length; i++) {
        const l = this.list[i];
        const d2 = (l.x - cp.x) ** 2 + (l.y - cp.y) ** 2 + (l.z - cp.z) ** 2;
        if (d2 < 34 * 34) near.push([d2, i]);
      }
      near.sort((a, b) => a[0] - b[0]);
      const want = near.slice(0, this.lights.length).map((q) => q[1]);
      const used = new Set();
      for (const s of this.lights) {
        if (s.idx >= 0 && want.includes(s.idx)) used.add(s.idx);
        else s.idx = -1;
      }
      for (const idx of want) {
        if (used.has(idx)) continue;
        const s = this.lights.find((q) => q.idx < 0);
        if (!s) break;
        s.idx = idx;
        s.fade = 0;
        const l = this.list[idx];
        s.light.position.set(l.x, l.y - 0.1, l.z);
      }
    }
    for (let i = 0; i < this.lights.length; i++) {
      const s = this.lights[i];
      if (s.idx < 0) {
        s.light.intensity = 0;
        continue;
      }
      s.fade = Math.min(1, s.fade + dt * 2.5);
      const ph = s.idx * 2.399;
      s.light.intensity = 26 * on * s.fade * (0.92 + 0.08 * Math.sin(time * 6 + ph * 3) * Math.sin(time * 1.7 + ph));
    }
  }
}
