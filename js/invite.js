/**
 * MiniHub 房間邀請視窗（QR Code + 房號 + 複製連結）
 * 用法（遊戲頁，需先載入 minihub-sdk.js 與 qrcode.js）：
 *   <script src="../../js/minihub-sdk.js"></script>
 *   <script src="../../js/qrcode.js"></script>
 *   <script src="../../js/invite.js"></script>
 *   MiniHubInvite.open({ game: "ooxx", room: "123456", name: "週末對戰", locked: true });
 * QR 內容只有「遊戲 + 房號」（不含密碼）；掃描後需先登入平台，再於遊戲內的確認框決定是否加入。
 * 連結由 MiniHub.inviteUrl(game, room) 產生，遊戲需在 js/games.js 登記 joinPath 才能接收邀請。
 */
(function () {
  "use strict";
  var STYLE_ID = "mhi-style", box = null, lastFocus = null, copyTimer = 0;

  function css() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement("style");
    s.id = STYLE_ID;
    s.textContent =
      ".mhi-ov{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,12,9,.82);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px);font-family:'Noto Sans TC','PingFang TC','Microsoft JhengHei',system-ui,sans-serif}" +
      ".mhi-card{width:min(360px,100%);max-height:100%;overflow:auto;padding:22px 18px 18px;text-align:center;color:#eef3e8;border:1px solid rgba(167,237,49,.4);border-radius:18px;background:linear-gradient(150deg,rgba(34,40,30,.98),rgba(22,26,21,.98))}" +
      ".mhi-card h2{margin:0 0 12px;font-size:21px;letter-spacing:1px}" +
      ".mhi-qr{width:min(236px,70vw);margin:0 auto 12px;padding:6px;border-radius:12px;background:#fff;line-height:0}" +
      ".mhi-qr svg{width:100%;height:auto;display:block}" +
      ".mhi-code{display:inline-block;padding:7px 12px;border-radius:10px;background:rgba(0,0,0,.35);color:#a7ed31;font:800 24px/1 ui-monospace,'SF Mono',Menlo,Consolas,monospace;letter-spacing:3px}" +
      ".mhi-name{margin:8px 0 0;font-size:16px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".mhi-lock{margin:4px 0 0;font-size:14px;color:#c3ccbc}" +
      ".mhi-link{display:flex;gap:8px;margin-top:14px}" +
      ".mhi-link input{flex:1;min-width:0;min-height:42px;padding:0 10px;border:1px solid rgba(255,255,255,.16);border-radius:10px;background:rgba(0,0,0,.28);color:#eef3e8;font:inherit;font-size:13px;-webkit-user-select:text;user-select:text}" +
      ".mhi-btn{min-height:42px;padding:0 16px;border:1px solid rgba(255,255,255,.13);border-radius:10px;background:#20251e;color:#eef3e8;font:inherit;font-size:15px;font-weight:700;white-space:nowrap;cursor:pointer;touch-action:manipulation}" +
      ".mhi-btn.pri{border-color:#b6f45b;background:linear-gradient(180deg,#b4f34b,#8bcf27);color:#17200d}" +
      ".mhi-btn:focus-visible{outline:2px solid #a7ed31;outline-offset:2px}" +
      ".mhi-tip{margin:12px 0 14px;color:#c3ccbc;font-size:13.5px;line-height:1.6}" +
      ".mhi-close{width:100%}";
    document.head.appendChild(s);
  }

  // 產生 QR 的 SVG 字串（外圍留 4 格空白，掃描器才認得出來）
  function qrSvg(text) {
    var qr = qrcode(0, "M");
    qr.addData(text); qr.make();
    var n = qr.getModuleCount(), q = 4, d = "", r, c;
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (qr.isDark(r, c)) d += "M" + (c + q) + " " + (r + q) + "h1v1h-1z";
    var size = n + q * 2;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + " " + size + '" shape-rendering="crispEdges" aria-hidden="true">' +
      '<rect width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function copyText(text, input) {
    function fallback() {
      try { input.focus(); input.select(); input.setSelectionRange(0, text.length); return document.execCommand("copy"); } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }

  function close() {
    if (!box) return;
    clearTimeout(copyTimer);
    document.removeEventListener("keydown", onKey, true);
    box.remove(); box = null;
    try { if (lastFocus && lastFocus.focus) lastFocus.focus(); } catch (e) {}
  }
  function onKey(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }

  function open(opt) {
    opt = opt || {};
    var room = String(opt.room || ""), game = String(opt.game || "");
    if (!room || !game || typeof qrcode !== "function") return false;
    close();
    css();
    var url = (window.MiniHub && MiniHub.inviteUrl) ? MiniHub.inviteUrl(game, room) : "";
    if (!url) return false;
    lastFocus = document.activeElement;

    box = mk("div", "mhi-ov");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "邀請好友");
    var card = mk("div", "mhi-card");
    card.appendChild(mk("h2", "", "邀請好友加入"));
    var qr = mk("div", "mhi-qr"); qr.setAttribute("role", "img"); qr.setAttribute("aria-label", "邀請 QR Code");
    qr.innerHTML = qrSvg(url);
    card.appendChild(qr);
    card.appendChild(mk("span", "mhi-code", room));
    if (opt.name) card.appendChild(mk("p", "mhi-name", String(opt.name)));
    card.appendChild(mk("p", "mhi-lock", opt.locked ? "🔒 有密碼：掃描後需輸入密碼才能加入" : "公開房間"));

    var row = mk("div", "mhi-link");
    var input = mk("input"); input.type = "text"; input.readOnly = true; input.value = url; input.setAttribute("aria-label", "邀請連結");
    input.addEventListener("focus", function () { input.select(); });
    var copy = mk("button", "mhi-btn pri", "複製連結"); copy.type = "button";
    copy.addEventListener("click", function () {
      copyText(url, input).then(function (ok) {
        copy.textContent = ok ? "已複製 ✓" : "請長按複製";
        clearTimeout(copyTimer);
        copyTimer = setTimeout(function () { copy.textContent = "複製連結"; }, 1800);
      });
    });
    row.appendChild(input); row.appendChild(copy);
    card.appendChild(row);

    card.appendChild(mk("p", "mhi-tip", "好友掃描後需先登入 MiniHub，再確認是否加入房間。"));
    var done = mk("button", "mhi-btn mhi-close", "關閉"); done.type = "button";
    done.addEventListener("click", close);
    card.appendChild(done);

    box.appendChild(card);
    box.addEventListener("click", function (e) { if (e.target === box) close(); });
    document.body.appendChild(box);
    document.addEventListener("keydown", onKey, true);
    copy.focus();
    return true;
  }

  window.MiniHubInvite = { open: open, close: close };
})();
