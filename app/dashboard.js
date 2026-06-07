/* Stocky — Dashboard logic (vanilla).
   Forks the UI kit's data + chart + popovers; adds watchlist states,
   notifications + briefing pointer, toasts, confirm-remove, and the
   LOCKED AI conversation behaviour (thinking, grounded reply, feedback,
   first-use BYO-key, error frames) folded into the dock floater. */
(function () {
  "use strict";

  // ---------- Stocky CRT icon: clone into every [data-stocky] ----------
  const svgTpl = document.getElementById("stocky-tpl").content.querySelector("svg");
  document.querySelectorAll("[data-stocky]").forEach((s) => s.appendChild(svgTpl.cloneNode(true)));

  const $ = (id) => document.getElementById(id);

  // ---------- Theme (persists; dark is the app default) ----------
  const root = document.documentElement;
  root.setAttribute("data-theme", localStorage.getItem("stocky-theme") || "dark");
  $("theme").addEventListener("click", () => {
    const next = (root.getAttribute("data-theme") || "dark") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    localStorage.setItem("stocky-theme", next);
    if (selected) drawChart(selected);
  });

  // ---------- Data ----------
  const DATA = [
    { sym: "NVDA", co: "NVIDIA Corp.",   last: 1024.88, day: 8.4,  wk: 12.1, range: "982.10 – 1,031.40", seed: 11,
      alert: ["up", "▲ +5% today"], briefing: "closed up <b>+8.4%</b> on the week on stronger-than-expected data-center demand." },
    { sym: "AAPL", co: "Apple Inc.",     last: 198.42,  day: 1.2,  wk: 3.1,  range: "195.80 – 199.62", seed: 4,
      alert: ["signal", "watch 200"], briefing: "is grinding toward your <b>200.00</b> watch level; momentum is mild." },
    { sym: "TSLA", co: "Tesla Inc.",     last: 178.10,  day: -4.7, wk: -6.2, range: "176.40 – 188.05", seed: 7,
      alert: ["down", "▼ −5% day"], briefing: "broke <b>below 180.00</b> — your sell-side alert fired 26 minutes ago." },
    { sym: "MSFT", co: "Microsoft",      last: 432.55,  day: 0.4,  wk: 0.9,  range: "429.10 – 434.00", seed: 19,
      alert: null, briefing: "is flat on the week; no alerts triggered." },
    { sym: "AMD",  co: "Adv. Micro Dev.", last: 162.33, day: -0.9, wk: -1.2, range: "160.10 – 165.70", seed: 23,
      alert: ["warn", "vol spike"], briefing: "saw a <b>volume spike</b> with little price movement — worth a look." },
    { sym: "META", co: "Meta Platforms", last: 502.10,  day: 2.1,  wk: 5.3,  range: "488.00 – 504.90", seed: 31,
      alert: ["info", "earnings 06/12"], briefing: "reports <b>earnings 06/12</b>; up +5.3% into the print." },
  ];
  // catalogue for type-ahead (symbols you could add)
  const CATALOG = [
    ["GOOGL", "Alphabet Inc."], ["AMZN", "Amazon.com"], ["NFLX", "Netflix Inc."], ["AVGO", "Broadcom Inc."],
    ["JPM", "JPMorgan Chase"], ["DIS", "Walt Disney Co."], ["UBER", "Uber Technologies"], ["COIN", "Coinbase Global"],
    ["PLTR", "Palantir Tech."], ["SHOP", "Shopify Inc."], ["INTC", "Intel Corp."], ["BABA", "Alibaba Group"],
    ["CRM", "Salesforce Inc."], ["ORCL", "Oracle Corp."], ["SOFI", "SoFi Technologies"], ["RIVN", "Rivian Auto."],
  ];
  const CAP = 50;

  const fmt = (n) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dirClass = (v) => (v > 0.05 ? "up" : v < -0.05 ? "down" : "flat");
  const signPct = (v) => (v > 0 ? "+" : "") + v.toFixed(1) + "%";

  // ---------- Seeded RNG + series ----------
  function series(seed, n, drift) {
    let s = seed; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const out = []; let price = 100;
    for (let i = 0; i < n; i++) {
      const open = price;
      const close = Math.max(6, open + (r() - 0.46) * 5 + drift * 0.1);
      const high = Math.max(open, close) + r() * 2.6;
      const low = Math.min(open, close) - r() * 2.6;
      out.push({ i, open, high, low, close });
      price = close;
    }
    return out;
  }
  function sparkPath(seed, wk, w, h) {
    let s = seed; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const n = 22, pts = []; let v = 0; const d = wk / n;
    for (let i = 0; i < n; i++) { v += d + (r() - 0.5) * 1.2; pts.push(v); }
    const mn = Math.min(...pts), mx = Math.max(...pts);
    const X = (i) => 1 + (i * (w - 2)) / (n - 1), Y = (p) => h - 2 - ((p - mn) / ((mx - mn) || 1)) * (h - 4);
    let dp = "M" + X(0) + " " + Y(pts[0]);
    for (let i = 1; i < n; i++) dp += " L" + X(i) + " " + Y(pts[i]);
    const col = wk > 0.05 ? "var(--data-up)" : wk < -0.05 ? "var(--data-down)" : "var(--data-flat)";
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none"><path d="${dp}" fill="none" stroke="${col}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
  }

  // ================= WATCHLIST + STATES =================
  const rowsEl = $("rows"), cardsEl = $("wlCards");
  const STATE = { loading: $("wlLoading"), empty: $("wlEmpty"), error: $("wlError"), table: $("wlTable") };

  function setState(name) {
    // name: 'data' | 'loading' | 'empty' | 'error'
    STATE.table.style.display = name === "data" ? "" : "none";
    cardsEl.style.display = name === "data" ? "" : "none"; // "" → CSS (cards on phones only)
    STATE.loading.style.display = name === "loading" ? "" : "none";
    STATE.empty.style.display = name === "empty" ? "" : "none";
    STATE.error.style.display = name === "error" ? "" : "none";
    if (name !== "data") { const nm = document.getElementById("wlNoMatch"); if (nm) nm.style.display = "none"; }
    $("wlFilterWrap").style.display = (name === "error" || name === "empty") ? "none" : "";
  }

  function renderRows() {
    rowsEl.innerHTML = DATA.map((d, i) => {
      const dc = dirClass(d.day);
      const alert = d.alert ? `<span class="badge badge--${d.alert[0]}">${d.alert[1]}</span>`
                            : `<span style="color:var(--text-muted)">—</span>`;
      return `<tr class="wl-row" data-i="${i}">
        <td><span class="sym">${d.sym}</span><span class="co">${d.co}</span></td>
        <td class="num">${fmt(d.last)}</td>
        <td class="num"><span class="wl-day ${dc}">${signPct(d.day)}</span></td>
        <td>${sparkPath(d.seed, d.wk, 96, 28)}</td>
        <td>${alert}</td>
        <td class="wl-actions-cell"><span class="wl-actions"><button class="row-x" data-x="${i}" aria-label="Remove ${d.sym}" title="Remove"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></span></td>
      </tr>`;
    }).join("");
    rowsEl.querySelectorAll("tr.wl-row").forEach((tr) =>
      tr.addEventListener("click", (e) => { if (e.target.closest(".row-x")) return; selectSymbol(+tr.dataset.i); if (isMobile()) openDetailSheet(); else if (view === "list") setView("split"); }));
    rowsEl.querySelectorAll(".row-x").forEach((b) =>
      b.addEventListener("click", (e) => { e.stopPropagation(); askRemove(+b.dataset.x); }));
    // phones: mirror each row as a Robinhood-style card (tap → detail sheet)
    cardsEl.innerHTML = DATA.map((d, i) => {
      const dc = dirClass(d.day);
      const alert = d.alert ? `<span class="badge badge--${d.alert[0]}">${d.alert[1]}</span>` : "";
      return `<button class="wl-card" data-i="${i}" type="button">
        <span class="wl-card__main">
          <span class="wl-card__sym">${d.sym}</span>
          <span class="wl-card__co">${d.co}</span>
          ${alert}
        </span>
        <span class="wl-card__spark">${sparkPath(d.seed, d.wk, 62, 30)}</span>
        <span class="wl-card__nums">
          <span class="wl-card__last">${fmt(d.last)}</span>
          <span class="wl-card__day ${dc}">${(d.day >= 0 ? "\u25B2 " : "\u25BC ") + signPct(d.day)}</span>
        </span>
      </button>`;
    }).join("");
    cardsEl.querySelectorAll(".wl-card").forEach((c) =>
      c.addEventListener("click", () => { selectSymbol(+c.dataset.i); openDetailSheet(); }));
    syncCounts();
  }

  function syncCounts() {
    const n = DATA.length;
    const label = n + " symbol" + (n === 1 ? "" : "s");
    $("wlCount").textContent = label;
    $("headCount").textContent = label;
    const cap = $("wlCap");
    cap.innerHTML = `<b>${n}</b> / ${CAP}`;
    const full = n >= CAP;
    cap.classList.toggle("is-cap", full);
    $("capNotice").style.display = full ? "" : "none";
  }

  // skeleton loading rows
  function renderSkeletons(n) {
    $("skelRows").innerHTML = Array.from({ length: n }).map(() =>
      `<tr class="skel-row">
        <td><span class="skel skel--line" style="width:54px;margin-bottom:5px"></span><span class="skel skel--text" style="width:96px"></span></td>
        <td class="num"><span class="skel skel--line" style="width:62px;margin-left:auto"></span></td>
        <td class="num"><span class="skel skel--line" style="width:42px;margin-left:auto"></span></td>
        <td><span class="skel skel--line" style="width:90px;height:22px"></span></td>
        <td><span class="skel skel--line" style="width:70px;height:20px"></span></td>
        <td></td>
      </tr>`).join("");
  }

  // ================= DETAIL =================
  let selected = null, selectedIdx = -1;
  const RANGES = { "1D": 26, "1W": 34, "1M": 44 };
  let curRange = "1W";

  function selectSymbol(i) {
    if (!DATA[i]) { selected = null; selectedIdx = -1; return; }
    selected = DATA[i]; selectedIdx = i;
    rowsEl.querySelectorAll("tr.wl-row").forEach((tr) => tr.classList.toggle("is-selected", +tr.dataset.i === i));
    const d = selected, dc = dirClass(d.day);
    const href = "stocks/" + d.sym + ".html";
    $("d-sym").textContent = d.sym; $("d-sym").href = href;
    $("d-open").href = href;
    $("d-co").textContent = d.co;
    $("d-last").textContent = fmt(d.last);
    const delta = $("d-delta");
    delta.className = "detail__delta " + dc;
    delta.textContent = (d.day >= 0 ? "▲ " : "▼ ") + signPct(d.day);
    $("d-range").textContent = d.range;
    const wk = $("d-week"); wk.textContent = signPct(d.wk); wk.className = "ministat__v " + dc;
    $("d-alertcount").textContent = d.alert ? "1 active" : "None";
    $("d-alerts").innerHTML = d.alert
      ? `<div class="alertrow"><span class="alertrow__txt">Price alert · <b>${d.sym}</b></span><span class="badge badge--${d.alert[0]}">${d.alert[1]}</span></div>
         <div class="alertrow"><span class="alertrow__txt">Notify on ±5% day move</span><label class="switch"><input type="checkbox" checked><span class="switch__ui"></span></label></div>
         <div class="alertrow"><span class="alertrow__txt">Configure alerts for <b>${d.sym}</b></span><button class="btn btn--secondary" data-alert-open="${d.sym}">Set alert</button></div>`
      : `<div class="alertrow"><span class="alertrow__txt">No alerts set for <b>${d.sym}</b></span><button class="btn btn--secondary" data-alert-open="${d.sym}">Add alert</button></div>`;
    $("d-brief").innerHTML = `<b>${d.sym}</b> ${d.briefing}`;
    syncDetailNav();
    placeAllTips();
    drawChart(d);
  }

  // ----- detail toolbar: position + prev/next + expand + remove -----
  function syncDetailNav() {
    const n = DATA.length;
    $("d-pos").textContent = n ? (selectedIdx + 1) + " / " + n : "0 / 0";
    $("d-prev").disabled = n <= 1;
    $("d-next").disabled = n <= 1;
    $("d-remove").disabled = selectedIdx < 0;
  }
  function cycle(step) {
    if (!DATA.length) return;
    const next = (selectedIdx + step + DATA.length) % DATA.length;
    selectSymbol(next);
  }
  $("d-prev").addEventListener("click", () => cycle(-1));
  $("d-next").addEventListener("click", () => cycle(1));
  $("d-remove").addEventListener("click", () => { if (selectedIdx >= 0) askRemove(selectedIdx); });

  // ----- view modes: split | list | detail -----
  let view = "split";
  const layoutEl = document.querySelector(".layout");
  // motion tokens pulled from the design system (slowest duration + brand easing)
  const _cs = getComputedStyle(document.documentElement);
  const DUR_SLOW = parseFloat(_cs.getPropertyValue("--dur-slow")) || 360;
  const EASE_OUT = (_cs.getPropertyValue("--ease-out") || "cubic-bezier(0.22, 1, 0.36, 1)").trim();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function animateView() {
    if (reduceMotion) return;
    // brand rule: fades, not slides — cross-fade the panes now in view
    [...layoutEl.querySelectorAll(".surface")]
      .filter((s) => getComputedStyle(s).display !== "none")
      .forEach((s) => s.animate(
        [{ opacity: 0.2, transform: "scale(0.992)" }, { opacity: 1, transform: "none" }],
        { duration: DUR_SLOW, easing: EASE_OUT }));
  }
  function setView(mode) {
    if (mode === view) return;
    view = mode;
    layoutEl.classList.toggle("view-list", mode === "list");
    layoutEl.classList.toggle("view-detail", mode === "detail");
    $("wlExpand").title = mode === "list" ? "Back to split view" : "Expand list";
    $("d-expand").title = mode === "detail" ? "Back to split view" : "Expand detail";
    if (mode !== "detail" && jMenu) { jMenu.classList.remove("open"); jInput.value = ""; }
    animateView();
  }
  $("wlExpand").addEventListener("click", () => setView(view === "list" ? "split" : "list"));
  $("d-expand").addEventListener("click", () => setView(view === "detail" ? "split" : "detail"));

  // ----- detail quick-jump filter (only used in maximized detail view) -----
  const jInput = $("d-jump-input"), jMenu = $("d-jump-menu");
  let jActive = -1, jMatches = [];
  function renderJump() {
    const q = (jInput.value || "").trim().toUpperCase();
    jMatches = DATA.map((d, i) => ({ d, i }))
      .filter(({ d }) => !q || d.sym.includes(q) || d.co.toUpperCase().includes(q));
    if (!jMatches.length) { jMenu.innerHTML = `<div class="djump-empty">No match on your watchlist.</div>`; jMenu.classList.add("open"); return; }
    jMenu.innerHTML = jMatches.map(({ d, i }, k) => {
      const dc = dirClass(d.day);
      return `<button class="djump-row${k === jActive ? " is-active" : ""}${i === selectedIdx ? " is-current" : ""}" data-i="${i}">
        <span class="djump-row__sym">${d.sym}</span>
        <span class="djump-row__co">${d.co}</span>
        <span class="djump-row__day ${dc}">${signPct(d.day)}</span>
      </button>`;
    }).join("");
    jMenu.querySelectorAll(".djump-row").forEach((r) => r.addEventListener("click", () => jumpTo(+r.dataset.i)));
    jMenu.classList.add("open");
  }
  function jumpTo(i) {
    selectSymbol(i);
    jInput.value = ""; jActive = -1; jMenu.classList.remove("open"); jInput.blur();
  }
  jInput.addEventListener("focus", () => { jActive = -1; renderJump(); });
  jInput.addEventListener("input", () => { jActive = -1; renderJump(); });
  jInput.addEventListener("keydown", (e) => {
    if (!jMenu.classList.contains("open")) return;
    if (e.key === "ArrowDown") { e.preventDefault(); jActive = Math.min(jActive + 1, jMatches.length - 1); renderJump(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); jActive = Math.max(jActive - 1, 0); renderJump(); }
    else if (e.key === "Enter") { e.preventDefault(); const pick = jMatches[jActive < 0 ? 0 : jActive]; if (pick) jumpTo(pick.i); }
    else if (e.key === "Escape") { jMenu.classList.remove("open"); jInput.blur(); }
  });
  document.addEventListener("click", (e) => { if (!e.target.closest("#d-jump")) jMenu.classList.remove("open"); });

  // ---------- D3 candlestick (interactive crosshair + OHLC) ----------
  function drawChart(d, svgId, tipId, rangeKey) {
    svgId = svgId || "chart"; tipId = tipId || "charttip";
    const rk = rangeKey || curRange;
    const n = RANGES[rk];
    const data = series(d.seed, n, d.day);
    const wrap = $(svgId);
    const W = 520, H = 240, M = { t: 14, r: 12, b: 22, l: 38 };
    const svg = d3.select(wrap).attr("viewBox", `0 0 ${W} ${H}`); svg.selectAll("*").remove();
    const x = d3.scaleBand().domain(data.map((q) => q.i)).range([M.l, W - M.r]).padding(0.3);
    const y = d3.scaleLinear().domain([d3.min(data, (q) => q.low), d3.max(data, (q) => q.high)]).nice().range([H - M.b, M.t]);
    const bw = x.bandwidth();
    svg.append("g").selectAll("line").data(y.ticks(4)).join("line").attr("class", "gridline")
      .attr("x1", M.l).attr("x2", W - M.r).attr("y1", y).attr("y2", y);
    const ay = svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`)
      .call(d3.axisLeft(y).ticks(4).tickSize(0).tickFormat(d3.format("~s"))); ay.select(".domain").remove();
    const ax = svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.b})`)
      .call(d3.axisBottom(x).tickValues(x.domain().filter((q, i) => i % Math.ceil(n / 5) === 0)).tickSize(0).tickFormat((i) => "d" + i));
    ax.select(".domain").remove();
    const c = svg.append("g").selectAll("g").data(data).join("g").attr("class", (q) => (q.close >= q.open ? "up" : "down"));
    c.append("line").attr("x1", (q) => x(q.i) + bw / 2).attr("x2", (q) => x(q.i) + bw / 2)
      .attr("y1", (q) => y(q.high)).attr("y2", (q) => y(q.low)).attr("stroke-width", 1);
    c.append("rect").attr("x", (q) => x(q.i)).attr("y", (q) => y(Math.max(q.open, q.close))).attr("width", bw)
      .attr("height", (q) => Math.max(1.2, Math.abs(y(q.open) - y(q.close)))).attr("stroke-width", 1);
    const ch = svg.append("g").attr("class", "crosshair").style("opacity", 0);
    const vline = ch.append("line").attr("y1", M.t).attr("y2", H - M.b);
    const hline = ch.append("line").attr("x1", M.l).attr("x2", W - M.r);
    const dot = ch.append("circle").attr("r", 3.5);
    const tip = $(tipId);
    function move(ev) {
      const [mx] = d3.pointer(ev, svg.node());
      let idx = Math.round((mx - M.l - bw / 2) / x.step()); idx = Math.max(0, Math.min(n - 1, idx));
      const q = data[idx], cx = x(q.i) + bw / 2, cy = y(q.close);
      ch.style("opacity", 1); vline.attr("x1", cx).attr("x2", cx); hline.attr("y1", cy).attr("y2", cy);
      dot.attr("cx", cx).attr("cy", cy);
      const chg = q.close - q.open, up = chg >= 0;
      tip.style.opacity = 1;
      tip.innerHTML = `<div class="d">${rk} · bar ${idx + 1}</div>` +
        `<div class="r"><span>O</span><b>${fmt(q.open)}</b></div><div class="r"><span>H</span><b>${fmt(q.high)}</b></div>` +
        `<div class="r"><span>L</span><b>${fmt(q.low)}</b></div><div class="r"><span>C</span><b>${fmt(q.close)}</b></div>` +
        `<div class="r" style="margin-top:4px;color:${up ? "var(--data-up)" : "var(--data-down)"}"><span>Δ</span><b style="color:inherit">${up ? "+" : ""}${fmt(chg)}</b></div>`;
      const rect = svg.node().getBoundingClientRect(), scale = rect.width / W;
      let px = cx * scale + 14; if (px > rect.width - 132) px = cx * scale - 134;
      tip.style.left = px + "px"; tip.style.top = Math.max(4, cy * scale - 10) + "px";
    }
    svg.append("rect").attr("x", M.l).attr("y", M.t).attr("width", W - M.r - M.l).attr("height", H - M.b - M.t)
      .attr("fill", "transparent").style("cursor", "crosshair")
      .on("mousemove", move)
      .on("mouseleave", function () { ch.style("opacity", 0); tip.style.opacity = 0; })
      // touch: tap/drag inspects (preventDefault stops the page from scrolling
      // while you're on the chart); leaving the chart + scrolling dismisses it
      // via the global handler below.
      .on("touchstart touchmove", function (ev) { const t = ev.touches && ev.touches[0]; if (!t) return; ev.preventDefault(); move(t); });
  }

  document.querySelectorAll("#range-seg button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#range-seg button").forEach((x) => x.setAttribute("aria-pressed", "false"));
    b.setAttribute("aria-pressed", "true"); curRange = b.textContent.trim();
    if (selected) drawChart(selected);
  }));

  // ================= TICKER SYNTHESIS (deterministic quick stats) =================
  function synth(sym, co) {
    const on = DATA.find((d) => d.sym === sym);
    if (on) return on;
    const seed = 3 + (sym.charCodeAt(0) + sym.length * 7) % 40;
    const day = +(((seed % 9) - 4) + 0.3).toFixed(1);
    const wk = +(((seed % 13) - 6) + 0.5).toFixed(1);
    const last = +(60 + (seed * 9.37) % 480).toFixed(2);
    return { sym, co, last, day, wk, range: fmt(last * 0.985) + " – " + fmt(last * 1.012), seed,
      alert: null, briefing: "isn’t on your watchlist yet — quick stats are live, but there’s no alert history. Add it to start tracking." };
  }
  const isOnList = (sym) => DATA.some((d) => d.sym === sym);

  function searchAll(q) {
    q = q.trim().toUpperCase(); if (!q) return [];
    const seen = new Set(), out = [];
    DATA.forEach((d) => { if (d.sym.includes(q) || d.co.toUpperCase().includes(q)) { out.push({ sym: d.sym, co: d.co, on: true }); seen.add(d.sym); } });
    CATALOG.forEach(([s, n]) => { if (!seen.has(s) && (s.includes(q) || n.toUpperCase().includes(q))) out.push({ sym: s, co: n, on: false }); });
    return out.slice(0, 8);
  }
  const POPULAR = ["GOOGL", "AMZN", "NFLX", "AVGO", "PLTR", "JPM"];

  const ICON_CHECK = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
  const ICON_PLUS = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>`;

  function resultRow(it, withAdd) {
    const d = synth(it.sym, it.co), dc = dirClass(d.day);
    const action = it.on
      ? `<span class="sresult__have" title="On your watchlist">${ICON_CHECK}</span>`
      : (withAdd ? `<button class="sresult__quickadd" data-add="${it.sym}" data-co="${it.co}" aria-label="Add ${it.sym} to watchlist" title="Add to watchlist">${ICON_PLUS}</button>`
                 : `<span class="sresult__have"></span>`);
    return `<div class="sresult" role="button" tabindex="0" data-open="${it.sym}" data-co="${it.co}">
      <span class="sresult__id"><span class="sresult__sym">${it.sym}</span><span class="sresult__co">${d.co}</span></span>
      <span class="sresult__last">${fmt(d.last)}</span>
      <span class="sresult__day ${dc}">${signPct(d.day)}</span>
      ${action}
    </div>`;
  }
  function wireResults(container, withAdd) {
    container.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation(); addSymbol(b.dataset.add, b.dataset.co); closeAll();
    }));
    container.querySelectorAll("[data-open]").forEach((r) => {
      const go = () => openDetailModal(r.dataset.open, r.dataset.co);
      r.addEventListener("click", go);
      r.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }

  // ================= GLOBAL SEARCH (dock magnifier) =================
  const searchInput = $("searchInput"), searchResults = $("searchResults");
  function renderSearch() {
    const q = searchInput.value.trim();
    if (!q) { searchResults.innerHTML = `<div class="sresult-empty">Start typing to search any ticker by symbol or company name.</div>`; return; }
    const items = searchAll(q);
    if (!items.length) { searchResults.innerHTML = `<div class="sresult-empty">No tickers match “${q}”.</div>`; return; }
    searchResults.innerHTML = items.map((it) => resultRow(it, false)).join("");
    wireResults(searchResults, false);
  }
  searchInput.addEventListener("input", renderSearch);

  // ================= QUICK-ADD (dock +) =================
  const dockAddInput = $("dockAddInput"), dockAddList = $("dockAddList");
  function renderDockAdd() {
    const q = dockAddInput.value;
    const hint = $("dockAddHint");
    const idle = !q.trim();
    if (hint) { hint.textContent = "Suggested symbols based on your watchlist"; hint.style.display = idle ? "" : "none"; }
    const items = idle ? POPULAR.map((s) => { const e = CATALOG.find(([x]) => x === s); return { sym: s, co: e ? e[1] : s, on: isOnList(s) }; }) : searchAll(q);
    if (!items.length) { dockAddList.innerHTML = `<div class="sresult-empty">No tickers match “${q.trim()}”.</div>`; return; }
    dockAddList.innerHTML = items.map((it) => resultRow(it, true)).join("");
    wireResults(dockAddList, true);
  }
  dockAddInput.addEventListener("input", renderDockAdd);

  function addSymbol(sym, co) {
    if (isOnList(sym) || DATA.length >= CAP) return;
    const entry = CATALOG.find(([s]) => s === sym);
    const name = co || (entry ? entry[1] : sym);
    const d = synth(sym, name);
    DATA.push({ sym: d.sym, co: d.co, last: d.last, day: d.day, wk: d.wk, range: d.range, seed: d.seed,
      alert: null, briefing: "was just added; no alert history yet." });
    setState("data"); applyFilter(); selectSymbol(DATA.findIndex((x) => x.sym === sym));
    toast("success", sym + " added", "Now tracking " + name + " on your watchlist.");
  }

  // ================= TICKER DETAIL MODAL (preview from search / add) =================
  const tdetailModal = $("tdetailModal");
  let tdSym = null, tdCo = null;
  function openDetailModal(sym, co) {
    const d = synth(sym, co); tdSym = sym; tdCo = d.co;
    const dc = dirClass(d.day), href = "stocks/" + d.sym + ".html", on = isOnList(sym);
    $("tdTitle").textContent = d.sym;
    $("tdSub").textContent = d.co;
    $("td-sym").textContent = d.sym; $("td-sym").href = href;
    $("td-co").textContent = d.co;
    $("td-last").textContent = fmt(d.last);
    const dl = $("td-delta"); dl.className = "detail__delta " + dc; dl.textContent = (d.day >= 0 ? "▲ " : "▼ ") + signPct(d.day);
    $("td-range").textContent = d.range;
    const wk = $("td-week"); wk.textContent = signPct(d.wk); wk.className = "ministat__v " + dc;
    $("td-on").textContent = on ? "Yes" : "No";
    $("td-brief").innerHTML = `<b>${d.sym}</b> ${d.briefing}`;
    $("td-open").href = href;
    const addBtn = $("td-add");
    addBtn.disabled = on || DATA.length >= CAP;
    addBtn.textContent = on ? "Already on your watchlist" : (DATA.length >= CAP ? "Watchlist full" : "Add to watchlist");
    closeAll();
    tdetailModal.classList.add("open"); syncOverlays();
    drawChart(d, "td-chart", "td-charttip", "1W");
    placeAllTips();
  }
  function closeTdetail() { tdetailModal.classList.remove("open"); tdSym = null; syncOverlays(); }
  $("td-add").addEventListener("click", () => { if (tdSym && !isOnList(tdSym)) { addSymbol(tdSym, tdCo); } closeTdetail(); });
  document.querySelectorAll("[data-close-tdetail]").forEach((b) => b.addEventListener("click", closeTdetail));
  tdetailModal.addEventListener("click", (e) => { if (e.target === tdetailModal) closeTdetail(); });

  // ================= FILTER (watchlist) =================
  const filterInput = $("filterInput"), filterClear = $("filterClear");
  function applyFilter() {
    renderRows();
    const q = filterInput.value.trim().toUpperCase();
    filterClear.classList.toggle("show", !!q);
    if (!q) { $("wlNoMatch").style.display = "none"; STATE.table.style.display = ""; cardsEl.style.display = ""; return; }
    let shown = 0;
    rowsEl.querySelectorAll("tr.wl-row").forEach((tr) => {
      const d = DATA[+tr.dataset.i];
      const hit = d.sym.includes(q) || d.co.toUpperCase().includes(q);
      tr.style.display = hit ? "" : "none"; if (hit) shown++;
    });
    cardsEl.querySelectorAll(".wl-card").forEach((c) => {
      const d = DATA[+c.dataset.i];
      const hit = d.sym.includes(q) || d.co.toUpperCase().includes(q);
      c.style.display = hit ? "" : "none";
    });
    const none = shown === 0;
    $("wlNoMatch").style.display = none ? "" : "none";
    $("nmQuery").textContent = filterInput.value.trim();
    STATE.table.style.display = none ? "none" : "";
    cardsEl.style.display = none ? "none" : "";
  }
  filterInput.addEventListener("input", applyFilter);
  filterInput.addEventListener("keydown", (e) => { if (e.key === "Escape") { filterInput.value = ""; applyFilter(); } });
  filterClear.addEventListener("click", () => { filterInput.value = ""; applyFilter(); filterInput.focus(); });

  // empty-state + error-retry buttons
  $("emptyAddBtn").addEventListener("click", () => { openPop("dockAdd"); });
  $("errorRetryBtn").addEventListener("click", () => loadWatchlist());

  // ================= REMOVE (confirm modal) =================
  let pendingRemove = -1;
  const confirmModal = $("confirmModal");
  function askRemove(i) {
    pendingRemove = i; $("cfSym").textContent = DATA[i].sym; confirmModal.classList.add("open"); syncOverlays();
  }
  function closeConfirm() { confirmModal.classList.remove("open"); pendingRemove = -1; syncOverlays(); }
  $("cfConfirm").addEventListener("click", () => {
    if (pendingRemove < 0) return;
    const removeAt = pendingRemove;
    const removed = DATA.splice(removeAt, 1)[0];
    closeConfirm();
    if (!DATA.length) { renderRows(); setState("empty"); selected = null; selectedIdx = -1; setView("split"); syncDetailNav(); closeDetailSheet(); }
    else { applyFilter(); selectSymbol(Math.min(removeAt, DATA.length - 1)); }
    toast("info", removed.sym + " removed", "No longer tracking " + removed.co + ".");
  });
  document.querySelectorAll("[data-close-confirm]").forEach((b) => b.addEventListener("click", closeConfirm));
  confirmModal.addEventListener("click", (e) => { if (e.target === confirmModal) closeConfirm(); });

  // ================= NOTIFICATIONS =================
  const NOTIFS = [
    { kind: "up", unread: true, html: "<b>NVDA</b> crossed <span class='notif__num'>+5%</span> today.", time: "2 min ago", sym: "NVDA" },
    { kind: "down", unread: true, html: "<b>TSLA</b> below <span class='notif__num'>180.00</span>.", time: "26 min ago", sym: "TSLA" },
    { kind: "brief", unread: true, html: "<b>Morning briefing</b> ready — your watchlist is up 1.8% pre-open.", time: "1 hr ago", brief: true },
  ];
  const markSvg = {
    up: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>`,
    down: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7 17 17"/><path d="M17 7v10H7"/></svg>`,
    brief: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>`,
  };
  function renderNotifs() {
    const list = $("notifList");
    list.innerHTML = NOTIFS.map((nt, i) => {
      const markCls = nt.brief ? "notif__mark--brief" : "notif__mark--" + nt.kind;
      const itemCls = "notif__item" + (nt.unread ? " notif__item--unread" : "") + (nt.brief ? " notif__item--brief" : "");
      return `<div class="${itemCls}" data-n="${i}"><span class="notif__mark ${markCls}">${markSvg[nt.kind] || markSvg.brief}</span><div><div class="notif__txt">${nt.html}</div><span class="notif__time">${nt.time}</span></div></div>`;
    }).join("");
    list.querySelectorAll(".notif__item").forEach((el) => el.addEventListener("click", () => {
      const nt = NOTIFS[+el.dataset.n]; nt.unread = false; syncBell();
      closeAll();
      if (nt.brief) { $("briefing").scrollIntoView ? null : null; $("main").scrollTo({ top: 0, behavior: "smooth" }); pulse($("briefing")); }
      else if (nt.sym) { const idx = DATA.findIndex((d) => d.sym === nt.sym); if (idx >= 0) { selectSymbol(idx); pulseRow(idx); } }
      renderNotifs();
    }));
  }
  function syncBell() {
    const unread = NOTIFS.filter((n) => n.unread).length;
    const badge = $("bellCount");
    badge.textContent = unread; badge.style.display = unread ? "" : "none";
  }
  $("markAllRead").addEventListener("click", (e) => { e.stopPropagation(); NOTIFS.forEach((n) => (n.unread = false)); syncBell(); renderNotifs(); });
  function pulse(el) { if (!el) return; el.animate([{ boxShadow: "0 0 0 0 var(--signal-bg)" }, { boxShadow: "0 0 0 6px var(--signal-bg)" }, { boxShadow: "0 0 0 0 var(--signal-bg)" }], { duration: 900, easing: "ease-out" }); }
  function pulseRow(i) { const tr = rowsEl.querySelector(`tr[data-i="${i}"]`); if (tr) pulse(tr); }

  // ================= TOASTS =================
  const toastStack = $("toastStack");
  // canonical DS .toast component — semantic by left-accent + matching icon.
  const TOAST_ICON = {
    success: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21.8 10A10 10 0 1 1 17 3.3"/><path d="m9 11 3 3L22 4"/></svg>`,
    info: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
    warning: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
    error: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>`,
  };
  // accept either semantic names or the legacy up/down aliases
  const TOAST_ALIAS = { up: "success", success: "success", down: "error", error: "error", info: "info", warn: "warning", warning: "warning" };
  function toast(kind, title, msg) {
    const k = TOAST_ALIAS[kind] || "info";
    const el = document.createElement("div");
    el.className = "toast toast--" + k;
    el.setAttribute("role", k === "error" ? "alert" : "status");
    el.innerHTML = `<span class="toast__icon">${TOAST_ICON[k]}</span>
      <div class="toast__body"><p class="toast__title">${title}</p><p class="toast__msg">${msg}</p></div>
      <button class="toast__x" aria-label="Dismiss"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>`;
    const close = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 280); };
    el.querySelector(".toast__x").addEventListener("click", close);
    toastStack.appendChild(el);
    setTimeout(close, 5200);
  }

  // ================= GROUNDING TOOLTIPS (portaled positioner) =================
  // The dock popover + modals use transform, which makes position:fixed resolve
  // against THAT element, not the viewport — so the bubble lands off-screen.
  // Fix: portal the .gtip to <body> (no transform on the chain) while shown,
  // pin it with position:fixed, flip above/below + clamp to viewport, then
  // return it to its .gwrap on leave so the source markup stays intact.
  function bindTip(w) {
    if (w.__bound) return; w.__bound = true;
    const tip = w.querySelector(".gtip"); if (!tip) return;
    let home = null, sib = null;
    function place() {
      if (tip.parentNode !== document.body) {
        home = tip.parentNode; sib = tip.nextSibling;
        document.body.appendChild(tip);
      }
      tip.style.position = "fixed"; tip.style.transform = "none"; tip.style.zIndex = "120";
      tip.style.opacity = "0"; tip.style.left = "0px"; tip.style.top = "0px";
      const tr = w.getBoundingClientRect(), r = tip.getBoundingClientRect();
      const gap = 8, vw = window.innerWidth, vh = window.innerHeight;
      let left = tr.left + tr.width / 2 - r.width / 2;
      left = Math.max(8, Math.min(left, vw - r.width - 8));
      let top = tr.top - r.height - gap;
      if (top < 8) top = Math.min(tr.bottom + gap, vh - r.height - 8);
      tip.style.left = left + "px"; tip.style.top = top + "px"; tip.style.opacity = "1";
    }
    function hide() {
      tip.style.opacity = "0";
      if (home) { home.insertBefore(tip, sib); home = null;
        tip.style.position = ""; tip.style.transform = ""; tip.style.left = ""; tip.style.top = ""; tip.style.zIndex = ""; }
    }
    w.addEventListener("mouseenter", place);
    w.addEventListener("mouseleave", hide);
    w.addEventListener("focusin", place);
    w.addEventListener("focusout", hide);
  }
  function placeAllTips() { document.querySelectorAll(".gwrap").forEach(bindTip); }

  // ================= AI CHAT (locked surface) =================
  const chatBody = $("chatBody"), chatInput = $("chatInput"), chatSend = $("chatSend");
  const chatComposer = $("chatComposer"), chatKeyPrompt = $("chatKeyPrompt"), chatErrors = $("chatErrors");
  const HAS_KEY = () => localStorage.getItem("stocky-key") !== null;
  // default: a local demo key is present so the working surface is the hero.
  if (localStorage.getItem("stocky-key") === null && localStorage.getItem("stocky-key-cleared") === null) {
    localStorage.setItem("stocky-key", "demo-local");
  }
  function syncKeyState() {
    const ok = HAS_KEY();
    chatComposer.style.display = ok ? "" : "none";
    chatKeyPrompt.style.display = ok ? "none" : "";
  }

  const ERR_FRAMES = {
    rate: { cls: "callout--warn", icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>`,
      title: "Rate-limited", msg: "It seems your model provider is throttling requests. Try again in a bit." },
    key: { cls: "callout--error", icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>`,
      title: "That key didn't work", msg: "Check your API key in Settings and try again." },
    down: { cls: "callout--error", icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4"/><path d="m16.2 7.8 2.9-2.9"/><path d="M18 12h4"/><path d="m16.2 16.2 2.9 2.9"/><path d="M12 18v4"/><path d="m4.9 19.1 2.9-2.9"/><path d="M2 12h4"/><path d="m4.9 4.9 2.9 2.9"/></svg>`,
      title: "Provider down", msg: "Your model provider isn't responding. Try again later." },
  };
  function showError(kind, retryFn) {
    const f = ERR_FRAMES[kind];
    chatErrors.innerHTML = `<div class="callout ${f.cls}" role="alert">
      <span class="callout__icon">${f.icon}</span>
      <div class="callout__body"><p class="callout__title">${f.title}</p><p class="callout__msg">${f.msg}</p></div>
      <button class="callout__dismiss" id="errRetry" type="button">Try again</button>
    </div>`;
    $("errRetry").addEventListener("click", () => { chatErrors.innerHTML = ""; if (retryFn) retryFn(); });
  }

  // canned grounded answers keyed by ticker mention
  function answerFor(msg) {
    const m = msg.toUpperCase();
    const hit = DATA.find((d) => m.includes(d.sym) || m.includes(d.co.toUpperCase().split(" ")[0]));
    if (/\b(BUY|SELL|SHOULD I|WORTH|INVEST)\b/.test(m)) {
      return `<p>I can't tell you whether to buy or sell — Stocky isn't financial advice. I can show you the data, though: ${hit ? "<b>" + hit.sym + "</b> is " + (hit.day >= 0 ? "up" : "down") + " <span class='" + (hit.day >= 0 ? "n-up" : "n-down") + "'>" + signPct(hit.day) + "</span> today." : "ask me about any ticker on your watchlist."}</p>`;
    }
    if (hit) {
      const dc = hit.day >= 0 ? "n-up" : "n-down";
      return `<p><b style="color:var(--text-primary)">${hit.sym}</b> is at <span class="${dc}">${fmt(hit.last)}</span>, ${hit.day >= 0 ? "up" : "down"} <span class="${dc}">${signPct(hit.day)}</span> today and <span class="${dc}">${signPct(hit.wk)}</span> on the week <span class="gwrap" tabindex="0"><span class="ground-wave ground-wave--source" style="font-family:var(--font-ui);font-size:11px">[source]</span><span class="gtip gtip--cited gtip--below gtip--alignL"><span class="gtip__k">Source</span>Live last-sale quote from the market data feed. <span class="gtip__src">Nasdaq · 30 May 3:42pm ET</span></span></span>. ${hit.alert ? "Your alert: " + hit.alert[1].replace(/[▲▼]\s*/, "") + "." : "No alerts set."}</p>`;
    }
    return `<p>I track your watchlist of ${DATA.length} symbols. Ask me about any of them — say <b style="color:var(--text-primary)">${DATA[0] ? DATA[0].sym : "NVDA"}</b> — or about an alert or your morning briefing.</p>`;
  }

  let sendTimes = [];
  function chatSubmit() {
    const msg = chatInput.value.trim();
    if (!msg) return;
    if (!HAS_KEY()) { syncKeyState(); return; }
    // append user turn
    appendTurn("you", null, msg);
    chatInput.value = ""; autoGrow(); syncReady();
    // rate-limit simulation: 3+ sends within 9s → realistic throttle, retryable
    const now = Date.now(); sendTimes = sendTimes.filter((t) => now - t < 9000); sendTimes.push(now);
    chatErrors.innerHTML = "";
    if (sendTimes.length >= 4) {
      const thinking = appendThinking();
      setTimeout(() => { thinking.remove(); showError("rate", () => respond(msg)); chatBody.scrollTop = chatBody.scrollHeight; }, 700);
      return;
    }
    respond(msg);
  }
  function respond(msg) {
    const thinking = appendThinking();
    chatBody.scrollTop = chatBody.scrollHeight;
    setTimeout(() => {
      thinking.remove();
      appendTurn("bot", answerFor(msg));
      placeAllTips();
      chatBody.scrollTop = chatBody.scrollHeight;
    }, 1050 + Math.random() * 500);
  }
  function appendTurn(who, html, text) {
    const sep = document.createElement("hr"); sep.className = "term__sep";
    const turn = document.createElement("div"); turn.className = "turn";
    if (who === "you") {
      turn.innerHTML = '<span class="pre-you">you&nbsp;›</span><span class="t-you"></span>';
      turn.querySelector(".t-you").textContent = text;
    } else {
      turn.innerHTML = '<span class="pre-bot">stocky&nbsp;›</span><div class="t-bot">' + html +
        `<div class="fb">
          <button class="fb-btn" aria-label="Good response"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg></button>
          <button class="fb-btn fb-btn--down" aria-label="Bad response"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></svg></button>
          <span class="fb-sep"></span>
          <button class="fb-btn fb-btn--copy" aria-label="Copy response"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>
        </div></div>`;
    }
    chatBody.append(sep, turn);
    bindFeedback(turn);
    return turn;
  }
  function appendThinking() {
    const sep = document.createElement("hr"); sep.className = "term__sep";
    const turn = document.createElement("div"); turn.className = "turn";
    turn.innerHTML = '<span class="pre-bot">stocky&nbsp;›</span><div class="t-bot"><span class="term__thinking">formulating a response…<span class="cursor"></span></span></div>';
    const wrap = document.createElement("div"); wrap.append(sep, turn);
    chatBody.append(wrap);
    return wrap;
  }
  function bindFeedback(scope) {
    scope.querySelectorAll(".fb").forEach((g) => {
      const btns = g.querySelectorAll(".fb-btn[aria-label='Good response'], .fb-btn[aria-label='Bad response']");
      btns.forEach((btn) => btn.addEventListener("click", () => {
        const on = btn.getAttribute("aria-pressed") === "true";
        btns.forEach((x) => x.setAttribute("aria-pressed", "false"));
        btn.setAttribute("aria-pressed", on ? "false" : "true");
        if (!on && !g.querySelector(".fb-note")) {
          const note = document.createElement("span"); note.className = "fb-note"; note.textContent = "Thanks — noted.";
          g.appendChild(note); setTimeout(() => note.remove(), 2400);
        }
      }));
      const copy = g.querySelector(".fb-btn--copy");
      if (copy) copy.addEventListener("click", () => {
        const t = g.closest(".t-bot"); const txt = t ? t.innerText.replace(/\s+$/,"") : "";
        if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
        copy.setAttribute("aria-pressed", "true"); setTimeout(() => copy.setAttribute("aria-pressed", "false"), 1200);
      });
    });
  }
  const autoGrow = () => { chatInput.style.height = "auto"; chatInput.style.height = chatInput.scrollHeight + "px"; };
  const syncReady = () => {};
  chatInput.addEventListener("input", () => { autoGrow(); syncReady(); });
  chatInput.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); chatSubmit(); } });
  chatSend.addEventListener("click", chatSubmit);
  const chatCloseBtn = document.getElementById("chatClose");
  if (chatCloseBtn) chatCloseBtn.addEventListener("click", () => closeAll());
  bindFeedback(chatBody); // seeded turn

  // ================= OVERLAYS: scrim + scroll-lock =================
  const scrim = $("appScrim"), main = $("main");
  const shellEl = document.querySelector(".shell");
  const isMobile = () => window.matchMedia("(max-width: 640px)").matches;

  // On phones the detail pane is a full-screen sheet over the watchlist (the
  // mobile home). Tapping a row opens it; the ✕ / Escape / removing the last
  // ticker closes it. On desktop this is a no-op (the split layout is used).
  function openDetailSheet() { if (!isMobile()) return; shellEl.classList.add("detail-open"); syncOverlays(); }
  function closeDetailSheet() { shellEl.classList.remove("detail-open"); syncOverlays(); }

  function syncOverlays() {
    const dockOpen = !!document.querySelector(".dock-pop.open");
    const sheetOpen = shellEl.classList.contains("detail-open") && isMobile();
    const anyOpen = dockOpen || sheetOpen || !!document.querySelector(".modal-overlay.open");
    scrim.classList.toggle("open", dockOpen);          // blur behind dock popovers
    main.style.overflow = anyOpen ? "hidden" : "";     // scroll-lock under any overlay
  }
  scrim.addEventListener("click", () => closeAll());
  $("d-sheet-close").addEventListener("click", closeDetailSheet);
  // leaving the phone breakpoint dissolves the sheet back into the split layout
  window.matchMedia("(max-width: 640px)").addEventListener("change", (e) => {
    if (!e.matches) { shellEl.classList.remove("detail-open"); syncOverlays(); }
  });

  // ================= POPOVERS (dock + top bar) =================
  function closeAll() {
    document.querySelectorAll(".tb-pop.open,.dock-pop.open").forEach((e) => e.classList.remove("open"));
    document.querySelectorAll("[aria-expanded]").forEach((b) => b.setAttribute("aria-expanded", "false"));
    syncOverlays();
  }
  function openPop(name) {
    const el = $("pop-" + name); if (!el) return;
    const btn = document.querySelector('[data-pop="' + name + '"]');
    closeAll();
    el.classList.add("open");
    if (btn && btn.hasAttribute("aria-expanded")) btn.setAttribute("aria-expanded", "true");
    if (name === "bell") { NOTIFS.forEach((n) => (n.unread = false)); syncBell(); renderNotifs(); }
    if (name === "dockStocky") { syncKeyState(); }
    if (name === "dockAdd") { renderDockAdd(); }
    if (name === "dockSearch") { renderSearch(); }
    syncOverlays();
    const inp = el.querySelector("input,textarea"); if (inp) setTimeout(() => inp.focus(), 0);
  }
  document.querySelectorAll("[data-pop]").forEach((btn) => btn.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation();
    const name = btn.getAttribute("data-pop");
    const el = $("pop-" + name); if (!el) return;
    if (el.classList.contains("open")) closeAll(); else openPop(name);
  }));
  document.addEventListener("click", (e) => { if (!e.target.closest(".tb-pop,.dock-pop,[data-pop],.app-scrim")) closeAll(); });

  // island + top bar: hide while scrolling, spring back when it stops
  const dock = $("dock"), appbar = document.querySelector(".appbar");
  let st; main.addEventListener("scroll", () => {
    dock.classList.add("dock--hidden");
    if (appbar) appbar.classList.add("appbar--hidden");
    closeAll();
    clearTimeout(st); st = setTimeout(() => {
      dock.classList.remove("dock--hidden");
      if (appbar) appbar.classList.remove("appbar--hidden");
    }, 220);
  });

  // dismiss any lingering candlestick crosshair + OHLC tip on scroll, or on a
  // touch that begins outside a chart (touch leaves no mouseleave behind).
  function hideAllCursors() {
    document.querySelectorAll(".charttip").forEach((t) => { t.style.opacity = 0; });
    document.querySelectorAll(".crosshair").forEach((c) => { c.style.opacity = 0; });
  }
  document.addEventListener("scroll", hideAllCursors, true);
  document.addEventListener("touchstart", (e) => { if (!e.target.closest(".chartwrap")) hideAllCursors(); }, { capture: true, passive: true });

  // ================= DISCLAIMER (banner dismiss + modal) =================
  const discCard = $("disclaimerCard"), discModal = $("disclaimerModal");
  // dismissal persists for the session only (sessionStorage) and carries across screens
  const DISC_KEY = "stocky-disc-dismissed";
  function hideDisc() { if (discCard) discCard.style.display = "none"; const br = $("briefing"); if (br) br.style.marginTop = "18px"; }
  if (sessionStorage.getItem(DISC_KEY)) hideDisc();
  document.querySelectorAll("[data-dismiss-disclaimer]").forEach((b) => b.addEventListener("click", () => { sessionStorage.setItem(DISC_KEY, "1"); hideDisc(); }));
  const closeDisc = () => { discModal.classList.remove("open"); syncOverlays(); };
  document.querySelectorAll("[data-disclaimer]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); discModal.classList.add("open"); syncOverlays(); }));
  document.querySelectorAll("[data-close-disclaimer]").forEach((b) => b.addEventListener("click", closeDisc));
  discModal.addEventListener("click", (e) => { if (e.target === discModal) closeDisc(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeDisc(); closeConfirm(); closeTdetail(); closeDetailSheet(); closeAll(); } });

  // ================= BOOT (simulate a brief load) =================
  function loadWatchlist() {
    setState("loading"); renderSkeletons(6);
    const bar = $("wlBar"); bar.classList.add("is-updating");
    setTimeout(() => {
      bar.classList.remove("is-updating");
      setState("data"); renderRows(); selectSymbol(0);
      placeAllTips();
    }, 650);
  }

  function refresh() {
    const btn = $("refreshBtn"); if (btn.classList.contains("is-spinning")) return;
    btn.classList.add("is-spinning"); $("wlBar").classList.add("is-updating");
    setTimeout(() => {
      btn.classList.remove("is-spinning"); $("wlBar").classList.remove("is-updating");
      $("lastRefreshed").innerHTML = '<span class="dot">●</span> updated just now';
    }, 850);
  }
  $("refreshBtn").addEventListener("click", refresh);

  // initial paint
  renderNotifs(); syncBell(); syncKeyState(); placeAllTips();
  loadWatchlist();
})();
