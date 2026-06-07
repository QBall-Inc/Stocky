/* Stocky — Settings logic (vanilla, self-contained).
   Owns the BYO-key store and reuses the locked island chrome behaviour
   (theme, dock search/add, floating Ask-Stocky chat, scrim, notifications,
   toasts, grounding tooltips, disclaimer). The four sections — key,
   notification prefs, conversation history, account — compose the DS
   component layer. State is persisted to localStorage so the chat surfaces
   on every other screen gate on what Settings does here.
     stocky-key          → the gate the chat reads (any non-null = AI on)
     stocky-key-cleared  → set on remove so detail/dashboard don't re-seed demo
     stocky-key-meta      → { last4, validatedAt, status } for the masked display */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  // ---------- Stocky CRT icon ----------
  const svgTpl = $("stocky-tpl").content.querySelector("svg");
  document.querySelectorAll("[data-stocky]").forEach((s) => s.appendChild(svgTpl.cloneNode(true)));

  // ---------- Theme (shared key, dark default) ----------
  const root = document.documentElement;
  root.setAttribute("data-theme", localStorage.getItem("stocky-theme") || "dark");
  $("theme").addEventListener("click", () => {
    const next = (root.getAttribute("data-theme") || "dark") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next); localStorage.setItem("stocky-theme", next);
  });

  // ---------- helpers ----------
  const fmt = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dirClass = (v) => (v > 0.05 ? "up" : v < -0.05 ? "down" : "flat");
  const signPct = (v) => (v > 0 ? "+" : "") + Number(v).toFixed(1) + "%";
  function fmtTime(d) {
    d = d || new Date();
    const mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getMonth()];
    let h = d.getHours(); const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12;
    const m = String(d.getMinutes()).padStart(2, "0");
    return d.getDate() + " " + mon + " " + d.getFullYear() + " · " + h + ":" + m + ap;
  }

  // ================= TOASTS (canonical DS .toast) =================
  const toastStack = $("toastStack");
  const TOAST_ICON = {
    success: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21.8 10A10 10 0 1 1 17 3.3"/><path d="m9 11 3 3L22 4"/></svg>',
    info: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
    warning: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    error: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>'
  };
  const TOAST_ALIAS = { success: "success", info: "info", warn: "warning", warning: "warning", error: "error" };
  function toast(kind, title, msg) {
    const k = TOAST_ALIAS[kind] || "info";
    const el = document.createElement("div");
    el.className = "toast toast--" + k; el.setAttribute("role", k === "error" ? "alert" : "status");
    el.innerHTML = '<span class="toast__icon">' + TOAST_ICON[k] + '</span>' +
      '<div class="toast__body"><p class="toast__title">' + title + '</p><p class="toast__msg">' + msg + '</p></div>' +
      '<button class="toast__x" aria-label="Dismiss"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>';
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

  // ================= DATASET (for dock search/add + chat answers) =================
  const DATA = [
    { sym: "NVDA", co: "NVIDIA Corp.", last: 1024.88, day: 8.4, wk: 12.1, alert: "▲ +5% today" },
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
    const day = +(((seed % 9) - 4) + 0.3).toFixed(1);
    const last = +(60 + (seed * 9.37) % 480).toFixed(2);
    return { sym, co, last, day, wk: +(((seed % 13) - 6) + 0.5).toFixed(1), alert: null };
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
      '<span class="sresult__last">' + fmt(d.last) + '</span>' +
      '<span class="sresult__day ' + dc + '">' + signPct(d.day) + '</span>' + action + '</div>';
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
    searchResults.innerHTML = items.length ? items.map((it) => resultRow(it, false)).join("") : '<div class="sresult-empty">No tickers match “' + q + '”.</div>';
    if (items.length) wireResults(searchResults, false);
  }
  searchInput.addEventListener("input", renderSearch);
  const dockAddInput = $("dockAddInput"), dockAddList = $("dockAddList");
  function renderDockAdd() {
    const q = dockAddInput.value, idle = !q.trim();
    const hint = $("dockAddHint"); if (hint) hint.style.display = idle ? "" : "none";
    const items = idle ? POPULAR.map((s) => { const e = CATALOG.find(([x]) => x === s); return { sym: s, co: e ? e[1] : s }; }) : searchAll(q);
    dockAddList.innerHTML = items.length ? items.map((it) => resultRow(it, true)).join("") : '<div class="sresult-empty">No tickers match “' + q.trim() + '”.</div>';
    if (items.length) wireResults(dockAddList, true);
  }
  dockAddInput.addEventListener("input", renderDockAdd);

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
    const listEl = $("notifList");
    listEl.innerHTML = NOTIFS.map((nt, i) => {
      const markCls = nt.brief ? "notif__mark--brief" : "notif__mark--" + nt.kind;
      const itemCls = "notif__item" + (nt.unread ? " notif__item--unread" : "") + (nt.brief ? " notif__item--brief" : "");
      return '<div class="' + itemCls + '" data-n="' + i + '"><span class="notif__mark ' + markCls + '">' + (markSvg[nt.kind] || markSvg.brief) + '</span><div><div class="notif__txt">' + nt.html + '</div><span class="notif__time">' + nt.time + '</span></div></div>';
    }).join("");
    listEl.querySelectorAll(".notif__item").forEach((el) => el.addEventListener("click", () => {
      const nt = NOTIFS[+el.dataset.n]; nt.unread = false; syncBell(); closeAll();
      if (nt.sym) location.href = "stocks/" + nt.sym + ".html";
      else location.href = "dashboard.html";
    }));
  }
  function syncBell() {
    const unread = NOTIFS.filter((n) => n.unread).length;
    const badge = $("bellCount"); badge.textContent = unread; badge.style.display = unread ? "" : "none";
  }
  $("markAllRead").addEventListener("click", (e) => { e.stopPropagation(); NOTIFS.forEach((n) => (n.unread = false)); syncBell(); renderNotifs(); });

  // ================= OVERLAYS: scrim + popovers =================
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

  // island + top bar hide on scroll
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

  // ================= GENERIC CONFIRM MODAL =================
  const confirmModal = $("confirmModal");
  let confirmFn = null, confirmLastFocus = null;
  function openConfirm(opts) {
    $("cfTitle").textContent = opts.title;
    $("cfBody").innerHTML = opts.body;
    const yes = $("cfConfirm"); yes.textContent = opts.confirmLabel || "Confirm";
    yes.className = "btn " + (opts.danger === false ? "btn--primary" : "btn--destructive");
    confirmFn = opts.onConfirm; confirmLastFocus = document.activeElement;
    confirmModal.classList.add("open"); syncOverlays();
    setTimeout(() => yes.focus(), 30);
  }
  function closeConfirm() {
    confirmModal.classList.remove("open"); confirmFn = null; syncOverlays();
    if (confirmLastFocus && confirmLastFocus.focus) try { confirmLastFocus.focus(); } catch (e) {}
  }
  $("cfConfirm").addEventListener("click", () => { const fn = confirmFn; closeConfirm(); if (fn) fn(); });
  document.querySelectorAll("[data-close-confirm]").forEach((b) => b.addEventListener("click", closeConfirm));
  confirmModal.addEventListener("click", (e) => { if (e.target === confirmModal) closeConfirm(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (confirmModal.classList.contains("open")) { closeConfirm(); return; }
    if (discModal.classList.contains("open")) { closeDisc(); return; }
    closeAll();
  });

  // ================= SECTION A — BYO KEY (store owner) =================
  const K_KEY = "stocky-key", K_CLEARED = "stocky-key-cleared", K_META = "stocky-key-meta";
  // centralized 4-state copy (shared mapping the conversation panel mirrors)
  const BYO = {
    ok:              { kind: "success", badge: "Valid",        bcls: "badge--up",   ic: "is-ok",   title: "Your key is valid and saved.", msg: "Ask Stocky and briefings are on." },
    invalid:         { kind: "error",   badge: "Rejected",     bcls: "badge--down", ic: "is-err",  title: "That key was rejected by your provider.", msg: "Check it and try again — make sure you pasted the whole key." },
    rate_limited:    { kind: "warning", badge: "Rate-limited", bcls: "badge--warn", ic: "is-warn", title: "Your provider rate-limited the check.", msg: "Try again shortly — the key wasn't changed." },
    provider_outage: { kind: "warning", badge: "Provider down", bcls: "badge--warn", ic: "is-warn", title: "Your provider seems to be having issues.", msg: "Try again later — the key wasn't changed." }
  };
  function readMeta() { try { return JSON.parse(localStorage.getItem(K_META)) || null; } catch (e) { return null; } }
  function hasKey() { return localStorage.getItem(K_KEY) !== null; }

  const elKeySet = $("keySet"), elKeyEmpty = $("keyEmpty"), elKeyForm = $("keyForm");
  const elFp = $("keyFp"), elBadge = $("keyBadge"), elMeta = $("keyMeta"), elStatusIc = $("keyStatusIc");
  const elKeyInput = $("keyInput"), elKeySave = $("keySave"), elKeyCancel = $("keyCancel");
  const elKeyErr = $("keyErr"), elKeyErrTxt = $("keyErrTxt"), elKeyResult = $("keyResult"), elNavKey = $("navKeyState");
  const KEY_IC = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>';

  function renderKey() {
    const set = hasKey();
    elKeySet.style.display = set ? "" : "none";
    elKeyEmpty.style.display = set ? "none" : "";
    elNavKey.textContent = set ? "On" : "Off";
    elNavKey.className = "set-nav__badge " + (set ? "is-on" : "is-off");
    if (set) {
      let meta = readMeta();
      if (!meta) { meta = { last4: "a7Q4", validatedAt: new Date().toISOString(), status: "ok" }; localStorage.setItem(K_META, JSON.stringify(meta)); }
      const status = meta.status || "ok", s = BYO[status] || BYO.ok;
      elFp.textContent = "sk-ant-•••••••••••••••••••" + meta.last4;
      elBadge.className = "badge " + s.bcls; elBadge.textContent = s.badge;
      elStatusIc.className = "keyrow__ic " + s.ic; elStatusIc.innerHTML = KEY_IC;
      const when = meta.validatedAt ? fmtTime(new Date(meta.validatedAt)) : "—";
      elMeta.textContent = status === "ok" ? "Last validated " + when : "Last check: " + s.badge.toLowerCase() + " · " + when;
      renderUsage();
      // form is hidden in the set state until "Change key"
      if (!elKeyForm.dataset.forceOpen) elKeyForm.classList.remove("is-open");
      elKeyCancel.style.display = "";
    } else {
      elKeyForm.classList.add("is-open"); // no-key: form is the primary affordance
      elKeyCancel.style.display = "none";
      elKeyResult.innerHTML = "";
    }
    syncKeyState();
  }

  // token usage meter (live-ish: grows as you chat)
  function usageTokens() { return Math.max(0, parseInt(localStorage.getItem("stocky-usage") || "128000", 10) || 0); }
  function renderUsage() {
    const t = usageTokens(), cap = 1000000;
    const k = (n) => n >= 1000 ? (n / 1000 < 1000 ? Math.round(n / 1000) + "k" : (n / 1000000).toFixed(1) + "M") : String(n);
    $("usageVal").textContent = k(t) + " / 1M";
    $("usageFill").style.width = Math.min(100, (t / cap) * 100) + "%";
  }
  $("usageConsole").addEventListener("click", (e) => { e.preventDefault(); toast("info", "Provider console", "In a live instance this opens your model provider's billing console."); });

  function showKeyResult(status) {
    const s = BYO[status]; if (!s) { elKeyResult.innerHTML = ""; return; }
    const cls = s.kind === "success" ? "callout" : (s.kind === "warning" ? "callout callout--warn" : "callout callout--error");
    const ic = s.kind === "success" ? TOAST_ICON.success : (s.kind === "warning" ? TOAST_ICON.warning : TOAST_ICON.error);
    elKeyResult.innerHTML = '<div class="' + cls + '" role="status"><span class="callout__icon">' + ic + '</span>' +
      '<div class="callout__body"><p class="callout__title">' + s.title + '</p><p class="callout__msg">' + s.msg + '</p></div></div>';
  }
  function clientErr(msg) { if (msg) { elKeyErrTxt.textContent = msg; elKeyErr.style.display = ""; elKeyInput.classList.add("input--error"); } else { elKeyErr.style.display = "none"; elKeyInput.classList.remove("input--error"); } }
  elKeyInput.addEventListener("input", () => { if (elKeyInput.value.trim()) clientErr(null); });

  // reveal / hide
  $("keyReveal").addEventListener("click", () => {
    const b = $("keyReveal"), on = b.getAttribute("aria-pressed") === "true";
    b.setAttribute("aria-pressed", on ? "false" : "true");
    elKeyInput.type = on ? "password" : "text";
    b.setAttribute("aria-label", on ? "Show key" : "Hide key");
  });
  // change / cancel
  $("keyChange").addEventListener("click", () => {
    elKeyForm.dataset.forceOpen = "1"; elKeyForm.classList.add("is-open");
    elKeyResult.innerHTML = ""; elKeyInput.value = ""; clientErr(null);
    setTimeout(() => elKeyInput.focus(), 0);
  });
  elKeyCancel.addEventListener("click", () => {
    delete elKeyForm.dataset.forceOpen; elKeyForm.classList.remove("is-open");
    elKeyInput.value = ""; clientErr(null); elKeyResult.innerHTML = "";
  });

  // validate & save (4 BYO states + burst → throttle/outage)
  const saveTimes = [];
  function setSaving(on) {
    elKeySave.classList.toggle("btn--loading", on);
    elKeySave.disabled = on; elKeyInput.disabled = on;
    elKeySave.textContent = on ? "Validating…" : "Validate & save";
  }
  function evalResult(raw) {
    const now = Date.now(); while (saveTimes.length && now - saveTimes[0] > 6000) saveTimes.shift(); saveTimes.push(now);
    if (saveTimes.length >= 4) return "provider_outage"; // hammering the check
    if (saveTimes.length === 3) return "rate_limited";
    if (raw.length < 16 || !/^sk-/.test(raw)) return "invalid"; // obvious format failure
    return "ok";
  }
  elKeyForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = elKeyInput.value.trim();
    if (!raw) { clientErr("Enter your API key to continue."); elKeyInput.focus(); return; }
    clientErr(null); elKeyResult.innerHTML = ""; setSaving(true);
    setTimeout(() => {
      setSaving(false);
      const status = evalResult(raw);
      if (status === "ok") {
        localStorage.setItem(K_KEY, raw);
        localStorage.removeItem(K_CLEARED);
        localStorage.setItem(K_META, JSON.stringify({ last4: raw.slice(-4), validatedAt: new Date().toISOString(), status: "ok" }));
        delete elKeyForm.dataset.forceOpen; elKeyInput.value = "";
        renderKey();
        toast("success", "Key saved", "Ask Stocky and briefings are on.");
      } else {
        showKeyResult(status);
        toast(BYO[status].kind, BYO[status].badge, BYO[status].msg);
      }
    }, 850 + Math.random() * 500);
  });

  // remove (confirm)
  $("keyRemove").addEventListener("click", () => {
    openConfirm({
      title: "Remove your API key?",
      body: "Ask Stocky and briefings will switch off until you add a key again. This can’t be undone.",
      confirmLabel: "Remove key",
      onConfirm: () => {
        localStorage.removeItem(K_KEY); localStorage.removeItem(K_META);
        localStorage.setItem(K_CLEARED, "1"); // stop other screens re-seeding the demo key
        delete elKeyForm.dataset.forceOpen; elKeyInput.value = ""; elKeyResult.innerHTML = "";
        renderKey();
        toast("info", "Key removed", "Ask Stocky is off. Add a key anytime to turn it back on.");
      }
    });
  });

  // ================= SECTION B — NOTIFICATION PREFS =================
  const PREF_KEY = "stocky-notif-prefs";
  const PREF_DEFAULT = { master: true, price: true, news: true, brief: false };
  function readPrefs() { try { return Object.assign({}, PREF_DEFAULT, JSON.parse(localStorage.getItem(PREF_KEY)) || {}); } catch (e) { return Object.assign({}, PREF_DEFAULT); } }
  function writePrefs(p) { localStorage.setItem(PREF_KEY, JSON.stringify(p)); }
  const prefEls = { master: $("prefMaster"), price: $("prefPrice"), news: $("prefNews"), brief: $("prefBrief") };
  function applyPrefMute() {
    const on = prefEls.master.checked;
    $("prefSub").classList.toggle("is-muted", !on);
    ["price", "news", "brief"].forEach((k) => { prefEls[k].disabled = !on; });
  }
  function loadPrefs() {
    $("notifLoading").style.display = ""; $("notifOk").style.display = "none"; $("notifError").style.display = "none";
    setTimeout(() => {
      const p = readPrefs();
      Object.keys(prefEls).forEach((k) => { prefEls[k].checked = !!p[k]; });
      applyPrefMute();
      $("notifLoading").style.display = "none"; $("notifOk").style.display = "";
    }, 380);
  }
  Object.keys(prefEls).forEach((k) => prefEls[k].addEventListener("change", () => {
    if (k === "master") applyPrefMute();
    const p = readPrefs(); Object.keys(prefEls).forEach((kk) => { p[kk] = prefEls[kk].checked; }); writePrefs(p);
    toast("success", "Preferences saved", "Your notification settings are updated.");
  }));
  $("notifRetry").addEventListener("click", loadPrefs);

  // ================= SECTION C — CONVERSATION HISTORY =================
  const CC_KEY = "stocky-convo-count";
  function convoCount() { const v = localStorage.getItem(CC_KEY); return v === null ? 24 : parseInt(v, 10) || 0; }
  function renderHistory() {
    const n = convoCount();
    $("histOk").style.display = n > 0 ? "" : "none";
    $("histEmpty").style.display = n > 0 ? "none" : "";
    if (n > 0) {
      $("histCount").textContent = n + " conversation" + (n === 1 ? "" : "s");
      $("histMeta").textContent = "Stored on this instance since 14 May 2026";
    }
  }
  $("histDelete").addEventListener("click", () => {
    const n = convoCount();
    openConfirm({
      title: "Delete all conversations?",
      body: "This permanently clears all <b>" + n + "</b> conversation" + (n === 1 ? "" : "s") + " with Stocky on this instance. This action cannot be undone.",
      confirmLabel: "Delete all",
      onConfirm: () => {
        localStorage.setItem(CC_KEY, "0");
        renderHistory();
        toast("info", "History cleared", "All conversations were deleted from this instance.");
      }
    });
  });

  // ================= SECTION D — ACCOUNT =================
  $("acctSignout").addEventListener("click", () => { try { sessionStorage.clear(); } catch (e) {} });

  // ================= SECTION INDEX (scroll-spy) =================
  const navRows = [...document.querySelectorAll(".set-nav__row")];
  navRows.forEach((a) => a.addEventListener("click", (e) => {
    const id = a.getAttribute("data-nav"), sec = $(id); if (!sec) return;
    e.preventDefault();
    main.scrollTop = sec.offsetTop - 78;
    setActiveNav(id);
  }));
  function setActiveNav(id) { navRows.forEach((a) => a.classList.toggle("is-active", a.getAttribute("data-nav") === id)); }
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) setActiveNav(en.target.id); });
    }, { root: main, rootMargin: "-30% 0px -60% 0px", threshold: 0 });
    document.querySelectorAll(".set-card").forEach((s) => io.observe(s));
  }

  // ================= AI CHAT (locked surface, key-gated) =================
  const chatBody = $("chatBody"), chatInput = $("chatInput"), chatSend = $("chatSend");
  const chatComposer = $("chatComposer"), chatKeyPrompt = $("chatKeyPrompt"), chatErrors = $("chatErrors"), chatEmpty = $("chatEmpty");
  function syncKeyState() {
    const ok = hasKey();
    chatComposer.style.display = ok ? "" : "none";
    chatKeyPrompt.style.display = ok ? "none" : "";
    const seeded = chatBody.querySelector(".turn");
    if (chatEmpty) chatEmpty.style.display = ok && !seeded ? "" : "none";
  }
  $("chatKeyJump").addEventListener("click", () => {
    closeAll();
    const sec = $("sec-key"); main.scrollTop = sec.offsetTop - 78; setActiveNav("sec-key");
    setTimeout(() => elKeyInput.focus(), 60);
  });

  const GW_SOURCE = '<span class="gwrap" tabindex="0"><span class="ground-wave ground-wave--source" style="font-family:var(--font-ui);font-size:11px">[source]</span><span class="gtip gtip--cited gtip--below gtip--alignL"><span class="gtip__k">Source</span>Live last-sale quote from the market data feed. <span class="gtip__src">Nasdaq · 30 May 3:42pm ET</span></span></span>';
  function answerFor(msg) {
    const m = msg.toUpperCase();
    const hit = DATA.find((d) => m.includes(d.sym) || m.includes(d.co.toUpperCase().split(" ")[0]));
    if (/\b(BUY|SELL|SHOULD I|WORTH|INVEST)\b/.test(m)) {
      return "<p>I can’t tell you whether to buy or sell — Stocky isn’t financial advice. I can show you the data, though: " + (hit ? "<b>" + hit.sym + "</b> is " + (hit.day >= 0 ? "up" : "down") + " <span class='" + (hit.day >= 0 ? "n-up" : "n-down") + "'>" + signPct(hit.day) + "</span> today." : "ask me about any ticker on your watchlist.") + "</p>";
    }
    if (hit) {
      const dc = hit.day >= 0 ? "n-up" : "n-down";
      return "<p><b style=\"color:var(--text-primary)\">" + hit.sym + "</b> is at <span class=\"" + dc + "\">" + fmt(hit.last) + "</span>, " + (hit.day >= 0 ? "up" : "down") + " <span class=\"" + dc + "\">" + signPct(hit.day) + "</span> today and <span class=\"" + dc + "\">" + signPct(hit.wk) + "</span> on the week " + GW_SOURCE + ". " + (hit.alert ? "Your alert: " + hit.alert + "." : "No alerts set.") + "</p>";
    }
    return "<p>I track your watchlist of " + DATA.length + " symbols. Ask me about any of them — say <b style=\"color:var(--text-primary)\">" + DATA[0].sym + "</b> — or about an alert or your morning briefing.</p>";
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
    if (who === "you") { turn.innerHTML = '<span class="pre-you">you&nbsp;›</span><span class="t-you"></span>'; turn.querySelector(".t-you").textContent = text; }
    else { turn.innerHTML = '<span class="pre-bot">stocky&nbsp;›</span><div class="t-bot">' + html + FB + '</div>'; }
    chatBody.append(sep, turn); bindFeedback(turn); return turn;
  }
  function appendThinking() {
    const sep = document.createElement("hr"); sep.className = "term__sep";
    const turn = document.createElement("div"); turn.className = "turn";
    turn.innerHTML = '<span class="pre-bot">stocky&nbsp;›</span><div class="t-bot"><span class="term__thinking">formulating a response…<span class="cursor"></span></span></div>';
    const wrap = document.createElement("div"); wrap.append(sep, turn); chatBody.append(wrap); return wrap;
  }
  function bindFeedback(scope) {
    scope.querySelectorAll(".fb").forEach((g) => {
      const btns = g.querySelectorAll(".fb-btn[aria-label='Good response'], .fb-btn[aria-label='Bad response']");
      btns.forEach((btn) => btn.addEventListener("click", () => {
        const on = btn.getAttribute("aria-pressed") === "true";
        btns.forEach((x) => x.setAttribute("aria-pressed", "false"));
        btn.setAttribute("aria-pressed", on ? "false" : "true");
        if (!on && !g.querySelector(".fb-note")) { const note = document.createElement("span"); note.className = "fb-note"; note.textContent = "Thanks — noted."; g.appendChild(note); setTimeout(() => note.remove(), 2400); }
      }));
      const copy = g.querySelector(".fb-btn--copy");
      if (copy) copy.addEventListener("click", () => {
        const t = g.closest(".t-bot"); const txt = t ? t.innerText.replace(/\s+$/, "") : "";
        if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
        copy.setAttribute("aria-pressed", "true"); setTimeout(() => copy.setAttribute("aria-pressed", "false"), 1200);
      });
    });
  }
  const ERR_FRAMES = {
    rate: { cls: "callout--warn", title: "Rate-limited", msg: "It seems your model provider is throttling requests. Try again in a bit." }
  };
  function showChatError(kind, retryFn) {
    const f = ERR_FRAMES[kind];
    chatErrors.innerHTML = '<div class="callout ' + f.cls + '" role="alert"><span class="callout__icon">' + TOAST_ICON.warning + '</span>' +
      '<div class="callout__body"><p class="callout__title">' + f.title + '</p><p class="callout__msg">' + f.msg + '</p></div>' +
      '<button class="callout__dismiss" id="errRetry" type="button">Try again</button></div>';
    $("errRetry").addEventListener("click", () => { chatErrors.innerHTML = ""; if (retryFn) retryFn(); });
  }
  let sendTimes = [];
  function bumpUsage(msg) {
    const add = 380 + Math.round((msg.length + 120) * 6 + Math.random() * 400);
    localStorage.setItem("stocky-usage", String(usageTokens() + add));
    if (hasKey()) renderUsage();
  }
  function respond(msg) {
    const thinking = appendThinking(); chatBody.scrollTop = chatBody.scrollHeight;
    setTimeout(() => { thinking.remove(); appendTurn("bot", answerFor(msg)); placeAllTips(); bumpUsage(msg); chatBody.scrollTop = chatBody.scrollHeight; }, 1050 + Math.random() * 500);
  }
  function chatSubmit() {
    const msg = chatInput.value.trim(); if (!msg) return;
    if (!hasKey()) { syncKeyState(); return; }
    appendTurn("you", null, msg);
    chatInput.value = ""; autoGrow();
    const now = Date.now(); sendTimes = sendTimes.filter((t) => now - t < 9000); sendTimes.push(now);
    chatErrors.innerHTML = "";
    if (sendTimes.length >= 4) { const thinking = appendThinking(); setTimeout(() => { thinking.remove(); showChatError("rate", () => respond(msg)); chatBody.scrollTop = chatBody.scrollHeight; }, 700); return; }
    respond(msg);
  }
  const autoGrow = () => { chatInput.style.height = "auto"; chatInput.style.height = chatInput.scrollHeight + "px"; };
  chatInput.addEventListener("input", autoGrow);
  chatInput.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); chatSubmit(); } });
  chatSend.addEventListener("click", chatSubmit);

  // ================= INIT =================
  renderNotifs(); syncBell();
  renderKey();
  loadPrefs();
  renderHistory();
  placeAllTips();
  // honor a #sec- hash on load (e.g. the "API key" menu deep-link)
  if (location.hash && $(location.hash.slice(1))) {
    const sec = $(location.hash.slice(1));
    setTimeout(() => { main.scrollTop = sec.offsetTop - 78; setActiveNav(sec.id); }, 0);
  } else setActiveNav("sec-key");
})();
