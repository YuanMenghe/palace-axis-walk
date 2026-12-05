// 材质着色器补丁：世界坐标、天气（积雪/湿润）、地面（世界 UV、裂纹、磨损）
import * as THREE from 'three';
import { roofUniforms, ROOFMAP } from '../world/roofmap.js';

export const weatherUniforms = {
  uSnow: { value: 0 },
  uWet: { value: 0 },
  uNoiseTex: { value: null },
};

export const groundUniforms = {
  uCrackTex: { value: null },
  uTile: { value: 2.4 },
  uCrackScale: { value: 13 },
  uWear: { value: 1 },
};

export function ins(src, anchor, code, where = 'after') {
  if (!src.includes(anchor)) {
    console.warn('着色器补丁锚点未找到：', anchor);
    return src;
  }
  if (where === 'replace') return src.replace(anchor, code);
  return src.replace(anchor, where === 'before' ? code + '\n' + anchor : anchor + '\n' + code);
}

// 可叠加的 onBeforeCompile 补丁
export function addPatch(mat, name, fn) {
  if (!mat.userData.patches) mat.userData.patches = [];
  mat.userData.patches.push({ name, fn });
  mat.onBeforeCompile = (shader, renderer) => {
    for (const p of mat.userData.patches) p.fn(shader, renderer);
  };
  mat.customProgramCacheKey = () => mat.userData.patches.map((p) => p.name).join('+');
  mat.needsUpdate = true;
  return mat;
}

const WPOS_VERT = /* glsl */ `
{
	vec4 wpos4 = vec4( transformed, 1.0 );
	#ifdef USE_INSTANCING
		wpos4 = instanceMatrix * wpos4;
	#endif
	vWPos = ( modelMatrix * wpos4 ).xyz;
}
`;

export function worldPosPatch(shader) {
  shader.vertexShader = ins(shader.vertexShader, '#include <common>', 'varying vec3 vWPos;');
  shader.vertexShader = ins(shader.vertexShader, '#include <project_vertex>', WPOS_VERT);
  shader.fragmentShader = ins(shader.fragmentShader, '#include <common>', 'varying vec3 vWPos;');
}

// 噪声贴图 uniform（地面与天气补丁共用，需先于它们添加）
export function noisePatch(shader) {
  shader.uniforms.uNoiseTex = weatherUniforms.uNoiseTex;
  shader.fragmentShader = ins(shader.fragmentShader, '#include <common>', 'uniform sampler2D uNoiseTex;');
}

// 积雪与湿润：按世界法线朝上的程度与噪声混合
export function weatherPatch({ snow = 1, wet = 1 } = {}) {
  const name = 'weather' + snow + '_' + wet;
  const fn = (shader) => {
    shader.uniforms.uSnow = weatherUniforms.uSnow;
    shader.uniforms.uWet = weatherUniforms.uWet;
    shader.uniforms.uNoiseTex = weatherUniforms.uNoiseTex;
    shader.uniforms.uRoofMap = roofUniforms.uRoofMap;
    shader.uniforms.uRoofO = roofUniforms.uRoofO;
    shader.uniforms.uRoofS = roofUniforms.uRoofS;
    shader.fragmentShader = ins(
      shader.fragmentShader,
      '#include <common>',
      'uniform float uSnow;\nuniform float uWet;\nuniform sampler2D uRoofMap;\nuniform vec2 uRoofO;\nuniform vec2 uRoofS;'
    );
    shader.fragmentShader = ins(
      shader.fragmentShader,
      '#include <normal_fragment_maps>',
      /* glsl */ `
{
	vec3 wN = inverseTransformDirection( normal, viewMatrix );
	float wzA = texture2D( uNoiseTex, vWPos.xz * 0.09 ).r;
	float wzB = texture2D( uNoiseTex, vWPos.xz * 0.83 + vWPos.y * 0.31 ).g;
	float wUp = smoothstep( 0.22, 0.72, wN.y );
	// 屋檐之下（殿内、廊下、券洞内）不积雪、不湿
	float roofH = texture2D( uRoofMap, ( vWPos.xz - uRoofO ) * uRoofS ).r * ${ROOFMAP.max.toFixed(2)};
	float under = step( vWPos.y + 0.8, roofH );
	float snowAmt = ${snow.toFixed(2)} * uSnow * wUp * smoothstep( 0.12, 0.62, uSnow * 1.3 + ( wzA - 0.5 ) * 0.75 + ( wzB - 0.5 ) * 0.28 ) * ( 1.0 - under );
	float wetAmt = ${wet.toFixed(2)} * uWet * mix( 0.4, 1.0, wUp ) * ( 0.72 + 0.28 * wzA ) * ( 1.0 - under );
	diffuseColor.rgb *= mix( 1.0, 0.6, wetAmt );
	roughnessFactor = mix( roughnessFactor, min( roughnessFactor, 0.14 ), wetAmt * 0.85 );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.89, 0.93 ), snowAmt );
	roughnessFactor = mix( roughnessFactor, 0.86, snowAmt );
	metalnessFactor *= 1.0 - snowAmt;
}
`
    );
  };
  return { name, fn };
}

