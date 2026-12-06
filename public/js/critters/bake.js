// Star Critters: baking. A phone has to issue one draw call for every mesh it shows, so hundreds of small meshes cost
// far more than the same triangles in a few big ones. These helpers glue many geometries into one (moving each by its
// own matrix on the way), and bake a whole static group of scenery into one mesh per material. No DOM in here.
import * as THREE from 'three';

const _n = new THREE.Matrix3();

// items: [{ geometry, matrix, bone?, tint? }]. keeps position + normal, and uv / vertex colours (times the item's tint)
// / skin weights (each piece stuck to one bone) if asked
export function bakeGeometry(items, { uv = false, color = false, skin = false } = {}) {
  let nv = 0;
  let ni = 0;
  for (const it of items) {
    const n = it.geometry.attributes.position.count;
    nv += n;
    ni += it.geometry.index ? it.geometry.index.count : n;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const tex = uv ? new Float32Array(nv * 2) : null;
  const col = color ? new Float32Array(nv * 3).fill(1) : null;
  const bi = skin ? new Uint16Array(nv * 4) : null;
  const bw = skin ? new Float32Array(nv * 4) : null;
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v0 = 0;
  let i0 = 0;
  for (const it of items) {
    const g = it.geometry;
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const t = g.attributes.uv;
    const c = g.attributes.color;
    const m = it.matrix.elements;
    _n.getNormalMatrix(it.matrix);
    const q = _n.elements;
    const tr = it.tint ? it.tint.r : 1;
    const tg = it.tint ? it.tint.g : 1;
    const tb = it.tint ? it.tint.b : 1;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const j = (v0 + i) * 3;
      pos[j] = m[0] * x + m[4] * y + m[8] * z + m[12];
      pos[j + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      pos[j + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      if (n) {
        const nx = n.getX(i);
        const ny = n.getY(i);
        const nz = n.getZ(i);
        const ax = q[0] * nx + q[3] * ny + q[6] * nz;
        const ay = q[1] * nx + q[4] * ny + q[7] * nz;
        const az = q[2] * nx + q[5] * ny + q[8] * nz;
        const l = Math.hypot(ax, ay, az) || 1;
        nor[j] = ax / l;
        nor[j + 1] = ay / l;
        nor[j + 2] = az / l;
      }
      if (tex && t) {
        tex[(v0 + i) * 2] = t.getX(i);
        tex[(v0 + i) * 2 + 1] = t.getY(i);
      }
      if (col) {
        col[j] = (c ? c.getX(i) : 1) * tr;
        col[j + 1] = (c ? c.getY(i) : 1) * tg;
        col[j + 2] = (c ? c.getZ(i) : 1) * tb;
      }
      if (bi) {
        bi[(v0 + i) * 4] = it.bone || 0;
        bw[(v0 + i) * 4] = 1;
      }
    }
    // a mirrored matrix turns every triangle inside out: swap two corners to turn it back
    const flip = it.matrix.determinant() < 0;
    const count = g.index ? g.index.count : p.count;
    for (let k = 0; k < count; k += 3) {
      const a = g.index ? g.index.getX(k) : k;
      const b = g.index ? g.index.getX(k + 1) : k + 1;
      const d = g.index ? g.index.getX(k + 2) : k + 2;
      index[i0 + k] = v0 + a;
      index[i0 + k + 1] = v0 + (flip ? d : b);
      index[i0 + k + 2] = v0 + (flip ? b : d);
    }
    v0 += p.count;
    i0 += count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (tex) out.setAttribute('uv', new THREE.BufferAttribute(tex, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (bi) {
    out.setAttribute('skinIndex', new THREE.BufferAttribute(bi, 4));
    out.setAttribute('skinWeight', new THREE.BufferAttribute(bw, 4));
  }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

// glue every plain mesh under a group into one mesh per (material, shadow flags). The group must never move its
// pieces about afterwards (scenery). Transparent things are left alone, so they keep sorting on their own.
export function bakeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  const keep = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const fine = !o.isSkinnedMesh && !Array.isArray(m) && o.visible && !m.transparent && o.geometry.attributes.position && !o.geometry.morphAttributes?.position;
    const c = o.geometry.attributes.color;
    if (!fine || (m.vertexColors && c && c.itemSize !== 3)) {
      keep.push(o);
      return;
    }
    const key = `${m.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { material: m, cast: o.castShadow, receive: o.receiveShadow, items: [] }));
    b.items.push({ geometry: o.geometry, matrix: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) });
  });
  const odd = keep.map((o) => ({ o, matrix: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld) }));
  group.clear();
  for (const b of buckets.values()) {
    const g = bakeGeometry(b.items, { uv: b.items.some((it) => it.geometry.attributes.uv), color: !!b.material.vertexColors });
    const mesh = new THREE.Mesh(g, b.material);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  for (const { o, matrix } of odd) {
    o.removeFromParent();
    matrix.decompose(o.position, o.quaternion, o.scale);
    group.add(o);
  }
  group.updateMatrixWorld(true);
  return { baked: buckets.size, kept: odd.length };
}
