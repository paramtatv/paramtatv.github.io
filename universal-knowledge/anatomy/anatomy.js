/* Anatomy: a zoomable, labelled SVG of a module import graph (modules, imports, named results, trunk).
   Data: {title, unit, unit1, base, target, nodes:[[name, depth, group, [names], file?, lines?]], links:[[from, to]], spine:[...], cycles:[[...]]}
   Mount: Anatomy.mount(element, "data.json", {width, height}). Needs d3 v7. Deterministic layout (d3's seeded random source). */
(function () {
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const fmt = d3.format(",");
  const GA = 2.39996323;
  const rOf = n => 1.6 + Math.sqrt(n) * 0.9;
  const twigLen = (d, k) => d.r + 3 + (k % 4) * 1.6;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const deva = s => /[ऀ-ॿ]/.test(s);
  let tipEl = null;
  function tip() { if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "ax-tip"; document.body.appendChild(tipEl); } return tipEl; }

  function layout(D, W, H) {
    const TOP = 60, BOT = 50, CX = W / 2;
    const N = D.nodes.map((a, i) => ({ i, name: a[0], depth: a[1], group: a[2], names: a[3], n: a[3].length, file: a[4], lines: a[5] }));
    const maxD = d3.max(N, d => d.depth);
    const yOf = d => H - BOT - (d / maxD) * (H - TOP - BOT);
    const spine = new Set(D.spine);
    N.forEach(d => { d.ty = yOf(d.depth); d.y = d.ty; d.r = rOf(d.n); if (spine.has(d.i)) { d.fx = CX; d.fy = d.ty; } });
    const L = D.links.map(([s, t], j) => ({ j, source: s, target: t }));
    const sim = d3.forceSimulation(N)
      .force("x", d3.forceX(CX).strength(0.035))
      .force("y", d3.forceY(d => d.ty).strength(0.6))
      .force("collide", d3.forceCollide(d => d.r + 1.4).iterations(2))
      .force("link", d3.forceLink(L).id(d => d.i).strength(0.015)).stop();
    for (let k = 0; k < 400; k++) sim.tick();
    N.forEach(d => { d.x = Math.max(60, Math.min(W - 60, d.x)); d.y = Math.max(TOP - 10, Math.min(H - BOT + 10, d.y)); });
    const cyc = new Map(); (D.cycles || []).forEach((c, k) => c.forEach(i => cyc.set(i, k)));
    N.forEach(d => { d.cycle = cyc.has(d.i) ? cyc.get(d.i) : null; d.out = []; d.inn = []; });
    L.forEach(e => { e.source.out.push(e.target); e.target.inn.push(e.source); e.cyc = e.source.cycle != null && e.source.cycle === e.target.cycle; });
    const groups = d3.rollups(N, v => ({ mean: d3.mean(v, d => d.depth), y: d3.mean(v, d => d.y), x: d3.mean(v, d => d.x), n: v.length }), d => d.group)
      .sort((a, b) => a[1].mean - b[1].mean).map(([g, v], k, arr) => ({ g, ...v, t: arr.length === 1 ? 0.5 : k / (arr.length - 1) }));
    const big = new Set(N.slice().sort((a, b) => b.n - a.n).slice(0, 40).map(d => d.i));
    return { N, L, maxD, yOf, spine, groups, big, W, H };
  }

  function mount(el, url, opts) {
    opts = opts || {}; const W = opts.width || 900, H = opts.height || 1000, GL = opts.gloss || {}, gl = n => GL[n] ? ` (${GL[n]})` : "";
    el.classList.add("ax");
    el.innerHTML = `
      <div class="ax-bar">
        <button type="button" data-a="out" aria-label="Zoom out">−</button><button type="button" data-a="in" aria-label="Zoom in">+</button><button type="button" data-a="fit">Fit</button>
        <label>Labels <select data-a="lvl"><option value="0">Auto, by zoom</option><option value="1">Groups</option><option value="2">+ trunk and large modules</option><option value="3">+ every module</option><option value="4">+ ${"names"} of results</option></select></label>
        <label><input type="checkbox" data-a="trunk"> Trunk only</label>
        <input type="search" data-a="q" placeholder="Find a module…" list="">
        <span class="ax-zoom" data-a="z">100%</span>
      </div>
      <svg class="ax-svg" viewBox="0 0 ${W} ${H}" tabindex="0"><rect class="ax-bg" width="${W}" height="${H}"/><g class="ax-vp"></g><g class="ax-ruler"></g><g class="ax-lab"></g></svg>
      <p class="ax-hint">Drag to pan. Pinch, or click the picture and scroll, to zoom. Click a dot for its imports and its ${"results"}.</p>
      <div class="ax-info" hidden></div>`;
    const q = s => el.querySelector(`[data-a="${s}"]`);
    const svg = d3.select(el.querySelector("svg")), vp = svg.select(".ax-vp"), ruler = svg.select(".ax-ruler"), lab = svg.select(".ax-lab");
    const info = el.querySelector(".ax-info");
    let G, t = d3.zoomIdentity, sel = null, active = false, raf = 0;

    d3.json(url).then(D => {
      G = layout(D, W, H); G.D = D;
      el.querySelector(".ax-hint").innerHTML = el.querySelector(".ax-hint").innerHTML.replace("results", D.unit);
      q("lvl").options[4].textContent = "+ names of " + D.unit;
      const dl = document.createElement("datalist"); dl.id = "ax-dl-" + Math.random().toString(36).slice(2);
      dl.innerHTML = G.N.map(d => `<option value="${esc(d.name)}">`).join(""); el.appendChild(dl); q("q").setAttribute("list", dl.id);
      build(); colourise(); labels();
    });

    function build() {
      const { N, L, D } = { N: G.N, L: G.L, D: G.D };
      vp.selectAll("*").remove();
      G.eSel = vp.append("g").attr("fill", "none").selectAll("path").data(L).join("path")
        .attr("d", e => { const a = e.source, b = e.target, m = (a.y + b.y) / 2; return `M${a.x},${a.y}C${a.x},${m} ${b.x},${m} ${b.x},${b.y}`; })
        .attr("vector-effect", "non-scaling-stroke").attr("stroke-dasharray", e => e.cyc ? "3 2" : null);
      const sp = D.spine.slice().reverse().map(i => N[i]);
      G.trunk = vp.append("path").attr("d", d3.line().x(d => d.x).y(d => d.y).curve(d3.curveMonotoneY)(sp)).attr("fill", "none")
        .attr("stroke-width", 3.2).attr("vector-effect", "non-scaling-stroke");
      G.tSel = vp.append("g").selectAll("path").data(G.groups).join("path").attr("vector-effect", "non-scaling-stroke").attr("stroke-width", 0.6)
        .attr("d", g => { const p = []; N.filter(d => d.group === g.g).forEach(d => { for (let k = 0; k < d.n; k++) { const a = k * GA, l = twigLen(d, k);
          p.push(`M${(d.x + Math.cos(a) * d.r).toFixed(1)},${(d.y + Math.sin(a) * d.r).toFixed(1)}L${(d.x + Math.cos(a) * l).toFixed(1)},${(d.y + Math.sin(a) * l).toFixed(1)}`); } }); return p.join(""); });
      G.nSel = vp.append("g").selectAll("circle").data(N).join("circle").attr("cx", d => d.x).attr("cy", d => d.y).attr("r", d => d.r)
        .attr("vector-effect", "non-scaling-stroke").style("cursor", "pointer")
        .on("mousemove", (ev, d) => { const T = tip(); T.style.opacity = 1; T.style.left = (ev.clientX + 14) + "px"; T.style.top = (ev.clientY + 10) + "px";
          T.innerHTML = `<b>${esc(d.name)}</b>${esc(gl(d.name))}<br>${esc(d.group)} · level ${d.depth}<br>${fmt(d.n)} ${d.n === 1 ? G.D.unit1 : G.D.unit} · imports ${d.out.length} · imported by ${d.inn.length}`; })
        .on("mouseleave", () => { tip().style.opacity = 0; })
        .on("click", (ev, d) => { ev.stopPropagation(); select(d); });
      svg.select(".ax-bg").on("click", () => select(null));
    }

    function colourise() {
      if (!G) return;
      const ramp = d3.interpolateRgbBasis([css("--teal"), "#3E5C9A", "#7B4FA0", css("--madder")]);
      G.col = new Map(G.groups.map(g => [g.g, ramp(g.t)]));
      const trunkOnly = q("trunk").checked, hot = sel ? new Set([sel.i, ...sel.out.map(d => d.i), ...sel.inn.map(d => d.i)]) : null;
      const nodeOn = d => hot ? hot.has(d.i) : (!trunkOnly || G.spine.has(d.i));
      svg.select(".ax-bg").attr("fill", "transparent");
      G.eSel.attr("stroke", e => (sel && (e.source === sel || e.target === sel)) ? (e.source === sel ? css("--madder") : css("--teal")) : G.col.get(e.source.group))
        .attr("stroke-opacity", e => sel ? ((e.source === sel || e.target === sel) ? 0.95 : 0.03) : (trunkOnly ? (G.spine.has(e.source.i) && G.spine.has(e.target.i) ? 0.5 : 0.03) : 0.16))
        .attr("stroke-width", e => sel && (e.source === sel || e.target === sel) ? 1.6 : 0.7);
      G.trunk.attr("stroke", css("--madder")).attr("stroke-opacity", sel ? 0.35 : 0.85);
      G.tSel.attr("stroke", g => G.col.get(g.g)).attr("stroke-opacity", sel || trunkOnly ? 0.15 : 0.7);
      G.nSel.attr("fill", d => G.col.get(d.group)).attr("fill-opacity", d => nodeOn(d) ? (G.spine.has(d.i) ? 1 : 0.85) : 0.12)
        .attr("stroke", d => d === sel ? css("--ink") : (G.spine.has(d.i) ? css("--ink") : "none")).attr("stroke-width", d => d === sel ? 2.4 : 0.8);
      labels();
    }

    function level() { const v = +q("lvl").value; if (v) return v; const k = t.k, l = k < 1.5 ? 1 : k < 3.5 ? 2 : k < 8 ? 3 : 4; return G.N.length <= 60 ? Math.max(l, 3) : l; }

    function labels() {
      if (!G) return;
      raf = 0; lab.selectAll("*").remove(); ruler.selectAll("*").remove();
      const lv = level(), k = t.k, P = (x, y) => [t.applyX(x), t.applyY(y)];
      q("z").textContent = Math.round(k * 100) + "%";
      // ruler: import levels, spaced at least 22 px apart on screen
      const step = [1, 2, 5, 10, 20].find(s => (G.H - 110) / G.maxD * s * k >= 22) || 20;
      for (let d = 0; d <= G.maxD; d += step) { const y = t.applyY(G.yOf(d)); if (y < 14 || y > G.H - 4) continue;
        ruler.append("line").attr("x1", 0).attr("x2", 10).attr("y1", y).attr("y2", y).attr("class", "ax-tick");
        ruler.append("text").attr("x", 13).attr("y", y + 4).attr("class", "ax-rt").text(d === 0 ? "level 0" : d); }
      const occ = []; const fits = (x, y, w, h) => { if (x < 30 || x + w > G.W - 4 || y - h < 2 || y > G.H - 2) return false;
        for (const o of occ) if (x < o[0] + o[2] && x + w > o[0] && y - h < o[1] && y > o[1] - o[3]) return false; occ.push([x, y, w, h]); return true; };
      const put = (s, x, y, cls, anchor, size) => { const w = s.length * size * (deva(s) ? 0.62 : 0.6), x0 = anchor === "end" ? x - w : anchor === "middle" ? x - w / 2 : x;
        if (!fits(x0 - 2, y + 2, w + 4, size + 3)) return false;
        lab.append("text").attr("x", x).attr("y", y).attr("text-anchor", anchor).attr("class", cls + (deva(s) ? " deva" : "")).style("font-size", size + "px").text(s); return true; };
      const base = G.N[G.D.base], top = G.N[G.D.target];
      put("result: " + top.name + gl(top.name), ...P(top.x, top.y - 16), "ax-end", "middle", 13);
      put("foundation: " + base.name + gl(base.name), ...P(base.x, base.y + 26), "ax-end", "middle", 13);
      if (sel) { const [x, y] = P(sel.x, sel.y); put(sel.name, x + sel.r * k + 6, y + 4, "ax-sel", "start", 14); }
      G.groups.slice().sort((a, b) => b.n - a.n).filter(g => !(g.n === 1 && (g.g === base.group || g.g === top.group))).forEach(g => { const [x, y] = P(g.x, g.y); put(g.g, x, y, "ax-grp", "middle", 13); });
      if (lv >= 2) {
        const cand = G.N.filter(d => lv >= 3 || G.spine.has(d.i) || G.big.has(d.i)).sort((a, b) => (G.spine.has(b.i) - G.spine.has(a.i)) || (b.n - a.n));
        for (const d of cand) { const [x, y] = P(d.x, d.y); if (x < 0 || x > G.W || y < 0 || y > G.H) continue;
          const right = d.x >= G.W / 2; put(d.name, x + (right ? 1 : -1) * (d.r * k + 4), y + 4, G.spine.has(d.i) ? "ax-mod ax-sp" : "ax-mod", right ? "start" : "end", 11); }
      }
      if (lv >= 4) {
        let n = 0;
        for (const d of (sel ? [sel, ...G.N.filter(x => x !== sel)] : G.N)) { const [cx, cy] = P(d.x, d.y); if (cx < -50 || cx > G.W + 50 || cy < -50 || cy > G.H + 50) continue;
          for (let j = 0; j < d.n && n < 700; j++) { const a = j * GA, l = twigLen(d, j) * k + 3, x = cx + Math.cos(a) * l, y = cy + Math.sin(a) * l;
            const s = d.names[j].length > 44 ? d.names[j].slice(0, 43) + "…" : d.names[j];
            if (put(s, x, y + 3, "ax-thm", Math.cos(a) >= 0 ? "start" : "end", 9.5)) n++; } }
      }
    }
    const later = () => { if (!raf) raf = requestAnimationFrame(labels); };

    const zoom = d3.zoom().scaleExtent([0.8, 60]).translateExtent([[-W * 0.5, -H * 0.5], [W * 1.5, H * 1.5]])
      .filter(ev => ev.type === "wheel" ? (active || ev.ctrlKey) : (!ev.button && ev.type !== "dblclick"))
      .on("zoom", ev => { t = ev.transform; vp.attr("transform", t); later(); });
    svg.call(zoom);
    svg.on("pointerdown.ax", () => { active = true; el.classList.add("is-active"); });
    el.addEventListener("pointerleave", () => { active = false; el.classList.remove("is-active"); });
    q("in").onclick = () => svg.transition().duration(300).call(zoom.scaleBy, 1.8);
    q("out").onclick = () => svg.transition().duration(300).call(zoom.scaleBy, 1 / 1.8);
    q("fit").onclick = () => svg.transition().duration(400).call(zoom.transform, d3.zoomIdentity);
    q("lvl").onchange = labels;
    q("trunk").onchange = colourise;
    function zoomTo(d, k) { svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-d.x, -d.y)); }
    q("q").addEventListener("change", () => { const v = q("q").value.trim().toLowerCase(); if (!G || !v) return;
      const d = G.N.find(x => x.name.toLowerCase() === v) || G.N.find(x => x.name.toLowerCase().includes(v)); if (d) { select(d); zoomTo(d, Math.max(t.k, 6)); } });

    function select(d) {
      sel = d; colourise();
      if (!d) { info.hidden = true; return; }
      const chip = x => `<button type="button" class="ax-chip${deva(x.name) ? " deva" : ""}" data-i="${x.i}">${esc(x.name)}</button>`;
      info.hidden = false;
      info.innerHTML = `<div class="ax-ih"><b class="${deva(d.name) ? "deva" : ""}">${esc(d.name)}</b>${esc(gl(d.name))} <span>${esc(d.group)} · level ${d.depth}${d.file ? " · " + esc(d.file) + " · " + fmt(d.lines) + " lines" : ""}${G.spine.has(d.i) ? " · on the trunk" : ""}${d.cycle != null ? " · in an import cycle" : ""}</span><button type="button" class="ax-x" aria-label="Close">×</button></div>
        <div class="ax-cols"><div><h4>Imports (${d.out.length}) <small>below it</small></h4>${d.out.map(chip).join("") || "<i>none</i>"}</div>
        <div><h4>Imported by (${d.inn.length}) <small>above it</small></h4>${d.inn.map(chip).join("") || "<i>none</i>"}</div>
        <div><h4>${fmt(d.n)} ${d.n === 1 ? G.D.unit1 : G.D.unit}</h4><ol class="ax-names">${d.names.map(s => `<li class="${deva(s) ? "deva" : ""}">${esc(s)}</li>`).join("") || "<i>none</i>"}</ol></div></div>`;
      info.querySelector(".ax-x").onclick = () => select(null);
      info.querySelectorAll(".ax-chip").forEach(b => b.onclick = () => { const x = G.N[+b.dataset.i]; select(x); zoomTo(x, Math.max(t.k, 4)); });
    }

    new MutationObserver(colourise).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }
  window.Anatomy = { mount };
})();
