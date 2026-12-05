// 预计算网格的二进制格式（assets/models/<id>.bin）。纯 JS，Node 与浏览器通用。
//
// 头部 36 字节（小端）：
//   u32  magic        'PAM1'（0x314D4150）
//   u32  flags        bit0 = 载荷经 zlib 压缩
//   u32  vertexCount
//   u32  indexCount
//   f32  minX,minY,minZ   位置量化原点
//   f32  scale            位置量化：pos = min + q · scale / 65535（q 为 u16）
//   u32  rawBytes         载荷解压后的字节数
// 载荷（紧跟头部）：
//   u16 × 3 × vertexCount   位置
//   i8  × 3 × vertexCount   法线（整体补齐到 4 字节）
//   u16 | u32 × indexCount  索引（vertexCount > 65535 时用 u32）
import { zlibSync, unzlibSync } from 'fflate';

const MAGIC = 0x314d4150;
const HEAD = 36;

export function encodeMesh(mesh, { compress = true } = {}) {
  const { positions, normals, indices } = mesh;
  const nv = positions.length / 3;
  const ni = indices.length;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < nv; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  const scale = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-6);
  const q = new Uint16Array(nv * 3);
  const k = 65535 / scale;
  for (let i = 0; i < nv; i++) {
    q[i * 3] = Math.round((positions[i * 3] - minX) * k);
    q[i * 3 + 1] = Math.round((positions[i * 3 + 1] - minY) * k);
    q[i * 3 + 2] = Math.round((positions[i * 3 + 2] - minZ) * k);
  }
  const nb = new Int8Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) {
    const v = Math.round(normals[i] * 127);
    nb[i] = v < -127 ? -127 : v > 127 ? 127 : v;
  }
  const wide = nv > 65535;
  const nBytes = nv * 3;
  const pad = (4 - (nBytes % 4)) % 4;
  const rawBytes = nv * 6 + nBytes + pad + ni * (wide ? 4 : 2);
  const raw = new Uint8Array(rawBytes);
  raw.set(new Uint8Array(q.buffer), 0);
  raw.set(new Uint8Array(nb.buffer), nv * 6);
  const io = nv * 6 + nBytes + pad;
  if (wide) new Uint32Array(raw.buffer, io, ni).set(indices);
  else new Uint16Array(raw.buffer, io, ni).set(indices);

  let payload = raw;
  let flags = 0;
  if (compress) {
    const z = zlibSync(raw, { level: 9 });
    if (z.length < raw.length) {
      payload = z;
      flags = 1;
    }
  }
  const out = new Uint8Array(HEAD + payload.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, flags, true);
  dv.setUint32(8, nv, true);
  dv.setUint32(12, ni, true);
  dv.setFloat32(16, minX, true);
  dv.setFloat32(20, minY, true);
  dv.setFloat32(24, minZ, true);
  dv.setFloat32(28, scale, true);
  dv.setUint32(32, rawBytes, true);
  out.set(payload, HEAD);
  return out;
}

/**
 * 解码 .bin。
 * @param {Uint8Array} bytes
 * @returns {{positions:Float32Array, normals:Int8Array, indices:Uint16Array|Uint32Array, min:number[], scale:number}}
 */
export function decodeMesh(bytes) {
  if (!bytes || bytes.length < HEAD) throw new Error('网格数据过短');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('不是 PAM1 网格');
  const flags = dv.getUint32(4, true);
  const nv = dv.getUint32(8, true);
  const ni = dv.getUint32(12, true);
  const minX = dv.getFloat32(16, true);
  const minY = dv.getFloat32(20, true);
  const minZ = dv.getFloat32(24, true);
  const scale = dv.getFloat32(28, true);
  const rawBytes = dv.getUint32(32, true);
  let raw = bytes.subarray(HEAD);
  if (flags & 1) raw = unzlibSync(raw);
  if (raw.length < rawBytes) throw new Error('网格载荷不完整');
  // 复制到对齐的缓冲区后再建类型化视图
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  const q = new Uint16Array(buf, 0, nv * 3);
  const positions = new Float32Array(nv * 3);
  const s = scale / 65535;
  for (let i = 0; i < nv; i++) {
    positions[i * 3] = minX + q[i * 3] * s;
    positions[i * 3 + 1] = minY + q[i * 3 + 1] * s;
    positions[i * 3 + 2] = minZ + q[i * 3 + 2] * s;
  }
  const nBytes = nv * 3;
  const pad = (4 - (nBytes % 4)) % 4;
  const normals = new Int8Array(buf, nv * 6, nBytes);
  const io = nv * 6 + nBytes + pad;
  const indices = nv > 65535 ? new Uint32Array(buf, io, ni) : new Uint16Array(buf, io, ni);
  return { positions, normals, indices, min: [minX, minY, minZ], scale };
}
