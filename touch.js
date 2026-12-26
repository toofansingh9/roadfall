/* The on-screen buttons. One tap on ▲ keeps the car going until ■ is pressed; one tap on ■ brakes to a stop (touch.stop), holding it reverses. A press beside a button counts for the nearest one,
   a thumb may slide from one to the next, and a locked phone or lost touch lets everything go. Returns that "let go". */
export function thumbs(touch){
  const pairs = [...document.querySelectorAll("#touch .pair")], buttons = [...document.querySelectorAll("#touch button")], held = new Map();
  let going = false;
  const refresh = () => {
    const down = new Set([...held.values()].filter(Boolean).map(b => b.dataset.t));
    if (down.has("gas")){ going = true; touch.stop = 0; }
    if (down.has("brake")){ going = false; touch.stop = 1; }
    buttons.forEach(b => { const t = b.dataset.t, on = t === "gas" ? going : down.has(t); touch[t] = on ? 1 : 0; b.classList.toggle("on", on); });
  };
  const nearest = (pair, x) => [...pair.children].map(b => { const r = b.getBoundingClientRect(); return [Math.abs(x - (r.left + r.right) / 2), b]; }).sort((a, b) => a[0] - b[0])[0][1];
  const under = e => { const el = document.elementFromPoint(e.clientX, e.clientY), pair = el && el.closest("#touch .pair"); return pair ? nearest(pair, e.clientX) : null; };
  pairs.forEach(p => {
    p.addEventListener("pointerdown", e => { e.preventDefault(); if (e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId); held.set(e.pointerId, nearest(p, e.clientX)); refresh(); });
    p.addEventListener("contextmenu", e => e.preventDefault());
  });
  addEventListener("pointermove", e => { if (held.has(e.pointerId)){ held.set(e.pointerId, under(e)); refresh(); } });
  ["pointerup", "pointercancel"].forEach(n => addEventListener(n, e => { if (held.delete(e.pointerId)) refresh(); }));
  const drop = () => { held.clear(); going = false; touch.stop = 0; refresh(); };
  addEventListener("blur", drop);
  document.addEventListener("visibilitychange", drop);
  return drop;
}
