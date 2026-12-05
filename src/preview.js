// 模型预览台：用于单独检查文物 / 雕塑模型（中性影棚布光，可环绕截图）
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createMaterials } from './render/materials.js';

export async function runPreview(MODELS) {
  const params = new URLSearchParams(location.search);
  const name = params.get('model') || Object.keys(MODELS)[0];
  const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1c1b1e);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
  key.position.set(2.5, 4, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight(0xbcd0ff, 0.6);
  fill.position.set(-3, 2, 1);
  const rim = new THREE.DirectionalLight(0xffffff, 1.1);
  rim.position.set(0, 3, -4);
  scene.add(key, fill, rim);

  const mats = await createMaterials({ aniso: 8 });
  const entry = MODELS[name];
  if (!entry) throw new Error('未知模型 ' + name + '，可选：' + Object.keys(MODELS).join(', '));
  const model = entry.build(mats.M, mats.reg);
  scene.add(model);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const R = Math.max(sphere.radius, 0.01);
  key.shadow.camera.left = key.shadow.camera.bottom = -R * 1.6;
  key.shadow.camera.right = key.shadow.camera.top = R * 1.6;
  key.shadow.camera.near = 0.01;
  key.shadow.camera.far = R * 20;
  key.shadow.camera.updateProjectionMatrix();
  key.target.position.copy(sphere.center);
  scene.add(key.target);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(R * 4, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2b2927, roughness: 0.92 })
  );
  ground.position.y = box.min.y - R * 0.001;
  ground.receiveShadow = true;
  scene.add(ground);

  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, R * 0.02, R * 60);
  let tris = 0;
  model.traverse((o) => {
    if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  });
  const base = R / Math.sin((camera.fov * Math.PI) / 360);
  const place = (yaw, pitch, dist) => {
    const y = (yaw * Math.PI) / 180;
    const p = (pitch * Math.PI) / 180;
    camera.position.set(
      sphere.center.x + Math.sin(y) * Math.cos(p) * base * dist,
      sphere.center.y + Math.sin(p) * base * dist,
      sphere.center.z + Math.cos(y) * Math.cos(p) * base * dist
    );
    camera.lookAt(sphere.center);
  };
  place(25, 18, 1.15);
  const render = () => renderer.render(scene, camera);
  render();
  const ld = document.getElementById('loading');
  if (ld) ld.style.display = 'none';
  window.__game = {
    isReady: true,
    async shot(s) {
      place(s.yaw ?? 25, s.pitch ?? 18, s.dist ?? 1.15);
      render();
      await new Promise((r) => setTimeout(r, 60));
    },
    info: () => ({
      model: name,
      size: box.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4)),
      min: box.min.toArray().map((v) => +v.toFixed(4)),
      tris: Math.round(tris),
    }),
  };
}
