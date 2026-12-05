// 内嵌资源（base64 data URI）载入；任何一项失败都返回 null，由调用方改用程序化备用贴图
import * as THREE from 'three';

const A = (typeof window !== 'undefined' && window.__A) || {};

export function hasAsset(key) {
  return !!A[key];
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = url;
  });
}

export async function loadTexture(key, { srgb = false, repeat = true, aniso = 8, maxSize = 0 } = {}) {
  const url = A[key];
  if (!url) return null;
  try {
    const img = await loadImage(url);
    let source = img;
    const big = Math.max(img.naturalWidth, img.naturalHeight);
    if (maxSize && big > maxSize) {
      const s = maxSize / big;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * s));
      c.height = Math.max(1, Math.round(img.naturalHeight * s));
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, c.width, c.height);
      source = c;
    }
    const t = new THREE.Texture(source);
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    t.needsUpdate = true;
    return t;
  } catch (e) {
    console.warn('贴图加载失败，改用程序化备用贴图：', key);
    return null;
  }
}

// 一套 PBR 贴图：颜色 / 法线 / arm（AO、粗糙度、金属度）
export async function loadSet(name, opts = {}) {
  const [map, normalMap, arm] = await Promise.all([
    loadTexture(`textures/${name}_col.jpg`, { ...opts, srgb: true }),
    loadTexture(`textures/${name}_nor.jpg`, opts),
    loadTexture(`textures/${name}_arm.jpg`, opts),
  ]);
  return { map, normalMap, arm };
}

export function loadBinary(key) {
  const url = A[key];
  if (!url) return null;
  try {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch (e) {
    console.warn('二进制资源解码失败：', key);
    return null;
  }
}
