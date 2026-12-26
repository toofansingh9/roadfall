/* The way out of the city: street, broken ramp, jump, waterfront, bridge, tunnel. Runs along +z.
   No three.js in here, so test_escape.js can drive it in Node. */
export const HALF = 800, CELL = 3.125, COUNT = 512, WATER = 0;
export const START = -716, GAP = [-131.25, -68.75], BRIDGE = [231.25, 500], TUNNEL = 640, SAFE = 668;
export const STOPS = [["Jump", ...GAP], ["Bridge", ...BRIDGE]];          // what the strip map shows
export const ROAD = 10.5, KERB = 18;                       // half widths in metres: the lanes, and the lanes with pavements
export const CHECKPOINTS = [START, -520, -330, -52, 90, 222, 365, 506];
export const BOOSTS = [[-182, 53], [188, 46]];             // [z, m/s]: the arrows on the road that make any car fast enough
const SEABED = -14, STREET = 14, QUAY = 12, RAMP = 60, RAMP_HEIGHT = 8, SINK = 22;

export const smooth = (a, b, t) => { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
export const between = (a, b, z, soft) => smooth(a, a + soft, z) * (1 - smooth(b - soft, b, z));
export const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };

export const roadX = z => 20 * Math.sin((z + 720) * 0.0125) * between(-700, -240, z, 80) + 9 * Math.sin((z + 30) * 0.021) * between(-25, 178, z, 75);
export const onLand = z => z <= GAP[0] || (z >= GAP[1] && z <= BRIDGE[0]) || z >= BRIDGE[1];
export function roadY(z){
  if (z <= GAP[0]){
    const t = Math.max(0, (z - GAP[0] + RAMP) / RAMP);
    return STREET + 4 * Math.sin((z + 720) * 0.024) * between(-690, -215, z, 70) + RAMP_HEIGHT * t * t;
  }
  if (z > BRIDGE[0] && z < BRIDGE[1]) return QUAY + 6 * Math.sin((z - BRIDGE[0]) / (BRIDGE[1] - BRIDGE[0]) * Math.PI) ** 2;
  return QUAY;
}
/* front: the street behind this z has fallen in */
export function groundAt(x, z, front = -1e9){
  if (!onLand(z)) return SEABED;
  const y = roadY(z), gone = front - z + (hash(Math.round(x / 6), Math.round(z / 6)) - 0.5) * 12;
  if (gone <= 0 || Math.abs(x - roadX(z)) > 17) return y;
  return y - Math.min(SINK, gone * 1.7) * (0.75 + 0.4 * hash(Math.round(x), Math.round(z)));
}
/* how far from the middle the car can get */
export const FRONT_END = TUNNEL - 14, DROWN = 4, inTunnel = z => z > TUNNEL - 60;    // where the falling stops; below this over the gap the car is lost
export const wallAt = z => z < 596 ? 19 : z < TUNNEL ? 19 - (z - 596) / (TUNNEL - 596) * 8.4 : 10.6;

/* the walls nobody sees */
export const sideWalls = ({ onLand, roadX, roadY, wallAt }) => { const out = []; for (let z = -775; z < 775; z += 12.5) if (onLand(z) && onLand(z + 12.5)) for (const side of [-1, 1])
  out.push([z, z + 12.6].flatMap(at => [0, 1.5].flatMap(o => [-3, 14].map(up => [roadX(at) + side * (wallAt(at) + o), roadY(at) + up, at])))); return out; };
export function createRoute(){
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const heights = new Float32Array(COUNT * COUNT);
  for (let j = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++) heights[j * COUNT + i] = groundAt(i * CELL - HALF, j * CELL - HALF);

  const hulls = [], buildings = [], rocks = [], falls = [];
  hulls.push(...sideWalls({ onLand, roadX, roadY, wallAt }));
  const deck = [];
  for (let z = BRIDGE[0] - 2, n = 25, step = (BRIDGE[1] - BRIDGE[0] + 4) / n, i = 0; i < n; i++, z += step){
    const to = z + step, y0 = roadY(z), y1 = roadY(to);
    deck.push({ z0: z, z1: to, y0, y1 });
    hulls.push([[z, y0], [to, y1]].flatMap(([at, y]) => [-12, 12].flatMap(x => [y - 1.5, y].map(up => [x, up, at]))));
    for (const side of [-1, 1]) hulls.push([[z, y0], [to, y1]].flatMap(([at, y]) => [11, 12].flatMap(x => [y - 1, y + 12].map(up => [side * x, up, at]))));
  }

  [[-770, -142], [-58, 214], [508, 592]].forEach(([from, to], part) => [-1, 1].forEach(side => {
    for (let z = from; z < to - 14;){
      const long = Math.min(to - z, 17 + rnd() * 14), wide = 16 + rnd() * 14, mid = z + long / 2;
      const clear = Math.max(...[z, mid, z + long].map(at => side * roadX(at))) + 21;
      const tall = part === 0 ? 30 + rnd() * 52 : part === 1 ? 20 + rnd() * 34 : 14 + rnd() * 14;
      buildings.push({ x: side * (clear + wide / 2), z: mid, y: Math.min(roadY(z), roadY(z + long)) - 1, wide, long, tall, side, style: Math.floor(rnd() * 3), ruin: rnd(), falls: false });
      z += long + (rnd() < 0.3 ? 13 : 1.5);
    }
  }));
  /* the ones that come down as the car gets near, each with a handful of concrete in the air */
  let last = { "-1": -690, "1": -690 }, turn = 1;
  buildings.filter(b => b.tall > 24 && b.z > -640).sort((a, b) => a.z - b.z).forEach(b => {
    if (b.side !== turn || b.z - Math.max(last[-1], last[1]) < 46) return;
    last[turn] = b.z; turn = -turn; b.falls = true;
    const from = rocks.length;
    for (let i = 0; i < 6; i++){
      const z = b.z + (rnd() - 0.5) * b.long, s = 0.45 + rnd() * 0.5, q = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd()], l = Math.hypot(...q);
      rocks.push({ x: roadX(z) + b.side * (10 + rnd() * 6.5), y: b.y + 20 + rnd() * Math.max(4, b.tall - 26), z, q: q.map(k => k / l), sx: s, sy: s * 0.8, sz: s * 1.1 });
    }
    falls.push({ building: b, rocks: [from, rocks.length] });
  });
  return { heights, hulls, rocks, buildings, falls, deck };
}
export const physicsWorld = route => ({ heights: route.heights, sampleCount: COUNT, cell: CELL, half: HALF, water: WATER - 40, trees: [], rocks: route.rocks, hulls: route.hulls,
  spawn: { x: roadX(START), y: roadY(START) + 1, z: START, yaw: 0 } });
/* keeps to the road: used by the tests, and by the car once it is safe in the tunnel */
export const steering = roadX => (state, aim = 0) => {
  const [x, , z] = state.pos, ahead = 14 + Math.max(0, state.speed) * 0.7, to = Math.atan2(roadX(z + ahead) + aim - x, ahead);
  const off = Math.atan2(Math.sin(to - state.yaw), Math.cos(to - state.yaw));
  return Math.max(-1, Math.min(1, -off * 2.2));
};
export const steerFor = steering(roadX);
