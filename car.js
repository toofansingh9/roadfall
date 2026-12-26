/* Shared car-building parts, the rally car, and the dust cars throw up. garage.js has the other cars.
   +z is forward, y = 0 is where the tyres touch at rest. physics.js holds the matching collision boxes. */
const { THREE } = window;
const FORWARD = new THREE.Vector3(0, 0, 1);

export const at = (geo, x, y, z) => geo.translate(x, y, z);
export const box = (w, h, l, x, y, z) => at(new THREE.BoxGeometry(w, h, l), x, y, z);
export const disc = (r, depth, x, y, z, sides = 14) => at(new THREE.CylinderGeometry(r, r, depth, sides).rotateX(Math.PI / 2), x, y, z);   // faces forward
export function strut(a, b, thick, sides = 4){
  const from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from), len = way.length();
  const geo = new THREE.CylinderGeometry(thick, thick, len, sides).rotateX(Math.PI / 2);
  geo.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(FORWARD, way.clone().normalize())));
  return at(geo, ...from.addScaledVector(way, 0.5).toArray());
}
/* a side view given as [z, y] points, as wide as `width` */
export function profile(points, width, bevel){
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 12 });
  return geo.translate(0, 0, bevel - width / 2).rotateY(-Math.PI / 2);     // z -> across, x -> forward
}
/* rounded shapes shade smoothly, corners sharper than about 40 degrees stay crisp */
function creased(g){
  const p = g.attributes.position.array, faces = [], near = new Map(), normal = new Float32Array(p.length);
  const key = i => Math.round(p[i] * 2000) + "," + Math.round(p[i + 1] * 2000) + "," + Math.round(p[i + 2] * 2000);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9){
    a.fromArray(p, i); b.fromArray(p, i + 3).sub(a); c.fromArray(p, i + 6).sub(a);
    const area = b.cross(c).clone(), face = { area, unit: area.clone().normalize() };
    faces.push(face);
    for (let k = 0; k < 9; k += 3){ const at = key(i + k); if (!near.has(at)) near.set(at, []); near.get(at).push(face); }
  }
  for (let i = 0; i < p.length; i += 3){
    const own = faces[Math.floor(i / 9)].unit, sum = new THREE.Vector3();
    near.get(key(i)).forEach(f => { if (f.unit.dot(own) > 0.76) sum.add(f.area); });
    sum.normalize().toArray(normal, i);
  }
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
}
export function merge(parts, material){
  const flat = parts.map(part => {
    const g = part.index ? part.toNonIndexed() : part;
    if (!part.userData.smooth) creased(g);
    return g;
  }), size = flat.reduce((n, g) => n + g.attributes.position.array.length, 0);
  const pos = new Float32Array(size), normal = new Float32Array(size);
  let o = 0;
  flat.forEach(g => { pos.set(g.attributes.position.array, o); normal.set(g.attributes.normal.array, o); o += g.attributes.position.array.length; });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = !material.transparent;
  mesh.receiveShadow = true;
  return mesh;
}
/* a licence plate, facing forward; turn it with rotation.y */
export function plate(text){
  const c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = 256; c.height = 64;
  g.fillStyle = "#D9D7CC"; g.fillRect(0, 0, 256, 64);
  g.strokeStyle = g.fillStyle = "#17181A"; g.lineWidth = 4; g.strokeRect(5, 5, 246, 54);
  g.font = "700 42px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 128, 35);
  return new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.155), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) }));
}
/* a round headlamp facing forward: bright bowl, thin light ring, projector, clear cover */
export const headlamp = (r, x, y, z) => ({
  gloss: [disc(r * 0.97, 0.06, x, y, z - 0.02, 28)],
  metal: [at(new THREE.TorusGeometry(r, r * 0.09, 8, 32), x, y, z), at(new THREE.TorusGeometry(r * 0.42, r * 0.07, 8, 24), x, y, z + 0.03)],
  lamp: [at(new THREE.TorusGeometry(r * 0.78, r * 0.06, 6, 32), x, y, z + 0.03), disc(r * 0.34, 0.03, x, y, z + 0.02, 20)],
  lens: [at(new THREE.SphereGeometry(r, 24, 14).scale(1, 1, 0.35), x, y, z)]
});
function numberPlate(){
  const c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = c.height = 128;
  g.fillStyle = "#F7F2E4"; g.beginPath(); g.arc(64, 64, 62, 0, 6.3); g.fill();
  g.fillStyle = "#16130F"; g.font = "800 92px Outfit, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("7", 64, 70);
  return new THREE.CanvasTexture(c);
}

