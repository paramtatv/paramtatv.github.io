/* Anatomy 3D: a dependency tree in SVG that revolves about its vertical trunk axis.
   Data: {unit, unit1, base, target, nodes:[[name, level, group, [names], file?, lines?, status?]], links:[[from, to]], spine:[...], cycles:[[...]]}
   Anatomy3D.mount(el, url, {width, height, gloss, statusColors})  Needs d3 v7. Layout is deterministic (d3's seeded random source). */
(function () {
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const fmt = d3.format(",");
  const GA = 2.39996323;
  const rOf = n => 1.6 + Math.sqrt(n) * 0.9;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const deva = s => /[ऀ-ॿ]/.test(s);
  const reduced = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let tipEl = null;
  function tip() { if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "ax-tip"; document.body.appendChild(tipEl); } return tipEl; }

  // per-level collision in the horizontal (x, z) plane: modules at different heights never collide
  function collideLevels(pad) {
    let levels = [];
    function force() {
      for (const L of levels) for (let i = 0; i < L.length; i++) { const a = L[i];
        for (let j = i + 1; j < L.length; j++) { const b = L[j];
          let dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, m = a.cr + b.cr + pad;
          if (d2 >= m * m) continue; let d = Math.sqrt(d2); if (d < 1e-6) { dx = 1e-3 * (j - i); dy = 1e-3; d = Math.hypot(dx, dy); }
          const s = (m - d) / d * 0.5, ax = a.fx == null, bx = b.fx == null, wa = ax && bx ? 0.5 : ax ? 1 : 0, wb = ax && bx ? 0.5 : bx ? 1 : 0;
          a.x -= dx * s * wa * 2; a.y -= dy * s * wa * 2; b.x += dx * s * wb * 2; b.y += dy * s * wb * 2; } }
    }
    force.initialize = nodes => { levels = Array.from(d3.group(nodes, d => d.depth).values()); };
    return force;
  }

  function layout(D, W, H) {
    const TOP = 70, BOT = 60;
    const N = D.nodes.map((a, i) => ({ i, name: a[0], depth: a[1], group: a[2], names: a[3] || [], n: (a[3] || []).length, file: a[4], lines: a[5], status: a[6] }));
    const maxD = Math.max(1, d3.max(N, d => d.depth));
    const yOf = d => H - BOT - (d / maxD) * (H - TOP - BOT);
    const spine = new Set(D.spine);
    const sz = Math.max(1, Math.min(2.2, Math.sqrt(400 / N.length)));   // small trees: larger dots, same area rule
    N.forEach(d => { d.wy = yOf(d.depth); d.r = rOf(d.n) * sz; d.cr = d.r + 3.5 * sz; if (spine.has(d.i)) { d.fx = 0; d.fy = 0; } });
    const L = D.links.map(([s, t]) => ({ source: s, target: t }));
    const sim = d3.forceSimulation(N)
      .force("cx", d3.forceX(0).strength(0.02)).force("cz", d3.forceY(0).strength(0.02))
      .force("link", d3.forceLink(L).id(d => d.i).distance(12).strength(0.04))
      .force("collide", collideLevels(1.2)).stop();
    for (let k = 0; k < 320; k++) sim.tick();
    N.forEach(d => { d.wx = d.x; d.wz = d.y; });
    const cyc = new Map(); (D.cycles || []).forEach((c, k) => c.forEach(i => cyc.set(i, k)));
    N.forEach(d => { d.cycle = cyc.has(d.i) ? cyc.get(d.i) : null; d.out = []; d.inn = []; });
    L.forEach(e => { e.source.out.push(e.target); e.target.inn.push(e.source); e.cyc = e.source.cycle != null && e.source.cycle === e.target.cycle; });
    // twigs: one stroke per named result, on a Fibonacci sphere around the module
    N.forEach(d => { const t = new Float32Array(d.n * 3); for (let j = 0; j < d.n; j++) { const yv = 1 - 2 * (j + 0.5) / d.n, rr = Math.sqrt(1 - yv * yv), a = j * GA + d.i;
      t[3 * j] = Math.cos(a) * rr; t[3 * j + 1] = yv; t[3 * j + 2] = Math.sin(a) * rr; } d.tw = t; });
    const groups = d3.rollups(N, v => ({ mean: d3.mean(v, d => d.depth), n: v.length, nodes: v }), d => d.group)
      .sort((a, b) => a[1].mean - b[1].mean).map(([g, v], k, arr) => ({ g, ...v, t: arr.length === 1 ? 0.5 : k / (arr.length - 1) }));
    const big = new Set(N.slice().sort((a, b) => b.n - a.n).slice(0, 40).map(d => d.i));
    const maxR = d3.max(N, d => Math.hypot(d.wx, d.wz) + d.r + 10) || 1;
    return { N, L, maxD, yOf, spine, groups, big, W, H, maxR };
  }

  function mount(el, url, opts) {
    opts = opts || {};
    const W = opts.width || 900, H = opts.height || 1000, GL = opts.gloss || {}, gl = n => GL[n] ? ` (${GL[n]})` : "";
    el.classList.add("ax");
    el.innerHTML = `
      <div class="ax-bar">
        <button type="button" data-a="out" aria-label="Zoom out">−</button><button type="button" data-a="in" aria-label="Zoom in">+</button><button type="button" data-a="fit">Fit</button>
        <button type="button" data-a="spin" aria-pressed="true">Pause turning</button>
        <label>Labels <select data-a="lvl"><option value="0">Auto, by zoom</option><option value="1">Groups</option><option value="2">+ trunk and large modules</option><option value="3">+ every module</option><option value="4">+ names of results</option></select></label>
        <label><input type="checkbox" data-a="trunk"> Trunk only</label>
        <input type="search" data-a="q" placeholder="Find a module…">
        <span class="ax-zoom" data-a="z">100%</span>
      </div>
      <svg class="ax-svg ax-3d" viewBox="0 0 ${W} ${H}" tabindex="0" aria-label="Revolving tree. Drag sideways to turn it, drag up or down to tilt or pan, pinch or click and scroll to zoom, arrow keys turn and tilt."><rect class="ax-bg" width="${W}" height="${H}" fill="transparent"/><g class="ax-vp"></g><g class="ax-ruler"></g><g class="ax-lab"></g></svg>
      <p class="ax-hint">The tree turns about its trunk. Drag sideways or swipe to turn it; drag up or down to tilt it (or to move along it when zoomed in). Pinch, or click the picture and scroll, to zoom. Click a dot for its links and its named results.</p>
      <div class="ax-info" hidden></div>`;
    const q = s => el.querySelector(`[data-a="${s}"]`);
    const svgEl = el.querySelector("svg"), svg = d3.select(svgEl), vp = svg.select(".ax-vp"), ruler = svg.select(".ax-ruler"), lab = svg.select(".ax-lab");
    const info = el.querySelector(".ax-info");
    let G, sel = null, active = false;
    const cam = { phi: 0.6, tilt: 0.3, k: 1, k0: 1, tx: 0, ty: 0 };
    let spin = !reduced(), hold = false, lastMove = 0, raf = 0, prevT = 0, visible = true, frame = 0;
    if (!spin) { q("spin").setAttribute("aria-pressed", "false"); q("spin").textContent = "Turn"; }
    const F = 2200;
    let cphi, sphi, ctil, stil;
    function prep() { cphi = Math.cos(cam.phi); sphi = Math.sin(cam.phi); ctil = Math.cos(cam.tilt); stil = Math.sin(cam.tilt); }
    // world (x, y down, z) -> screen [sx, sy, scale, depth toward viewer]
    function P(x, y, z) {
      const X = x * cphi - z * sphi, Z = x * sphi + z * cphi, yc = y - G.H / 2;
      const Y2 = yc * ctil - Z * stil, Z2 = Z * ctil + yc * stil, p = F / (F - Z2 * cam.k);
      return [G.W / 2 + cam.tx + cam.k * X * p, G.H / 2 + cam.ty + cam.k * Y2 * p, p, Z2];
    }

    d3.json(url).then(D => {
      G = layout(D, W, H); G.D = D;
      { const sp = Math.min(G.N.length <= 120 ? 8 : 2.2, (W / 2 - 80) / G.maxR); G.N.forEach(d => { d.wx *= sp; d.wz *= sp; }); G.maxR *= sp; cam.k0 = cam.k = Math.min(1, (W / 2 - 70) / G.maxR); }
      q("q").setAttribute("list", (() => { const dl = document.createElement("datalist"); dl.id = "ax3-dl-" + Math.random().toString(36).slice(2);
        dl.innerHTML = G.N.map(d => `<option value="${esc(d.name)}">`).join(""); el.appendChild(dl); return dl.id; })());
      el.querySelector(".ax-hint").innerHTML = el.querySelector(".ax-hint").innerHTML.replace("named results", D.unit);
      q("lvl").options[4].textContent = "+ names of " + D.unit;
      build(); colourise(); kick();
      if ("IntersectionObserver" in window) new IntersectionObserver(es => { visible = es[0].isIntersecting && !el.hidden; kick(); }).observe(el);
    });

    function build() {
      vp.selectAll("*").remove();
      G.gE = vp.append("g").attr("fill", "none");
      G.ePath = G.gE.selectAll("path").data(G.groups).join("path").attr("stroke-width", 0.7);
      G.eCyc = G.gE.append("path").attr("stroke-width", 0.9).attr("stroke-dasharray", "3 2");
      G.eSel = vp.append("g").attr("fill", "none");
      G.eOut = G.eSel.append("path").attr("stroke-width", 1.6); G.eIn = G.eSel.append("path").attr("stroke-width", 1.6);
      G.trunk = vp.append("path").attr("fill", "none").attr("stroke-width", 3.2).attr("stroke-linecap", "round");
      G.tPath = vp.append("g").selectAll("path").data(G.groups).join("path").attr("stroke-width", 0.6).attr("fill", "none");
      G.nSel = vp.append("g").selectAll("circle").data(G.N).join("circle").style("cursor", "pointer")
        .on("mousemove", (ev, d) => { const T = tip(); T.style.opacity = 1; T.style.left = (ev.clientX + 14) + "px"; T.style.top = (ev.clientY + 10) + "px";
          T.innerHTML = `<b>${esc(d.name)}</b>${esc(gl(d.name))}<br>${esc(d.group)} · level ${d.depth}${d.status ? " · " + esc(d.status) : ""}<br>${fmt(d.n)} ${d.n === 1 ? G.D.unit1 : G.D.unit} · links down ${d.out.length} · up ${d.inn.length}`; })
        .on("mouseleave", () => { tip().style.opacity = 0; })
        .on("click", (ev, d) => { if (dragDist > 5) return; ev.stopPropagation(); select(d); });
      svg.select(".ax-bg").on("click", () => { if (dragDist <= 5) select(null); });
    }

    function colourise() {
      if (!G) return;
      const ramp = d3.interpolateRgbBasis([css("--teal"), "#3E5C9A", "#7B4FA0", css("--madder")]);
      const SC = opts.statusColors || null;
      G.col = new Map(G.groups.map(g => [g.g, ramp(g.t)]));
      G.colOf = d => (SC && d.status && SC[d.status]) ? SC[d.status] : G.col.get(d.group);
      G.ink = css("--ink"); G.madder = css("--madder"); G.teal = css("--teal");
      G.ePath.attr("stroke", g => G.col.get(g.g)); G.eCyc.attr("stroke", G.madder);
      G.eOut.attr("stroke", G.madder); G.eIn.attr("stroke", G.teal);
      G.trunk.attr("stroke", G.madder);
      G.tPath.attr("stroke", g => G.col.get(g.g));
      G.nSel.attr("fill", G.colOf);
      dim(); render(true);
    }
    function dim() {
      const trunkOnly = q("trunk").checked, hot = sel ? new Set([sel.i, ...sel.out.map(d => d.i), ...sel.inn.map(d => d.i)]) : null;
      G.on = d => hot ? hot.has(d.i) : (!trunkOnly || G.spine.has(d.i));
      G.ePath.attr("stroke-opacity", sel || trunkOnly ? 0.03 : 0.16); G.eCyc.attr("stroke-opacity", sel ? 0.1 : 0.5);
      G.tPath.attr("stroke-opacity", sel || trunkOnly ? 0.15 : 0.7);
      G.trunk.attr("stroke-opacity", sel ? 0.35 : 0.85);
      G.nSel.attr("stroke", d => d === sel ? G.ink : (G.spine.has(d.i) ? G.ink : "none")).attr("stroke-width", d => d === sel ? 2.4 : 0.8);
    }

    function level() { const v = +q("lvl").value; if (v) return v; const k = cam.k / cam.k0, l = k < 1.5 ? 1 : k < 3.5 ? 2 : k < 8 ? 3 : 4; return G.N.length <= 60 ? Math.max(l, 3) : l; }

    function render(full) {
      if (!G) return;
      prep(); frame++;
      const N = G.N;
      N.forEach(d => { const s = P(d.wx, d.wy, d.wz); d.sx = s[0]; d.sy = s[1]; d.sp = s[2]; d.sz = s[3]; });
      const R = G.maxR, depthOp = d => 0.5 + 0.5 * Math.max(0, Math.min(1, (d.sz + R) / (2 * R)));
      G.nSel.attr("cx", d => d.sx.toFixed(1)).attr("cy", d => d.sy.toFixed(1)).attr("r", d => Math.max(0.6, d.r * cam.k * d.sp).toFixed(2))
        .attr("fill-opacity", d => (G.on(d) ? (G.spine.has(d.i) ? 1 : 0.88) : 0.1) * depthOp(d));
      if (full || frame % 4 === 0) G.nSel.sort((a, b) => a.sz - b.sz);
      const seg = (a, b) => `M${a.sx.toFixed(1)},${a.sy.toFixed(1)}L${b.sx.toFixed(1)},${b.sy.toFixed(1)}`;
      const byG = new Map(G.groups.map(g => [g.g, []])), cy = [];
      G.L.forEach(e => (e.cyc ? cy : byG.get(e.source.group)).push(seg(e.source, e.target)));
      G.ePath.attr("d", g => byG.get(g.g).join(""));
      G.eCyc.attr("d", cy.join(""));
      G.eOut.attr("d", sel ? sel.out.map(t => seg(sel, t)).join("") : "");
      G.eIn.attr("d", sel ? sel.inn.map(s => seg(s, sel)).join("") : "");
      const sp = G.D.spine.slice().reverse().map(i => N[i]);
      G.trunk.attr("d", sp.map((d, j) => (j ? "L" : "M") + d.sx.toFixed(1) + "," + d.sy.toFixed(1)).join(""));
      G.tPath.attr("d", g => { const out = []; for (const d of g.nodes) { const t = d.tw; for (let j = 0; j < d.n; j++) { const l = d.r + 3 + (j % 4) * 1.6;
        const a = P(d.wx + t[3 * j] * d.r, d.wy + t[3 * j + 1] * d.r, d.wz + t[3 * j + 2] * d.r), b = P(d.wx + t[3 * j] * l, d.wy + t[3 * j + 1] * l, d.wz + t[3 * j + 2] * l);
        out.push(`M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}`); } } return out.join(""); });
      labels(full);
    }

    function labels(full) {
      lab.selectAll("*").remove(); ruler.selectAll("*").remove();
      const moving = !full, lv = moving ? Math.min(level(), 2) : level();
      q("z").textContent = Math.round(cam.k / cam.k0 * 100) + "%";
      const pxPer = (G.H - 130) / G.maxD * cam.k * ctil, step = [1, 2, 5, 10, 20].find(s => pxPer * s >= 22) || 20;
      for (let d = 0; d <= G.maxD; d += step) { const y = P(0, G.yOf(d), 0)[1]; if (y < 14 || y > G.H - 4) continue;
        ruler.append("line").attr("x1", 0).attr("x2", 10).attr("y1", y).attr("y2", y).attr("class", "ax-tick");
        ruler.append("text").attr("x", 13).attr("y", y + 4).attr("class", "ax-rt").text(d === 0 ? "level 0" : d); }
      const occ = []; const fits = (x, y, w, h) => { if (x < 30 || x + w > G.W - 4 || y - h < 2 || y > G.H - 2) return false;
        for (const o of occ) if (x < o[0] + o[2] && x + w > o[0] && y - h < o[1] && y > o[1] - o[3]) return false; occ.push([x, y, w, h]); return true; };
      const put = (s, x, y, cls, anchor, size) => { const w = s.length * size * (deva(s) ? 0.62 : 0.6), x0 = anchor === "end" ? x - w : anchor === "middle" ? x - w / 2 : x;
        if (!fits(x0 - 2, y + 2, w + 4, size + 3)) return false;
        lab.append("text").attr("x", x).attr("y", y).attr("text-anchor", anchor).attr("class", cls + (deva(s) ? " deva" : "")).style("font-size", size + "px").text(s); return true; };
      const base = G.N[G.D.base], top = G.N[G.D.target];
      put("result: " + top.name + gl(top.name), top.sx, top.sy - top.r * cam.k * top.sp - 10, "ax-end", "middle", 13);
      put("foundation: " + base.name + gl(base.name), base.sx, base.sy + base.r * cam.k * base.sp + 22, "ax-end", "middle", 13);
      if (sel) put(sel.name + gl(sel.name), sel.sx + sel.r * cam.k * sel.sp + 6, sel.sy + 4, "ax-sel", "start", 14);
      // group labels at the front-most member of each group
      (G.N.length <= 120 ? [] : G.groups.slice().sort((a, b) => b.n - a.n)).filter(g => !(g.n === 1 && (g.g === base.group || g.g === top.group))).forEach(g => {
        const x = d3.mean(g.nodes, d => d.sx), y = d3.mean(g.nodes, d => d.sy); put(g.g, x, y, "ax-grp", "middle", 13); });
      if (lv >= 2) {
        const cand = G.N.filter(d => (lv >= 3 || G.spine.has(d.i) || G.big.has(d.i)) && d.sx > 0 && d.sx < G.W && d.sy > 0 && d.sy < G.H)
          .sort((a, b) => (G.spine.has(b.i) - G.spine.has(a.i)) || (b.sz - a.sz));
        for (const d of (moving ? cand.slice(0, 60) : cand)) { const right = d.sx >= G.W / 2 + cam.tx;
          put(d.name, d.sx + (right ? 1 : -1) * (d.r * cam.k * d.sp + 4), d.sy + 4, G.spine.has(d.i) ? "ax-mod ax-sp" : "ax-mod", right ? "start" : "end", 11); }
      }
      if (lv >= 4) {
        let n = 0; prep();
        for (const d of (sel ? [sel, ...G.N.filter(x => x !== sel)] : G.N)) { if (d.sx < -50 || d.sx > G.W + 50 || d.sy < -50 || d.sy > G.H + 50) continue;
          const t = d.tw; for (let j = 0; j < d.n && n < 700; j++) { const l = d.r + 3 + (j % 4) * 1.6;
            const b = P(d.wx + t[3 * j] * l, d.wy + t[3 * j + 1] * l, d.wz + t[3 * j + 2] * l); if (b[3] < d.sz) continue;   // twig points away from the viewer
            const dx = b[0] - d.sx, s = d.names[j].length > 44 ? d.names[j].slice(0, 43) + "…" : d.names[j];
            if (put(s, b[0] + (dx >= 0 ? 3 : -3), b[1] + 3, "ax-thm", dx >= 0 ? "start" : "end", 9.5)) n++; } }
      }
    }

    // animation: slow turning while idle at overview zoom; full labels once still
    let settleT = 0;
    function loop(t) {
      raf = 0; const dt = prevT ? Math.min(0.05, (t - prevT) / 1000) : 0; prevT = t;
      const turning = spin && !hold && visible && !el.hidden && cam.k <= cam.k0 * 2 && !sel;
      if (turning) cam.phi += dt * 0.18;
      const still = !turning && performance.now() - lastMove > 180;
      render(still);
      if (turning || !still) raf = requestAnimationFrame(loop); else prevT = 0;
    }
    function kick() { if (!raf && G) raf = requestAnimationFrame(loop); }
    const touched = () => { lastMove = performance.now(); kick(); };

    // gestures
    const pts = new Map(); let dragDist = 0, pinch0 = null;
    const toVB = () => W / svgEl.getBoundingClientRect().width;
    svgEl.addEventListener("pointerdown", ev => { active = true; el.classList.add("is-active"); pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); dragDist = 0; hold = true; pinch0 = null; touched(); });
    window.addEventListener("pointermove", ev => {
      if (!pts.has(ev.pointerId)) return;
      const p = pts.get(ev.pointerId), s = toVB(), dx = (ev.clientX - p.x) * s, dy = (ev.clientY - p.y) * s;
      if (pts.size === 1) {
        dragDist += Math.abs(dx) + Math.abs(dy);
        if (ev.shiftKey) { cam.tx += dx; cam.ty += dy; }
        else { cam.phi += dx * 0.008; if (cam.k > cam.k0 * 1.2) cam.ty += dy; else cam.tilt = Math.max(-0.7, Math.min(0.7, cam.tilt + dy * 0.004)); }
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y);
        pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        const [c, e] = [...pts.values()], d1 = Math.hypot(c.x - e.x, c.y - e.y), r = svgEl.getBoundingClientRect();
        dragDist += 10; zoomAt(((c.x + e.x) / 2 - r.left) * s, ((c.y + e.y) / 2 - r.top) * s, d1 / Math.max(1, d0));
        return;
      }
      pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); touched();
    });
    const up = ev => { if (!pts.delete(ev.pointerId)) return; if (!pts.size) { hold = false; touched(); } };
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", () => { active = false; el.classList.remove("is-active"); });
    function zoomAt(mx, my, f) {
      const k1 = Math.max(cam.k0 * 0.6, Math.min(cam.k0 * 60, cam.k * f));
      cam.tx = mx - W / 2 - (mx - W / 2 - cam.tx) * k1 / cam.k; cam.ty = my - H / 2 - (my - H / 2 - cam.ty) * k1 / cam.k; cam.k = k1; touched();
    }
    svgEl.addEventListener("wheel", ev => { if (!(active || ev.ctrlKey)) return; ev.preventDefault(); const r = svgEl.getBoundingClientRect(), s = toVB();
      zoomAt((ev.clientX - r.left) * s, (ev.clientY - r.top) * s, Math.exp(-ev.deltaY * 0.0022)); }, { passive: false });
    svgEl.addEventListener("keydown", ev => { const m = { ArrowLeft: () => cam.phi -= 0.15, ArrowRight: () => cam.phi += 0.15, ArrowUp: () => cam.tilt = Math.max(-0.7, cam.tilt - 0.08), ArrowDown: () => cam.tilt = Math.min(0.7, cam.tilt + 0.08), "+": () => zoomAt(W / 2, H / 2, 1.4), "=": () => zoomAt(W / 2, H / 2, 1.4), "-": () => zoomAt(W / 2, H / 2, 1 / 1.4) }[ev.key];
      if (m) { ev.preventDefault(); m(); touched(); } });

    function animateTo(target, ms) { const s = { ...cam }, t0 = performance.now(); hold = true;
      (function step() { const u = Math.min(1, (performance.now() - t0) / ms), e = u * u * (3 - 2 * u);
        for (const k of Object.keys(target)) cam[k] = s[k] + (target[k] - s[k]) * e; touched(); if (u < 1) requestAnimationFrame(step); else hold = false; })(); }
    q("in").onclick = () => zoomAt(W / 2, H / 2, 1.8);
    q("out").onclick = () => zoomAt(W / 2, H / 2, 1 / 1.8);
    q("fit").onclick = () => animateTo({ k: cam.k0, tx: 0, ty: 0, tilt: 0.3 }, 450);
    q("spin").onclick = () => { spin = !spin; q("spin").setAttribute("aria-pressed", spin); q("spin").textContent = spin ? "Pause turning" : "Turn"; kick(); };
    q("lvl").onchange = () => render(true);
    q("trunk").onchange = () => { dim(); render(true); };
    function focus(d, k) { // turn the module to the front, then centre and zoom on it
      const phi = Math.atan2(-d.wx, d.wz) + Math.PI, cur = cam.phi, dphi = Math.atan2(Math.sin(phi - cur), Math.cos(phi - cur));
      const kk = cam.k0 * k, yc = d.wy - H / 2, Y2 = yc * Math.cos(cam.tilt);
      animateTo({ phi: cur + dphi, k: kk, tx: 0, ty: -kk * Y2 }, 700);
    }
    q("q").addEventListener("change", () => { const v = q("q").value.trim().toLowerCase(); if (!G || !v) return;
      const d = G.N.find(x => x.name.toLowerCase() === v) || G.N.find(x => x.name.toLowerCase().includes(v)); if (d) { select(d); focus(d, Math.max(cam.k / cam.k0, 6)); } });

    function select(d) {
      sel = d; dim(); touched();
      if (!d) { info.hidden = true; return; }
      const chip = x => `<button type="button" class="ax-chip${deva(x.name) ? " deva" : ""}" data-i="${x.i}">${esc(x.name)}</button>`;
      const U = opts.linkWords || ["Builds on", "below it", "Used by", "above it"];
      info.hidden = false;
      info.innerHTML = `<div class="ax-ih"><b class="${deva(d.name) ? "deva" : ""}">${esc(d.name)}</b>${esc(gl(d.name))} <span>${esc(d.group)} · level ${d.depth}${d.status ? " · " + esc(d.status) : ""}${d.file ? " · " + esc(d.file) + (d.lines ? " · " + fmt(d.lines) + " lines" : "") : ""}${G.spine.has(d.i) ? " · on the trunk" : ""}${d.cycle != null ? " · in a cycle" : ""}</span><button type="button" class="ax-x" aria-label="Close">×</button></div>
        <div class="ax-cols"><div><h4>${U[0]} (${d.out.length}) <small>${U[1]}</small></h4>${d.out.map(chip).join("") || "<i>none</i>"}</div>
        <div><h4>${U[2]} (${d.inn.length}) <small>${U[3]}</small></h4>${d.inn.map(chip).join("") || "<i>none</i>"}</div>
        <div><h4>${fmt(d.n)} ${d.n === 1 ? G.D.unit1 : G.D.unit}</h4><ol class="ax-names">${d.names.map(s => `<li class="${deva(s) ? "deva" : ""}">${esc(s)}</li>`).join("") || "<i>none</i>"}</ol></div></div>`;
      info.querySelector(".ax-x").onclick = () => select(null);
      info.querySelectorAll(".ax-chip").forEach(b => b.onclick = () => { const x = G.N[+b.dataset.i]; select(x); focus(x, Math.max(cam.k / cam.k0, 4)); });
    }

    new MutationObserver(colourise).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    new MutationObserver(() => { visible = !el.hidden; kick(); }).observe(el, { attributes: true, attributeFilter: ["hidden"] });
    return { setSpin: v => { spin = v; kick(); } };
  }
  window.Anatomy3D = { mount };
})();
