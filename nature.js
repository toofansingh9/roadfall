/* Shapes of the trees, bushes and flowers. Each is one geometry with its colours painted in, so a whole wood is one draw call per kind. */
const { THREE } = window;

/* glue parts together; each part is [geometry, (x, y, z) => colour, middle?]. A middle makes the light fall softly round it. */
function merge(parts){
  const pos = [], nor = [], col = [], v = new THREE.Vector3(), c = new THREE.Color();
  parts.forEach(([g, paint, middle]) => {
    const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, n = flat.attributes.normal;
    for (let i = 0; i < p.count; i++){
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      pos.push(x, y, z);
      if (middle) v.set(x - middle[0], y - middle[1] + 0.5, z - middle[2]).normalize(); else v.fromBufferAttribute(n, i);
      nor.push(v.x, v.y, v.z);
      c.copy(paint(x, y, z));
      col.push(c.r, c.g, c.b);
    }
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const plain = hex => { const c = new THREE.Color(hex); return () => c; };
const fade = (low, high, y0, y1) => {
  const a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
  return (x, y) => c.copy(a).lerp(b, Math.max(0, Math.min(1, (y - y0) / (y1 - y0))));
};
const wobble = (x, y, z) => { const n = Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5; return n - Math.floor(n); };

function trunk(top, base, height, paint, rings = 1){
  const g = new THREE.CylinderGeometry(top, base, height, 6, rings, true);
  g.translate(0, height / 2, 0);
  return [g, paint];
}
/* a lumpy ball of leaves */
function puff(x, y, z, r, detail, paint){
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++){
    const k = 0.86 + 0.26 * wobble(Math.round(p.getX(i) * 50 + x), Math.round(p.getY(i) * 50), Math.round(p.getZ(i) * 50 + z));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.86, p.getZ(i) * k);
  }
  g.translate(x, y, z);
  return [g, paint, [x, y, z]];
}
function pine(){
  const parts = [trunk(0.32, 0.72, 5, plain(0x5A3F2A))];
  [[3.5, 4.4, 2.6], [2.9, 4.1, 5.3], [2.2, 3.7, 8], [1.4, 3.4, 10.6]].forEach(([r, h, y], t) => {
    const g = new THREE.ConeGeometry(r, h, 11, 1, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0){                  // every second point of the skirt hangs lower and further out
      const out = i % 2 ? 1.1 : 0.84;
      p.setXYZ(i, p.getX(i) * out, p.getY(i) - (i % 2 ? 0.45 : 0), p.getZ(i) * out);
    }
    p.setXYZ(p.count - 1, p.getX(p.count - 12), p.getY(p.count - 12), p.getZ(p.count - 12));   // close the seam
    g.computeVertexNormals();
    g.rotateY(t * 0.7);
    g.translate(0, y + h / 2, 0);
    parts.push([g, fade(0x1D4A2C, 0x5E9A4A, y - 0.4, y + h * 0.95)]);
  });
  return merge(parts);
}
function leafy(detail, low, high, bark = plain(0x5E432D)){
  const paint = fade(low, high, 4.2, 11.5);
  return merge([trunk(0.42, 0.8, 6, bark),
    ...[[0, 9.3, 0, 2.7], [2, 7.2, 0.6, 2.2], [-1.7, 7.4, 1.3, 2.2], [-0.5, 7, -2, 2.3], [0.9, 6.5, 2, 1.8]].map(p => puff(...p, detail, paint))]);
}
function birch(detail){
  const white = new THREE.Color(0xE9E4D8), mark = new THREE.Color(0x4A443E), paint = fade(0x6FA03A, 0xC3D95E, 5, 13);
  return merge([trunk(0.24, 0.42, 9, (x, y, z) => wobble(Math.round(x * 9), Math.round(y * 2), Math.round(z * 9)) > 0.72 ? mark : white, detail ? 5 : 2),
    ...[[0, 11.6, 0, 1.7], [0.9, 9.5, 0.4, 1.8], [-0.9, 8.9, -0.3, 1.8], [0.1, 7.5, 0.9, 1.6], [0.2, 7.2, -1, 1.5]].map(p => puff(...p, detail, paint))]);
}
export function treeShapes(detail){
  return {
    pine: pine(), oak: leafy(detail, 0x2E6B2B, 0x86BE4C), birch: birch(detail),
    blossom: leafy(detail, 0xD2688F, 0xFFD3E2, plain(0x4E3530)), gold: leafy(detail, 0xC4531D, 0xF7C04A)
  };
}
export function bushShape(detail){
  const paint = fade(0x2C6230, 0x7DB552, 0, 1.7), berry = plain(0xF06C8C);
  return merge([puff(0, 0.7, 0, 1.05, detail, paint), puff(0.95, 0.5, 0.3, 0.75, detail, paint), puff(-0.75, 0.5, -0.5, 0.8, detail, paint),
    ...[[0.3, 1.45, 0.5], [-0.4, 1.35, 0.6], [1.35, 0.95, 0.6], [-0.9, 1.05, -0.9], [0.4, 1.4, -0.5], [-1.2, 0.85, 0], [1.1, 1.05, -0.2]].map(p => puff(...p, 0.17, 0, berry))]);
}

/* ── flowers: a little bunch of three on each spot ── */
const STEM = fade(0x2F6B2A, 0x6FA544, 0, 0.8);
function bunch(bloom, tall){
  const parts = [];
  [[0, 0, 1], [0.34, 0.16, 0.8], [-0.2, 0.32, 0.88]].forEach(([x, z, k], i) => {
    const h = tall * k, stem = new THREE.CylinderGeometry(0.018, 0.026, h, 3, 1, true);
    stem.translate(x, h / 2, z);
    parts.push([stem, STEM, [x, -1, z]]);
    bloom(i).forEach(([g, paint]) => { g.rotateX(0.32); g.rotateY(i * 2.1); g.translate(x, h, z); parts.push([g, paint, [x, h - 0.6, z]]); });
  });
  return merge(parts);
}
/* petals round a middle, slightly cupped */
function daisy(petals, size, colour, heart, cup = 0.05){
  return () => {
    const at = [], mid = new THREE.OctahedronGeometry(size * 0.27, 0);
    for (let i = 0; i < petals; i++){
      const a = i / petals * 6.283, wide = 2.7 / petals, tip = a + wide, back = a - wide;
      const A = [0, 0, 0], B = [Math.cos(back) * size * 0.72, cup * 0.7, Math.sin(back) * size * 0.72], C = [Math.cos(a) * size, cup, Math.sin(a) * size], D = [Math.cos(tip) * size * 0.72, cup * 0.7, Math.sin(tip) * size * 0.72];
      at.push(...A, ...C, ...B, ...A, ...D, ...C, ...A, ...B, ...C, ...A, ...C, ...D);        // seen from above and from below
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.computeVertexNormals();
    mid.scale(1, 0.6, 1); mid.translate(0, size * 0.08, 0);
    return [[g, plain(colour)], [mid, plain(heart)]];
  };
}
function tulip(){
  const g = new THREE.SphereGeometry(0.15, 5, 3);
  g.scale(1, 1.45, 1); g.translate(0, 0.12, 0);
  return [[g, fade(0xC92A4B, 0xFF7F7F, -0.05, 0.3)]];
}
function lavender(){
  return [0, 1, 2, 3].map(k => { const g = new THREE.OctahedronGeometry(0.105 - k * 0.017, 0); g.translate(0, k * 0.13 - 0.12, 0); return [g, plain(k % 2 ? 0xA07CE6 : 0x7E58C9)]; });
}
export function flowerShapes(){
  return [bunch(daisy(7, 0.24, 0xFFFFFF, 0xF7BF2C), 0.7), bunch(daisy(5, 0.24, 0xF0402E, 0x5A2A1E, 0.12), 0.72), bunch(tulip, 0.62),
    bunch(lavender, 0.8), bunch(daisy(8, 0.3, 0xFFC928, 0x8A5426), 0.95)];
}
