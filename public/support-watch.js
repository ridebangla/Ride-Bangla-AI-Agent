/*
 * Ride Bangla support reply watcher (no dependencies).
 * While any page of the site is open it checks for a new staff reply to the
 * visitor's ticket and shows a floating notice ("Open chat") plus a browser
 * notification when the tab is in the background.
 *
 *   <script src="/support-watch.js" data-mode="guest" data-api="/api/support-chat" defer></script>
 *   guest   - ticket id + secret saved by the contact form in
 *             localStorage["rb_last_ticket_thread"] ("/support-chat?id=..&k=..")
 *   account - logged-in site: GET data-api lists the user's tickets, each with
 *             lastStaffReplyAt; chat page is data-chat (default /contact/thread)
 * Fails silent on any error. A reply is announced once per browser.
 */
(function () {
  var s = document.currentScript;
  if (!s) return;
  var MODE = s.getAttribute("data-mode") || "guest";
  var API = s.getAttribute("data-api") || "/api/support-chat";
  var CHAT = s.getAttribute("data-chat") || "/support-chat";
  var SKIP = s.getAttribute("data-skip") || CHAT;
  var STORE = "rb_last_ticket_thread";
  var stopped = false;

  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch (e) { return null; }
  }
  function onChatPage() { return location.pathname.indexOf(SKIP) === 0; }

  function toast(text, href) {
    var old = document.getElementById("rb-support-toast");
    if (old) old.remove();
    var el = document.createElement("div");
    el.id = "rb-support-toast";
    el.setAttribute("role", "alert");
    el.style.cssText = "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483000;width:calc(100% - 32px);max-width:420px;background:#fff;color:#111827;border:1px solid #D1FAE5;border-radius:16px;padding:14px;box-shadow:0 8px 28px rgba(0,0,0,.18);font-family:system-ui,sans-serif";
    var t = document.createElement("div"); t.style.cssText = "font-weight:800;font-size:14px;color:#065F46"; t.textContent = "Support replied to your ticket";
    var b = document.createElement("div"); b.style.cssText = "font-size:14px;margin-top:4px;line-height:1.4"; b.textContent = (text || "").slice(0, 160);
    var row = document.createElement("div"); row.style.cssText = "display:flex;gap:16px;align-items:center;margin-top:10px";
    var open = document.createElement("a"); open.href = href; open.textContent = "Open chat";
    open.style.cssText = "background:#16A34A;color:#fff;font-weight:800;font-size:13px;border-radius:10px;padding:8px 16px;text-decoration:none";
    open.onclick = function () {
      try { if (window.Notification && Notification.permission === "default") Notification.requestPermission(); } catch (e) {}
    };
    var x = document.createElement("button"); x.textContent = "Dismiss";
    x.style.cssText = "background:none;border:0;color:#6B7280;font-weight:700;font-size:13px;cursor:pointer";
    x.onclick = function () { el.remove(); };
    row.appendChild(open); row.appendChild(x); el.appendChild(t); el.appendChild(b); el.appendChild(row);
    document.body.appendChild(el);
    try {
      if (window.Notification && Notification.permission === "granted" && document.hidden) {
        var n = new Notification("Support replied to your ticket", { body: (text || "").slice(0, 160) });
        n.onclick = function () { window.focus(); location.href = href; };
      }
    } catch (e) {}
  }

  function guestCheck() {
    var saved = ls(STORE) || "";
    var q = saved.split("?")[1];
    if (!q) return Promise.resolve();
    var p = new URLSearchParams(q), id = p.get("id"), k = p.get("k");
    if (!id || !k) return Promise.resolve();
    return fetch(API + "?id=" + encodeURIComponent(id) + "&k=" + encodeURIComponent(k), { cache: "no-store" })
      .then(function (r) { if (r.status === 404) { stopped = true; return null; } return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.messages) return;
        var latest = null;
        d.messages.forEach(function (m) { if (m.fromStaff && (!latest || m.createdAt > latest.createdAt)) latest = m; });
        if (!latest) return;
        var key = "rb_support_seen_" + id;
        var seen = Number(ls(key) || 0);
        if (onChatPage()) { ls(key, String(latest.createdAt)); return; }
        if (latest.createdAt > seen) { ls(key, String(latest.createdAt)); toast(latest.text, saved); }
      }).catch(function () {});
  }

  function accountCheck() {
    return fetch(API, { cache: "no-store", credentials: "same-origin" })
      .then(function (r) { if (r.status === 401) { return null; } return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.tickets) return;
        d.tickets.forEach(function (t) {
          if (!t.lastStaffReplyAt) return;
          var key = "rb_support_seen_" + t.id;
          var seen = Number(ls(key) || 0);
          var href = CHAT + "?id=" + encodeURIComponent(t.id);
          if (onChatPage()) { ls(key, String(t.lastStaffReplyAt)); return; }
          if (t.lastStaffReplyAt > seen) { ls(key, String(t.lastStaffReplyAt)); toast(t.lastStaffReply || "", href); }
        });
      }).catch(function () {});
  }

  function tick() {
    if (stopped) return;
    (MODE === "account" ? accountCheck() : guestCheck());
  }

  setTimeout(tick, 2500);
  setInterval(function () { if (!document.hidden) tick(); }, 25000);
  setInterval(function () { if (document.hidden) tick(); }, 120000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });
})();
