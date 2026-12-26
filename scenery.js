/* Closer-looking ground: fine soil, grass and rock detail in the terrain shader, and grass that follows the car. */
const { THREE } = window;

const NOISE = `
  float vHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(vHash(i), vHash(i + vec2(1, 0)), f.x), mix(vHash(i + vec2(0, 1)), vHash(i + vec2(1, 1)), f.x), f.y); }`;

export function detailTerrain(material){
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld; varying vec3 vUp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = position; vUp = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld; varying vec3 vUp;" + NOISE)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float near = 1.0 - smoothstep(40.0, 170.0, distance(cameraPosition, vWorld));
        float broad = vNoise(vWorld.xz * 0.11) * 0.6 + vNoise(vWorld.xz * 0.43) * 0.4;
        float fine = vNoise(vWorld.xz * 3.1) * 0.5 + vNoise(vWorld.xz * 9.0) * 0.5;
        float steep = smoothstep(0.80, 0.62, normalize(vUp).y);
        float strata = vNoise(vec2(vWorld.y * 1.3 + broad * 3.0, (vWorld.x + vWorld.z) * 0.07));
        diffuseColor.rgb *= mix(0.80 + broad * 0.40, 0.62 + strata * 0.62, steep);
        diffuseColor.rgb *= 1.0 + (fine - 0.5) * 0.42 * near;`);
  };
}

const PATCH = 46;                                 // half-size of the planted square around the car, in metres
/* plants that follow the car. look(x, z, k, i) gives [size, tint] for a spot; k is that spot's own random number, size 0 means bare */
function carpet(scene, shape, count, seed, world, look){
  const { heightAt, normalAt, water, hash, burnt } = world;
  const mesh = new THREE.InstancedMesh(shape, new THREE.MeshLambertMaterial({ vertexColors: true }), count);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  scene.add(mesh);

  const home = Array.from({ length: count }, (_, i) => [hash(i, 11 + seed) * PATCH * 2, hash(i, 23 + seed) * PATCH * 2]);
  const spot = new Float32Array(count * 2).fill(1e9);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const wrap = (h, at) => h + Math.floor((at + PATCH - h) / (PATCH * 2)) * PATCH * 2;   // same tuft, moved ahead as the car drives

  function place(i, x, z){
    spot[i * 2] = x; spot[i * 2 + 1] = z;
    const h = heightAt(x, z), k = hash(Math.round(x * 7), Math.round(z * 7));
    const [wanted, tint] = look(x, z, k, i);
    const size = wanted && h > water + 2.5 && h < 120 && normalAt(x, z).y > 0.8 && !burnt(x, z) ? wanted : 0;
    m.compose(p.set(x, h - 0.04, z), q.setFromAxisAngle(up, k * 6.28), s.set(size, size, size));
    mesh.setMatrixAt(i, m);
    mesh.instanceColor.setXYZ(i, tint.r, tint.g, tint.b);
  }
  function update(x, z){
    let moved = false;
    for (let i = 0; i < count; i++){
      const gx = wrap(home[i][0], x), gz = wrap(home[i][1], z);
      if (gx !== spot[i * 2] || gz !== spot[i * 2 + 1]){ place(i, gx, gz); moved = true; }
    }
    if (moved) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  }
  /* a crater burned this ground: drop the tufts standing on it */
  function clear(x, z, r){
    s.set(0, 0, 0);
    for (let i = 0; i < count; i++) if (Math.hypot(spot[i * 2] - x, spot[i * 2 + 1] - z) < r)
      mesh.setMatrixAt(i, m.compose(p.set(x, heightAt(x, z), z), q, s));
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { update, clear };
}

export function createGrass(scene, count, world){
  const blade = new THREE.BufferGeometry(), pos = [], shade = [];
  for (let i = 0; i < 5; i++){                    // a tuft: five leaning blades
    const a = i * 2.4, r = 0.12 + (i % 3) * 0.09, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const wx = -Math.sin(a) * 0.055, wz = Math.cos(a) * 0.055, h = 0.42 + (i % 2) * 0.24;
    pos.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x * 2.1, h, z * 2.1);
    shade.push(0.55, 0.55, 0.55, 0.55, 0.55, 0.55, 1.25, 1.25, 1.1);
  }
  blade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  blade.setAttribute("color", new THREE.Float32BufferAttribute(shade, 3));
  blade.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const faces = pos.map((_, i) => i).filter(i => i < pos.length / 3);
  blade.setIndex([...faces, ...[...faces].reverse()]);   // both sides drawn as fronts, so neither is lit from below and goes black
  const c = new THREE.Color();
  return carpet(scene, blade, count, 0, world, (x, z, k, i) => [0.7 + k * 0.9, c.setHSL(0.235 + k * 0.06, 0.42, 0.27 + world.hash(i, 5) * 0.12)]);
}
/* drifts of flowers: every kind has its own meadows, and a few stray ones grow anywhere */
export function createFlowers(scene, shapes, count, world){
  const c = new THREE.Color();
  const beds = shapes.map((shape, f) => carpet(scene, shape, count, 100 * (f + 1), world, (x, z, k) => {
    const meadow = world.noise(x * 0.021 + f * 57.3, z * 0.021 - f * 31.9);
    return [meadow > 0.62 || k > 0.965 ? 0.85 + k * 0.6 : 0, c.setScalar(0.86 + k * 0.2)];
  }));
  return { update: (x, z) => beds.forEach(b => b.update(x, z)), clear: (x, z, r) => beds.forEach(b => b.clear(x, z, r)) };
}
