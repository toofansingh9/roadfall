/* Inferno Road: coast, ramp over the lava river, causeway through the lava field, neon tunnel, lighthouse. Runs along +z; +x is the hill side, -x the sea.
   Same names as route.js. No three.js in here, so test_escape.js can drive it in Node. */
import { HALF, CELL, COUNT, GAP, ROAD, hash, smooth, between, steering, sideWalls } from "./route.js";
export { HALF, CELL, COUNT, GAP, ROAD, hash };
export const START = -716, TUNNEL = [300, 480], SAFE = 640, LAVA = 7, FIELD = [-170, 285];   // FIELD: where the lava lies on both sides
export const CHECKPOINTS = [START, -540, -360, -52, 90, 222, 490];
export const BOOSTS = [[-182, 53], [150, 46]];
export const STOPS = [["Jump", ...GAP], ["Tunnel", ...TUNNEL]];          // what the strip map shows
export const FRONT_END = SAFE - 40, DROWN = LAVA + 0.6, inTunnel = z => z > TUNNEL[0] - 10 && z < TUNNEL[1] + 4;
const COAST = 14, CAUSEWAY = 12, RAMP = 60, RAMP_HEIGHT = 8, SINK = 22, EDGE = 17;

export const roadX = z => 26 * Math.sin((z + 700) * 0.0128) * between(-700, -265, z, 90) + 13 * Math.sin((z + 40) * 0.0195) * between(-30, 285, z, 60) + 12 * Math.sin((z - 490) * 0.021) * between(492, 700, z, 50);
export const onLand = z => z <= GAP[0] || z >= GAP[1];
export function roadY(z){
  if (z > GAP[0]) return CAUSEWAY + 2 * smooth(480, 600, z);
  const t = Math.max(0, (z - GAP[0] + RAMP) / RAMP);
  return COAST + 5 * Math.sin((z + 700) * 0.02) * between(-690, -215, z, 70) + RAMP_HEIGHT * t * t;
}
/* front: the road behind this z has melted */
export function groundAt(x, z, front = -1e9){
  if (!onLand(z)) return LAVA - 6;
  const y = roadY(z), off = x - roadX(z), out = Math.abs(off) - EDGE, rough = hash(Math.round(x / 5), Math.round(z / 5));
  if (out <= 0){ const gone = front - z + (rough - 0.5) * 12; return gone <= 0 ? y : y - Math.min(SINK, gone * 1.7) * (0.75 + 0.4 * rough); }
  const lava = smooth(FIELD[0] - 25, FIELD[0] + 10, z) * (1 - smooth(FIELD[1] - 5, FIELD[1] + 20, z));
  const shore = off < 0 ? Math.max(-6, y - out * (0.55 + rough * 0.5)) : y + Math.min(46, out * (0.35 + rough * 0.9));
  const field = Math.max(LAVA - 5, y - out * 0.9) + (rough > 0.82 ? 5 * rough : 0);
  return shore + (field - shore) * lava;
}
export const wallAt = z => z < TUNNEL[0] - 40 || z > TUNNEL[1] + 40 ? 13.4 : 10.6 + 2.8 * Math.max(0, Math.max(TUNNEL[0] - z, z - TUNNEL[1])) / 40;
export function createRoute(){
  const heights = new Float32Array(COUNT * COUNT);
  for (let j = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++) heights[j * COUNT + i] = groundAt(i * CELL - HALF, j * CELL - HALF);
  return { heights, hulls: sideWalls({ onLand, roadX, roadY, wallAt }), rocks: [], buildings: [], falls: [], deck: [] };
}
export const physicsWorld = route => ({ heights: route.heights, sampleCount: COUNT, cell: CELL, half: HALF, water: -40, trees: [], rocks: [], hulls: route.hulls,
  spawn: { x: roadX(START), y: roadY(START) + 1, z: START, yaw: 0 } });
export const steerFor = steering(roadX);