// 地面：世界坐标 UV、宏观色差、裂纹、中轴磨损带
export function groundPatch({ cracks = 1, wear = 1 } = {}) {
  const name = 'ground' + cracks + '_' + wear;
  const fn = (shader) => {
    shader.uniforms.uCrackTex = groundUniforms.uCrackTex;
    shader.uniforms.uTile = groundUniforms.uTile;
    shader.uniforms.uCrackScale = groundUniforms.uCrackScale;
    shader.uniforms.uWear = groundUniforms.uWear;
    shader.uniforms.uNoiseTex = weatherUniforms.uNoiseTex;
    shader.vertexShader = ins(shader.vertexShader, '#include <common>', 'uniform float uTile;');
    shader.vertexShader = ins(
      shader.vertexShader,
      '#include <uv_vertex>',
      /* glsl */ `
{
	vec2 gW = ( modelMatrix * vec4( position, 1.0 ) ).xz;
	vMapUv = gW / uTile;
	vNormalMapUv = gW / uTile;
	vAoMapUv = gW / uTile;
	vRoughnessMapUv = gW / uTile;
	vMetalnessMapUv = gW / uTile;
}
`,
      'replace'
    );
    shader.fragmentShader = ins(
      shader.fragmentShader,
      '#include <common>',
      'uniform sampler2D uCrackTex;\nuniform float uCrackScale;\nuniform float uWear;'
    );
    shader.fragmentShader = ins(
      shader.fragmentShader,
      '#include <normal_fragment_maps>',
      /* glsl */ `
{
	float gN1 = texture2D( uNoiseTex, vWPos.xz * 0.011 ).r;
	float gN2 = texture2D( uNoiseTex, vWPos.xz * 0.063 ).g;
	diffuseColor.rgb *= 1.0 + ( gN1 - 0.5 ) * 0.34 + ( gN2 - 0.5 ) * 0.2;
	// 裂纹：R=裂缝深度，G/B=法线扰动
	vec4 ck = texture2D( uCrackTex, vWPos.xz / uCrackScale + vec2( gN1 * 0.07, gN2 * 0.05 ) );
	float crackAmt = ${cracks.toFixed(2)} * ck.r * smoothstep( 0.56, 0.80, gN2 * 0.62 + gN1 * 0.55 );
	diffuseColor.rgb *= mix( 1.0, 0.45, crackAmt );
	roughnessFactor = mix( roughnessFactor, 0.96, crackAmt );
	normal = normalize( normal + ( viewMatrix * vec4( ( ck.g - 0.5 ) * 2.0, 0.0, ( ck.b - 0.5 ) * 2.0, 0.0 ) ).xyz * crackAmt * 0.9 );
	// 中轴磨损：被脚步磨得略浅、略光
	float wearAmt = ${wear.toFixed(2)} * uWear * smoothstep( 9.0, 2.0, abs( vWPos.x ) ) * ( 0.55 + 0.45 * gN2 );
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.16 + 0.012, wearAmt );
	roughnessFactor *= mix( 1.0, 0.72, wearAmt );
}
`
    );
  };
  return { name, fn };
}

