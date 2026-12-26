/* The five friends: they stroll near home, cheer when the car comes by slowly, and always jump out of its way.
   No three.js in here, so test_wander.js can run it in Node. */
const WALK = 2, LEAP = 10;                       // m/s
const LEASH = 22, AWAKE = 170;                   // metres: how far from home, how near the car must be to matter
const GREET = 28, GREET_SPEED = 8, CHEER_TIME = 5;
const LANE = 4.8, LOOK_AHEAD = 1.4;              // half the width kept clear in front of the car; seconds
const KEEP_OUT = 3.9;                            // never nearer to the car's centre than this

export function createWanderers(homes, free, random = Math.random){
  const list = homes.map(([x, z]) => ({ home: [x, z], x, z, yaw: random() * 6.28, mood: "Idle", wait: random() * 3, goal: null, side: 0, cheered: 0, awake: false }));

  function stroll(w, dt){
    if (!w.goal){
      w.mood = "Idle"; w.wait -= dt;
      if (w.wait > 0) return;
      const a = random() * 6.28, r = random() * LEASH;
      w.goal = [w.home[0] + Math.sin(a) * r, w.home[1] + Math.cos(a) * r];
    }
    const dx = w.goal[0] - w.x, dz = w.goal[1] - w.z, d = Math.hypot(dx, dz);
    const nx = w.x + dx / (d || 1) * WALK * dt, nz = w.z + dz / (d || 1) * WALK * dt;
    if (d < 0.5 || (!free(nx, nz) && free(w.x, w.z))){ w.goal = null; w.wait = 1 + random() * 3; return; }
    w.x = nx; w.z = nz; w.mood = "Walking_A";
    turn(w, dx, dz, dt);
  }
  function turn(w, dx, dz, dt){
    const off = Math.atan2(dx, dz) - w.yaw;
    w.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * 8);
  }
  /* true while the car is about to come through here */
  function dodge(w, car, vel, dt){
    const speed = Math.hypot(vel[0], vel[2]), dx = w.x - car[0], dz = w.z - car[2];
    if (speed < 3) return w.side = 0, false;
    const fx = vel[0] / speed, fz = vel[2] / speed, ahead = dx * fx + dz * fz, across = dx * fz - dz * fx;
    if (ahead < -4 || ahead > speed * LOOK_AHEAD + 6 || Math.abs(across) > LANE) return w.side = 0, false;
    if (!w.side){
      const near = across < 0 ? -1 : 1, open = s => free(w.x + fz * s * LANE, w.z - fx * s * LANE);
      w.side = Math.abs(across) < 1.5 && !open(near) && open(-near) ? -near : near;
    }
    w.x += fz * w.side * LEAP * dt; w.z -= fx * w.side * LEAP * dt;
    w.goal = null; w.mood = "Jump_Full_Short";
    turn(w, fz * w.side, -fx * w.side, dt);
    return true;
  }

  function update(dt, car, vel){
    list.forEach(w => {
      let dx = car[0] - w.x, dz = car[2] - w.z, gap = Math.hypot(dx, dz);
      w.awake = gap < AWAKE;
      if (!w.awake){ w.cheered = 0; return; }
      if (!dodge(w, car, vel, dt)){
        if (gap < GREET && Math.hypot(vel[0], vel[2]) < GREET_SPEED){
          w.cheered += dt; w.goal = null;
          w.mood = w.cheered < CHEER_TIME ? "Cheer" : "Idle";
          turn(w, dx, dz, dt);
        } else {
          if (gap > GREET * 1.6) w.cheered = 0;
          stroll(w, dt);
        }
      }
      dx = w.x - car[0]; dz = w.z - car[2]; gap = Math.hypot(dx, dz);
      if (gap < KEEP_OUT){
        if (gap < 0.01){ dx = 1; dz = 0; gap = 1; }
        w.x = car[0] + dx / gap * KEEP_OUT; w.z = car[2] + dz / gap * KEEP_OUT;
      }
    });
  }
  return { list, update };
}
