/* What the breaking city looks like: street, buildings, props, bridge and tunnel. Where things stand comes from route.js. */
import { HALF, CELL, COUNT, WATER, START, GAP, BRIDGE, TUNNEL, SAFE, ROAD, KERB, BOOSTS, hash, onLand, roadX, roadY, groundAt, wallAt } from "./route.js";
const { THREE } = window;
const TILE = 14;                                            // metres of wall in one picture of windows

export function picture(w, h, paint, repeat = true, sharp = 1){
  const c = document.createElement("canvas");
  c.width = w * sharp; c.height = h * sharp;
  const g = c.getContext("2d");
  g.scale(sharp, sharp); paint(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
export const speckle = (g, w, h, n, tones) => { for (let i = 0; i < n; i++){ g.fillStyle = tones[i % tones.length]; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); } };
export function crack(g, x, y, steps, reach, width){
  g.lineWidth = width; g.beginPath(); g.moveTo(x, y);
  let a = Math.random() * 6.28;
  for (let i = 0; i < steps; i++){ a += (Math.random() - 0.5) * 1.5; x += Math.cos(a) * reach; y += Math.sin(a) * reach; g.lineTo(x, y); }
  g.stroke();
}

/* ── the street: one mesh on the same grid as the physics ground ── */
export const ACROSS = 32, REPEAT = 48;                             // metres from the middle to the edge of the picture, metres of road in one repeat
/* glass and water mirror the sky, most of all when seen at a flat angle; close up, `grain` keeps surfaces from looking painted */
const GLANCE = "specularStrength * reflectivity * (0.12 + 0.88 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5))";
export const MEAN = { asphalt: [0.355, 0.351, 0.331], pavement: [0.5, 0.457, 0.4], brick: [0.417, 0.327, 0.295], plaster: [0.734, 0.684, 0.606], cliff: [0.486, 0.323, 0.194] };
/* a photo laid over a painted picture: `size` is how often it repeats in one painted picture, `mean` its average colour,
   `own` how much of the photo's own colour to keep, `where` the GLSL mask. Until it has loaded (or if it fails) the painted picture shows alone. */
export const photo = (name, size, mean, own, where, PHONE) => {
  const on = { value: 0 }, load = file => new Promise((ok, no) => { const t = new THREE.TextureLoader().load(`textures/${file}.jpg`, () => ok(t), undefined, no); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; });
  const map = { value: null }, bumps = { value: null };
  Promise.all([load(name), PHONE ? null : load(name + "-normal")]).then(([m, n]) => { map.value = m; bumps.value = n; on.value = 1; }, () => console.warn("No photo for " + name + ", keeping the painted one"));
  return { map, bumps, on, size, mean, own, where, relief: !PHONE };
};
const v = list => `vec${list.length}(${list.map(n => n.toFixed(3)).join(", ")})`;
export const surface = (options, grain, photos = []) => {
  const m = new THREE.MeshPhongMaterial(options), at = p => `vUv * ${v(p.size)}`;
  m.customProgramCacheKey = () => grain + photos.map(p => p.size + p.where + p.mean).join();
  m.onBeforeCompile = s => {
    photos.forEach((p, i) => { s.uniforms["photo" + i] = p.map; s.uniforms["bumps" + i] = p.bumps; s.uniforms["on" + i] = p.on; });
    s.fragmentShader = photos.map((p, i) => `uniform sampler2D photo${i}, bumps${i}; uniform float on${i};\n`).join("") +
      "float gh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\nfloat gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1.0, 0.0)), f.x), mix(gh(i + vec2(0.0, 1.0)), gh(i + 1.0), f.x), f.y); }\n" +
      s.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
        diffuseColor.rgb *= mix(1.0, 0.66 + 0.34 * gn(vUv * ${grain.toFixed(1)}) + 0.36 * gn(vUv * ${(grain * 3.7).toFixed(1)}), ${photos.length ? 0.3 : 0.75} * smoothstep(70.0, 6.0, length(vViewPosition)));
        ${photos.map((p, i) => `{ vec3 ph = texture2D(photo${i}, ${at(p)}).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * ph / ${v(p.mean)}, ph * 1.25, ${p.own.toFixed(2)}), on${i} * (${p.where})); }`).join("\n")}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        ${photos.filter(p => p.relief).length ? `{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 a = dFdx(vUv), b = dFdy(vUv); float turn = sign(a.x * b.y - a.y * b.x);
          vec3 S = normalize((q0 * b.y - q1 * a.y) * turn + 1e-6), T = normalize((q1 * a.x - q0 * b.x) * turn + 1e-6); vec2 lean = vec2(0.0);
          ${photos.map((p, i) => `lean += (texture2D(bumps${i}, ${at(p)}).xy * 2.0 - 1.0) * on${i} * (${p.where});`).join("\n")}
          normal = normalize(normal + S * lean.x + T * lean.y); }` : ""}`)
      .replace("#include <envmap_fragment>", THREE.ShaderChunk.envmap_fragment.replace("specularStrength * reflectivity", GLANCE));
  };
  return m;
};
const PUDDLES = Array.from({ length: 7 }, (_, i) => [-8.6 + hash(i, 1) * 17, 90 + hash(i, 2) * 840, 16 + hash(i, 3) * 28, hash(i, 4) * 0.6]);
export function puddles(g, X, inner, outer){
  PUDDLES.forEach(([m, y, r, lean]) => { for (let k = 0; k < 16; k++){
    const x = X(m) + (hash(k, m) - 0.5) * r * 2.4, v = y + (hash(m, k + 3) - 0.5) * r * 3.4, q = r * (0.16 + hash(k, y) * 0.42), s = g.createRadialGradient(x, v, 0, x, v, q * 1.5);
    s.addColorStop(0, inner); s.addColorStop(0.35, inner); s.addColorStop(1, outer);
    g.fillStyle = s; g.beginPath(); g.ellipse(x, v, q, q * 1.5, lean, 0, 6.3); g.fill();
  } });
}
/* where the street mirrors: a little on tarmac, almost fully on water */
const streetShine = () => picture(1024, 1024, (g, w, h) => {
  const X = m => (m / ACROSS * 0.5 + 0.5) * w;
  g.fillStyle = "#0c0c0c"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#262626"; g.fillRect(X(-ROAD), 0, X(ROAD) - X(-ROAD), h);
  speckle(g, w, h, 6000, ["rgba(0,0,0,.35)", "rgba(255,255,255,.07)"]);
  puddles(g, X, "rgba(255,255,255,.3)", "rgba(255,255,255,0)");
});
function streetPicture(sharp){
  return picture(1024, 1024, (g, w, h) => {
    const X = m => (m / ACROSS * 0.5 + 0.5) * w, Y = m => m / REPEAT * h;
    g.fillStyle = "#8d857a"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 5000, ["#7d766c", "#9b9388", "#6f685f"]);
    g.fillStyle = "#a79f92"; g.fillRect(X(-KERB), 0, X(KERB) - X(-KERB), h);
    g.strokeStyle = "rgba(60,54,48,.45)"; g.lineWidth = 2;
    for (let m = 0; m < REPEAT; m += 3){ g.beginPath(); g.moveTo(X(-KERB), Y(m)); g.lineTo(X(KERB), Y(m)); g.stroke(); }
    [-14.2, 14.2].forEach(m => { g.beginPath(); g.moveTo(X(m), 0); g.lineTo(X(m), h); g.stroke(); });
    g.fillStyle = "#d3cbbb"; g.fillRect(X(-ROAD - 0.5), 0, X(ROAD + 0.5) - X(-ROAD - 0.5), h);
    g.fillStyle = "#46464a"; g.fillRect(X(-ROAD), 0, X(ROAD) - X(-ROAD), h);
    g.save(); g.beginPath(); g.rect(X(-ROAD), 0, X(ROAD) - X(-ROAD), h); g.clip();
    speckle(g, w, h, 16000, ["#3b3b3f", "#525257", "#5b5a5c", "#414145"]);
    for (let i = 0; i < 9; i++){ g.fillStyle = i % 2 ? "rgba(28,28,32,.2)" : "rgba(96,94,92,.15)"; g.fillRect(X(-ROAD + Math.random() * 18), Math.random() * h, 40 + Math.random() * 70, 60 + Math.random() * 130); }
    g.fillStyle = "#e0a92c"; [-0.32, 0.14].forEach(m => g.fillRect(X(m), 0, X(0.18) - X(0), h));
    g.fillStyle = "#e8e4da";
    [-5.3, 5.3].forEach(m => { for (let d = 1; d < REPEAT; d += 8) g.fillRect(X(m - 0.1), Y(d), X(0.2) - X(0), Y(3.6)); });
    [-9.9, 9.9].forEach(m => g.fillRect(X(m - 0.08), 0, X(0.16) - X(0), h));
    g.strokeStyle = "#1c1b1d";
    for (let i = 0; i < 12; i++){ const x = X(-ROAD + Math.random() * 21), y = Math.random() * h; crack(g, x, y, 12, 17, 1.7); crack(g, x, y, 8, 12, 1.1); }
    [-7.6, -2.8, 2.8, 7.6].forEach(m => { const t = g.createLinearGradient(X(m - 0.9), 0, X(m + 0.9), 0); t.addColorStop(0, "rgba(20,20,24,0)"); t.addColorStop(0.5, "rgba(20,20,24,.3)"); t.addColorStop(1, "rgba(20,20,24,0)"); g.fillStyle = t; g.fillRect(X(m - 0.9), 0, X(1.8) - X(0), h); });   // worn tracks
    puddles(g, X, "rgba(24,25,30,.94)", "rgba(40,40,46,0)");
    g.restore();
    g.strokeStyle = "#4e473f"; for (let i = 0; i < 10; i++) crack(g, Math.random() * w, Math.random() * h, 8, 12, 2);
  }, true, sharp);
}
/* way: a route module; tint: colour of the ground at (x, y, z), 1 = as painted */
export function createStreet(scene, { roadX, roadY, groundAt }, material, tint){
  const REACH = 30, side = REACH * 2 + 1, middle = COUNT / 2, n = side * COUNT;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), idx = [];
  const at = i => (middle - REACH + i) * CELL - HALF;
  function row(j, front){
    const z = j * CELL - HALF, mid = roadX(z), level = roadY(z);
    for (let i = 0; i < side; i++){
      const k = j * side + i, x = at(i), y = groundAt(x, z, front), c = tint(x, y, z, level);
      pos.set([x, y, z], k * 3);
      uv.set([(x - mid) / ACROSS * 0.5 + 0.5, z / REPEAT], k * 2);
      col.set(c, k * 3);
    }
  }
  for (let j = 0; j < COUNT; j++) row(j);
  for (let j = 0; j < COUNT - 1; j++) for (let i = 0; i < side - 1; i++){   // the same diagonal as Jolt's height field
    const a = j * side + i, b = a + side;
    idx.push(a, b, b + 1, a, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  /* redraw the rows between two places after the street fell in, or was put back */
  return { redraw: (from, to, front) => {
    const a = Math.max(0, Math.floor((from + HALF) / CELL)), b = Math.min(COUNT - 1, Math.ceil((to + HALF) / CELL));
    for (let j = a; j <= b; j++) row(j, front);
    [["position", 3], ["color", 3]].forEach(([name, size]) => {
      const attr = g.attributes[name];
      const waiting = attr.updateRange.count > 0, from0 = attr.updateRange.offset, lo = Math.min(a * side * size, waiting ? from0 : Infinity), hi = Math.max((b + 1) * side * size, waiting ? from0 + attr.updateRange.count : 0);      // two calls before one picture
      attr.updateRange.offset = lo; attr.updateRange.count = hi - lo;
      attr.needsUpdate = true;
    });
  } };
}

/* ── buildings ── */
const WALLS = [
  { wall: "#c3a888", line: "#a88e70", glass: ["#3b4650", "#2a333b", "#54606a"], n: 4 },
  { wall: "#8f5a45", line: "#774735", glass: ["#2b3238", "#394149", "#20262b"], n: 4 },
  { wall: "#5d6f7d", line: "#c9ccca", glass: ["#6f8b9d", "#4f6b7d", "#8ba5b3", "#3a5060"], n: 5 }
];
const facade = ({ wall, line, glass, n }, mirror, seed, PHONE) => {
  const paint = shine => (g, w) => {
    const s = w / n, glassy = n === 5;
    g.fillStyle = shine ? "#080808" : wall; g.fillRect(0, 0, w, w);
    if (!shine){
      speckle(g, w, w, 2600, ["rgba(0,0,0,.09)", "rgba(255,255,255,.08)"]);
      for (let i = 0; i < 26; i++){ const x = hash(i, seed) * w, y = hash(seed, i) * w, t = g.createLinearGradient(0, y, 0, y + 150); t.addColorStop(0, "rgba(30,22,16,.3)"); t.addColorStop(1, "rgba(30,22,16,0)"); g.fillStyle = t; g.fillRect(x, y, 4 + hash(i, 3) * 16, 150); }   // rain streaks
      if (seed === 1){ g.strokeStyle = "rgba(40,20,14,.4)"; g.lineWidth = 1; for (let y = 0; y < w; y += 7){ g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); for (let x = y % 14 ? 0 : 8; x < w; x += 16){ g.moveTo(x, y); g.lineTo(x, y + 7); } g.stroke(); } }
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++){
      const x = c * s, y = r * s, k = r * n + c, broken = hash(k, seed + 5) < 0.09, lit = hash(k, seed + 9) < 0.08;
      const [l, t, wide, tall] = glassy ? [x + 4, y + 10, s - 8, s - 14] : [x + s * 0.22, y + s * 0.2, s * 0.56, s * 0.6];
      if (!shine && !glassy){ g.fillStyle = line; g.fillRect(l - 6, t - 6, wide + 12, tall + 12); g.fillStyle = "rgba(0,0,0,.45)"; g.fillRect(l - 1, t - 1, wide + 2, 9); }
      g.fillStyle = shine ? (lit ? "#555" : "#fff") : lit ? "#ffc56b" : glass[Math.floor(hash(k, seed) * glass.length)];
      g.fillRect(l, t, wide, tall);
      if (!shine && !lit && hash(k, seed + 2) < 0.4){ g.fillStyle = "rgba(214,200,176,.28)"; g.fillRect(l, t, wide, tall * (0.25 + hash(k, 4) * 0.45)); }      // blinds
      if (broken){ g.fillStyle = shine ? "#000" : "#0c0c0d"; g.beginPath(); g.moveTo(l + wide * 0.1, t + tall * 0.2); g.lineTo(l + wide * 0.45, t + tall * 0.05); g.lineTo(l + wide * 0.6, t + tall * 0.3); g.lineTo(l + wide * 0.95, t + tall * 0.42); g.lineTo(l + wide * 0.7, t + tall * 0.95); g.lineTo(l + wide * 0.3, t + tall * 0.7); g.fill(); }
      g.fillStyle = shine ? "#080808" : line; g.fillRect(l + wide / 2 - 2, t, 4, tall); if (!glassy){ g.fillRect(l, t + tall * 0.42, wide, 3); g.fillRect(x + s * 0.16, y + s * 0.82, s * 0.68, s * 0.05); }
    }
    g.fillStyle = shine ? "#080808" : line; for (let r = 0; r < n; r++) g.fillRect(0, r * s, w, glassy ? 7 : 4);
    if (!shine){ g.strokeStyle = "rgba(25,20,16,.8)"; for (let i = 0; i < 4; i++) crack(g, Math.random() * w, Math.random() * w, 10, 18, 3); }
  };
  const map = picture(512, 512, paint(false), true, PHONE ? 1 : 2), shine = picture(512, 512, paint(true));
  return surface({ map, specularMap: shine, envMap: mirror, combine: THREE.MixOperation, reflectivity: 0.5, shininess: 60, specular: 0x6a5238, ...(PHONE ? {} : { bumpMap: map, bumpScale: 0.12 }) }, 26,
    n === 5 ? [] : [photo(seed === 1 ? "brick" : "plaster", seed === 1 ? [8, 8] : [5, 5], seed === 1 ? MEAN.brick : MEAN.plaster, 0, "1.0 - smoothstep(0.1, 0.3, texture2D(specularMap, vUv).r)", PHONE)]);
};
/* a block of blocks: each of the nine columns can be broken off at its own height, so roofs look torn */
function tower(b, own){
  const pos = [], nor = [], uv = [], w = b.wide / 3, l = b.long / 3, torn = b.ruin > 0.35 ? 0.45 : 0.06;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++){
    const loss = Math.floor(hash(b.x + i * 7, b.z + k * 13) * b.tall * torn / 3.5) * 3.5, h = b.tall - loss;
    const g = new THREE.BoxGeometry(w, h, l).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal;
    g.translate((i - 1) * w, h / 2, (k - 1) * l);
    for (let v = 0; v < p.count; v++){
      if (loss && p.getY(v) > h - 0.1) p.setY(v, h - hash(Math.round(p.getX(v) * 3) + b.x, Math.round(p.getZ(v) * 3)) * 4);
      const x = p.getX(v), y = p.getY(v), z = p.getZ(v), top = Math.abs(n.getY(v)) > 0.5;
      pos.push(own ? x : x + b.x, own ? y : y + b.y, own ? z : z + b.z);
      nor.push(n.getX(v), n.getY(v), n.getZ(v));
      uv.push(top ? 0.004 : (Math.abs(n.getX(v)) > 0.5 ? z + b.long / 2 : x + b.wide / 2) / TILE, top ? 0.03 : y / TILE);
    }
  }
  /* ledges that stand out from the wall and catch the light */
  for (let y = 5; y < b.tall * (1 - torn) - 2; y += y < 6 ? 9 : 14){
    const deep = y < 6 ? 1.5 : 0.7, g = new THREE.BoxGeometry(b.wide + deep, y < 6 ? 0.5 : 0.35, b.long + deep).toNonIndexed().translate(own ? 0 : b.x, y + (own ? 0 : b.y), own ? 0 : b.z);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let v = 0; v < 36; v++) uv.push(0.004, 0.03);
  }
  return { pos, nor, uv };
}
function solid(parts){
  const g = new THREE.BufferGeometry();
  [["position", "pos", 3], ["normal", "nor", 3], ["uv", "uv", 2]].forEach(([name, key, size]) => g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(p => p[key]), size)));
  return g;
}

/* ── words on boards ── */
export const board = (text, w, h, back, ink, size = 0.62) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: picture(512, Math.round(512 * h / w), (g, W, H) => {
    g.fillStyle = back; g.fillRect(0, 0, W, H);
    g.strokeStyle = ink; g.lineWidth = 6; g.strokeRect(9, 9, W - 18, H - 18);
    g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
    const lines = text.split("\n"); g.font = `800 ${H * size / lines.length}px Outfit, Arial, sans-serif`;
    lines.forEach((l, i) => g.fillText(l, W / 2, H * (i + 0.5) / lines.length + 3, W - 50));
  }, false) }));
  m.rotation.y = Math.PI;                                   // faces the car coming along +z
  return m;
};

/* lay a picture over any shape at a true size: one repeat every `size` metres */
export function measured(geo, size){
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++){ const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)); uv.setXY(i, (x > 0.6 ? p.getZ(i) : p.getX(i)) / size, (y > 0.6 ? p.getZ(i) : p.getY(i)) / size); }
  return g;
}
const rockPicture = () => picture(512, 512, (g, w) => {
  g.fillStyle = "#86725b"; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 46; i++){ const y = hash(i, 1) * w, t = 3 + hash(i, 2) * 20; g.fillStyle = i % 3 ? "rgba(52,40,30,.22)" : "rgba(214,186,146,.2)"; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / w * 6.283 * (1 + i % 3) + i) * 9); g.lineTo(w, y + t); g.lineTo(0, y + t); g.fill(); }
  speckle(g, w, w, 5000, ["rgba(30,22,16,.35)", "rgba(230,205,165,.25)"]);
  g.strokeStyle = "rgba(34,25,18,.75)"; for (let i = 0; i < 16; i++) crack(g, hash(i, 5) * w, hash(i, 6) * w, 9, 20, 2.5);
});
/* one mesh per material (and per stretch of road) instead of hundreds of small ones */
export function bake(group, stretch = Infinity){
  const sets = new Map();
  [...group.children].forEach(m => {
    if (!m.isMesh || m.isInstancedMesh) return;
    m.updateMatrix(); m.geometry.computeBoundingBox();
    const mid = m.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(m.matrix), key = m.material.uuid + (stretch < Infinity ? Math.floor(mid.z / stretch) : "") + m.castShadow;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(m);
  });
  sets.forEach(list => {
    const parts = list.map(m => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrix); return { pos: [...g.attributes.position.array], nor: [...g.attributes.normal.array], uv: [...g.attributes.uv.array] }; });
    const one = new THREE.Mesh(solid(parts), list[0].material);
    one.castShadow = list[0].castShadow; one.receiveShadow = true;
    list.forEach(m => { group.remove(m); m.geometry.dispose(); });
    group.add(one);
  });
}
export function palmShapes(){
  const stem = new THREE.CylinderGeometry(0.16, 0.28, 8.5, 6).translate(0, 4.2, 0), leaf = [];
  for (let i = 0; i < 9; i++){
    const g = new THREE.ConeGeometry(0.42, 3.6, 3, 3).rotateZ(-Math.PI / 2).translate(1.8, 0, 0), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k), 8.5 + Math.sin(p.getX(k) * 0.75) * 0.7 - p.getX(k) ** 2 * 0.13 + p.getY(k) * 0.2, p.getZ(k));
    leaf.push(g.rotateY(i * 0.7).toNonIndexed());
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute("position", new THREE.Float32BufferAttribute(leaf.flatMap(g => [...g.attributes.position.array]), 3));
  crown.computeVertexNormals();
  return [stem, crown];
}
/* a hill with a way through it, and the lining of that way */
export function tunnelShapes(depth){
  const wide = 11.4, arch = new THREE.Shape([[-110, -6], [-wide, -6], [-wide, 5]].map(p => new THREE.Vector2(...p)));
  for (let a = 1; a < 12; a++) arch.lineTo(-Math.cos(a / 12 * Math.PI) * wide, 5 + Math.sin(a / 12 * Math.PI) * 6);
  [[wide, 5], [wide, -6], [110, -6], [120, 24], [70, 52], [24, 60], [-20, 66], [-64, 50], [-116, 28]].forEach(p => arch.lineTo(...p));
  const lining = new THREE.Shape([[-15, -1], [-wide + 0.6, -1], [-wide + 0.6, 5]].map(p => new THREE.Vector2(...p)));
  for (let a = 1; a < 16; a++) lining.lineTo(-Math.cos(a / 16 * Math.PI) * (wide - 0.6), 5 + Math.sin(a / 16 * Math.PI) * 5.6);
  [[wide - 0.6, 5], [wide - 0.6, -1], [15, -1], [15, 15.5], [-15, 15.5]].forEach(p => lining.lineTo(...p));
  return [measured(new THREE.ExtrudeGeometry(arch, { depth, bevelEnabled: false }), 26), new THREE.ExtrudeGeometry(lining, { depth: depth + 2, bevelEnabled: false })];
}
/* ── shops at street level: painted once on one sheet, eight fronts and eight awnings, all in one mesh ── */
const SHOPS = [["CAFE", "#c4472f"], ["BOOKS", "#2f6f8c"], ["TOYS", "#d99a24"], ["FRUIT", "#4d8a3b"], ["BAKERY", "#b8683a"], ["FLOWERS", "#b34f7d"], ["MUSIC", "#5a4f9c"], ["PIZZA", "#a33327"]];
function createShops(scene, buildings, falling){
  const sheet = picture(2048, 512, g => SHOPS.forEach(([name, ink], i) => {
    const x = i * 256;
    g.fillStyle = "#3a332d"; g.fillRect(x, 0, 256, 384); g.fillStyle = ink; g.fillRect(x + 6, 6, 244, 74);
    g.fillStyle = "#fff4dc"; g.font = "800 44px Outfit, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, x + 128, 45, 220);
    [[16, 142], [172, 68]].forEach(([at, w], door) => {
      const s = g.createLinearGradient(0, 100, 0, 360); s.addColorStop(0, "#ffd58a"); s.addColorStop(1, "#8a5a30"); g.fillStyle = s; g.fillRect(x + at, 100, w, door ? 276 : 216);
      g.fillStyle = "#4a3222"; if (!door) for (let k = 0; k < 7; k++) g.fillRect(x + at + 8 + k * 19, 268 - (k * 37 % 40), 13, 48 + (k * 37 % 40));
      g.strokeStyle = "#241d18"; g.lineWidth = 7; g.strokeRect(x + at, 100, w, door ? 276 : 216);
    });
    if (i % 3 === 1) crack(g, x + 60, 120, 9, 14, 3);
    for (let k = 0; k < 8; k++){ g.fillStyle = k % 2 ? "#f3ead8" : ink; g.fillRect(x + k * 32, 384, 32, 128); }
  }));
  const material = new THREE.MeshPhongMaterial({ map: sheet, emissiveMap: sheet, emissive: 0x5a4630, side: THREE.DoubleSide, shininess: 30 });
  const fronts = (b, home) => {                                              // home: the building's own place, for one that will fall
    const pos = [], uv = [], n = Math.max(1, Math.round(b.long / 8)), w = b.long / n, x = b.x - b.side * (b.wide / 2 + 0.12) - home[0], y = b.y - home[1];
    const quad = (x0, y0, x1, y1, z0, z1, i, v0, v1) => { pos.push(x0, y0, z0, x0, y0, z1, x1, y1, z1, x0, y0, z0, x1, y1, z1, x1, y1, z0); const [a, c] = b.side > 0 ? [(i + 1) / 8, i / 8] : [i / 8, (i + 1) / 8]; uv.push(c, v0, a, v0, a, v1, c, v0, a, v1, c, v1); };
    for (let k = 0; k < n; k++){
      const i = Math.floor(hash(b.x + k, b.z) * 8), z = b.z - home[2] - b.long / 2 + k * w;
      quad(x, y + 0.4, x, y + 4.9, z + 0.4, z + w - 0.4, i, 0.25, 1);
      if (hash(b.z, k) > 0.25) quad(x - b.side * 1.7, y + 3.1, x, y + 3.95, z + 0.5, z + w - 0.5, i, 0.01, 0.24);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    return g;
  };
  const standing = new THREE.Group(); scene.add(standing);
  buildings.filter(b => !b.falls).forEach(b => standing.add(new THREE.Mesh(fronts(b, [0, 0, 0]), material)));
  bake(standing, 160);
  falling.forEach(f => f.mesh.add(new THREE.Mesh(fronts(f.building, [f.building.x, f.building.y, f.building.z]), material)));
}
/* smoke standing over the city, and a rescue helicopter showing the way */
function createRescue(scene, PHONE){
  const time = { value: 0 }, smoke = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time }, vertexShader: "varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vD = -p.z; gl_Position = projectionMatrix * p; }", fragmentShader: `uniform float time; varying vec2 vUv; varying float vD;
    float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
    void main(){ vec2 u = vUv; float lean = u.y * u.y * 0.3, f = n2(vec2(u.x * 6.0 - lean * 6.0, u.y * 9.0 - time * 0.3)) * 0.6 + n2(vec2(u.x * 14.0, u.y * 20.0 - time * 0.5)) * 0.4, wide = 0.05 + u.y * 0.26;
      float a = smoothstep(wide, wide * 0.3, abs(u.x - 0.32 - lean) + (f - 0.5) * 0.16) * smoothstep(1.0, 0.6, u.y) * smoothstep(0.0, 0.06, u.y);
      vec3 c = mix(vec3(1.0, 0.45, 0.14), mix(vec3(0.16, 0.13, 0.12), vec3(0.62, 0.48, 0.36), f * u.y), smoothstep(0.0, 0.14, u.y));
      gl_FragColor = vec4(mix(c, vec3(0.88, 0.68, 0.48), smoothstep(80.0, 620.0, vD) * 0.8), a * 0.85); }` });
  for (let i = 0; i < (PHONE ? 6 : 12); i++){ const m = new THREE.Mesh(new THREE.PlaneGeometry(80, 130).translate(0, 65, 0), smoke), s = i % 2 ? 1 : -1; m.position.set(s * (62 + hash(i, 3) * 60), 14, -560 + i * (PHONE ? 180 : 90)); m.rotation.y = Math.PI; m.renderOrder = 2; scene.add(m); }
  const craft = new THREE.Group(), paint = (c, e) => new THREE.MeshPhongMaterial({ color: c, flatShading: true, shininess: 60, emissive: e || 0 }), red = paint(0xD8392B, 0x30100c), white = paint(0xF4EFE4, 0x2c2822), dark = paint(0x22282c);
  const part = (g, m, x, y, z, to = craft) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); to.add(o); return o; }, box = (a, b, c) => new THREE.BoxGeometry(a, b, c);
  part(new THREE.SphereGeometry(1.5, 12, 8).scale(1, 0.95, 1.7), red, 0, 0, 0); part(new THREE.SphereGeometry(1.3, 12, 8).scale(1, 0.85, 1.1), dark, 0, 0.15, 1.45); part(box(3.1, 0.5, 2.2), white, 0, -0.1, -0.2);
  part(new THREE.CylinderGeometry(0.22, 0.5, 5.5, 8).rotateX(-Math.PI / 2), red, 0, 0.35, -4.6); part(box(0.16, 1.9, 1), white, 0, 1.1, -7.2); part(box(0.3, 0.9, 0.3), dark, 0, 1.6, 0);
  [-1, 1].forEach(s => { part(box(0.12, 0.12, 4), dark, s * 1.2, -1.9, 0.2); part(box(0.1, 0.9, 0.1), dark, s * 1.1, -1.4, 0.9); part(box(0.1, 0.9, 0.1), dark, s * 1.1, -1.4, -0.7); });
  const blades = new THREE.Group(); blades.position.y = 2.1; [0, Math.PI / 2].forEach(a => { part(box(0.35, 0.06, 11), dark, 0, 0, 0, blades).rotation.y = a; }); craft.add(blades); craft.scale.setScalar(1.5); scene.add(craft);
  let at = START + 60, x = 0, y = 45;
  return { tick(dt, z){
    time.value += dt; blades.rotation.y += dt * 24;
    const to = Math.min(z + 75, TUNNEL - 45), k = Math.min(1, dt * 1.6), high = to > BRIDGE[0] - 60 && to < BRIDGE[1] + 30 ? 62 : 26;   // clear of the bridge towers
    at = Math.abs(to - at) > 200 ? to : at + (to - at) * Math.min(1, dt * 3); x += (roadX(at) + 5 * Math.sin(time.value * 0.7) - x) * k; y += (roadY(at) + high - y) * k;
    craft.position.set(x, y + Math.sin(time.value * 1.7) * 0.5, at); craft.rotation.set(0.16, Math.sin(time.value * 0.5) * 0.15, Math.sin(time.value * 0.7) * -0.1);
  } };
}
export function createCity(scene, route, PHONE, mirror){
  const flat = (hex, extra) => new THREE.MeshPhongMaterial({ color: hex, flatShading: true, shininess: 8, ...extra });
  const steel = flat(0x4a4d50), red = flat(0xB23A24), concrete = flat(0x9a9186), dark = flat(0x2b2724), rockMap = rockPicture(), rock = surface({ map: rockMap, emissive: 0x2c2118, shininess: 4, specular: 0x222018, ...(PHONE ? {} : { bumpMap: rockMap, bumpScale: 0.6 }) }, 60, [photo("cliff", [0.83, 1.1], MEAN.cliff, 0.8, "1.0", PHONE)]), orange = flat(0xF07A1E), white = flat(0xF2EDE2);
  const still = new THREE.Group(); scene.add(still);
  const add = (geo, mat, x, y, z, parent = still) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, l) => new THREE.BoxGeometry(w, h, l);

  const map = streetPicture(PHONE ? 1 : 2), shine = streetShine();
  map.wrapS = shine.wrapS = THREE.ClampToEdgeWrapping;
  const across = "abs(vUv.x - 0.5) * " + (ACROSS * 2).toFixed(1), dry = "(1.0 - 0.8 * smoothstep(0.3, 0.8, texture2D(specularMap, vUv).r))";
  const photos = [photo("asphalt", [ACROSS * 2 / 4, REPEAT / 4], MEAN.asphalt, 0, `step(${across}, ${ROAD.toFixed(2)}) * ${dry}`, PHONE),
    photo("pavement", [ACROSS * 2 / 3, REPEAT / 3], MEAN.pavement, 0, `step(${(ROAD + 0.5).toFixed(2)}, ${across}) * step(${across}, 60.0)`, PHONE)];
  const road = more => surface({ map, specularMap: shine, envMap: mirror, combine: THREE.MixOperation, reflectivity: 0.5, shininess: 40, specular: 0x4a3a2a, ...(PHONE ? {} : { bumpMap: map, bumpScale: 0.05 }), ...more }, 420, photos);
  const deckMat = road({}), { redraw } = createStreet(scene, { roadX, roadY, groundAt }, road({ vertexColors: true, flatShading: true }), (x, y, z, level) => { const deep = Math.min(1, Math.max(0, (level - y) / 7)); return [1 - deep * 0.62, 1 - deep * 0.7, 1 - deep * 0.76]; });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x2C4C58, shininess: 90, specular: 0xFFC58A, envMap: mirror, combine: THREE.MixOperation, reflectivity: 0.45 }));
  sea.position.y = WATER;
  scene.add(sea);
  [[-1600, GAP[0]], [GAP[1], BRIDGE[0]], [BRIDGE[1], 1600]].forEach(([a, b]) => [-1, 1].forEach(s => { add(measured(box(900, 24, b - a), 22), rock, s * 541, -2.2, (a + b) / 2).castShadow = false; }));

  /* standing buildings are one mesh per style; the ones that fall are their own */
  const walls = WALLS.map((w, i) => facade(w, mirror, i, PHONE));
  walls.forEach((mat, style) => {
    const mine = route.buildings.filter(b => !b.falls && b.style === style).map(b => tower(b));
    const m = new THREE.Mesh(solid(mine), mat);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  });
  const falling = route.falls.map(f => {
    const b = f.building, m = new THREE.Mesh(solid([tower(b, true)]), walls[b.style]);
    m.position.set(b.x, b.y, b.z);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return { ...f, mesh: m, age: -1 };
  });
  createShops(scene, route.buildings, falling);
  const rescue = createRescue(scene, PHONE), fires = [-588, -436, -300, -5, 100, 205, 530];
  let fireDue = 0;
  const tick = (dt, { state, effects }) => {
    rescue.tick(dt, state.pos[2]);
    if ((fireDue -= dt) > 0 || !effects) return;
    fireDue = 0.2;
    fires.forEach((z, i) => { if (z > state.pos[2] - 10 && z < state.pos[2] + 130) effects.play("flame", roadX(z) + (i % 2 ? 1 : -1) * 15.2, roadY(z) + 0.4, z, 2.6); });    // burning rubble on the pavement
  };
  /* the far city, lost in the haze */
  const farMap = walls[0].map.clone(); farMap.repeat.set(2, 5); farMap.needsUpdate = true;
  const far = new THREE.InstancedMesh(box(1, 1, 1), new THREE.MeshLambertMaterial({ map: farMap, color: 0xD8C8BC }), 150), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  for (let i = 0, k = 0; i < 150; i++){
    let z; do z = -900 + hash(++k, 3) * 1900; while (!onLand(z - 20) || !onLand(z + 20) || z > 560 && z < 900);
    const h = 28 + hash(i, 5) ** 2 * 120, side = i % 2 ? 1 : -1;
    far.setMatrixAt(i, m4.compose(v.set(side * (100 + hash(i, 7) * 260), 8 + h / 2, z), q.identity(), s3.set(18 + hash(i, 9) * 22, h, 18 + hash(i, 11) * 22)));
  }
  far.frustumCulled = false;
  scene.add(far);

  /* loose concrete, moved by the physics */
  const chunks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), concrete, route.rocks.length);
  route.rocks.forEach((r, i) => chunks.setMatrixAt(i, m4.compose(v.set(r.x, -60, r.z), q.identity(), s3.setScalar(0.01))));    // out of sight until they fall
  chunks.castShadow = true; chunks.frustumCulled = false;
  scene.add(chunks);
  const moveChunk = (i, pos, quat) => { const r = route.rocks[i]; chunks.setMatrixAt(i, m4.compose(v.fromArray(pos), q.fromArray(quat), s3.set(r.sx, r.sy, r.sz))); chunks.instanceMatrix.needsUpdate = true; };

  /* rubble heaps along the walls, palms and street lamps */
  const spread = (geo, mat, places) => {
    const m = new THREE.InstancedMesh(geo, mat, places.length);
    places.forEach(([x, y, z, size, turn], i) => m.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(UP, turn), s3.setScalar(size))));
    m.castShadow = true; m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const along = (from, to, gap, off, size) => { const out = []; for (let z = from; z < to; z += gap) for (const side of [-1, 1]){ const at = z + hash(z, side) * gap * 0.6; if (onLand(at - 3) && onLand(at + 3)) out.push([roadX(at) + side * off(at, side), roadY(at), at, size(at, side), hash(at, 2) * 6.28]); } return out; };
  spread(new THREE.DodecahedronGeometry(1, 0), concrete, along(-770, 590, 5, (z, s) => 17.6 + hash(z, s + 4) * 3, (z, s) => 0.3 + hash(z, s + 9) ** 2 * 1.5));
  const palms = along(-690, 590, 34, () => 13.6, (z, s) => 0.85 + hash(z, s) * 0.4), [stem, crown] = palmShapes();
  const trees = [spread(stem, flat(0x7a6248), palms), spread(crown, flat(0x4d7a35, { side: THREE.DoubleSide }), palms)];
  /* palms go down with the street, and stand again after a restart */
  const redrawAll = (from, to, front) => {
    redraw(from, to, front);
    trees.forEach(m => { palms.forEach(([x, y, z, size, turn], i) => m.setMatrixAt(i, m4.compose(v.set(x, z < front ? -80 : y, z), q.setFromAxisAngle(UP, turn), s3.setScalar(size)))); m.instanceMatrix.needsUpdate = true; });
  };

  /* things the car can send flying */
  const props = [], prop = (x, z, reach, build) => {
    const g = new THREE.Group(); g.position.set(x, roadY(z), z); build(g); bake(g); scene.add(g);
    props.push({ g, reach, heavy: reach > 3, home: g.position.clone(), turn: g.rotation.clone(), vel: null, spin: null });
    return g;
  };
  const barrier = g => { [-1, 1].forEach(s => add(box(0.14, 1.3, 0.14), steel, s * 1.1, 0.65, 0, g)); [0.55, 1.05].forEach(y => { for (let i = 0; i < 6; i++) add(box(0.46, 0.3, 0.1), i % 2 ? white : orange, (i - 2.5) * 0.46, y, 0, g); }); };
  [-640, -470, -212, 60, 545].forEach((z, n) => { for (let i = 0; i < 4; i++) prop(roadX(z) + (n % 2 ? -1 : 1) * (1.2 + i * 2.6), z + (i % 2) * 0.6, 2.4, barrier); });
  const cone = g => { add(new THREE.ConeGeometry(0.34, 1, 8), orange, 0, 0.5, 0, g); add(new THREE.CylinderGeometry(0.2, 0.25, 0.2, 8), white, 0, 0.5, 0, g); };
  [-560, -390, -20, 120, 575].forEach((z, n) => { for (let i = 0; i < 6; i++) prop(roadX(z + i * 5) + (n % 2 ? 1 : -1) * (7.6 - i * 1.1), z + i * 5, 1.9, cone); });
  const bulb = new THREE.MeshBasicMaterial({ color: 0xFFE8B8 });
  const lamp = side => g => { add(new THREE.CylinderGeometry(0.09, 0.14, 7, 6), steel, 0, 3.5, 0, g); add(box(2.6, 0.12, 0.16), steel, -side * 1.2, 6.9, 0, g); add(box(0.7, 0.14, 0.34), bulb, -side * 2.2, 6.8, 0, g); };
  for (let z = -680; z < 590; z += 42) if (onLand(z - 4) && onLand(z + 4)) prop(roadX(z) + (z % 84 ? 1 : -1) * 11.7, z, 1.8, lamp(z % 84 ? 1 : -1)).rotation.z = (hash(z, 1) - 0.5) * 0.35;
  const paints = [0x8c2f2a, 0x2f5a78, 0xd8d3c6, 0x3b3f3c, 0xc48a2c].map(c => flat(c, { shininess: 60 })), glass = flat(0x1d252b, { shininess: 90 });
  const wreck = i => g => {
    add(box(1.9, 0.75, 4.4), paints[i % 5], 0, 0.75, 0, g); add(box(1.65, 0.65, 2.2), glass, 0, 1.4, -0.2, g); add(box(1.55, 0.1, 1.9), paints[i % 5], 0, 1.76, -0.2, g);
    [[-0.9, 1.4], [0.9, 1.4], [-0.9, -1.4], [0.9, -1.4]].forEach(([x, z]) => add(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 10).rotateZ(Math.PI / 2), dark, x, 0.38, z, g));
  };
  [-655, -588, -540, -492, -436, -372, -300, -240, -5, 40, 100, 160, 205, 530, 570].forEach((z, i) => { prop(roadX(z) + (i % 2 ? -1 : 1) * (i < 2 || z === -240 || z === -5 ? 7.7 + hash(i, 1) * 1.3 : 2 + hash(i, 1) * 2.5), z, 3.1, wreck(i)).rotation.y = (hash(i, 2) - 0.5) * 0.9; });
  props.forEach(p => { p.turn.copy(p.g.rotation); });

  /* overhead signs */
  const gantry = (z, text) => {
    const y = roadY(z), x = roadX(z);
    [-12.6, 12.6].forEach(o => add(box(0.5, 10, 0.5), steel, x + o, y + 5, z));
    add(box(25.7, 0.5, 0.5), steel, x, y + 9.8, z);
    const b = board(text, 13, 3.4, "#17603c", "#f4f1e6"); b.position.set(x, y + 7.9, z - 0.35); scene.add(b);
  };
  gantry(-610, "EVACUATION ROUTE\n↑ BAY TUNNEL"); gantry(-345, "HILL STREET\n↑ BAY TUNNEL"); gantry(130, "WATERFRONT\n↑ BRIDGE"); gantry(520, "BAY TUNNEL\n↑ SAFE ZONE");
  route.buildings.filter(b => !b.falls && b.tall > 30).filter((_, i) => i % 5 === 1).forEach((b, i) => {
    const s = board(["HOTEL", "CAFE", "CINEMA", "BOOKS"][i % 4], 7, 2.3, "#1b1216", ["#ff5a4d", "#ffc15a", "#5fe3d0", "#ff8a3d"][i % 4]);
    s.position.set(b.x - b.side * (b.wide / 2 + 3.6), b.y + 12, b.z - b.long / 2 + 1); scene.add(s);
  });
  /* arrows that shoot the car forward */
  const arrows = picture(128, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = "#ffcf4a"; g.lineWidth = 24; for (let i = 0; i < 3; i++){ g.beginPath(); g.moveTo(14, 40 + i * 82); g.lineTo(w / 2, 90 + i * 82 - 74); g.lineTo(w - 14, 40 + i * 82); g.stroke(); } }, false);
  BOOSTS.forEach(([z]) => {
    const g = new THREE.PlaneGeometry(9, 15, 1, 10).rotateX(-Math.PI / 2).rotateY(Math.PI), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, roadY(z + p.getZ(i)) + 0.07);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: arrows, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); m.position.set(roadX(z), 0, z); scene.add(m);
  });
  /* torn edges of the street, over the water */
  [[GAP[0], 1], [GAP[1], -1], [BRIDGE[1], -1]].forEach(([z, dir]) => { for (let i = 0; i < 13; i++){
    const x = roadX(z) + (i - 6) * 3, y = roadY(z), out = 0.6 + hash(i, z) * 2.4, slab = add(box(2.9, 0.7, out * 2), concrete, x, y - 0.75 - hash(i, 3) * 0.7, z + dir * out * 0.6);
    slab.rotation.x = dir * (0.1 + hash(i, 8) * 0.45);
    for (let k = 0; k < 2; k++) add(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 4).rotateX(Math.PI / 2 + hash(i, k) - 0.5), dark, x + k - 0.5, y - 1, z + dir * (out + 1));
  } });

  /* ── the red bridge ── */
  const [b0, b1] = BRIDGE, towers = [b0 + 62, b1 - 62], top = 62;
  const deck = route.deck.map(d => {
    const g = new THREE.Group(), long = d.z1 - d.z0, mid = (d.y0 + d.y1) / 2, road = new THREE.PlaneGeometry(23.9, long + 0.06).rotateX(-Math.PI / 2), uv = road.attributes.uv, p = road.attributes.position;
    for (let i = 0; i < uv.count; i++){ uv.setXY(i, p.getX(i) / ACROSS * 0.5 + 0.5, (p.getZ(i) + d.z0) / REPEAT); p.setY(i, (p.getZ(i) < 0 ? d.y0 : d.y1) - mid + 0.02); }
    const top = new THREE.Mesh(road, deckMat); top.receiveShadow = true; g.add(top);
    const tilt = Math.atan2(d.y0 - d.y1, long);
    add(box(24, 1.5, long), red, 0, -0.8, 0, g).rotation.x = tilt;
    [-1, 1].forEach(s => { add(box(0.35, 0.3, long), red, s * 11.6, 1.5, 0, g).rotation.x = tilt; for (let k = 0; k < 4; k++) add(box(0.2, 1.5, 0.2), red, s * 11.6, 0.75, (k - 1.5) * long / 4, g); });
    g.position.set(0, mid, (d.z0 + d.z1) / 2); bake(g); scene.add(g);
    return { g, end: d.z1, home: g.position.clone(), vel: 0, lean: (hash(d.z0, 1) - 0.5) * 0.6 };
  });
  const cableY = z => z < towers[0] ? 13 + (top - 13) * ((z - b0) / 62) ** 1.6 : z > towers[1] ? 13 + (top - 13) * ((b1 - z) / 62) ** 1.6 : 24 + (top - 24) * (Math.abs(z - (b0 + b1) / 2) / ((towers[1] - towers[0]) / 2)) ** 2;
  towers.forEach((z, t) => {
    const g = new THREE.Group(); g.position.set(0, -14, z); if (t) g.rotation.z = 0.035;
    [-1, 1].forEach(s => { add(box(3, 48, 4), red, s * 13.6, 24, 0, g); add(box(2.3, 29, 3.1), red, s * 13.6, 62, 0, g); });
    [46, 58, 69, 75.5].forEach(y => add(box(29, 3, 2.4), red, 0, y, 0, g));
    bake(g);
    scene.add(g);
  });
  [-1, 1].forEach(s => {
    const line = []; for (let z = b0; z <= b1 + 0.1; z += 4) line.push(new THREE.Vector3(s * 12.6, cableY(z), z));
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 90, 0.42, 6), red, 0, 0, 0);
    for (let z = b0 + 8; z < b1; z += 8){
      const low = roadY(z), high = cableY(z), cut = hash(z, s) < 0.2;      // some have snapped and hang loose
      const h = add(new THREE.CylinderGeometry(0.09, 0.09, (high - low) * (cut ? 0.6 : 1), 4), red, s * 12.6 + (cut ? s * 1.2 : 0), cut ? high - (high - low) * 0.3 : (high + low) / 2, z);
      if (cut) h.rotation.z = s * 0.12;
    }
  });

  /* ── the hill, and the way into it ── */
  const [hill, lining] = tunnelShapes(150);
  add(hill, rock, 0, roadY(TUNNEL), TUNNEL + 3);
  add(lining, flat(0xb3aa9b, PHONE ? { emissive: 0x3a3022 } : {}), 0, roadY(TUNNEL), TUNNEL - 1);
  const name = board("BAY TUNNEL", 17, 2.9, "#1d2a2e", "#ffd98a", 0.72); name.position.set(0, roadY(TUNNEL) + 13.2, TUNNEL - 1.2); scene.add(name);
  const safe = board("SAFE ZONE", 12, 2, "#0f5e3a", "#eafff2", 0.74); safe.position.set(0, roadY(TUNNEL) + 8.8, SAFE + 8); scene.add(safe);
  for (let z = TUNNEL + 8; z < 780; z += 11) [-1, 1].forEach(s => { add(box(0.2, 0.35, 4.6), bulb, s * 9.9, roadY(z) + 6.2, z).castShadow = false; });
  if (!PHONE) [TUNNEL + 22, TUNNEL + 80].forEach(z => { const l = new THREE.PointLight(0xFFD9A0, 0.9, 70, 1.3); l.position.set(0, roadY(z) + 8, z); scene.add(l); });
  add(box(24, 16, 1), concrete, 0, roadY(778) + 7, 779);
  for (let z = 596; z < TUNNEL; z += 5.5) [-1, 1].forEach(s => { const b = add(box(0.7, 1.3, 5.3), white, s * (wallAt(z + 2.7) + 0.4), roadY(z) + 0.65, z + 2.7); b.rotation.y = -s * 0.19; });

  bake(still, 160);
  const reset = () => { props.forEach(p => { p.vel = null; p.g.position.copy(p.home); p.g.rotation.copy(p.turn); }); deck.forEach(d => { d.vel = 0; d.g.position.copy(d.home); d.g.rotation.set(0, 0, 0); d.g.visible = true; }); };
  return { redraw: redrawAll, falling, moveChunk, props, deck, sea, reset, tick, draw(dt, camera){ props.forEach(p => { p.g.visible = p.g.position.z - camera.position.z < 300; }); } };
}
