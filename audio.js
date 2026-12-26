/* Everything you hear: music, engine, wind, blasts and the spoken hints. All of it is made here in code, so there is nothing to download or license.
   The music is written once into a buffer when the game starts and then loops, which costs a phone almost nothing. */
const hz = n => 440 * 2 ** ((n - 69) / 12);
/* chords: the notes of each bar; tune: [sixteenth, semitones above the bar's first note, length in sixteenths], played over two bars */
export const THEMES = {
  valley: { bpm: 92, chords: [[50, 57, 62, 66], [47, 54, 62, 66], [43, 55, 59, 62], [45, 52, 61, 64]], tune: [[0, 24, 6], [6, 28, 2], [8, 31, 8], [18, 28, 4], [22, 24, 2], [24, 26, 8]], bass: [0, 6, 8], kick: [0, 8], snare: [], hat: [4, 12], pluck: 0.13, pad: 0.05, lead: "sine", loud: 0.1 },
  city: { bpm: 126, chords: [[45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 60, 64], [43, 55, 59, 62]], tune: [[0, 24, 3], [3, 27, 3], [6, 31, 6], [14, 29, 2], [16, 27, 4], [20, 24, 4], [24, 26, 8]], bass: [0, 2, 4, 6, 8, 10, 12, 14], kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14], pluck: 0.07, pad: 0.045, lead: "triangle", loud: 0.12 },
  inferno: { bpm: 140, chords: [[38, 57, 62, 65], [38, 57, 62, 65], [34, 58, 62, 65], [36, 55, 60, 64]], tune: [[0, 36, 4], [4, 39, 2], [6, 38, 2], [8, 36, 8], [18, 34, 2], [20, 36, 4], [24, 31, 8]], bass: [0, 3, 6, 8, 11, 14], kick: [0, 6, 8, 14], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], pluck: 0.05, pad: 0.06, lead: "sawtooth", loud: 0.06 }
};
const noiseIn = (ctx, seconds, fade) => { const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (fade ? (1 - i / d.length) ** fade : 1); return b; };

export async function writeMusic(theme, rate){
  const BARS = 16, step = 15 / theme.bpm, long = BARS * 16 * step, TAIL = 2, ctx = new OfflineAudioContext(2, Math.ceil((long + TAIL) * rate), rate), hiss = noiseIn(ctx, 0.3, 3);
  const out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
  const echo = ctx.createDelay(1), back = ctx.createGain(); echo.delayTime.value = step * 3; back.gain.value = 0.32; echo.connect(back); back.connect(echo); echo.connect(out);
  const note = (type, f, t, length, loud, { cut = 6000, soft = 0.008, wet = 0, side = 0, slide } = {}) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createBiquadFilter(), p = ctx.createStereoPanner();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + length);
    l.type = "lowpass"; l.frequency.value = cut; p.pan.value = side;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud, t + soft); g.gain.setTargetAtTime(0.0001, t + Math.max(soft, length * 0.6), length * 0.22);
    o.connect(l); l.connect(g); g.connect(p); p.connect(out);
    if (wet){ const w = ctx.createGain(); w.gain.value = wet; p.connect(w); w.connect(echo); }
    o.start(t); o.stop(t + length * 1.9 + 0.05);
  };
  const tick = (t, loud, type, f, length) => { const n = ctx.createBufferSource(), l = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = hiss; l.type = type; l.frequency.value = f; g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0005, t + length); n.connect(l); l.connect(g); g.connect(out); n.start(t); n.stop(t + length); };
  for (let bar = 0; bar < BARS; bar++){
    const chord = theme.chords[bar % 4], at = s => (bar * 16 + s) * step, part = Math.floor(bar / 4);      // four parts: quiet, with drums, with the tune, everything
    chord.slice(1).forEach((n, i) => [-0.06, 0.06].forEach(d => note("sawtooth", hz(n + d), at(0), 16 * step, theme.pad, { cut: 700 + part * 250, soft: 0.25, side: (i - 1) * 0.5 })));
    theme.bass.forEach(s => note("triangle", hz(chord[0]), at(s), step * 2, 0.3, { cut: 500 }));
    for (let s = 0; s < 16; s += 2) note("triangle", hz(chord[1 + [0, 1, 2, 1][s / 2 % 4]] + 12), at(s), step * 2, theme.pluck, { cut: 3200, wet: 0.35, side: s % 4 ? 0.35 : -0.35 });
    if (part > 0 || theme.bpm > 100){
      theme.kick.forEach(s => note("sine", 130, at(s), 0.2, 0.55, { slide: 42, soft: 0.002 }));
      theme.snare.forEach(s => { tick(at(s), 0.3, "bandpass", 1800, 0.18); note("triangle", 190, at(s), 0.1, 0.16, { slide: 130 }); });
      theme.hat.forEach(s => tick(at(s), 0.09, "highpass", 7500, 0.05));
    }
    if (part > 1) theme.tune.filter(([s]) => (s >= 16) === (bar % 2 === 1)).forEach(([s, up, length]) => note(theme.lead, hz(theme.chords[0][0] + up), at(s % 16), length * step, theme.loud, { cut: 2600, soft: 0.02, wet: 0.45 }));
  }
  const all = await ctx.startRendering(), n = Math.round(long * rate), loop = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: rate });
  for (let c = 0; c < 2; c++){ const from = all.getChannelData(c), to = loop.getChannelData(c); to.set(from.subarray(0, n)); for (let i = n; i < from.length; i++) to[i - n] += from[i]; }      // the last echoes ring on over the start
  return loop;
}