/* style: "rally" and "star" have knobbly tyres, "fine" is a road tyre on thin twin spokes */
function wheelParts(r, w, style){
  const road = style === "fine", rim = r * (road ? 0.72 : 0.58), h = w / 2, both = make => [-1, 1].flatMap(make);
  const turn = points => new THREE.LatheGeometry(points.map(([radius, x]) => new THREE.Vector2(radius, x)), 44).rotateZ(Math.PI / 2);
  const drum = (radius, width, x) => new THREE.CylinderGeometry(radius, radius, width, 36).rotateZ(Math.PI / 2).translate(x, 0, 0);
  const crown = road ? r : r - 0.05, half = [[rim, h * 0.8], [rim * 1.05, h * 0.98], [(rim + crown) / 2, h * 1.04], [crown * 0.95, h * 0.95], [crown * 0.99, h * 0.8], [crown, h * 0.64]];
  const grooves = [0.4, 0, -0.4].flatMap(g => [[crown, h * (g + 0.06)], [crown - 0.03, h * (g + 0.05)], [crown - 0.03, h * (g - 0.05)], [crown, h * (g - 0.06)]]);
  const lug = i => both(s => new THREE.BoxGeometry(w * 0.4, 0.085, 0.1).rotateY(s * 0.35).translate(s * w * (i % 2 ? 0.28 : 0.2), r - 0.045, 0).rotateX((i + (s > 0 ? 0.5 : 0)) * Math.PI / 13));
  const spoke = (angle, wide, s) => {                      // narrows towards the rim and leans outwards
    const from = rim * 0.16, long = rim * 0.98 - from, geo = new THREE.BoxGeometry(0.05, long, wide, 1, 4, 1).translate(0, from + long / 2, 0), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++){ const t = (p.getY(i) - from) / long; p.setZ(i, p.getZ(i) * (1 - 0.35 * t)); p.setX(i, s * (h * 0.66 + h * 0.24 * t * t) + p.getX(i)); }
    return geo.rotateX(angle);
  };
  const count = { rally: 6, star: 5, fine: 5 }[style], step = Math.PI * 2 / count;
  const spokes = s => Array.from({ length: count }, (_, i) => road ? [spoke(i * step - 0.16, rim * 0.13, s), spoke(i * step + 0.16, rim * 0.13, s)] : [spoke(i * step, rim * (style === "star" ? 0.46 : 0.34), s)]).flat();
  return {
    rubber: [turn([...half, ...grooves, ...half.map(([a, b]) => [a, -b]).reverse()]), ...(road ? [] : Array.from({ length: 26 }, (_, i) => lug(i)).flat())],
    metal: [...both(s => [turn([[rim * 0.93, s * h * 0.55], [rim * 0.96, s * h * 0.88], [rim * 1.03, s * h * 0.95], [rim * 1.03, s * h * 0.8]]), drum(rim * 0.2, 0.09, s * h * 0.7), ...spokes(s)])],
    steel: [...both(s => [drum(rim * 0.74, 0.03, s * h * 0.36)])],
    well: [drum(rim * 0.95, h * 0.5, 0), new THREE.CylinderGeometry(rim * 0.97, rim * 0.97, w * 0.8, 36, 1, true).rotateZ(Math.PI / 2)],
    still: both(s => box(0.12, rim * 0.62, rim * 0.3, s * h * 0.42, 0, -rim * 0.58))        // brake calipers: they do not spin
  };
}
/* four wheels; place(i, position, spin) puts one where the physics says */
export function makeWheels(m, r, w, style){
  const { still, ...parts } = wheelParts(r, w, style), side = new THREE.Vector3(1, 0, 0), axle = new THREE.Vector3();
  const list = Array.from({ length: 4 }, () => {
    const hub = new THREE.Group(), turning = new THREE.Group(), caliper = merge(still.map(g => g.clone()), m.caliper);
    Object.entries(parts).forEach(([key, geos]) => turning.add(merge(geos, m[key])));
    hub.add(turning, caliper);
    return { hub, turning, caliper };
  });
  return {
    groups: list.map(l => l.hub),
    place(i, pos, quat){
      const { hub, turning, caliper } = list[i];
      hub.position.set(...pos);
      turning.quaternion.fromArray(quat);
      caliper.quaternion.setFromUnitVectors(side, axle.copy(side).applyQuaternion(turning.quaternion));
    }
  };
}
/* what shows through the glass; belt is the height of the window sills */
export function interior({ belt, front, dash, rows = [front], x = 0.44, tall = 0.5 }){
  const both = make => [-1, 1].flatMap(make);
  return [
    ...rows.flatMap(z => both(s => [
      profile([[z - 0.2, belt - 0.2], [z + 0.02, belt - 0.2], [z - 0.06, belt + tall * 0.62], [z - 0.24, belt + tall * 0.6]], 0.5, 0.05).translate(s * x, 0, 0),
      profile([[z - 0.26, belt + tall * 0.68], [z - 0.13, belt + tall * 0.68], [z - 0.15, belt + tall], [z - 0.27, belt + tall]], 0.27, 0.04).translate(s * x, 0, 0)])),
    profile([[dash - 0.2, belt - 0.12], [dash + 0.32, belt - 0.12], [dash + 0.3, belt + 0.03], [dash - 0.12, belt + 0.08]], x * 3.4, 0.03),
    new THREE.TorusGeometry(0.17, 0.02, 8, 26).rotateX(-0.35).translate(x, belt + 0.1, dash - 0.32)
  ];
}

