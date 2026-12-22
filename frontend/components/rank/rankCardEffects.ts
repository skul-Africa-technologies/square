import type { RankCardContext } from "./rankCardTypes";

/* eslint-disable @typescript-eslint/no-explicit-any */

export function runExtra(ctx: RankCardContext): void {
  const { root, stage, card, r, timers, rnd, at, makeAdd } = ctx;
  void root; void stage;
  const c = card;
  const cr = c.getBoundingClientRect();
  const br = (ctx.root.querySelector("#badge") as HTMLElement).parentElement!.getBoundingClientRect();
  const x = br.left + br.width / 2 - cr.left;
  const y = br.top + br.height / 2 - cr.top;
  const add = makeAdd(c, r, true);
  const at_ = (px: number, py: number, s: number) => `left:${px - s / 2}px;top:${py - s / 2}px;width:${s}px;height:${s}px`;
  const ring = (d: number, sq = false) =>
    add("wave", `left:${x - 60}px;top:${y - 60}px;border-color:${r.c}` + (sq ? ";border-radius:8px" : "")).animate(
      [{ scale: 0.4, opacity: 0.9 }, { scale: 2.6, opacity: 0 }],
      { duration: 1400, delay: d, fill: "both" },
    );
  const P = (a: number, d: number) => [x + d * Math.cos(a), y + d * Math.sin(a)];
  if (r.n === "Nobis") {
    add("glow", at_(x, y, 180)).animate([{ scale: 0.2, opacity: 0 }, { scale: 1.2, opacity: 0.8 }, { scale: 1, opacity: 0.35 }], { duration: 1400, fill: "both" });
    [300, 800].forEach((d) => ring(d));
    add("orb", at_(x, y, 10)).animate(Array.from({ length: 25 }, (_, i) => ({ translate: `${82 * Math.cos(i * Math.PI / 12)}px ${82 * Math.sin(i * Math.PI / 12)}px` })), { duration: 3000, iterations: Infinity });
  }
  if (r.n === "Node")
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4 - 1.57;
      const q = P(a, 86);
      add("link", `left:${x}px;top:${y}px;width:86px;rotate:${a}rad`).animate([{ scale: "0 1" }, { scale: "1 1" }], { duration: 350, delay: 300 + i * 180, fill: "both" });
      add("orb", at_(q[0], q[1], 14)).animate([{ scale: 0 }, { scale: 1.8, offset: 0.6 }, { scale: 1 }], { duration: 400, delay: 600 + i * 180, fill: "both" });
    }
  if (r.n === "Byte")
    for (let i = 0; i < 8; i++) {
      const q = P(i * Math.PI / 4 - 1.57, 86);
      const b = add("bit", at_(q[0], q[1], 22), "0");
      b.animate([{ transform: "rotateY(0)" }, { transform: "rotateY(360deg)" }], { duration: 500, delay: 400 + i * 140 });
      timers.push(setTimeout(() => { b.textContent = "1"; b.classList.add("on"); }, 650 + i * 140));
    }
  if (r.n === "Pixel") {
    for (let i = 0; i < 40; i++) {
      const q = P(rnd(0, 6.28), rnd(62, 115));
      const s = Math.round(rnd(7, 13));
      add("px", at_(q[0], q[1], s)).animate([{ translate: `${rnd(-200, 200)}px ${rnd(-200, 200)}px`, opacity: 0 }, { translate: "0 0", opacity: 1, offset: 0.5 }, { translate: "0 0", opacity: 0.25 }], { duration: 1600, delay: rnd(0, 500), fill: "both", easing: "steps(9)" });
    }
    at(1100, () => [0, 200].forEach((d) => ring(d, true)));
  }
  if (r.n === "Pioneer") {
    const e = add("compass", at_(x, y, 176), "<b>N</b><b>E</b><b>S</b><b>W</b><i></i>");
    e.animate([{ rotate: "-540deg", scale: 0.3, opacity: 0 }, { rotate: "18deg", scale: 1, opacity: 1, offset: 0.75 }, { rotate: "-8deg", offset: 0.88 }, { rotate: "0deg", opacity: 1 }], { duration: 2000, delay: 200, fill: "both", easing: "ease-out" });
    at(1800, () => ring(0));
  }
  if (r.n === "Sentinel") {
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const q = P(a, 82);
      add("plate", `left:${q[0] - 5}px;top:${q[1] - 27}px;rotate:${a}rad`).animate([{ translate: `${160 * Math.cos(a)}px ${160 * Math.sin(a)}px`, opacity: 0 }, { translate: "0 0", opacity: 1 }], { duration: 450, delay: 300 + i * 80, fill: "both", easing: "ease-in" });
    }
    at(1200, () => {
      add("dome", at_(x, y, 190)).animate([{ scale: 0.5, opacity: 0 }, { scale: 1.08, opacity: 1, offset: 0.4 }, { scale: 1, opacity: 0.5 }], { duration: 700, fill: "both" });
      ring(0);
      c.animate([0, 6, -4, 2, 0].map((v) => ({ translate: v + "px 0" })), { duration: 300 });
    });
  }
  if (r.n === "Nexus") {
    for (let i = 0; i < 36; i++) {
      const a = i * 0.7;
      add("orb", at_(x, y, 6)).animate(Array.from({ length: 9 }, (_, k) => { const d = 150 * (1 - k / 8) + 20; const t = a + k * 0.5; return { translate: `${d * Math.cos(t)}px ${d * Math.sin(t)}px`, opacity: k && k < 8 ? 1 : 0 }; }), { duration: 1800, delay: i * 50, iterations: Infinity, fill: "backwards" });
    }
    [0, 60, 120].forEach((z) => add("gyro", at_(x, y, 170)).animate([{ transform: `rotate(${z}deg) rotateX(70deg) rotate(0)` }, { transform: `rotate(${z + 360}deg) rotateX(70deg) rotate(360deg)` }], { duration: 6000, iterations: Infinity }));
  }
}

