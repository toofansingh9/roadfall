/* The film look, laid over the finished picture: soft contact shadows, glow, sun shafts, speed blur, smooth edges and colour grading.
   Works on display colours, as the rest of the game does. */
const { THREE } = window;
const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const DEPTH = `uniform sampler2D tD; uniform vec2 clip;
  float far(vec2 uv){ float d = texture2D(tD, uv).x * 2.0 - 1.0; return 2.0 * clip.x * clip.y / (clip.y + clip.x - d * (clip.y - clip.x)); }`;

/* darkness where surfaces meet: under the car, along walls, between stones */
const CONTACT = `varying vec2 vUv; uniform vec2 lens, px; ${DEPTH}
  vec3 place(vec2 uv){ return vec3((uv * 2.0 - 1.0) * lens, 1.0) * far(uv); }
  void main(){
    vec2 me = vUv + px * 0.25;               // the middle of a pixel: this pass is half size, so vUv falls on an edge
    vec3 p = place(me);
    if (p.z > 160.0){ gl_FragColor = vec4(1.0); return; }
    vec3 r = place(me + vec2(px.x, 0.0)) - p, l = p - place(me - vec2(px.x, 0.0)), u = place(me + vec2(0.0, px.y)) - p, d = p - place(me - vec2(0.0, px.y));
    vec3 n = normalize(cross(abs(u.z) < abs(d.z) ? u : d, abs(r.z) < abs(l.z) ? r : l));
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832, dark = 0.0;
    for (int i = 0; i < 10; i++){
      float f = (float(i) + 0.5) / 10.0, a = turn + float(i) * 2.4;
      vec2 at = me + vec2(cos(a), sin(a)) * f * min(1.5 / p.z, 0.22) / lens * 0.5;
      vec3 v = place(at) - p; float len = length(v);
      dark += max(0.0, dot(v / max(len, 0.001), n) - 0.12) * smoothstep(2.4, 0.4, len);
    }
    gl_FragColor = vec4(vec3(mix(1.0 - clamp(dark / 10.0 * 2.3, 0.0, 0.8), 1.0, smoothstep(70.0, 160.0, p.z))), 1.0);
  }`;
const BRIGHT = `varying vec2 vUv; uniform sampler2D tC; uniform vec2 px; void main(){
    vec3 c = (texture2D(tC, vUv + px).rgb + texture2D(tC, vUv - px).rgb + texture2D(tC, vUv + vec2(px.x, -px.y)).rgb + texture2D(tC, vUv - vec2(px.x, -px.y)).rgb) * 0.25;
    c = min(c, vec3(2.5)); float l = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(c * smoothstep(0.82, 1.15, l), 1.0); }`;
const BLUR = `varying vec2 vUv; uniform sampler2D tC; uniform vec2 px; void main(){ vec3 c = vec3(0.0); float sum = 0.0;
    for (int i = -6; i <= 6; i++){ float w = exp(-float(i * i) / 14.0); c += texture2D(tC, vUv + px * float(i) * 1.5).rgb * w; sum += w; }
    gl_FragColor = vec4(c / sum, 1.0); }`;
/* light streaming from the sun wherever the sky shows */
const SHAFTS = `varying vec2 vUv; uniform sampler2D tC, tD; uniform vec2 sun; void main(){ vec2 step = (sun - vUv) / 26.0; vec3 c = vec3(0.0); float w = 1.0;
    vec2 at = vUv + step * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 26; i++){ if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) c += min(texture2D(tC, at).rgb, vec3(1.6)) * step(0.99999, texture2D(tD, at).x) * w; w *= 0.955; at += step; }
    gl_FragColor = vec4(c / 26.0, 1.0); }`.replace("vec2 step", "vec2 way").replace("+ step *", "+ way *").replace("at += step", "at += way");
