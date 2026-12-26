/* Ready-made car models (models/*.glb, credits in CREDITS.txt), fitted to the same wheels and physics as the built ones. */
import { reflective } from "./car.js";
const { THREE } = window;

const WHEELBASE = 3.5, RIDE = -0.13;                       // as in physics.js; the car's origin rides 0.13 above the ground
const HIDDEN = /shadow|badge|emblem|clearcoat/i, WHEEL = /wheelstock|car_wheel|wheel_wheel/i, BRAKE = /car_brake/i;
let glow = null;
function glowPicture(){
  const c = document.createElement("canvas"), g = c.getContext("2d"), soft = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  c.width = c.height = 64;
  soft.addColorStop(0, "rgba(255,255,255,1)"); soft.addColorStop(0.25, "rgba(255,255,255,.6)"); soft.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = soft; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/* The game mixes light in screen colours, the files store linear ones */
function adapt(material, spec){
  Object.values(material).forEach(v => { if (v && v.isTexture) v.encoding = THREE.LinearEncoding; });
  material.color.convertLinearToSRGB();
  if (spec.paint && material.name === spec.paint.material){
    material.color.setHex(spec.paint.colour);
    material.roughness = 0.4; material.metalness = 0.35;
  }
  if (material.transmission){ material.transmission = 0; material.transparent = true; material.opacity = 0.35; }
  if (material.transparent) material.depthWrite = false;
  reflective(material);
}

function fit(scene, spec){
  const holder = new THREE.Group(), meshes = [];
  holder.add(scene);
  scene.rotation.y += spec.turn;
  holder.updateMatrixWorld(true);
  scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  const boxOf = o => new THREE.Box3().setFromObject(o), middle = o => boxOf(o).getCenter(new THREE.Vector3());
  const tyres = meshes.filter(o => WHEEL.test(o.name) && /tire/i.test(o.material.name));
  if (tyres.length !== 4) throw new Error("expected 4 tyres, found " + tyres.length);
  const spots = tyres.map(middle), mid = spots.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(0.25);
  const size = WHEELBASE / (2 * spots.reduce((s, p) => s + Math.abs(p.z - mid.z), 0) / 4);
  holder.scale.setScalar(size);
  holder.position.set(-mid.x * size, RIDE - Math.min(...tyres.map(o => boxOf(o).min.y)) * size, -mid.z * size);
  holder.updateMatrixWorld(true);
  return { holder, meshes, tyres, middle, boxOf };
}

/* spec: { file, turn, paint, lamps, tails }. Lamp places are in the file's own coordinates.
   The car appears once the file has loaded; if that fails, `spare` builds a stand-in. */
export function importCar(spec, spare){
  const group = new THREE.Group(), hubs = [], beams = [], ends = [];
  let paint = null, stand = null;
  const car = {
    group, hasDoors: false, openDoors(n){ if (stand) stand.openDoors(n); },
    placeWheels(states){
      if (stand) return stand.placeWheels(states);
      hubs.forEach(h => {
        const s = states.find(w => w.pos[0] * h.home.x > 0 && w.pos[2] * h.home.z > 0);
        if (!s) return;                                  // the physics has not placed the wheels yet
        h.hub.position.set(h.home.x, Math.min(h.home.y + 0.09, s.pos[1] - 0.72 + h.radius), h.home.z);
        h.turning.quaternion.fromArray(s.quat).multiply(OUTWARD);
        h.still.quaternion.setFromUnitVectors(SIDE, axle.copy(SIDE).applyQuaternion(h.turning.quaternion));
      });
    },
    lights(night, braking){
      if (stand) return stand.lights(night, braking);
      beams.forEach(b => { b.visible = night; });
      ends.forEach(e => { e.visible = night || braking; e.material.opacity = braking ? 1 : 0.45; });
      if (paint) paint.emissive.copy(paint.color).multiplyScalar(night ? 0.28 : 0);
    }
  };
  const SIDE = new THREE.Vector3(1, 0, 0), OUTWARD = new THREE.Quaternion(0, 1, 0, 0), axle = new THREE.Vector3();

  function build(gltf){
    const parent = group.parent;
    if (parent) parent.remove(group);                      // measure and re-hang the wheels in the car's own space
    const { holder, meshes, tyres, middle, boxOf } = fit(gltf.scene, spec);
    new Set(meshes.map(o => o.material)).forEach(m => { adapt(m, spec); if (spec.paint && m.name === spec.paint.material) paint = m; });
    const toCar = holder.matrixWorld.clone().multiply(new THREE.Matrix4().makeRotationY(spec.turn));
    group.add(holder);
    const list = tyres.map(o => {
      const home = middle(o), box = boxOf(o), hub = new THREE.Group(), turning = new THREE.Group(), still = new THREE.Group();
      hub.position.copy(home); hub.add(turning, still); group.add(hub);
      return { home, hub, turning, still, radius: (box.max.y - box.min.y) / 2 };
    });
    group.updateMatrixWorld(true);
    meshes.forEach(o => {
      if (HIDDEN.test(o.name) || HIDDEN.test(o.material.name)){ o.visible = false; return; }
      o.castShadow = !o.material.transparent; o.receiveShadow = true;
      const rolls = WHEEL.test(o.name);
      if (!rolls && !BRAKE.test(o.name)) return;
      const spot = middle(o), own = list.reduce((a, b) => a.home.distanceTo(spot) < b.home.distanceTo(spot) ? a : b);
      own[rolls ? "turning" : "still"].attach(o);
    });
    glow = glow || glowPicture();
    const lamp = (place, colour, across) => [-1, 1].map(s => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: colour, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      sprite.position.set(...place).applyMatrix4(toCar);
      sprite.position.x = Math.abs(sprite.position.x) * s;
      sprite.scale.setScalar(across);
      group.add(sprite);
      return sprite;
    });
    beams.push(...lamp(spec.lamps, 0xFFF3D6, 0.75));
    ends.push(...lamp(spec.tails, 0xFF2A18, 0.6));
    hubs.push(...list);
    if (parent) parent.add(group);
  }
  car.ready = new Promise((done, fail) => new THREE.GLTFLoader().load(spec.file, done, undefined, fail)).then(build).catch(err => {
    console.error("Car model did not load, using the built one:", spec.file, err);
    group.clear(); hubs.length = 0;
    stand = spare();
    group.add(stand.group);
  });
  return car;
}
