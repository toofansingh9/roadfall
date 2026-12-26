/* Jolt Physics world for Roadfall: terrain, trees, rocks, ruins and the car.
   No three.js in here, so test_physics.js can run it in Node. */
const FIXED = 0, MOVING = 1;
const GRAVITY = 20;                 // heavier than real life: the valley is steep and the car is fast
const CAR_MASS = 1500;
const WATER_SPEED = 14;
const TREE_BREAK_SPEED = 11;        // slower than this, a trunk stops the car
const STEADY_GRIP = 15;             // sideways m/s2 the car may ask for at speed
const LOOSE_ROCK = 1.6;             // rocks smaller than this can be knocked around
const STUCK_SECONDS = 1.5;
const JAM_SECONDS = 5, JAM_DISTANCE = 1.5;   // gas and reverse both tried, and still in the same place
const UNIT_ROCK = (() => {          // corners of THREE.DodecahedronGeometry(1)
  const t = (1 + Math.sqrt(5)) / 2, r = 1 / t, k = 1 / Math.sqrt(3), out = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]){
    for (const c of [-1, 1]) out.push([a * k, b * k, c * k]);
    out.push([0, a * r * k, b * t * k], [a * r * k, b * t * k, 0], [a * t * k, 0, b * r * k]);
  }
  return out;
})();

const LOWER = -0.95;                           // how far the weight sits below the middle of the boxes
export const WHEELS = [[-1.32, 1.75], [1.32, 1.75], [-1.32, -1.75], [1.32, -1.75]];   // x, z: front pair, back pair

