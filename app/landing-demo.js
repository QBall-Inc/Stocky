/* ============================================================
   Stocky — landing page live demos (terminal-forward direction)
   1) Looping, streamed terminal conversation (the AI agent).
   2) Auto-driven interactive watchlist: candlestick crosshair
      sweep (OHLC tooltip) + auto symbol-switch with the detail
      panel responding. Also genuinely interactive on hover/click.
   Grounding flags use the design-system .ground-wave shimmer.
   Requires d3.
   ============================================================ */
(function () {
  "use strict";
  if (typeof d3 === "undefined") return;
  var REDUCE = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function rng(seed) { var s = seed; return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
  function series(seed, n, drift) {
    var rand = rng(seed), price = 128, out = [];
    for (var i = 0; i < n; i++) {
      var open = price;
      var close = Math.max(6, open + (rand() - 0.46) * 6 + (drift || 0) * 0.12);
      var high = Math.max(open, close) + rand() * 3;
      var low = Math.min(open, close) - rand() * 3;
      out.push({ i: i, open: open, high: high, low: low, close: close }); price = close;
    }
    return out;
  }
  var f2 = function (n) { return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };

  /* sparkline (matches watchlist rows in the kit) */
  function drawSpark(el) {
    var parts = (el.dataset.spark || "11:1").split(":"), seed = +parts[0], wk = +parts[1];
    var w = +el.dataset.w || 60, h = +el.dataset.h || 22;
    var rand = rng(seed), n = 20, pts = [], v = 0, d = wk / n;
    for (var i = 0; i < n; i++) { v += d + (rand() - 0.5) * 1.1; pts.push(v); }
    var mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts);
    var X = function (i) { return 1 + (i * (w - 2)) / (n - 1); };
    var Y = function (p) { return h - 2 - ((p - mn) / ((mx - mn) || 1)) * (h - 4); };
    var dp = "M" + X(0).toFixed(1) + " " + Y(pts[0]).toFixed(1);
    for (var j = 1; j < n; j++) dp += " L" + X(j).toFixed(1) + " " + Y(pts[j]).toFixed(1);
    var col = el.dataset.flat === "1" ? "var(--data-flat)" : wk > 0.05 ? "var(--data-up)" : wk < -0.05 ? "var(--data-down)" : "var(--data-flat)";
    el.innerHTML = '<svg class="mini__spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><path d="' + dp + '" fill="none" stroke="' + col + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  document.querySelectorAll("[data-spark]").forEach(drawSpark);

  /* ============================================================
     1. TERMINAL CONVERSATION (streamed, looping)
     ============================================================ */
  (function terminal() {
    var body = document.getElementById("lpTermBody");
    if (!body) return;

    function ground(kind) {
      var sp = document.createElement("span");
      sp.className = "ground-wave " + (kind === "source" ? "ground-wave--source" : "ground-wave--unverified");
      sp.style.fontFamily = "var(--font-ui)"; sp.style.fontSize = "0.82em";
      sp.textContent = kind === "source" ? "[source]" : "[unverified]";
      return sp;
    }

    var convo = [
      { who: "cmd", parts: [{ s: "stocky --launch" }] },
      { who: "bot", parts: [{ s: "I'm Stocky. Which symbol do you want to talk about?" }] },
      { who: "you", parts: [{ s: "What's going on with NVDA?" }] },
      { who: "bot", parts: [
        { s: "Up " }, { n: "up", s: "+8.4%" }, { s: " on the week, last " }, { n: "up", s: "1,024.88" }, { g: "source" },
        { s: " on strong data-center demand. Street targets were raised near 1,200 " }, { g: "unverified" }, { s: "." } ] },
      { who: "you", parts: [{ s: "And TSLA?" }] },
      { who: "bot", parts: [
        { s: "Down " }, { n: "down", s: "\u22124.7%" }, { s: " today to " }, { n: "down", s: "178.10" }, { g: "source" },
        { s: ", below your 180.00 alert. Momentum looks soft into the close " }, { g: "unverified" }, { s: "." } ] }
    ];

    function makeTurn(turn) {
      var wrap, target;
      if (turn.who === "cmd") {
        wrap = document.createElement("div"); wrap.className = "a-line";
        var pr = document.createElement("span"); pr.className = "pr"; pr.textContent = "$";
        target = document.createElement("span"); target.className = "cmd";
        wrap.appendChild(pr); wrap.appendChild(target);
        return { el: wrap, target: target };
      }
      wrap = document.createElement("div"); wrap.className = "turn";
      var pre = document.createElement("span");
      pre.className = turn.who === "you" ? "pre-you" : "pre-bot";
      pre.innerHTML = turn.who === "you" ? "you&nbsp;\u203a" : "stocky&nbsp;\u203a";
      target = document.createElement("span");
      target.className = turn.who === "you" ? "t-you" : "t-bot";
      wrap.appendChild(pre); wrap.appendChild(target);
      return { el: wrap, target: target };
    }

    function streamParts(target, parts, speed, done) {
      var cursor = document.createElement("span"); cursor.className = "tcursor";
      target.appendChild(cursor);
      var pi = 0;
      function nextPart() {
        if (pi >= parts.length) { if (cursor.parentNode) cursor.parentNode.removeChild(cursor); done && done(); return; }
        var p = parts[pi++];
        if (p.n) { var sp = document.createElement("span"); sp.className = p.n === "up" ? "n-up" : "n-down"; sp.textContent = p.s; target.insertBefore(sp, cursor); body.scrollTop = body.scrollHeight; setTimeout(nextPart, 90); return; }
        if (p.g) { target.insertBefore(ground(p.g), cursor); body.scrollTop = body.scrollHeight; setTimeout(nextPart, 120); return; }
        var s = p.s, ci = 0, tn = document.createTextNode("");
        target.insertBefore(tn, cursor);
        (function typeChar() {
          if (ci < s.length) { tn.nodeValue += s.charAt(ci++); body.scrollTop = body.scrollHeight; setTimeout(typeChar, speed); }
          else nextPart();
        })();
      }
      nextPart();
    }

    function renderStatic() {
      body.innerHTML = "";
      convo.forEach(function (turn, idx) {
        if (idx > 0) { var sep = document.createElement("hr"); sep.className = "a-term__sep"; body.appendChild(sep); }
        var t = makeTurn(turn);
        turn.parts.forEach(function (p) {
          if (p.n) { var sp = document.createElement("span"); sp.className = p.n === "up" ? "n-up" : "n-down"; sp.textContent = p.s; t.target.appendChild(sp); }
          else if (p.g) t.target.appendChild(ground(p.g));
          else t.target.appendChild(document.createTextNode(p.s));
        });
        body.appendChild(t.el);
      });
    }

    function play() {
      body.innerHTML = ""; body.scrollTop = 0;
      var idx = 0;
      function nextTurn() {
        if (idx >= convo.length) { setTimeout(play, 3200); return; }
        var turn = convo[idx++];
        if (idx > 1) { var sep = document.createElement("hr"); sep.className = "a-term__sep"; body.appendChild(sep); }
        var t = makeTurn(turn); body.appendChild(t.el); body.scrollTop = body.scrollHeight;
        var speed = turn.who === "you" ? 32 : turn.who === "cmd" ? 26 : 15;
        var preDelay = turn.who === "bot" ? 460 : turn.who === "you" ? 540 : 220;
        setTimeout(function () {
          streamParts(t.target, turn.parts, speed, function () { setTimeout(nextTurn, turn.who === "cmd" ? 480 : 720); });
        }, preDelay);
      }
      nextTurn();
    }

    if (REDUCE) renderStatic(); else play();
  })();

  /* ============================================================
     2. WATCHLIST — auto-driven + interactive
     ============================================================ */
  (function watchlist() {
    var svgEl = document.getElementById("w-chart");
    var rowsWrap = document.getElementById("w-rows");
    if (!svgEl || !rowsWrap) return;

    var WDATA = [
      { sym: "NVDA", co: "NVIDIA Corp.", last: 1024.88, day: 8.4, wk: 12.1, seed: 11, range: "982.10 – 1,031.40",
        say: [{ s: "Up " }, { n: "up", s: "+8.4%" }, { s: " on the week, last " }, { n: "up", s: "1,024.88" }, { g: "source" }, { s: " on data-center demand. Targets near 1,200 " }, { g: "unverified" }, { s: "." }] },
      { sym: "AAPL", co: "Apple Inc.", last: 198.42, day: 1.2, wk: 3.1, seed: 4, range: "195.80 – 199.62",
        say: [{ s: "Grinding toward your 200.00 watch level, last " }, { n: "up", s: "198.42" }, { g: "source" }, { s: ". Momentum is mild " }, { g: "unverified" }, { s: "." }] },
      { sym: "TSLA", co: "Tesla Inc.", last: 178.10, day: -4.7, wk: -6.2, seed: 7, range: "176.40 – 188.05",
        say: [{ s: "Broke below 180.00, last " }, { n: "down", s: "178.10" }, { g: "source" }, { s: ". Your sell-side alert fired 26 min ago " }, { g: "unverified" }, { s: "." }] },
      { sym: "MSFT", co: "Microsoft", last: 432.55, day: 0.4, wk: 0.9, seed: 19, range: "429.10 – 434.00",
        say: [{ s: "Flat on the week, last " }, { n: "up", s: "432.55" }, { g: "source" }, { s: ". No alerts triggered " }, { g: "unverified" }, { s: "." }] }
    ];
    var RANGE_N = 30;
    var signPct = function (v) { return (v > 0 ? "+" : "") + v.toFixed(1) + "%"; };
    var dirClass = function (v) { return v > 0.05 ? "up" : v < -0.05 ? "down" : "flat"; };

    function ground(kind) {
      var sp = document.createElement("span");
      sp.className = "ground-wave " + (kind === "source" ? "ground-wave--source" : "ground-wave--unverified");
      sp.style.fontFamily = "var(--font-ui)"; sp.style.fontSize = "0.8em";
      sp.textContent = kind === "source" ? "[source]" : "[unverified]";
      return sp;
    }
    function renderSay(parts) {
      var host = document.getElementById("w-say"); if (!host) return;
      host.innerHTML = "";
      parts.forEach(function (p) {
        if (p.n) { var sp = document.createElement("span"); sp.className = p.n === "up" ? "nup" : "ndown"; sp.textContent = p.s; host.appendChild(sp); }
        else if (p.g) host.appendChild(ground(p.g));
        else host.appendChild(document.createTextNode(p.s));
      });
    }

    var chart = null;       // current chart api
    var selected = 0;
    var lastUser = 0;       // timestamp of last real interaction

    function setText(id, txt) { var e = document.getElementById(id); if (e) e.textContent = txt; }

    function selectSymbol(i) {
      selected = i; var d = WDATA[i], dc = dirClass(d.day);
      rowsWrap.querySelectorAll(".mini__row").forEach(function (r) { r.classList.toggle("mini__row--sel", +r.dataset.i === i); });
      setText("w-sym", d.sym); setText("w-co", d.co); setText("w-last", f2(d.last));
      var delta = document.getElementById("w-delta");
      if (delta) { delta.className = "mini__ddelta " + dc; delta.textContent = (d.day >= 0 ? "\u25b2 " : "\u25bc ") + signPct(d.day); }
      renderSay(d.say);
      drawChart(d);
    }

    function drawChart(d) {
      var data = series(d.seed, RANGE_N, d.day);
      var W = 440, H = 200, M = { t: 12, r: 10, b: 18, l: 32 };
      var svg = d3.select(svgEl).attr("viewBox", "0 0 " + W + " " + H); svg.selectAll("*").remove();
      var x = d3.scaleBand().domain(data.map(function (q) { return q.i; })).range([M.l, W - M.r]).padding(0.3);
      var y = d3.scaleLinear().domain([d3.min(data, function (q) { return q.low; }), d3.max(data, function (q) { return q.high; })]).nice().range([H - M.b, M.t]);
      var bw = x.bandwidth();
      svg.append("g").selectAll("line").data(y.ticks(4)).join("line").attr("class", "gridline")
        .attr("x1", M.l).attr("x2", W - M.r).attr("y1", y).attr("y2", y);
      var ay = svg.append("g").attr("class", "axis").attr("transform", "translate(" + M.l + ",0)")
        .call(d3.axisLeft(y).ticks(4).tickSize(0).tickFormat(d3.format("~s"))); ay.select(".domain").remove();
      var c = svg.append("g").selectAll("g").data(data).join("g").attr("class", function (q) { return q.close >= q.open ? "up" : "down"; });
      c.append("line").attr("x1", function (q) { return x(q.i) + bw / 2; }).attr("x2", function (q) { return x(q.i) + bw / 2; })
        .attr("y1", function (q) { return y(q.high); }).attr("y2", function (q) { return y(q.low); }).attr("stroke-width", 1);
      c.append("rect").attr("x", function (q) { return x(q.i); }).attr("y", function (q) { return y(Math.max(q.open, q.close)); })
        .attr("width", bw).attr("height", function (q) { return Math.max(1.2, Math.abs(y(q.open) - y(q.close))); }).attr("stroke-width", 1);

      var ch = svg.append("g").attr("class", "crosshair").style("opacity", 0);
      var vline = ch.append("line").attr("y1", M.t).attr("y2", H - M.b);
      var hline = ch.append("line").attr("x1", M.l).attr("x2", W - M.r);
      var dot = ch.append("circle").attr("r", 3.5);
      var tip = document.getElementById("w-tip");

      function showAt(idx) {
        idx = Math.max(0, Math.min(RANGE_N - 1, idx));
        var q = data[idx], cx = x(q.i) + bw / 2, cy = y(q.close);
        ch.style("opacity", 1); vline.attr("x1", cx).attr("x2", cx); hline.attr("y1", cy).attr("y2", cy); dot.attr("cx", cx).attr("cy", cy);
        if (tip) {
          var chg = q.close - q.open, up = chg >= 0;
          tip.style.opacity = 1;
          tip.innerHTML = '<div class="d">bar ' + (idx + 1) + ' / ' + RANGE_N + '</div>' +
            '<div class="r"><span>O</span><b>' + f2(q.open) + '</b></div><div class="r"><span>H</span><b>' + f2(q.high) + '</b></div>' +
            '<div class="r"><span>L</span><b>' + f2(q.low) + '</b></div><div class="r"><span>C</span><b>' + f2(q.close) + '</b></div>' +
            '<div class="r" style="margin-top:4px;color:' + (up ? "var(--data-up)" : "var(--data-down)") + '"><span>\u0394</span><b style="color:inherit">' + (up ? "+" : "") + f2(chg) + '</b></div>';
          var rect = svgEl.getBoundingClientRect(), scale = rect.width / W;
          var px = cx * scale + 14; if (px > rect.width - 128) px = cx * scale - 130;
          tip.style.left = px + "px"; tip.style.top = Math.max(2, cy * scale - 10) + "px";
        }
      }
      function hide() { ch.style("opacity", 0); if (tip) tip.style.opacity = 0; }

      // genuine interactivity
      var hit = svg.append("rect").attr("x", M.l).attr("y", M.t).attr("width", W - M.r - M.l).attr("height", H - M.b - M.t)
        .attr("fill", "transparent").style("cursor", "crosshair");
      hit.on("mousemove", function (ev) {
        lastUser = Date.now();
        var mx = d3.pointer(ev, svgEl)[0];
        showAt(Math.round((mx - M.l - bw / 2) / x.step()));
      }).on("mouseleave", function () { hide(); });

      chart = { showAt: showAt, hide: hide, n: RANGE_N };
    }

    // build row interactivity
    rowsWrap.querySelectorAll(".mini__row").forEach(function (r) {
      r.style.cursor = "pointer";
      r.addEventListener("click", function () { lastUser = Date.now(); selectSymbol(+r.dataset.i); });
      r.addEventListener("mouseenter", function () { lastUser = Date.now(); });
    });

    selectSymbol(0);

    /* ---- autoplay: sweep crosshair, then switch symbol ---- */
    if (!REDUCE) {
      var idle = function () { return Date.now() - lastUser > 2600; };
      var step = 0, dir = 1, sweeping = false;
      function tick() {
        if (!chart) { setTimeout(tick, 400); return; }
        if (!idle()) { setTimeout(tick, 700); return; }
        if (!sweeping) { sweeping = true; step = Math.floor(chart.n * 0.35); }
        chart.showAt(step);
        step += dir * 1;
        if (step >= chart.n - 1) { // reached end -> pause, hide, switch symbol
          setTimeout(function () {
            if (!idle()) { sweeping = false; setTimeout(tick, 700); return; }
            chart.hide(); sweeping = false;
            selectSymbol((selected + 1) % WDATA.length);
            setTimeout(tick, 1100);
          }, 700);
          return;
        }
        setTimeout(tick, 150);
      }
      setTimeout(tick, 1400);
    }
  })();
})();
