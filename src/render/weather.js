// 四季与天气：落花、微雨、落叶、飞雪、浮尘；积雪与湿润；树叶随季节变色
import * as THREE from 'three';
import { weatherUniforms } from './patch.js';
import { roofUniforms, ROOFMAP } from '../world/roofmap.js';

export const SEASON_NAMES = ['春', '夏', '秋', '冬'];

const VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uBox;
uniform float uFall;
uniform float uSway;
uniform vec2 uWind;
uniform float uSize;
uniform float uScale;
uniform float uGround;
uniform float uOpacity;
uniform float uFog;
uniform float uRoofOn;
uniform sampler2D uRoofMap;
uniform vec2 uRoofO;
uniform vec2 uRoofS;
varying float vAlpha;
varying float vRot;
varying float vTone;
varying float vFog;
void main() {
	vec3 p = position * uBox;
	float sp = 0.7 + 0.6 * aSeed.x;
	p.y -= uTime * uFall * sp;
	p.x += sin( uTime * ( 0.5 + aSeed.y ) + aSeed.z * 6.283 ) * uSway + uTime * uWind.x * ( 0.6 + 0.8 * aSeed.w );
	p.z += cos( uTime * ( 0.4 + aSeed.w ) + aSeed.x * 6.283 ) * uSway + uTime * uWind.y * ( 0.6 + 0.8 * aSeed.y );
	vec3 rel = mod( p - uCam + uBox * 0.5, uBox ) - uBox * 0.5;
	vec3 w = uCam + rel;
	vec4 mv = viewMatrix * vec4( w, 1.0 );
	gl_Position = projectionMatrix * mv;
	float d = max( - mv.z, 0.05 );
	gl_PointSize = clamp( uSize * ( 0.7 + 0.6 * aSeed.z ) * uScale / d, 1.0, 96.0 );
	vec3 e = abs( rel ) / ( uBox * 0.5 );
	float edge = 1.0 - smoothstep( 0.8, 1.0, max( e.x, max( e.y, e.z ) ) );
	// 屋檐之下不落雨雪（浮尘不受影响）
	float roofH = texture2D( uRoofMap, ( w.xz - uRoofO ) * uRoofS ).r * ${ROOFMAP.max.toFixed(2)};
	float open = mix( 1.0, step( roofH, w.y ), uRoofOn );
	vAlpha = uOpacity * edge * smoothstep( 0.25, 1.2, d ) * step( uGround - 0.05, w.y ) * open;
	vRot = uTime * ( 1.0 + 2.0 * aSeed.x ) + aSeed.y * 6.283;
	vTone = aSeed.w;
	vFog = 1.0 - exp( - uFog * uFog * d * d );
}
`;

const FRAG = /* glsl */ `
uniform int uKind;
uniform vec3 uColor;
uniform vec3 uColor2;
uniform vec3 uLight;
varying float vAlpha;
varying float vRot;
varying float vTone;
varying float vFog;
void main() {
	vec2 uv = gl_PointCoord - 0.5;
	float a;
	if ( uKind == 0 ) {
		// 雪：柔边圆点
		a = smoothstep( 0.5, 0.1, length( uv ) );
	} else if ( uKind == 1 ) {
		// 花瓣：旋转的椭圆
		float c = cos( vRot );
		float s = sin( vRot );
		vec2 q = vec2( c * uv.x - s * uv.y, s * uv.x + c * uv.y );
		a = smoothstep( 0.5, 0.42, length( q * vec2( 1.0, 1.8 ) ) );
	} else if ( uKind == 2 ) {
		// 落叶：尖头椭圆 + 叶脉
		float c = cos( vRot );
		float s = sin( vRot );
		vec2 q = vec2( c * uv.x - s * uv.y, s * uv.x + c * uv.y );
		float r = length( q * vec2( 1.0, 2.1 ) );
		a = smoothstep( 0.5, 0.44, r );
		a *= 1.0 - 0.35 * smoothstep( 0.03, 0.0, abs( q.x ) );
	} else if ( uKind == 3 ) {
		// 雨丝
		a = smoothstep( 0.05, 0.0, abs( uv.x ) ) * smoothstep( 0.5, 0.15, abs( uv.y ) );
	} else {
		// 浮尘
		a = smoothstep( 0.5, 0.0, length( uv ) );
	}
	if ( a * vAlpha < 0.004 ) discard;
	vec3 col = mix( uColor, uColor2, vTone ) * uLight;
	gl_FragColor = vec4( col, a * vAlpha * ( 1.0 - vFog ) );
}
`;

function particles(count, kind, o) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < pos.length; i++) pos[i] = Math.random();
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uKind: { value: kind },
      uTime: { value: Math.random() * 100 },
      uCam: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(o.box[0], o.box[1], o.box[2]) },
      uFall: { value: o.fall },
      uSway: { value: o.sway },
      uWind: { value: new THREE.Vector2() },
      uSize: { value: o.size },
      uScale: { value: 600 },
      uColor: { value: new THREE.Color(o.color) },
      uColor2: { value: new THREE.Color(o.color2 ?? o.color) },
      uLight: { value: new THREE.Color(1, 1, 1) },
      uOpacity: { value: 0 },
      uGround: { value: 0 },
      uFog: { value: 0.002 },
      uRoofOn: { value: kind === 4 ? 0 : 1 },
      uRoofMap: roofUniforms.uRoofMap,
      uRoofO: roofUniforms.uRoofO,
      uRoofS: roofUniforms.uRoofS,
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  pts.visible = false;
  return pts;
}

const C = (r, g, b) => new THREE.Color(r, g, b);
// 各季节叶色：[春, 夏, 秋, 冬]
const LEAF = {
  leafCypress: [C(0.3, 0.44, 0.26), C(0.24, 0.37, 0.22), C(0.27, 0.37, 0.22), C(0.22, 0.31, 0.2)],
  leafGinkgo: [C(0.56, 0.74, 0.32), C(0.36, 0.56, 0.24), C(0.98, 0.74, 0.12), C(0.9, 0.7, 0.2)],
  leafBlossom: [C(1, 1, 1), C(0.44, 0.62, 0.3), C(0.86, 0.54, 0.2), C(0.8, 0.5, 0.2)],
  leafMagnolia: [C(1, 1, 1), C(0.4, 0.58, 0.28), C(0.82, 0.66, 0.26), C(0.8, 0.6, 0.25)],
  leafMaple: [C(0.6, 0.76, 0.36), C(0.3, 0.5, 0.22), C(0.88, 0.24, 0.1), C(0.8, 0.3, 0.15)],
};
const DECIDUOUS = ['leafGinkgo', 'leafBlossom', 'leafMagnolia', 'leafMaple'];

export class Weather {
  constructor(scene, density = 1) {
    const n = (k) => Math.round(k * density);
    this.sys = {
      petal: particles(n(700), 1, { box: [26, 14, 26], fall: 0.55, sway: 0.9, size: 0.05, color: 0xfbe4ea, color2: 0xf6c4d2 }),
      rain: particles(n(2600), 3, { box: [22, 14, 22], fall: 9.5, sway: 0.05, size: 0.5, color: 0xaebccc, color2: 0xc4d0dc }),
      leaf: particles(n(480), 2, { box: [26, 14, 26], fall: 0.75, sway: 1.1, size: 0.09, color: 0xd98a1e, color2: 0xb84a1c }),
      snow: particles(n(2600), 0, { box: [24, 14, 24], fall: 0.9, sway: 0.5, size: 0.045, color: 0xffffff, color2: 0xe8eef6 }),
      dust: particles(n(170), 4, { box: [11, 5, 11], fall: -0.012, sway: 0.25, size: 0.014, color: 0xfff2d8, color2: 0xe8e0cc }),
    };
    for (const k in this.sys) scene.add(this.sys[k]);
    this.snow = 0;
    this.wet = 0;
    this.time = 0;
    this.state = { rain: 0, petals: 0, leaves: 0, snowing: 0, overcast: 0, fog: 0.0022, cloud: 0.42, wind: 0.3, w: [1, 0, 0, 0] };
    this._c = new THREE.Color();
  }

  // season: 0..4 连续；hour: 0..24；M: 材质库；groundY: 玩家脚底高度
  update(dt, season, hour, sky, camera, groundY, viewH, M) {
    this.time += dt;
    const st = this.state;
    const w = st.w;
    for (let i = 0; i < 4; i++) {
      const x = Math.abs(season - i) % 4;
      w[i] = Math.max(0, 1 - Math.min(x, 4 - x));
    }
    const rain = w[1] * (0.6 + 0.4 * Math.sin(this.time * 0.07));
    st.rain = rain;
    st.petals = w[0];
    st.leaves = w[2];
    st.snowing = w[3];
    st.overcast = Math.min(1, w[1] * 0.7 + w[3] * 0.5 + w[0] * 0.08);
    const dawn = Math.max(0, 1 - Math.abs(hour - 6.3) / 2.2);
    st.fog = 0.0021 + 0.0011 * st.overcast + 0.0012 * dawn + 0.0004 * w[3];
    st.cloud = 0.4 + 0.42 * st.overcast;
    st.wind = 0.3 + 0.5 * rain + 0.25 * w[3] + 0.2 * w[2];

    // 积雪（缓慢累积/消融）与湿润
    const snowTarget = w[3];
    this.snow += (snowTarget - this.snow) * Math.min(1, dt / (snowTarget > this.snow ? 22 : 12));
    const wetTarget = w[1] * (0.35 + 0.65 * rain);
    this.wet += (wetTarget - this.wet) * Math.min(1, dt / (wetTarget > this.wet ? 6 : 14));
    weatherUniforms.uSnow.value = this.snow;
    weatherUniforms.uWet.value = this.wet;

    // 光照：粒子按环境亮度着色
    const k = sky.state;
    this._c.copy(sky.hemi.color).multiplyScalar(sky.hemi.intensity * 0.55);
    this._c.r += k.lightColor.r * k.sunI * 0.22;
    this._c.g += k.lightColor.g * k.sunI * 0.22;
    this._c.b += k.lightColor.b * k.sunI * 0.22;
    const scale = viewH / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const set = (sys, opacity, wx, wz) => {
      const u = sys.material.uniforms;
      sys.visible = opacity > 0.01;
      if (!sys.visible) return;
      u.uOpacity.value = opacity;
      u.uCam.value.copy(camera.position);
      u.uScale.value = scale;
      u.uGround.value = groundY;
      u.uFog.value = st.fog;
      u.uLight.value.copy(this._c);
      u.uWind.value.set(wx, wz);
      u.uTime.value += dt;
    };
    const wind = st.wind;
    set(this.sys.petal, w[0] * 0.95, 0.9 * wind, 0.35 * wind);
    set(this.sys.rain, rain * 0.5, 1.6 * wind, 0.6 * wind);
    set(this.sys.leaf, w[2] * 0.95, 1.0 * wind, 0.4 * wind);
    set(this.sys.snow, w[3] * 0.95, 0.7 * wind, 0.3 * wind);
    set(this.sys.dust, (1 - st.overcast) * (0.25 + 0.3 * (1 - k.night)) * 0.6, 0.02, 0.01);

    // 树叶颜色
    for (const key in LEAF) {
      const m = M[key];
      if (!m) continue;
      const c = LEAF[key];
      m.color.copy(c[0]).multiplyScalar(w[0]).add(this._tmp(c[1], w[1])).add(this._tmp(c[2], w[2])).add(this._tmp(c[3], w[3]));
      if (DECIDUOUS.includes(key)) m.visible = w[3] < 0.55;
    }
  }

  _tmp(c, k) {
    return this._t.set(c.r * k, c.g * k, c.b * k);
  }
}
Weather.prototype._t = new THREE.Color();
