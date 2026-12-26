/* The view from the driver's seat: dashboard, wheel, dials, pillars and (in the rain) wipers. The same for every car; right-hand drive. */
const { THREE } = window;
export function createCockpit(wet){
  const group = new THREE.Group(), eye = new THREE.Vector3(-0.37, 1.16, -0.18), ahead = new THREE.Vector3(-0.33, 0.98, 12);
  const mat = (color, more) => new THREE.MeshPhongMaterial({ color, shininess: 18, specular: 0x333333, ...more });
  const dark = mat(0x17181b), trim = mat(0x2a2c31), silver = mat(0x9aa0a6, { shininess: 90 }), hood = mat(0x2255cc, { shininess: 110, specular: 0x99aabb });
  const add = (geo, m, x, y, z, parent = group) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o; };
  const box = (w, h, l) => new THREE.BoxGeometry(w, h, l);
  /* bonnet, seen over the dashboard */
  const lid = new THREE.PlaneGeometry(1.7, 1.5, 12, 8).rotateX(-Math.PI / 2), p = lid.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, -0.1 * p.getX(i) ** 2 - 0.09 * (p.getZ(i) + 0.75) ** 2 + (Math.abs(Math.abs(p.getX(i)) - 0.55) < 0.12 ? 0.02 : 0));
  lid.computeVertexNormals();
  add(lid, hood, 0, 0.84, 1.65);
  /* dashboard: a rounded shelf across the car, with a hood over the dials */
  const shelf = new THREE.Shape(); shelf.moveTo(0, 0); shelf.lineTo(0, -0.5); shelf.lineTo(-0.5, -0.5); shelf.lineTo(-0.5, -0.12); shelf.quadraticCurveTo(-0.48, 0.02, -0.3, 0.03); shelf.lineTo(0, 0);
  add(new THREE.ExtrudeGeometry(shelf, { depth: 1.7, bevelEnabled: false }).rotateY(-Math.PI / 2), dark, 0.85, 0.86, 0.95).scale.z = 1;
  add(new THREE.CylinderGeometry(0.21, 0.21, 0.2, 24, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateZ(Math.PI / 2), trim, eye.x, 0.86, 0.5).scale.set(1.15, 0.55, 1);
  add(box(1.66, 0.012, 0.012), silver, 0, 0.79, 0.445);
  add(box(0.34, 0.17, 0.02), trim, 0.06, 0.8, 0.44);
  [-0.72, 0.36, 0.68].forEach(x => { for (let i = 0; i < 4; i++) add(box(0.16, 0.008, 0.02), silver, x, 0.76 + i * 0.022, 0.44); });
  /* pillars, roof edge, mirror */
  [-1, 1].forEach(s => { const a = add(box(0.075, 0.85, 0.06), dark, s * 0.83, 1.18, 0.55); a.rotation.set(-0.72, 0, s * 0.2); add(box(0.05, 0.36, 1.6), dark, s * 0.92, 0.72, 0); });
  add(box(1.5, 0.05, 0.3), dark, 0, 1.49, 0.12);
  add(box(0.24, 0.065, 0.02), trim, 0, 1.4, 0.32); add(box(0.22, 0.05, 0.004), mat(0x3d4652, { shininess: 100 }), 0, 1.4, 0.308);
  /* dials */
  const c = document.createElement("canvas"); c.width = 384; c.height = 160;
  const g = c.getContext("2d"), dials = new THREE.CanvasTexture(c);
  add(new THREE.PlaneGeometry(0.25, 0.104).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: dials }), eye.x, 0.872, 0.385).rotation.x = 0.2;
  let shown = "";
  function gauge(kmh, rpm){
    if (!group.visible || shown === (shown = kmh + "|" + Math.round(rpm / 150))) return;
    g.fillStyle = "#07090b"; g.fillRect(0, 0, 384, 160);
    [[88, kmh / 220, "#7fe0d0"], [296, rpm / 7500, "#ff9a4c"]].forEach(([x, part, ink]) => {
      g.lineWidth = 9; g.strokeStyle = "#23282c"; g.beginPath(); g.arc(x, 88, 60, 2.4, 7.02); g.stroke();
      g.strokeStyle = ink; g.beginPath(); g.arc(x, 88, 60, 2.4, 2.4 + 4.62 * Math.min(1, Math.max(0.01, part))); g.stroke();
    });
    g.fillStyle = "#f3efe6"; g.textAlign = "center"; g.font = "700 46px 'JetBrains Mono', monospace"; g.fillText(kmh, 88, 100);
    g.font = "700 34px 'JetBrains Mono', monospace"; g.fillText((rpm / 1000).toFixed(1), 296, 97);
    g.font = "16px 'JetBrains Mono', monospace"; g.fillStyle = "#9aa39f"; g.fillText("km/h", 88, 124); g.fillText("x1000", 296, 122);
    dials.needsUpdate = true;
  }
  /* wheel */
  const column = new THREE.Group(), wheel = new THREE.Group(); column.position.set(eye.x, 0.79, 0.27); column.rotation.x = 0.38; group.add(column); column.add(wheel);
  add(new THREE.TorusGeometry(0.175, 0.017, 10, 40), dark, 0, 0, 0, wheel);
  add(new THREE.CylinderGeometry(0.05, 0.055, 0.035, 20).rotateX(Math.PI / 2), trim, 0, 0, 0.01, wheel);
  [0.15, Math.PI - 0.15, -Math.PI / 2].forEach(a => { add(box(0.13, 0.026, 0.012), silver, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.004, wheel).rotation.z = a; });
  add(new THREE.TorusGeometry(0.175, 0.0185, 10, 6, 0.16), new THREE.MeshBasicMaterial({ color: 0xF2934E }), 0, 0, 0, wheel).rotation.z = Math.PI / 2 - 0.08;
  let turned = 0, time = 0;
  /* rain on the glass, and the wipers that take it off */
  const wipers = [];
  let drops = null;
  if (wet){
    const d = document.createElement("canvas"); d.width = d.height = 512; const q = d.getContext("2d");
    for (let i = 0; i < 420; i++){ const x = Math.random() * 512, y = Math.random() * 512, r = 0.8 + Math.random() ** 3 * 4; q.fillStyle = "rgba(200,215,235,.32)"; q.beginPath(); q.ellipse(x, y, r, r * 1.35, 0, 0, 6.3); q.fill(); q.fillStyle = "rgba(255,240,225,.75)"; q.fillRect(x - r * 0.4, y - r * 0.7, r * 0.5, r * 0.5); }
    drops = add(new THREE.PlaneGeometry(1.7, 0.75).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(d), transparent: true, opacity: 0.4, depthWrite: false }), 0, 1.17, 0.62);
    drops.rotation.x = -0.72;
    [-0.62, 0.12].forEach(x => { const w = new THREE.Group(); w.position.set(x, 0.89, 0.86); w.rotation.x = -0.72; add(box(0.012, 0.56, 0.01), dark, 0, 0.28, 0, w); const turn = new THREE.Group(); turn.position.copy(w.position); w.position.set(0, 0, 0); turn.rotation.copy(w.rotation); w.rotation.set(0, 0, 0); turn.add(w); group.add(turn); wipers.push(w); });
  }
  group.visible = false;
  return {
    group, eye, ahead, gauge, paint: colour => hood.color.set(colour),
    steer(to, dt){
      turned += (to * 1.5 - turned) * Math.min(1, dt * 7); wheel.rotation.z = turned; time += dt;
      wipers.forEach(w => { w.rotation.z = 0.1 - 1.35 * (0.5 - 0.5 * Math.cos(time * 4.2)); });
    }
  };
}
