(() => {
  "use strict";
  const S = window.OOXXOnline;
  const $ = id => document.getElementById(id);
  const el = {
    createBox: $("create-box"), name: $("room-name"), pass: $("room-pass"), createBtn: $("create-btn"),
    owned: $("owned-box"), code: $("owned-code"), ownedName: $("owned-name"), ownedStatus: $("owned-status"),
    del: $("del-btn"), enter: $("enter-btn"), note: $("my-note"), err: $("my-err"),
    list: $("room-list"), count: $("room-count"), empty: $("list-empty"), search: $("search"),
    pd: $("pass-dlg"), pdDesc: $("pass-desc"), pdIn: $("pass-input"), pdErr: $("pass-err"), pdYes: $("pass-yes"), pdNo: $("pass-no"),
    confirm: $("confirm"), confirmDesc: $("confirm-desc"), yes: $("confirm-yes"), no: $("confirm-no"),
    invite: $("invite-btn"),
    jd: $("join-dlg"), jTitle: $("join-title"), jInfo: $("join-info"), jCode: $("join-code"), jName: $("join-name"), jHost: $("join-host"), jState: $("join-state"),
    jDesc: $("join-desc"), jPass: $("join-pass"), jErr: $("join-err"), jYes: $("join-yes"), jNo: $("join-no"),
  };
  let rooms = [];
  let busy = false;

  const goRoom = id => { location.href = `play.html?mode=online&room=${id}`; };
  const statusText = r => (r.guestUid ? "對戰中" : "等待對手加入");
  const ERR = {
    owned: "你已有一間房，請先刪除。",
    login: "請先登入再使用。", pass: "密碼錯誤。", gone: "房間已不存在。", full: "房間已滿。", id: "房號產生失敗，請再試一次。", network: "連線失敗，請檢查網路。", perm: "沒有權限：請先在 Firebase 開放 OOXX 房間規則。",
  };
  function showErr(msg) { el.err.textContent = msg || ""; el.err.hidden = !msg; }

  function mk(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function render() {
    const uid = S.me().uid;
    const mine = rooms.find(r => r.hostUid === uid) || null;

    el.createBox.hidden = !!mine;
    el.owned.hidden = !mine;
    el.note.hidden = false;
    if (mine) {
      el.code.textContent = mine.id;
      el.ownedName.textContent = (mine.passHash ? "🔒 " : "") + (mine.name || "未命名房間");
      el.ownedStatus.textContent = statusText(mine) + (mine.guestUid ? `：${mine.guestName || "對手"}` : "");
      el.invite.hidden = !!mine.guestUid;   // 對手到齊後不用再邀請
    }

    const q = S.normalizeId(el.search.value);
    const shown = rooms.filter(r => !q || r.id.includes(q));
    el.count.textContent = rooms.length;
    el.list.textContent = "";
    shown.forEach(r => {
      const isMine = r.hostUid === uid;
      const inRoom = isMine || r.guestUid === uid;
      const full = !!r.guestUid;
      const card = mk("div", "room-card" + (isMine ? " is-mine" : ""));
      card.appendChild(mk("span", "room-code", r.id));
      const meta = mk("div", "room-meta");
      meta.appendChild(mk("strong", "", (r.passHash ? "🔒 " : "") + (r.name || "未命名房間")));
      meta.appendChild(mk("span", "", `房主：${r.hostName || "玩家"}`));
      card.appendChild(meta);
      card.appendChild(mk("span", "pill " + (full ? "busy" : "open"), `${full ? 2 : 1}/2 ${full ? "對戰中" : "等待中"}`));
      const btn = mk("button", "btn sm" + (!full || inRoom ? " btn-primary" : ""), isMine ? "進入" : inRoom ? "回到房間" : full ? "已滿" : "加入");
      btn.type = "button";
      btn.disabled = full && !inRoom;
      btn.addEventListener("click", () => join(r.id, r.passHash && !inRoom));
      card.appendChild(btn);
      el.list.appendChild(card);
    });
    el.empty.hidden = shown.length > 0;
    if (!shown.length) el.empty.textContent = q ? "找不到這個房號" : "還沒有房間，建立一間吧！";
  }

  async function join(id, needPass) {
    if (busy) return;
    showErr("");
    const pass = needPass ? await askPass(id) : "";
    if (pass === null) return;   // 取消輸入
    busy = true;
    try {
      const res = await S.joinRoom(id, pass);
      if (res.ok) goRoom(id);
      else if (res.error === "pass") { showErr(ERR.pass); }
      else showErr(ERR[res.error] || "無法加入。");
    } finally { busy = false; }
  }

  // 密碼輸入視窗：回傳密碼字串；取消回傳 null
  function askPass(id) {
    return new Promise(resolve => {
      el.pdDesc.textContent = `房間 ${id} 需要密碼。`;
      el.pdIn.value = ""; el.pdErr.hidden = true; el.pd.hidden = false; el.pdIn.focus();
      const done = v => {
        el.pd.hidden = true;
        el.pdYes.removeEventListener("click", ok); el.pdNo.removeEventListener("click", no);
        el.pdIn.removeEventListener("keydown", key);
        resolve(v);
      };
      const ok = () => done(el.pdIn.value);
      const no = () => done(null);
      const key = e => { if (e.key === "Enter") { e.preventDefault(); ok(); } else if (e.key === "Escape") no(); };
      el.pdYes.addEventListener("click", ok); el.pdNo.addEventListener("click", no); el.pdIn.addEventListener("keydown", key);
    });
  }

  // 注意：MiniHub 的 iframe sandbox 沒有 allow-forms，<form> 送出會被瀏覽器直接擋掉，
  // 所以建立房間改用按鈕 click ＋ Enter 鍵，不使用 form submit。
  async function doCreate() {
    if (busy) return;
    busy = true; showErr(""); el.createBtn.disabled = true;
    const label = el.createBtn.textContent;
    el.createBtn.textContent = "建立中…";
    try {
      const res = await S.createRoom(el.name.value, el.pass.value);
      if (res.ok) { el.pass.value = ""; goRoom(res.room.id); }
      else showErr(res.error === "fail" ? `建立失敗（${res.code || "未知錯誤"}），請再試一次。` : (ERR[res.error] || "建立失敗，請再試一次。"));
    } catch (e) {
      showErr(ERR.network);
    } finally { busy = false; el.createBtn.disabled = false; el.createBtn.textContent = label; }
  }
  el.createBtn.addEventListener("click", doCreate);
  [el.name, el.pass].forEach(i => i.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); doCreate(); } }));

  el.enter.addEventListener("click", () => {
    const mine = rooms.find(r => r.hostUid === S.me().uid);
    if (mine) goRoom(mine.id);
  });

  // 刪除房間（二次確認）
  el.del.addEventListener("click", () => {
    const mine = rooms.find(r => r.hostUid === S.me().uid);
    if (!mine) return;
    el.confirmDesc.textContent = mine.guestUid
      ? `房間 ${mine.id} 對戰中，刪除後對手會被請出。`
      : `房間 ${mine.id} 將被刪除。`;
    el.confirm.hidden = false;
    el.yes.focus();
  });
  el.no.addEventListener("click", () => { el.confirm.hidden = true; });
  el.confirm.addEventListener("click", e => { if (e.target === el.confirm) el.confirm.hidden = true; });
  document.addEventListener("keydown", e => { if (e.key === "Escape") el.confirm.hidden = true; });
  el.yes.addEventListener("click", async () => {
    const mine = rooms.find(r => r.hostUid === S.me().uid);
    el.confirm.hidden = true;
    if (mine) await S.deleteRoom(mine.id);
  });

  el.search.addEventListener("input", () => { el.search.value = S.normalizeId(el.search.value); render(); });
  $("back").addEventListener("click", () => { location.href = "index.html"; });

  S.subscribeList(rows => { rooms = rows; render(); });
  try { MiniHub.onChange(render); } catch (e) { /* 忽略 */ }

  // ===== 邀請：我的房間 → QR 視窗 =====
  el.invite.addEventListener("click", () => {
    const mine = rooms.find(r => r.hostUid === S.me().uid);
    if (mine && window.MiniHubInvite) MiniHubInvite.open({ game: "ooxx", room: mine.id, name: mine.name, locked: !!mine.passHash });
  });

  // ===== 被邀請：平台帶入 ?join=房號（已登入）→ 先顯示確認框，按「加入」才真的加入 =====
  const INVITE_ID = (() => { try { return S.normalizeId(new URLSearchParams(location.search).get("join") || ""); } catch (e) { return ""; } })();
  let jdYes = null;
  function closeJoin() { el.jd.hidden = true; jdYes = null; }
  function jdErr(msg) { el.jErr.textContent = msg || ""; el.jErr.hidden = !msg; }
  // 設定確認框內容：info = 是否顯示房間資訊；yes = 主按鈕文字（null = 只留「關閉」）
  function jdShow({ title, desc, room, yes, onYes, pass }) {
    el.jTitle.textContent = title;
    el.jDesc.textContent = desc || "";
    el.jInfo.hidden = !room;
    if (room) {
      el.jCode.textContent = room.id;
      el.jName.textContent = (room.passHash ? "🔒 " : "") + (room.name || "未命名房間");
      el.jHost.textContent = `房主：${room.hostName || "玩家"}`;
      el.jState.textContent = `${room.guestUid ? 2 : 1}/2 ${room.guestUid ? "對戰中" : "等待中"}`;
    }
    el.jPass.hidden = !pass; el.jPass.value = "";
    jdErr("");
    el.jYes.hidden = !yes; el.jYes.disabled = false;
    if (yes) el.jYes.textContent = yes;
    el.jNo.textContent = yes ? "取消" : "關閉";
    el.jNo.parentNode.classList.toggle("one", !yes);
    jdYes = onYes || null;
    el.jd.hidden = false;
    (pass ? el.jPass : yes ? el.jYes : el.jNo).focus();
  }
  async function doJoin(id, locked) {
    if (busy) return;
    busy = true; jdErr(""); el.jYes.disabled = true;
    try {
      const res = await S.joinRoom(id, locked ? el.jPass.value : "");
      if (res.ok) { closeJoin(); goRoom(id); return; }
      if (res.error === "gone" || res.error === "full") {   // 已經不能加入：改成只顯示原因
        jdShow({ title: res.error === "gone" ? "房間不存在" : "房間已滿", desc: res.error === "gone" ? `房間 ${id} 已被刪除或已過期。` : `房間 ${id} 已經有兩位玩家。` });
        return;
      }
      jdErr(res.error === "pass" ? ERR.pass : (ERR[res.error] || "無法加入。"));
    } finally { busy = false; el.jYes.disabled = false; }
  }
  async function showInvite() {
    let room = null;
    try { room = await S.get(INVITE_ID); }
    catch (e) { jdShow({ title: "無法取得房間資訊", desc: "連線失敗，請檢查網路後重試。", yes: "重試", onYes: showInvite }); return; }
    const uid = S.me().uid;
    if (!room) return jdShow({ title: "房間不存在", desc: `房間 ${INVITE_ID} 已被刪除或已過期。` });
    if (room.hostUid === uid || room.guestUid === uid) return jdShow({ title: "你已在這間房間", desc: "要回到房間嗎？", room, yes: "進入房間", onYes: () => { closeJoin(); goRoom(room.id); } });
    if (room.guestUid) return jdShow({ title: "房間已滿", desc: "這間房間已經有兩位玩家，無法加入。", room });
    const locked = !!room.passHash;
    jdShow({ title: "加入房間？", desc: locked ? "這間房間有設定密碼，請輸入密碼後加入。" : "確認後會加入這間房間並開始對戰。", room, yes: "加入", pass: locked, onYes: () => doJoin(room.id, locked) });
  }
  async function handleInvite() {
    if (!S.isId(INVITE_ID)) return;
    try { history.replaceState(null, "", location.pathname); } catch (e) { /* 忽略 */ }   // 清掉 ?join=，重新整理不會再跳一次
    if (!S.me().loggedIn) {   // 未登入（gate.js 會蓋上登入提示）：登入後再顯示
      await new Promise(res => { const off = MiniHub.onChange(() => { if (S.me().loggedIn) { off(); res(); } }); });
    }
    showInvite();
  }
  el.jYes.addEventListener("click", () => { if (jdYes) jdYes(); });
  el.jNo.addEventListener("click", closeJoin);
  el.jPass.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); el.jYes.click(); } });
  el.jd.addEventListener("click", e => { if (e.target === el.jd) closeJoin(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !el.jd.hidden) closeJoin(); });
  handleInvite();
})();
