/* The cars to choose from. Curved bodies are "skins": smooth surfaces drawn through cross-sections, then cut into
   paint, glass, stripes, doors and wheel arches. +z is forward, y = 0 is the ground. */
import { at, box, disc, strut, profile, merge, materials, makeWheels, interior, headlamp, plate, createRally } from "./car.js";
import { importCar } from "./imported.js";
const { THREE } = window;

const both = make => [-1, 1].flatMap(s => make(s));
const tube = (points, r, closed = false, n = 40) => {
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed), n, r, 6, closed);
  geo.userData.smooth = true;
  return geo;
};
const smooth = geo => { geo.userData.smooth = true; return geo; };

const CUT_FROM = 1.0;                       // arches only cut the flanks, not the tops of the wings
/* sections: [{ z, pts: [[x, y], …] }], right half only, from the bottom centre round to the top centre.
   arches: wheel cut-outs [{ z, y, r }]. take(test) returns the triangles where test(z, s) holds; s runs 0 (bottom) to 1 (top). */
function skin(sections, arches = [], nz = 150, ns = 60){
  const count = sections[0].pts.length;
  const rails = Array.from({ length: count }, (_, k) => new THREE.CatmullRomCurve3(sections.map(c => new THREE.Vector3(c.pts[k][0], c.pts[k][1], c.z)), false, "centripetal"));
  const ring = ns * 2, pos = [], idx = [], spine = rails[count >> 1];
  for (let j = 0; j <= nz; j++){
    const flat = spine.getPoint(j / nz).z;                 // each row stays upright, so cuts between rows are straight
    const row = new THREE.CatmullRomCurve3(rails.map(r => r.getPoint(j / nz).setZ(flat)), false, "centripetal").getPoints(ns);
    for (let i = 0; i < ring; i++){
      const p = i <= ns ? row[i] : row[ring - i], x = i <= ns ? Math.max(0, p.x) : -Math.max(0, p.x);
      let y = p.y, z = p.z;
      arches.forEach(a => {                                // pull nearby points onto the arch so its edge is clean
        const d = Math.hypot(z - a.z, y - a.y);
        if (Math.abs(x) > CUT_FROM && Math.abs(d - a.r) < 0.045){ y = a.y + (y - a.y) * a.r / d; z = a.z + (z - a.z) * a.r / d; }
      });
      pos.push(x, y, z);
    }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < ring; i++){
    const a = j * ring + i, b = j * ring + (i + 1) % ring;
    idx.push(a, a + ring, b, b, a + ring, b + ring);
  }
  const whole = new THREE.BufferGeometry();
  whole.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  whole.setIndex(idx);
  whole.computeVertexNormals();
  const nrm = whole.attributes.normal.array, side = (Math.round(nz / 2) * ring + Math.round(ns / 2)) * 3;
  if (nrm[side] < 0){ for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; for (let i = 0; i < nrm.length; i++) nrm[i] *= -1; }

  function take(test){
    const p = [], n = [];
    for (let t = 0; t < idx.length; t += 3){
      const quad = Math.floor(t / 6), i = quad % ring, s = (i < ns ? i + 0.5 : ring - i - 0.5) / ns;
      const mean = list => [0, 1, 2].map(k => list.reduce((sum, v) => sum + pos[v * 3 + k], 0) / list.length);
      const [x, y, z] = mean([idx[t], idx[t + 1], idx[t + 2]]);
      if (Math.abs(x) > CUT_FROM && arches.some(a => Math.hypot(z - a.z, y - a.y) < a.r - 0.004)) continue;
      const q = quad * 6, [qx, qy, qz] = mean([...new Set(idx.slice(q, q + 6))]);   // colours change between whole squares, not triangles
      if (!test(qz, s, qx, qy)) continue;
      for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++){ p.push(pos[idx[t + k] * 3 + c]); n.push(nrm[idx[t + k] * 3 + c]); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    return smooth(geo);
  }
  /* the surface point closest to the coordinates given (leave one out to have it found); s limits to the lower or upper part */
  function near({ x, y, z }, ok = () => true){
    let best = 1e9, at = 0;
    for (let v = 0; v < pos.length; v += 3){
      const d = (x === undefined ? 0 : (pos[v] - x) ** 2) + (y === undefined ? 0 : (pos[v + 1] - y) ** 2) + (z === undefined ? 0 : (pos[v + 2] - z) ** 2);
      if (d < best && ok(pos[v], pos[v + 1], pos[v + 2])){ best = d; at = v; }
    }
    return { p: new THREE.Vector3(...pos.slice(at, at + 3)), n: new THREE.Vector3(nrm[at], nrm[at + 1], nrm[at + 2]) };
  }
  const cap = (j) => {                                     // close one end
    const p = [];
    for (let i = 0; i < ring; i++){
      const a = (j * ring + i) * 3, b = (j * ring + (i + 1) % ring) * 3, y = (pos[j * ring * 3 + 1] + pos[(j * ring + ns) * 3 + 1]) / 2, tri = [[0, y, pos[a + 2]], pos.slice(a, a + 3), pos.slice(b, b + 3)];
      p.push(...(j ? tri : [tri[0], tri[2], tri[1]]).flat());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    const probe = geo.clone(); probe.computeVertexNormals();
    if (probe.attributes.normal.array[2] * (j ? 1 : -1) < 0) for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++){
      const q = geo.attributes.position.array; [q[i + 3 + k], q[i + 6 + k]] = [q[i + 6 + k], q[i + 3 + k]]; }
    return geo;
  };
  /* a trim line that follows the edge of a wheel arch */
  const lip = (a, r) => both(s => [tube(Array.from({ length: 17 }, (_, i) => {
    const t = Math.PI * (-0.12 + 1.24 * i / 16), y = a.y + Math.sin(t) * a.r, z = a.z + Math.cos(t) * a.r;
    return [s * near({ y, z }, x => x > 0.7).p.x, y, z];
  }), r)]);
  /* gaps between panels: across the car at one z, or along it at one s */
  const rowAt = z => { let best = 0; for (let j = 1; j <= nz; j++) if (Math.abs(pos[j * ring * 3 + 2] - z) < Math.abs(pos[best * ring * 3 + 2] - z)) best = j; return best; };
  const gap = (from, to, vertex) => both(s => {
    const pts = Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => { const v = vertex(Math.min(from, to) + k, s) * 3; return pos.slice(v, v + 3); });
    return pts.length > 1 ? [tube(pts, 0.008, false, pts.length * 2)] : [];
  });
  const across = (z, s0, s1) => gap(Math.round(s0 * ns), Math.round(s1 * ns), (i, s) => rowAt(z) * ring + (s > 0 ? i : (ring - i) % ring));
  const along = (q, z0, z1) => gap(rowAt(z0), rowAt(z1), (j, s) => j * ring + (s > 0 ? Math.round(q * ns) : (ring - Math.round(q * ns)) % ring));
  /* a smooth line over the surface through a few points */
  const trace = (points, r, ok, lift = 0) => tube(points.map(q => { const { p, n } = near(q, ok); return p.addScaledVector(n, lift).toArray(); }), r);
  return { take, near, lip, across, along, trace, ends: () => [cap(0), cap(nz)] };
}
/* turn a part built facing +z so that it lies on the surface */
function onto(geo, { p, n }, lift = 0){
  geo.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)));
  return geo.translate(p.x + n.x * lift, p.y + n.y * lift, p.z + n.z * lift);
}
const wells = (arches, inner, outer) => arches.flatMap(a => both(s => [
  at(new THREE.CylinderGeometry(a.r + 0.01, a.r + 0.01, outer - inner, 24, 1, true).rotateZ(Math.PI / 2), s * (inner + outer) / 2, a.y, a.z),
  at(new THREE.CircleGeometry(a.r + 0.02, 24).rotateY(s * Math.PI / 2), s * inner, a.y, a.z)]));

