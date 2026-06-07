/* Stocky — Alerts (/alerts) placeholder logic (vanilla, self-contained).
   Reuses the locked island chrome (theme, dock search/add, key-gated Ask-Stocky
   chat, scrim, notifications, toasts, grounding tooltips, disclaimer). The body
   is a calm coming-soon plus a LIVE, read-only summary of alerts the user has
   already set (read from localStorage['stocky-alerts']), each linking back to the
   stock where it's managed. No create/edit here — that lives on stock detail.   */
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
    el.className = "toast toast--" + k; el.setAttribute("role", "status");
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

  // ================= DATASET (dock search/add + chat answers) =================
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
    { kind: "down", unread: true, html: "<b>TSLA</b> price alert fired \u2014 below <span class='notif__num'>180.00</span>.", time: "26 min ago", sym: "TSLA" },
    { kind: "up", unread: true, html: "<b>NVDA</b> crossed <span class='notif__num'>+5%</span> today.", time: "2 hr ago", sym: "NVDA" },
    { kind: "brief", unread: false, html: "<b>Morning briefing</b> ready \u2014 your watchlist is up 1.8% pre-open.", time: "today", brief: true }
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
      else if (nt.brief) location.href = "briefings.html";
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

  // ================= AI CHAT (key-gated) =================
  const chatBody = $("chatBody"), chatInput = $("chatInput"), chatSend = $("chatSend");
  const chatComposer = $("chatComposer"), chatKeyPrompt = $("chatKeyPrompt"), chatErrors = $("chatErrors"), chatEmpty = $("chatEmpty");
  const hasKey = () => localStorage.getItem("stocky-key") !== null;
  function syncKeyState() {
    const ok = hasKey();
    chatComposer.style.display = ok ? "" : "none";
    chatKeyPrompt.style.display = ok ? "none" : "";
    if (chatEmpty) chatEmpty.style.display = ok && !chatBody.querySelector(".turn") ? "" : "none";
  }
  const GW_SRC = '<span class="gwrap" tabindex="0"><span class="ground-wave ground-wave--source" style="font-family:var(--font-ui);font-size:11px">[source]</span><span class="gtip gtip--cited gtip--below gtip--alignL"><span class="gtip__k">Source</span>Live last-sale quote from the market data feed. <span class="gtip__src">Nasdaq \u00B7 30 May 3:42pm ET</span></span></span>';
  function answerFor(msg) {
    const m = msg.toUpperCase();
    const hit = DATA.find((d) => m.includes(d.sym) || m.includes(d.co.toUpperCase().split(" ")[0]));
    if (/\b(BUY|SELL|SHOULD I|WORTH|INVEST)\b/.test(m)) {
      return "<p>I can\u2019t tell you whether to buy or sell \u2014 Stocky isn\u2019t financial advice. I can show you the data, though: " + (hit ? "<b>" + hit.sym + "</b> is " + (hit.day >= 0 ? "up" : "down") + " <span class='" + (hit.day >= 0 ? "n-up" : "n-down") + "'>" + signPct(hit.day) + "</span> today." : "ask me about any ticker on your watchlist.") + "</p>";
    }
    if (hit) {
      const dc = hit.day >= 0 ? "n-up" : "n-down";
      return "<p><b style=\"color:var(--text-primary)\">" + hit.sym + "</b> is at <span class=\"" + dc + "\">" + fmt(hit.last) + "</span>, " + (hit.day >= 0 ? "up" : "down") + " <span class=\"" + dc + "\">" + signPct(hit.day) + "</span> today and <span class=\"" + dc + "\">" + signPct(hit.wk) + "</span> on the week " + GW_SRC + ". " + (hit.alert ? "Your alert: " + hit.alert.replace(/[\u25B2\u25BC]\s*/, "") + "." : "No alerts set.") + "</p>";
    }
    return "<p>I track your watchlist of " + DATA.length + " symbols. Ask me about any of them \u2014 say <b style=\"color:var(--text-primary)\">" + DATA[0].sym + "</b> \u2014 or about an alert or your briefing.</p>";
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

  // ================= ALERTS SUMMARY (read-only, from the shared store) =================
  const AL_KEY = "stocky-alerts";
  function readAlerts() { try { return JSON.parse(localStorage.getItem(AL_KEY)) || {}; } catch (e) { return {}; } }
  function summarize(a) {
    if (a.type === "price_threshold") return (a.config.direction === "below" ? "Below " : "Above ") + "$" + Number(a.config.threshold).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (a.type === "percent_move") return "\u00B1" + a.config.pct + "% day move";
    if (a.type === "news_volume_spike") return a.config.multiplier + "\u00D7 news spike";
    return "Alert";
  }
  function renderAlertsSummary() {
    const store = readAlerts();
    const tickers = Object.keys(store).filter((t) => (store[t] || []).length).sort();
    const total = tickers.reduce((n, t) => n + store[t].length, 0);
    if (!total) { $("alSummary").style.display = "none"; $("alEmpty").style.display = ""; return; }
    $("alEmpty").style.display = "none"; $("alSummary").style.display = "";
    $("alCount").textContent = total + " alert" + (total === 1 ? "" : "s") + " \u00B7 " + tickers.length + " stock" + (tickers.length === 1 ? "" : "s");
    $("alRows").innerHTML = tickers.map((t) => {
      const chips = store[t].map((a) => {
        const muted = a.enabled === false;
        return '<span class="al-chip' + (muted ? " al-chip--muted" : "") + '"><span class="al-chip__dot"></span>' + summarize(a) + (muted ? " \u00B7 muted" : "") + '</span>';
      }).join("");
      return '<a class="al-row" href="stocks/' + t + '.html">' +
        '<span class="al-row__sym">' + t + '</span>' +
        '<span class="al-row__chips">' + chips + '</span>' +
        '<span class="al-row__go"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span></a>';
    }).join("");
  }

  // ================= INIT =================
  renderNotifs(); syncBell(); syncKeyState();
  renderAlertsSummary();
  placeAllTips();
})();
