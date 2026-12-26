/* Inferno Road: rain, night and a volcano. The way is in inferno-route.js, the game itself in run.js; this is what it looks like and what falls from the sky. */
import * as way from "./inferno-route.js";
import { picture, speckle, crack, surface, photo, puddles, MEAN, ACROSS, REPEAT, createStreet, palmShapes, tunnelShapes, board, bake } from "./city.js";
import { startRun } from "./run.js";
const { THREE } = window, { START, GAP, TUNNEL, SAFE, LAVA, FIELD, ROAD, BOOSTS, hash, onLand, inTunnel, roadX, roadY, groundAt, wallAt } = way;
const HAZE = new THREE.Color(0x4a2f3e), NOISE = `
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
  float fbm(vec2 p){ return n2(p) * 0.5 + n2(p * 2.1 + 7.0) * 0.27 + n2(p * 4.3) * 0.15 + n2(p * 8.9) * 0.08; }
  float rough(vec2 p){ return n2(p) * 0.62 + n2(p * 2.3 + 7.0) * 0.38; }`;
const time = { value: 0 }, flash = { value: 0 };
const shader = (fragmentShader, more = {}) => new THREE.ShaderMaterial({ fog: false, ...more, uniforms: { time, flash, haze: { value: HAZE }, ...more.uniforms }, vertexShader: more.vertexShader || "varying vec3 vP; varying vec2 vUv; void main(){ vP = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "uniform float time, flash; uniform vec3 haze;" + NOISE + fragmentShader });

/* ── sky and volcano: they travel with the camera, the volcano sliding past as the road goes by ── */
function setting(scene, renderer, PHONE, CALM){
  scene.fog = new THREE.Fog(HAZE, 60, 760); scene.background = HAZE;
  const toSun = new THREE.Vector3(0.3, 0.3, 0.9).normalize(), sun = new THREE.DirectionalLight(0xFF9A5C, 1.25), sky = new THREE.Group(), hemi = new THREE.HemisphereLight(0xA9AEE6, 0x6a3c30, 1.05);
  scene.add(sun, sun.target, hemi, sky);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), shader(`uniform vec3 fire; varying vec3 vP; void main(){
      vec3 d = normalize(vP); float h = max(d.y, 0.0), s = max(dot(normalize(vec3(d.x, d.y * 0.6, d.z)), normalize(vec3(fire.x, 0.12, fire.z))), 0.0);
      vec3 c = mix(haze * 1.25, vec3(0.1, 0.1, 0.2), pow(clamp(h * 1.9, 0.0, 1.0), 0.6)) + vec3(0.62, 0.22, 0.06) * pow(s, 5.0) * (1.0 - h);
      vec2 p = d.xz / (h + 0.18) + time * 0.012; float t = smoothstep(0.38, 0.72, fbm(p * 1.4)) * smoothstep(0.02, 0.2, h);
      c = mix(c, vec3(0.17, 0.14, 0.2) + vec3(0.85, 0.33, 0.1) * pow(s, 3.0) * (0.4 + 0.6 * fbm(p * 3.0)), t * 0.85) + vec3(0.5, 0.45, 0.65) * flash * (0.25 + t);
      gl_FragColor = vec4(mix(c, haze * 0.5, smoothstep(0.0, -0.1, d.y)), 1.0); }`, { side: THREE.BackSide, depthWrite: false, uniforms: { fire: { value: toSun } }, vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }" }));     // painted after the world, at the far end
  dome.renderOrder = 1; sky.add(dome);

  const mount = new THREE.Group(), HIGH = 250, cone = new THREE.CylinderGeometry(34, 370, HIGH, PHONE ? 60 : 110, PHONE ? 26 : 50, true).translate(0, HIGH / 2, 0), p = cone.attributes.position;
  for (let i = 0; i < p.count; i++){                         // steeper towards the top, with ridges running down
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), t = y / HIGH, k = (1 - 0.42 * Math.sin(t * Math.PI)) * (1 + (1 - t) * 0.1 * Math.sin(a * 9 + t * 5) + 0.05 * Math.sin(a * 23 - t * 9));
    p.setXYZ(i, x * k, y + (t > 0.97 ? 7 * Math.sin(a * 5) : 0), z * k);
  }
  cone.computeVertexNormals();
  const rock = new THREE.Mesh(cone, shader(`varying vec3 vP, vN; void main(){
      float a = atan(vP.z, vP.x), h = vP.y / ${HIGH}.0, bend = fbm(vec2(a * 5.0, h * 5.0)) * 0.9;
      float vein = abs(fract(a * 2.6 + bend) - 0.5), lava = smoothstep(0.075 * (0.35 + h), 0.0, vein) * smoothstep(0.02 + 0.5 * n2(vec2(floor(a * 2.6 + bend), 3.0)), 0.9, h);
      lava = max(lava, smoothstep(0.9, 1.0, h + 0.05 * fbm(vec2(a * 9.0, 1.0))));
      float run = 0.55 + 0.6 * fbm(vec2(a * 30.0, h * 16.0 + time * 0.5));
      vec3 c = vec3(0.17, 0.12, 0.13) * (0.45 + 0.75 * fbm(vec2(a * 24.0, h * 20.0))) * (0.6 + 0.5 * max(0.0, vN.y)) + vec3(0.5, 0.15, 0.04) * pow(h, 2.5) * 0.7 + vec3(0.3, 0.3, 0.42) * flash;
      c += vec3(0.7, 0.18, 0.03) * smoothstep(0.32, 0.0, vein) * h * 0.4;
      c = mix(c, vec3(1.9, 0.62, 0.12) * run, lava);
      gl_FragColor = vec4(mix(c, haze * 1.15, smoothstep(0.42, 0.0, h) * 0.9), 1.0); }`, { depthWrite: false, vertexShader: "varying vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }" }));
  rock.renderOrder = 2;
  const plume = new THREE.Mesh(new THREE.PlaneGeometry(560, 460).translate(0, 200, 0), shader(`varying vec2 vUv; void main(){
      vec2 u = vUv - vec2(0.5, 0.0); float lean = u.y * u.y * 0.35, wide = 0.05 + u.y * 0.42, f = fbm(vec2(u.x * 7.0 - lean * 7.0, u.y * 6.0 - time * 0.16) + fbm(vec2(u.x * 9.0, u.y * 9.0 - time * 0.22)));
      float a = smoothstep(wide, wide * 0.35, abs(u.x - lean) + (f - 0.5) * 0.22) * smoothstep(1.0, 0.55, u.y) * smoothstep(0.0, 0.05, u.y);
      vec3 c = mix(vec3(1.5, 0.5, 0.12), vec3(0.2, 0.15, 0.19), smoothstep(0.02, 0.42, u.y + (f - 0.5) * 0.3)) * (0.55 + f * 0.8) + vec3(0.6, 0.55, 0.8) * flash;
      gl_FragColor = vec4(c, a * 0.93); }`, { transparent: true, depthWrite: false }));
  plume.position.y = HIGH - 14; plume.renderOrder = -8;
  /* glowing stones thrown out of the crater */
  const N = PHONE ? 220 : 620, seeds = new THREE.BufferGeometry();
  seeds.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3).map(() => Math.random()), 3));
  const sparks = new THREE.Points(seeds, shader(`varying float vT; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(mix(vec3(2.2, 1.3, 0.5), vec3(1.4, 0.3, 0.05), vT) * (1.0 - d), (1.0 - vT) * (1.0 - d)); }`, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float time; varying float vT; void main(){ float t = fract(time * (0.12 + 0.1 * position.y) + position.x); vT = t; float a = position.z * 6.2832, s = position.y * 46.0 + 8.0, T = t * 7.0;
      vec3 q = vec3(cos(a) * s * T * 0.42, (34.0 + 50.0 * fract(position.x * 7.0)) * T - 10.5 * T * T, sin(a) * s * T * 0.42); gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.0); gl_PointSize = 2.5 + 4.5 * fract(position.x * 31.0); }` }));
  sparks.position.y = HIGH - 5; sparks.renderOrder = -6; sparks.frustumCulled = false;
  const bolt = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xE9DDFF, fog: false, transparent: true, depthWrite: false })); bolt.renderOrder = -6; bolt.frustumCulled = false;
  mount.add(rock, plume, sparks, bolt); sky.add(mount);

  let due = 4;
  function follow(camera, dt, z){
    time.value += dt;
    sky.position.copy(camera.position);
    const t = Math.min(1, Math.max(0, (z - START) / (SAFE - START)));
    mount.position.set(70 + t * t * 430, -camera.position.y - 6, 660 - t * t * 330);
    plume.rotation.y = Math.atan2(-mount.position.x, -mount.position.z);
    toSun.set(mount.position.x, 200, mount.position.z).normalize();
    if (CALM) return;                                        // no lightning for people who asked for less motion
    flash.value = Math.max(0, flash.value - dt * 3.2);
    hemi.intensity = 1.05 + flash.value * 0.5; bolt.material.opacity = Math.min(1, flash.value * 2);
    if ((due -= dt) < 0){
      due = 5 + Math.random() * 6; flash.value = 0.7;
      const pts = []; let x = (Math.random() - 0.5) * 60; for (let y = 190; y >= 0; y -= 12){ pts.push(new THREE.Vector3(x, HIGH + y, -30)); x += (Math.random() - 0.5) * 26; }
      bolt.geometry.setFromPoints(pts);
    }
  }
  follow({ position: new THREE.Vector3(0, 14, 0) }, 0, START);
  return { sun, toSun, sunlight: 0.55, follow };
}

/* ── the road and everything along it ── */
const tarmac = sharp => picture(1024, 1024, (g, w, h) => {
  const X = m => (m / ACROSS * 0.5 + 0.5) * w, Y = m => m / REPEAT * h;
  g.fillStyle = "#4b423d"; g.fillRect(0, 0, w, h); speckle(g, w, h, 6000, ["#3c3532", "#5a4f48", "#322c2a"]);
  g.fillStyle = "#3a3a40"; g.fillRect(X(-ROAD), 0, X(ROAD) - X(-ROAD), h);
  g.save(); g.beginPath(); g.rect(X(-ROAD), 0, X(ROAD) - X(-ROAD), h); g.clip();
  speckle(g, w, h, 12000, ["#303036", "#44444b", "#4b4a4e"]);
  g.fillStyle = "#d79a2a"; [-0.32, 0.14].forEach(m => g.fillRect(X(m), 0, X(0.18) - X(0), h));
  g.fillStyle = "#d9d6d0"; [-5.3, 5.3].forEach(m => { for (let d = 1; d < REPEAT; d += 8) g.fillRect(X(m - 0.1), Y(d), X(0.2) - X(0), Y(3.6)); }); [-9.7, 9.7].forEach(m => g.fillRect(X(m - 0.1), 0, X(0.2) - X(0), h));
  g.strokeStyle = "#1a191c"; for (let i = 0; i < 7; i++) crack(g, X(-ROAD + Math.random() * 21), Math.random() * h, 11, 15, 1.5);
  g.restore();
}, true, sharp);
const wetness = () => picture(1024, 1024, (g, w, h) => {
  const X = m => (m / ACROSS * 0.5 + 0.5) * w;
  g.fillStyle = "#161616"; g.fillRect(0, 0, w, h); g.fillStyle = "#6a6a6a"; g.fillRect(X(-ROAD), 0, X(ROAD) - X(-ROAD), h);
  for (let i = 0; i < 90; i++){ const x = X(-ROAD + Math.random() * 21), y = Math.random() * h, r = 20 + Math.random() * 60, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, `rgba(${i % 2 ? "0,0,0" : "255,255,255"},.22)`); s.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
  puddles(g, X, "rgba(255,255,255,.35)", "rgba(255,255,255,0)");
});
const molten = `varying vec3 vW; void main(){ vec2 p = vW.xz * 0.055; float slow = time * 0.05;
    float w = fbm(p + vec2(slow, slow * 0.6) + fbm(p * 1.7 - slow)), crust = smoothstep(0.36, 0.62, w), seam = smoothstep(0.07, 0.0, abs(fbm(p * 2.3 + w * 1.6 - slow * 0.8) - 0.48));
    vec3 hot = mix(vec3(1.0, 0.2, 0.02), vec3(1.7, 0.78, 0.18), smoothstep(0.42, 0.2, w)), c = mix(hot, vec3(0.11, 0.045, 0.04) * (0.6 + n2(vW.xz * 0.9)), crust);
    c = mix(c, vec3(1.7, 0.5, 0.08), seam * (0.35 + 0.65 * crust)) * (0.92 + 0.12 * sin(time * 1.3 + w * 9.0));
    gl_FragColor = vec4(mix(c, haze + vec3(0.3, 0.08, 0.0), smoothstep(120.0, 720.0, distance(cameraPosition, vW))), 1.0); }`;
const WORLD = "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";

function build(scene, route, PHONE, mirror, CALM){
  const flat = (hex, more) => new THREE.MeshPhongMaterial({ color: hex, flatShading: true, shininess: 12, ...more }), box = (w, h, l) => new THREE.BoxGeometry(w, h, l);
  const still = new THREE.Group(); scene.add(still);
  const add = (geo, mat, x, y, z, parent = still) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const glow = (hex, k = 1) => { const m = new THREE.MeshBasicMaterial({ fog: false }); m.color.setHex(hex).multiplyScalar(k); return m; };
  const map = tarmac(PHONE ? 1 : 2), shine = wetness(), off = `abs(vUv.x - 0.5) * ${(ACROSS * 2).toFixed(1)}`;
  map.wrapS = shine.wrapS = THREE.ClampToEdgeWrapping;
  const ground = surface({ map, specularMap: shine, envMap: mirror, combine: THREE.MixOperation, reflectivity: 0.95, shininess: 70, specular: 0xb0622c, vertexColors: true, flatShading: true }, 420, [
    photo("asphalt", [ACROSS * 2 / 4, REPEAT / 4], MEAN.asphalt, 0, `step(${off}, ${ROAD.toFixed(2)})`, PHONE),
    photo("cliff", [ACROSS * 2 / 11, REPEAT / 11], MEAN.cliff.map(v => v * 1.0), 0.12, `smoothstep(${(ROAD + 0.6).toFixed(2)}, ${(ROAD + 2.5).toFixed(2)}, ${off})`, PHONE)]);
  const { redraw } = createStreet(scene, way, ground, (x, y, z, level) => {       // lava light on everything low and near it
    const hot = z > FIELD[0] - 20 && z < FIELD[1] + 10 && y < level - 0.5 ? Math.max(0, 1 - (y - LAVA + 1) / 5) : 0, dim = y < level - 7 && !hot ? 0.6 : 1;
    return [dim + hot * 2.2, dim + hot * 0.35, dim];
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x182838, shininess: 90, specular: 0xFF9A5A, envMap: mirror, combine: THREE.MixOperation, reflectivity: 0.4 }));
  scene.add(sea);
  /* the lava field, dipping into the sea at both ends; and the flow that follows the car */
  const lake = new THREE.PlaneGeometry(1500, FIELD[1] - FIELD[0] + 40, 1, 24).rotateX(-Math.PI / 2), lp = lake.attributes.position, half = (FIELD[1] - FIELD[0] + 40) / 2;
  for (let i = 0; i < lp.count; i++) lp.setY(i, half - Math.abs(lp.getZ(i)) < 20 ? -9 : 0);
  const hot = shader(PHONE ? molten.replaceAll("fbm(", "rough(") : molten, { vertexShader: WORLD });
  const field = new THREE.Mesh(lake, hot); field.position.set(0, LAVA, (FIELD[0] + FIELD[1]) / 2); scene.add(field);
  const flow = new THREE.Mesh(new THREE.PlaneGeometry(40, 170).rotateX(-Math.PI / 2), hot); scene.add(flow);

  /* guard rails, reflector posts, palms, black boulders */
  const steel = flat(0x8a8f96, { shininess: 80, specular: 0xC07040 }), dark = flat(0x23201f), red = glow(0xFF3B22, 1.3);
  for (let z = -770; z < 775; z += 6){
    if (!onLand(z) || !onLand(z + 6) || inTunnel(z) || inTunnel(z + 6)) continue;
    for (const s of [-1, 1]){
      const a = new THREE.Vector3(roadX(z) + s * (wallAt(z) - 0.5), roadY(z), z), b = new THREE.Vector3(roadX(z + 6) + s * (wallAt(z + 6) - 0.5), roadY(z + 6), z + 6), mid = a.clone().add(b).multiplyScalar(0.5);
      const rail = add(box(0.08, 0.34, a.distanceTo(b) + 0.05), steel, mid.x, mid.y + 0.75, mid.z); rail.lookAt(b.x, b.y + 0.75, b.z);
      add(box(0.14, 0.9, 0.14), dark, a.x + s * 0.1, a.y + 0.4, a.z);
      if (z % 12 === 0) add(box(0.1, 0.12, 0.05), red, a.x - s * 0.06, a.y + 0.98, a.z).castShadow = false;
    }
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const spread = (geo, mat, places) => { const m = new THREE.InstancedMesh(geo, mat, places.length); places.forEach(([x, y, z, size, turn], i) => m.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(UP, turn), s3.setScalar(size)))); m.castShadow = true; m.frustumCulled = false; scene.add(m); };
  const trees = [], stones = [];
  for (let z = -760, i = 0; z < 780; z += 9, i++) for (const s of [-1, 1]){
    if (z > TUNNEL[0] - 30 && z < TUNNEL[1] + 30) continue;
    const at = z + hash(z, s) * 8, lava = at > FIELD[0] - 30 && at < FIELD[1] + 20, x = roadX(at) + s * (17 + hash(at, s + 2) * (lava ? 40 : 7));
    if (!lava && hash(i, s + 5) < 0.62) trees.push([x, groundAt(x, at) - 0.3, at, 0.8 + hash(at, 9) * 0.55, hash(at, 4) * 6.3]);
    else stones.push([x, lava ? LAVA - 0.3 : groundAt(x, at), at, 0.8 + hash(at, 6) ** 2 * 3.4, hash(at, 7) * 6.3]);
  }
  const [stem, crown] = palmShapes();
  spread(stem, flat(0x5a4636), trees); spread(crown, flat(0x35632f, { side: THREE.DoubleSide }), trees); spread(new THREE.DodecahedronGeometry(1, 0), flat(0x2e2725), stones);

  /* boost arrows, torn edges, signs */
  const arrows = picture(128, 256, (g, w) => { g.strokeStyle = "#5ff0e0"; g.lineWidth = 24; for (let i = 0; i < 3; i++){ g.beginPath(); g.moveTo(14, 40 + i * 82); g.lineTo(w / 2, 16 + i * 82); g.lineTo(w - 14, 40 + i * 82); g.stroke(); } }, false);
  BOOSTS.forEach(([z]) => {
    const g = new THREE.PlaneGeometry(9, 15, 1, 10).rotateX(-Math.PI / 2).rotateY(Math.PI), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, roadY(z + p.getZ(i)) + 0.07);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: arrows, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); m.position.set(roadX(z), 0, z); scene.add(m);
  });
  [[GAP[0], 1], [GAP[1], -1]].forEach(([z, dir]) => { add(box(35, 18, 2.4), dark, 0, roadY(z) - 10, z + dir * 3); for (let i = 0; i < 11; i++){ const out = 0.6 + hash(i, z) * 2.4; add(box(2.9, 0.9, out * 2), dark, (i - 5) * 3, roadY(z) - 0.8 - hash(i, 3) * 0.7, z + dir * out * 0.6).rotation.x = dir * (0.1 + hash(i, 8) * 0.45); } });
  const gantry = (z, text, ink = "#ffd9a0") => {
    [-12.4, 12.4].forEach(o => add(box(0.4, 9, 0.4), dark, roadX(z) + o, roadY(z) + 4.5, z)); add(box(25.2, 0.4, 0.4), dark, roadX(z), roadY(z) + 8.9, z);
    const b = board(text, 12, 3, "#20151a", ink); b.position.set(roadX(z), roadY(z) + 7.1, z - 0.3); scene.add(b);
  };
  gantry(-600, "INFERNO ROAD\n↑ LIGHTHOUSE"); gantry(-330, "LAVA AHEAD\nDO NOT STOP", "#ff8a5c"); gantry(SAFE, "SAFE HARBOUR", "#8ff5d8");

  /* ── the neon tunnel ── */
  const long = TUNNEL[1] - TUNNEL[0], [hill, lining] = tunnelShapes(long), base = roadY(TUNNEL[0]);
  add(hill, surface({ color: 0xffffff, map: picture(4, 4, g => { g.fillStyle = "#4b3c36"; g.fillRect(0, 0, 4, 4); }), shininess: 6, specular: 0x331a10 }, 60, [photo("cliff", [1.3, 1.5], MEAN.cliff, 0.25, "1.0", PHONE)]), 0, base, TUNNEL[0]);
  add(lining, flat(0x3a3f4c, { shininess: 70, specular: 0x8899bb, emissive: 0x0b0c14 }), 0, base, TUNNEL[0] - 1);
  /* loose rock along the rim of the hill, so it is not a clean cut-out */
  const crag = [];
  for (let i = 0; i < 60; i++){
    const x = (hash(i, 31) - 0.5) * 230, y = 64 - (x / 19) ** 2, r = 7 + hash(i, 33) * 8;
    if (Math.abs(x) > 13 + r || y > 14 + r) crag.push([x, base + y, TUNNEL[0] + 4 + r * 0.5, r, hash(i, 34) * 6.3]);
  }
  spread(new THREE.DodecahedronGeometry(1, 0), flat(0x3a302c), crag);
  const ring = new THREE.TorusGeometry(10.35, 0.13, 6, 40, Math.PI).toNonIndexed(), leg = box(0.26, 5, 0.26), neon = [glow(0xFF2E4D, 1.25), glow(0x22D8FF, 1.1)];
  for (let i = 0, z = TUNNEL[0] + 5; z < TUNNEL[1]; z += 12, i++){
    const m = neon[i % 2], r = add(ring, m, 0, base + 5, z); r.scale.y = 0.53; r.castShadow = false;
    [-1, 1].forEach(s => { add(leg, m, s * 10.35, base + 2.5, z).castShadow = false; });
  }
  [-1, 1].forEach(s => { add(box(0.12, 0.12, long), neon[1], s * 10.5, base + 0.5, (TUNNEL[0] + TUNNEL[1]) / 2).castShadow = false; });
  if (!PHONE) [[0.2, 0xFF3355], [0.5, 0x33CCFF], [0.8, 0xFF3355]].forEach(([t, c]) => { const l = new THREE.PointLight(c, 1.5, 75, 1.2); l.position.set(0, base + 8, TUNNEL[0] + long * t); scene.add(l); });

  /* ── the lighthouse at the end ── */
  const LZ = SAFE + 70, LX = roadX(LZ) - 46, tower = new THREE.Group(), white = flat(0xe8e0d4), stripe = flat(0xb5342a);
  add(new THREE.DodecahedronGeometry(17, 0), dark, LX, -2, LZ);
  for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(3.4 - i * 0.28 - 0.28, 3.4 - i * 0.28, 5, 20), i % 2 ? stripe : white, 0, 2.5 + i * 5, 0, tower);
  add(new THREE.CylinderGeometry(2.6, 2.6, 0.5, 20), dark, 0, 30.2, 0, tower); add(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 16), glow(0xFFF0C8, 1.4), 0, 31.8, 0, tower); add(new THREE.ConeGeometry(2.2, 2, 16), stripe, 0, 34, 0, tower);
  bake(tower); tower.position.set(LX, 11, LZ); scene.add(tower);
  const beamShape = new THREE.CylinderGeometry(14, 0.9, 260, 20, 1, true).translate(0, 130, 0).rotateX(Math.PI / 2);
  const beam = new THREE.Mesh(beamShape, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: "varying float vZ; void main(){ vZ = position.z / 260.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "varying float vZ; void main(){ gl_FragColor = vec4(vec3(1.0, 0.88, 0.62) * 0.2 * pow(1.0 - vZ, 1.5), 1.0); }" }));
  beam.position.set(LX, 42.8, LZ); scene.add(beam);
  bake(still, 160);

  /* ── rain ── */
  const DROPS = CALM ? 200 : PHONE ? 500 : 1500, REACH = 26, rainAt = new Float32Array(DROPS * 6), spots = Array.from({ length: DROPS }, () => [0, 0, 0].map(() => (Math.random() - 0.5) * REACH * 2));
  const rain = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(rainAt, 3)), new THREE.LineBasicMaterial({ color: 0xB9C4DD, transparent: true, opacity: 0.3, depthWrite: false }));
  rain.frustumCulled = false; scene.add(rain);
  /* headlight pool, and the tail lights' long reflections on the wet road */
  const lamp = new THREE.SpotLight(0xFFEBCB, 1.5, 75, 0.5, 0.65, 1); scene.add(lamp, lamp.target);
  const streakMap = picture(64, 256, (g, w, h) => { const d = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){ const a = Math.max(0, 1 - Math.abs(x / w - 0.5) * 2) ** 2 * (y / h) ** 1.6; d.data.set([255, 255, 255, a * 255], (y * w + x) * 4); } g.putImageData(d, 0, 0); }, false);
  const streaks = [-0.68, 0.68].map(x => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 6.5).rotateX(-Math.PI / 2).translate(x, 0.02, -5.4), new THREE.MeshBasicMaterial({ map: streakMap, color: 0xFF2A14, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.DoubleSide })); m.frustumCulled = false; scene.add(m); return m; });

  /* ── burning stones: a glowing ring shows where each one lands, two seconds before it does ── */
  const WARNING = 2, ringMap = picture(128, 128, (g, w) => { g.strokeStyle = "#fff"; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.stroke(); const s = g.createRadialGradient(64, 64, 0, 64, 64, 54); s.addColorStop(0, "rgba(255,255,255,.65)"); s.addColorStop(1, "rgba(255,255,255,.1)"); g.fillStyle = s; g.fill(); }, false);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xFF5A1E, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const bombs = Array.from({ length: 6 }, () => {
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), glow(0xFF7A22, 1.5)), mark = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringMap, color: 0xFF5A1E, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 }));
    const tail = new THREE.Mesh(new THREE.ConeGeometry(1.3, 15, 8, 1, true).translate(0, 7.5, 0), new THREE.MeshBasicMaterial({ color: 0xFF6A1A, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
    mark.add(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 14, 8, 1, true).translate(0, 7, 0), beaconMat));      // seen from far away and from the driver's seat
    stone.visible = mark.visible = tail.visible = false; scene.add(stone, mark, tail);
    return { stone, mark, tail, age: -1, to: new THREE.Vector3(), from: new THREE.Vector3() };
  });
  let due = 5, turn = 0, hits = 0;
  const past = new THREE.Vector3();
  function throwStones(dt, world){
    const { state } = world, z = state.pos[2];
    if (world.running && (due -= dt) < 0 && state.speed > 6){
      due = 1.15 + Math.random() * 0.9;
      const at = z + Math.max(16, state.speed * WARNING) + (Math.random() - 0.5) * 6, b = bombs.find(k => k.age < 0);
      if (b && at < SAFE - 25 && !(at > TUNNEL[0] - 25 && at < TUNNEL[1] + 40)){
        const calm = at > GAP[0] - 130 && at < GAP[1] + 45, lane = calm ? (turn % 2 ? 1 : -1) * 30 : (turn % 3 - 1) * 6 + (Math.random() - 0.5) * 3, x = roadX(at) + lane;   // never on the ramp or the landing
        turn++; b.age = 0; b.calm = calm;
        b.to.set(x, calm ? Math.max(LAVA, groundAt(x, at)) : roadY(at), at); b.from.set(x + 60, b.to.y + 150, at + 110);
        b.mark.position.copy(b.to).y += 0.12;
      }
    }
    bombs.forEach(b => {
      if (b.age < 0) return;
      b.age += dt;
      const t = b.age / WARNING, f = Math.max(0, (t - 0.35) / 0.65);
      b.mark.visible = !b.calm; b.mark.material.opacity = Math.min(1, t * 8) * (0.75 + 0.25 * Math.sin(b.age * 14)); b.mark.scale.setScalar(1.5 - t * 0.31);
      b.stone.visible = b.tail.visible = f > 0;
      past.copy(b.from).lerp(b.to, f * f); b.stone.position.copy(past); b.stone.rotation.set(b.age * 5, b.age * 3, 0);
      b.tail.position.copy(past); b.tail.quaternion.setFromUnitVectors(UP, v.copy(b.from).sub(b.to).normalize());
      if (t < 1) return;
      b.age = -1; b.stone.visible = b.mark.visible = b.tail.visible = false;
      const near = Math.hypot(state.pos[0] - b.to.x, state.pos[2] - b.to.z);
      if (near < 130){
        if (world.effects) world.effects.explode(b.to.x, b.to.y + 0.6, b.to.z, near < 25 ? 0.5 : 0.95);
        world.sound.boom(near < 40 ? 1.1 : 0.5); world.shake(0.75 * Math.max(0, 1 - near / 60));
        world.clouds.add(b.to.x, b.to.y + 1, b.to.z, 0, 0, 2.4, false);
      }
      if (near < 4.5 && !state.air){ hits++; world.physics.slow(0.6); world.toast("", "Direct hit!", "Steer around the orange circles", 1500); world.sound.say("Watch the orange circles!"); }
    });
  }
  const turnTo = new THREE.Quaternion();
  return { redraw, falling: [], props: [], deck: [], moveChunk(){}, hits: () => hits, reset(all){ due = 5; if (all) hits = 0; bombs.forEach(b => { b.age = -1; b.stone.visible = b.mark.visible = b.tail.visible = false; }); },
    tick(dt, world){ throwStones(dt, world); flow.position.set(roadX(world.front), roadY(world.front) - 2.6, world.front - 86); flow.visible = onLand(world.front); },
    draw(dt, camera, state){
      const c = camera.position.toArray(), roof = c[2] > TUNNEL[0] + 2 && c[2] < TUNNEL[1] - 2;
      rain.visible = !roof;
      if (!roof) spots.forEach((s, i) => {
        for (let k = 0; k < 3; k++){ let n = s[k] - (k === 1 ? 30 : 3.5) * dt - c[k]; n -= Math.floor((n + REACH) / (REACH * 2)) * REACH * 2; s[k] = n + c[k]; }
        const o = i * 6; rainAt[o] = s[0]; rainAt[o + 1] = s[1]; rainAt[o + 2] = s[2]; rainAt[o + 3] = s[0] + 0.09; rainAt[o + 4] = s[1] + 0.85; rainAt[o + 5] = s[2] + 0.12;
      });
      rain.geometry.attributes.position.needsUpdate = true;
      beam.rotation.y += dt * 0.55;
      turnTo.fromArray(state.quat);
      lamp.position.set(0, 0.75, 1.9).applyQuaternion(turnTo).add(v.fromArray(state.pos)); lamp.target.position.set(0, -0.6, 24).applyQuaternion(turnTo).add(v);
      streaks.forEach(m => { m.visible = !state.air; m.position.set(state.pos[0], roadY(state.pos[2] - 4) + 0.05, state.pos[2]); m.rotation.y = state.yaw; });
    } };
}
startRun({ way, setting, build, night: true, wet: true, angle: 3.75, record: "emberfall-inferno-",
  music: "inferno",
  words: { safe: "You made it! Safe harbour.", go: "Start the drive", caught: "The lava caught you", fell: "You fell in the lava", start: ["Get out!", "Drive to the lighthouse", "Keep away from the orange circles"] } });
