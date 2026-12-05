// 天空、昼夜与主光源
import * as THREE from 'three';

const DEG = Math.PI / 180;
const LAT = 39.9 * DEG; // 北京纬度
const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// 按太阳高度角（度）取关键帧；颜色为 sRGB 十六进制
const KEYS = [
  { a: -18, zen: 0x05070f, hor: 0x0b1120, gnd: 0x050609, sun: 0x000000, sunI: 0, hemS: 0x46588c, hemG: 0x1c2233, hemI: 1.3, fog: 0x10162a, stars: 1, exp: 1.32 },
  { a: -8, zen: 0x0a1128, hor: 0x1d2440, gnd: 0x080a10, sun: 0x000000, sunI: 0, hemS: 0x4a5c90, hemG: 0x1e2436, hemI: 1.25, fog: 0x1c2440, stars: 0.85, exp: 1.28 },
  { a: -3, zen: 0x1a2a52, hor: 0x6a4a52, gnd: 0x14141a, sun: 0xff6a30, sunI: 0, hemS: 0x5a6a98, hemG: 0x2a2832, hemI: 1.0, fog: 0x4a4250, stars: 0.3, exp: 1.18 },
  { a: 0, zen: 0x2c4a80, hor: 0xd08a5a, gnd: 0x2a2424, sun: 0xff7a3a, sunI: 0.35, hemS: 0x6c7ca2, hemG: 0x3b312b, hemI: 0.72, fog: 0x9a7a68, stars: 0.04, exp: 1.05 },
  { a: 4, zen: 0x3f66a0, hor: 0xe8b88a, gnd: 0x4a4038, sun: 0xffa868, sunI: 1.5, hemS: 0x90a2c2, hemG: 0x55473b, hemI: 0.86, fog: 0xc8ac94, stars: 0, exp: 1.0 },
  { a: 12, zen: 0x4a78b4, hor: 0xd8d2c4, gnd: 0x5a5248, sun: 0xffd9b0, sunI: 2.6, hemS: 0xaabad2, hemG: 0x63574b, hemI: 1.0, fog: 0xc8c8c0, stars: 0, exp: 1.0 },
  { a: 30, zen: 0x5586c0, hor: 0xc6d2dc, gnd: 0x625a50, sun: 0xfff0dc, sunI: 3.2, hemS: 0xb6c6da, hemG: 0x6b6155, hemI: 1.1, fog: 0xc2ccd6, stars: 0, exp: 1.0 },
  { a: 60, zen: 0x5a8cc8, hor: 0xc2d0de, gnd: 0x665e54, sun: 0xfff6ea, sunI: 3.5, hemS: 0xbacade, hemG: 0x6f6559, hemI: 1.15, fog: 0xbfcad6, stars: 0, exp: 1.0 },
];
for (const k of KEYS) for (const f of ['zen', 'hor', 'gnd', 'sun', 'hemS', 'hemG', 'fog']) k[f] = new THREE.Color(k[f]);

const MOON_COLOR = new THREE.Color(0x9fb6dc);
const _c = new THREE.Color();

function sampleKeys(alt, out) {
  let i = 0;
  while (i < KEYS.length - 2 && alt > KEYS[i + 1].a) i++;
  const k0 = KEYS[i];
  const k1 = KEYS[i + 1];
  const t = Math.max(0, Math.min(1, (alt - k0.a) / (k1.a - k0.a)));
  for (const f of ['zen', 'hor', 'gnd', 'sun', 'hemS', 'hemG', 'fog']) out[f].copy(k0[f]).lerp(k1[f], t);
  for (const f of ['sunI', 'hemI', 'stars', 'exp']) out[f] = k0[f] + (k1[f] - k0[f]) * t;
  return out;
}

