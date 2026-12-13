(() => {
  "use strict";
  // 畫面特效：文字橫幅、粒子、震動、彩帶。全部不擋點擊，播完自動移除
  const COLORS = { red: "#e23e57", blue: "#34b6cb", yellow: "#f5a623", green: "#3fbf7a" };
  const nodes = new Set();

  const enabled = () => {
    if (typeof Element.prototype.animate !== "function") return false;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    try { return !window.MiniHub || window.MiniHub.prefs().anim !== false; } catch (e) { return true; }
  };
  function spawn(className, parent, text) {
    const node = document.createElement("div");
    node.className = className;
    node.setAttribute("aria-hidden", "true");
    if (text) node.textContent = text;
    parent.appendChild(node);
    nodes.add(node);
    return node;
  }
  function play(node, frames, options) {
    const done = () => { node.remove(); nodes.delete(node); };
    const animation = node.animate(frames, { fill: "both", ...options });
    animation.onfinish = done;
    animation.oncancel = done;
  }
  const center = target => {
    const r = target.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  function burst(target, color, count = 14) {
    if (!enabled() || !target) return;
    const { x, y } = center(target);
    const ring = spawn("fx-ring", document.body);
    Object.assign(ring.style, { left: `${x}px`, top: `${y}px`, borderColor: color });
    play(ring, [{ transform: "translate(-50%,-50%) scale(.4)", opacity: 1 }, { transform: "translate(-50%,-50%) scale(2.2)", opacity: 0 }], { duration: 520, easing: "ease-out" });
    for (let i = 0; i < count; i += 1) {
      const dot = spawn("fx-dot", document.body);
      const angle = Math.PI * 2 * i / count + Math.random() * .4;
      const far = 50 + Math.random() * 50;
      Object.assign(dot.style, { left: `${x}px`, top: `${y}px`, background: color });
      play(dot, [{ transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far}px) scale(.2)`, opacity: 0 }],
      { duration: 480 + Math.random() * 200, easing: "cubic-bezier(.15,.7,.3,1)" });
    }
  }

  function banner(screen, title, note, color) {
    if (!enabled() || !screen) return;
    screen.querySelectorAll(".fx-banner").forEach(node => node.remove());
    const box = spawn("fx-banner", screen);
    const big = document.createElement("b");
    big.textContent = title;
    big.style.background = color;
    box.appendChild(big);
    if (note) { const small = document.createElement("small"); small.textContent = note; box.appendChild(small); }
    play(box, [
      { transform: "translate(-50%,-50%) scale(.3) rotate(-10deg)", opacity: 0 },
      { transform: "translate(-50%,-50%) scale(1.12) rotate(-3deg)", opacity: 1, offset: .2 },
      { transform: "translate(-50%,-50%) scale(1) rotate(-3deg)", opacity: 1, offset: .75 },
      { transform: "translate(-50%,-80%) scale(.95) rotate(-3deg)", opacity: 0 }
    ], { duration: 1050, easing: "ease-out" });
  }

  function shake(target, power = 8) {
    if (!enabled() || !target) return;
    target.animate([0, -1, 1, -.7, .7, -.3, 0].map(k => ({ translate: `${k * power}px 0` })), { duration: 420 });
  }

  function cardPlayed(slot, face, chosenColor) {
    if (!slot) return;
    const screen = slot.closest(".room-screen");
    const [kind, faceColor] = face.split("_");
    const color = COLORS[chosenColor || faceColor] || "#f7f0dc";
    burst(slot, color, face.startsWith("num") ? 10 : 20);
    const title = face === "wild_draw4" ? "+4" : kind === "wild" ? "換色" : { skip: "跳過", reverse: "迴轉", plus2: "+2" }[kind];
    if (!title) return;
    const colorName = { red: "紅色", blue: "藍色", yellow: "黃色", green: "綠色" }[chosenColor];
    banner(screen, title, colorName ? `指定${colorName}` : "", COLORS[chosenColor || faceColor] || "#7a4bd1");
    if (kind === "plus2" || face === "wild_draw4") shake(screen.querySelector(".room-table"), face === "wild_draw4" ? 12 : 8);
  }

  function penalty(hand, count) {
    if (!enabled() || !hand) return;
    shake(hand, 10);
    const { x, y } = center(hand);
    const tag = spawn("fx-penalty", document.body, `+${count}`);
    Object.assign(tag.style, { left: `${x}px`, top: `${y}px` });
    play(tag, [{ transform: "translate(-50%,0) scale(.5)", opacity: 0 }, { transform: "translate(-50%,-40px) scale(1.2)", opacity: 1, offset: .25 }, { transform: "translate(-50%,-90px) scale(1)", opacity: 0 }], { duration: 1100, easing: "ease-out" });
  }

  function confetti(count = 90) {
    if (!enabled()) return;
    const palette = Object.values(COLORS);
    for (let i = 0; i < count; i += 1) {
      const bit = spawn("fx-confetti", document.body);
      Object.assign(bit.style, { left: `${Math.random() * 100}vw`, background: palette[i % palette.length] });
      play(bit, [{ transform: "translate(0,-20px) rotate(0deg)", opacity: 1 },
        { transform: `translate(${(Math.random() - .5) * 160}px, ${window.innerHeight + 40}px) rotate(${Math.random() * 900 - 450}deg)`, opacity: .9 }],
      { duration: 1700 + Math.random() * 1500, delay: Math.random() * 600, easing: "cubic-bezier(.3,.4,.7,1)" });
    }
  }

  const clear = () => { nodes.forEach(node => node.remove()); nodes.clear(); };

  window.UnoFx = Object.freeze({ burst, banner, shake, cardPlayed, penalty, confetti, clear });
})();