/* every reflective car material, so that a new picture of the surroundings reaches them all */
const mirrors = [];
let surroundings = null;
export function setSurroundings(texture){
  const first = !surroundings;
  surroundings = texture;
  mirrors.forEach(m => { m.envMap = texture; if (first) m.needsUpdate = true; });
}
/* lets a material from elsewhere mirror the surroundings too */
export function reflective(m){
  m.envMap = surroundings;
  m.needsUpdate = true;
  mirrors.push(m);
}
export function materials({ paint: colour, second: other, metallic = 0.45, secondGloss = 0.35 }){
  const real = (color, roughness, metalness, more) => {
    const m = new (more && more.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ color, roughness, metalness, envMap: surroundings, ...more });
    mirrors.push(m);
    return m;
  };
  const m = {
    paint: real(colour, 0.42, metallic, { clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.8 }),
    second: real(other, secondGloss, 0.1),
    glass: real(0x0A1013, 0.03, 0.2, { transparent: true, opacity: 0.62, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false }),
    lens: real(0xDDE6EA, 0.02, 0.1, { transparent: true, opacity: 0.28, envMapIntensity: 1.6, depthWrite: false }),
    dark: real(0x17181A, 0.55, 0.1),
    gloss: real(0x0B0C0E, 0.12, 0.2),
    trim: real(0x2B2724, 0.85, 0),
    well: new THREE.MeshLambertMaterial({ color: 0x0B0B0C, side: THREE.DoubleSide }),
    metal: real(0xC9CDD0, 0.2, 0.92, { side: THREE.DoubleSide }),
    steel: real(0x8B8E90, 0.38, 0.85),
    caliper: real(0xB3201A, 0.4, 0.1),
    rubber: real(0x191919, 0.88, 0, { side: THREE.DoubleSide, envMapIntensity: 0.6 }),
    white: real(0xD6D3CA, 0.35, 0),
    amber: real(0xE88A1A, 0.25, 0),
    lamp: new THREE.MeshBasicMaterial(), tail: new THREE.MeshBasicMaterial()
  };
  m.lights = (night, braking) => {
    m.lamp.color.setHex(night ? 0xFFF6DE : 0xF2F1EA);
    m.tail.color.setHex(braking ? 0xFF3A22 : night ? 0xA81A10 : 0x7A120E);
    [m.paint, m.second].forEach(p => p.emissive.copy(p.color).multiplyScalar(night ? 0.28 : 0));   // moonlight, so the car stays visible
  };
  m.lights(false, false);
  return m;
}

