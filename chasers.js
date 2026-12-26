/* Emberlings: burning rocks that hunt the car. Recast finds their way around trees, rocks, ruins and the river.
   No three.js in here, so test_chasers.js can run it in Node. */
import { init, Crowd, NavMeshQuery } from "./lib/recast-core.js";
import { generateSoloNavMesh } from "./lib/recast-generators.js";

const NAV_GRID = 130, NAV_CELL = 2.5;
const FIRST_WAIT = 10, SPAWN_WAIT = 5;           // seconds
const SPAWN_NEAR = 70, SPAWN_FAR = 120, LOST = 210;
const START_COUNT = 2, MAX_COUNT = 6, SMASHES_PER_EXTRA = 3;
const SPEED = 14, HIT = 4.2;                     // m/s, metres between centres
const RAM_SPEED = 10;                            // the car must be this fast, and closing in, to smash one
const GIVE_UP = 7;                               // seconds without getting anywhere
const REACH = { halfExtents: { x: 12, y: 40, z: 12 } };

function navGeometry({ half, water, heightAt, trees, rocks, hulls }){
  const pos = [], idx = [], n = NAV_GRID + 1, step = half * 2 / NAV_GRID;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++){
    const wx = x * step - half, wz = z * step - half;
    pos.push(wx, heightAt(wx, wz), wz);
  }
  const dry = (...c) => c.every(i => pos[i * 3 + 1] > water + 0.5);
  for (let z = 0; z < NAV_GRID; z++) for (let x = 0; x < NAV_GRID; x++){
    const a = z * n + x, b = a + n;
    if (dry(a, b, b + 1)) idx.push(a, b, b + 1);
    if (dry(a, b + 1, a + 1)) idx.push(a, b + 1, a + 1);
  }
  const wall = (x0, y0, z0, x1, y1, z1) => {       // four upright sides: too steep to walk, so Recast routes around
    const o = pos.length / 3;
    [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach(([x, z]) => pos.push(x, y0, z, x, y1, z));
    for (let i = 0; i < 4; i++){
      const a = o + i * 2, b = o + (i + 1) % 4 * 2;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  };
  trees.forEach(t => wall(t.x - 0.8, t.y - 1, t.z - 0.8, t.x + 0.8, t.y + 7, t.z + 0.8));
  rocks.forEach(r => { if (r.sx >= 1.6) wall(r.x - r.sx, r.y - r.sx, r.z - r.sx, r.x + r.sx, r.y + r.sx, r.z + r.sx); });
  hulls.forEach(points => {
    const lo = [0, 1, 2].map(k => Math.min(...points.map(p => p[k]))), hi = [0, 1, 2].map(k => Math.max(...points.map(p => p[k])));
    wall(...lo, ...hi);
  });
  return [new Float32Array(pos), new Uint32Array(idx)];
}

export async function createChasers(world, random = Math.random){
  await init();
  const made = generateSoloNavMesh(...navGeometry(world), {
    cs: NAV_CELL, ch: 0.5, walkableSlopeAngle: 42, walkableHeight: 4, walkableClimb: 4, walkableRadius: 1 });
  if (!made.success) throw new Error("Recast: " + made.error);
  const query = new NavMeshQuery(made.navMesh);
  const crowd = new Crowd(made.navMesh, { maxAgents: MAX_COUNT, maxAgentRadius: 2 });
  const list = [];
  let wait = FIRST_WAIT, smashed = 0, retarget = 0;

  const snap = (x, z) => {
    const p = query.findClosestPoint({ x, y: world.heightAt(x, z), z }, REACH);
    return p.success && p.polyRef ? p.point : null;
  };
  function spawn(car, home){
    for (let i = 0; i < 12; i++){
      const a = random() * 6.283, r = SPAWN_NEAR + random() * (SPAWN_FAR - SPAWN_NEAR);
      const at = snap(car[0] + Math.sin(a) * r, car[2] + Math.cos(a) * r);
      if (!at || Math.hypot(at.x - car[0], at.z - car[2]) < SPAWN_NEAR * 0.8) continue;
      const path = query.computePath(at, home, REACH), end = path.path?.at(-1);
      if (!path.success || !end || Math.hypot(end.x - home.x, end.z - home.z) > 6) continue;    // wrong side of the river
      const agent = crowd.addAgent(at, { radius: 1.5, height: 3, maxSpeed: SPEED, maxAcceleration: 30,
        collisionQueryRange: 14, pathOptimizationRange: 40, separationWeight: 3 });
      list.push({ agent, x: at.x, y: 0, z: at.z, vx: 0, vz: 0, bestGap: 1e9, idle: 0 });
      return;
    }
  }
  function drop(c){
    crowd.removeAgent(c.agent);
    list.splice(list.indexOf(c), 1);
  }

  /* moves everything one frame; returns the ones that blew up as [{ x, y, z, rammed }]. armed: any touch counts as a ram */
  function update(dt, car, vel, armed = false){
    const home = snap(car[0], car[2]), hits = [];
    wait -= dt; retarget -= dt;
    const want = Math.min(MAX_COUNT, START_COUNT + Math.floor(smashed / SMASHES_PER_EXTRA));
    if (home && wait <= 0 && list.length < want){ spawn(car, home); wait = SPAWN_WAIT; }
    if (home && retarget <= 0){ list.forEach(c => c.agent.requestMoveTarget(home)); retarget = 0.25; }
    crowd.update(dt);

    [...list].forEach(c => {
      const p = c.agent.position(), v = c.agent.velocity();
      c.x = p.x; c.z = p.z; c.vx = v.x; c.vz = v.z;
      c.y = world.heightAt(c.x, c.z) + 1.5;
      const dx = c.x - car[0], dz = c.z - car[2], gap = Math.hypot(dx, dz);
      if (gap < HIT && Math.abs(c.y - car[1]) < 5){
        const closing = (vel[0] * dx + vel[2] * dz) / (gap || 1);
        const rammed = armed || Math.hypot(vel[0], vel[2]) > RAM_SPEED && closing > RAM_SPEED * 0.5;
        if (rammed) smashed++;
        hits.push({ x: c.x, y: c.y, z: c.z, rammed });
        return drop(c);
      }
      c.idle = Math.hypot(c.vx, c.vz) < 2 ? c.idle + dt : 0;
      if (gap > LOST || c.idle > GIVE_UP) drop(c);
    });
    return hits;
  }
  /* after a wreck: clear the field and give the player a breather */
  function reset(){
    [...list].forEach(drop);
    smashed = 0; wait = FIRST_WAIT;
  }
  return { list, update, reset, get smashed(){ return smashed; } };
}