/* puts merged parts, doors and wheels together; every car returns the same thing */
function assemble(m, parts, { radius, width, track, travel, wheel, plates = [] }, doorParts){
  const group = new THREE.Group(), body = new THREE.Group();
  Object.entries(parts).forEach(([key, list]) => list.length && body.add(merge(list, m[key])));
  plates.forEach(([y, z]) => { const p = plate("EMBER 07"); p.position.set(0, y, z); p.rotation.y = z < 0 ? Math.PI : 0; body.add(p); });
  body.position.y = -0.13;                                 // the car's origin rides this far above the ground
  group.add(body);
  const doors = (doorParts || []).map(({ hinge, axis, parts: own }) => {
    const pivot = new THREE.Group();
    pivot.position.set(...hinge);
    Object.entries(own).forEach(([key, list]) => pivot.add(merge(list.map(g => g.translate(...hinge.map(v => -v))), m[key])));
    body.add(pivot);
    return { pivot, axis: new THREE.Vector3(...axis).normalize() };
  });
  const wheels = makeWheels(m, radius, width, wheel);
  group.add(...wheels.groups);
  const rest = radius - 0.13;
  return {
    group, lights: m.lights, hasDoors: doors.length > 0,
    openDoors(amount){ doors.forEach(d => d.pivot.quaternion.setFromAxisAngle(d.axis, amount)); },
    placeWheels(states){
      states.forEach((s, i) => {
        wheels.place(i, [s.pos[0] * track, Math.min(rest + travel, s.pos[1] - 0.72 + radius), s.pos[2]], s.quat);
      });
    }
  };
}

