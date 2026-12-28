/* 3ENG.s bridge — added by 3ENG.s (www.3engs.com) on top of Velxio (AGPL-3.0).
 * The simulator runs inside an iframe on https://www.3engs.com/cad/esp32/.
 * The parent page sends a Firebase ID token through postMessage; this script
 * attaches it to the simulator's own /api/ requests (fetch + XHR/axios) and
 * reports sign-in / quota answers back to the parent page. */
(function () {
  var ALLOWED = ["https://www.3engs.com", "https://3engs.com", "http://localhost:8080", "http://127.0.0.1:8080"];
  var token = null, guest = false, parentOrigin = null, waiters = [];
  // API calls made before the parent sends the token wait for it (max 8 s)
  function whenToken() {
    if (token || guest) return Promise.resolve();
    return new Promise(function (res) { waiters.push(res); setTimeout(res, 8000); });
  }
  if (window.top === window) { // opened directly — send people to the site page
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) location.replace("https://www.3engs.com/cad/esp32/");
    return;
  }
  function tell(msg) { try { if (parentOrigin) parent.postMessage(msg, parentOrigin); } catch (e) {} }
  window.addEventListener("message", function (ev) {
    if (ALLOWED.indexOf(ev.origin) < 0 || !ev.data || typeof ev.data !== "object") return;
    parentOrigin = ev.origin;
    // Visitor without an account: the server serves ready builds only.
    if (ev.data.type === "3engs:guest") { guest = true; var g = waiters; waiters = []; g.forEach(function (f) { f(); }); return; }
    if (ev.data.type === "3engs:compile") { clickCompile(0); return; }
    if (ev.data.type === "3engs:token") { token = ev.data.token || null; if (token) { var w = waiters; waiters = []; w.forEach(function (f) { f(); }); } }
  });
  // The tab session id Velxio uses for its simulation sockets ("<sid>::<board>").
  // Created here if missing, with the same key the app reads (Esp32Bridge.getTabSessionId),
  // so the page can open the local-network bridge for this tab (3ENG Gateway).
  var sid = null;
  try {
    sid = sessionStorage.getItem("velxio-tab-id");
    if (!sid) { sid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); sessionStorage.setItem("velxio-tab-id", sid); }
  } catch (e) {}
  // ask every allowed origin; only the real parent will answer
  ALLOWED.forEach(function (o) { try { parent.postMessage({ type: "3engs:ready", sid: sid }, o); } catch (e) {} });

  // Admin warm-up (site page ?warm=1): press the editor's Compile button once it is ready
  function clickCompile(n) {
    var b = document.querySelector(".tb-btn-compile");
    if (b && !b.disabled) { b.click(); return; }
    if (n < 120) setTimeout(function () { clickCompile(n + 1); }, 500);
    else tell({ type: "3engs:compiled", state: "error", error: "no compile button" });
  }
  function watchStatus(url, text) {
    if (String(url).indexOf("/api/compile/status/") < 0) return;
    try { var j = JSON.parse(text); if (j && (j.state === "done" || j.state === "error")) tell({ type: "3engs:compiled", state: j.state, success: !!(j.result && j.result.success) }); } catch (e) {}
  }
  function isApi(url) {
    try { var u = new URL(url, location.href); return u.origin === location.origin && u.pathname.indexOf("/api/") === 0; } catch (e) { return false; }
  }
  function report(status, text, quotaHdr) {
    if (quotaHdr) { try { tell({ type: "3engs:quota", quota: JSON.parse(quotaHdr) }); } catch (e) {} }
    if (status !== 401 && status !== 402) return;
    try { var j = JSON.parse(text); if (j && j.threeengs) tell({ type: "3engs:gate", status: status, info: j.threeengs }); } catch (e) {}
  }
  var _fetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "", self = this;
    if (isApi(url) && !token && !guest) return whenToken().then(function () { return token || guest ? window.fetch.call(self, input, init) : _fetch.call(self, input, init); });
    if (token && isApi(url)) {
      init = init || {};
      var h = new Headers(init.headers || (typeof input !== "string" && input.headers) || {});
      if (!h.has("Authorization")) h.set("Authorization", "Bearer " + token);
      init.headers = h;
    }
    if (guest && !token && isApi(url)) {
      init = init || {};
      var gh = new Headers(init.headers || (typeof input !== "string" && input.headers) || {});
      gh.set("X-3engs-Guest", "1");
      init.headers = gh;
    }
    return _fetch.call(this, input, init).then(function (r) {
      if (isApi(url) && url.indexOf("/api/compile/status/") >= 0) r.clone().text().then(function (t) { watchStatus(url, t); });
      if (isApi(url) && (r.status === 401 || r.status === 402 || r.headers.get("X-3engs-Quota"))) {
        r.clone().text().then(function (t) { report(r.status, t, r.headers.get("X-3engs-Quota")); });
      }
      return r;
    });
  };
  var _open = XMLHttpRequest.prototype.open, _send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) { this.__api = isApi(url); this.__url = url; return _open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    var x = this, args = arguments;
    if (x.__api && !token && !guest && !x.__waited) { x.__waited = true; whenToken().then(function () { x.send.apply(x, args); }); return; }
    if (x.__api) {
      if (guest && !token) { try { x.setRequestHeader("X-3engs-Guest", "1"); } catch (e) {} }
      if (token) { try { x.setRequestHeader("Authorization", "Bearer " + token); } catch (e) {} }
      x.addEventListener("load", function () {
        try { report(x.status, x.responseText, x.getResponseHeader("X-3engs-Quota")); } catch (e) {}
        try { watchStatus(x.__url, x.responseText); } catch (e) {}
      });
    }
    return _send.apply(this, arguments);
  };
})();