export function createPhysics(Jolt, world){
  const { heights, sampleCount, cell, half, water, trees, rocks, hulls, spawn } = world;

  /* ── engine ── */
  const settings = new Jolt.JoltSettings();
  settings.mMaxWorkerThreads = 0;
  const pairs = new Jolt.ObjectLayerPairFilterTable(2);
  pairs.EnableCollision(FIXED, MOVING);
  pairs.EnableCollision(MOVING, MOVING);
  const broad = new Jolt.BroadPhaseLayerInterfaceTable(2, 2);
  broad.MapObjectToBroadPhaseLayer(FIXED, new Jolt.BroadPhaseLayer(0));
  broad.MapObjectToBroadPhaseLayer(MOVING, new Jolt.BroadPhaseLayer(1));
  settings.mObjectLayerPairFilter = pairs;
  settings.mBroadPhaseLayerInterface = broad;
  settings.mObjectVsBroadPhaseLayerFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(broad, 2, pairs, 2);
  const jolt = new Jolt.JoltInterface(settings);
  Jolt.destroy(settings);
  const system = jolt.GetPhysicsSystem(), bodies = system.GetBodyInterface();

  /* scratch values, reused so the per-frame code never allocates in WASM memory */
  const v = new Jolt.Vec3(0, 0, 0), rv = new Jolt.RVec3(0, 0, 0), qt = new Jolt.Quat(0, 0, 0, 1);
  system.SetGravity(vec(0, -GRAVITY, 0));
  function vec(x, y, z){ v.Set(x, y, z); return v; }

  function shapeOf(shapeSettings){
    const made = shapeSettings.Create();
    if (made.HasError()) throw new Error("Jolt shape: " + made.GetError().c_str());
    const shape = made.Get();
    shape.AddRef();
    return shape;
  }
  function hull(points){
    const s = new Jolt.ConvexHullShapeSettings();
    points.forEach(p => s.mPoints.push_back(vec(p[0], p[1], p[2])));
    return s;
  }
  function scaled(shape, x, y, z){
    const s = new Jolt.ScaledShape(shape, vec(x, y, z));
    s.AddRef();
    return s;
  }
  function addBody(shape, pos, quat, mass, friction){
    rv.Set(pos[0], pos[1], pos[2]); qt.Set(quat[0], quat[1], quat[2], quat[3]);
    const s = new Jolt.BodyCreationSettings(shape, rv, qt,
      mass ? Jolt.EMotionType_Dynamic : Jolt.EMotionType_Static, mass ? MOVING : FIXED);
    s.mFriction = friction;
    if (mass){
      s.mOverrideMassProperties = Jolt.EOverrideMassProperties_CalculateInertia;
      s.mMassPropertiesOverride.mMass = mass;
      s.mAngularDamping = 0.3;
    }
    const body = bodies.CreateBody(s);
    Jolt.destroy(s);
    if (!body) throw new Error("Jolt: out of bodies");
    bodies.AddBody(body.GetID(), Jolt.EActivation_DontActivate);
    return body;
  }
  const NO_TURN = [0, 0, 0, 1];
  const yawQuat = a => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];

  /* ── ground: same grid as the visible terrain mesh ── */
  let ground, groundShape;
  {
    const s = new Jolt.HeightFieldShapeSettings();
    s.mOffset = vec(-half, 0, -half);
    s.mScale = vec(cell, 1, cell);
    s.mSampleCount = sampleCount;
    s.mBlockSize = 2;
    s.mMinHeightValue = heights.reduce((a, b) => Math.min(a, b)) - 20;   // room for craters
    s.mHeightSamples.resize(sampleCount * sampleCount);
    const at = Jolt.getPointer(s.mHeightSamples.data()) >> 2;
    Jolt.HEAPF32.set(heights, at);
    ground = addBody(shapeOf(s), [0, 0, 0], NO_TURN, 0, 0.9);
    groundShape = Jolt.castObject(ground.GetShape(), Jolt.HeightFieldShape);
  }
  const patch = new Jolt.ArrayFloat();
  /* re-read the ground from heightAt(x, z) within r of a point */
  function reshape(x, z, r, heightAt){
    const from = v => Math.max(0, Math.floor((v - r + half) / cell / 2) * 2);
    const to = v => Math.min(sampleCount, Math.ceil((v + r + half) / cell / 2) * 2 + 2);
    const x0 = from(x), z0 = from(z), w = to(x) - x0, d = to(z) - z0, values = new Float32Array(w * d);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++)
      values[j * w + i] = heights[(z0 + j) * sampleCount + x0 + i] = heightAt((x0 + i) * cell - half, (z0 + j) * cell - half);
    patch.resize(w * d);
    Jolt.HEAPF32.set(values, Jolt.getPointer(patch.data()) >> 2);
    const centre = groundShape.GetCenterOfMass();
    v.Set(centre.GetX(), centre.GetY(), centre.GetZ());
    groundShape.SetHeights(x0, z0, w, d, patch.data(), w, jolt.GetTempAllocator());
    bodies.NotifyShapeChanged(ground.GetID(), v, false, Jolt.EActivation_DontActivate);
  }
  /* invisible walls just inside the edge of the world */
  const lim = half - 22;
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([x, z]) => {
    const wall = shapeOf(new Jolt.BoxShapeSettings(vec(x ? 2 : half, 600, z ? 2 : half), 0.05));
    addBody(wall, [x * lim, 0, z * lim], NO_TURN, 0, 0);
  });

  /* ── scenery ── */
  const trunk = shapeOf(new Jolt.CylinderShapeSettings(2.5, 0.7, 0.05));
  const fallen = (() => {
    const s = new Jolt.StaticCompoundShapeSettings(), leaves = [[0, 14.5, 0]];
    for (let i = 0; i < 7; i++) leaves.push([Math.sin(i / 7 * 6.283) * 3.1, 4.5, Math.cos(i / 7 * 6.283) * 3.1]);
    qt.Set(0, 0, 0, 1);
    const stem = new Jolt.CylinderShapeSettings(2, 0.6, 0.05), crown = hull(leaves);
    s.AddShapeShapeSettings(vec(0, 3, 0), qt, stem, 0);
    s.AddShapeShapeSettings(vec(0, 0, 0), qt, crown, 0);
    return shapeOf(s);
  })();
  const standing = trees.map(t =>
    addBody(scaled(trunk, t.sx, t.sy, t.sx), [t.x, t.y + 2.5 * t.sy, t.z], NO_TURN, 0, 0.6));

  const rockShape = shapeOf(hull(UNIT_ROCK));
  const loose = [];                 // everything the game must redraw when it moves
  rocks.forEach((r, i) => {
    const small = r.sx < LOOSE_ROCK;
    const body = addBody(scaled(rockShape, r.sx, r.sy, r.sz), [r.x, r.y, r.z], r.q, small ? 60 * r.sx ** 3 : 0, 0.8);
    if (small) loose.push({ kind: "rock", index: i, body });
  });
  hulls.forEach(points => addBody(shapeOf(hull(points)), [0, 0, 0], NO_TURN, 0, 0.1));

  function knock(i){                // swap a standing trunk for a tree that can fall
    const t = trees[i];
    bodies.RemoveBody(standing[i].GetID());
    bodies.DestroyBody(standing[i].GetID());
    standing[i] = null;
    const mass = 170 * t.sx;
    const body = addBody(scaled(fallen, t.sx, t.sy, t.sx), [t.x, t.y, t.z], yawQuat(t.yaw), mass, 0.7);
    bodies.ActivateBody(body.GetID());
    loose.push({ kind: "tree", index: i, body, mass });
  }
  function breakTreesAhead(vx, vz, speed){
    if (speed < TREE_BREAK_SPEED) return;
    const p = car.GetPosition(), px = p.GetX() + vx * 0.06, py = p.GetY(), pz = p.GetZ() + vz * 0.06;
    trees.forEach((t, i) => {
      if (standing[i] && Math.hypot(t.x - px, t.z - pz) < 4.2 && Math.abs(t.y - py) < 5) knock(i);
    });
  }

  /* explosion: fells trees within r, throws loose things and the car within 2r. Speeds are in m/s. */
  function blast(x, y, z, r, speed, carSpeed){
    trees.forEach((t, i) => { if (standing[i] && Math.hypot(t.x - x, t.z - z) < r) knock(i); });
    const push = (body, top, high) => {
      const p = body.GetPosition(), dx = p.GetX() - x, dz = p.GetZ() - z, d = Math.hypot(dx, p.GetY() - y, dz);
      if (d > r * 2) return;
      const k = top * (1 - d / (r * 2)), flat = Math.hypot(dx, dz) || 1, l = body.GetLinearVelocity();
      const vx = l.GetX() + dx / flat * k, vy = l.GetY() + k * 0.7, vz = l.GetZ() + dz / flat * k;
      bodies.ActivateBody(body.GetID());
      body.SetLinearVelocity(vec(vx, vy, vz));
      if (high) body.SetAngularVelocity(vec(dz / flat * k * 0.12, 0, -dx / flat * k * 0.12));   // topple away from the blast
    };
    loose.forEach(o => push(o.body, speed, o.kind === "tree"));
    push(car, carSpeed, false);
  }

  /* ── the car ── */
  const carShape = (() => {
    const s = new Jolt.StaticCompoundShapeSettings();
    qt.Set(0, 0, 0, 1);
    const hullBox = new Jolt.BoxShapeSettings(vec(1.25, 0.38, 2.75), 0.05);
    const cabin = new Jolt.BoxShapeSettings(vec(0.95, 0.55, 1.15), 0.05);
    s.AddShapeShapeSettings(vec(0, 1.12, 0), qt, hullBox, 0);
    s.AddShapeShapeSettings(vec(0, 1.95, -0.3), qt, cabin, 0);
    return shapeOf(new Jolt.OffsetCenterOfMassShapeSettings(vec(0, LOWER, 0), s));
  })();
  const car = addBody(carShape, [spawn.x, spawn.y, spawn.z], yawQuat(spawn.yaw), CAR_MASS, 0.4);
  car.SetAllowSleeping(false);
  bodies.ActivateBody(car.GetID());
  bodies.SetMotionQuality(car.GetID(), Jolt.EMotionQuality_LinearCast);   // no tunnelling at speed

  const setup = new Jolt.VehicleConstraintSettings();
  setup.mWheels.clear();
  WHEELS.forEach(([x, z]) => {
    const w = new Jolt.WheelSettingsWV(), front = z > 0;
    w.mPosition = vec(x, 1.2, z);
    w.mRadius = 0.72; w.mWidth = 0.5;
    w.mSuspensionMinLength = 0.2; w.mSuspensionMaxLength = 0.75;
    w.mSuspensionSpring.mFrequency = 1.9; w.mSuspensionSpring.mDamping = 0.6;
    w.mMaxSteerAngle = front ? 0.55 : 0;
    w.mLongitudinalFriction.Clear();                       // off-road tyres, or the hills are out of reach
    [[0, 0], [0.06, 2.2], [0.2, 1.9]].forEach(([slip, grip]) => w.mLongitudinalFriction.AddPoint(slip, grip));
    w.mMaxBrakeTorque = 9000;
    w.mMaxHandBrakeTorque = front ? 0 : 14000;
    setup.mWheels.push_back(w);
  });
  const drive = new Jolt.WheeledVehicleControllerSettings();
  drive.mEngine.mMaxTorque = 5000;
  drive.mTransmission.mClutchStrength = 120;
  drive.mTransmission.mSwitchTime = 0.15;
  drive.mDifferentials.clear();
  [[1, 0], [3, 2]].forEach(([left, right]) => {
    const d = new Jolt.VehicleDifferentialSettings();
    d.mLeftWheel = left; d.mRightWheel = right; d.mEngineTorqueRatio = 0.5;
    drive.mDifferentials.push_back(d);
    const bar = new Jolt.VehicleAntiRollBar();
    bar.mLeftWheel = left; bar.mRightWheel = right; bar.mStiffness = 6000;
    setup.mAntiRollBars.push_back(bar);
  });
  setup.mController = drive;
  const vehicle = new Jolt.VehicleConstraint(car, setup);
  vehicle.SetVehicleCollisionTester(new Jolt.VehicleCollisionTesterCastCylinder(MOVING, 0.05));
  system.AddConstraint(vehicle);
  system.AddStepListener(new Jolt.VehicleConstraintStepListener(vehicle));
  const controller = Jolt.castObject(vehicle.GetController(), Jolt.WheeledVehicleController);

  const axisRight = new Jolt.Vec3(1, 0, 0), axisUp = new Jolt.Vec3(0, 1, 0);
  const state = { pos: [0, 0, 0], quat: [0, 0, 0, 1], yaw: spawn.yaw, speed: 0, rpm: 0, vy: 0, upY: 1, air: false, inWater: false, wheels: WHEELS.map(() => ({ pos: [0, 0, 0], quat: [0, 0, 0, 1] })) };
  let topSpeed = 42, gear = 1, turned = 0, sinceWater = 9, stuck = 0, blocked = 0, jam = null;

  function readCar(){
    const p = car.GetPosition(), q = car.GetRotation(), l = car.GetLinearVelocity();
    const x = q.GetX(), y = q.GetY(), z = q.GetZ(), w = q.GetW();
    const fx = 2 * (x * z + w * y), fy = 2 * (y * z - w * x), fz = 1 - 2 * (x * x + y * y);
    state.pos = [p.GetX(), p.GetY(), p.GetZ()];
    state.quat = [x, y, z, w];
    state.yaw = Math.atan2(fx, fz);
    state.fwd = [fx, fy, fz];
    state.vel = [l.GetX(), l.GetY(), l.GetZ()];
    state.vy = state.vel[1];
    state.speed = state.vel[0] * fx + state.vel[1] * fy + state.vel[2] * fz;
    state.up = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
    state.upY = state.up[1];
    state.rpm = controller.GetEngine().GetCurrentRPM();
    state.air = true;
    for (let i = 0; i < 4; i++) if (vehicle.GetWheel(i).HasContact()) state.air = false;
    state.inWater = state.pos[1] < water - 0.2;
  }

  /* the car floats low in the river and paddles, as it did before Jolt */
  function float(dt, throttle, steer){
    blocked = throttle && Math.abs(state.speed) < 2 ? blocked + dt : 0;
    if (blocked > 0.5) return beach(dt, throttle);
    const [vx, vy, vz] = state.vel, depth = water - 0.2 - state.pos[1], drag = Math.exp(-1.2 * dt);
    const push = Math.abs(state.speed) < WATER_SPEED ? throttle * 16 * dt : 0;
    const lift = Math.min(depth * 60, GRAVITY * 3) * dt;
    car.SetLinearVelocity(vec(vx * drag + Math.sin(state.yaw) * push, vy * Math.exp(-4 * dt) + lift, vz * drag + Math.cos(state.yaw) * push));
    car.SetAngularVelocity(vec(-state.up[2] * 3, -steer * 1.3 * Math.min(1, Math.abs(state.speed) / 4) * Math.sign(state.speed || 1), state.up[0] * 3));
  }

  /* pushing against a steep bank: lift the leading end so the wheels can reach it */
  function beach(dt, throttle){
    const [fx, fy, fz] = state.fwd, flat = Math.hypot(fx, fz) || 1, tilt = fy * throttle < 0.75 ? 1.6 * throttle : 0;
    const push = throttle * 18 * dt;
    car.SetAngularVelocity(vec(-fz / flat * tilt, 0, fx / flat * tilt));
    car.SetLinearVelocity(vec(state.vel[0] + fx * push, state.vel[1] + GRAVITY * 1.4 * dt, state.vel[2] + fz * push));
    if (blocked > 2.5) blocked = 0;                          // still stuck: settle and let the player steer
  }

  /* low-gear help on steep ground: the river banks are about 45 degrees, too much for tyres alone */
  function crawl(dt, throttle){
    const climb = state.fwd[1] * throttle;                   // above 0 when driving uphill
    if (climb < 0.2 || climb > 0.95 || state.speed * throttle > 9) return;
    const push = throttle * (GRAVITY * climb + 9) * dt;
    car.SetLinearVelocity(vec(state.vel[0] + state.fwd[0] * push, state.vel[1] + state.fwd[1] * push, state.vel[2] + state.fwd[2] * push));
  }

  const isClear = (x, z) => Math.abs(x) < lim - 8 && Math.abs(z) < lim - 8 &&
    !trees.some((t, i) => standing[i] && Math.hypot(t.x - x, t.z - z) < 4) &&
    !rocks.some(k => Math.hypot(k.x - x, k.z - z) < k.sx + 4);
  function clearSpot(x, z){
    for (let r = 0; r < 40; r += 3) for (let a = 0; a < 6.28; a += 0.7){
      const cx = x + Math.sin(a) * r, cz = z + Math.cos(a) * r;
      if (isClear(cx, cz)) return [cx, cz];
    }
    return [x, z];
  }
  const groundAt = (x, z) => heights[Math.round((z + half) / cell) * sampleCount + Math.round((x + half) / cell)];

  /* put the car back on its wheels, on the nearest spot free of trees and rocks */
  function flip(){
    const [x, y, z] = state.pos, [cx, cz] = clearSpot(x, z), stay = cx === x && cz === z;
    place(cx, stay ? y + 1.5 : Math.max(groundAt(cx, cz), water) + 3, cz, state.yaw);
  }
  function place(x, y, z, yaw){
    const q = yawQuat(yaw);
    rv.Set(x, y, z); qt.Set(q[0], q[1], q[2], q[3]);
    bodies.SetPositionAndRotation(car.GetID(), rv, qt, Jolt.EActivation_Activate);
    car.SetLinearVelocity(vec(0, 0, 0)); car.SetAngularVelocity(vec(0, 0, 0));
    stuck = 0; jam = null;
    readCar();
  }
  /* at least this fast (m/s), the way the car is pointing */
  function boost(speed){
    const more = speed - state.speed;
    if (more > 0) car.SetLinearVelocity(vec(...state.vel.map((v, i) => v + state.fwd[i] * more)));
  }
  function slow(keep){ car.SetLinearVelocity(vec(...state.vel.map(v => v * keep))); }
  function isJammed(dt, throttle){
    if (!jam || Math.hypot(state.pos[0] - jam.x, state.pos[2] - jam.z) > JAM_DISTANCE)
      jam = { x: state.pos[0], z: state.pos[2], time: 0, gas: false, reverse: false };
    if (throttle > 0) jam.gas = true;
    if (throttle < 0) jam.reverse = true;
    if (throttle) jam.time += dt;
    return jam.time > JAM_SECONDS && jam.gas && jam.reverse;
  }

  /* stability control: above 90 km/h the car turns as fast as the wheel asks, and never spins */
  function steady(dt){
    const w = car.GetAngularVelocity(), x = w.GetX(), y = w.GetY(), z = w.GetZ();
    car.SetAngularVelocity(vec(x, y + (-turned * STEADY_GRIP / state.speed - y) * Math.min(1, dt * 8 * Math.min(1, (state.speed - 25) / 12)), z));
  }
  /* input: throttle -1..1, steer -1 (left) .. 1 (right), hand 0/1 */
  /* the chosen car's own pace: top speed in m/s, engine torque in Nm */
  function tune({ top, torque }){
    topSpeed = top;
    controller.GetEngine().mMaxTorque = torque;
  }

  function step(dt, { throttle, steer, hand }){
    readCar();
    let gas = throttle, brake = 0;
    if (gas && Math.sign(gas) !== gear){
      if (state.speed * gear > 0.5){ brake = 1; gas = 0; } else gear = Math.sign(gas);
    }
    if (Math.abs(state.speed) > (gas < 0 ? 16 : topSpeed)) gas = 0;
    if (hand) gas = 0;
    if (!throttle && Math.abs(state.speed) < 1.5) brake = 1;  // parked cars stay put on a slope
    const calm = 1 / (1 + Math.abs(state.speed) / 16);       // calmer steering at speed
    turned += (steer - turned) * Math.min(1, dt * 9);          // keys are on or off, a steering wheel is not
    controller.SetDriverInput(gas, turned * calm, brake, hand);
    sinceWater = state.inWater ? 0 : sinceWater + dt;
    vehicle.SetMaxPitchRollAngle(sinceWater < 4 ? 1.2 : 0.8);  // hard to roll over, but the river banks need the steeper limit
    const deep = state.pos[1] < water - 1.5;                 // touching the river bed does not stop it rising
    if (state.inWater && (state.air || deep)) float(dt, throttle, steer);
    else if (!state.air && !hand){ crawl(dt, throttle); if (state.speed > 25) steady(dt); }
    breakTreesAhead(state.vel[0], state.vel[2], Math.hypot(state.vel[0], state.vel[2]));

    jolt.Step(dt, Math.max(1, Math.ceil(dt * 60 - 0.01)));
    readCar();

    stuck = state.upY < 0.35 && Math.abs(state.speed) < 3 ? stuck + dt : 0;
    if (stuck > STUCK_SECONDS || isJammed(dt, throttle)) flip();                       // phones have no flip button

    state.wheels.forEach((w, i) => {
      const m = vehicle.GetWheelLocalTransform(i, axisRight, axisUp);
      const t = m.GetTranslation();
      w.pos = [t.GetX(), t.GetY(), t.GetZ()];
      const q = m.GetRotation().GetQuaternion();
      w.quat = [q.GetX(), q.GetY(), q.GetZ(), q.GetW()];
    });
  }

  /* calls back with every knocked tree or rock that is still moving */
  function eachMoving(fn){
    loose.forEach(o => {
      if (!o.body.IsActive()) return;
      const p = o.body.GetPosition(), q = o.body.GetRotation();
      fn(o.kind, o.index, [p.GetX(), p.GetY(), p.GetZ()], [q.GetX(), q.GetY(), q.GetZ(), q.GetW()]);
    });
  }

  /* the loose rocks back where they lay at the start, asleep */
  function settle(fn){
    loose.forEach(o => {
      if (o.kind !== "rock") return;
      const r = rocks[o.index], id = o.body.GetID();
      rv.Set(r.x, r.y, r.z); qt.Set(...r.q);
      bodies.SetPositionAndRotation(id, rv, qt, Jolt.EActivation_DontActivate);
      o.body.SetLinearVelocity(vec(0, 0, 0)); o.body.SetAngularVelocity(vec(0, 0, 0));
      bodies.DeactivateBody(id);
      fn(o.index, [r.x, r.y, r.z], r.q);
    });
  }

  readCar();
  const destroy = () => Jolt.destroy(jolt);   // Jolt's memory is a fixed size; tests build many worlds
  return { state, step, flip, place, boost, slow, tune, eachMoving, settle, blast, reshape, destroy };
}
