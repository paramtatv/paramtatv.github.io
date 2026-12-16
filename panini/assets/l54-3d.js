/* L54 3D: the Paramtatva graph of the 14 Māheśvara Sūtras (Zenodo record 23679838, v9), drawn in 3D on a canvas.
   Positions = a deterministic 3D force layout of the graph (computed in l54.py). Drag to rotate, wheel or pinch to zoom.
   L54.mount(el, rule) where rule = null or {nodes, psi, c2, k, ...} from the page. No libraries. */
(function () {
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const PAL = ["#c0392b","#d35400","#b7950b","#27ae60","#16a085","#2980b9","#8e44ad","#c2185b","#6d4c41","#00838f","#558b2f","#5d4037","#3949ab","#ad1457"];
  let DATA = null;
  function load() { return DATA ? Promise.resolve(DATA) : fetch("/panini/assets/l54.json").then(r => r.json()).then(d => (DATA = d)); }
  function mount(el, rule) {
    load().then(G => draw(el, G, rule)).catch(() => { el.textContent = "The 3D graph could not be loaded."; });
  }
  function draw(el, G, rule) {
    el.innerHTML = "";
    const bar = document.createElement("div"); bar.className = "l54-bar";
    const modes = [["lines", "14 sūtra lines"]];
    if (rule) modes.push(["rule", rule.label || "this rule's sounds (ψ)"], ["mode", "mode k=" + rule.k]);
    let mode = rule ? "rule" : "lines";
    const zb = (lab, f) => { const b = document.createElement("button"); b.type = "button"; b.textContent = lab; b.setAttribute("aria-label", f > 1 ? "Zoom in" : "Zoom out");
      b.onclick = () => { zoom = Math.max(0.5, Math.min(3, zoom * f)); render(); }; return b; };
    const leg = document.createElement("span"); leg.className = "l54-leg";
    modes.forEach(([m, lab]) => { const b = document.createElement("button"); b.type = "button"; b.textContent = lab; b.dataset.m = m;
      b.onclick = () => { mode = m; sync(); render(); }; bar.appendChild(b); });
    bar.append(zb("−", 0.85), zb("+", 1.18), leg);
    const cv = document.createElement("canvas"); cv.className = "l54-cv"; cv.setAttribute("role", "img");
    cv.setAttribute("aria-label", "Rotatable 3D drawing of the 54-node Paramtatva graph of the 14 Māheśvara Sūtras");
    const tip = document.createElement("div"); tip.className = "l54-tip";
    el.append(bar, cv, tip);
    function sync() { [...bar.children].forEach(b => { if (b.dataset.m) b.setAttribute("aria-pressed", b.dataset.m === mode); });
      leg.textContent = mode === "lines" ? "colour = sūtra line" : mode === "rule" ? (rule.signed ? "size = amplitude of ψ; red = adds, teal = subtracts" : "size = amplitude of ψ") : "size = amplitude; red = positive, teal = negative"; }
    sync();
    const N = G.nodes.length, P = G.nodes.map(n => n.p);
    let ry = 0.6, rx = -0.35, zoom = 1, auto = !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches), hover = -1;
    const vk = rule ? G.vecs[rule.k] : null, inRule = new Set(rule ? rule.nodes : []);
    function amp(i) { if (mode === "rule") return rule.psi[i]; if (mode === "mode") return vk[i]; return 0; }
    const maxA = () => { let m = 1e-9; for (let i = 0; i < N; i++) m = Math.max(m, Math.abs(amp(i))); return m; };
    function proj(W, H) {
      const s = Math.min(W, H) * 0.47 * zoom, cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
      return P.map(([x, y, z]) => { const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = y * cx - z1 * sx, z2 = y * sx + z1 * cx;
        const f = 3 / (3 + z2); return [W / 2 + x1 * s * f, H / 2 + y1 * s * f, z2, f]; });
    }
    let last = [];
    function render() {
      const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
      if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const ink = css("--ink") || "#222", ink3 = css("--ink-3") || "#888", acc = css("--madder") || "#c0392b", teal = css("--teal") || "#16a085";
      const Q = proj(W, H); last = Q; const mA = maxA();
      for (const [a, b, w, ty] of G.edges) { const A = Q[a], B = Q[b];
        g.strokeStyle = ty === "cross_sutra" ? teal : ink3; g.globalAlpha = ty === "cross_sutra" ? 0.55 : 0.35; g.lineWidth = w > 2 ? 2.4 : 1.3;
        g.setLineDash(ty === "cross_sutra" ? [4, 4] : []); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); }
      g.setLineDash([]); g.globalAlpha = 1;
      const order = [...Array(N).keys()].sort((i, j) => Q[j][2] - Q[i][2]);
      for (const i of order) { const [x, y, z, f] = Q[i], nd = G.nodes[i], it = nd.tokens.every(t => t.kind === "it"), hasIt = nd.tokens.some(t => t.kind === "it");
        let col = PAL[(nd.tokens[0].sutra - 1) % 14], r = 7 * f, a = amp(i);
        if (mode !== "lines") { const u = a / mA; col = Math.abs(u) < 0.02 ? ink3 : (u > 0 ? acc : teal); r = (4 + 11 * Math.abs(u)) * f; }
        g.fillStyle = col; g.strokeStyle = ink; g.lineWidth = i === hover ? 2.5 : 1;
        g.beginPath(); if (it) g.rect(x - r, y - r, 2 * r, 2 * r); else g.arc(x, y, r, 0, 6.2832); g.fill(); if (hasIt || i === hover) g.stroke();
        g.fillStyle = ink; g.font = `${Math.round(13 * f + 3)}px "Tiro Devanagari Sanskrit", serif`; g.textAlign = "left";
        g.fillText(nd.tokens.map(t => t.t).join("/"), x + r + 2, y - r + 2); }
      if (auto && !dragging) { ry += 0.004; requestAnimationFrame(render); }
    }
    let dragging = false, px = 0, py = 0;
    cv.addEventListener("pointerdown", e => { dragging = true; auto = false; px = e.clientX; py = e.clientY; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", e => {
      if (dragging) { ry += (e.clientX - px) * 0.01; rx += (e.clientY - py) * 0.01; rx = Math.max(-1.5, Math.min(1.5, rx)); px = e.clientX; py = e.clientY; render(); return; }
      const b = cv.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top; let best = -1, bd = 196;
      last.forEach((q, i) => { const d = (q[0] - mx) ** 2 + (q[1] - my) ** 2; if (d < bd) { bd = d; best = i; } });
      if (best !== hover) { hover = best; render(); }
      if (best < 0) { tip.style.display = "none"; return; }
      const nd = G.nodes[best], a = amp(best);
      tip.innerHTML = nd.tokens.map(t => `<b>${t.t}</b> ${t.kind === "it" ? "marker (it)" : "sound"}, sūtra ${t.sutra}`).join("<br>") +
        `<br><span>node ${nd.n}</span>` + (mode !== "lines" ? `<br><span>amplitude ${a.toFixed(3)}</span>` : "");
      tip.style.display = "block"; tip.style.left = (mx + 14) + "px"; tip.style.top = (my + 10) + "px"; });
    const end = () => { dragging = false; };
    cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
    cv.addEventListener("pointerleave", () => { tip.style.display = "none"; hover = -1; render(); });
    cv.addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom = Math.max(0.5, Math.min(3, zoom * (e.deltaY < 0 ? 1.1 : 0.9))); render(); }, { passive: false });
    window.addEventListener("resize", render);
    render();
  }
  window.L54 = { mount };
})();