// 太阳高度角与方位角（弧度）。hour: 0..24 太阳时，decl: 赤纬（度）
export function sunAngles(hour, decl) {
  const H = (hour - 12) * 15 * DEG;
  const d = decl * DEG;
  const sinAlt = Math.sin(LAT) * Math.sin(d) + Math.cos(LAT) * Math.cos(d) * Math.cos(H);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const east = -Math.sin(H) * Math.cos(d);
  const north = Math.sin(d) * Math.cos(LAT) - Math.cos(d) * Math.sin(LAT) * Math.cos(H);
  const az = Math.atan2(east, north); // 以正北为 0，向东为正
  return { alt, az };
}

// 季节（0 春 1 夏 2 秋 3 冬，连续）→ 太阳赤纬
export function declination(season) {
  const v = [10, 23.44, -8, -23.44, 10];
  const s = ((season % 4) + 4) % 4;
  const i = Math.floor(s);
  const t = s - i;
  return v[i] + (v[i + 1] - v[i]) * t;
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
	vDir = position;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunCol;
uniform vec3 uMoonCol;
uniform float uSunVis;
uniform float uMoonVis;
uniform float uStars;
uniform float uCloud;
uniform float uOvercast;
uniform float uTime;
varying vec3 vDir;

float hash13( vec3 p3 ) {
	p3 = fract( p3 * 0.1031 );
	p3 += dot( p3, p3.zyx + 31.32 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
float hash12( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
float vnoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( hash12( i ), hash12( i + vec2( 1.0, 0.0 ) ), f.x ),
		mix( hash12( i + vec2( 0.0, 1.0 ) ), hash12( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
float fbm( vec2 p ) {
	float a = 0.5;
	float s = 0.0;
	for ( int i = 0; i < 5; i ++ ) {
		s += a * vnoise( p );
		p = p * 2.03 + vec2( 17.3, 9.1 );
		a *= 0.5;
	}
	return s;
}

void main() {
	vec3 d = normalize( vDir );
	float h = d.y;
	float t = pow( clamp( h, 0.0, 1.0 ), 0.5 );
	vec3 col = mix( uHorizon, uZenith, t );

	float sd = max( dot( d, uSunDir ), 0.0 );
	col += uSunCol * ( pow( sd, 5.0 ) * 0.10 + pow( sd, 48.0 ) * 0.30 ) * uSunVis * ( 1.0 - 0.6 * t );
	col += uSunCol * smoothstep( 0.99962, 0.99985, sd ) * 8.0 * uSunVis;

	float md = max( dot( d, uMoonDir ), 0.0 );
	col += uMoonCol * ( smoothstep( 0.99955, 0.99975, md ) * 2.2 + pow( md, 400.0 ) * 0.25 + pow( md, 30.0 ) * 0.04 ) * uMoonVis;

	if ( uStars > 0.001 && h > -0.05 ) {
		vec3 p = d * 190.0;
		vec3 ip = floor( p );
		vec3 fp = fract( p ) - 0.5;
		float r = hash13( ip );
		float star = step( 0.9962, r ) * smoothstep( 0.42, 0.05, length( fp ) );
		float tw = 0.7 + 0.3 * sin( uTime * ( 1.5 + r * 40.0 ) + r * 100.0 );
		col += vec3( 0.85, 0.9, 1.0 ) * star * tw * uStars * ( 0.5 + 2.0 * fract( r * 77.0 ) ) * smoothstep( -0.05, 0.25, h );
	}

	if ( h > 0.0 ) {
		vec2 uv = d.xz / ( h + 0.18 ) * 0.55 + vec2( uTime * 0.0035, uTime * 0.0012 );
		float n = fbm( uv * 1.3 );
		float c = smoothstep( 1.0 - uCloud, 1.0 - uCloud + 0.4, n + 0.08 * fbm( uv * 5.0 ) );
		vec3 ccol = mix( uHorizon, uZenith, 0.35 ) * 1.15 + uSunCol * 0.12 * uSunVis * pow( sd, 3.0 );
		col = mix( col, ccol, c * smoothstep( 0.0, 0.22, h ) * 0.8 );
	}

	vec3 grey = mix( uHorizon, uZenith, 0.5 ) * 0.9;
	col = mix( col, grey, uOvercast * 0.75 );
	col = mix( col, uGround, smoothstep( 0.0, -0.12, h ) );
	gl_FragColor = vec4( col, 1.0 );
}
`;

export class Sky {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.moonDir = new THREE.Vector3(0, -1, 0);
    this.lightDir = new THREE.Vector3(0, 1, 0);
    this.k = { zen: new THREE.Color(), hor: new THREE.Color(), gnd: new THREE.Color(), sun: new THREE.Color(), hemS: new THREE.Color(), hemG: new THREE.Color(), fog: new THREE.Color() };
    this.state = {
      altDeg: 30,
      moonAltDeg: -30,
      night: 0, // 0 白天 .. 1 深夜
      sunVis: 1,
      exposure: 1,
      sunI: 1,
      lightColor: new THREE.Color(),
      fogColor: new THREE.Color(),
    };

    this.uniforms = {
      uZenith: { value: this.k.zen },
      uHorizon: { value: this.k.hor },
      uGround: { value: this.k.gnd },
      uSunDir: { value: this.sunDir },
      uMoonDir: { value: this.moonDir },
      uSunCol: { value: this.k.sun },
      uMoonCol: { value: MOON_COLOR },
      uSunVis: { value: 1 },
      uMoonVis: { value: 0 },
      uStars: { value: 0 },
      uCloud: { value: 0.42 },
      uOvercast: { value: 0 },
      uTime: { value: 0 },
    };
    const geo = new THREE.SphereGeometry(1, 48, 24);
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(geo, this.material);
    this.dome.scale.setScalar(1500);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -100;
    this.dome.matrixAutoUpdate = true;
    scene.add(this.dome);

    // 环境反射用的独立小场景（只有天空）
    this.envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(geo, this.material);
    envDome.scale.setScalar(100);
    envDome.frustumCulled = false;
    this.envScene.add(envDome);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    this.envTimer = 0;
    this.envAge = 1e9;

    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    scene.add(this.hemi);

    this.shadowRange = 60;
    this.shadowTexel = 0.03;
    this.configureShadow(4096, 60);

    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._focus = new THREE.Vector3();
  }

  configureShadow(mapSize, range) {
    const s = this.sun.shadow;
    s.mapSize.set(mapSize, mapSize);
    s.camera.left = -range;
    s.camera.right = range;
    s.camera.top = range;
    s.camera.bottom = -range;
    s.camera.near = 20;
    s.camera.far = 620;
    s.camera.updateProjectionMatrix();
    s.bias = -0.00035;
    s.normalBias = 0.05;
    s.radius = 2.2;
    this.shadowRange = range;
    this.shadowTexel = (2 * range) / mapSize;
    if (s.map) {
      s.map.dispose();
      s.map = null;
    }
  }

  // hour: 0..24；season: 0..4；wx: { overcast, fog, cloud }；focus: 阴影跟随点（玩家位置）
  update(dt, hour, season, wx, focus, camera) {
    const st = this.state;
    const decl = declination(season);
    const sa = sunAngles(hour, decl);
    const ma = sunAngles(hour + 12.4, -decl);
    st.altDeg = sa.alt / DEG;
    st.moonAltDeg = ma.alt / DEG;
    this.sunDir.set(Math.sin(sa.az) * Math.cos(sa.alt), Math.sin(sa.alt), -Math.cos(sa.az) * Math.cos(sa.alt));
    this.moonDir.set(Math.sin(ma.az) * Math.cos(ma.alt), Math.sin(ma.alt), -Math.cos(ma.az) * Math.cos(ma.alt));

    const k = sampleKeys(st.altDeg, this.k);
    const overcast = wx.overcast || 0;
    st.night = smooth(-2, -10, st.altDeg);
    st.sunVis = smooth(-1.5, 1.5, st.altDeg);

    // 主光：白天是太阳，夜里换成月光（在两者强度都接近 0 时切换）
    const sunI = k.sunI * (1 - 0.8 * overcast);
    // 夜间即使月亮尚未升起或已落下，也保留一点方向性的冷光，避免暗部死黑
    const moonI = 0.8 * (0.3 + 0.7 * smooth(0, 8, st.moonAltDeg)) * smooth(-3, -9, st.altDeg) * (1 - 0.6 * overcast);
    if (sunI >= moonI) {
      this.lightDir.copy(this.sunDir);
      this.sun.color.copy(k.sun);
      this.sun.intensity = sunI;
    } else {
      this.lightDir.copy(this.moonDir);
      this.sun.color.copy(MOON_COLOR);
      this.sun.intensity = moonI;
    }
    st.lightColor.copy(this.sun.color);
    st.sunI = this.sun.intensity;

    this.hemi.color.copy(k.hemS);
    this.hemi.groundColor.copy(k.hemG);
    this.hemi.intensity = k.hemI * (1 + 0.25 * overcast);
    if (overcast > 0) {
      // 阴天：环境光去饱和
      const l = (this.hemi.color.r + this.hemi.color.g + this.hemi.color.b) / 3;
      this.hemi.color.lerp(_c.setRGB(l, l, l * 1.03), overcast * 0.6);
    }

    // 阴影相机跟随玩家，并按阴影贴图的纹素对齐，避免移动时闪烁
    const dir = this.lightDir;
    const right = this._right;
    const up = this._up;
    if (Math.abs(dir.y) > 0.98) right.set(1, 0, 0);
    else right.set(0, 1, 0).cross(dir).normalize();
    up.crossVectors(dir, right).normalize();
    const texel = this.shadowTexel;
    const fx = Math.round(focus.dot(right) / texel) * texel;
    const fy = Math.round(focus.dot(up) / texel) * texel;
    const fz = focus.dot(dir);
    this._focus.set(0, 0, 0).addScaledVector(right, fx).addScaledVector(up, fy).addScaledVector(dir, fz);
    this.sun.target.position.copy(this._focus);
    this.sun.position.copy(this._focus).addScaledVector(dir, 300);

    // 雾与曝光
    st.fogColor.copy(k.fog);
    if (overcast > 0) {
      const l = (st.fogColor.r + st.fogColor.g + st.fogColor.b) / 3;
      st.fogColor.lerp(_c.setRGB(l * 0.96, l * 0.98, l), overcast * 0.7);
    }
    if (this.scene.fog) {
      this.scene.fog.color.copy(st.fogColor);
      this.scene.fog.density = wx.fog || 0.003;
    }
    st.exposure = k.exp;

    const u = this.uniforms;
    u.uSunVis.value = st.sunVis * (1 - 0.85 * overcast);
    u.uMoonVis.value = smooth(-2, -8, st.altDeg) * smooth(-1, 3, st.moonAltDeg) * (1 - 0.8 * overcast);
    u.uStars.value = k.stars * (1 - overcast);
    u.uCloud.value = wx.cloud !== undefined ? wx.cloud : 0.42;
    u.uOvercast.value = overcast;
    u.uTime.value += dt;

    this.dome.position.copy(camera.position);
    this.scene.environmentIntensity = 1.0 - 0.6 * st.night;

    // 环境反射贴图：限频更新
    this.envAge += dt;
    this.envTimer -= dt;
    if (this.envTimer <= 0) {
      this.updateEnv();
      this.envTimer = 1.2;
    }
  }

  updateEnv() {
    const rt = this.pmrem.fromScene(this.envScene, 0, 1, 500);
    this.scene.environment = rt.texture;
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt;
    this.envAge = 0;
  }
}
