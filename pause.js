/* The Pause button and its menu, the same in all levels. Esc or P does it too, and so does leaving the page.
   can(): is there something to pause; changed(on); choices: [text, function or address]; extra: an element shown above them */
export function createPause({ can, changed, choices, extra }){
  const button = document.createElement("button"), menu = document.createElement("dialog"), title = document.createElement("h2");
  if (!menu.showModal) return { on: false };               // iOS before 15.4: play without the menu
  button.id = "pause"; button.type = "button"; button.className = "panel"; button.textContent = "Pause";
  menu.id = "paused"; title.textContent = "Paused"; menu.setAttribute("aria-label", "Paused"); menu.append(title);
  const open = () => { if (menu.open || !can()) return; menu.showModal(); changed(true); };
  [["Continue", () => {}], ...choices].forEach(([text, act], i) => {
    const link = typeof act === "string", b = document.createElement(link ? "a" : "button");
    b.className = i ? "go quiet" : "go"; b.textContent = text;
    if (link) b.href = act; else { b.type = "button"; b.addEventListener("click", () => { menu.close(); act(); }); }
    menu.append(b);
    if (!i && extra) menu.append(extra);
  });
  menu.addEventListener("close", () => changed(false));
  button.addEventListener("click", () => { button.blur(); open(); });
  addEventListener("keydown", e => { if (e.repeat) return; if (e.code === "KeyP" && menu.open) menu.close(); else if (e.code === "KeyP" || e.code === "Escape" && !menu.open){ e.preventDefault(); open(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) open(); });
  document.body.append(button, menu);
  return { get on(){ return menu.open; } };
}
