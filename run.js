/* One run from start to safety, with something eating the road behind you. Shared by City Escape (escape.js) and Inferno Road (inferno.js);
   a level brings its way (route), its setting (sky and light), its world and its words. */
import initJolt from "./lib/jolt-physics.wasm-compat.js";
import { createPhysics } from "./physics.js";
import { createEffects } from "./effects.js";
import { createDust, setSurroundings } from "./car.js";
import { CARS } from "./garage.js";
import { createLook } from "./post.js";
import { thumbs } from "./touch.js";
import { createCockpit } from "./cockpit.js";
import { createAudio } from "./audio.js";
import { createPause } from "./pause.js";
import { picture } from "./city.js";

const $ = id => document.getElementById(id), { THREE } = window, go = $("go");
const PHONE = matchMedia("(pointer: coarse)").matches, LESS = "emberfall-less-flashing", HELP = "emberfall-help-steer";
let less = false, help = false; try { less = localStorage.getItem(LESS) === "on"; help = localStorage.getItem(HELP) === "on"; } catch (e){ /* full effects */ }
const CALM = less || matchMedia("(prefers-reduced-motion: reduce)").matches, HOLD = PHONE ? "Tap ▲ to go" : "Hold W or ↑ to go";
const HEAD_START = 60, FIRST_WAIT = 4, CATCH_UP = 0.8, NEAR = 30, NEAR_SPEED = 14, LONGEST_LEAD = 60;    // the falling street: metres, seconds, share of the car's top speed, and when closer than 30 m a pace anyone can outrun; metres
const FALL_AHEAD = 105, FALL_TIME = 3.4, SLOW = 0.34;

