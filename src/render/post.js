// 后期：把场景渲染到多重采样的 HDR 目标，再做色调映射、调色、暗角、胶片颗粒
import * as THREE from 'three';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

const FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uTime;
uniform float uVignette;
uniform float uGrain;
uniform float uSaturation;
uniform float uContrast;
uniform vec3 uLift;
uniform vec3 uGain;
uniform float uFade;
uniform vec3 uFadeColor;
#include <tonemapping_pars_fragment>
varying vec2 vUv;

float hash12( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}

void main() {
	vec3 c = texture2D( tDiffuse, vUv ).rgb;
	c = ACESFilmicToneMapping( c );
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( vec3( l ), c, uSaturation );
	c = ( c - 0.5 ) * uContrast + 0.5;
	c = c * uGain + uLift * ( 1.0 - c );
	// 暗角
	vec2 q = ( vUv - 0.5 ) * vec2( 1.0, 0.86 );
	float v = smoothstep( 0.86, 0.30, length( q ) );
	c *= mix( 1.0 - uVignette, 1.0, v );
	c = max( c, vec3( 0.0 ) );
	vec3 o = linearToOutputTexel( vec4( c, 1.0 ) ).rgb;
	// 胶片颗粒（同时起到抖动作用，消除天空色带）
	float g = hash12( gl_FragCoord.xy + fract( uTime * 7.31 ) * 913.0 ) - 0.5;
	o += g * uGrain * ( 0.6 + 0.4 * ( 1.0 - l ) );
	o = mix( o, uFadeColor, uFade );
	gl_FragColor = vec4( o, 1.0 );
}
`;

export class PostFX {
  constructor(renderer, samples = 4) {
    this.renderer = renderer;
    this.samples = samples;
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.rt.texture },
        toneMappingExposure: { value: 1 },
        uTime: { value: 0 },
        uVignette: { value: 0.3 },
        uGrain: { value: 0.028 },
        uSaturation: { value: 0.9 },
        uContrast: { value: 1.04 },
        uLift: { value: new THREE.Vector3(0.012, 0.016, 0.026) },
        uGain: { value: new THREE.Vector3(1.02, 1.0, 0.975) },
        uFade: { value: 0 },
        uFadeColor: { value: new THREE.Vector3(0.02, 0.02, 0.025) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  setSize(w, h) {
    this.rt.setSize(Math.max(2, Math.floor(w)), Math.max(2, Math.floor(h)));
  }

  // 运行时切换多重采样数
  setSamples(n) {
    if (n === this.samples) return;
    this.samples = n;
    this.rt.dispose();
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: n, depthBuffer: true, stencilBuffer: false });
    this.material.uniforms.tDiffuse.value = this.rt.texture;
  }

  get exposure() {
    return this.material.uniforms.toneMappingExposure.value;
  }
  set exposure(v) {
    this.material.uniforms.toneMappingExposure.value = v;
  }

  render(scene, camera, time) {
    const r = this.renderer;
    this.material.uniforms.uTime.value = time;
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
  }

  dispose() {
    this.rt.dispose();
    this.material.dispose();
  }
}