export function runSpecial(ctx: RankCardContext): void {
  const { root, card, r, rnd, at, makeAdd } = ctx;
  const c = card;
  if (r.n === "Overclock") {
    for (let i = 0; i < 22; i++) {
      const l = document.createElement("i");
      l.className = "speed";
      l.style.cssText = `top:${rnd(2, 98)}%;width:${rnd(50, 140)}px`;
      c.appendChild(l);
      l.animate([{ translate: "-160px 0", opacity: 0 }, { opacity: 0.8, offset: 0.3 }, { translate: (c.offsetWidth + 40) + "px 0", opacity: 0 }], { duration: rnd(350, 800), delay: rnd(0, 900), iterations: Infinity });
    }
    const needle = root.querySelector(".needle") as HTMLElement | null;
    if (needle) needle.animate([{ transform: "rotate(135deg)" }, { transform: "rotate(410deg)", offset: 0.5 }, { transform: "rotate(375deg)", offset: 0.62 }, { transform: "rotate(402deg)", offset: 0.74 }, { transform: "rotate(394deg)", offset: 0.87 }, { transform: "rotate(403deg)" }], { duration: 1800, delay: 300, fill: "both", easing: "ease-in" });
    (root.querySelector("#badge") as HTMLElement)?.animate([{ translate: "0 0" }, { translate: "1.5px -1px" }, { translate: "-1.5px 1px" }, { translate: "0 0" }], { duration: 110, delay: 1200, iterations: Infinity });
  }
  if (r.n === "Sovereign") {
    const cr = c.getBoundingClientRect();
    const br = (root.querySelector("#badge") as HTMLElement).parentElement!.getBoundingClientRect();
    const x = br.left + br.width / 2 - cr.left;
    const y = br.top + br.height / 2 - cr.top;
    const add = makeAdd(c, r, false);
    add("rays", `left:${x - 320}px;top:${y - 320}px;--c:${r.c}`).animate([{ opacity: 0, rotate: "0deg" }, { opacity: 0.55, rotate: "30deg", offset: 0.05 }, { opacity: 0.4, rotate: "390deg" }], { duration: 24000, delay: 800, iterations: Infinity, fill: "backwards" });
    at(950, () => {
      c.animate([0, 12, -9, 6, -3, 0].map((v) => ({ translate: "0 " + v + "px" })), { duration: 450 });
      [0, 160, 320].forEach((d) => add("wave", `left:${x - 60}px;top:${y - 60}px;border-color:${r.c2}`).animate([{ scale: 0.4, opacity: 1 }, { scale: 6, opacity: 0 }], { duration: 1000, delay: d, fill: "both", easing: "ease-out" }));
    });
  }
  if (r.inf) {
    const cr = c.getBoundingClientRect();
    const br = (root.querySelector("#badge") as HTMLElement).parentElement!.getBoundingClientRect();
    const x = br.left + br.width / 2 - cr.left;
    const y = br.top + br.height / 2 - cr.top;
    const hue = ["#ff6b9d", "#ffd166", "#7bf0a8", "#38c0ff", "#a78bfa"];
    const add = makeAdd(c, r, false);
    for (let i = 0; i < 50; i++) {
      const a = i * 7.2;
      add("warp", `left:${x}px;top:${y}px;background:linear-gradient(90deg,transparent,${hue[i % 5]})`).animate([{ transform: `rotate(${a}deg) translateX(330px) scaleX(2)`, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: `rotate(${a}deg) translateX(20px) scaleX(.2)`, opacity: 0 }], { duration: rnd(500, 800), delay: rnd(0, 500), iterations: 2 });
    }
    at(1000, () => {
      add("prism-flash", `--x:${x}px;--y:${y}px`).animate([{ opacity: 0.7 }, { opacity: 0 }], { duration: 900, fill: "both" });
      add("portal", `left:${x - 320}px;top:${y - 320}px`).animate([{ opacity: 0, scale: 0.1, rotate: "0deg" }, { opacity: 0.6, scale: 1, rotate: "40deg", offset: 0.06 }, { opacity: 0.45, scale: 1, rotate: "720deg" }], { duration: 24000, iterations: Infinity });
      hue.forEach((h, i) => add("wave", `left:${x - 60}px;top:${y - 60}px;border-color:${h}`).animate([{ scale: 0.3, opacity: 1 }, { scale: 6, opacity: 0 }], { duration: 1400, delay: i * 130, fill: "both", easing: "ease-out" }));
      const p = "M100 50C70 0 10 0 10 50S70 100 100 50S190 0 190 50S130 100 100 50";
      add("loop", `left:${x - 130}px;top:${y - 65}px`, `<svg width="260" height="130" viewBox="0 0 200 100" fill="none" stroke="url(#infg)"><path d="${p}" stroke-width="2" opacity=".6"/><path class="comet" d="${p}" pathLength="100" stroke-width="6" stroke-linecap="round" stroke-dasharray="18 32"/></svg>`);
      const comet = root.querySelector(".comet") as SVGPathElement | null;
      if (comet) comet.animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 1600, iterations: Infinity });
      add("edge", "inset:0");
      c.animate([0, -10, 9, -6, 4, 0].map((v) => ({ translate: "0 " + v + "px" })), { duration: 500 });
    });
  }
  if (r.n === "Validator") {
    const cr = c.getBoundingClientRect();
    const br = (root.querySelector("#badge") as HTMLElement).parentElement!.getBoundingClientRect();
    const x = br.left + br.width / 2 - cr.left;
    const y = br.top + br.height / 2 - cr.top;
    const add = makeAdd(c, r, true);
    add("scan", `top:${y - 70}px`).animate([{ translate: "0 0", opacity: 0 }, { opacity: 1, offset: 0.1 }, { translate: "0 140px" }, { translate: "0 0", opacity: 1, offset: 0.9 }, { translate: "0 0", opacity: 0 }], { duration: 1300, delay: 200, fill: "both" });
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 - Math.PI / 2;
      add("node", `left:${x + 82 * Math.cos(a) - 11}px;top:${y + 82 * Math.sin(a) - 11}px`, "✓").animate([{ scale: 0, opacity: 0 }, { scale: 1.5, opacity: 1, offset: 0.6 }, { scale: 1, opacity: 1 }], { duration: 350, delay: 500 + i * 130, fill: "both" });
    }
    at(1650, () => {
      add("stamp", `left:${x + 12}px;top:${y + 8}px`, `<svg viewBox="0 0 64 64" width="64"><circle cx="32" cy="32" r="29" fill="${r.c}" stroke="#fff" stroke-width="3"/><path d="M18 33l10 10 19-21" fill="none" stroke="#06241a" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`).animate([{ scale: 3.5, rotate: "-35deg", opacity: 0 }, { scale: 0.85, opacity: 1, offset: 0.7 }, { scale: 1, rotate: "-8deg", opacity: 1 }], { duration: 450, fill: "both", easing: "ease-in" });
      at(320, () => {
        add("wave", `left:${x - 60}px;top:${y - 60}px;border-color:${r.c}`).animate([{ scale: 0.5, opacity: 1 }, { scale: 4, opacity: 0 }], { duration: 900, fill: "both" });
        c.animate([0, 7, -5, 3, 0].map((v) => ({ translate: "0 " + v + "px" })), { duration: 350 });
      });
    });
  }
  if (r.n === "Protocol") {
    const cr = c.getBoundingClientRect();
    const br = (root.querySelector("#badge") as HTMLElement).parentElement!.getBoundingClientRect();
    const x = br.left + br.width / 2 - cr.left;
    const y = br.top + br.height / 2 - cr.top;
    const W = c.offsetWidth;
    const H = c.offsetHeight;
    const add = makeAdd(c, r, true);
    for (let i = 0; i < 14; i++) add("code", `left:${i * W / 14 + 4}px`, Array.from({ length: 12 }, () => (Math.random() < 0.5 ? 0 : 1)).join("<br>")).animate([{ translate: "0 -220px", opacity: 0 }, { opacity: 0.45, offset: 0.3 }, { translate: `0 ${H}px`, opacity: 0 }], { duration: rnd(1800, 3200), delay: rnd(0, 1200), iterations: Infinity, fill: "backwards" });
    const pts = [0, 1, 2, 3, 4, 5].map((i) => { const a = i * Math.PI / 3; return [x + 112 * Math.cos(a), y + 70 * Math.sin(a)]; });
    const net = add("net", "inset:0", `<svg width="100%" height="100%">${pts.map((p, i) => { const n = pts[(i + 1) % 6]; return `<path class="wire" pathLength="100" d="M${p}L${x} ${y}"/><path class="wire" pathLength="100" d="M${p}L${n}"/><circle cx="${p[0]}" cy="${p[1]}" r="6"/><circle class="pkt" r="3.5"/>`; }).join("")}</svg>`);
    c.insertBefore(net, c.querySelector(".badgeWrap"));
    net.querySelectorAll(".wire").forEach((w, i) => (w as HTMLElement).animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 600, delay: 300 + i * 70, fill: "both" }));
    net.querySelectorAll(".pkt").forEach((k, i) => (k as HTMLElement).animate([{ transform: `translate(${pts[i][0]}px,${pts[i][1]}px)` }, { transform: `translate(${x}px,${y}px)` }], { duration: 900, delay: 1200 + i * 150, iterations: Infinity, fill: "backwards" }));
    at(1500, () => [0, 220].forEach((d) => add("wave", `left:${x - 60}px;top:${y - 60}px;border-color:${r.c}`).animate([{ scale: 0.4, opacity: 1 }, { scale: 4, opacity: 0 }], { duration: 1000, delay: d, fill: "both" })));
  }
  if (r.q) {
    at(300, ctx.strike);
    at(700, ctx.strike);
    at(1100, ctx.strike);
    at(1500, ctx.strike);
    ctx.timers.push(setInterval(ctx.strike, 1800));
  }
}

export function runTierEffects(ctx: RankCardContext): void {
  const { r, at, burst, rise, kick, ctx: _ } = ctx as any;
  // placeholder: tier bursts handled in main engine; keep module for future
  void r; void at; void burst; void rise; void kick; void _;
}
