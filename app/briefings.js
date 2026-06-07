/* Stocky — Briefings logic (vanilla, self-contained).
   Reuses the locked island chrome (theme, dock search/add, floating key-gated
   Ask-Stocky chat, scrim, notifications, toasts, grounding tooltips, disclaimer)
   and renders the hybrid digest surface: a HERO (latest), the rest of today as
   rich feed cards, then earlier days as compact rows. Mentioned tickers + the
   watchlist heat strip live in horizontal scrollers with an auto edge-fade.
   Read state persists to localStorage['stocky-briefings-read']; the page gates
   on localStorage['stocky-key'] (owned by Settings) for the no-key empty story.
   ?state=loading|empty|fail|nokey forces a state for review.                */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  // ---------- icon + theme ----------
  const svgTpl = $("stocky-tpl").content.querySelector("svg");
  document.querySelectorAll("[data-stocky]").forEach((s) => s.appendChild(svgTpl.cloneNode(true)));
  const root = document.documentElement;
  root.setAttribute("data-theme", localStorage.getItem("stocky-theme") || "dark");
  $("theme").addEventListener("click", () => {
    const next = (root.getAttribute("data-theme") || "dark") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next); localStorage.setItem("stocky-theme", next);
  });

  // ---------- helpers ----------
  const dirClass = (v) => (v > 0.05 ? "up" : v < -0.05 ? "down" : "flat");
  const arrow = (v) => (v > 0.05 ? "\u25B2 " : v < -0.05 ? "\u25BC " : "\u00B7 ");
  const signPct = (v) => (v > 0 ? "+" : "") + Number(v).toFixed(1) + "%";
  const fmt = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // ================= TOASTS =================
  const toastStack = $("toastStack");
  const TOAST_ICON = {
    success: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21.8 10A10 10 0 1 1 17 3.3"/><path d="m9 11 3 3L22 4"/></svg>',
    info: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
    warning: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>'
  };
  function toast(kind, title, msg) {
    const k = TOAST_ICON[kind] ? kind : "info";
    const el = document.createElement("div");
    el.className = "toast toast--" + (k === "warning" ? "warning" : k); el.setAttribute("role", "status");
    el.innerHTML = '<span class="toast__icon">' + TOAST_ICON[k] + '</span>' +
      '<div class="toast__body"><p class="toast__title">' + title + '</p><p class="toast__msg">' + msg + '</p></div>' +
      '<button class="toast__x" aria-label="Dismiss"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>';
    const close = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 280); };
    el.querySelector(".toast__x").addEventListener("click", close);
    toastStack.appendChild(el); setTimeout(close, 5200);
  }

  // ================= GROUNDING TOOLTIPS (portaled) =================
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

  // ================= DATASET (dock search/add + chat answers + heat strip) =================
  const DATA = [
    { sym: "NVDA", co: "NVIDIA Corp.", last: 1024.88, day: 8.4, wk: 12.1, alert: "\u25B2 +5% today" },
    { sym: "AAPL", co: "Apple Inc.", last: 198.42, day: 1.2, wk: 3.1, alert: null },
    { sym: "TSLA", co: "Tesla Inc.", last: 178.10, day: -4.7, wk: -6.2, alert: "below 180.00" },
    { sym: "MSFT", co: "Microsoft", last: 432.55, day: 0.4, wk: 0.9, alert: null },
    { sym: "AMD", co: "Adv. Micro Dev.", last: 162.33, day: -0.9, wk: -1.2, alert: "vol spike" },
    { sym: "META", co: "Meta Platforms", last: 502.10, day: 2.1, wk: 5.3, alert: "earnings 06/12" }
  ];
  const CATALOG = [
    ["GOOGL","Alphabet Inc."],["AMZN","Amazon.com"],["NFLX","Netflix Inc."],["AVGO","Broadcom Inc."],
    ["JPM","JPMorgan Chase"],["DIS","Walt Disney Co."],["UBER","Uber Technologies"],["COIN","Coinbase Global"],
    ["PLTR","Palantir Tech."],["SHOP","Shopify Inc."],["INTC","Intel Corp."],["BABA","Alibaba Group"],
    ["CRM","Salesforce Inc."],["ORCL","Oracle Corp."],["SOFI","SoFi Technologies"],["RIVN","Rivian Auto."]
  ];
  const WL_KEY = "stocky-watchlist";
  function watchlist() { try { return JSON.parse(localStorage.getItem(WL_KEY)) || DATA.map((d) => d.sym); } catch (e) { return DATA.map((d) => d.sym); } }
  function onList(sym) { return watchlist().includes(sym); }
  function addToList(sym) { const w = watchlist(); if (!w.includes(sym)) { w.push(sym); localStorage.setItem(WL_KEY, JSON.stringify(w)); } }
  function synth(sym, co) {
    const on = DATA.find((d) => d.sym === sym); if (on) return on;
    const seed = 3 + (sym.charCodeAt(0) + sym.length * 7) % 40;
    return { sym, co, last: +(60 + (seed * 9.37) % 480).toFixed(2), day: +(((seed % 9) - 4) + 0.3).toFixed(1), wk: 0, alert: null };
  }
  function searchAll(q) {
    q = q.trim().toUpperCase(); if (!q) return [];
    const seen = new Set(), out = [];
    DATA.forEach((d) => { if (d.sym.includes(q) || d.co.toUpperCase().includes(q)) { out.push({ sym: d.sym, co: d.co }); seen.add(d.sym); } });
    CATALOG.forEach(([s, n]) => { if (!seen.has(s) && (s.includes(q) || n.toUpperCase().includes(q))) out.push({ sym: s, co: n }); });
    return out.slice(0, 8);
  }
  const POPULAR = ["GOOGL","AMZN","NFLX","AVGO","PLTR","JPM"];
  const ICON_CHECK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
  const ICON_PLUS = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>';
  function resultRow(it, withAdd) {
    const d = synth(it.sym, it.co), dc = dirClass(d.day), on = onList(it.sym);
    const action = on ? '<span class="sresult__have" title="On your watchlist">' + ICON_CHECK + '</span>'
      : (withAdd ? '<button class="sresult__quickadd" data-add="' + it.sym + '" aria-label="Add ' + it.sym + '" title="Add to watchlist">' + ICON_PLUS + '</button>' : '<span class="sresult__have"></span>');
    return '<div class="sresult" role="button" tabindex="0" data-open="' + it.sym + '">' +
      '<span class="sresult__id"><span class="sresult__sym">' + it.sym + '</span><span class="sresult__co">' + d.co + '</span></span>' +
      '<span class="sresult__last">' + fmt(d.last) + '</span><span class="sresult__day ' + dc + '">' + signPct(d.day) + '</span>' + action + '</div>';
  }
  function wireResults(container, withAdd) {
    container.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation(); addToList(b.dataset.add); toast("success", b.dataset.add + " added", "Now tracking it on your watchlist."); renderDockAdd();
    }));
    container.querySelectorAll("[data-open]").forEach((r) => {
      const go = () => { location.href = "stocks/" + r.dataset.open + ".html"; };
      r.addEventListener("click", go);
      r.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }
  const searchInput = $("searchInput"), searchResults = $("searchResults");
  function renderSearch() {
    const q = searchInput.value.trim();
    if (!q) { searchResults.innerHTML = '<div class="sresult-empty">Start typing to open any ticker by symbol or company name.</div>'; return; }
    const items = searchAll(q);
    searchResults.innerHTML = items.length ? items.map((it) => resultRow(it, false)).join("") : '<div class="sresult-empty">No tickers match \u201c' + q + '\u201d.</div>';
    if (items.length) wireResults(searchResults, false);
  }
  searchInput.addEventListener("input", renderSearch);
  const dockAddInput = $("dockAddInput"), dockAddList = $("dockAddList");
  function renderDockAdd() {
    const q = dockAddInput.value, idle = !q.trim();
    const hint = $("dockAddHint"); if (hint) hint.style.display = idle ? "" : "none";
    const items = idle ? POPULAR.map((s) => { const e = CATALOG.find(([x]) => x === s); return { sym: s, co: e ? e[1] : s }; }) : searchAll(q);
    dockAddList.innerHTML = items.length ? items.map((it) => resultRow(it, true)).join("") : '<div class="sresult-empty">No tickers match \u201c' + q.trim() + '\u201d.</div>';
    if (items.length) wireResults(dockAddList, true);
  }
  dockAddInput.addEventListener("input", renderDockAdd);

  // ================= NOTIFICATIONS =================
  const NOTIFS = [
    { kind: "brief", unread: true, html: "<b>Closing briefing</b> ready — watchlist closed up 0.9%.", time: "5 min ago", brief: true },
    { kind: "down", unread: true, html: "<b>TSLA</b> price alert fired — below <span class='notif__num'>180.00</span>.", time: "26 min ago", sym: "TSLA" },
    { kind: "up", unread: false, html: "<b>NVDA</b> crossed <span class='notif__num'>+5%</span> today.", time: "2 hr ago", sym: "NVDA" }
  ];
  const markSvg = {
    up: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>',
    down: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7 17 17"/><path d="M17 7v10H7"/></svg>',
    brief: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>'
  };
  function renderNotifs() {
    const listEl = $("notifList");
    listEl.innerHTML = NOTIFS.map((nt, i) => {
      const markCls = nt.brief ? "notif__mark--brief" : "notif__mark--" + nt.kind;
      const itemCls = "notif__item" + (nt.unread ? " notif__item--unread" : "") + (nt.brief ? " notif__item--brief" : "");
      return '<div class="' + itemCls + '" data-n="' + i + '"><span class="notif__mark ' + markCls + '">' + (markSvg[nt.kind] || markSvg.brief) + '</span><div><div class="notif__txt">' + nt.html + '</div><span class="notif__time">' + nt.time + '</span></div></div>';
    }).join("");
    listEl.querySelectorAll(".notif__item").forEach((el) => el.addEventListener("click", () => {
      const nt = NOTIFS[+el.dataset.n]; nt.unread = false; syncBell(); closeAll();
      if (nt.sym) location.href = "stocks/" + nt.sym + ".html";
      else if (nt.brief) { main.scrollTo({ top: 0 }); }
      renderNotifs();
    }));
  }
  function syncBell() {
    const unread = NOTIFS.filter((n) => n.unread).length;
    const badge = $("bellCount"); badge.textContent = unread; badge.style.display = unread ? "" : "none";
  }
  $("markAllRead").addEventListener("click", (e) => { e.stopPropagation(); NOTIFS.forEach((n) => (n.unread = false)); syncBell(); renderNotifs(); });

  // ================= OVERLAYS / POPOVERS =================
  const scrim = $("appScrim"), main = $("main");
  function syncOverlays() {
    const dockOpen = !!document.querySelector(".dock-pop.open");
    const anyOpen = dockOpen || !!document.querySelector(".modal-overlay.open");
    scrim.classList.toggle("open", dockOpen);
    main.style.overflow = anyOpen ? "hidden" : "";
  }
  function closeAll() {
    document.querySelectorAll(".tb-pop.open,.dock-pop.open").forEach((e) => e.classList.remove("open"));
    document.querySelectorAll("[aria-expanded]").forEach((b) => b.setAttribute("aria-expanded", "false"));
    syncOverlays();
  }
  function openPop(name) {
    const el = $("pop-" + name); if (!el) return;
    const btn = document.querySelector('[data-pop="' + name + '"]');
    closeAll(); el.classList.add("open");
    if (btn && btn.hasAttribute("aria-expanded")) btn.setAttribute("aria-expanded", "true");
    if (name === "bell") { NOTIFS.forEach((n) => (n.unread = false)); syncBell(); renderNotifs(); }
    if (name === "dockAdd") renderDockAdd();
    if (name === "dockSearch") renderSearch();
    if (name === "dockStocky") syncKeyState();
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
  scrim.addEventListener("click", () => closeAll());
  $("chatClose").addEventListener("click", () => closeAll());

  const dock = $("dock"), appbar = document.querySelector(".appbar");
  let st; main.addEventListener("scroll", () => {
    dock.classList.add("dock--hidden"); if (appbar) appbar.classList.add("appbar--hidden");
    closeAll();
    clearTimeout(st); st = setTimeout(() => { dock.classList.remove("dock--hidden"); if (appbar) appbar.classList.remove("appbar--hidden"); }, 220);
  });

  // ================= DISCLAIMER =================
  const discCard = $("disclaimerCard"), discModal = $("disclaimerModal");
  // dismissal persists for the session only (sessionStorage) and carries across screens
  const DISC_KEY = "stocky-disc-dismissed";
  if (sessionStorage.getItem(DISC_KEY) && discCard) discCard.style.display = "none";
  document.querySelectorAll("[data-dismiss-disclaimer]").forEach((b) => b.addEventListener("click", () => { sessionStorage.setItem(DISC_KEY, "1"); discCard.style.display = "none"; }));
  const closeDisc = () => { discModal.classList.remove("open"); syncOverlays(); };
  document.querySelectorAll("[data-disclaimer]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); discModal.classList.add("open"); syncOverlays(); }));
  document.querySelectorAll("[data-close-disclaimer]").forEach((b) => b.addEventListener("click", closeDisc));
  discModal.addEventListener("click", (e) => { if (e.target === discModal) closeDisc(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (discModal.classList.contains("open")) closeDisc(); else closeAll(); } });

  // ================= AI CHAT (key-gated, with prefill) =================
  const chatBody = $("chatBody"), chatInput = $("chatInput"), chatSend = $("chatSend");
  const chatComposer = $("chatComposer"), chatKeyPrompt = $("chatKeyPrompt"), chatErrors = $("chatErrors"), chatEmpty = $("chatEmpty");
  const hasKey = () => localStorage.getItem("stocky-key") !== null;
  function syncKeyState() {
    const ok = hasKey();
    chatComposer.style.display = ok ? "" : "none";
    chatKeyPrompt.style.display = ok ? "none" : "";
    if (chatEmpty) chatEmpty.style.display = ok && !chatBody.querySelector(".turn") ? "" : "none";
  }
  const GW_SRC = '<span class="gwrap" tabindex="0"><span class="ground-wave ground-wave--source" style="font-family:var(--font-ui);font-size:11px">[source]</span><span class="gtip gtip--cited gtip--below gtip--alignL"><span class="gtip__k">Source</span>Live last-sale quote from the market data feed. <span class="gtip__src">Nasdaq \u00B7 30 May 4:00pm ET</span></span></span>';
  function answerFor(msg) {
    const m = msg.toUpperCase();
    const hit = DATA.find((d) => m.includes(d.sym) || m.includes(d.co.toUpperCase().split(" ")[0]));
    if (/\b(BUY|SELL|SHOULD I|WORTH|INVEST)\b/.test(m)) {
      return "<p>I can\u2019t tell you whether to buy or sell — Stocky isn\u2019t financial advice. I can show you the data, though: " + (hit ? "<b>" + hit.sym + "</b> is " + (hit.day >= 0 ? "up" : "down") + " <span class='" + (hit.day >= 0 ? "n-up" : "n-down") + "'>" + signPct(hit.day) + "</span> today." : "ask me about any ticker on your watchlist.") + "</p>";
    }
    if (hit) {
      const dc = hit.day >= 0 ? "n-up" : "n-down";
      return "<p><b style=\"color:var(--text-primary)\">" + hit.sym + "</b> is at <span class=\"" + dc + "\">" + fmt(hit.last) + "</span>, " + (hit.day >= 0 ? "up" : "down") + " <span class=\"" + dc + "\">" + signPct(hit.day) + "</span> today and <span class=\"" + dc + "\">" + signPct(hit.wk) + "</span> on the week " + GW_SRC + ". " + (hit.alert ? "Your alert: " + hit.alert.replace(/[\u25B2\u25BC]\s*/, "") + "." : "No alerts set.") + "</p>";
    }
    return "<p>That briefing covers your watchlist of " + DATA.length + " symbols. Ask me about any of them — say <b style=\"color:var(--text-primary)\">" + DATA[0].sym + "</b> — or about an alert.</p>";
  }
  const FB = '<div class="fb">' +
    '<button class="fb-btn" aria-label="Good response"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg></button>' +
    '<button class="fb-btn fb-btn--down" aria-label="Bad response"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></svg></button>' +
    '<span class="fb-sep"></span>' +
    '<button class="fb-btn fb-btn--copy" aria-label="Copy response"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button></div>';
  function appendTurn(who, html, text) {
    if (chatEmpty) chatEmpty.style.display = "none";
    const sep = document.createElement("hr"); sep.className = "term__sep";
    const turn = document.createElement("div"); turn.className = "turn";
    if (who === "you") { turn.innerHTML = '<span class="pre-you">you&nbsp;\u203A</span><span class="t-you"></span>'; turn.querySelector(".t-you").textContent = text; }
    else { turn.innerHTML = '<span class="pre-bot">stocky&nbsp;\u203A</span><div class="t-bot">' + html + FB + '</div>'; }
    chatBody.append(sep, turn); bindFeedback(turn); return turn;
  }
  function appendThinking() {
    const sep = document.createElement("hr"); sep.className = "term__sep";
    const turn = document.createElement("div"); turn.className = "turn";
    turn.innerHTML = '<span class="pre-bot">stocky&nbsp;\u203A</span><div class="t-bot"><span class="term__thinking">formulating a response\u2026<span class="cursor"></span></span></div>';
    const wrap = document.createElement("div"); wrap.append(sep, turn); chatBody.append(wrap); return wrap;
  }
  function bindFeedback(scope) {
    scope.querySelectorAll(".fb").forEach((g) => {
      const btns = g.querySelectorAll(".fb-btn[aria-label='Good response'], .fb-btn[aria-label='Bad response']");
      btns.forEach((btn) => btn.addEventListener("click", () => {
        const on = btn.getAttribute("aria-pressed") === "true";
        btns.forEach((x) => x.setAttribute("aria-pressed", "false"));
        btn.setAttribute("aria-pressed", on ? "false" : "true");
        if (!on && !g.querySelector(".fb-note")) { const note = document.createElement("span"); note.className = "fb-note"; note.textContent = "Thanks \u2014 noted."; g.appendChild(note); setTimeout(() => note.remove(), 2400); }
      }));
      const copy = g.querySelector(".fb-btn--copy");
      if (copy) copy.addEventListener("click", () => {
        const t = g.closest(".t-bot"); const txt = t ? t.innerText.replace(/\s+$/, "") : "";
        if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
        copy.setAttribute("aria-pressed", "true"); setTimeout(() => copy.setAttribute("aria-pressed", "false"), 1200);
      });
    });
  }
  let sendTimes = [];
  function respond(msg) {
    const thinking = appendThinking(); chatBody.scrollTop = chatBody.scrollHeight;
    setTimeout(() => { thinking.remove(); appendTurn("bot", answerFor(msg)); placeAllTips(); chatBody.scrollTop = chatBody.scrollHeight; }, 1050 + Math.random() * 450);
  }
  function chatSubmit() {
    const msg = chatInput.value.trim(); if (!msg) return;
    if (!hasKey()) { syncKeyState(); return; }
    appendTurn("you", null, msg); chatInput.value = ""; autoGrow();
    const now = Date.now(); sendTimes = sendTimes.filter((t) => now - t < 9000); sendTimes.push(now);
    chatErrors.innerHTML = "";
    if (sendTimes.length >= 4) {
      const thinking = appendThinking();
      setTimeout(() => { thinking.remove();
        chatErrors.innerHTML = '<div class="callout callout--warn" role="alert"><span class="callout__icon">' + TOAST_ICON.warning + '</span><div class="callout__body"><p class="callout__title">Rate-limited</p><p class="callout__msg">Your model provider is throttling requests. Try again in a bit.</p></div><button class="callout__dismiss" id="errRetry" type="button">Try again</button></div>';
        $("errRetry").addEventListener("click", () => { chatErrors.innerHTML = ""; respond(msg); });
        chatBody.scrollTop = chatBody.scrollHeight;
      }, 700); return;
    }
    respond(msg);
  }
  const autoGrow = () => { chatInput.style.height = "auto"; chatInput.style.height = chatInput.scrollHeight + "px"; };
  chatInput.addEventListener("input", autoGrow);
  chatInput.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); chatSubmit(); } });
  chatSend.addEventListener("click", chatSubmit);
  // Ask-Stocky from a briefing card → open the chat prefilled (not auto-sent)
  function askStocky(prefill) {
    openPop("dockStocky");
    if (hasKey()) { chatInput.value = prefill; autoGrow(); setTimeout(() => { chatInput.focus(); chatInput.setSelectionRange(prefill.length, prefill.length); }, 30); }
  }

  // ================= BRIEFINGS DATA =================
  const SRC = GW_SRC;
  const UNV = '<span class="gwrap" tabindex="0"><span class="ground-wave ground-wave--unverified" style="font-family:var(--font-ui);font-size:11px">[unverified]</span><span class="gtip gtip--unverified gtip--below gtip--alignR"><span class="gtip__k">Unverified</span>Pulled from the model, not a confirmed source. Double-check before relying on it.</span></span>';
  const BRIEFINGS = [
    { id: "b-0530-close", date: "30 May", dayKey: "today", short: "Closing", period: "Closing briefing", time: "4:00 PM ET", gen: "Generated 4:01 PM ET \u00B7 Stocky",
      title: "Watchlist closed up 0.9%, led by NVDA.",
      body: 'Your six symbols finished up <b>+0.9%</b> on average ' + SRC + '. <b>NVDA</b> did the heavy lifting at <b>1,024.88</b>, up <b>+8.4%</b> on the week on data-center demand, while <b>TSLA</b> closed below your <b>180.00</b> alert. Breadth was otherwise narrow into the close ' + UNV + '.',
      tickers: [["NVDA", 8.4], ["TSLA", -4.7], ["META", 2.1]] },
    { id: "b-0530-mid", date: "30 May", dayKey: "today", short: "Midday", period: "Midday briefing", time: "12:30 PM ET", gen: "Generated 12:31 PM ET \u00B7 Stocky",
      title: "Midday: chips firm, TSLA slips under 180.",
      body: 'Semis are carrying the tape \u2014 <b>NVDA</b> <b>+5.1%</b> and <b>AMD</b> steadying after an early dip ' + SRC + '. <b>TSLA</b> tripped your <b>180.00</b> threshold around 11:50 and hasn\u2019t reclaimed it ' + UNV + '.',
      tickers: [["NVDA", 5.1], ["AMD", -0.9], ["TSLA", -4.7]] },
    { id: "b-0530-morn", date: "30 May", dayKey: "today", short: "Morning", period: "Morning briefing", time: "9:05 AM ET", gen: "Generated 9:05 AM ET \u00B7 Stocky",
      title: "Pre-open: futures point higher into the open.",
      body: 'Index futures are firm pre-bell; your watchlist looks set to open up about <b>+1.8%</b> ' + UNV + '. <b>NVDA</b> leads premarket; <b>META</b> is quiet ahead of its 06/12 print.',
      tickers: [["NVDA", 8.4], ["META", 2.1]] },
    { id: "b-0529-close", date: "29 May", dayKey: "29 May", short: "Closing", period: "Closing briefing", time: "4:00 PM ET", gen: "29 May \u00B7 4:01 PM ET",
      title: "Quiet close; MSFT flat on the week.",
      body: 'A low-volume finish. <b>MSFT</b> ended roughly flat on the week and no alerts fired ' + SRC + '.',
      tickers: [["MSFT", 0.9], ["AAPL", 3.1]] },
    { id: "b-0529-morn", date: "29 May", dayKey: "29 May", short: "Morning", period: "Morning briefing", time: "9:05 AM ET", gen: "29 May \u00B7 9:05 AM ET",
      title: "Soft open as yields tick up.",
      body: 'A soft open with rates drifting higher; growth names opened on the back foot ' + UNV + '.',
      tickers: [["NVDA", 8.4], ["TSLA", -4.7]] },
    { id: "b-0528-close", date: "28 May", dayKey: "28 May", short: "Closing", period: "Closing briefing", time: "4:00 PM ET", gen: "28 May \u00B7 4:01 PM ET",
      title: "Broad bounce; META led the watchlist.",
      body: 'A risk-on session \u2014 <b>META</b> closed <b>+3.0%</b> and the list finished green across the board ' + SRC + '.',
      tickers: [["META", 3.0], ["NVDA", 2.4], ["AMD", 1.1]] },
    { id: "b-0528-morn", date: "28 May", dayKey: "28 May", short: "Morning", period: "Morning briefing", time: "9:05 AM ET", gen: "28 May \u00B7 9:05 AM ET",
      title: "Flat open ahead of the data print.",
      body: 'Futures flat into the open as traders waited on the morning data ' + UNV + '.',
      tickers: [["AAPL", 0.4], ["MSFT", 0.2]] }
  ];

  // read store
  const READ_KEY = "stocky-briefings-read";
  function readSet() { try { return new Set(JSON.parse(localStorage.getItem(READ_KEY)) || []); } catch (e) { return new Set(); } }
  function writeReadSet(s) { localStorage.setItem(READ_KEY, JSON.stringify([...s])); }
  // seed: earlier days start read; today's three start unread (first run only)
  (function seedRead() {
    if (localStorage.getItem(READ_KEY) !== null) return;
    writeReadSet(new Set(BRIEFINGS.filter((b) => b.dayKey !== "today").map((b) => b.id)));
  })();
  let READ = readSet();
  const isRead = (id) => READ.has(id);

  // ----- tile builders -----
  function tileScroll(innerHtml) {
    return '<div class="bf-tilescroll"><div class="bf-tilerow">' + innerHtml + '</div>' +
      '<span class="bf-tilescroll__cue bf-tilescroll__cue--l"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></span>' +
      '<span class="bf-tilescroll__cue bf-tilescroll__cue--r"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span></div>';
  }
  function chips(list) {
    return tileScroll(list.map(([s, v]) =>
      '<a class="bf-chip" data-open="' + s + '"><span class="bf-chip__sym">' + s + '</span><span class="bf-chip__d ' + dirClass(v) + '">' + arrow(v) + signPct(v) + '</span></a>'
    ).join(""));
  }
  function heatStrip() {
    const movers = DATA.map((d) => [d.sym, d.day])
      .concat([["GOOGL", 1.6], ["AMZN", 0.8], ["AVGO", 2.7]])
      .sort((a, b) => b[1] - a[1]);
    return tileScroll(movers.map(([s, v]) =>
      '<a class="bf-heat__cell" data-open="' + s + '"><span class="bf-heat__sym">' + s + '</span><span class="bf-heat__d ' + dirClass(v) + '">' + arrow(v) + signPct(v) + '</span></a>'
    ).join(""));
  }
  const askIcon = '<span class="stocky-icon" data-stocky-mini></span>';
  function askButton(b) {
    const prefill = "Tell me more about the " + b.short.toLowerCase() + " briefing \u2014 what moved " + b.tickers[0][0] + "?";
    return '<button class="bf-act" type="button" data-ask="' + encodeURIComponent(prefill) + '">' + askIcon + ' Ask Stocky</button>';
  }

  // ----- card renderers -----
  function heroCard(b) {
    const read = isRead(b.id);
    const pill = read ? '' : '<span class="bf-fresh"><span class="pulse"></span>Latest</span>';
    return '<article class="digest digest--hero ' + (read ? "digest--read" : "digest--unread") + '" data-bid="' + b.id + '" style="margin-bottom:18px">' +
      '<div class="digest__head"><span class="digest__dot"></span><span class="digest__period">' + b.period + ' <span class="bf-period-time">\u00B7 ' + b.time + '</span></span>' + pill + '</div>' +
      '<h4 class="digest__title">' + b.title + '</h4>' +
      '<p class="digest__body">' + b.body + '</p>' +
      heatStrip() +
      '<div class="digest__foot"><span class="digest__time">' + b.gen + '</span><div class="bf-actions">' + askButton(b) + '</div></div>' +
      '</article>';
  }
  function feedCard(b) {
    const read = isRead(b.id);
    return '<article class="digest ' + (read ? "digest--read" : "digest--unread") + '" data-bid="' + b.id + '">' +
      '<div class="digest__head"><span class="digest__dot"></span><span class="digest__period">' + b.period + ' <span class="bf-period-time">\u00B7 ' + b.time + '</span></span></div>' +
      '<h4 class="digest__title">' + b.title + '</h4>' +
      '<p class="digest__body">' + b.body + '</p>' +
      chips(b.tickers) +
      '<div class="digest__foot"><span class="digest__time">' + b.gen + '</span><div class="bf-actions">' + askButton(b) + '</div></div>' +
      '</article>';
  }
  function listRow(b) {
    const unread = !isRead(b.id);
    return '<a class="bf-row ' + (unread ? "bf-row--unread" : "") + '" data-bid="' + b.id + '" data-row>' +
      '<span class="bf-row__time"><b>' + b.short + '</b>' + b.time + '</span>' +
      '<span class="bf-row__ttl">' + b.title.replace(/<[^>]+>/g, "") + '</span>' +
      '<span class="bf-row__meta">' + (unread ? '<span class="bf-row__dot"></span>' : b.tickers.length + " tickers") + '</span></a>';
  }

  // ----- render the whole surface -----
  const elToday = $("bfToday"), elEarlier = $("bfEarlier");
  const metaEl = document.querySelector(".bf-page-h .meta"); // stable; only its innerHTML changes
  function render() {
    const today = BRIEFINGS.filter((b) => b.dayKey === "today");
    const earlier = BRIEFINGS.filter((b) => b.dayKey !== "today");
    // today: hero (most recent) + the rest as feed cards
    let html = '<div class="bf-day"><span class="bf-day__label">Today \u00B7 <b>' + (today[0] ? today[0].date : "") + '</b></span><span class="bf-day__rule"></span></div>';
    if (today.length) {
      html += heroCard(today[0]);
      if (today.length > 1) html += '<div class="bf-feed">' + today.slice(1).map(feedCard).join("") + '</div>';
    }
    elToday.innerHTML = html;
    // earlier: group by day → compact rows
    const days = [];
    earlier.forEach((b) => { let g = days.find((d) => d.key === b.dayKey); if (!g) { g = { key: b.dayKey, date: b.date, items: [] }; days.push(g); } g.items.push(b); });
    elEarlier.innerHTML = days.map((g) => {
      const lead = g.key === "29 May" ? "Yesterday \u00B7 " : "";
      return '<div class="bf-day"><span class="bf-day__label">' + lead + '<b>' + g.date + '</b></span><span class="bf-day__rule"></span></div>' +
        '<div class="bf-list">' + g.items.map(listRow).join("") + '</div>';
    }).join("");
    wireCards();
    wireScrollers();
    placeAllTips();
    syncUnread();
    observeForRead();
  }

  function wireCards() {
    // drill-in on ticker chips / heat cells / rows
    document.querySelectorAll("#bfOk [data-open]").forEach((el) => el.addEventListener("click", (e) => {
      e.preventDefault(); location.href = "stocks/" + el.dataset.open + ".html";
    }));
    document.querySelectorAll("#bfOk [data-row]").forEach((el) => el.addEventListener("click", (e) => {
      if (e.target.closest("[data-open]")) return;
      markRead(el.dataset.bid); // opening a row marks it read
      // a row click could expand; here it simply marks read + offers the top ticker
      const b = BRIEFINGS.find((x) => x.id === el.dataset.bid);
      if (b) askStocky("Recap the " + b.short.toLowerCase() + " briefing from " + b.date + ".");
    }));
    document.querySelectorAll("#bfOk [data-ask]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      const card = b.closest("[data-bid]"); if (card) markRead(card.dataset.bid);
      askStocky(decodeURIComponent(b.dataset.ask));
    }));
    // inject mini stocky icons in ask buttons
    document.querySelectorAll("[data-stocky-mini]").forEach((s) => { if (!s.firstChild) s.appendChild(svgTpl.cloneNode(true)); });
  }

  // ----- read / unread -----
  function setCardRead(id) {
    document.querySelectorAll('[data-bid="' + id + '"]').forEach((el) => {
      el.classList.remove("bf-breathing");
      el.classList.add("digest--read"); el.classList.remove("digest--unread");
      if (el.classList.contains("bf-row")) { el.classList.remove("bf-row--unread");
        const meta = el.querySelector(".bf-row__meta"); const b = BRIEFINGS.find((x) => x.id === id);
        if (meta && b) meta.innerHTML = b.tickers.length + " tickers"; }
      const pill = el.querySelector(".bf-fresh"); if (pill) pill.remove();
    });
  }
  function markRead(id) {
    if (READ.has(id)) return;
    const t = breatheTimers.get(id); if (t) { clearTimeout(t); breatheTimers.delete(id); }
    READ.add(id); writeReadSet(READ); setCardRead(id); syncUnread();
  }
  function syncUnread() {
    const n = BRIEFINGS.filter((b) => !READ.has(b.id)).length;
    if (metaEl) metaEl.innerHTML = n ? 'Last 7 days \u00B7 <b><span class="bf-cnt" id="bfUnread">' + n + '</span> unread</b>' : 'Last 7 days \u00B7 <b>all caught up</b>';
    const btn = $("bfMarkAll"); btn.disabled = n === 0;
  }
  $("bfMarkAll").addEventListener("click", () => {
    if (BRIEFINGS.every((b) => READ.has(b.id))) return;
    BRIEFINGS.forEach((b) => READ.add(b.id)); writeReadSet(READ);
    BRIEFINGS.forEach((b) => setCardRead(b.id)); syncUnread();
    toast("info", "All caught up", "Marked every briefing as read.");
  });

  // ambient auto-read: an unread card that dwells in view breathes its sage
  // accent, then marks itself read. Scroll away before it settles and it stays
  // unread (breathes again next time it's in view). No explicit click needed.
  // Measured against the viewport (not IntersectionObserver ratio) so a hero
  // card taller than the viewport still qualifies once it fills most of it.
  const breatheTimers = new Map();
  const BREATHE_MS = 4600; // ~2 slow breaths (2.4s cycle) before it settles to read
  function startBreathe(el, id) {
    if (breatheTimers.has(id)) return;
    el.classList.add("bf-breathing");
    breatheTimers.set(id, setTimeout(() => { breatheTimers.delete(id); el.classList.remove("bf-breathing"); markRead(id); }, BREATHE_MS));
  }
  function cancelBreathe(el, id) {
    const t = breatheTimers.get(id); if (t) { clearTimeout(t); breatheTimers.delete(id); el.classList.remove("bf-breathing"); }
  }
  function checkVisible() {
    const mr = main.getBoundingClientRect();
    document.querySelectorAll("#bfOk [data-bid]").forEach((el) => {
      const id = el.dataset.bid; if (!id || READ.has(id)) return;
      const r = el.getBoundingClientRect();
      const vis = Math.max(0, Math.min(r.bottom, mr.bottom) - Math.max(r.top, mr.top));
      const frac = vis / Math.max(1, Math.min(r.height, mr.height));
      // in view enough if most of the card shows, OR it fills most of the viewport
      if (frac >= 0.55 || vis >= mr.height * 0.62) startBreathe(el, id); else cancelBreathe(el, id);
    });
  }
  let rafPending = false;
  function onScrollCheck() { if (rafPending) return; rafPending = true; requestAnimationFrame(() => { rafPending = false; checkVisible(); }); }
  let readBound = false;
  function observeForRead() {
    breatheTimers.forEach((t) => clearTimeout(t)); breatheTimers.clear();
    requestAnimationFrame(checkVisible);
    if (!readBound) { readBound = true; main.addEventListener("scroll", onScrollCheck, { passive: true }); window.addEventListener("resize", onScrollCheck); }
  }

  // ----- horizontal scroller edge-fade affordance -----
  function updateScroller(sc) {
    const row = sc.querySelector(".bf-tilerow"); if (!row) return;
    const overflow = row.scrollWidth - row.clientWidth > 2;
    sc.classList.remove("scr-start", "scr-mid", "scr-end");
    if (!overflow) return;
    const atStart = row.scrollLeft <= 1;
    const atEnd = row.scrollLeft >= row.scrollWidth - row.clientWidth - 1;
    sc.classList.add(atStart ? "scr-start" : atEnd ? "scr-end" : "scr-mid");
  }
  function wireScrollers() {
    document.querySelectorAll(".bf-tilescroll").forEach((sc) => {
      const row = sc.querySelector(".bf-tilerow");
      updateScroller(sc);
      if (!row.__wired) { row.__wired = true; row.addEventListener("scroll", () => updateScroller(sc), { passive: true }); }
    });
  }
  window.addEventListener("resize", () => document.querySelectorAll(".bf-tilescroll").forEach(updateScroller));

  // ================= STATE MACHINE =================
  const STATES = ["bfLoading", "bfOk", "bfNoKey", "bfEmpty", "bfFail"];
  function showState(name) {
    STATES.forEach((s) => { const el = $(s); if (el) el.style.display = s === name ? "" : "none"; });
    // mark-all + the unread count are only meaningful in the ok state
    $("bfMarkAll").style.display = name === "bfOk" ? "" : "none";
    if (name === "bfOk") { render(); requestAnimationFrame(() => document.querySelectorAll(".bf-tilescroll").forEach(updateScroller)); }
    else { if (metaEl) metaEl.innerHTML = "Last 7 days"; }
  }
  $("bfFailRetry").addEventListener("click", () => { showState("bfLoading"); setTimeout(() => showState(hasKey() ? "bfOk" : "bfNoKey"), 600); });

  // ================= INIT =================
  renderNotifs(); syncBell(); syncKeyState();
  const params = new URLSearchParams(location.search);
  // ?reset (or ?fresh) replays the unread → breathe demo: clears read state so
  // today's briefings come back unread on load.
  if (params.has("reset") || params.has("fresh")) {
    localStorage.removeItem(READ_KEY);
    READ = new Set(BRIEFINGS.filter((b) => b.dayKey !== "today").map((b) => b.id));
    writeReadSet(READ);
  }
  const forced = params.get("state");
  const STATE_MAP = { loading: "bfLoading", empty: "bfEmpty", fail: "bfFail", nokey: "bfNoKey", ok: "bfOk" };
  if (forced && STATE_MAP[forced]) {
    showState(STATE_MAP[forced]);
  } else if (!hasKey()) {
    showState("bfNoKey");
  } else {
    showState("bfLoading");
    setTimeout(() => showState("bfOk"), 560);
  }
})();