const KEEP = "emberfall-sound", VOICES = ["Natural", "Google US English", "Google UK English Female", "Samantha", "Karen", "Rishi", "Daniel"];     // best first
export function createAudio(themeName, { rain = false } = {}){
  let ctx = null, all, music, open, on = true, engine = [], tone, engineGain, wind, windTone, rumble, skid, voice;
  try { on = localStorage.getItem(KEEP) !== "off"; } catch (e){ /* starts with sound */ }
  const written = writeMusic(THEMES[themeName], matchMedia("(pointer: coarse)").matches ? 22050 : 44100);      // begun while the level loads; phones get the lighter one
  written.catch(() => {});                                                      // start() reports it
  const button = document.createElement("button");
  button.id = "mute"; button.type = "button"; button.className = "panel";
  const label = () => { button.textContent = on ? "Sound on" : "Sound off"; button.setAttribute("aria-pressed", on); };
  label(); button.addEventListener("click", () => { toggle(); button.blur(); }); document.body.append(button);

  const gain = (value, to) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
  const filter = (type, f, to, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const loop = (buffer, to) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(to); s.start(); };
  function start(){
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -14; limit.ratio.value = 8; limit.connect(ctx.destination);
      all = gain(on ? 1 : 0, limit);
      music = gain(0, all); open = filter("lowpass", 1500, music);
      engineGain = gain(0, all); tone = filter("lowpass", 500, engineGain, 1.2);
      engine = [["sawtooth", 1, 0.5], ["sawtooth", 1.006, 0.5], ["square", 0.5, 0.35]].map(([type, times, loud]) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = 40; o.connect(gain(loud, tone)); o.start(); return [o, times]; });
      const hiss = noiseIn(ctx, 3);
      wind = gain(0, all); windTone = filter("bandpass", 500, wind, 0.6); loop(hiss, windTone);
      rumble = gain(0, all); loop(hiss, filter("lowpass", 95, rumble));
      skid = gain(0, all); loop(hiss, filter("bandpass", 1500, skid, 7));
      if (rain) loop(hiss, filter("highpass", 3500, gain(0.018, all)));
      written.then(b => { loop(b, open); music.gain.setTargetAtTime(MUSIC, ctx.currentTime, 0.6); }).catch(e => console.warn("Playing without music:", e));
    } catch (e){ console.warn("Playing without sound:", e); ctx = null; }
  }
  const MUSIC = 0.5, ready = () => ctx && on;
  let held = false;
  function pause(yes){ held = yes; if (ctx) yes ? ctx.suspend() : ctx.resume(); if (yes && window.speechSynthesis) speechSynthesis.cancel(); }
  function toggle(){
    on = !on; label();
    if (ctx) all.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05);
    if (!on && window.speechSynthesis) speechSynthesis.cancel();
    try { localStorage.setItem(KEEP, on ? "on" : "off"); } catch (e){ /* not remembered */ }
  }
  /* speed 0..1, rpm, danger 0..1, slide: tyres squeal, off: the run is over */
  function update({ speed, rpm, danger = 0, slide = false, off = false }){
    if (!ctx) return;
    const go = (p, v, slow = 0.08) => p.setTargetAtTime(v, ctx.currentTime, slow), f = 30 + rpm / 42;
    engine.forEach(([o, times]) => go(o.frequency, f * times, 0.05));
    go(tone.frequency, 260 + speed * 900 + rpm * 0.06); go(engineGain.gain, off ? 0 : 0.035 + speed * 0.05);
    go(windTone.frequency, 350 + speed * 900); go(wind.gain, off ? 0 : speed * speed * 0.16);
    go(rumble.gain, off ? 0 : danger * 0.45, 0.3); go(skid.gain, slide && !off ? 0.14 : 0, 0.04);
    go(open.frequency, off ? 14000 : 1500 + speed * 12000, 0.4);                  // the music opens up with speed
  }
  const beep = (type, notes, gap, length, loud) => { if (ready()) notes.forEach((n, i) => { const t = ctx.currentTime + i * gap, o = ctx.createOscillator(), g = gain(0, all); o.type = type; o.frequency.value = hz(n); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + length); o.connect(g); o.start(t); o.stop(t + length); }); };
  const sweep = (from, to, length, loud, type, q, fade) => { const n = ctx.createBufferSource(), g = gain(loud, all), f = filter(type, from, g, q), t = ctx.currentTime; n.buffer = noiseIn(ctx, length, fade); f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length); n.connect(f); n.start(); };
  function boom(size){
    if (!ready()) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = gain(0, all), loud = Math.min(1.3, size);
    sweep(1400, 60, 1.4, 0.55 * loud, "lowpass", 0.7, 2.6);
    o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.7); g.gain.setValueAtTime(0.55 * loud, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.8); o.connect(g); o.start(); o.stop(t + 0.8);
    music.gain.cancelScheduledValues(t); music.gain.setTargetAtTime(MUSIC * 0.45, t, 0.03); music.gain.setTargetAtTime(MUSIC, t + 0.5, 0.4);      // the music steps back for a moment
  }
  /* the device's own reading voice; the odd joke voices some systems list first are never picked by chance */
  function say(text){
    const talk = window.speechSynthesis;
    if (!on || !talk) return;
    if (!voice){ const all = talk.getVoices().filter(v => v.lang.startsWith("en")); VOICES.some(name => voice = all.find(v => v.name.includes(name))); }
    const line = new SpeechSynthesisUtterance(text); line.lang = "en-US"; if (voice) line.voice = voice; line.rate = 1.08; line.pitch = 1.1;
    talk.cancel(); talk.speak(line);
  }
  if (window.speechSynthesis) speechSynthesis.getVoices();                        // the list arrives late on the first call
  document.addEventListener("visibilitychange", () => { if (ctx) document.hidden || held ? ctx.suspend() : ctx.resume(); if (document.hidden && window.speechSynthesis) speechSynthesis.cancel(); });
  return { start, toggle, pause, update, boom, say,
    chime(){ beep("triangle", [81, 88], 0.07, 0.45, 0.16); },
    whoosh(){ if (ready()) sweep(300, 3800, 0.9, 0.5, "bandpass", 1.2, 0.8); beep("sawtooth", [57, 64, 69], 0.05, 0.25, 0.05); },
    lost(){ beep("triangle", [64, 60, 55], 0.13, 0.4, 0.2); },
    win(){ beep("triangle", [69, 73, 76, 81, 85, 88], 0.11, 0.9, 0.17); } };
}
