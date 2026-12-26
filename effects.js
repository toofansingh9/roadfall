/* Explosions and flames, drawn by Effekseer on top of the three.js picture. */
const NAMES = { fire: "Salamander5", ring: "Salamander12", flash: "hit_eff", flame: "FirePot1" };
const BASE = "lib/fx/";
const TEXTURE = /[0-9A-F]{32}-[0-9A-F]{8}$/;      // the effects name their pictures by hash, without ".png"
const LOAD_LIMIT = 15000;

export async function createEffects(renderer, calm){
  const { effekseer } = window;
  if (!effekseer) throw new Error("effekseer.min.js did not load");
  await new Promise((ok, fail) => effekseer.initRuntime("lib/effekseer.wasm", ok, () => fail(new Error("effekseer.wasm did not load"))));
  const context = effekseer.createContext();
  context.init(renderer.getContext(), { instanceMaxCount: 4000, squareMaxCount: 8000 });
  context.setRestorationOfStatesFlag(false);
  const loaded = {};
  await Promise.all(Object.entries(NAMES).map(([key, file]) => new Promise((ok, fail) => {
    setTimeout(() => fail(new Error("effect timed out: " + file)), LOAD_LIMIT);
    loaded[key] = context.loadEffect(BASE + file + ".efk", 1, ok,
      (why, url) => fail(new Error(why + " " + url)), p => TEXTURE.test(p) ? p + ".png" : p);
  })));
  renderer.resetState();

  function play(key, x, y, z, size){
    const h = context.play(loaded[key], x, y, z);
    h.setScale(size, size, size);
    return h;
  }
  function explode(x, y, z, size){
    if (calm) return play("fire", x, y, z, 2 * size);                 // no flash for people who asked for less
    play("fire", x, y, z, 4 * size); play("ring", x, y, z, 3.2 * size); play("flash", x, y + 1, z, 1.3 * size);
  }
  /* call after renderer.render */
  function draw(dt, camera){
    context.update(dt * 60);
    context.setProjectionMatrix(camera.projectionMatrix.elements);
    context.setCameraMatrix(camera.matrixWorldInverse.elements);
    context.draw();
    renderer.resetState();
  }
  return { play, explode, draw };
}
