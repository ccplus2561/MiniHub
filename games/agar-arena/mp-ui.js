(() => {
  "use strict";
  // 細胞吞食 多人場 —— 階段 1：只有介面，不連線、不含遊戲邏輯。
  // 這支檔案裡所有「範例資料」與「模擬行為」都集中在 FAKE 區塊與標示 [預覽] 的地方，
  // 階段 2 接上真正連線（online-store.js）時整段替換即可。
  const MH = window.MiniHub || null;
  const $ = id => document.getElementById(id);

  const el = {
    lobby: $("lobby"),
    mpLobby: $("mpLobby"),
    mpRoom: $("mpRoom"),
    back: $("mpBack"),
    meSkin: $("mpMeSkin"),
    meName: $("mpMeName"),
    quick: $("mpQuick"),
    create: $("mpCreate"),
    code: $("mpCode"),
    joinCode: $("mpJoinCode"),
    refresh: $("mpRefresh"),
    list: $("mpRoomList"),
    empty: $("mpEmpty"),
    leave: $("mpLeave"),
    roomTitle: $("mpRoomTitle"),
    roomCode: $("mpRoomCode"),
    copyCode: $("mpCopyCode"),
    roomMeta: $("mpRoomMeta"),
    slots: $("mpSlots"),
    ready: $("mpReady"),
    start: $("mpStart"),
    hint: $("mpHint"),
    createModal: $("mpCreateModal"),
    createName: $("mpCreateName"),
    createMax: [...document.querySelectorAll("[data-mp-max]")],
    createPw: $("mpCreatePw"),
    createOk: $("mpCreateOk"),
    createCancel: $("mpCreateCancel"),
    createError: $("mpCreateError"),
    pwModal: $("mpPwModal"),
    pwRoom: $("mpPwRoom"),
    pwInput: $("mpPwInput"),
    pwOk: $("mpPwOk"),
    pwCancel: $("mpPwCancel"),
    pwError: $("mpPwError"),
    toast: $("toast")
  };
  if (!el.mpLobby || !el.mpRoom) return;

  // ── 常數（階段 0 若決定不同的人數，改這裡）──────────────
  const MAX_PLAYERS_OPTIONS = [2, 4, 6, 8];
  const DEFAULT_MAX_PLAYERS = 8;
  const ROOM_NAME_MAX = 20;
  const PW_MIN = 4, PW_MAX = 8;
  const PALETTE = ["#55dfb1", "#56a9ff", "#b38aff", "#ff7a9e", "#ffc66e", "#8dd7e8"];

  // ── [預覽] 範例資料 ──────────────────────────────────
  const FAKE = {
    names: ["Mochi", "Byte", "Nova", "Orbit", "Mango", "Bubble", "Pixel", "Comet", "Kiwi", "Echo", "Zap", "Lumi"],
    rooms: [
      { code: "123456", name: "新手練習房", max: 8, count: 3, locked: false, status: "waiting" },
      { code: "482915", name: "高手對決", max: 8, count: 6, locked: true, status: "waiting" },
      { code: "730264", name: "週末小聚", max: 8, count: 8, locked: false, status: "waiting" },
      { code: "905173", name: "夜貓子", max: 6, count: 4, locked: false, status: "playing" }
    ],
    makePlayers(count, withHost) {
      const pool = FAKE.names.slice().sort(() => Math.random() - 0.5);
      return Array.from({ length: count }, (_, i) => ({
        id: "fake-" + pool[i % pool.length] + i,
        name: pool[i % pool.length],
        color: PALETTE[(i + 1) % PALETTE.length],
        ready: !(withHost && i === 0) && Math.random() < 0.6,
        host: withHost ? i === 0 : false,
        me: false
      }));
    }
  };

  // ── 狀態 ─────────────────────────────────────────────
  let rooms = FAKE.rooms.map(r => Object.assign({}, r));
  let room = null;                // 目前所在房間（等待室）
  let pendingRoom = null;         // 正在輸入密碼的房間
  let createMax = DEFAULT_MAX_PLAYERS;
  let toastTimer = 0;
  let simTimers = [];

  // ── 工具 ─────────────────────────────────────────────
  function h(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function toast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("is-visible"), 1900);
  }

  function myName() {
    try {
      const p = MH ? MH.player() : null;
      const n = p && p.loggedIn ? String(p.name || p.displayName || "") : "";
      return Array.from(n.trim().replace(/[<>]/g, "")).slice(0, 16).join("") || "玩家";
    } catch (e) { return "玩家"; }
  }

  function loggedIn() { return !!(window.AgarGate && AgarGate.isLoggedIn()); }

  function randomCode() {
    let c;
    do { c = String(Math.floor(100000 + Math.random() * 900000)); } while (rooms.some(r => r.code === c));
    return c;
  }

  // 把大廳目前選的細胞樣式畫到小圖
  function paintMySkin(canvas) {
    if (!canvas) return;
    const src = document.querySelector("#selectedSkinIcon canvas");
    const g = canvas.getContext("2d");
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (src) {
      g.drawImage(src, 0, 0, canvas.width, canvas.height);
    } else {
      g.fillStyle = PALETTE[0];
      g.beginPath();
      g.arc(canvas.width / 2, canvas.height / 2, canvas.width * 0.44, 0, Math.PI * 2);
      g.fill();
    }
  }

  function mySkinName() {
    const n = $("selectedSkinName");
    return n ? n.textContent : "";
  }

  // ── 畫面切換 ─────────────────────────────────────────
  function show(which) {
    el.lobby.hidden = which !== "main";
    el.mpLobby.hidden = which !== "lobby";
    el.mpRoom.hidden = which !== "room";
    if (which === "lobby" || which === "room") window.scrollTo(0, 0);
  }

  function anyOpen() { return !el.mpLobby.hidden || !el.mpRoom.hidden; }

  function exitToMain() {
    clearSim();
    room = null;
    closeCreate();
    closePw();
    show("main");
  }

  function open() {
    const ok = AgarGate.require({
      onLogin: () => open(),
      onCancel: () => document.dispatchEvent(new CustomEvent("agar:mp-exit"))
    });
    if (!ok) return;
    el.meName.textContent = myName();
    paintMySkin(el.meSkin);
    renderRooms();
    show("lobby");
  }

  // ── 房間列表 ─────────────────────────────────────────
  function badgeFor(r) {
    if (r.status === "playing") return { text: "遊戲中", cls: "is-playing" };
    if (r.count >= r.max) return { text: "已滿", cls: "is-full" };
    return { text: "等待中", cls: "is-waiting" };
  }

  function renderRooms() {
    el.list.replaceChildren();
    el.empty.hidden = rooms.length > 0;
    rooms.forEach(r => {
      const li = h("li", "mp-room-item");
      const main = h("div", "mp-room-main");
      const title = h("div", "mp-room-title");
      title.append(h("b", null, r.name));
      if (r.locked) { const lock = h("span", "mp-lock", "🔒"); lock.setAttribute("aria-label", "需要密碼"); title.append(lock); }
      main.append(title, h("span", "mp-room-meta", `房號 ${r.code}・${r.count} / ${r.max} 人`));

      const b = badgeFor(r);
      const badge = h("span", "mp-badge " + b.cls, b.text);

      const join = h("button", "mp-btn mp-btn-small", "加入");
      join.type = "button";
      const canJoin = r.status === "waiting" && r.count < r.max;
      join.disabled = !canJoin;
      join.addEventListener("click", () => tryJoin(r));

      li.append(main, badge, join);
      el.list.append(li);
    });
  }

  function tryJoin(r) {
    if (!loggedIn()) { open(); return; }
    if (r.status === "playing") { toast("這個房間正在遊戲中"); return; }
    if (r.count >= r.max) { toast("房間已滿"); return; }
    if (r.locked) { openPw(r); return; }
    enterRoom(r, false);
  }

  function joinByCode() {
    const code = el.code.value.replace(/\D/g, "").slice(0, 6);
    if (code.length !== 6) { toast("請輸入 6 碼房號"); el.code.focus(); return; }
    const r = rooms.find(x => x.code === code);
    if (!r) { toast("找不到房號 " + code); return; }
    el.code.value = "";
    tryJoin(r);
  }

  function quickJoin() {
    const r = rooms.find(x => x.status === "waiting" && x.count < x.max && !x.locked);
    if (r) { enterRoom(r, false); return; }
    toast("目前沒有可加入的房間，已為你建立新房間");
    createRoom(myName() + " 的房間", DEFAULT_MAX_PLAYERS, false);
  }

  // ── 建立房間視窗 ─────────────────────────────────────
  function openCreate() {
    el.createName.value = "";
    el.createName.placeholder = myName() + " 的房間";
    el.createPw.value = "";
    el.createError.textContent = "";
    setMax(DEFAULT_MAX_PLAYERS);
    el.createModal.hidden = false;
    el.createName.focus();
  }

  function closeCreate() { el.createModal.hidden = true; }

  function setMax(n) {
    createMax = n;
    el.createMax.forEach(b => {
      const on = Number(b.dataset.mpMax) === n;
      b.classList.toggle("is-selected", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }

  function submitCreate() {
    const name = Array.from(el.createName.value.trim().replace(/[<>]/g, "")).slice(0, ROOM_NAME_MAX).join("")
      || (myName() + " 的房間");
    const pw = el.createPw.value;
    if (pw && (pw.length < PW_MIN || pw.length > PW_MAX)) {
      el.createError.textContent = `密碼需為 ${PW_MIN}～${PW_MAX} 個字元，或留空代表公開房間`;
      el.createPw.focus();
      return;
    }
    closeCreate();
    createRoom(name, createMax, !!pw);
  }

  // [預覽] 只在本機建立假房間
  function createRoom(name, max, locked) {
    const r = { code: randomCode(), name, max, count: 1, locked, status: "waiting" };
    rooms.unshift(r);
    enterRoom(r, true);
  }

  // ── 密碼視窗 ─────────────────────────────────────────
  function openPw(r) {
    pendingRoom = r;
    el.pwRoom.textContent = r.name;
    el.pwInput.value = "";
    el.pwError.textContent = "";
    el.pwModal.hidden = false;
    el.pwInput.focus();
  }

  function closePw() { el.pwModal.hidden = true; pendingRoom = null; }

  function submitPw() {
    if (!pendingRoom) return;
    // [預覽] 之後由連線層驗證（密碼只存加鹽雜湊）；這裡只確認有輸入
    if (!el.pwInput.value) { el.pwError.textContent = "請輸入房間密碼"; el.pwInput.focus(); return; }
    const r = pendingRoom;
    closePw();
    enterRoom(r, false);
  }

  // ── 等待室 ───────────────────────────────────────────
  function clearSim() { simTimers.forEach(clearTimeout); simTimers = []; }

  function enterRoom(r, asHost) {
    clearSim();
    const me = { id: "me", name: myName(), color: PALETTE[0], ready: asHost, host: asHost, me: true };
    const others = asHost ? [] : FAKE.makePlayers(Math.max(1, r.count), true);
    room = {
      code: r.code, name: r.name, max: r.max, locked: r.locked,
      players: asHost ? [me] : [...others, me]
    };
    if (!asHost) { room.players.forEach(p => { if (p.host) p.ready = true; }); r.count = Math.min(r.max, r.count + 1); }
    el.roomTitle.textContent = r.name;
    el.roomCode.textContent = r.code;
    renderRoom();
    show("room");
    if (asHost) simulateJoins();
    else simulateReady();
  }

  // [預覽] 房主房間：每隔幾秒有假玩家加入並準備，方便看版面
  function simulateJoins() {
    const target = Math.min(room.max, Math.max(2, Math.min(4, room.max)));
    const pool = FAKE.names.slice().sort(() => Math.random() - 0.5);
    let i = 0;
    const add = () => {
      if (!room || room.players.length >= target) return;
      room.players.push({ id: "fake-" + i, name: pool[i % pool.length], color: PALETTE[(i + 1) % PALETTE.length], ready: false, host: false, me: false });
      const p = room.players[room.players.length - 1];
      i++;
      renderRoom();
      simTimers.push(setTimeout(() => { p.ready = true; renderRoom(); }, 1500 + Math.random() * 2500));
      simTimers.push(setTimeout(add, 3500));
    };
    simTimers.push(setTimeout(add, 2200));
  }

  // [預覽] 加入別人房間：還沒準備的假玩家陸續準備
  function simulateReady() {
    room.players.filter(p => !p.me && !p.ready).forEach(p => {
      simTimers.push(setTimeout(() => { p.ready = true; renderRoom(); }, 1500 + Math.random() * 3500));
    });
  }

  function leaveRoom() {
    clearSim();
    if (room) {
      const r = rooms.find(x => x.code === room.code);
      if (r) {
        const mine = room.players.find(p => p.me);
        if (mine && mine.host) rooms = rooms.filter(x => x !== r);    // [預覽] 房主離開 = 房間關閉
        else r.count = Math.max(0, r.count - 1);
      }
    }
    room = null;
    renderRooms();
    show("lobby");
  }

  function renderRoom() {
    if (!room) return;
    const me = room.players.find(p => p.me);
    el.roomMeta.textContent = `${room.players.length} / ${room.max} 位玩家${room.locked ? "・🔒 密碼房" : ""}`;

    el.slots.replaceChildren();
    for (let i = 0; i < room.max; i++) {
      const p = room.players[i];
      const slot = h("li", "mp-slot" + (p ? "" : " is-empty") + (p && p.me ? " is-me" : ""));
      if (!p) {
        slot.append(h("span", "mp-slot-dot"), h("span", "mp-slot-name", "等待玩家…"));
      } else {
        let avatar;
        if (p.me) {
          avatar = h("canvas", "mp-avatar");
          avatar.width = 72; avatar.height = 72;
          paintMySkin(avatar);
        } else {
          avatar = h("span", "mp-avatar mp-avatar-dot");
          avatar.style.setProperty("--c", p.color);
        }
        const info = h("span", "mp-slot-info");
        const nm = h("span", "mp-slot-name");
        if (p.host) nm.append(h("span", "mp-crown", "👑"));
        nm.append(document.createTextNode(p.name));
        if (p.me) nm.append(h("em", "mp-me-tag", "你"));
        info.append(nm);
        const st = h("span", "mp-slot-state " + (p.host ? "is-host" : p.ready ? "is-ready" : "is-wait"),
          p.host ? "房主" : p.ready ? "已準備" : "未準備");
        slot.append(avatar, info, st);
      }
      el.slots.append(slot);
    }

    // 按鈕：房主 = 開始遊戲；成員 = 準備 / 取消準備
    const isHost = !!(me && me.host);
    el.start.hidden = !isHost;
    el.ready.hidden = isHost;
    if (isHost) {
      const others = room.players.filter(p => !p.me);
      const allReady = others.length > 0 && others.every(p => p.ready);
      el.start.disabled = !allReady;
      el.hint.textContent = others.length === 0 ? "等待其他玩家加入（至少需要 2 位玩家）"
        : allReady ? "所有人都準備好了，可以開始！" : "等待其他玩家按下準備";
    } else {
      el.ready.querySelector("span").textContent = me && me.ready ? "取消準備" : "準備";
      el.ready.classList.toggle("is-on", !!(me && me.ready));
      el.hint.textContent = "等待房主開始遊戲";
    }
  }

  function toggleReady() {
    const me = room && room.players.find(p => p.me);
    if (!me || me.host) return;
    me.ready = !me.ready;
    renderRoom();
  }

  function copyCode() {
    if (!room) return;
    const done = () => toast("已複製房號 " + room.code);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(room.code).then(done, () => toast("房號：" + room.code));
        return;
      }
    } catch (e) { /* 忽略 */ }
    toast("房號：" + room.code);
  }

  // ── 事件 ─────────────────────────────────────────────
  el.back.addEventListener("click", exitToMain);
  el.leave.addEventListener("click", leaveRoom);
  el.quick.addEventListener("click", quickJoin);
  el.create.addEventListener("click", openCreate);
  el.joinCode.addEventListener("click", joinByCode);
  el.code.addEventListener("input", () => { el.code.value = el.code.value.replace(/\D/g, "").slice(0, 6); });
  el.code.addEventListener("keydown", e => { if (e.key === "Enter") joinByCode(); });
  el.refresh.addEventListener("click", () => { renderRooms(); toast("已重新整理"); });
  el.copyCode.addEventListener("click", copyCode);
  el.ready.addEventListener("click", toggleReady);
  el.start.addEventListener("click", () => toast("遊戲內容將在後續階段開放（目前為介面預覽）"));

  el.createMax.forEach(b => b.addEventListener("click", () => setMax(Number(b.dataset.mpMax))));
  el.createOk.addEventListener("click", submitCreate);
  el.createCancel.addEventListener("click", closeCreate);
  el.createName.addEventListener("keydown", e => { if (e.key === "Enter") submitCreate(); });
  el.createPw.addEventListener("keydown", e => { if (e.key === "Enter") submitCreate(); });
  el.pwOk.addEventListener("click", submitPw);
  el.pwCancel.addEventListener("click", closePw);
  el.pwInput.addEventListener("keydown", e => { if (e.key === "Enter") submitPw(); });
  [el.createModal, el.pwModal].forEach(m => m.addEventListener("click", e => {
    if (e.target === m) { closeCreate(); closePw(); }
  }));

  // Esc：由內往外關閉（只在多人場畫面開著時處理，避免影響遊戲內暫停）
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !anyOpen() || (window.AgarGate && AgarGate.blocked())) return;
    e.preventDefault();
    e.stopPropagation();
    if (!el.createModal.hidden) closeCreate();
    else if (!el.pwModal.hidden) closePw();
    else if (!el.mpRoom.hidden) leaveRoom();
    else exitToMain();
  }, true);

  // 登出 / 登入狀態改變：在多人場畫面中途登出就擋回登入提示
  try {
    if (MH) MH.onChange(() => {
      if (anyOpen() && !loggedIn()) {
        AgarGate.require({
          onLogin: () => { el.meName.textContent = myName(); },
          onCancel: () => { exitToMain(); document.dispatchEvent(new CustomEvent("agar:mp-exit")); }
        });
      } else if (anyOpen()) {
        el.meName.textContent = myName();
      }
    });
  } catch (e) { /* 忽略 */ }

  window.AgarMP = { open, close: exitToMain, isOpen: anyOpen };
})();
