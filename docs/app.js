/* Global Migration Stock. Data: docs/data/migration.json, built by scripts/build_data.py */
(async function () {
  const $ = (id) => document.getElementById(id);
  let data, world;
  try {
    [data, world] = await Promise.all([d3.json("data/migration.json"), d3.json("data/countries-50m.json")]);
  } catch (err) {
    $("headline").textContent = "The data didn’t load";
    $("sub").textContent = "Reload the page. If you opened the file directly, run a local web server instead (see the README).";
    return;
  }

  const OTHER = 2003, W = 1180, H = 560, PAGE = 15;
  const { years, names, basis } = data;
  names[OTHER] = "Origin not specified";
  const fmt = d3.format(","), nf = (v) => (v == null ? "Not reported" : fmt(v));
  const compact = (v) => v >= 1e6 ? d3.format(".3~s")(v).replace("M", " million") : fmt(v);
  const pct = (v, t) => { if (!t || v == null) return "–"; const p = 100 * v / t; return p > 0 && p < 0.1 ? "<0.1%" : p.toFixed(1) + "%"; };
  const THE = new Set([44, 90, 92, 136, 140, 174, 178, 180, 184, 214, 234, 238, 270, 275, 336, 408, 410, 418, 462, 498, 528, 580, 584, 608, 643, 760, 784, 796, 826, 830, 833, 834, 840, 850]);
  const nm = (c) => (THE.has(+c) ? "the " : "") + names[c];
  const kind = (c) => { const b = basis[c] || ""; return b.includes("I") ? "imputed" : b.includes("C") ? "citizen" : "birth"; };
  const basisText = (c) => {
    const b = (basis[c] || "").split(" ");
    const main = b.includes("I") ? "Imputed" : b.includes("C") && b.includes("B") ? "Citizenship and birth" : b.includes("C") ? "Citizenship" : "Birth";
    return main + (b.includes("R") ? " + refugees" : "");
  };

  // Index the pairs both ways. Each pair: [origin, destination, totals, females]
  const byOrigin = d3.group(data.pairs, (p) => p[0]), byDest = d3.group(data.pairs, (p) => p[1]);

  const state = { dir: "from", c: 356, y: 7, pair: null, all: false };
  (function readHash() {
    const [dir, c, year, pair] = location.hash.slice(1).split("/");
    if (dir === "from" || dir === "in") state.dir = dir;
    if (names[c] && +c !== OTHER) state.c = +c;
    if (years.includes(+year)) state.y = years.indexOf(+year);
    if (names[pair]) state.pair = +pair;
  })();

  // ---------- controls
  d3.select("#country").selectAll("option")
    .data(Object.keys(basis).sort((a, b) => names[a].localeCompare(names[b])))
    .join("option").attr("value", (d) => d).text((d) => names[d]);
  const yl = d3.select("#years").selectAll("label").data(years).join("label");
  yl.append("input").attr("type", "radio").attr("name", "year").attr("value", (d, i) => i);
  yl.append("span").text((d) => d);

  // ---------- map
  const features = topojson.feature(world, world.objects.countries).features.filter((f) => f.id !== "010");
  const proj = d3.geoEqualEarth().fitExtent([[8, 12], [W - 8, H - 4]], { type: "FeatureCollection", features });
  const path = d3.geoPath(proj);
  const at = { 175: [45.2, -12.8], 254: [-53.1, 4], 292: [-5.35, 36.1], 312: [-61.55, 16.25], 474: [-61, 14.65], 535: [-68.3, 12.2], 638: [55.5, -21.1], 772: [-171.8, -9.2], 798: [179.2, -8.5], 830: [-2.3, 49.4] };
  for (const f of features) {
    const c = +f.id;
    if (!names[c]) continue;
    let g = f.geometry;
    if (g.type === "MultiPolygon") g = { type: "Polygon", coordinates: d3.greatest(g.coordinates, (p) => d3.geoArea({ type: "Polygon", coordinates: p })) };
    const area = d3.geoArea(g);
    if (!at[c] || area > at[c].area) { at[c] = d3.geoCentroid(g); at[c].area = area; }
  }
  const xy = Object.fromEntries(Object.entries(at).map(([c, p]) => [c, proj(p)]));

  const svg = d3.select("#map").append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img").attr("aria-label", "Map of migrant numbers by country. The table below lists the same figures.");
  const hatch = svg.append("defs").append("pattern").attr("id", "hatch").attr("width", 5).attr("height", 5).attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
  hatch.append("rect").attr("width", 5).attr("height", 5).style("fill", "var(--sea)");
  hatch.append("rect").attr("width", 1.2).attr("height", 5).style("fill", "var(--hatch)");
  const root = svg.append("g");
  const land = root.append("g").selectAll("path").data(features).join("path").attr("class", "land").attr("d", path);
  const gArc = root.append("g"), gBub = root.append("g"), gHome = root.append("g"), gLab = root.append("g");
  let k = 1;
  const zoom = d3.zoom().scaleExtent([1, 12]).translateExtent([[0, 0], [W, H]])
    .filter((e) => e.type === "wheel" ? e.ctrlKey : e.type.startsWith("touch") ? e.touches.length > 1 : !e.button)
    .on("zoom", (e) => { root.attr("transform", e.transform); k = e.transform.k; sizeMarks(); });
  svg.call(zoom).style("touch-action", "pan-y");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ms = calm ? 0 : 450;
  $("zin").onclick = () => svg.transition().duration(ms / 2).call(zoom.scaleBy, 1.8);
  $("zout").onclick = () => svg.transition().duration(ms / 2).call(zoom.scaleBy, 1 / 1.8);
  $("zreset").onclick = () => svg.transition().duration(ms).call(zoom.transform, d3.zoomIdentity);

  // ---------- tooltip
  const tip = $("tip");
  function show(e, value, ...lines) {
    tip.replaceChildren();
    const b = document.createElement("b"); b.textContent = value; tip.append(b);
    for (const l of lines) { const d = document.createElement("div"); d.textContent = l; tip.append(d); }
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(e.clientX + 14, innerWidth - r.width - 8)) + "px";
    tip.style.top = (e.clientY + r.height + 24 > innerHeight ? e.clientY - r.height - 12 : e.clientY + 16) + "px";
  }
  const hide = () => { tip.hidden = true; };
  addEventListener("scroll", hide, { passive: true });

  // ---------- derived view
  let view;
  function derive() {
    const from = state.dir === "from";
    const pairs = (from ? byOrigin : byDest).get(state.c) || [];
    const list = pairs.map((p) => ({ code: from ? p[1] : p[0], t: p[2], f: p[3], v: p[2][state.y], fv: p[3][state.y] }));
    const totals = (from ? data.originTotals : data.destTotals)[state.c] || years.map(() => null);
    const females = years.map((_, i) => d3.sum(list, (d) => d.f[i]));
    const ranked = list.filter((d) => d.code !== OTHER).sort((a, b) => (b.v ?? -1) - (a.v ?? -1) || names[a.code].localeCompare(names[b.code]));
    ranked.forEach((d, i) => { d.rank = i + 1; });
    if (state.pair != null && !list.some((d) => d.code === state.pair)) state.pair = null;
    view = { from, list, ranked, other: list.find((d) => d.code === OTHER), totals, females, total: totals[state.y], byCode: new Map(list.map((d) => [d.code, d])),
      max: d3.max(ranked, (d) => d3.max(d.t)) || 1 };
    view.r = d3.scaleSqrt([0, view.max], [0, 44]);
  }
  const markKind = (code) => kind(view.from ? code : state.c);
  const pairLabel = (code) => code === OTHER ? `Origin not specified, living in ${nm(state.c)}` : view.from ? `From ${nm(state.c)}, living in ${nm(code)}` : `From ${nm(code)}, living in ${nm(state.c)}`;
  const radius = (d) => Math.max(1.6, view.r(d.v)) / Math.sqrt(k);

  function sizeMarks() {
    gBub.selectAll("circle").attr("r", radius);
    gHome.selectAll("circle").attr("r", 5 / Math.sqrt(k));
    sizeLabels();
  }
  const labelSize = () => innerWidth < 560 ? 32 : 12;
  function sizeLabels() {
    gLab.selectAll("text").style("font-size", labelSize() / k + "px").style("stroke-width", 3 / k + "px").attr("y", (d) => xy[d.code][1] + 4 / k);
  }

  function drawMap() {
    const shown = view.ranked.filter((d) => d.v > 0 && xy[d.code]);
    land.attr("class", (f) => {
      const c = +f.id;
      if (!names[c]) return "land";
      if (c === state.c) return "land home";
      const d = view.byCode.get(c);
      return "land" + (!d || d.v == null ? " none" : "");
    });
    land.on("pointermove", (e, f) => {
      const c = +f.id; if (!names[c]) return hide();
      if (c === state.c) return show(e, names[c], view.from ? "Selected origin" : "Selected destination");
      const d = view.byCode.get(c); hover(e, d || { code: c, v: null });
    }).on("pointerleave", hide).on("click", (e, f) => { if (view.byCode.has(+f.id)) pin(+f.id); });

    const home = xy[state.c];
    gArc.selectAll("path").data(home ? shown.slice(0, 12) : [], (d) => d.code).join("path").attr("class", "arc")
      .attr("stroke-width", (d) => 1 + 3 * Math.sqrt(d.v / view.max))
      .attr("d", (d) => { const [x1, y1] = home, [x2, y2] = xy[d.code]; const dx = x2 - x1, dy = y2 - y1; return `M${x1},${y1}Q${(x1 + x2) / 2 + dy * 0.12 * Math.sign(dx || 1)},${(y1 + y2) / 2 - Math.abs(dx) * 0.18} ${x2},${y2}`; });
    gBub.selectAll("circle").data(shown, (d) => d.code)
      .join((en) => en.append("circle").attr("cx", (d) => xy[d.code][0]).attr("cy", (d) => xy[d.code][1]))
      .attr("class", (d) => `bub ${markKind(d.code)}${d.code === state.pair ? " on" : ""}`)
      .on("pointermove", hover).on("pointerleave", hide).on("click", (e, d) => pin(d.code))
      .order().attr("r", radius);
    gHome.selectAll("circle").data(home ? [0] : []).join("circle").attr("class", "homedot").attr("cx", home?.[0]).attr("cy", home?.[1]).attr("r", 5 / Math.sqrt(k));

    // Label the largest few, skipping any that would collide.
    const placed = [], labels = [], size = labelSize();
    for (const d of shown.slice(0, 12)) {
      const [x, y] = xy[d.code], w = names[d.code].length * size * 0.56, box = [x - w / 2, y - size * 0.7, x + w / 2, y + size * 0.7];
      if (box[0] < 0 || box[2] > W || names[d.code].length > 24) continue;
      if (home && Math.abs(home[0] - x) < w / 2 + 8 && Math.abs(home[1] - y) < size) continue;
      if (placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      placed.push(box); labels.push(d);
      if (labels.length === (innerWidth < 560 ? 4 : 7)) break;
    }
    gLab.selectAll("text").data(labels, (d) => d.code).join("text").attr("class", "maplabel").attr("x", (d) => xy[d.code][0]).text((d) => names[d.code]);
    sizeLabels();
    drawLegend(shown);
  }
  function hover(e, d) {
    if (d.v == null) return show(e, "Not reported", pairLabel(d.code), String(years[state.y]));
    show(e, fmt(d.v), pairLabel(d.code), `${pct(d.v, view.total)} of the total in ${years[state.y]}`, `Counted by: ${basisText(view.from ? d.code : state.c)}`);
  }

  function drawLegend(shown) {
    const el = $("legend"); el.replaceChildren();
    const add = (cls, text) => { const s = document.createElement("span"), i = document.createElement("i"); i.className = "key " + cls; s.append(i, text); el.append(s); };
    const kinds = new Set(shown.map((d) => markKind(d.code)));
    if (kinds.has("birth")) add("birth", "Counted by birth");
    if (kinds.has("citizen")) add("citizen", "Counted by citizenship");
    if (kinds.has("imputed")) add("imputed", "Imputed by the UN");
    add("sq", "Not reported");
    const q = Math.max(1, view.max / 4), p = Math.pow(10, Math.floor(Math.log10(q))), nice = q / p >= 5 ? 5 * p : q / p >= 2 ? 2 * p : p;
    const scale = $("map").clientWidth / W, R = view.r(nice) * scale;
    const s = document.createElement("span");
    const g = d3.select(s).append("svg").attr("width", 2 * R + 2).attr("height", 2 * R + 2).attr("aria-hidden", "true");
    g.append("circle").attr("cx", R + 1).attr("cy", R + 1).attr("r", R);
    s.append(`${compact(nice)} people`); el.append(s);
  }

  // ---------- table
  function drawTable() {
    const q = $("find").value.trim().toLocaleLowerCase();
    let rows = view.ranked.filter((d) => !q || names[d.code].toLocaleLowerCase().includes(q));
    const n = rows.length;
    if (!state.all && !q) rows = rows.slice(0, PAGE);
    if (view.other && !q) rows = rows.concat(view.other);
    const max = d3.max(view.ranked, (d) => d.v) || 1;
    const tr = d3.select("#rows").selectAll("tr").data(rows, (d) => d.code).join((en) => {
      const t = en.append("tr");
      t.append("td").attr("class", "r");
      const c = t.append("td"); c.append("button").attr("type", "button"); c.append("div").attr("class", "track").append("i");
      t.append("td").attr("class", "n v"); t.append("td").attr("class", "n s"); t.append("td").attr("class", "n g wide"); t.append("td").attr("class", "b wide");
      return t;
    }).order().classed("on", (d) => d.code === state.pair).on("click", (e, d) => pin(d.code));
    tr.select(".r").text((d) => d.rank || "");
    tr.select("button").text((d) => names[d.code]).attr("aria-pressed", (d) => d.code === state.pair);
    tr.select("i").attr("class", (d) => markKind(d.code)).style("width", (d) => Math.min(100, 100 * (d.v || 0) / max) + "%");
    tr.select(".v").text((d) => nf(d.v));
    tr.select(".s").text((d) => pct(d.v, view.total));
    tr.select(".g").text((d) => pct(d.fv, d.v));
    tr.select(".b").text((d) => basisText(view.from ? d.code : state.c));
    $("rankTitle").textContent = view.from ? `Where people from ${nm(state.c)} live, ${years[state.y]}` : `Where migrants in ${nm(state.c)} come from, ${years[state.y]}`;
    $("nameHead").textContent = view.from ? "Destination" : "Origin";
    $("more").hidden = !!q || view.ranked.length <= PAGE;
    $("more").textContent = state.all ? `Show the top ${PAGE}` : `Show all ${view.ranked.length}`;
    $("empty").hidden = !!rows.length;
    $("empty").textContent = q && !n ? "No reported country matches that name. The UN may not publish a figure for it." : "The UN reports no figures here.";
  }

  // ---------- trend
  function drawTrend() {
    const d = state.pair != null ? view.byCode.get(state.pair) : null;
    const t = d ? d.t : view.totals, f = d ? d.f : view.females;
    $("trendTitle").textContent = d ? pairLabel(d.code) : view.from ? `Everyone from ${nm(state.c)} living abroad` : `All migrants in ${nm(state.c)}`;
    const w = 420, h = 230, m = { t: 26, r: 26, b: 26, l: 48 };
    const x = d3.scaleLinear([1990, 2024], [m.l, w - m.r]), y = d3.scaleLinear([0, d3.max(t) || 1], [h - m.b, m.t]).nice(4);
    const s = d3.select("#trend").html("").append("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("role", "img").attr("aria-label", "Line chart, 1990 to 2024. Figures are in the table below it.");
    const ticks = y.ticks(4).filter(Number.isInteger);
    for (const v of ticks) {
      s.append("line").attr("class", "grid").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(v)).attr("y2", y(v));
      s.append("text").attr("class", "tick").attr("x", m.l - 8).attr("y", y(v) + 4).attr("text-anchor", "end").text(y.domain()[1] >= 1e4 ? d3.format("~s")(v).replace("k", "K") : fmt(v));
    }
    for (const v of [1990, 2000, 2010, 2020]) s.append("text").attr("class", "tick").attr("x", x(v)).attr("y", h - 6).attr("text-anchor", "middle").text(v);
    const def = (v) => v != null;
    s.append("path").attr("class", "tarea").attr("d", d3.area().defined(def).x((v, i) => x(years[i])).y0(y(0)).y1((v) => y(v))(t));
    s.append("path").attr("class", "tline").attr("d", d3.line().defined(def).x((v, i) => x(years[i])).y((v) => y(v))(t));
    const cross = s.append("line").attr("class", "cross").attr("y1", m.t).attr("y2", h - m.b).attr("visibility", "hidden");
    if (t[state.y] != null) {
      const cx = x(years[state.y]), cy = y(t[state.y]);
      s.append("circle").attr("class", "tdot").attr("cx", cx).attr("cy", cy).attr("r", 5);
      s.append("text").attr("class", "tval").attr("x", cx).attr("y", cy - 11).attr("text-anchor", state.y > 5 ? "end" : state.y < 1 ? "start" : "middle").text(fmt(t[state.y]));
    }
    const near = (e) => d3.leastIndex(years, (a, b) => Math.abs(x(a) - d3.pointer(e, s.node())[0]) - Math.abs(x(b) - d3.pointer(e, s.node())[0]));
    s.append("rect").attr("width", w).attr("height", h).attr("fill", "transparent").style("cursor", "pointer")
      .on("pointermove", (e) => { const i = near(e); cross.attr("x1", x(years[i])).attr("x2", x(years[i])).attr("visibility", "visible"); show(e, nf(t[i]), String(years[i])); })
      .on("pointerleave", () => { cross.attr("visibility", "hidden"); hide(); })
      .on("click", (e) => { state.y = near(e); update(); });

    const sx = $("sex"); sx.replaceChildren();
    const tv = t[state.y], fv = f[state.y];
    if (tv > 0 && fv != null) {
      const bar = document.createElement("div"); bar.className = "sexbar"; bar.setAttribute("aria-hidden", "true");
      const key = document.createElement("div"); key.className = "sexkey";
      for (const [cls, label, v] of [["m", "Male", tv - fv], ["f", "Female", fv]]) {
        if (v > 0) { const i = document.createElement("div"); i.className = cls; i.style.width = 100 * v / tv + "%"; bar.append(i); }
        const sp = document.createElement("span"), sw = document.createElement("i"), b = document.createElement("b");
        sw.className = cls; b.textContent = pct(v, tv); sp.append(sw, label + " ", b); key.append(sp);
      }
      sx.append(bar, key);
    }
    d3.select("#yearRows").selectAll("tr").data(years).join("tr").each(function (yr, i) {
      d3.select(this).selectAll("td").data([yr, nf(t[i]), t[i] == null || f[i] == null ? "–" : fmt(t[i] - f[i]), t[i] == null ? "–" : nf(f[i])]).join("td").attr("class", (v, j) => j ? "n" : null).text((v) => v);
    });
    $("clear").hidden = !d;
    $("explore").hidden = !d || d.code === OTHER;
    if (d && d.code !== OTHER) $("explore").textContent = view.from ? `See all migrants in ${nm(d.code)}` : `See everyone from ${nm(d.code)}`;
  }

  // ---------- update
  function drawHeadline() {
    const top = view.ranked[0], yr = years[state.y], past = state.y < 7;
    if (view.total == null || !view.total || !top) {
      $("headline").textContent = view.from ? `No reported migrants from ${nm(state.c)}` : `No reported migrants in ${nm(state.c)}`;
      $("sub").textContent = `${yr}. The UN publishes no figure for this selection.`; return;
    }
    $("headline").textContent = view.from
      ? `${compact(view.total)} people from ${nm(state.c)} ${past ? "lived" : "live"} abroad`
      : `${compact(view.total)} migrants ${past ? "lived" : "live"} in ${nm(state.c)}`;
    const n = view.ranked.filter((d) => d.v > 0).length;
    $("sub").textContent = view.from
      ? `${yr}, across ${n} ${n === 1 ? "destination" : "destinations"} that report a figure. The largest is ${nm(top.code)}, with ${fmt(top.v)} people (${pct(top.v, view.total)}).`
      : `${yr}, from ${n} named ${n === 1 ? "origin" : "origins"}. The largest is ${nm(top.code)}, with ${fmt(top.v)} people (${pct(top.v, view.total)}). Counted by: ${basisText(state.c).toLowerCase()}.`;
  }
  function update() {
    derive();
    document.querySelector(`[name=dir][value=${state.dir}]`).checked = true;
    document.querySelector(`[name=year][value="${state.y}"]`).checked = true;
    $("country").value = state.c;
    drawHeadline(); drawMap(); drawTable(); drawTrend();
    history.replaceState(null, "", `#${state.dir}/${state.c}/${years[state.y]}${state.pair != null ? "/" + state.pair : ""}`);
  }
  function pin(code) { state.pair = state.pair === code ? null : code; update(); }
  function go(dir, c) { stop(); Object.assign(state, { dir, c, pair: null, all: false }); $("find").value = ""; update(); }

  let timer = null;
  function stop() { clearInterval(timer); timer = null; $("play").textContent = "Play years"; }
  $("play").onclick = () => {
    if (timer) return stop();
    if (state.y === 7) state.y = 0;
    update(); $("play").textContent = "Pause";
    timer = setInterval(() => { state.y++; update(); if (state.y === 7) stop(); }, 1100);
  };
  $("controls").onsubmit = (e) => e.preventDefault();
  document.querySelectorAll("[name=dir]").forEach((i) => { i.onchange = () => go(i.value, state.c); });
  document.querySelectorAll("[name=year]").forEach((i) => { i.onchange = () => { stop(); state.y = +i.value; update(); }; });
  $("country").onchange = (e) => go(state.dir, +e.target.value);
  $("find").oninput = drawTable;
  $("more").onclick = () => { state.all = !state.all; drawTable(); };
  $("clear").onclick = () => { state.pair = null; update(); };
  $("explore").onclick = () => { go(state.dir === "from" ? "in" : "from", state.pair); scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" }); };
  $("csv").onclick = () => {
    const from = view.from, rows = view.ranked.concat(view.other || []).flatMap((d) => years.map((yr, i) => {
      const o = from ? state.c : d.code, t = from ? d.code : state.c;
      return [names[o], o, names[t], t, yr, d.t[i] ?? "", d.t[i] == null || d.f[i] == null ? "" : d.t[i] - d.f[i], d.f[i] ?? "", basisText(t)];
    }));
    const csv = d3.csvFormatRows([["origin", "origin_code", "destination", "destination_code", "year", "total", "male", "female", "counted_by"], ...rows]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
    a.download = `migrants_${from ? "from" : "in"}_${names[state.c].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/_$/, "")}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  addEventListener("resize", () => { drawMap(); });
  update();
})();