function createHypercar(){
  const m = materials({ paint: 0x24587F, second: 0x0E1318, metallic: 0.6, secondGloss: 0.22 });
  const arches = [{ z: 1.75, y: 0.53, r: 0.59 }, { z: -1.75, y: 0.53, r: 0.6 }];
  const cut = (z, w, yb, ym, ys, yc) => ({ z, pts: [[0, yb], [w * 0.8, yb], [w * 0.97, yb + 0.1], [w, ym], [w * 0.94, (ym + ys) / 2 + 0.06], [w * 0.72, ys], [w * 0.38, (ys + yc) / 2 - 0.01], [0, yc]] });
  const body = skin([
    cut(-2.85, 1.1, 0.5, 0.78, 1.02, 1.0), cut(-2.6, 1.3, 0.34, 0.78, 1.14, 1.06), cut(-1.75, 1.45, 0.22, 0.74, 1.3, 1.12), cut(-0.9, 1.32, 0.18, 0.62, 1.04, 1.06),
    cut(0, 1.25, 0.18, 0.56, 0.93, 0.96), cut(0.9, 1.32, 0.18, 0.62, 1.03, 0.95), cut(1.75, 1.44, 0.2, 0.7, 1.27, 0.92), cut(2.4, 1.34, 0.2, 0.58, 1.0, 0.77), cut(2.8, 1.12, 0.22, 0.44, 0.7, 0.64), cut(2.98, 0.8, 0.26, 0.4, 0.55, 0.56)
  ], arches);
  const top = (z, w, h) => ({ z, pts: [[0, 0.72], [w, 0.74], [w * 0.99, 0.94], [w * 0.9, (0.94 + h) / 2 + 0.04], [w * 0.68, h - 0.05], [w * 0.3, h], [0, h]] });
  const cabin = skin([top(1.45, 0.92, 0.9), top(0.9, 0.98, 1.17), top(0.3, 0.98, 1.45), top(-0.3, 0.95, 1.53), top(-1.0, 0.8, 1.46), top(-1.8, 0.5, 1.28), top(-2.5, 0.2, 1.1)], [], 60, 30);
  const door = (z, s) => z > -0.62 && z < 0.72 && s > 0.27, doorSkin = (z, s) => door(z, s) && s < 0.72;
  const pane = (z, s) => z > -0.62 && z < 0.72 && s > 0.3 && s < 0.7, roof = (z, s) => s > 0.7 && z < 0.12;
  const deck = (z, s, x) => z > -1.0 && z < 0.95 && s > 0.8;        // the floor of the cabin, seen through the glass
  const own = side => (z, s, x) => x * side > 0;
  const front = (px, py, pz) => pz > 2, brow = s => [0.56, 0.74, 0.92, 1.1].map((x, i) => ({ x: s * x, y: 0.7 + i * 0.045 }));
  const led = s => [...[0.64, 0.78, 0.92, 1.04].map((x, i) => onto(new THREE.BoxGeometry(0.085, 0.04, 0.03), body.near({ x: s * x, y: 0.715 + i * 0.038 }, front), 0.05)), body.trace(brow(s).map(q => ({ ...q, y: q.y + 0.055 })), 0.011, front, 0.03)];
  const grilleShape = (w, h) => {                          // rounded top, flat foot
    const g = new THREE.Shape();
    g.moveTo(-w * 0.8, 0); g.lineTo(w * 0.8, 0); g.bezierCurveTo(w * 1.15, h * 0.5, w * 0.9, h, 0, h); g.bezierCurveTo(-w * 0.9, h, -w * 1.15, h * 0.5, -w * 0.8, 0);
    return g;
  };
  const line = grilleShape(0.31, 0.4).getPoints(10).map(p => [p.x, p.y + 0.2, 3.03]);
  return assemble(m, {
    paint: [body.take((z, s) => s > 0.27 && !doorSkin(z, s) && !deck(z, s)), cabin.take(roof), ...both(s => [
      strut([s * 0.95, 0.9, 0.8], [s * 1.28, 1.2, 0.62], 0.025), at(smooth(new THREE.SphereGeometry(0.1, 10, 8).scale(1.3, 0.8, 0.7)), s * 1.32, 1.22, 0.6)])],
    second: [body.take((z, s) => s <= 0.27), ...body.ends(), ...both(s => [
      box(0.5, 0.2, 0.1, s * 0.72, 0.36, 2.9), box(0.05, 0.34, 0.4, s * 1.25, 0.72, -0.86)]),
      box(2.3, 0.05, 0.4, 0, 0.16, 2.72), box(1.9, 0.16, 0.5, 0, 0.36, -2.72), box(1.5, 0.04, 0.42, 0, 1.24, -2.55),
      at(new THREE.ShapeGeometry(grilleShape(0.31, 0.4), 10), 0, 0.2, 3.025)],
    well: [...wells(arches, 0.97, 1.25), box(1.86, 0.5, 1.5, 0, 0.62, 0.05), body.take(deck), ...body.across(0.72, 0.27, 0.72), ...body.across(-0.62, 0.27, 0.72), ...body.across(2.25, 0.72, 1), ...body.along(0.72, 1.3, 2.25)],
    trim: interior({ belt: 0.98, front: -0.12, dash: 0.62, x: 0.42, tall: 0.4 }),
    glass: [cabin.take((z, s) => !roof(z, s) && !pane(z, s))],
    gloss: both(s => [body.trace(brow(s), 0.06, front)]),
    metal: [tube(line, 0.022, true, 60), ...both(s => [
      tube([...[[0.7, 1.4, 0.42], [0.62, 1.5, -0.25], [0.7, 1.32, -0.85]].map(([x, y, z]) => cabin.near({ x: s * x, y, z }).p.toArray()), [s * 1.02, 1.08, -1.04], [s * 1.31, 0.68, -0.92], [s * 1.28, 0.36, -0.62], [s * 1.25, 0.27, 0.1], [s * 1.3, 0.27, 0.85]], 0.028),
      disc(0.07, 0.2, s * 0.16, 0.42, -2.98, 10)])],
    lamp: both(led),
    tail: [box(2.0, 0.035, 0.04, 0, 0.93, -2.89)]
  }, { radius: 0.53, width: 0.42, track: 0.9, travel: 0.05, wheel: "fine", plates: [[0.62, -2.88]] },
  [1, -1].map(s => ({                                      // hinged at the front, so they swing up and out
    hinge: [s * 0.95, 1.0, 0.72], axis: [1, 0, s * -0.5],
    parts: {
      paint: [body.take((z, q, x) => doorSkin(z, q) && own(s)(z, q, x))],
      glass: [cabin.take((z, q, x) => pane(z, q) && own(s)(z, q, x))],
      well: [box(0.03, 0.62, 1.26, s * 1.12, 0.66, 0.05)]
    }
  })));
}

