(() => {
  "use strict";
  // 細胞吞食多人場登入門檻：未登入時蓋上提示，登入後自動解除。
  // 與 OOXX 不同：這裡可以按「改玩練習場」取消，因為練習場不需要登入。
  // 用法：AgarGate.require({ onLogin, onCancel })
  //   已登入 → 直接回傳 true（不呼叫任何 callback）
  //   未登入 → 顯示提示並回傳 false；之後登入會呼叫 onLogin，按取消會呼叫 onCancel
  const WAIT_RESTORE_MS = 8000;   // 分頁內已有登入狀態時，等 Firebase 還原登入，避免畫面閃一下
  const born = Date.now();
  let el = null, timer = 0, opts = null;

  const P = (() => { try { return parent !== window && parent.document ? parent : null; } catch (e) { return null; } })();
  const loggedIn = () => { try { return !!(window.MiniHub && MiniHub.player().loggedIn); } catch (e) { return false; } };
  const restoring = () => { try { return !!(P && P.MiniHubAuth && P.MiniHubAuth.hasSession() && Date.now() - born < WAIT_RESTORE_MS); } catch (e) { return false; } };

  function build() {
    const box = document.createElement("div");
    box.className = "agar-gate";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "agarGateTitle");

    const card = document.createElement("div");
    card.className = "agar-gate-card";

    const ico = document.createElement("div");
    ico.className = "agar-gate-icon";
    ico.textContent = "🔒";

    const h = document.createElement("h2");
    h.id = "agarGateTitle";
    h.textContent = "請先登入";

    const p = document.createElement("p");
    p.textContent = P
      ? "多人場需要登入後才能遊玩，請先登入帳號。"
      : "多人場需要登入後才能遊玩，請從 MiniHub 首頁進入並登入。";

    card.append(ico, h, p);

    let loginBtn = null;
    if (P && P.document.getElementById("loginBtn")) {
      loginBtn = document.createElement("button");
      loginBtn.type = "button";
      loginBtn.className = "play-button agar-gate-login";
      loginBtn.innerHTML = "<span>前往登入</span><span class=\"play-arrow\" aria-hidden=\"true\">→</span>";
      loginBtn.addEventListener("click", () => {
        try {
          if (P.MiniHubOpenLogin) P.MiniHubOpenLogin();
          else P.document.getElementById("loginBtn").click();
        } catch (e) { /* 忽略 */ }
      });
      card.appendChild(loginBtn);
    }

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "secondary-button";
    cancel.textContent = opts && opts.cancelText ? opts.cancelText : "改玩練習場";
    cancel.addEventListener("click", dismiss);
    card.appendChild(cancel);

    box.appendChild(card);
    return { box, focus: loginBtn || cancel };
  }

  function close() {
    clearTimeout(timer);
    if (el) { el.remove(); el = null; }
    document.removeEventListener("keydown", onKey, true);
  }

  function dismiss() {
    const o = opts;
    opts = null;
    close();
    if (o && typeof o.onCancel === "function") o.onCancel();
  }

  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); dismiss(); }
  }

  function render() {
    clearTimeout(timer);
    if (!opts) return;
    if (loggedIn()) {
      const o = opts;
      opts = null;
      close();
      if (typeof o.onLogin === "function") o.onLogin();
      return;
    }
    if (restoring()) { timer = setTimeout(render, 500); return; }
    if (el) return;
    const b = build();
    el = b.box;
    document.body.appendChild(el);
    document.addEventListener("keydown", onKey, true);
    b.focus.focus();
  }

  window.AgarGate = {
    isLoggedIn: loggedIn,
    blocked: () => !!el,
    require(o) {
      if (loggedIn()) return true;
      opts = o || {};
      render();
      return false;
    },
    cancel() { opts = null; close(); }
  };

  try { if (window.MiniHub) MiniHub.onChange(render); } catch (e) { /* 忽略 */ }
})();