export function createRally(){
  const m = materials({ paint: 0xB8330A, second: 0xF4EEDF, metallic: 0.15 }), { paint, glass, dark, metal, rubber, white, lamp, tail } = m;
  const both = make => [-1, 1].flatMap(s => make(s));

  const arch = z => {                                      // a flare over each wheel, clear of full suspension travel
    const rim = (r, flip) => Array.from({ length: 9 }, (_, i) => {
      const a = Math.PI * (0.06 + 0.88 * (flip ? 8 - i : i) / 8);
      return [z + Math.cos(a) * r, 0.86 + Math.sin(a) * r];
    });
    return both(s => profile([...rim(1.02, false), ...rim(0.92, true)], 0.52, 0.03).translate(s * 1.27, 0, 0));
  };
  const cabin = new THREE.BoxGeometry(2.0, 0.72, 2.55).translate(0, 2.08, -0.22), p = cabin.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 2.1) p.setXYZ(i, p.getX(i) * 0.86, p.getY(i), p.getZ(i) > 0 ? 0.48 : -1.34);

  const round = [-1, 1].map(s => headlamp(0.22, s * 0.8, 1.32, 2.72));
  const body = new THREE.Group();
  body.add(
    merge([
      profile([[-2.62, 0.88], [2.5, 0.88], [2.68, 1.08], [2.6, 1.56], [1.08, 1.78], [-2.6, 1.78], [-2.72, 1.12]], 2.1, 0.05),
      profile([[-0.74, 0.86], [0.74, 0.86], [0.86, 1.34], [0.8, 1.7], [-0.8, 1.7], [-0.86, 1.34]], 2.62, 0.06),
      ...arch(1.75), ...arch(-1.75),
      profile([[-1.46, 2.42], [0.5, 2.42], [0.58, 2.46], [0.42, 2.54], [-1.4, 2.54]], 1.84, 0.04),
      ...both(s => [
        strut([s * 0.98, 1.74, 1.04], [s * 0.86, 2.46, 0.48], 0.06), strut([s * 1.0, 1.74, -0.28], [s * 0.87, 2.46, -0.34], 0.07),
        strut([s * 0.98, 1.74, -1.48], [s * 0.86, 2.46, -1.34], 0.09), box(0.24, 0.17, 0.12, s * 1.2, 1.92, 0.82)
      ])
    ], paint),
    merge([cabin], glass),
    merge(interior({ belt: 1.78, front: 0.05, dash: 0.62, rows: [0.05, -0.85], tall: 0.55 }), m.trim),
    merge([                                                // bonnet and roof stripes, sill line
      ...both(s => [box(0.26, 0.03, 1.46, 0, 0, 0).rotateX(0.144).translate(s * 0.24, 1.69, 1.84), box(0.26, 0.02, 1.76, s * 0.24, 2.55, -0.48), box(0.02, 0.07, 1.5, s * 1.32, 1.0, 0)])
    ], white),
    merge([
      box(2.1, 0.2, 5.0, 0, 0.8, 0), box(1.5, 0.34, 0.08, 0, 1.3, 2.68),                          // floor, grille
      box(2.3, 0.26, 0.3, 0, 0.95, 2.72), box(2.3, 0.24, 0.26, 0, 0.95, -2.76),                   // bumpers
      strut([-0.8, 1.72, 2.86], [0.8, 1.72, 2.86], 0.05, 6), box(0.7, 0.08, 0.5, 0, 1.76, 1.3),   // bull bar, bonnet scoop
      ...both(s => [
        strut([s * 0.55, 0.95, 2.86], [s * 0.55, 1.72, 2.86], 0.05, 6), strut([s * 0.8, 1.72, 2.86], [s * 1.0, 1.0, 2.8], 0.05, 6),
        box(0.2, 0.12, 1.5, s * 1.34, 0.76, 0), box(0.46, 0.46, 0.05, s * 1.3, 0.66, -2.62),      // side steps, mud flaps
        box(0.05, 0.05, 1.7, s * 0.76, 2.66, -0.5), box(0.03, 0.05, 0.2, s * 1.33, 1.52, -0.45)   // rack rails, door handles
      ]),
      ...[-1.25, -0.75, -0.25, 0.25].map(z => box(1.56, 0.05, 0.06, 0, 2.66, z)),
      box(1.5, 0.2, 0.12, 0, 2.68, 0.4), strut([0.85, 2.5, -1.35], [0.92, 3.5, -1.75], 0.012)     // light bar, aerial
    ], dark),
    merge([...[-0.12, 0, 0.12].map(y => box(1.3, 0.035, 0.03, 0, 1.3 + y, 2.73)), disc(0.07, 0.4, 0.7, 0.78, -2.8, 8),
      disc(0.26, 0.05, 0, 1.5, -3.13), ...round.flatMap(l => l.metal)], metal),
    merge(round.flatMap(l => l.gloss), m.gloss), merge(round.flatMap(l => l.lens), m.lens),
    merge([disc(0.6, 0.36, 0, 1.5, -2.93, 18), disc(0.52, 0.42, 0, 1.5, -2.93, 18)], rubber),     // spare wheel
    merge([...both(s => [...headlamp(0.22, s * 0.8, 1.32, 2.72).lamp, ...[0.2, 0.55].map(x => disc(0.085, 0.06, s * x, 2.68, 0.47, 10))])], lamp),
    merge([...both(s => [box(0.18, 0.34, 0.08, s * 0.88, 1.42, -2.74)])], tail)
  );
  const plate = new THREE.MeshLambertMaterial({ map: numberPlate(), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
  both(s => [s]).forEach(s => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.29, 24).rotateY(s * Math.PI / 2), plate);
    m.position.set(s * 1.318, 1.32, 0.1);
    body.add(m);
  });

  const wheels = makeWheels(m, 0.72, 0.52, "rally"), group = new THREE.Group();
  group.add(body, ...wheels.groups);
  return {
    group, lights: m.lights, hasDoors: false, openDoors(){},
    placeWheels(states){ states.forEach((s, i) => wheels.place(i, s.pos, s.quat)); }
  };
}