async function main(level){
  const { START, GAP, SAFE, BOOSTS, CHECKPOINTS, FRONT_END, DROWN, createRoute, physicsWorld, steerFor, groundAt, onLand, roadX, roadY, inTunnel } = level.way, { words } = level;
  /* ── picture ── */
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, PHONE ? 1.5 : 1.75));
  renderer.setSize(innerWidth, innerHeight);
  const look = createLook(renderer, PHONE);
  $("view").appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.6, 860);
  const { sun, toSun, sunlight = 1, follow } = level.setting(scene, renderer, PHONE, CALM);
  if (!PHONE){
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 50, far: 700 });
    sun.shadow.normalBias = 0.3;
  }

  /* ── world ── */
  /* the sky as a mirror picture for window glass and wet road */
  const above = new THREE.CubeCamera(1, 900, new THREE.WebGLCubeRenderTarget(256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
  above.update(renderer, scene);
  const route = createRoute(), city = level.build(scene, route, PHONE, above.renderTarget.texture, CALM);
  /* ash drifting past the camera */
  const ASH = CALM ? 0 : PHONE ? 90 : 260, REACH = 34, ash = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xFFC58A, size: 0.09, transparent: true, opacity: 0.75, depthWrite: false }));
  ash.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ASH * 3).map(() => (Math.random() - 0.5) * REACH * 2), 3));
  ash.frustumCulled = false; scene.add(ash);
  function driftAsh(dt){
    const a = ash.geometry.attributes.position, c = camera.position.toArray(), move = [1.5 * dt, -0.7 * dt, 0.8 * dt];
    for (let i = 0; i < a.array.length; i++){ const k = i % 3; let v = a.array[i] + move[k]; if (v > c[k] + REACH) v -= REACH * 2 * Math.ceil((v - c[k] - REACH) / (REACH * 2)); else if (v < c[k] - REACH) v += REACH * 2 * Math.ceil((c[k] - REACH - v) / (REACH * 2)); a.array[i] = v; }
    a.needsUpdate = true;
  }
  const physics = createPhysics(await initJolt(), physicsWorld(route)), state = physics.state;
  let effects = null;
  createEffects(renderer, CALM).then(e => { effects = e; }, e => console.warn("Playing without Effekseer:", e));
  const dust = createDust(scene, PHONE ? 30 : 70), clouds = createDust(scene, PHONE ? 40 : 90);

  /* ── car ── */
  const car = new THREE.Group(), models = [], cockpit = createCockpit(level.wet);
  scene.add(car); car.add(cockpit.group);
  /* the dark patch under a car, also where no sun reaches */
  const under = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ fog: false, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    map: picture(64, 64, g => { const s = g.createRadialGradient(32, 32, 8, 32, 32, 32); s.addColorStop(0, "rgba(0,0,0,.75)"); s.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = s; g.fillRect(0, 0, 64, 64); }, false) }));
  car.add(under);
  let pick = 0, model = null;
  try { pick = Math.max(0, CARS.findIndex(c => c.name === localStorage.getItem("emberfall-car"))); } catch (e){ /* private mode: start with the first */ }
  function chooseCar(i){
    pick = i;
    if (model){
      model.group.visible = false;
      const old = models.indexOf(model);
      if (PHONE && old !== i){ models[old] = null; car.remove(model.group); Promise.resolve(model.ready).then(release(model.group)); }    // a phone has room for one car's pictures
    }
    const mine = model = models[i] = models[i] || CARS[i].make();
    model.group.visible = true;
    car.add(model.group);
    physics.tune(CARS[i]); cockpit.paint(CARS[i].colour);
    go.disabled = true; go.textContent = "Loading the car…";
    Promise.resolve(model.ready).then(() => { if (model !== mine) return; renderer.compile(scene, camera); go.disabled = false; go.textContent = words.go; });
    try { localStorage.setItem("emberfall-car", CARS[i].name); } catch (e){ /* not remembered, nothing else lost */ }
    document.querySelectorAll("#cars button").forEach((b, k) => b.setAttribute("aria-pressed", k === i));
  }
  const release = group => () => group.traverse(o => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach(m => { ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "specularMap", "glossinessMap", "clearcoatMap", "clearcoatRoughnessMap", "clearcoatNormalMap"].forEach(k => m[k] && m[k].dispose()); m.dispose(); }); });
  function pose(){
    car.position.fromArray(state.pos); car.quaternion.fromArray(state.quat);
    model.placeWheels(state.wheels);
    under.visible = !state.air; under.position.y = state.wheels[0].pos[1] - 0.68;
    sun.position.copy(car.position).addScaledVector(toSun, 330); sun.target.position.copy(car.position);
  }
  setSurroundings(new THREE.PMREMGenerator(renderer).fromCubemap(above.renderTarget.texture).texture);    // what the paint reflects

  /* ── input ── */
  const keys = {}, touch = {};
  const nextView = () => { camMode = (camMode + 1) % 3; };          // behind, bonnet, driver's seat
  $("cam").addEventListener("click", nextView);
  let camMode = 0, running = false, finished = false;
  addEventListener("keydown", e => {
    if (pause.on) return;
    if (e.code === "Space" && running && !finished || e.code.startsWith("Arrow")) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === "KeyC") nextView();
    if (e.code === "KeyR" && running && !finished) respawn("Back on the road");
    if (e.code === "KeyM") sound.toggle();
  });
  addEventListener("keyup", e => { keys[e.code] = false; });
  addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
  if (PHONE) document.body.classList.add("touch");
  const letGo = thumbs(touch);

  const sound = createAudio(level.music, { rain: level.wet });
  /* "Help me steer": on the start screen and in the pause menu */
  const helpers = [$("help"), document.createElement("input")], helpLabel = document.createElement("label");
  function setHelp(on){ help = on; helpers.forEach(h => { h.checked = on; }); try { localStorage.setItem(HELP, on ? "on" : "off"); } catch (e){ /* not remembered */ } }
  helpers[1].type = "checkbox"; helpLabel.className = "opt"; helpLabel.append(helpers[1], " Help me steer");
  helpers.forEach(h => { h.checked = help; h.addEventListener("change", () => setHelp(h.checked)); });
  const pause = createPause({ can: () => running && !finished, extra: helpLabel,
    changed(on){ sound.pause(on); letGo(); for (const k in keys) keys[k] = false; if (!on && moved) toast("Ready?", "Keep driving", HOLD); },
    choices: [["Start again", () => restart()], ["Change car", () => location.reload()], ["Back to the valley", "index.html"]] });

  /* ── the run ── */
  let helpDue = 0, tipped = 0, saved = START, moved = false, front = START - HEAD_START, drawn = front, clock = 0, sinceStart = 0, shake = 0, burn = 0, timeScale = 1, lastZ = START, topSpeed = 0, best = 0, flying = false, dustDue = 0, toastTimer = 0, restarts = 0, helped = false, doneTimer = 0, lane = 0, closest = Infinity;
  const title = document.querySelector("#done h2").textContent;
  const blasts = [...level.blasts || []];
  const height = (x, z) => groundAt(x, z, front);
  function toast(kind, name, sub, time = 3400){
    const t = $("toast");
    [["kind", kind], ["name", name], ["sub", sub]].forEach(([c, text]) => { t.querySelector("." + c).textContent = text; });
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), time);
  }
  /* move the falling edge, in the picture and in Jolt together */
  function setFront(to){
    const a = Math.min(drawn, to) - 45, b = Math.max(drawn, to) + 10;
    front = drawn = to;
    for (let z = a + 25; z < b + 25; z += 50) if (onLand(z - 25) || onLand(z + 25)) physics.reshape(roadX(z), z, 30, height);
    city.redraw(a - 10, b + 10, front);
  }
  function putAt(at, all = false){
    city.reset(all);
    setFront(Math.min(at - HEAD_START - 10, FRONT_END));
    physics.place(roadX(at), roadY(at) + 0.9, at, Math.atan2(roadX(at + 8) - roadX(at), 8));
    lastZ = at; flying = false; sinceStart = lane = 0; moved = false; $("air").hidden = true;
    pose(); camPos.set(car.position.x, car.position.y + 6, car.position.z - 15);
  }
  /* the whole run again, at once: everything that fell stands again */
  function restart(){
    clearTimeout(doneTimer); $("done").hidden = true; document.querySelector("#done h2").textContent = title;
    city.falling.forEach(f => { f.age = -1; f.mesh.rotation.set(0, 0, 0); f.mesh.position.set(f.building.x, f.building.y, f.building.z); });
    blasts.splice(0, blasts.length, ...level.blasts || []);
    finished = helped = false; saved = START; closest = Infinity; clock = topSpeed = best = restarts = burn = shake = helpDue = 0; timeScale = 1;
    letGo(); putAt(START, true); physics.settle((i, [x, , z], q) => city.moveChunk(i, [x, -60, z], q));      // hidden until something falls, as at the start
    toast(words.start[0], words.start[1], HOLD);
    hud();
  }
  const AFTER_JUMP = CHECKPOINTS.find(z => z > GAP[1]);
  function respawn(why, hint = "You are at the last safe spot"){
    restarts++;
    const at = saved = Math.max(saved, [...CHECKPOINTS].reverse().find(z => z <= lastZ - 8) ?? START, lastZ > GAP[1] + 2 ? AFTER_JUMP : START);      // a landed jump is never asked for again
    putAt(at);
    physics.boost(14);
    toast("Try again", why, !help && restarts > 2 && restarts % 2 ? "Too hard? Pause and tick Help me steer" : hint); sound.lost(); sound.say(why + ". Try again!");
  }
  function collapse(dt){
    const z = state.pos[2];
    if (sinceStart > FIRST_WAIT){
      let to = Math.max(front + (z - front > NEAR ? CARS[pick].top * CATCH_UP : NEAR_SPEED) * dt, z - LONGEST_LEAD);
      to = Math.min(to, FRONT_END);
      if (to - drawn > 6){
        setFront(to);
        if (onLand(to)) for (let i = 0; i < 3; i++) clouds.add(roadX(to) + (Math.random() - 0.5) * 26, roadY(to) + 1, to + Math.random() * 6, 0, 3, 3.5, false);
      } else front = to;
    }
    city.falling.forEach(f => {
      const b = f.building;
      if (f.age < 0){
        if (z < b.z - FALL_AHEAD) return;
        f.age = 0; sound.boom(0.8); shake = Math.max(shake, 0.55);
        physics.blast(b.x * 0.4 + roadX(b.z) * 0.6, b.y + b.tall / 2, b.z, 20, 4, 0);
      }
      if (f.age >= FALL_TIME) return;
      f.age = Math.min(FALL_TIME, f.age + dt);
      const t = f.age / FALL_TIME, k = t * t;
      f.mesh.rotation.set((b.ruin - 0.5) * 0.25 * k, 0, b.side * 0.4 * k);
      f.mesh.position.set(b.x + b.side * 4 * k + (CALM ? 0 : Math.sin(f.age * 60) * 0.12), b.y - b.tall * 0.72 * k * Math.sqrt(t), b.z);
      if (Math.random() < dt * 14) clouds.add(b.x - b.side * b.wide * 0.55, b.y + 2 + Math.random() * 9, b.z + (Math.random() - 0.5) * b.long, -b.side * 5, 0, 4 + k * 4, false);
    });
    city.deck.forEach(d => {
      if (front < d.end || !d.g.visible) return;
      d.vel += 20 * dt; d.g.position.y -= d.vel * dt; d.g.rotation.x += d.lean * dt; d.g.rotation.z += d.lean * 0.7 * dt;
      if (d.g.position.y < -20) d.g.visible = false;
    });
    if (blasts.length && z > blasts[0] - 48){
      const at = blasts.shift(), side = at % 4 ? 1 : -1, x = roadX(at) + side * 15.5, y = roadY(at) + 1;
      if (effects) effects.explode(x, y, at, 1.15);
      sound.boom(1.1); shake = Math.max(shake, 0.8);
      for (let i = 0; i < 4; i++) clouds.add(x, y + 2, at, 0, 0, 3, false);
    }
  }
  const toProp = new THREE.Vector3();
  function hitProps(dt){
    const speed = Math.hypot(state.vel[0], state.vel[2]);
    city.props.forEach(p => {
      if (p.vel){
        if (p.g.position.y < -30) return;
        p.vel.y -= 20 * dt; p.g.position.addScaledVector(p.vel, dt);
        p.g.rotation.x += p.spin.x * dt; p.g.rotation.y += p.spin.y * dt; p.g.rotation.z += p.spin.z * dt;
        const y = height(p.g.position.x, p.g.position.z) + 0.3;
        if (p.g.position.y < y && p.vel.y < 0 && p.g.position.y > y - 3){ p.g.position.y = y; p.vel.multiplyScalar(0.55); p.vel.y *= -0.6; p.spin.multiplyScalar(0.5); }
        return;
      }
      if (p.home.z < front - 3){ p.vel = new THREE.Vector3(0, 1, 0); p.spin = new THREE.Vector3(1, 0.4, 0.8); return; }
      toProp.copy(p.g.position).sub(car.position);
      if (Math.abs(toProp.z) > p.reach + 2.4 || Math.abs(toProp.x) > p.reach || Math.abs(toProp.y) > 3 || speed < 4) return;
      p.vel = new THREE.Vector3(state.vel[0] * 0.8 + Math.sign(toProp.x || 1) * 5, 4 + speed * 0.13, state.vel[2] * 0.95);
      p.spin = new THREE.Vector3(4 + Math.random() * 5, Math.random() * 5, (Math.random() - 0.5) * 9);
      shake = Math.max(shake, 0.3); sound.boom(0.3);
      if (p.heavy) physics.slow(0.75);
    });
  }
  /* what a level may use for its own dangers */
  /* the whole way as one strip: car, danger behind, jump, finish */
  const along = z => Math.max(0, Math.min(100, (z - START) / (SAFE - START) * 100)), strip = (() => {
    const map = document.createElement("section"), track = document.createElement("div");
    const add = (kind, from, to, name) => { const e = document.createElement("i"); e.className = kind; e.style.left = along(from) + "%"; if (to !== undefined) e.style.width = along(to) - along(from) + "%"; if (name){ const b = document.createElement("b"); b.textContent = name; e.append(b); } track.append(e); return e; };
    map.id = "strip"; map.className = "panel"; map.setAttribute("role", "img"); map.setAttribute("aria-label", "Map of the road: " + level.way.STOPS.map(s => s[0].toLowerCase()).join(", ") + ", finish");
    const gone = add("gone", START, START);
    for (const [name, from, to] of level.way.STOPS) add(name.toLowerCase(), from, to, name);
    add("finish", SAFE, undefined, "Finish");
    const car = add("car", START);
    map.append(track); $("way").after(map);
    return { car, gone };
  })();
  const world = { state, physics, sound, clouds, car, height, toast, get effects(){ return effects; }, get running(){ return moved && !finished; }, get front(){ return front; }, shake(n){ shake = Math.max(shake, n); } };
  function drive(dt){
    const z = state.pos[2];
    let throttle = (keys.KeyW || keys.ArrowUp || touch.gas ? 1 : 0) - (keys.KeyS || keys.ArrowDown || touch.brake || touch.stop && state.speed > 1 ? 1 : 0), hand = keys.Space ? 1 : 0;
    let steer = (keys.KeyD || keys.ArrowRight || touch.right ? 1 : 0) - (keys.KeyA || keys.ArrowLeft || touch.left ? 1 : 0);
    if (help && !finished){                     // keeps to the road by itself; the player may still swerve, but not off it
      const off = state.pos[0] - roadX(z);
      if (moved) helped = true;
      const drift = off + (state.vel[0] - (roadX(z + 1) - roadX(z)) * state.vel[2]) * 0.7;      // where a swerve will have taken it
      if (state.speed > -0.5 && (!steer || Math.abs(drift) > 5 && drift * steer < 0)) steer = steerFor(state, lane); else if (steer) lane = Math.max(-5, Math.min(5, off));      // stays in the lane the player picked
    }
    if (z > BOOSTS[0][0] && z < GAP[0] + 2 && state.speed > 8){ steer = steerFor(state); throttle = 1; hand = lane = 0; }    // straight off the ramp, whoever drives
    if (finished){ steer = steerFor(state); throttle = state.speed > 2 ? -1 : 0; hand = state.speed > 2 ? 0 : 1; }
    physics.step(dt, { throttle, steer, hand });
    cockpit.steer(steer, dt);
    physics.eachMoving((kind, i, pos, quat) => city.moveChunk(i, pos, quat));
    pose();
    model.lights(level.night || inTunnel(z), throttle * state.speed < -0.5 || !!hand);
    BOOSTS.forEach(([at, speed], i) => { if (lastZ <= at && state.pos[2] > at && state.speed > 3 && (!i || Math.abs(state.pos[0] - roadX(at)) < 5.5)){ if (!i) physics.place(...state.pos.slice(0, 2), state.pos[2], Math.atan2(roadX(at + 8) - roadX(at), 8));      // a car that comes in crooked would hit the wall
      physics.boost(i ? Math.max(speed, Math.min(60, state.speed + 8)) : speed); shake = Math.max(shake, 0.4); toast("Boost", "Hold on!", ""); sound.whoosh(); sound.say("Hold on!"); } });
    lastZ = state.pos[2];
    topSpeed = Math.max(topSpeed, state.speed);
    const fast = Math.hypot(state.vel[0], state.vel[2]);
    dustDue = !state.air && fast > 9 ? dustDue + dt * Math.min(34, fast) * (hand ? 1.6 : 0.8) : 0;
    for (; dustDue >= 1; dustDue--){
      toProp.fromArray(state.wheels[Math.random() < 0.5 ? 2 : 3].pos).applyQuaternion(car.quaternion).add(car.position);
      dust.add(toProp.x, toProp.y - 0.5, toProp.z, state.vel[0] * 0.25, state.vel[2] * 0.25, Math.min(1, fast / 34), level.wet || hash2(lastZ));
    }
  }
  const hash2 = z => Math.sin(z * 0.13) > 0.4;               // now and then the wheels cross a wet patch
  function jump(){
    const z = state.pos[2], over = state.air && z > GAP[0] + 1 && z < GAP[1] + 25;
    if (over && !flying){ flying = true; $("air").hidden = false; }
    if (flying){
      best = Math.max(best, z - GAP[0]);
      $("air").textContent = Math.max(0, z - GAP[0]).toFixed(1) + " m";
      if (!over){ flying = false; shake = 1; sound.boom(0.7); for (let i = 0; i < 5; i++) clouds.add(car.position.x, car.position.y, car.position.z, 0, 4, 1.6, false); setTimeout(() => { $("air").hidden = true; }, 1300); }
    }
    return !CALM && flying && z < GAP[1] - 6;
  }
  const camPos = new THREE.Vector3(), want = new THREE.Vector3(), jolt = new THREE.Vector3();
  let wasFilm = false, oldYaw = 0, lean = 0;
  function moveCamera(dt, film){
    const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw), p = car.position;
    if (film) camPos.set(p.x + sin * 9 + cos * 7, p.y - 0.6, p.z + cos * 9 - sin * 7);
    else if (camMode === 1) camPos.set(0, 2.35, 1.5).applyQuaternion(car.quaternion).add(p);
    else {
      const far = camera.aspect < 0.8 ? 11 : 9.5, lead = 0.08 * timeScale;           // lead: so the camera is not left behind at speed
      want.set(p.x - sin * far + state.vel[0] * lead, p.y + far * 0.37, p.z - cos * far + state.vel[2] * lead);
      if (wasFilm) camPos.copy(want); else camPos.lerp(want, Math.min(1, dt * 9));
    }
    const inside = !film && camMode === 2 && running;
    cockpit.group.visible = inside; document.body.classList.toggle("inside", inside); model.group.visible = !inside;
    camera.near = inside ? 0.08 : 0.6;
    if (inside) camPos.copy(cockpit.eye).applyQuaternion(car.quaternion).add(p);
    wasFilm = film;
    camera.position.copy(camPos);
    const fast = Math.min(1, Math.abs(state.speed) / 54), rattle = CALM ? 0 : (shake * 0.55 + fast * fast * 0.05) * (inside ? 0.12 : 1);
    camera.position.add(jolt.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(rattle));
    if (film) camera.lookAt(p.x, p.y + 1.2, p.z); else if (inside){ camera.up.set(0, 1, 0).applyQuaternion(car.quaternion); camera.lookAt(want.copy(cockpit.ahead).applyQuaternion(car.quaternion).add(p)); camera.up.set(0, 1, 0); } else camera.lookAt(p.x + sin * 9, p.y + 1.9, p.z + cos * 9);
    const turned = state.yaw - oldYaw, rate = Math.atan2(Math.sin(turned), Math.cos(turned)) / Math.max(dt, 0.001); oldYaw = state.yaw;
    lean += (Math.max(-0.05, Math.min(0.05, rate * 0.05)) - lean) * Math.min(1, dt * 4);
    if (!film && !inside && !CALM) camera.rotateZ(lean);                       // leans into the bend
    const fov = (film ? 58 : 62 + (CALM ? 0 : fast * 17)) + (camera.aspect < 0.8 ? 10 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix();
    shake = Math.max(0, shake - dt * 1.7);
  }
  function hud(){
    const kmh = Math.abs(Math.round(state.speed * 3.6)); cockpit.gauge(kmh, state.rpm);
    const z = state.pos[2], lead = Math.max(0, Math.min(100, (z - front) / LONGEST_LEAD * 100));
    strip.car.style.left = along(z) + "%"; strip.gone.style.width = along(front) + "%";
    $("speed").firstChild.nodeValue = kmh;
    document.querySelector("#bar i").style.width = Math.min(100, kmh / 2.1) + "%";
    $("left").textContent = z > SAFE ? "SAFE" : Math.max(0, Math.round(SAFE - z)) + " m";
    $("clocknow").textContent = clock.toFixed(1) + " s";
    $("gapbar").firstElementChild.style.width = lead + "%"; $("gapbar").setAttribute("aria-valuenow", Math.round(lead)); $("gapbar").classList.toggle("low", lead < 35);
  }
  function finish(){
    finished = true; sound.win(); sound.say(words.safe);
    const key = level.record + CARS[pick].name + (helped ? "-helped" : "");      // a helped run has its own best time
    let record = Infinity;
    try { record = +localStorage.getItem(key) || Infinity; if (clock < record) localStorage.setItem(key, clock.toFixed(2)); } catch (e){ /* best time is not kept */ }
    if (record < Infinity && clock < record) document.querySelector("#done h2").textContent = "New best! " + (record - clock).toFixed(2) + " s faster";
    $("result").replaceChildren(...[["Time", clock.toFixed(1) + " s"], ["Best in " + CARS[pick].name + (helped ? ", with help" : ""), Math.min(record, clock).toFixed(1) + " s"], ["Top speed", Math.round(topSpeed * 3.6) + " km/h"], ["Closest call", Math.max(0, closest).toFixed(0) + " m"], ["Restarts", restarts], ...city.hits ? [["Hits", city.hits()]] : []]
      .flatMap(([a, b]) => { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = a; dd.textContent = b; return [dt, dd]; }));
    doneTimer = setTimeout(() => { $("done").hidden = false; $("again").focus(); }, 1500);
  }
  $("again").addEventListener("click", restart);

  /* one frame of the game; real is the time that passed on the clock on the wall */
  const DRIVE = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"];
  function tick(real, wall = real){
    const film = jump();
    timeScale += ((film ? SLOW : 1) - timeScale) * Math.min(1, real * 10);
    const dt = real * timeScale;
    moved = moved || DRIVE.some(k => keys[k]) || Object.values(touch).some(Boolean);
    document.body.classList.toggle("start", !moved);
    if (!finished && (moved || clock)) clock += wall;       // real seconds, also in slow motion
    if (!finished && moved) sinceStart += dt;
    drive(dt); hitProps(dt); if (!finished) collapse(dt);
    if (city.tick) city.tick(dt, world);
    const [, y, z] = state.pos, lost = z < front - 5 || y < roadY(z) - 9 && z > START || (!onLand(z) && z < GAP[1] + 5 && y < DROWN);
    if (lost && !finished){ burn = 1; z < front - 5 ? respawn(words.caught, "Keep your speed up and stay on the road") : respawn(words.fell, "Stay in the middle of the road"); }
    /* behind the buildings, or wedged: nobody should have to work that out alone */
    const away = Math.abs(state.pos[0] - roadX(z)) > 21, wedged = Math.abs(state.speed) < 1.5 && (keys.KeyW || keys.ArrowUp || touch.gas) && !keys.Space;
    helpDue = !finished && !lost && !state.air && (away || wedged) ? helpDue + dt : 0;
    if (helpDue > (away ? 1.2 : 2)){ helpDue = 0; away ? respawn("You left the road", "Stay between the white lines") : respawn("Your car was stuck", "Steer away from the wall"); }
    tipped = !finished && !lost && state.upY < 0.82 ? tipped + dt : 0;      // leaning on a rail
    if (tipped > 1.5){ tipped = 0; respawn("Your car was stuck", "Steer away from the wall"); }
    if (sinceStart > FIRST_WAIT + 2 && !finished) closest = Math.min(closest, z - front);
    if (z > SAFE && !finished) finish();
    burn = Math.max(0, burn - real * 1.4); $("burn").style.opacity = Math.max(burn * 0.8, finished || !moved ? 0 : Math.min(0.75, (1 - (z - front) / (LONGEST_LEAD * 0.35)) * 0.9));
    moveCamera(real, film);
    dust.update(dt, camera.quaternion); clouds.update(dt * 0.55, camera.quaternion);
    sound.update({ speed: Math.min(1, Math.abs(state.speed) / CARS[pick].top), rpm: state.rpm, danger: Math.max(0, 1 - (z - front) / (LONGEST_LEAD * 1.4)), slide: !!keys.Space && !state.air && Math.abs(state.speed) > 6, off: finished });
  }
  function draw(dt){
    follow(camera, dt * timeScale, state.pos[2]);
    if (city.draw) city.draw(dt * timeScale, camera, state);
    driftAsh(dt * timeScale);
    look(scene, camera, { toSun, sunlight, speed: CALM ? 0 : Math.max(0, Math.abs(state.speed) / 50 - 0.3), extra: effects && (() => effects.draw(dt * timeScale, camera)) });
  }
  function showroom(now, dt){
    physics.step(dt, { throttle: 0, steer: 0, hand: 1 });
    pose();
    const a = state.yaw + (level.angle || 0.6) + (CALM ? 0 : Math.sin(now * 0.00022) * 0.6), far = camera.aspect < 0.8 ? 14 : 8.6;
    camera.position.set(car.position.x + Math.sin(a) * far, car.position.y + far * 0.24, car.position.z + Math.cos(a) * far);
    camera.lookAt(car.position.x, car.position.y + (camera.aspect < 0.8 ? -0.6 : 0.9), car.position.z);
    draw(dt);
  }
  let last = performance.now(), hudDue = 0, slowFor = 0;
  function frame(now){
    requestAnimationFrame(frame);
    const wall = Math.min(0.5, (now - last) / 1000), dt = Math.min(0.05, wall);
    last = now;
    if (!running) return showroom(now, dt);
    if (pause.on) return;
    /* a device that cannot keep up gets a softer picture instead of a slow game */
    slowFor = wall < 0.4 && wall > 0.024 ? slowFor + wall : Math.max(0, slowFor - wall);
    if (slowFor > 2 && renderer.getPixelRatio() > 1){ slowFor = 0; renderer.setPixelRatio(1); }
    tick(dt, wall);
    if ((hudDue += dt) > 0.06){ hudDue = 0; hud(); }
    draw(dt);
  }
  addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); if (pause.on) draw(0); });

  CARS.forEach((c, i) => {
    const b = document.createElement("button"), name = document.createElement("b"), kind = document.createElement("span");
    b.type = "button"; b.style.setProperty("--c", c.colour);
    name.textContent = c.name; kind.textContent = c.kind + " · " + Math.round(c.top * 3.6) + " km/h";
    try { const t = +localStorage.getItem(level.record + c.name); if (t) kind.textContent += " · best " + t.toFixed(1) + " s"; } catch (e){ /* no best time to show */ }
    b.append(name, kind); b.addEventListener("click", () => chooseCar(i));
    $("cars").append(b);
  });
  $("less").checked = less;
  $("less").addEventListener("change", e => { try { localStorage.setItem(LESS, e.target.checked ? "on" : "off"); } catch (x){ /* not remembered */ } location.reload(); });
  chooseCar(pick);
  $("gate").classList.add("ready");
  go.addEventListener("click", () => {
    $("gate").classList.add("gone"); setTimeout(() => $("gate").remove(), 900);
    document.body.classList.add("driving");
    camPos.copy(camera.position); running = true; last = performance.now();
    sound.start();
    toast(words.start[0], words.start[1], HOLD + ". " + words.start[2]); sound.say(words.start[0] + " " + words.start[1]);
  });
  window.__E = { state, physics, city, route, camera, scene, keys, steerFor, respawn, restart, get closest(){ return closest; }, get restarts(){ return restarts; }, get front(){ return front; }, get finished(){ return finished; }, get clock(){ return clock; }, get jump(){ return best; }, touch, step(dt){ tick(dt); hud(); draw(dt); } };
  requestAnimationFrame(frame);
}
export const startRun = level => THREE ? main(level).catch(fail) : fail(new Error("three.js did not load"));
function fail(e){
  console.error(e);
  go.textContent = "Could not start the level";
  document.querySelector("#gate p").textContent = "Something did not load. Check the connection and reload the page, or try a newer browser.";
}
