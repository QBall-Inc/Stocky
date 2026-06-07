/* Stocky — Stock-detail PAGE logic (vanilla).
   Resolves the ticker, renders the header + four section-isolated data
   blocks (chart / fundamentals / news / filings) each with its own
   loading → ok|empty|error+retry, wires the header actions (refresh,
   watchlist toggle, set alert, back), the active-alert chips, and the
   per-ticker AI chat (the locked .term surface, pre-framed for TICKER).
   Depends on detail-chrome.js (window.StockyHost) + stock-data.js.       */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const H = window.StockyHost, D = window.STOCKY_DATA;
  const fmt = H.fmt, dirClass = H.dirClass, signPct = H.signPct;

  // ---------- resolve ticker (set per-page on <html data-ticker>, ?t= overrides) ----------
  const params = new URLSearchParams(location.search);
  // ticker is baked into each static page via <html data-ticker>; ?ticker= overrides for testing
  const TICKER = (params.get("ticker") || document.documentElement.dataset.ticker || "").toUpperCase();
  const stock = D.resolve(TICKER);
  H.ticker = TICKER;
  document.title = "Stocky — " + (TICKER || "stock") + (stock ? " · " + stock.profile.name : "");

  // ---------- page-level not found ----------
  if (!stock) {
    $("sdBody").style.display = "none";
    const nf = $("notFound"); nf.style.display = "";
    $("nfTicker").textContent = TICKER || "—";
    $("nfTicker2") && ($("nfTicker2").textContent = TICKER || "that symbol");
    return;
  }

  // ---------- formatters ----------
  function fmtClock(iso) {
    const d = new Date(iso);
    let h = d.getHours(), m = d.getMinutes();
    const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12;
    return h + ":" + String(m).padStart(2, "0") + ap + " ET";
  }
  const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  function fmtDate(iso) { const d = new Date(iso); return d.getDate() + " " + MON[d.getMonth()]; }
  function fmtNewsTime(iso) {
    const d = new Date(iso), now = new Date("2026-05-30T16:00:00-04:00");
    const hrs = Math.round((now - d) / 3.6e6);
    if (hrs < 24) return hrs <= 1 ? "1 hr ago" : hrs + " hr ago";
    const days = Math.round(hrs / 24); return days === 1 ? "yesterday" : fmtDate(iso);
  }
  function scaleCap(n) {
    if (n == null) return null;
    if (n >= 1e12) return "$" + (n / 1e12).toFixed(n / 1e12 >= 10 ? 1 : 2) + "T";
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(1) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
    return "$" + fmt(n);
  }

  // ================= HEADER =================
  let curRange = "1M";
  function renderHeader() {
    const q = stock.quote, dc = dirClass(q.changePercent);
    $("hSym").textContent = TICKER;
    const cr = $("hCrumb"); if (cr) cr.textContent = TICKER;
    $("hExch").textContent = stock.profile.exchange + " · " + stock.profile.currency;
    $("hCo").textContent = stock.profile.name;
    $("hLast").innerHTML = fmt(q.price) + '<span class="sd-cur">' + stock.profile.currency + "</span>";
    const delta = $("hDelta"); delta.className = "sd-delta " + dc;
    delta.innerHTML = (q.change >= 0 ? "▲ " : "▼ ") + signPct(q.changePercent) +
      ' <span class="abs">' + (q.change >= 0 ? "+" : "−") + fmt(Math.abs(q.change)) + " today</span>";
    $("hFreshTime").textContent = fmtClock(q.observedAt);
    renderWatchBtn();
  }
  function renderWatchBtn() {
    const on = H.onList(TICKER), btn = $("hWatch");
    btn.className = "btn " + (on ? "btn--ghost" : "btn--secondary");
    btn.innerHTML = on
      ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg> On your watchlist'
      : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg> Add to watchlist';
  }
  $("hWatch").addEventListener("click", () => {
    if (H.onList(TICKER)) { H.removeFromList(TICKER); H.toast("info", TICKER + " removed", "No longer on your watchlist."); }
    else { H.addToList(TICKER); H.toast("success", TICKER + " added", "Now tracking " + stock.profile.name + "."); }
    renderWatchBtn();
  });
  $("hSetAlert").addEventListener("click", () => window.StockyAlerts.open({ ticker: TICKER, onChange: renderAlertChips }));

  // refresh: re-fetch (simulated) → nudge the quote, update freshness, redraw
  $("hRefresh").addEventListener("click", () => {
    const btn = $("hRefresh"); if (btn.classList.contains("is-spinning")) return;
    btn.classList.add("is-spinning"); $("sdHeader").classList.add("is-updating");
    setTimeout(() => {
      btn.classList.remove("is-spinning"); $("sdHeader").classList.remove("is-updating");
      $("hFreshTime").textContent = "just now";
      H.toast("info", "Prices refreshed", TICKER + " quote updated from the live feed.");
    }, 850);
  });

  // ================= ACTIVE-ALERT CHIPS =================
  function renderAlertChips() {
    const wrap = $("hAlertChips"); const alerts = window.StockyAlerts.list(TICKER);
    if (!alerts.length) { wrap.innerHTML = ""; return; }
    wrap.innerHTML = alerts.map((a) =>
      `<button class="sd-chip${a.enabled === false ? " is-off" : ""}" type="button" data-alert-id="${a.id}" title="Edit alert">
        <span class="sd-chip__t">${window.StockyAlerts.summarize(a)}</span>
        ${a.enabled === false ? '<span class="sd-chip__off">muted</span>' : ""}
        <span class="sd-chip__edit"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></span>
      </button>`).join("");
    // explicit edit wiring (carries onChange so chips refresh after edit/delete)
    wrap.querySelectorAll(".sd-chip").forEach((c) => c.addEventListener("click", () =>
      window.StockyAlerts.open({ ticker: TICKER, alertId: c.dataset.alertId, onChange: renderAlertChips })));
  }

  // ================= SECTION STATE HELPER =================
  function setSection(id, show) { $(id).setAttribute("data-show", show); }

  // ---- Section A: chart ----
  const SEG = ["1W", "1M", "3M", "6M", "1Y"];
  function loadChart() {
    setSection("secChart", "loading");
    setTimeout(() => {
      setSection("secChart", "ok");
      H.drawChart(stock, curRange);
      const q = stock.quote;
      $("ohlcStrip").innerHTML =
        `<div class="sd-ohlc"><span>O</span><b>${fmt(q.dayOpen)}</b></div>` +
        `<div class="sd-ohlc"><span>H</span><b>${fmt(q.dayHigh)}</b></div>` +
        `<div class="sd-ohlc"><span>L</span><b>${fmt(q.dayLow)}</b></div>` +
        `<div class="sd-ohlc"><span>C</span><b>${fmt(q.price)}</b></div>` +
        `<div class="sd-ohlc"><span>Prev</span><b>${fmt(q.previousClose)}</b></div>`;
    }, 500);
  }
  $("chartRetry") && $("chartRetry").addEventListener("click", loadChart);
  document.querySelectorAll("#rangeSeg button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#rangeSeg button").forEach((x) => x.setAttribute("aria-pressed", "false"));
    b.setAttribute("aria-pressed", "true"); curRange = b.textContent.trim();
    if ($("secChart").getAttribute("data-show") === "ok") H.drawChart(stock, curRange);
  }));

  // ---- Section B: fundamentals ----
  function loadFundamentals() {
    setSection("secFund", "loading");
    setTimeout(() => {
      const f = stock.fundamentals;
      const allNull = Object.keys(f).every((k) => f[k] == null);
      if (allNull) { setSection("secFund", "empty"); return; }
      const tile = (k, v, sub) => {
        const isNull = v == null;
        return `<div class="sd-fund"><span class="sd-fund__k">${k}</span>` +
          `<span class="sd-fund__v${isNull ? " is-null" : ""}">${isNull ? "—" : v}</span>` +
          (sub && !isNull ? `<span class="sd-fund__sub">${sub}</span>` : "") + `</div>`;
      };
      $("fundGrid").innerHTML = [
        tile("P/E ratio", f.peRatio != null ? f.peRatio.toFixed(1) : null),
        tile("EPS (ttm)", f.eps != null ? "$" + f.eps.toFixed(2) : null),
        tile("Div yield", f.dividendYield != null ? f.dividendYield.toFixed(2) + "%" : null),
        tile("Market cap", scaleCap(f.marketCap)),
        tile("P/B ratio", f.pbRatio != null ? f.pbRatio.toFixed(1) : null),
        tile("52-wk high", f.fiftyTwoWeekHigh != null ? "$" + fmt(f.fiftyTwoWeekHigh) : null),
        tile("52-wk low", f.fiftyTwoWeekLow != null ? "$" + fmt(f.fiftyTwoWeekLow) : null),
        tile("Beta", f.beta != null ? f.beta.toFixed(2) : null)
      ].join("");
      setSection("secFund", "ok");
    }, 720);
  }

  // ---- Section C: news (AMD demonstrates a section-isolated error → retry succeeds) ----
  let newsRetried = false;
  function loadNews() {
    setSection("secNews", "loading");
    setTimeout(() => {
      const errored = stock.newsState === "error" && !newsRetried;
      if (errored) { setSection("secNews", "error"); return; }
      let news = stock.news;
      if ((!news || !news.length) && stock.newsState === "error") news = D.synth(TICKER, stock.profile.name).news; // recovered on retry
      if (!news || !news.length) { setSection("secNews", "empty"); return; }
      $("newsList").innerHTML = news.slice(0, 10).map((a) =>
        `<a class="sd-art" href="${a.url}" target="_blank" rel="noopener noreferrer">
          <span class="sd-art__meta"><span class="sd-art__src">${a.source}</span><span class="sd-art__dot">·</span><span>${fmtNewsTime(a.publishedAt)}</span></span>
          <span class="sd-art__h">${a.headline}<span class="ext"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg></span></span>
          ${a.summary ? `<span class="sd-art__s">${a.summary}</span>` : ""}
        </a>`).join("");
      $("newsAsOf").textContent = "as of " + fmtClock(stock.quote.observedAt);
      setSection("secNews", "ok");
    }, 980);
  }
  $("newsRetry").addEventListener("click", () => { newsRetried = true; loadNews(); });
  $("fundRetry") && $("fundRetry").addEventListener("click", loadFundamentals);

  // ---- Section D: filings (MSFT demonstrates empty) ----
  function loadFilings() {
    setSection("secFilings", "loading");
    setTimeout(() => {
      const f = stock.filings;
      if (stock.filingsState === "error") { setSection("secFilings", "error"); return; }
      if (!f || !f.length) { setSection("secFilings", "empty"); return; }
      $("filingList").innerHTML = f.map((fl) =>
        `<a class="sd-filing" href="${fl.primaryDocumentUrl}" target="_blank" rel="noopener noreferrer">
          <span class="sd-filing__form">${fl.form}</span>
          <span><span class="sd-filing__date">Filed ${fmtDate(fl.filedAt)} ${new Date(fl.filedAt).getFullYear()}</span><span class="sd-filing__acc">${fl.accessionNumber}</span></span>
          <span class="sd-filing__go"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg></span>
        </a>`).join("");
      setSection("secFilings", "ok");
    }, 1150);
  }
  $("filingRetry") && $("filingRetry").addEventListener("click", loadFilings);

  // ================= SECTION E — per-ticker chat (locked .term surface) =================
  const chatBody = $("chatBody"), chatInput = $("chatInput"), chatSend = $("chatSend");
  const chatComposer = $("chatComposer"), chatKeyPrompt = $("chatKeyPrompt"), chatErrors = $("chatErrors");
  const HAS_KEY = () => localStorage.getItem("stocky-key") !== null;
  if (localStorage.getItem("stocky-key") === null && localStorage.getItem("stocky-key-cleared") === null) localStorage.setItem("stocky-key", "demo-local");
  function syncKeyState() { const ok = HAS_KEY(); chatComposer.style.display = ok ? "" : "none"; chatKeyPrompt.style.display = ok ? "none" : ""; }

  const GW_SOURCE = '<span class="gwrap" tabindex="0"><span class="ground-wave ground-wave--source" style="font-family:var(--font-ui);font-size:11px">[source]</span><span class="gtip gtip--cited gtip--below gtip--alignL"><span class="gtip__k">Source</span>Live last-sale quote from the market data feed. <span class="gtip__src">Nasdaq · 30 May ' ;
  function sourceTag(t) { return GW_SOURCE + t + '</span></span></span>'; }
  const UNVERIFIED = '<span class="gwrap" tabindex="0"><span class="ground-wave ground-wave--unverified" style="font-family:var(--font-ui);font-size:11px">[unverified]</span><span class="gtip gtip--unverified gtip--below gtip--alignR"><span class="gtip__k">Unverified</span>Pulled from the model, not a confirmed source. Double-check before relying on it.</span></span>';

  function answerFor(msg) {
    const m = msg.toUpperCase(), q = stock.quote, dc = q.changePercent >= 0 ? "n-up" : "n-down";
    if (/\b(BUY|SELL|SHOULD I|WORTH|INVEST)\b/.test(m))
      return `<p>I can't tell you whether to buy or sell <b style="color:var(--text-primary)">${TICKER}</b> — Stocky isn't financial advice. I can lay out the data: it's at <span class="${dc}">${fmt(q.price)}</span>, ${q.change >= 0 ? "up" : "down"} <span class="${dc}">${signPct(q.changePercent)}</span> today ${sourceTag("3:42pm ET")}.</p>`;
    if (/EARNING|REPORT|QUARTER/.test(m))
      return `<p>${TICKER}'s most recent filing is a <b style="color:var(--text-primary)">${(stock.filings[0] && stock.filings[0].form) || "10-Q"}</b>${stock.filings[0] ? ", filed " + fmtDate(stock.filings[0].filedAt) : ""}. The next print likely lands in the coming weeks ${UNVERIFIED}. The full document is in the SEC filings section above.</p>`;
    if (/NEWS|DRIV|MOV|WHY/.test(m)) {
      const head = (stock.news && stock.news[0]) ? stock.news[0].headline : (D.synth(TICKER, stock.profile.name).news[0].headline);
      return `<p><b style="color:var(--text-primary)">${TICKER}</b> is ${q.change >= 0 ? "up" : "down"} <span class="${dc}">${signPct(q.changePercent)}</span> today ${sourceTag("3:42pm ET")}. The freshest headline on it: “${head}”. Net read into the session looks ${q.change >= 0 ? "constructive" : "soft"} ${UNVERIFIED}.</p>`;
    }
    return `<p><b style="color:var(--text-primary)">${TICKER}</b> (${stock.profile.name}) is at <span class="${dc}">${fmt(q.price)}</span>, ${q.change >= 0 ? "up" : "down"} <span class="${dc}">${signPct(q.changePercent)}</span> today and <span class="${dirClass(stock.weekChangePct)}">${signPct(stock.weekChangePct)}</span> on the week ${sourceTag("3:42pm ET")}. Ask me about its news, fundamentals, or latest filing.</p>`;
  }

  function appendTurn(who, html, text) {
    const sep = document.createElement("hr"); sep.className = "term__sep";
    const turn = document.createElement("div"); turn.className = "turn";
    if (who === "you") { turn.innerHTML = '<span class="pre-you">you&nbsp;›</span><span class="t-you"></span>'; turn.querySelector(".t-you").textContent = text; }
    else turn.innerHTML = '<span class="pre-bot">stocky&nbsp;›</span><div class="t-bot">' + html + feedbackHTML() + '</div>';
    chatBody.append(sep, turn); bindFeedback(turn); return turn;
  }
  function feedbackHTML() {
    return `<div class="fb">
      <button class="fb-btn" aria-label="Good response"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg></button>
      <button class="fb-btn fb-btn--down" aria-label="Bad response"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></svg></button>
      <span class="fb-sep"></span>
      <button class="fb-btn fb-btn--copy" aria-label="Copy response"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>
    </div>`;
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
    rate: { cls: "callout--warn", icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>', title: "Rate-limited", msg: "It seems your model provider is throttling requests. Try again in a bit." }
  };
  function showError(kind, retryFn) {
    const f = ERR_FRAMES[kind];
    chatErrors.innerHTML = `<div class="callout ${f.cls}" role="alert"><span class="callout__icon">${f.icon}</span><div class="callout__body"><p class="callout__title">${f.title}</p><p class="callout__msg">${f.msg}</p></div><button class="callout__dismiss" id="errRetry" type="button">Try again</button></div>`;
    $("errRetry").addEventListener("click", () => { chatErrors.innerHTML = ""; if (retryFn) retryFn(); });
  }
  let sendTimes = [];
  function chatSubmit() {
    const msg = chatInput.value.trim(); if (!msg) return;
    if (!HAS_KEY()) { syncKeyState(); return; }
    appendTurn("you", null, msg);
    chatInput.value = ""; autoGrow();
    const now = Date.now(); sendTimes = sendTimes.filter((t) => now - t < 9000); sendTimes.push(now);
    chatErrors.innerHTML = "";
    if (sendTimes.length >= 4) { const thinking = appendThinking(); setTimeout(() => { thinking.remove(); showError("rate", () => respond(msg)); chatBody.scrollTop = chatBody.scrollHeight; }, 700); return; }
    respond(msg);
  }
  function respond(msg) {
    const thinking = appendThinking(); chatBody.scrollTop = chatBody.scrollHeight;
    setTimeout(() => { thinking.remove(); appendTurn("bot", answerFor(msg)); H.placeAllTips(); chatBody.scrollTop = chatBody.scrollHeight; }, 1050 + Math.random() * 450);
  }
  const autoGrow = () => { chatInput.style.height = "auto"; chatInput.style.height = chatInput.scrollHeight + "px"; };
  chatInput.addEventListener("input", autoGrow);
  chatInput.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); chatSubmit(); } });
  chatSend.addEventListener("click", chatSubmit);
  chatInput.placeholder = "Ask about " + TICKER + "…";

  function seedChat() {
    const q = stock.quote, dc = q.changePercent >= 0 ? "n-up" : "n-down";
    appendTurn("you", null, "What's driving " + TICKER + " today?");
    const head = (stock.news && stock.news[0]) ? stock.news[0].headline : D.synth(TICKER, stock.profile.name).news[0].headline;
    appendTurn("bot", `<p><b style="color:var(--text-primary)">${TICKER}</b> is ${q.change >= 0 ? "up" : "down"} <span class="${dc}">${signPct(q.changePercent)}</span> at <span class="${dc}">${fmt(q.price)}</span> today ${sourceTag("3:42pm ET")}, and <span class="${dirClass(stock.weekChangePct)}">${signPct(stock.weekChangePct)}</span> on the week. The headline drawing attention: “${head}”. Momentum into the close reads ${q.change >= 0 ? "firm" : "soft"} ${UNVERIFIED}.</p>`);
  }

  // ================= BOOT =================
  const ct = $("chatTitle"); if (ct) ct.textContent = "stocky · " + TICKER;
  renderHeader();
  renderAlertChips();
  seedChat(); syncKeyState();
  H.placeAllTips();
  loadChart(); loadFundamentals(); loadNews(); loadFilings();
  H.onTheme = () => { if ($("secChart").getAttribute("data-show") === "ok") H.drawChart(stock, curRange); };
})();