const PUFF_LIFE = 0.95;                                    // seconds
export function createDust(scene, count){
  const c = document.createElement("canvas"), g = c.getContext("2d"), soft = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  c.width = c.height = 64;
  soft.addColorStop(0, "rgba(255,255,255,1)"); soft.addColorStop(0.45, "rgba(255,255,255,.55)"); soft.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = soft; g.fillRect(0, 0, 64, 64);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 2.6),
    new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.42, depthWrite: false }), count);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const puffs = Array.from({ length: count }, () => ({ age: PUFF_LIFE, x: 0, y: 0, z: 0, vx: 0, vz: 0, size: 0 }));
  const soil = new THREE.Color(0xB79F74), spray = new THREE.Color(0xDDEEF2);
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), size = new THREE.Vector3();
  let next = 0;

  function add(x, y, z, vx, vz, strength, wet){
    puffs[next] = { age: 0, x, y, z, vx: vx + (Math.random() - 0.5) * 2, vz: vz + (Math.random() - 0.5) * 2, size: 0.5 + strength * (0.7 + Math.random() * 0.6) };
    mesh.setColorAt(next, wet ? spray : soil);
    mesh.instanceColor.needsUpdate = true;
    next = (next + 1) % count;
  }
  function update(dt, facing){                             // facing: the camera's quaternion
    puffs.forEach((p, i) => {
      p.age += dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += dt * 1.1;
      const t = p.age / PUFF_LIFE, s = t >= 1 ? 0 : p.size * Math.sin(Math.PI * Math.sqrt(t));   // swells fast, thins out slowly
      mesh.setMatrixAt(i, m.compose(pos.set(p.x, p.y, p.z), facing, size.set(s, s, s)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { add, update };
}