const FINISH = `varying vec2 vUv; uniform sampler2D tC, tA, tB, tR; uniform vec2 px; uniform float speed, rays, time, contact; uniform vec3 rayColor;
  vec3 smoothEdge(vec2 uv){
    const vec3 L = vec3(0.299, 0.587, 0.114);
    vec3 m = texture2D(tC, uv).rgb;
    float a = dot(texture2D(tC, uv + vec2(-px.x, -px.y)).rgb, L), b = dot(texture2D(tC, uv + vec2(px.x, -px.y)).rgb, L), c = dot(texture2D(tC, uv + vec2(-px.x, px.y)).rgb, L), d = dot(texture2D(tC, uv + px).rgb, L), e = dot(m, L);
    float lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d)));
    if (hi - lo < max(0.03, hi * 0.08)) return m;
    vec2 dir = vec2(-((a + b) - (c + d)), (a + c) - (b + d));
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * 0.03, 0.008)), -8.0, 8.0) * px;
    vec3 p = 0.5 * (texture2D(tC, uv - dir / 6.0).rgb + texture2D(tC, uv + dir / 6.0).rgb), q = p * 0.5 + 0.25 * (texture2D(tC, uv - dir * 0.5).rgb + texture2D(tC, uv + dir * 0.5).rgb);
    float g = dot(q, L);
    return g < lo || g > hi ? p : q;
  }
  void main(){
    vec3 c = smoothEdge(vUv);
    vec2 out_ = vUv - vec2(0.5, 0.52); float edge = smoothstep(0.2, 0.62, length(out_)) * speed;
    if (edge > 0.01){ vec3 s = c; for (int i = 1; i < 8; i++) s += texture2D(tC, vUv - out_ * edge * 0.055 * float(i) / 7.0).rgb; c = s / 8.0; }
    vec2 h = px * 1.5;
    float shade = 0.25 * (texture2D(tA, vUv + h).r + texture2D(tA, vUv - h).r + texture2D(tA, vUv + vec2(h.x, -h.y)).r + texture2D(tA, vUv - vec2(h.x, -h.y)).r);
    c *= mix(vec3(1.0), mix(vec3(0.07, 0.06, 0.1), vec3(1.0), shade), contact);
    c += texture2D(tB, vUv).rgb * 0.55 + texture2D(tR, vUv).rgb * rayColor * rays;
    c = max(c, vec3(0.0));
    c = mix(c, 1.0 - exp(-(c - 0.7) / 0.3) * 0.3, step(0.7, c));            // bright parts roll off instead of clipping
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 1.14);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.42);
    c += mix(vec3(-0.012, 0.004, 0.024), vec3(0.026, 0.008, -0.022), smoothstep(0.1, 0.75, l));
    c *= 1.0 - 0.34 * smoothstep(0.42, 0.95, length(out_ * vec2(1.0, 0.9)));
    c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.022;
    gl_FragColor = vec4(c, 1.0);
  }`;

export function createLook(renderer, PHONE){
  const screen = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), size = new THREE.Vector2(), p = new THREE.Vector3();
  quad.frustumCulled = false; screen.add(quad);
  const type = PHONE ? THREE.UnsignedByteType : THREE.HalfFloatType;
  const target = depth => new THREE.WebGLRenderTarget(4, 4, { type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: depth });
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])) });
  const full = target(true), dark = target(false), glow = target(false), other = target(false), shafts = target(false), v2 = () => new THREE.Vector2();
  full.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255]), 1, 1, THREE.RGBFormat); white.needsUpdate = true;
  const contact = pass(CONTACT, { tD: full.depthTexture, clip: v2(), lens: v2(), px: v2() }), bright = pass(BRIGHT, { tC: full.texture, px: v2() }), blur = pass(BLUR, { tC: null, px: v2() });
  const shaft = pass(SHAFTS, { tC: full.texture, tD: full.depthTexture, sun: v2() });
  const finish = pass(FINISH, { tC: full.texture, tA: PHONE ? white : dark.texture, tB: glow.texture, tR: shafts.texture, px: v2(), speed: 0, rays: 0, time: 0, contact: PHONE ? 0 : 1, rayColor: new THREE.Color(1, 0.78, 0.5) });
  const set = (m, k) => m.uniforms[k].value;
  function run(material, to){ quad.material = material; renderer.setRenderTarget(to); renderer.render(screen, flat); }
  function fit(){
    renderer.getDrawingBufferSize(size);
    if (full.width === size.x && full.height === size.y) return;
    const w = size.x, h = size.y, small = t => t.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    full.setSize(w, h); dark.setSize(w >> 1, h >> 1); [glow, other, shafts].forEach(small);
    set(contact, "px").set(2 / w, 2 / h); set(bright, "px").set(1 / w, 1 / h); set(finish, "px").set(1 / w, 1 / h);
  }
  /* toSun: direction to the sun; sunlight: 0..1; speed: 0..1; extra: draws the explosions into the same picture */
  return function render(scene, camera, { toSun, sunlight = 1, speed = 0, extra }){
    fit();
    renderer.setRenderTarget(full);
    renderer.render(scene, camera);
    if (extra) extra();
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    if (!PHONE){
      const y = Math.tan(camera.fov * Math.PI / 360);
      set(contact, "clip").set(camera.near, camera.far); set(contact, "lens").set(y * camera.aspect, y);
      run(contact, dark);
    }
    run(bright, glow);
    for (const wide of [1, 2.4]){
      blur.uniforms.tC.value = glow.texture; set(blur, "px").set(wide / glow.width, 0); run(blur, other);
      blur.uniforms.tC.value = other.texture; set(blur, "px").set(0, wide / glow.height); run(blur, glow);
    }
    p.copy(toSun).transformDirection(camera.matrixWorldInverse);
    const ahead = Math.max(0, -p.z);
    finish.uniforms.rays.value = sunlight * Math.min(1, ahead * 1.6) * 0.5;
    if (finish.uniforms.rays.value > 0.01){
      p.applyMatrix4(camera.projectionMatrix);
      set(shaft, "sun").set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      run(shaft, shafts);
    }
    finish.uniforms.speed.value = PHONE ? 0 : speed; finish.uniforms.time.value = performance.now() % 1000;
    run(finish, null);
    renderer.shadowMap.autoUpdate = shadows;
  };
}
