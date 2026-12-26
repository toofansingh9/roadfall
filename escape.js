/* City Escape: a run through a falling city. The way is in route.js, the looks in city.js, the game itself in run.js. */
import * as way from "./route.js";
import { createCity } from "./city.js";
import { startRun } from "./run.js";
const { THREE } = window;

function setting(scene){
  const HAZE = new THREE.Color(0xE0AE82), toSun = new THREE.Vector3(0.5, 0.42, 0.62).normalize();
  scene.fog = new THREE.Fog(HAZE, 70, 820);
  scene.background = HAZE;
  const sun = new THREE.DirectionalLight(0xFFBE7C, 1.55);
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xB9C2E0, 0x7A5638, 0.62));
  const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x6F8DA6) }, bot: { value: HAZE }, sund: { value: toSun } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }",
    fragmentShader: `uniform vec3 top, bot, sund; varying vec3 vP;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
      float cloud(vec2 p){ return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.27 + noise(p * 4.3) * 0.15 + noise(p * 8.9) * 0.08; }
      void main(){ vec3 d = normalize(vP); float s = max(dot(d, sund), 0.0), h = max(d.y, 0.0);
        vec3 c = mix(bot, top, pow(clamp(h * 1.5, 0.0, 1.0), 0.75));
        vec2 p = d.xz / (h + 0.16) * vec2(1.0, 1.7);
        float here = cloud(p * 1.3), thick = smoothstep(0.46, 0.78, here) * smoothstep(0.02, 0.22, h), lit = clamp(here - cloud(p * 1.3 + sund.xz * 0.22) + 0.45, 0.0, 1.0);
        c = mix(c, mix(vec3(0.42, 0.36, 0.42), vec3(1.05, 0.74, 0.5), lit) + pow(s, 6.0) * vec3(0.4, 0.26, 0.1), thick * 0.8);
        c = mix(c, vec3(0.2, 0.16, 0.14), smoothstep(-0.02, -0.12, d.y));
        gl_FragColor = vec4(c + vec3(1.0, 0.75, 0.42) * (pow(s, 700.0) * 1.6 + pow(s, 30.0) * 0.32 + pow(s, 5.0) * 0.14), 1.0); }` }));
  sky.frustumCulled = false; sky.renderOrder = 1;                 // after the world, so only the sky you can see is painted
  scene.add(sky);

  return { sun, toSun, follow(camera){ sky.position.copy(camera.position); } };
}
startRun({ way, setting, build: createCity, record: "emberfall-escape-", blasts: [-600, -455, -318, -236, 36, 168, 318, 438, 560],
  music: "city",
  words: { safe: "You made it! You are safe.", go: "Start the escape", caught: "The street caught you", fell: "You fell off the road", start: ["Get out!", "Drive to the bay tunnel", "The street is falling behind you"] } });
