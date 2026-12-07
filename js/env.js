// 執行環境判斷（必須最先載入）：嚴格區分「瀏覽器 / Windows App / Android App」
//   瀏覽器版：不保存任何資料（離開網站即清除）
//   Windows / Android App：資料（含訪客成績）保存在該 App 內
//   App 無痕模式（window.MiniHubApp.incognito === true）：比照瀏覽器版，不保存
// 判定規則（缺一不可，任何一項不符一律當作瀏覽器）：
//   1. User-Agent 必須含 App 自己加上的識別字 MiniHubApp/Windows 或 MiniHubApp/Android（可後接 /版本號）
//   2. 識別字的平台必須和 UA 裡的系統相符（Windows → "Windows NT"；Android → "Android"）
//   3. 若 App 另外提供 window.MiniHubApp.platform，必須和 UA 識別字一致
// 一般瀏覽器、LINE / FB 等 App 內建瀏覽器、「; wv)」WebView、Electron、PWA 都不算 MiniHub App。
(function () {
  "use strict";
  var ua = "", uaPlat = "";
  try { ua = navigator.userAgent || ""; } catch (e) {}
  var m = /(?:^|[\s(;])MiniHubApp\/(Windows|Android)(?:\/([\w.\-]+))?/i.exec(ua);
  var plat = "web", ver = "";
  if (m) {
    uaPlat = m[1].toLowerCase();
    var uaOs = ua.replace(m[0], " ");   // 先拿掉識別字本身，否則 "MiniHubApp/Android" 會讓 /Android/ 永遠成立
    var osOk = uaPlat === "windows" ? /Windows NT/i.test(uaOs) : /Android/i.test(uaOs);
    var bridge = "";
    try { bridge = String((window.MiniHubApp && window.MiniHubApp.platform) || "").toLowerCase(); } catch (e) {}
    if (osOk && (!bridge || bridge === uaPlat)) { plat = uaPlat; ver = m[2] || ""; }
  }
  var isApp = plat !== "web";
  var incognito = false;   // 只有通過上面的 App 判定才讀取無痕旗標
  try { incognito = isApp && window.MiniHubApp.incognito === true; } catch (e) {}
  var env = Object.freeze({
    platform: plat,        // "web" | "windows" | "android"
    isApp: isApp,
    isWeb: !isApp,
    persist: isApp && !incognito,   // 是否允許把資料保存在本機（只有非無痕的 App 為 true）
    incognito: incognito,
    version: ver
  });
  try { Object.defineProperty(window, "MiniHubEnv", { value: env, configurable: false, writable: false }); } catch (e) { window.MiniHubEnv = env; }
  try { document.documentElement.setAttribute("data-env", plat); } catch (e) {}
})();