function createHatch(){
  const m = materials({ paint: 0x07351D, second: 0xD8D6CC, metallic: 0.4 });
  const arches = [{ z: 1.75, y: 0.54, r: 0.63 }, { z: -1.75, y: 0.54, r: 0.63 }];
  const cut = (z, w, yb, ym, ys, yc) => ({ z, pts: [[0, yb], [w * 0.82, yb], [w * 0.97, yb + 0.12], [w, ym], [w * 0.97, (ym + ys) / 2 + 0.05], [w * 0.84, ys], [w * 0.45, (ys + yc) / 2 + 0.01], [0, yc]] });
  const body = skin([
    cut(-2.72, 0.98, 0.42, 0.8, 1.2, 1.26), cut(-2.5, 1.16, 0.32, 0.8, 1.28, 1.32), cut(-1.75, 1.27, 0.26, 0.82, 1.3, 1.34), cut(0, 1.25, 0.24, 0.8, 1.27, 1.32), cut(1.1, 1.26, 0.24, 0.8, 1.25, 1.36),
    cut(1.8, 1.25, 0.26, 0.78, 1.2, 1.33), cut(2.35, 1.14, 0.3, 0.74, 1.1, 1.2), cut(2.62, 0.98, 0.34, 0.68, 0.98, 1.05), cut(2.74, 0.84, 0.4, 0.66, 0.86, 0.92)
  ], arches);
  const top = (z, w, h) => ({ z, pts: [[0, 1.12], [w, 1.14], [w, 1.3], [w * 0.95, (1.3 + h) / 2 + 0.02], [w * 0.86, h - 0.06], [w * 0.45, h], [0, h + 0.01]] });
  const cabin = skin([top(1.22, 1.06, 1.34), top(0.95, 1.08, 1.52), top(0.5, 1.09, 1.86), top(-0.3, 1.09, 2.02), top(-1.4, 1.06, 2.0), top(-2.1, 1.02, 1.9), top(-2.45, 0.98, 1.6), top(-2.58, 0.95, 1.32)], [], 60, 30);
  const roof = (z, s) => s > 0.72 && z < 0.5 && z > -2.2, pillar = (z, s) => s > 0.28 && s <= 0.74 && ((z > -0.62 && z < -0.5) || (z < -1.85 && z > -2.25));
  const stripe = (z, s) => z > 1.18 && z < 2.6 && s > 0.76 && s < 0.9;
  const deck = (z, s) => z > -2.2 && z < 0.95 && s > 0.8;
  const face = (x, y) => body.near({ x, y }, (px, py, pz) => pz > 1.9);
  const eye = s => { const q = face(s * 0.8, 0.96); q.n.set(s * 0.5, 0.3, 1).normalize(); return q; };
  const ring = (r, t) => smooth(new THREE.TorusGeometry(r, t, 8, 28));
  const mouth = (w, h, y, z) => tube([[-w, y - h, z], [w, y - h, z], [w * 1.12, y, z], [w * 0.95, y + h, z], [-w * 0.95, y + h, z], [-w * 1.12, y, z]], 0.028, true, 60);
  return assemble(m, {
    paint: [body.take((z, s, x) => s > 0.24 && !stripe(z, s) && !deck(z, s)), ...body.ends()],
    second: [body.take(stripe)],
    dark: [body.take((z, s) => s <= 0.24), cabin.take((z, s) => roof(z, s) || pillar(z, s)), ...cabin.ends(), ...arches.flatMap(a => body.lip(a, 0.055)),
      profile([[2.55, 0.42], [2.82, 0.46], [2.84, 0.66], [2.79, 0.84], [2.55, 0.84]], 1.36, 0.04), box(1.9, 0.2, 0.2, 0, 0.36, -2.66), box(1.8, 0.05, 0.4, 0, 2.0, -2.24),
      ...both(s => [at(smooth(new THREE.SphereGeometry(0.15, 12, 8).scale(1, 0.75, 0.6)), s * 1.36, 1.42, 0.72), strut([s * 1.05, 1.32, 0.72], [s * 1.3, 1.4, 0.72], 0.03),
        box(0.02, 0.04, 0.2, s * 1.265, 1.06, -0.36)])],
    well: [...wells(arches, 0.82, 1.2), body.take(deck), ...body.across(0.95, 0.25, 0.75), ...body.across(-0.58, 0.25, 0.75), ...body.along(0.72, 1.15, 2.2), ...body.across(2.2, 0.72, 1)],
    trim: interior({ belt: 1.32, front: -0.05, dash: 0.68, rows: [-0.05, -1.05], tall: 0.5 }),
    glass: [cabin.take((z, s) => !roof(z, s) && !pillar(z, s))],
    gloss: both(s => [onto(smooth(new THREE.SphereGeometry(0.235, 24, 12).scale(1, 1, 0.16)), eye(s), 0.0)]),
    lens: both(s => [onto(smooth(new THREE.SphereGeometry(0.25, 28, 16).scale(1, 1, 0.42)), eye(s), 0.01)]),
    metal: [mouth(0.68, 0.19, 0.64, 2.84), ...both(s => [onto(ring(0.27, 0.026), eye(s), 0.0), onto(ring(0.1, 0.016), eye(s), 0.045), disc(0.07, 0.2, s * 0.3, 0.4, -2.8, 10)]),
      ...[-0.07, 0.05].map(y => box(1.3, 0.02, 0.03, 0, 0.64 + y, 2.86))],
    lamp: both(s => [onto(ring(0.195, 0.013), eye(s), 0.06), onto(smooth(new THREE.SphereGeometry(0.06, 14, 10).scale(1, 1, 0.6)), eye(s), 0.04)]),
    tail: both(s => [box(0.2, 0.36, 0.05, ...body.near({ x: s * 0.86, y: 1.02 }, (x, y, z) => z < -2.2).p.toArray())])
  }, { radius: 0.56, width: 0.4, track: 0.88, travel: 0.06, wheel: "fine", plates: [[0.55, 2.9], [0.74, -2.75]] });
}