// 内金水河开槽：地面在河道范围内不绘制
export const riverUniforms = {
  uRiver: { value: new THREE.Vector3(-56, 3.5, 5.5) },
  uRiverX: { value: 45 },
};

export function riverPatch(shader) {
  shader.uniforms.uRiver = riverUniforms.uRiver;
  shader.uniforms.uRiverX = riverUniforms.uRiverX;
  shader.fragmentShader = ins(shader.fragmentShader, '#include <common>', 'uniform vec3 uRiver;\nuniform float uRiverX;');
  shader.fragmentShader = ins(
    shader.fragmentShader,
    '#include <clipping_planes_fragment>',
    /* glsl */ `
{
	float rz = uRiver.x + uRiver.y * vWPos.x * vWPos.x / ( uRiverX * uRiverX );
	if ( abs( vWPos.z - rz ) < uRiver.z && abs( vWPos.x ) < uRiverX ) discard;
}
`
  );
}

// alphaToCoverage 的边缘宽度为 0 时 smoothstep(edge0, edge0, x) 在 GLSL 里未定义，
// 部分驱动会把不透明区域整片丢弃；给宽度一个下限，保证不透明区域稳定保留
export function alphaCoveragePatch(shader) {
  shader.fragmentShader = ins(
    shader.fragmentShader,
    '#include <alphatest_fragment>',
    /* glsl */ `
#ifdef USE_ALPHATEST
	#ifdef ALPHA_TO_COVERAGE
	diffuseColor.a = smoothstep( alphaTest, alphaTest + max( fwidth( diffuseColor.a ), 1e-3 ), diffuseColor.a );
	if ( diffuseColor.a == 0.0 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif
`,
    'replace'
  );
}

// 三平面投影（无 UV 的雕刻体：石狮、玉山等）：按物体空间坐标采样一张细节贴图
export function triplanarPatch(texKey, scale = 1, strength = 1) {
  const name = 'tri' + texKey + '_' + scale + '_' + strength;
  const fn = (shader) => {
    shader.uniforms.uTriTex = { value: texKey };
    shader.uniforms.uTriScale = { value: scale };
    shader.uniforms.uTriStrength = { value: strength };
    shader.vertexShader = ins(shader.vertexShader, '#include <common>', 'varying vec3 vTriP;\nvarying vec3 vTriN;');
    shader.vertexShader = ins(shader.vertexShader, '#include <begin_vertex>', 'vTriP = position;\nvTriN = normal;');
    shader.fragmentShader = ins(
      shader.fragmentShader,
      '#include <common>',
      'uniform sampler2D uTriTex;\nuniform float uTriScale;\nuniform float uTriStrength;\nvarying vec3 vTriP;\nvarying vec3 vTriN;'
    );
    shader.fragmentShader = ins(
      shader.fragmentShader,
      '#include <normal_fragment_maps>',
      /* glsl */ `
{
	vec3 tw = abs( normalize( vTriN ) );
	tw = pow( tw, vec3( 4.0 ) );
	tw /= ( tw.x + tw.y + tw.z );
	vec3 tp = vTriP * uTriScale;
	vec3 tx = texture2D( uTriTex, tp.zy ).rgb;
	vec3 ty = texture2D( uTriTex, tp.xz ).rgb;
	vec3 tz = texture2D( uTriTex, tp.xy ).rgb;
	vec3 tri = tx * tw.x + ty * tw.y + tz * tw.z;
	// 贴图是 arm：R=AO, G=粗糙度, B=金属度
	roughnessFactor = mix( roughnessFactor, roughnessFactor * ( 0.45 + tri.g * 1.1 ), uTriStrength );
	diffuseColor.rgb *= mix( 1.0, 0.55 + tri.r * 0.6, uTriStrength * 0.8 );
}
`
    );
  };
  return { name, fn };
}
