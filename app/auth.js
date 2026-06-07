/* Stocky — auth flow logic (magic-link). Shared by signin/signup. */
(function () {
  "use strict";
  // theme
  var root = document.documentElement;
  var saved = localStorage.getItem("stocky-theme"); if (saved) root.setAttribute("data-theme", saved);
  var tbtn = document.getElementById("themeBtn");
  if (tbtn) tbtn.addEventListener("click", function () {
    var n = (root.getAttribute("data-theme") || "dark") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", n); localStorage.setItem("stocky-theme", n);
  });

  var card = document.getElementById("authCard");
  if (!card) return;
  var form = document.getElementById("authForm");
  var input = document.getElementById("authEmail");
  var field = document.getElementById("authField");
  var errEl = document.getElementById("authError");
  var btn = document.getElementById("authSubmit");
  var sentEmail = document.getElementById("sentEmail");
  var resendBtn = document.getElementById("resendBtn");
  var diffBtn = document.getElementById("diffBtn");
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function showError(msg) {
    if (errEl) { errEl.textContent = msg; errEl.style.display = msg ? "inline-flex" : "none"; }
    if (field) field.classList.toggle("has-error", !!msg);
    if (input) input.classList.toggle("input--error", !!msg);
  }

  function validEmail(v) { return v && v.length <= 254 && EMAIL_RE.test(v); }

  if (input) input.addEventListener("input", function () { if (errEl && errEl.style.display !== "none") showError(""); });

  function submit() {
    var v = (input.value || "").trim();
    if (!validEmail(v)) { showError("Enter a valid email address."); input.focus(); return; }
    showError("");
    btn.classList.add("btn--loading"); btn.setAttribute("aria-busy", "true"); input.disabled = true;
    setTimeout(function () {
      btn.classList.remove("btn--loading"); btn.removeAttribute("aria-busy"); input.disabled = false;
      if (sentEmail) sentEmail.textContent = v;
      card.setAttribute("data-state", "sent");
      startCooldown();
    }, 950);
  }

  if (form) form.addEventListener("submit", function (e) { e.preventDefault(); submit(); });

  // resend cooldown
  var cd = 0, cdTimer = null;
  function startCooldown() {
    cd = 30; tickCd();
    clearInterval(cdTimer);
    cdTimer = setInterval(function () { cd--; if (cd <= 0) { clearInterval(cdTimer); } tickCd(); }, 1000);
  }
  function tickCd() {
    if (!resendBtn) return;
    if (cd > 0) { resendBtn.setAttribute("disabled", ""); resendBtn.textContent = "Resend in " + cd + "s"; }
    else { resendBtn.removeAttribute("disabled"); resendBtn.textContent = "Resend link"; }
  }
  if (resendBtn) resendBtn.addEventListener("click", function () { if (cd > 0) return; startCooldown(); });
  if (diffBtn) diffBtn.addEventListener("click", function () {
    card.setAttribute("data-state", "form"); clearInterval(cdTimer);
    if (input) { input.value = ""; setTimeout(function () { input.focus(); }, 0); }
  });
})();
