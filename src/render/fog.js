// 全局雾：距离雾 + 贴地薄雾（密度随高度指数衰减，沿视线解析积分）
// 通过改写 three 的 fog 着色器片段，对所有内置材质生效。
import * as THREE from 'three';

let patched = false;

export function patchFog() {
  if (patched) return;
  patched = true;

  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogWorld;
#endif
`;

  THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vFogWorld = transpose( mat3( viewMatrix ) ) * mvPosition.xyz + cameraPosition;
#endif
`;

  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogWorld;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif
`;

  const HEIGHT_K = '0.05'; // 薄雾密度随高度的衰减系数（每米）
  const MIST_GAIN = '1.0'; // 薄雾相对远景雾的强度
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
	vec3 fogRay = vFogWorld - cameraPosition;
	float fogDist = length( fogRay );
	#ifdef FOG_EXP2
		// 远景雾：平方指数，远处才明显
		float fogBase = 1.0 - exp( - fogDensity * fogDensity * fogDist * fogDist );
		// 贴地薄雾：密度随高度指数衰减，沿视线解析积分
		float fy0 = max( cameraPosition.y, 0.0 );
		float fy1 = max( vFogWorld.y, 0.0 );
		float fdy = fy1 - fy0;
		float fInt = abs( fdy ) > 0.02
			? ( exp( - ${HEIGHT_K} * fy0 ) - exp( - ${HEIGHT_K} * fy1 ) ) / ( ${HEIGHT_K} * fdy )
			: exp( - ${HEIGHT_K} * fy0 );
		float fogMist = 1.0 - exp( - fogDist * fogDensity * ${MIST_GAIN} * fInt );
		float fogFactor = clamp( fogBase + fogMist * ( 1.0 - fogBase ), 0.0, 1.0 );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, fogDist );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
}
