/* Stocky — Alert-configuration modal (spec 05), shared module.
   Self-injects its DOM and is driven through window.StockyAlerts:
     .open({ ticker, alertId?, onChange? })   open create/edit
     .list(ticker) / .count(ticker)           read the per-ticker store
     .summarize(alert)                         short human label for chips
   Store: localStorage['stocky-alerts'] = { TICKER: AlertEnvelope[] }.
   AlertEnvelope = { id, ticker, type, config, enabled, createdAt }  (NO updatedAt).
   Type is immutable on edit. Numeric fields must be strictly > 0.       */
(function () {
  "use strict";

  const LS_KEY = "stocky-alerts";
  const $ = (sel, root) => (root || document).querySelector(sel);

  // ---- type catalogue ----
  const ICONS = {
    price: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20"/><path d="M17 7H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
    pct: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>',
    news: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0V9h4"/><path d="M14 8H9"/><path d="M14 12H9"/><path d="M14 16H9"/></svg>',
    lock: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    warn: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>',
    err: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>'
  };
  const TYPES = {
    price_threshold:   { key: "price", title: "Price threshold", desc: "Alert when the price crosses a level you set." },
    percent_move:      { key: "pct",   title: "Percent move",    desc: "Alert when the price moves sharply in a single day." },
    news_volume_spike: { key: "news",  title: "News-volume spike", desc: "Alert when news activity for the ticker spikes." }
  };

  // ---- store ----
  function readStore() { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (e) { return {}; } }
  function writeStore(s) { localStorage.setItem(LS_KEY, JSON.stringify(s)); }
  function list(ticker) { return (readStore()[ticker] || []).slice(); }
  function count(ticker) { return (readStore()[ticker] || []).length; }
  function upsert(env) {
    const s = readStore(); const arr = s[env.ticker] || (s[env.ticker] = []);
    const i = arr.findIndex((a) => a.id === env.id);
    if (i >= 0) arr[i] = env; else arr.push(env);
    writeStore(s); return env;
  }
  function remove(ticker, id) {
    const s = readStore(); if (!s[ticker]) return;
    s[ticker] = s[ticker].filter((a) => a.id !== id); writeStore(s);
  }
  const uid = () => "al_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function summarize(a) {
    if (a.type === "price_threshold") return (a.config.direction === "below" ? "Below " : "Above ") + "$" + Number(a.config.threshold).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (a.type === "percent_move") return "\u00B1" + a.config.pct + "% day move";
    if (a.type === "news_volume_spike") return a.config.multiplier + "\u00D7 news spike";
    return "Alert";
  }

  // ---- toast (defer to a host toast if present, else build the DS .toast) ----
  function hostToast(kind, title, msg) {
    if (window.StockyHost && typeof window.StockyHost.toast === "function") { window.StockyHost.toast(kind, title, msg); return; }
    let stack = $("#toastStack");
    if (!stack) { stack = document.createElement("div"); stack.id = "toastStack"; stack.className = "toast-stack"; document.querySelector(".shell, body").appendChild(stack); }
    const ICON = {
      success: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21.8 10A10 10 0 1 1 17 3.3"/><path d="m9 11 3 3L22 4"/></svg>',
      info: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>'
    };
    const el = document.createElement("div"); el.className = "toast toast--" + kind; el.setAttribute("role", "status");
    el.innerHTML = '<span class="toast__icon">' + (ICON[kind] || ICON.info) + '</span><div class="toast__body"><p class="toast__title">' + title + '</p><p class="toast__msg">' + msg + '</p></div><button class="toast__x" aria-label="Dismiss"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>';
    const close = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 280); };
    el.querySelector(".toast__x").addEventListener("click", close);
    stack.appendChild(el); setTimeout(close, 5200);
  }

  // ---- inject markup ----
  function typeCard(typeId) {
    const t = TYPES[typeId];
    return '<button class="am-type" type="button" data-type="' + typeId + '">' +
      '<span class="am-type__ic">' + ICONS[t.key] + '</span>' +
      '<span><span class="am-type__t">' + t.title + '</span><span class="am-type__d">' + t.desc + '</span></span>' +
      '<span class="am-type__radio"></span></button>';
  }
  const wrap = document.createElement("div");
  wrap.innerHTML =
    '<div class="am-overlay" id="amOverlay" role="presentation">' +
      '<div class="modal am-modal" role="dialog" aria-modal="true" aria-labelledby="amTitle">' +
        '<div class="modal__head"><div><h4 class="modal__title" id="amTitle">New alert</h4>' +
          '<p class="modal__sub" id="amSub">Get notified without watching the chart.</p></div>' +
          '<button class="modal__x" id="amClose" type="button" aria-label="Close"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>' +
        '<div class="modal__body">' +
          '<div><p class="am-section-k">Alert type</p>' +
            '<div class="am-types" id="amTypes">' + Object.keys(TYPES).map(typeCard).join("") + '</div>' +
            '<p class="am-lockhint">' + ICONS.lock + 'To change the alert type, delete this alert and create a new one.</p>' +
          '</div>' +
          '<div class="am-fields" id="amFields">' +
            // price_threshold
            '<div class="am-fieldgroup" data-grp="price_threshold">' +
              '<div class="am-row"><span class="am-label">Direction</span>' +
                '<span class="segmented am-dir" id="amDir" role="group" aria-label="Direction">' +
                  '<button type="button" data-dir="above" aria-pressed="true">Above</button>' +
                  '<button type="button" data-dir="below" aria-pressed="false">Below</button></span></div>' +
              '<div class="am-row"><label class="am-label" for="amThreshold">Threshold price <span style="color:var(--data-down)">*</span></label>' +
                '<span class="am-num am-num--prefix"><span class="am-affix">$</span>' +
                '<input class="input num" id="amThreshold" inputmode="decimal" placeholder="180.00" autocomplete="off"></span>' +
                '<span class="am-err" data-err="amThreshold">' + ICONS.warn + '<span></span></span></div>' +
            '</div>' +
            // percent_move
            '<div class="am-fieldgroup" data-grp="percent_move">' +
              '<div class="am-row"><label class="am-label" for="amPct">Percent move <span style="color:var(--data-down)">*</span></label>' +
                '<span class="am-num am-num--suffix"><input class="input num" id="amPct" inputmode="decimal" placeholder="5" autocomplete="off"><span class="am-affix">%</span></span>' +
                '<span class="am-help">Triggers when the price moves at least this much in a single day, up or down.</span>' +
                '<span class="am-err" data-err="amPct">' + ICONS.warn + '<span></span></span></div>' +
            '</div>' +
            // news_volume_spike
            '<div class="am-fieldgroup" data-grp="news_volume_spike">' +
              '<div class="am-row"><label class="am-label" for="amMult">Spike multiplier <span style="color:var(--data-down)">*</span></label>' +
                '<span class="am-num am-num--suffix"><input class="input num" id="amMult" inputmode="decimal" placeholder="3" autocomplete="off"><span class="am-affix">\u00D7</span></span>' +
                '<span class="am-help" id="amMultHelp">How many times the normal daily news volume counts as a spike. 3 means 3\u00D7 the rolling average.</span>' +
                '<span class="am-err" data-err="amMult">' + ICONS.warn + '<span></span></span></div>' +
            '</div>' +
          '</div>' +
          '<div class="am-enable"><span class="am-enable__txt"><span class="am-enable__t">Alert enabled</span>' +
            '<span class="am-enable__d">Mute without deleting by turning this off.</span></span>' +
            '<label class="switch"><input type="checkbox" id="amEnabled" checked><span class="switch__ui"></span></label></div>' +
          '<div class="am-saveerr" id="amSaveErr"></div>' +
        '</div>' +
        '<div class="modal__foot am-foot">' +
          '<button class="btn btn--destructive am-delete" id="amDelete" type="button">Delete</button>' +
          '<button class="btn btn--ghost" id="amCancel" type="button">Cancel</button>' +
          '<button class="btn btn--primary" id="amSave" type="button" disabled>Save alert</button>' +
        '</div>' +
      '</div>' +
      // nested confirm-delete
      '<div class="am-confirm" id="amConfirm" role="presentation">' +
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="amCfTitle">' +
          '<div class="modal__head"><div><h4 class="modal__title" id="amCfTitle">Delete this alert?</h4></div></div>' +
          '<div class="modal__body" id="amCfBody">This can\u2019t be undone.</div>' +
          '<div class="modal__foot"><button class="btn btn--ghost" id="amCfCancel" type="button">Keep alert</button>' +
            '<button class="btn btn--destructive" id="amCfYes" type="button">Delete alert</button></div>' +
        '</div>' +
      '</div>' +
    '</div>';
  function mount() { (document.querySelector(".shell") || document.body).appendChild(wrap.firstChild); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();

  // ---- runtime ----
  let cur = null;          // { ticker, alertId, onChange }
  let curType = "price_threshold";
  let dir = "above";
  let dirty = false, saving = false, lastFocus = null;
  const saveTimes = [];

  const el = {};
  function bind() {
    el.overlay = $("#amOverlay"); el.modal = $(".am-modal", el.overlay);
    el.title = $("#amTitle"); el.sub = $("#amSub");
    el.types = $("#amTypes"); el.fields = $("#amFields");
    el.threshold = $("#amThreshold"); el.pct = $("#amPct"); el.mult = $("#amMult");
    el.dir = $("#amDir"); el.enabled = $("#amEnabled");
    el.save = $("#amSave"); el.del = $("#amDelete"); el.cancel = $("#amCancel"); el.close = $("#amClose");
    el.saveErr = $("#amSaveErr");
    el.confirm = $("#amConfirm"); el.multHelp = $("#amMultHelp");

    el.types.querySelectorAll(".am-type").forEach((b) => b.addEventListener("click", () => {
      if (el.types.classList.contains("is-locked")) return; setType(b.dataset.type); markDirty();
    }));
    el.dir.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      dir = b.dataset.dir; el.dir.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      markDirty(); validate();
    }));
    [el.threshold, el.pct, el.mult].forEach((i) => i.addEventListener("input", () => { markDirty(); liveValidate(i.id); validate(); }));
    el.enabled.addEventListener("change", markDirty);
    el.save.addEventListener("click", doSave);
    el.del.addEventListener("click", () => openConfirm());
    el.cancel.addEventListener("click", () => requestClose());
    el.close.addEventListener("click", () => requestClose());
    el.overlay.addEventListener("mousedown", (e) => { if (e.target === el.overlay) requestClose(); });
    $("#amCfCancel").addEventListener("click", closeConfirm);
    $("#amCfYes").addEventListener("click", doDelete);
    document.addEventListener("keydown", onKey, true);
  }

  function setType(typeId) {
    curType = typeId;
    el.types.querySelectorAll(".am-type").forEach((b) => b.classList.toggle("is-active", b.dataset.type === typeId));
    el.fields.querySelectorAll(".am-fieldgroup").forEach((g) => g.classList.toggle("is-shown", g.dataset.grp === typeId));
    el.multHelp && (el.multHelp.textContent = "How many times the normal daily news volume for " + (cur ? cur.ticker : "this ticker") + " counts as a spike. 3 means 3\u00D7 the rolling average.");
    el.saveErr.innerHTML = "";
    ["amThreshold", "amPct", "amMult"].forEach(clearErr);
    validate();
    setTimeout(() => { const f = activeInput(); if (f) f.focus(); }, 0);
  }
  function activeInput() { return curType === "price_threshold" ? el.threshold : curType === "percent_move" ? el.pct : el.mult; }

  function markDirty() { dirty = true; }

  // ---- validation ----
  function num(v) { if (v == null) return NaN; const n = parseFloat(String(v).replace(/[^0-9.\-]/g, "")); return n; }
  function showErr(id, msg) { const e = el.fields.querySelector('[data-err="' + id + '"]'); if (!e) return; e.querySelector("span").textContent = msg; e.classList.add("is-shown"); const inp = document.getElementById(id); if (inp) inp.classList.add("input--error"); }
  function clearErr(id) { const e = el.fields.querySelector('[data-err="' + id + '"]'); if (e) e.classList.remove("is-shown"); const inp = document.getElementById(id); if (inp) inp.classList.remove("input--error"); }
  function validate() {
    let ok = false;
    if (curType === "price_threshold") ok = num(el.threshold.value) > 0;
    else if (curType === "percent_move") ok = num(el.pct.value) > 0;
    else if (curType === "news_volume_spike") ok = num(el.mult.value) > 0;
    el.save.disabled = !ok || saving;
    return ok;
  }
  // live: show the field error as soon as a non-empty value is invalid (≤0)
  function liveValidate(id) {
    const inp = document.getElementById(id); if (!inp) return;
    const raw = inp.value.trim();
    if (raw === "") { clearErr(id); return; }
    const v = num(raw);
    if (!(v > 0)) {
      const msg = id === "amThreshold" ? "Threshold must be greater than 0"
        : id === "amPct" ? "Percent must be greater than 0" : "Multiplier must be greater than 0";
      showErr(id, msg);
    } else clearErr(id);
  }
  function validateStrict() {    let ok = true;
    if (curType === "price_threshold") {
      const v = num(el.threshold.value);
      if (!(v > 0)) { showErr("amThreshold", isNaN(v) ? "Enter a price" : "Threshold must be greater than 0"); ok = false; }
    } else if (curType === "percent_move") {
      const v = num(el.pct.value);
      if (!(v > 0)) { showErr("amPct", isNaN(v) ? "Enter a percentage" : "Percent must be greater than 0"); ok = false; }
    } else {
      const v = num(el.mult.value);
      if (!(v > 0)) { showErr("amMult", isNaN(v) ? "Enter a multiplier" : "Multiplier must be greater than 0"); ok = false; }
    }
    return ok;
  }

  function configFromForm() {
    if (curType === "price_threshold") return { direction: dir, threshold: num(el.threshold.value) };
    if (curType === "percent_move") return { pct: num(el.pct.value) };
    return { multiplier: num(el.mult.value) };
  }

  // ---- save (with a transient, retryable save-error on rapid bursts) ----
  function showSaveError(retryFn) {
    el.saveErr.innerHTML = '<div class="callout callout--error" role="alert">' +
      '<span class="callout__icon">' + ICONS.err + '</span>' +
      '<div class="callout__body"><p class="callout__title">Couldn\u2019t save the alert</p>' +
      '<p class="callout__msg">The server didn\u2019t accept that just now. Your changes are still here \u2014 try again.</p></div>' +
      '<button class="callout__dismiss" id="amRetry" type="button">Try again</button></div>';
    $("#amRetry").addEventListener("click", () => { el.saveErr.innerHTML = ""; retryFn(); });
  }
  function setSaving(on) {
    saving = on;
    el.save.classList.toggle("btn--loading", on);
    el.save.disabled = on || !validate();
    [el.threshold, el.pct, el.mult, el.enabled].forEach((i) => { i.disabled = on; });
    el.types.querySelectorAll(".am-type").forEach((b) => b.style.pointerEvents = on ? "none" : "");
  }
  function doSave() {
    if (!validateStrict()) { validate(); return; }
    el.saveErr.innerHTML = "";
    setSaving(true);
    const now = Date.now(); while (saveTimes.length && now - saveTimes[0] > 6000) saveTimes.shift(); saveTimes.push(now);
    const willFail = saveTimes.length >= 3;   // rapid repeated saves trip a transient 503
    setTimeout(() => {
      setSaving(false);
      if (willFail) { showSaveError(doSave); return; }
      const isEdit = !!cur.alertId;
      const env = {
        id: cur.alertId || uid(), ticker: cur.ticker, type: curType,
        config: configFromForm(), enabled: el.enabled.checked,
        createdAt: cur.createdAt || new Date().toISOString()
      };
      upsert(env);
      dirty = false;
      const isEditX = isEdit, tkr = cur.ticker, onChange = cur.onChange, label = TYPES[curType].title;
      finishClose();
      if (isEditX) hostToast("info", "Alert updated", label + " on " + tkr + " \u00B7 " + summarize(env) + (env.enabled ? "" : " (muted)") + ".");
      else hostToast("success", "Alert created", "We\u2019ll notify you \u2014 " + tkr + " \u00B7 " + summarize(env) + ".");
      if (onChange) onChange();
    }, 620 + Math.random() * 320);
  }

  // ---- delete ----
  function openConfirm() {
    $("#amCfBody").innerHTML = "Stop alerting on <b>" + cur.ticker + "</b> (" + summarize({ type: curType, config: configFromForm() }) + ")? This can\u2019t be undone.";
    el.confirm.classList.add("open"); setTimeout(() => $("#amCfYes").focus(), 0);
  }
  function closeConfirm() { el.confirm.classList.remove("open"); }
  function doDelete() {
    const tkr = cur.ticker, onChange = cur.onChange, label = TYPES[curType].title.toLowerCase();
    remove(cur.ticker, cur.alertId);
    closeConfirm(); dirty = false; finishClose();
    hostToast("info", "Alert deleted", "Removed the " + label + " alert on " + tkr + ".");
    if (onChange) onChange();
  }

  // ---- open / close ----
  function lockScroll(on) { const m = document.getElementById("main"); if (m) m.style.overflow = on ? "hidden" : ""; }
  function open(opts) {
    if (!el.overlay) return;
    cur = { ticker: (opts.ticker || "").toUpperCase(), alertId: opts.alertId || null, onChange: opts.onChange || null, createdAt: null };
    dirty = false; saving = false; el.saveErr.innerHTML = "";
    ["amThreshold", "amPct", "amMult"].forEach(clearErr);
    lastFocus = document.activeElement;

    let existing = null;
    if (cur.alertId) existing = list(cur.ticker).find((a) => a.id === cur.alertId) || null;

    el.modal.classList.toggle("is-edit", !!existing);
    el.types.classList.toggle("is-locked", !!existing);
    el.threshold.value = el.pct.value = el.mult.value = "";
    el.enabled.checked = true; [el.threshold, el.pct, el.mult, el.enabled].forEach((i) => i.disabled = false);
    dir = "above"; el.dir.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.dir === "above")));

    if (existing) {
      cur.createdAt = existing.createdAt;
      el.title.innerHTML = 'Edit alert \u00B7 <span class="am-tkr">' + cur.ticker + '</span>';
      el.sub.textContent = "Adjust the trigger or mute it. The type is fixed.";
      setType(existing.type);
      el.enabled.checked = existing.enabled !== false;
      if (existing.type === "price_threshold") {
        dir = existing.config.direction || "above";
        el.dir.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.dir === dir)));
        el.threshold.value = existing.config.threshold;
      } else if (existing.type === "percent_move") el.pct.value = existing.config.pct;
      else el.mult.value = existing.config.multiplier;
    } else {
      el.title.innerHTML = 'New alert \u00B7 <span class="am-tkr">' + cur.ticker + '</span>';
      el.sub.textContent = "Get notified about " + cur.ticker + " without watching the chart.";
      setType("price_threshold");
    }
    validate();

    el.overlay.classList.add("open"); lockScroll(true);
    setTimeout(() => { const f = existing ? activeInput() : activeInput(); if (f) f.focus(); }, 30);
  }
  function finishClose() {
    el.overlay.classList.remove("open"); closeConfirm(); lockScroll(false);
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) {}
    cur = null;
  }
  function requestClose() {
    if (saving) return;
    if (dirty) { // unsaved-changes guard: pulse the modal instead of losing edits
      el.modal.animate(
        [{ transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "translateX(0)" }],
        { duration: 240, easing: "ease-in-out" });
      if (!el.saveErr.querySelector(".am-unsaved")) {
        el.saveErr.innerHTML = '<div class="callout callout--warn am-unsaved" role="status"><span class="callout__icon">' + ICONS.warn + '</span>' +
          '<div class="callout__body"><p class="callout__title">You have unsaved changes</p><p class="callout__msg">Save the alert, or discard your changes to close.</p></div>' +
          '<button class="callout__dismiss" id="amDiscard" type="button">Discard</button></div>';
        $("#amDiscard").addEventListener("click", () => { dirty = false; finishClose(); });
      }
      return;
    }
    finishClose();
  }
  function onKey(e) {
    if (!el.overlay.classList.contains("open")) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      if (el.confirm.classList.contains("open")) { closeConfirm(); return; }
      requestClose(); return;
    }
    if (e.key === "Tab") { // focus trap
      const scope = el.confirm.classList.contains("open") ? el.confirm : el.modal;
      const f = scope.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href]');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind); else bind();

  // self-wire any [data-alert-open] trigger (ticker via data-ticker, optional data-alert-id)
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-alert-open]");
    if (!t) return;
    e.preventDefault();
    open({ ticker: t.dataset.ticker || t.getAttribute("data-alert-open"), alertId: t.dataset.alertId || null });
  });

  window.StockyAlerts = { open, list, count, summarize, TYPES };
})();