function createOffroader(){
  const m = materials({ paint: 0x7A0A10, second: 0x141517, metallic: 0.2, secondGloss: 0.6 });
  const flare = z => both(s => [profile([[z - 1.0, 0.72], [z - 0.8, 1.42], [z - 0.62, 1.6], [z + 0.62, 1.6], [z + 0.84, 1.36], [z + 0.98, 0.95], [z + 0.86, 0.95], [z + 0.7, 1.28], [z + 0.52, 1.48], [z - 0.54, 1.48], [z - 0.7, 1.32], [z - 0.88, 0.72]], 0.5, 0.025).translate(s * 1.26, 0, 0)]);
  const glassBox = new THREE.BoxGeometry(1.96, 0.8, 3.1).translate(0, 2.12, -0.75), p = glassBox.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 2.2) p.setXYZ(i, p.getX(i) * 0.9, 2.52, p.getZ(i) > 0 ? 0.5 : -2.22);
  const seam = (z, y0, y1) => both(s => [box(0.012, y1 - y0, 0.022, s * 1.055, (y0 + y1) / 2, z)]);
  const spokes = both(s => [-0.5, -0.3, -0.1].map(x => box(0.09, 0.46, 0.04, s * x, 1.36, 2.475)));
  return assemble(m, {
    paint: [
      profile([[-2.35, 0.8], [0.98, 0.8], [1.06, 1.0], [1.04, 1.74], [-2.35, 1.74]], 2.1, 0.03),
      profile([[0.95, 0.95], [2.36, 0.95], [2.38, 1.6], [2.25, 1.68], [0.95, 1.8]], 1.62, 0.06),
      box(1.72, 0.74, 0.12, 0, 1.33, 2.4), box(1.1, 0.05, 1.05, 0, 1.755, 1.62).rotateX(0),
      ...both(s => [strut([s * 0.99, 1.74, 0.82], [s * 0.89, 2.52, 0.5], 0.06), box(0.05, 0.1, 0.16, s * 1.06, 1.3, 0.86)]), box(1.84, 0.07, 0.12, 0, 2.52, 0.48)
    ],
    second: [                                              // hard top, arches, bumpers
      ...flare(1.75), ...flare(-1.75), profile([[-2.32, 2.5], [0.52, 2.5], [0.46, 2.6], [-2.24, 2.6]], 1.9, 0.03),
      ...both(s => [strut([s * 1.0, 1.74, -0.42], [s * 0.9, 2.52, -0.42], 0.08), strut([s * 1.0, 1.74, -0.95], [s * 0.9, 2.52, -0.95], 0.08), strut([s * 0.99, 1.74, -2.28], [s * 0.89, 2.52, -2.2], 0.1),
        box(0.06, 0.16, 1.4, s * 0.99, 1.8, -1.62), box(0.12, 0.26, 0.2, s * 1.22, 1.96, 0.62), box(0.2, 0.04, 0.05, s * 1.1, 1.86, 0.66),
        box(0.18, 0.08, 1.55, s * 1.2, 0.66, 0), box(0.04, 0.05, 0.22, s * 1.07, 1.5, -0.2), ...[1.12, 1.55].map(y => box(0.03, 0.07, 0.14, s * 1.07, y, 0.78))]),
      ...seam(0.9, 0.86, 1.72), ...seam(-0.44, 0.86, 1.72),
      box(2.24, 0.34, 0.34, 0, 0.86, 2.62), box(2.2, 0.28, 0.24, 0, 0.84, -2.46), box(1.9, 0.18, 4.4, 0, 0.72, 0), ...spokes, box(1.5, 0.03, 0.02, 0, 1.76, 0.92)
    ],
    glass: [glassBox],
    trim: interior({ belt: 1.74, front: -0.05, dash: 0.55, rows: [-0.05, -1.2], tall: 0.55 }),
    gloss: both(s => headlamp(0.2, s * 0.66, 1.4, 2.49).gloss),
    lens: both(s => headlamp(0.2, s * 0.66, 1.4, 2.49).lens),
    metal: [profile([[2.5, 0.62], [2.72, 0.66], [2.83, 0.86], [2.8, 0.9], [2.5, 0.9]], 1.0, 0.02), ...both(s => [...headlamp(0.2, s * 0.66, 1.4, 2.49).metal, box(0.09, 0.13, 0.1, s * 0.72, 0.86, 2.84)]), disc(0.3, 0.05, 0, 1.5, -2.86, 14)],
    rubber: [disc(0.62, 0.3, 0, 1.5, -2.66, 20)],
    lamp: both(s => [...headlamp(0.2, s * 0.66, 1.4, 2.49).lamp, disc(0.075, 0.05, s * 0.9, 0.88, 2.8, 12)]),
    amber: both(s => [box(0.2, 0.08, 0.05, s * 1.2, 1.5, 2.64)]),
    tail: both(s => [box(0.16, 0.42, 0.06, s * 0.94, 1.3, -2.4)])
  }, { radius: 0.68, width: 0.46, track: 0.96, travel: 0.2, wheel: "star", plates: [[0.98, 2.81], [0.77, -2.59]] });
}

