/* Sword, shield and staff float in the valley. Driving through one gives its power for a while. */
const { THREE } = window;
const LASTS = 12, EACH = 5, REACH = 5;                     // seconds, how many of each, metres
export const POWERS = {
  sword: { name: "Sword", does: "Touch an Emberling and it breaks", colour: 0xF5C86B },
  shield: { name: "Shield", does: "Nothing can hurt your car", colour: 0x5FA8E3 },
  staff: { name: "Magic staff", does: "Super speed", colour: 0x7BE36B }
};

export function createPowers(scene, props, car, place){
  const ringGeo = new THREE.TorusGeometry(2.1, 0.09, 6, 36), items = [], worn = {};
  Object.entries(POWERS).forEach(([kind, p]) => {
    const ring = new THREE.MeshBasicMaterial({ color: p.colour });
    for (let i = 0; i < EACH; i++){
      const g = props[kind].clone();
      g.add(new THREE.Mesh(ringGeo, ring));
      const item = { kind, g, move(first){ const [x, y, z] = place(first); g.position.set(x, y + 3, z); g.userData.base = y + 3; } };
      item.move(i === 0);
      scene.add(g); items.push(item);
    }
    worn[kind] = props[kind].clone();                      // shows over the roof while the power lasts
    worn[kind].scale.setScalar(0.6);
    worn[kind].position.y = 4;
    worn[kind].visible = false;
    car.add(worn[kind]);
  });
  let active = null, left = 0;
  function wear(kind){
    if (active) worn[active].visible = false;
    active = kind;
    if (kind){ worn[kind].visible = true; left = LASTS; }
  }
  /* returns "start" or "end" when a power begins or runs out */
  function update(dt, now, x, y, z){
    let news = null;
    if (active){
      left -= dt;
      worn[active].rotation.y += dt * 3;
      worn[active].visible = left > 3 || Math.floor(left * 5) % 2 === 0;       // blinks before it goes
      if (left <= 0){ wear(null); news = "end"; }
    }
    items.forEach((it, i) => {
      const p = it.g.position;
      it.g.rotation.y += dt * 1.6;
      p.y = it.g.userData.base + Math.sin(now * 0.002 + i) * 0.4;
      if (Math.hypot(p.x - x, p.z - z) > REACH || Math.abs(p.y - y) > 7) return;
      wear(it.kind); it.move(false); news = "start";
    });
    return news;
  }
  return { items, update, get active(){ return active; }, get left(){ return left; } };
}
