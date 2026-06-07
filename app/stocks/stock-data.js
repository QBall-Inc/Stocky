/* Stocky — Stock-detail dataset (vanilla, global).
   Mirrors the no-invented-fields contract in 10-data-model-api-contract.md:
     Quote / Fundamentals / Article / Filing / CompanyProfile.
   Six watchlist tickers are hand-authored (rich); every catalogue ticker
   is synthesised deterministically so "Open full view" always resolves.
   A few sections are deliberately flagged empty / error so the
   section-isolated loading + retry states are demonstrable.            */
(function () {
  "use strict";

  // ---- helpers reused by the page (kept here so data + format co-locate) ----
  const STOCKS = {
    NVDA: {
      profile: { name: "NVIDIA Corp.", exchange: "NASDAQ", currency: "USD" },
      quote: { price: 1024.88, change: 79.42, changePercent: 8.4, dayOpen: 982.10, dayHigh: 1031.40, dayLow: 978.55, previousClose: 945.46, observedAt: "2026-05-30T15:42:00-04:00" },
      weekChangePct: 12.1, seed: 11,
      fundamentals: { peRatio: 71.4, pbRatio: 58.2, eps: 14.35, dividendYield: 0.03, marketCap: 2_520_000_000_000, fiftyTwoWeekHigh: 1031.40, fiftyTwoWeekLow: 392.30, beta: 1.74 },
      news: [
        { source: "Reuters", publishedAt: "2026-05-30T13:20:00-04:00", headline: "Nvidia hits record high as data-center demand outpaces supply", summary: "Hyperscaler orders for the next-gen accelerator are booked through early 2027, the company said on its call.", url: "https://www.reuters.com/technology/" },
        { source: "Bloomberg", publishedAt: "2026-05-30T09:05:00-04:00", headline: "Cloud providers lift capex guidance, citing AI build-out", summary: "The four largest U.S. cloud vendors collectively raised 2026 capital-spending plans.", url: "https://www.bloomberg.com/technology" },
        { source: "CNBC", publishedAt: "2026-05-29T17:40:00-04:00", headline: "Nvidia tops Q1 estimates; gross margin holds above 74%", summary: "Revenue rose on continued enterprise and sovereign-AI demand.", url: "https://www.cnbc.com/technology/" },
        { source: "The Wall Street Journal", publishedAt: "2026-05-29T08:15:00-04:00", headline: "Chip-export framework gets a partial easing for allied nations", summary: "Commerce updated licensing rules for several markets.", url: "https://www.wsj.com/tech" },
        { source: "Barron's", publishedAt: "2026-05-28T11:00:00-04:00", headline: "Is the AI hardware trade getting crowded? Analysts weigh in", summary: "Sell-side targets cluster between $980 and $1,150.", url: "https://www.barrons.com/" },
        { source: "MarketWatch", publishedAt: "2026-05-27T14:25:00-04:00", headline: "Options activity spikes ahead of GTC keynote", summary: "Implied volatility climbed into the developer conference.", url: "https://www.marketwatch.com/" },
        { source: "Seeking Alpha", publishedAt: "2026-05-26T10:10:00-04:00", headline: "Networking segment quietly becomes a second growth engine", summary: "Switching and interconnect revenue more than doubled year on year.", url: "https://seekingalpha.com/" },
        { source: "Financial Times", publishedAt: "2026-05-23T06:30:00-04:00", headline: "Sovereign AI deals add a new class of customer", summary: "Several governments signed multi-year compute agreements.", url: "https://www.ft.com/technology" }
      ],
      filings: [
        { accessionNumber: "0001045810-26-000071", form: "10-Q", filedAt: "2026-05-29", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=NVDA&type=10-Q" },
        { accessionNumber: "0001045810-26-000064", form: "8-K", filedAt: "2026-05-29", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=NVDA&type=8-K" },
        { accessionNumber: "0001045810-26-000051", form: "8-K", filedAt: "2026-04-14", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=NVDA&type=8-K" },
        { accessionNumber: "0001045810-26-000022", form: "10-K", filedAt: "2026-02-21", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=NVDA&type=10-K" },
        { accessionNumber: "0001045810-26-000019", form: "DEF 14A", filedAt: "2026-02-18", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=NVDA&type=DEF+14A" }
      ],
      briefing: "closed up <b>+8.4%</b> on the week on stronger-than-expected data-center demand; sell-side targets cluster between 980 and 1,150."
    },

    AAPL: {
      profile: { name: "Apple Inc.", exchange: "NASDAQ", currency: "USD" },
      quote: { price: 198.42, change: 2.35, changePercent: 1.2, dayOpen: 196.40, dayHigh: 199.62, dayLow: 195.80, previousClose: 196.07, observedAt: "2026-05-30T15:41:00-04:00" },
      weekChangePct: 3.1, seed: 4,
      fundamentals: { peRatio: 30.8, pbRatio: 46.1, eps: 6.44, dividendYield: 0.51, marketCap: 3_050_000_000_000, fiftyTwoWeekHigh: 214.20, fiftyTwoWeekLow: 164.08, beta: 1.21 },
      news: [
        { source: "Bloomberg", publishedAt: "2026-05-30T11:50:00-04:00", headline: "Apple's services revenue sets another record on subscriptions", summary: "App Store, advertising, and cloud storage drove the segment higher.", url: "https://www.bloomberg.com/technology" },
        { source: "Reuters", publishedAt: "2026-05-29T15:10:00-04:00", headline: "WWDC preview: on-device AI features expected across the lineup", summary: "Developers anticipate expanded model APIs at the June event.", url: "https://www.reuters.com/technology/" },
        { source: "CNBC", publishedAt: "2026-05-28T09:30:00-04:00", headline: "iPhone shipments steady in key markets, supply-chain checks suggest", summary: "Channel inventory looks balanced ahead of the fall cycle.", url: "https://www.cnbc.com/technology/" },
        { source: "The Wall Street Journal", publishedAt: "2026-05-27T07:45:00-04:00", headline: "Apple expands manufacturing footprint outside China", summary: "A larger share of assembly is shifting to India and Vietnam.", url: "https://www.wsj.com/tech" },
        { source: "MarketWatch", publishedAt: "2026-05-26T13:00:00-04:00", headline: "Buyback pace remains aggressive after latest authorization", summary: "The board renewed a sizeable repurchase program.", url: "https://www.marketwatch.com/" },
        { source: "Barron's", publishedAt: "2026-05-23T10:20:00-04:00", headline: "Wearables stabilize as a steady contributor", summary: "Watch and audio products held flat year on year.", url: "https://www.barrons.com/" },
        { source: "9to5Mac", publishedAt: "2026-05-22T16:05:00-04:00", headline: "Beta build hints at a refreshed Home app", summary: "Code references new smart-home controls.", url: "https://9to5mac.com/" }
      ],
      filings: [
        { accessionNumber: "0000320193-26-000058", form: "10-Q", filedAt: "2026-05-02", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AAPL&type=10-Q" },
        { accessionNumber: "0000320193-26-000041", form: "8-K", filedAt: "2026-05-01", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AAPL&type=8-K" },
        { accessionNumber: "0000320193-26-000012", form: "10-K", filedAt: "2025-11-01", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AAPL&type=10-K" },
        { accessionNumber: "0000320193-26-000009", form: "DEF 14A", filedAt: "2026-01-10", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AAPL&type=DEF+14A" }
      ],
      briefing: "is grinding toward the <b>200.00</b> watch level; momentum is mild and services revenue set another record."
    },

    TSLA: {
      profile: { name: "Tesla Inc.", exchange: "NASDAQ", currency: "USD" },
      quote: { price: 178.10, change: -8.79, changePercent: -4.7, dayOpen: 186.30, dayHigh: 188.05, dayLow: 176.40, previousClose: 186.89, observedAt: "2026-05-30T15:41:00-04:00" },
      weekChangePct: -6.2, seed: 7,
      // Tesla pays no dividend → dividendYield is genuinely null (demonstrates "—")
      fundamentals: { peRatio: 49.6, pbRatio: 9.8, eps: 3.59, dividendYield: null, marketCap: 567_000_000_000, fiftyTwoWeekHigh: 271.00, fiftyTwoWeekLow: 138.80, beta: 2.28 },
      news: [
        { source: "Reuters", publishedAt: "2026-05-30T12:35:00-04:00", headline: "Tesla slips below $180 as delivery estimates get trimmed", summary: "Several analysts cut second-quarter delivery forecasts.", url: "https://www.reuters.com/business/autos-transportation/" },
        { source: "Bloomberg", publishedAt: "2026-05-29T14:20:00-04:00", headline: "Price cuts in two markets pressure automotive margin", summary: "The move aims to defend share against local competitors.", url: "https://www.bloomberg.com/" },
        { source: "CNBC", publishedAt: "2026-05-28T10:55:00-04:00", headline: "Robotaxi timeline remains the key debate for the stock", summary: "Investors split on the contribution from autonomy.", url: "https://www.cnbc.com/" },
        { source: "Electrek", publishedAt: "2026-05-27T08:40:00-04:00", headline: "Energy storage deployments hit a quarterly record", summary: "The storage segment continues to outgrow the auto unit.", url: "https://electrek.co/" },
        { source: "The Wall Street Journal", publishedAt: "2026-05-26T07:30:00-04:00", headline: "Regulators open review of driver-assist marketing", summary: "The probe focuses on advertising language.", url: "https://www.wsj.com/business/autos" },
        { source: "MarketWatch", publishedAt: "2026-05-23T15:15:00-04:00", headline: "Short interest ticks higher into the summer", summary: "Bearish positioning rose modestly week over week.", url: "https://www.marketwatch.com/" }
      ],
      filings: [
        { accessionNumber: "0001628280-26-000099", form: "10-Q", filedAt: "2026-04-24", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=TSLA&type=10-Q" },
        { accessionNumber: "0001628280-26-000071", form: "8-K", filedAt: "2026-04-22", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=TSLA&type=8-K" },
        { accessionNumber: "0001628280-26-000020", form: "10-K", filedAt: "2026-01-29", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=TSLA&type=10-K" }
      ],
      briefing: "broke <b>below 180.00</b> — your sell-side alert fired earlier today; delivery estimates were trimmed by several desks."
    },

    MSFT: {
      profile: { name: "Microsoft Corp.", exchange: "NASDAQ", currency: "USD" },
      quote: { price: 432.55, change: 1.74, changePercent: 0.4, dayOpen: 431.10, dayHigh: 434.00, dayLow: 429.10, previousClose: 430.81, observedAt: "2026-05-30T15:40:00-04:00" },
      weekChangePct: 0.9, seed: 19,
      fundamentals: { peRatio: 36.2, pbRatio: 12.4, eps: 11.95, dividendYield: 0.69, marketCap: 3_210_000_000_000, fiftyTwoWeekHigh: 468.35, fiftyTwoWeekLow: 362.90, beta: 0.91 },
      news: [
        { source: "Bloomberg", publishedAt: "2026-05-30T10:15:00-04:00", headline: "Azure growth steadies as AI workloads scale", summary: "Cloud revenue continued to compound at a healthy clip.", url: "https://www.bloomberg.com/technology" },
        { source: "Reuters", publishedAt: "2026-05-29T13:05:00-04:00", headline: "Microsoft deepens enterprise copilot rollout", summary: "More seats were added across large commercial accounts.", url: "https://www.reuters.com/technology/" },
        { source: "CNBC", publishedAt: "2026-05-27T11:40:00-04:00", headline: "Data-center spending plan reaffirmed for fiscal 2027", summary: "Management held its elevated capex outlook.", url: "https://www.cnbc.com/technology/" },
        { source: "The Verge", publishedAt: "2026-05-26T09:00:00-04:00", headline: "Windows update brings deeper on-device assistant features", summary: "New capabilities target newer silicon.", url: "https://www.theverge.com/" },
        { source: "MarketWatch", publishedAt: "2026-05-23T14:30:00-04:00", headline: "Gaming segment flat ahead of holiday slate", summary: "Console and content revenue held steady.", url: "https://www.marketwatch.com/" }
      ],
      // MSFT: no recent filings in the demo window → demonstrates the EMPTY state
      filings: [],
      filingsState: "empty",
      briefing: "is flat on the week; no alerts triggered and Azure growth steadied as AI workloads scaled."
    },

    AMD: {
      profile: { name: "Advanced Micro Devices", exchange: "NASDAQ", currency: "USD" },
      quote: { price: 162.33, change: -1.47, changePercent: -0.9, dayOpen: 163.90, dayHigh: 165.70, dayLow: 160.10, previousClose: 163.80, observedAt: "2026-05-30T15:39:00-04:00" },
      weekChangePct: -1.2, seed: 23,
      fundamentals: { peRatio: 48.9, pbRatio: 4.1, eps: 3.32, dividendYield: null, marketCap: 262_000_000_000, fiftyTwoWeekHigh: 211.38, fiftyTwoWeekLow: 116.40, beta: 1.66 },
      // AMD: the news feed times out in the demo → demonstrates a section-ISOLATED error + retry
      news: [],
      newsState: "error",
      filings: [
        { accessionNumber: "0000002488-26-000060", form: "10-Q", filedAt: "2026-05-06", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AMD&type=10-Q" },
        { accessionNumber: "0000002488-26-000044", form: "8-K", filedAt: "2026-05-05", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AMD&type=8-K" },
        { accessionNumber: "0000002488-26-000018", form: "10-K", filedAt: "2026-02-04", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AMD&type=10-K" }
      ],
      briefing: "saw a <b>volume spike</b> with little price movement — worth a look once the news feed recovers."
    },

    META: {
      profile: { name: "Meta Platforms Inc.", exchange: "NASDAQ", currency: "USD" },
      quote: { price: 502.10, change: 10.32, changePercent: 2.1, dayOpen: 492.50, dayHigh: 504.90, dayLow: 488.00, previousClose: 491.78, observedAt: "2026-05-30T15:42:00-04:00" },
      weekChangePct: 5.3, seed: 31,
      fundamentals: { peRatio: 27.5, pbRatio: 8.0, eps: 18.26, dividendYield: 0.40, marketCap: 1_280_000_000_000, fiftyTwoWeekHigh: 542.80, fiftyTwoWeekLow: 396.40, beta: 1.29 },
      news: [
        { source: "Reuters", publishedAt: "2026-05-30T12:00:00-04:00", headline: "Meta climbs into earnings as ad pricing firms", summary: "Average price per ad rose alongside impression growth.", url: "https://www.reuters.com/technology/" },
        { source: "Bloomberg", publishedAt: "2026-05-29T10:45:00-04:00", headline: "Reality Labs losses narrow modestly", summary: "Hardware costs eased even as the segment kept investing.", url: "https://www.bloomberg.com/technology" },
        { source: "CNBC", publishedAt: "2026-05-28T13:25:00-04:00", headline: "Open-source model release draws developer interest", summary: "The latest weights were downloaded widely in days.", url: "https://www.cnbc.com/technology/" },
        { source: "The Information", publishedAt: "2026-05-27T08:10:00-04:00", headline: "Engagement on short video continues to grow", summary: "Time spent rose across the main apps.", url: "https://www.theinformation.com/" },
        { source: "MarketWatch", publishedAt: "2026-05-23T15:00:00-04:00", headline: "Buyback and first dividend underpin the stock", summary: "Capital returns remain a part of the story.", url: "https://www.marketwatch.com/" }
      ],
      filings: [
        { accessionNumber: "0001326801-26-000050", form: "10-Q", filedAt: "2026-05-01", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=META&type=10-Q" },
        { accessionNumber: "0001326801-26-000033", form: "8-K", filedAt: "2026-04-30", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=META&type=8-K" },
        { accessionNumber: "0001326801-26-000015", form: "10-K", filedAt: "2026-01-30", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=META&type=10-K" },
        { accessionNumber: "0001326801-26-000011", form: "DEF 14A", filedAt: "2026-04-12", primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=META&type=DEF+14A" }
      ],
      briefing: "reports <b>earnings 06/12</b>; up +5.3% into the print as ad pricing firmed."
    }
  };

  // Catalogue of addable symbols (mirrors the dashboard) — used to synthesise
  // a complete-but-deterministic detail page so every "Open full view" resolves.
  const CATALOG = [
    ["GOOGL", "Alphabet Inc."], ["AMZN", "Amazon.com"], ["NFLX", "Netflix Inc."], ["AVGO", "Broadcom Inc."],
    ["JPM", "JPMorgan Chase"], ["DIS", "Walt Disney Co."], ["UBER", "Uber Technologies"], ["COIN", "Coinbase Global"],
    ["PLTR", "Palantir Tech."], ["SHOP", "Shopify Inc."], ["INTC", "Intel Corp."], ["BABA", "Alibaba Group"],
    ["CRM", "Salesforce Inc."], ["ORCL", "Oracle Corp."], ["SOFI", "SoFi Technologies"], ["RIVN", "Rivian Auto."]
  ];

  const SYNTH_SOURCES = ["Reuters", "Bloomberg", "CNBC", "MarketWatch", "Barron's", "The Wall Street Journal", "Seeking Alpha"];
  const SYNTH_HEADLINES = [
    "{C} steadies as the broader tape firms",
    "Analysts revisit estimates for {S} after the latest update",
    "{C} draws fresh attention from options traders",
    "What's next for {S}: three things to watch",
    "{C} holds key technical level, chartists say",
    "Sector rotation puts {S} back in focus",
    "{C} guidance reaffirmed; margins steady"
  ];
  const SYNTH_FORMS = ["10-Q", "8-K", "10-K", "DEF 14A"];

  // Deterministic PRNG keyed by ticker
  function rngFor(sym) {
    let s = 7 + sym.split("").reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 9973;
    return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  }
  function isoDaysAgo(days, hour) {
    const base = new Date("2026-05-30T16:00:00-04:00");
    base.setDate(base.getDate() - days);
    if (hour != null) base.setHours(hour, (hour * 7) % 60, 0, 0);
    return base.toISOString();
  }

  function synth(sym, co) {
    const r = rngFor(sym);
    const seed = 3 + Math.floor(r() * 44);
    const price = +(48 + r() * 460).toFixed(2);
    const changePercent = +(((r() * 9) - 4.2)).toFixed(1);
    const change = +((price * changePercent) / 100).toFixed(2);
    const previousClose = +(price - change).toFixed(2);
    const dayHigh = +(Math.max(price, previousClose) * (1 + r() * 0.012)).toFixed(2);
    const dayLow = +(Math.min(price, previousClose) * (1 - r() * 0.012)).toFixed(2);
    const dayOpen = +(previousClose * (1 + (r() - 0.5) * 0.01)).toFixed(2);
    const weekChangePct = +(((r() * 13) - 6)).toFixed(1);
    const company = co || sym;
    const first = company.split(/[ .]/)[0];

    // fundamentals — sprinkle a couple of nulls deterministically to exercise "—"
    const noDiv = r() > 0.55;
    const noPb = r() > 0.85;
    const cap = Math.round((price * (0.4 + r() * 5) * 1e9));
    const fundamentals = {
      peRatio: +(12 + r() * 60).toFixed(1),
      pbRatio: noPb ? null : +(1.5 + r() * 18).toFixed(1),
      eps: +(0.6 + r() * 16).toFixed(2),
      dividendYield: noDiv ? null : +(r() * 2.4).toFixed(2),
      marketCap: cap,
      fiftyTwoWeekHigh: +(price * (1.04 + r() * 0.45)).toFixed(2),
      fiftyTwoWeekLow: +(price * (0.45 + r() * 0.3)).toFixed(2),
      beta: +(0.6 + r() * 1.9).toFixed(2)
    };

    const newsCount = 7;
    const news = Array.from({ length: newsCount }).map((_, i) => ({
      source: SYNTH_SOURCES[Math.floor(r() * SYNTH_SOURCES.length)],
      publishedAt: isoDaysAgo(i, 15 - i),
      headline: SYNTH_HEADLINES[i % SYNTH_HEADLINES.length].replace("{C}", company).replace("{S}", first),
      summary: "Coverage of " + company + " and the latest moves around the name.",
      url: "https://www.google.com/search?q=" + encodeURIComponent(company + " stock news")
    }));

    const filings = Array.from({ length: 3 }).map((_, i) => ({
      accessionNumber: "0000000000-26-0000" + (10 + i),
      form: SYNTH_FORMS[i % SYNTH_FORMS.length],
      filedAt: isoDaysAgo(7 + i * 21).slice(0, 10),
      primaryDocumentUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&company=" + encodeURIComponent(company) + "&type=" + SYNTH_FORMS[i % SYNTH_FORMS.length].replace(/ /g, "+")
    }));

    return {
      profile: { name: company, exchange: "NASDAQ", currency: "USD" },
      quote: { price, change, changePercent, dayOpen, dayHigh, dayLow, previousClose, observedAt: "2026-05-30T15:40:00-04:00" },
      weekChangePct, seed, fundamentals, news, filings,
      synthesised: true,
      briefing: "isn't a hand-tracked name — these figures are live, deterministic estimates. Add it to your watchlist to start tracking alerts."
    };
  }

  function resolve(symRaw) {
    const sym = (symRaw || "").toUpperCase().trim();
    if (!sym || !/^[A-Z.\-]{1,8}$/.test(sym)) return null;
    if (STOCKS[sym]) return Object.assign({ ticker: sym }, STOCKS[sym]);
    const cat = CATALOG.find(([s]) => s === sym);
    if (cat) return Object.assign({ ticker: sym }, synth(sym, cat[1]));
    return null; // unknown → page-level "We couldn't find {TICKER}"
  }

  window.STOCKY_DATA = { STOCKS, CATALOG, resolve, synth };
})();
