/* ============================================================
   Stocky — mini-dashboard preview renderer (landing pages)
   Uses the design-system candlestick (D3, compact "card view":
   price axis only, no grid, not interactive — per
   preview/chart-candlestick-chrome.html) plus the kit's seeded
   sparklines. Renders into any [data-candle] / [data-spark] slot.
   Requires d3 to be loaded first.
   ============================================================ */
(function () {
  "use strict";
  if (typeof d3 === "undefined") return;

  // seeded RNG — identical generator to the kit + DS previews
  function rng(seed) { let s = seed; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

  // OHLC series (matches the design-system candlestick preview generator)
  function genData(n, seed, drift) {
    const rand = rng(seed); let price = 128; const out = [];
    for (let i = 0; i < n; i++) {
      const open = price;
      const close = Math.max(6, open + (rand() - 0.46) * 6 + (drift || 0) * 0.12);
      const high = Math.max(open, close) + rand() * 3;
      const low = Math.min(open, close) - rand() * 3;
      out.push({ i, open, high, low, close }); price = close;
    }
    return out;
  }

  // Compact candlestick — "card view": price axis only, no grid, no tooltip.
  function drawCompact(svgEl) {
    const seed = +svgEl.dataset.candle || 11;
    const drift = +svgEl.dataset.drift || 0;
    const n = +svgEl.dataset.n || 26;
    const W = 300, H = 150, M = { t: 12, r: 8, b: 18, l: 30 };
    const data = genData(n, seed, drift);
    const svg = d3.select(svgEl).attr("viewBox", `0 0 ${W} ${H}`); svg.selectAll("*").remove();
    const x = d3.scaleBand().domain(data.map((d) => d.i)).range([M.l, W - M.r]).padding(0.3);
    const y = d3.scaleLinear().domain([d3.min(data, (d) => d.low), d3.max(data, (d) => d.high)]).nice()
      .range([H - M.b, M.t]);
    const bw = x.bandwidth();
    const ay = svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`)
      .call(d3.axisLeft(y).ticks(3).tickSize(0).tickFormat(d3.format("~s")));
    ay.select(".domain").remove();
    const c = svg.append("g").selectAll("g").data(data).join("g")
      .attr("class", (d) => (d.close >= d.open ? "up" : "down"));
    c.append("line").attr("x1", (d) => x(d.i) + bw / 2).attr("x2", (d) => x(d.i) + bw / 2)
      .attr("y1", (d) => y(d.high)).attr("y2", (d) => y(d.low)).attr("stroke-width", 1);
    c.append("rect").attr("x", (d) => x(d.i)).attr("y", (d) => y(Math.max(d.open, d.close)))
      .attr("width", bw).attr("height", (d) => Math.max(1.2, Math.abs(y(d.open) - y(d.close)))).attr("stroke-width", 1);
  }

  // Sparkline — same shape function as the kit watchlist
  function drawSpark(el) {
    const [seedRaw, wkRaw] = (el.dataset.spark || "11:1").split(":");
    const seed = +seedRaw, wk = +wkRaw;
    const w = +el.dataset.w || 60, h = +el.dataset.h || 22;
    const rand = rng(seed); const n = 20, pts = []; let v = 0; const d = wk / n;
    for (let i = 0; i < n; i++) { v += d + (rand() - 0.5) * 1.1; pts.push(v); }
    const mn = Math.min(...pts), mx = Math.max(...pts);
    const X = (i) => 1 + (i * (w - 2)) / (n - 1), Y = (p) => h - 2 - ((p - mn) / ((mx - mn) || 1)) * (h - 4);
    let dp = "M" + X(0).toFixed(1) + " " + Y(pts[0]).toFixed(1);
    for (let i = 1; i < n; i++) dp += " L" + X(i).toFixed(1) + " " + Y(pts[i]).toFixed(1);
    const col = el.dataset.flat === "1" ? "var(--data-flat)"
      : wk > 0.05 ? "var(--data-up)" : wk < -0.05 ? "var(--data-down)" : "var(--data-flat)";
    el.innerHTML = `<svg class="mini__spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${dp}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function renderAll() {
    document.querySelectorAll("svg[data-candle]").forEach(drawCompact);
    document.querySelectorAll("[data-spark]").forEach(drawSpark);
  }
  renderAll();
  // re-render candlesticks on theme change so axis colors refresh (colors are tokens, but ticks re-evaluate)
  window.__miniRender = renderAll;
})();
