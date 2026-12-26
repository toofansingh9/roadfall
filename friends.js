/* The five friends as pictures (KayKit Adventurers, CC0), and the three powers made from what they carry. */
import { createWanderers } from "./wander.js";
const { THREE } = window;

const SIZE = 1.15, BLEND = 0.2;                            // seconds to melt from one move into the next
const CAST = [                                             // carries: what stays in their hands
  { file: "knight", carries: ["1H_Sword", "Round_Shield"] },
  { file: "rogue", carries: [] },
  { file: "barbarian", carries: ["1H_Axe"] },
  { file: "archer", carries: ["1H_Crossbow"] },
  { file: "mage", carries: ["2H_Staff"] }
];
const WORN = /_(Hat|Helmet|Cape|Arm|Body|Head|Leg)/;

const load = file => new Promise((done, fail) => new THREE.GLTFLoader().load("models/" + file + ".glb", done, undefined, fail));

function dress(gltf, carries){
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    o.visible = WORN.test(o.name) || carries.includes(o.name);
    o.castShadow = true;
    o.frustumCulled = false;                               // the bones move the body away from where three.js looks for it
    if (o.material.map) o.material.map.encoding = THREE.LinearEncoding;       // the game mixes light in screen colours
  });
}
/* one thing out of a character's hands, centred so that it can spin */
function prop(gltf, name, size){
  const from = gltf.scene.getObjectByName(name), geo = from.geometry.clone(), group = new THREE.Group();
  geo.center();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, from.material.clone());
  mesh.material.emissive.setHex(0xffffff); mesh.material.emissiveMap = mesh.material.map; mesh.material.emissiveIntensity = 0.45;
  mesh.scale.setScalar(size / geo.boundingSphere.radius);
  mesh.rotation.z = 0.35;
  mesh.castShadow = true;
  group.add(mesh);
  return group;
}

export async function createFriends(scene, homes, { heightAt, free }){
  const files = await Promise.all(CAST.map(c => load(c.file)));
  const brains = createWanderers(homes, free);
  const props = { sword: prop(files[0], "2H_Sword", 1.7), shield: prop(files[0], "Badge_Shield", 1.5), staff: prop(files[4], "2H_Staff", 1.9) };
  const bodies = files.map((gltf, i) => {
    dress(gltf, CAST[i].carries);
    const mixer = new THREE.AnimationMixer(gltf.scene), moves = {};
    gltf.animations.forEach(a => { moves[a.name] = mixer.clipAction(a); });
    gltf.scene.scale.setScalar(SIZE);
    gltf.scene.visible = false;
    scene.add(gltf.scene);
    return { group: gltf.scene, mixer, moves, now: null };
  });
  function update(dt, car, vel){
    brains.update(dt, car, vel);
    brains.list.forEach((w, i) => {
      const b = bodies[i];
      b.group.visible = w.awake;
      if (!w.awake) return;
      if (b.now !== w.mood){
        const next = b.moves[w.mood].reset().play();
        if (b.now) next.crossFadeFrom(b.moves[b.now], BLEND);
        b.now = w.mood;
      }
      b.mixer.update(dt);
      b.group.position.set(w.x, heightAt(w.x, w.z), w.z);
      b.group.rotation.y = w.yaw;
    });
  }
  return { list: brains.list, props, update };
}