const goblin = { file: "models/goblin.glb", turn: Math.PI, lamps: [0.082, -0.3425, -0.055], tails: [0.081, -0.3385, 0.0605] };
const bokaroo = { file: "models/bokaroo.glb", turn: -Math.PI / 2, paint: { material: "BUCKAROO_67_Bodymat", colour: 0x8E1118 }, lamps: [2.07, 1.01, 0.66], tails: [-2.24, 1.06, 0.79] };
const milano = { file: "models/milano.glb", turn: -Math.PI / 2, paint: { material: "Milano95_Bodymat", colour: 0x083D23 }, lamps: [1.8, 0.63, 0.6], tails: [-1.88, 1.02, 0.62] };

/* top is in m/s, torque in Nm */
export const CARS = [
  { name: "Neel", kind: "Hypercar", colour: "#2F6CB0", top: 54, torque: 7200, make: () => importCar(goblin, createHypercar) },
  { name: "Lohit", kind: "4x4", colour: "#9E1B22", top: 38, torque: 5600, make: () => importCar(bokaroo, createOffroader) },
  { name: "Panna", kind: "Hatchback", colour: "#1F6A44", top: 44, torque: 5000, make: () => importCar(milano, createHatch) },
  { name: "Rally 7", kind: "Rally car", colour: "#E2521F", top: 42, torque: 5000, make: createRally }
];
