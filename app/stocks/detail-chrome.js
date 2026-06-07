/* Stocky — Stock-detail shared CHROME (vanilla).
   Reuses the dashboard's locked behaviour: theme toggle, floating dock +
   popovers + scrim, notification center, top-center toasts, the portaled
   grounding-tooltip positioner, the disclaimer banner + modal, the global
   ticker search/add, and the D3 candlestick engine. Page-specific rendering
   (header, sections, per-ticker chat, alerts) lives in detail-page.js.
   Exposes window.StockyHost for detail-page.js + alert-modal.js.          */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const D = window.STOCKY_DATA;

  // ---------- Stocky CRT icon ----------
  const tpl = $("stocky-tpl");
  if (tpl) { const svg = tpl.content.querySelector("svg"); document.querySelectorAll("[data-stocky]").forEach((s) => s.appendChild(svg.cloneNode(true))); }

  // ---------- Theme (shared key, dark default) ----------
  const root = document.documentElement;
  root.setAttribute("data-theme", localStorage.getItem("stocky-theme") || "dark");
  const themeBtn = $("theme");
  if (themeBtn) themeBtn.addEventListener("click", () => {
    const next = (root.getAttribute("data-theme") || "dark") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next); localStorage.setItem("stocky-theme", next);
    if (window.StockyHost && window.StockyHost.onTheme) window.StockyHost.onTheme();
  });

  // ---------- format helpers ----------
  const fmt = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dirClass = (v) => (v > 0.05 ? "up" : v < -0.05 ? "down" : "flat");
  const signPct = (v) => (v > 0 ? "+" : "") + Number(v).toFixed(1) + "%";

  // ---------- seeded series anchored to a real price ----------
  function series(seed, n, drift, basePrice) {
    let s = seed; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const out = []; let price = 100;
    for (let i = 0; i < n; i++) {
      const open = price;
      const close = Math.max(6, open + (r() - 0.48) * 4.4 + drift * 0.05);
      const high = Math.max(open, close) + r() * 2.4;
      const low = Math.min(open, close) - r() * 2.4;
      out.push({ i, open, high, low, close });
      price = close;
    }
    // scale so the final close lands on the real last price → realistic axis
    if (basePrice) {
      const k = basePrice / out[out.length - 1].close;
      out.forEach((q) => { q.open *= k; q.high *= k; q.low *= k; q.close *= k; });
    }
    return out;
  }

  // ---------- D3 candlestick (interactive crosshair + OHLC, touch, scroll-dismiss) ----------
  const RANGES = { "1W": 10, "1M": 22, "3M": 46, "6M": 64, "1Y": 90 };
  function drawChart(stock, rangeKey, svgId, tipId) {
    svgId = svgId || "chart"; tipId = tipId || "charttip";
    const rk = rangeKey || "1M";
    const n = RANGES[rk] || 22;
    const data = series(stock.seed, n, stock.weekChangePct || stock.quote.changePercent || 0, stock.quote.price);
    const wrap = $(svgId); if (!wrap || !window.d3) return;
    const W = 900, H = 360, M = { t: 16, r: 16, b: 26, l: 52 };
    const svg = d3.select(wrap).attr("viewBox", `0 0 ${W} ${H}`); svg.selectAll("*").remove();
    const x = d3.scaleBand().domain(data.map((q) => q.i)).range([M.l, W - M.r]).padding(0.3);
    const y = d3.scaleLinear().domain([d3.min(data, (q) => q.low), d3.max(data, (q) => q.high)]).nice().range([H - M.b, M.t]);
    const bw = x.bandwidth();
    svg.append("g").selectAll("line").data(y.ticks(5)).join("line").attr("class", "gridline")
      .attr("x1", M.l).attr("x2", W - M.r).attr("y1", y).attr("y2", y);
    const ay = svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`)
      .call(d3.axisLeft(y).ticks(5).tickSize(0).tickFormat(d3.format("~s"))); ay.select(".domain").remove();
    const ax = svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.b})`)
      .call(d3.axisBottom(x).tickValues(x.domain().filter((q, i) => i % Math.ceil(n / 6) === 0)).tickSize(0).tickFormat((i) => "d" + i));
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
      if (!tip) return;
      tip.style.opacity = 1;
      tip.innerHTML = `<div class="d">${rk} · bar ${idx + 1}</div>` +
        `<div class="r"><span>O</span><b>${fmt(q.open)}</b></div><div class="r"><span>H</span><b>${fmt(q.high)}</b></div>` +
        `<div class="r"><span>L</span><b>${fmt(q.low)}</b></div><div class="r"><span>C</span><b>${fmt(q.close)}</b></div>` +
        `<div class="r" style="margin-top:4px;color:${up ? "var(--data-up)" : "var(--data-down)"}"><span>Δ</span><b style="color:inherit">${up ? "+" : ""}${fmt(chg)}</b></div>`;
      const rect = svg.node().getBoundingClientRect(), scale = rect.width / W;
      let px = cx * scale + 14; if (px > rect.width - 140) px = cx * scale - 142;
      tip.style.left = px + "px"; tip.style.top = Math.max(4, cy * scale - 10) + "px";
    }
    svg.append("rect").attr("x", M.l).attr("y", M.t).attr("width", W - M.r - M.l).attr("height", H - M.b - M.t)
      .attr("fill", "transparent").style("cursor", "crosshair")
      .on("mousemove", move)
      .on("mouseleave", function () { ch.style("opacity", 0); if (tip) tip.style.opacity = 0; })
      .on("touchstart touchmove", function (ev) { const t = ev.touches && ev.touches[0]; if (!t) return; ev.preventDefault(); move(t); });
  }

  // ================= TOASTS =================
  const toastStack = $("toastStack");
  const TOAST_ICON = {
    success: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21.8 10A10 10 0 1 1 17 3.3"/><path d="m9 11 3 3L22 4"/></svg>',
    info: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
    warning: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    error: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>'
  };
  const TOAST_ALIAS = { up: "success", success: "success", down: "error", error: "error", info: "info", warn: "warning", warning: "warning" };
  function toast(kind, title, msg) {
    if (!toastStack) return;
    const k = TOAST_ALIAS[kind] || "info";
    const el = document.createElement("div");
    el.className = "toast toast--" + k; el.setAttribute("role", k === "error" ? "alert" : "status");
    el.innerHTML = `<span class="toast__icon">${TOAST_ICON[k]}</span>
      <div class="toast__body"><p class="toast__title">${title}</p><p class="toast__msg">${msg}</p></div>
      <button class="toast__x" aria-label="Dismiss"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>`;
    const close = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 280); };
    el.querySelector(".toast__x").addEventListener("click", close);
    toastStack.appendChild(el); setTimeout(close, 5200);
  }

  // ================= GROUNDING TOOLTIPS (portaled positioner) =================
  function bindTip(w) {
    if (w.__bound) return; w.__bound = true;
    const tip = w.querySelector(".gtip"); if (!tip) return;
    let home = null, sib = null;
    function place() {
      if (tip.parentNode !== document.body) { home = tip.parentNode; sib = tip.nextSibling; document.body.appendChild(tip); }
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
    w.addEventListener("mouseenter", place); w.addEventListener("mouseleave", hide);
    w.addEventListener("focusin", place); w.addEventListener("focusout", hide);
  }
  function placeAllTips() { document.querySelectorAll(".gwrap").forEach(bindTip); }

  // ================= NOTIFICATIONS =================
  const NOTIFS = [
    { kind: "down", unread: true, html: "<b>TSLA</b> price alert fired — below <span class='notif__num'>180.00</span>.", time: "26 min ago", sym: "TSLA" },
    { kind: "up", unread: true, html: "<b>NVDA</b> crossed <span class='notif__num'>+5%</span> today.", time: "2 hr ago", sym: "NVDA" },
    { kind: "brief", unread: false, html: "<b>Morning briefing</b> ready — your watchlist is up 1.8% pre-open.", time: "today", brief: true }
  ];
  const markSvg = {
    up: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>',
    down: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7 17 17"/><path d="M17 7v10H7"/></svg>',
    brief: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>'
  };
  function renderNotifs() {
    const listEl = $("notifList"); if (!listEl) return;
    listEl.innerHTML = NOTIFS.map((nt, i) => {
      const markCls = nt.brief ? "notif__mark--brief" : "notif__mark--" + nt.kind;
      const itemCls = "notif__item" + (nt.unread ? " notif__item--unread" : "") + (nt.brief ? " notif__item--brief" : "");
      return `<div class="${itemCls}" data-n="${i}"><span class="notif__mark ${markCls}">${markSvg[nt.kind] || markSvg.brief}</span><div><div class="notif__txt">${nt.html}</div><span class="notif__time">${nt.time}</span></div></div>`;
    }).join("");
    listEl.querySelectorAll(".notif__item").forEach((el) => el.addEventListener("click", () => {
      const nt = NOTIFS[+el.dataset.n]; nt.unread = false; syncBell(); closeAll();
      if (nt.sym && nt.sym !== (window.StockyHost && window.StockyHost.ticker)) location.href = nt.sym + ".html";
      renderNotifs();
    }));
  }
  function syncBell() {
    const unread = NOTIFS.filter((n) => n.unread).length;
    const badge = $("bellCount"); if (!badge) return;
    badge.textContent = unread; badge.style.display = unread ? "" : "none";
  }
  const markAll = $("markAllRead");
  if (markAll) markAll.addEventListener("click", (e) => { e.stopPropagation(); NOTIFS.forEach((n) => (n.unread = false)); syncBell(); renderNotifs(); });

  // ================= GLOBAL SEARCH + QUICK-ADD (dock) =================
  const WL_KEY = "stocky-watchlist";
  function watchlist() { try { return JSON.parse(localStorage.getItem(WL_KEY)) || ["NVDA","AAPL","TSLA","MSFT","AMD","META"]; } catch (e) { return ["NVDA","AAPL","TSLA","MSFT","AMD","META"]; } }
  function onList(sym) { return watchlist().includes(sym); }
  function addToList(sym) { const w = watchlist(); if (!w.includes(sym)) { w.push(sym); localStorage.setItem(WL_KEY, JSON.stringify(w)); } }
  function removeFromList(sym) { const w = watchlist().filter((s) => s !== sym); localStorage.setItem(WL_KEY, JSON.stringify(w)); }

  const ICON_CHECK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
  const ICON_PLUS = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>';
  function searchAll(q) {
    q = q.trim().toUpperCase(); if (!q) return [];
    const seen = new Set(), out = [];
    Object.keys(D.STOCKS).forEach((s) => { const co = D.STOCKS[s].profile.name; if (s.includes(q) || co.toUpperCase().includes(q)) { out.push({ sym: s, co, on: onList(s) }); seen.add(s); } });
    D.CATALOG.forEach(([s, n]) => { if (!seen.has(s) && (s.includes(q) || n.toUpperCase().includes(q))) out.push({ sym: s, co: n, on: onList(s) }); });
    return out.slice(0, 8);
  }
  function resultRow(it, withAdd) {
    const d = D.resolve(it.sym); const dc = dirClass(d.quote.changePercent);
    const action = it.on ? `<span class="sresult__have" title="On your watchlist">${ICON_CHECK}</span>`
      : (withAdd ? `<button class="sresult__quickadd" data-add="${it.sym}" aria-label="Add ${it.sym}" title="Add to watchlist">${ICON_PLUS}</button>` : `<span class="sresult__have"></span>`);
    return `<div class="sresult" role="button" tabindex="0" data-open="${it.sym}">
      <span class="sresult__id"><span class="sresult__sym">${it.sym}</span><span class="sresult__co">${d.profile.name}</span></span>
      <span class="sresult__last">${fmt(d.quote.price)}</span>
      <span class="sresult__day ${dc}">${signPct(d.quote.changePercent)}</span>${action}</div>`;
  }
  function wireResults(container, withAdd) {
    container.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation(); addToList(b.dataset.add); toast("success", b.dataset.add + " added", "Now tracking it on your watchlist."); renderDockAdd();
    }));
    container.querySelectorAll("[data-open]").forEach((r) => {
      const go = () => { location.href = r.dataset.open + ".html"; };
      r.addEventListener("click", go);
      r.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }
  const POPULAR = ["GOOGL", "AMZN", "NFLX", "AVGO", "PLTR", "JPM"];
  const searchInput = $("searchInput"), searchResults = $("searchResults");
  function renderSearch() {
    if (!searchResults) return;
    const q = searchInput.value.trim();
    if (!q) { searchResults.innerHTML = `<div class="sresult-empty">Start typing to open any ticker by symbol or company name.</div>`; return; }
    const items = searchAll(q);
    searchResults.innerHTML = items.length ? items.map((it) => resultRow(it, false)).join("") : `<div class="sresult-empty">No tickers match “${q}”.</div>`;
    if (items.length) wireResults(searchResults, false);
  }
  if (searchInput) searchInput.addEventListener("input", renderSearch);
  const dockAddInput = $("dockAddInput"), dockAddList = $("dockAddList");
  function renderDockAdd() {
    if (!dockAddList) return;
    const q = dockAddInput.value, idle = !q.trim();
    const hint = $("dockAddHint"); if (hint) hint.style.display = idle ? "" : "none";
    const items = idle ? POPULAR.map((s) => { const e = D.CATALOG.find(([x]) => x === s); return { sym: s, co: e ? e[1] : s, on: onList(s) }; }) : searchAll(q);
    dockAddList.innerHTML = items.length ? items.map((it) => resultRow(it, true)).join("") : `<div class="sresult-empty">No tickers match “${q.trim()}”.</div>`;
    if (items.length) wireResults(dockAddList, true);
  }
  if (dockAddInput) dockAddInput.addEventListener("input", renderDockAdd);

  // ================= OVERLAYS: scrim + popovers =================
  const scrim = $("appScrim"), main = $("main"), shell = document.querySelector(".shell");
  // below this width the chat rail can't sit beside the content, so it's hidden
  // and summoned from the dock as a bottom sheet (the dashboard's modal pattern)
  const mqSheet = window.matchMedia("(max-width: 1100px)");
  const chatIsSheet = () => mqSheet.matches;
  function syncOverlays() {
    const dockOpen = !!document.querySelector(".dock-pop.open");
    const chatOpen = shell && shell.classList.contains("chat-open");
    const anyOpen = dockOpen || chatOpen || !!document.querySelector(".modal-overlay.open, .am-overlay.open");
    if (scrim) scrim.classList.toggle("open", dockOpen || chatOpen);
    if (main) main.style.overflow = anyOpen ? "hidden" : "";
  }
  function closeAll() {
    document.querySelectorAll(".tb-pop.open,.dock-pop.open").forEach((e) => e.classList.remove("open"));
    document.querySelectorAll("[aria-expanded]").forEach((b) => b.setAttribute("aria-expanded", "false"));
    syncOverlays();
  }
  // ----- mobile chat sheet (hidden rail summoned from the island) -----
  function openChatSheet() {
    if (!shell) return;
    closeAll();
    shell.classList.add("chat-open");
    const btn = document.querySelector('[data-pop="dockStocky"]'); if (btn) btn.setAttribute("aria-expanded", "true");
    syncOverlays();
    const inp = $("chatInput");
    setTimeout(() => { if (inp) inp.focus({ preventScroll: true }); const body = $("chatBody"); if (body) body.scrollTop = body.scrollHeight; }, 240);
  }
  function closeChatSheet() {
    if (!shell || !shell.classList.contains("chat-open")) return;
    shell.classList.remove("chat-open");
    const btn = document.querySelector('[data-pop="dockStocky"]'); if (btn) btn.setAttribute("aria-expanded", "false");
    syncOverlays();
  }
  // if the viewport grows back to desktop, drop the sheet (rail takes over)
  mqSheet.addEventListener("change", (e) => { if (!e.matches) closeChatSheet(); });
  // rAF smooth-scroll for #main (native behavior:'smooth' is a no-op in some engines)
  function smoothScrollMain(to, done) {
    if (!main) { if (done) done(); return; }
    const start = main.scrollTop, delta = to - start, dur = 360, t0 = performance.now();
    const ease = (p) => 1 - Math.pow(1 - p, 3); // ease-out cubic, matches DS motion
    if (Math.abs(delta) < 2) { if (done) done(); return; }
    function step(now) {
      const p = Math.min(1, (now - t0) / dur);
      main.scrollTop = start + delta * ease(p);
      if (p < 1) requestAnimationFrame(step); else if (done) done();
    }
    requestAnimationFrame(step);
  }

  // "Ask Stocky" in the dock targets the inline per-ticker chat (right rail on
  // desktop, stacked below the sections on mobile). Bring the term into a sensible
  // frame, pulse it so focus is obvious, then focus the input.
  function focusChat() {
    if (chatIsSheet()) { openChatSheet(); return; } // mobile: summon as a sheet
    const term = $("chatTerm"), inp = $("chatInput");
    if (!term) return;
    const tr = term.getBoundingClientRect();
    const appbarEl = document.querySelector(".appbar");
    const top = appbarEl ? appbarEl.getBoundingClientRect().bottom : 0;
    const fullyVisible = tr.top >= top - 4 && tr.bottom <= window.innerHeight + 4;
    const tall = tr.height > window.innerHeight - top - 24;
    const focusNow = () => { if (inp) inp.focus({ preventScroll: true }); };
    term.classList.add("term--ping");
    setTimeout(() => term.classList.remove("term--ping"), 900);
    if (!fullyVisible) {
      const mr = main.getBoundingClientRect();
      let target = main.scrollTop + (tr.top - mr.top) - (top + 14);
      if (tall) target = main.scrollTop + (tr.bottom - mr.top) - window.innerHeight + 18; // keep the composer in view
      smoothScrollMain(Math.max(0, target), focusNow);
    } else focusNow();
  }

  function openPop(name) {
    const el = $("pop-" + name); if (!el) return;
    const btn = document.querySelector('[data-pop="' + name + '"]');
    closeAll(); el.classList.add("open");
    if (btn && btn.hasAttribute("aria-expanded")) btn.setAttribute("aria-expanded", "true");
    if (name === "bell") { NOTIFS.forEach((n) => (n.unread = false)); syncBell(); renderNotifs(); }
    if (name === "dockAdd") renderDockAdd();
    if (name === "dockSearch") renderSearch();
    syncOverlays();
    const inp = el.querySelector("input,textarea"); if (inp) setTimeout(() => inp.focus(), 0);
  }
  document.querySelectorAll("[data-pop]").forEach((btn) => btn.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation();
    const name = btn.getAttribute("data-pop");
    if (name === "dockStocky") { // no popover panel — desktop focuses the rail, mobile toggles a sheet
      if (shell && shell.classList.contains("chat-open")) { closeChatSheet(); return; }
      closeAll(); focusChat(); return;
    }
    const el = $("pop-" + name); if (!el) return;
    if (el.classList.contains("open")) closeAll(); else openPop(name);
  }));
  document.addEventListener("click", (e) => { if (!e.target.closest(".tb-pop,.dock-pop,[data-pop],.app-scrim")) closeAll(); });
  if (scrim) scrim.addEventListener("click", () => { closeChatSheet(); closeAll(); });
  // close button inside the chat term (only visible in sheet mode)
  const chatCloseBtn = $("chatClose"); if (chatCloseBtn) chatCloseBtn.addEventListener("click", closeChatSheet);

  // island + top bar hide on scroll
  const dock = $("dock"), appbar = document.querySelector(".appbar");
  let st; if (main) main.addEventListener("scroll", () => {
    if (dock) dock.classList.add("dock--hidden");
    if (appbar) appbar.classList.add("appbar--hidden");
    closeAll();
    clearTimeout(st); st = setTimeout(() => { if (dock) dock.classList.remove("dock--hidden"); if (appbar) appbar.classList.remove("appbar--hidden"); }, 220);
  });

  // dismiss lingering crosshair on scroll / outside touch
  function hideAllCursors() {
    document.querySelectorAll(".charttip").forEach((t) => { t.style.opacity = 0; });
    document.querySelectorAll(".crosshair").forEach((c) => { c.style.opacity = 0; });
  }
  document.addEventListener("scroll", hideAllCursors, true);
  document.addEventListener("touchstart", (e) => { if (!e.target.closest(".sd-chartwrap, .chartwrap")) hideAllCursors(); }, { capture: true, passive: true });

  // ================= DISCLAIMER =================
  const discCard = $("disclaimerCard"), discModal = $("disclaimerModal");
  // dismissal persists for the session only (sessionStorage) and carries across screens
  const DISC_KEY = "stocky-disc-dismissed";
  if (sessionStorage.getItem(DISC_KEY) && discCard) discCard.style.display = "none";
  document.querySelectorAll("[data-dismiss-disclaimer]").forEach((b) => b.addEventListener("click", () => { sessionStorage.setItem(DISC_KEY, "1"); if (discCard) discCard.style.display = "none"; }));
  const closeDisc = () => { if (discModal) discModal.classList.remove("open"); syncOverlays(); };
  document.querySelectorAll("[data-disclaimer]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); if (discModal) discModal.classList.add("open"); syncOverlays(); }));
  document.querySelectorAll("[data-close-disclaimer]").forEach((b) => b.addEventListener("click", closeDisc));
  if (discModal) discModal.addEventListener("click", (e) => { if (e.target === discModal) closeDisc(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeChatSheet(); closeDisc(); closeAll(); } });

  // initial chrome paint
  renderNotifs(); syncBell();

  // expose
  window.StockyHost = {
    toast, placeAllTips, drawChart, fmt, dirClass, signPct,
    watchlist, onList, addToList, removeFromList, syncOverlays,
    ticker: null
  };
})();
