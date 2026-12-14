(() => {
  "use strict";

  // ================================
  // 設定常數
  // ================================
  const STORAGE_KEY = "uno.lobby-preferences";   // 存在 MiniHub.local（只有 App 版才真的保存）
  const DEFAULT_PLAYER_NAME = "派對玩家";
  const ROOM_CODE_LENGTH = 6;
  const ROOM_CODE_CHARACTERS = "0123456789";
  const DEFAULT_MAX_PLAYERS = 10;   // 人數上限（含房主）

  const ROOM_VISIBILITY = Object.freeze({
    public: { label: "公開房間", badgeClass: "", icon: "globe" },
    private: { label: "私人房間", badgeClass: "private", icon: "lock" }
  });

  const ROOM_THEMES = Object.freeze([
    { name: "red", art: "assets/plus2_red.svg" },
    { name: "teal", art: "assets/reverse_blue.svg" },
    { name: "yellow", art: "assets/num7_yellow.svg" },
    { name: "green", art: "assets/skip_green.svg" }
  ]);

  // 隨機房間卡片：所有有顏色的牌（數字、+2、迴轉、跳過）加上兩張萬用牌
  const CARD_COLOR_THEME = Object.freeze({ red: "red", blue: "teal", yellow: "yellow", green: "green" });
  const CARD_POOL = Object.freeze((() => {
    const cards = [];
    const faces = ["num0", "num1", "num2", "num3", "num4", "num5", "num6", "num7", "num8", "num9", "plus2", "reverse", "skip"];

    Object.keys(CARD_COLOR_THEME).forEach(color => {
      faces.forEach(face => {
        cards.push({ name: CARD_COLOR_THEME[color], art: `assets/${face}_${color}.svg` });
      });
    });

    cards.push({ name: "red", art: "assets/wild.svg" });
    cards.push({ name: "teal", art: "assets/wild_draw4.svg" });
    return cards;
  })());

  // ================================
  // DOM
  // ================================
  const $ = id => document.getElementById(id);

  const dom = {
    roomList: $("room-list"),
    roomCount: $("room-count"),
    roomSearch: $("room-search-input"),
    lobbyContent: document.querySelector(".lobby-content"),
    homeNav: document.querySelector("[data-show-home].top-nav, .top-nav [data-show-home]"),
    roomsNav: document.querySelector(".top-nav [data-show-rooms]"),
    modalBackdrop: $("modal-backdrop"),
    createModal: $("create-modal"),
    joinModal: $("join-modal"),
    createRoomForm: $("create-room-form"),
    joinRoomForm: $("join-room-form"),
    createRoomName: $("create-room-name"),
    createRoomId: $("create-room-id"),
    createRoomPassword: $("create-room-password"),
    createCardPreview: $("create-room-card-preview"),
    createCardPreviewImage: $("create-room-card-image"),
    passwordModal: $("password-modal"),
    resumeModal: $("resume-modal"),
    roleModal: $("role-modal"),
    rolePlay: $("role-play"),
    roleNote: $("role-note"),
    roleIntro: $("role-modal-intro"),
    roleRoom: $("role-room"),
    roleRoomName: $("role-room-name"),
    roleRoomPhase: $("role-room-phase"),
    roleRoomCode: $("role-room-code"),
    roleRoomPlayers: $("role-room-players"),
    roleRoomHost: $("role-room-host"),
    roleRoomLock: $("role-room-lock"),
    resumeIntro: $("resume-modal-intro"),
    resumeName: $("resume-room-name"),
    resumePhase: $("resume-phase"),
    resumeCode: $("resume-room-code"),
    resumePlayers: $("resume-room-players"),
    passwordForm: $("join-password-form"),
    passwordInput: $("join-room-password"),
    passwordIntro: $("password-modal-intro"),
    joinRoomCode: $("join-room-code"),
    quickJoinForm: $("quick-join-form"),
    quickRoomCode: $("quick-room-code"),
    audioButton: document.querySelector('[data-audio="sfx"]'),
    toast: $("toast"),
    toastMessage: $("toast-message")
  };

  // ================================
  // 狀態
  // ================================
  const state = {
    rooms: [],
    roomQuery: "",
    currentView: "home",
    activeModal: null,
    pendingRoomCode: null,
    pendingRole: null,
    pendingCard: null,
    playerName: DEFAULT_PLAYER_NAME,
    sfxEnabled: true,
    isPaused: false,
    toastTimer: null,
    inRoom: false,
    inviteCode: "",    // 邀請連結 / QR 帶進來的房號（登入後處理一次）
    inviteHold: false  // 處理邀請期間，不要先跳「回到房間？」
  };

  // ================================
  // 伺服器連線（net-server.js）：房間列表、建立、加入都走 Firestore，牌桌狀態由伺服器同步
  // ================================
  const NET = window.UnoNet;
  const NET_ERRORS = {
    login: "請先登入再使用。",
    network: "連線失敗，請檢查網路後再試。",
    perm: "沒有權限：請先在 Firebase 開放 UNO 房間規則。",
    gone: "找不到這組代碼的房間，可能已經關閉了。",
    pass: "密碼錯誤，請再試一次。",
    owner: "只有房主可以刪除房間。",
    owned_limit: "你已經創建過房間了，一個玩家只能創建一個房間。",
    full: "這個房間已滿，試試其他房間吧。",
    started: "這個房間已經開始遊戲了，等下一局再加入吧。",
    exists: "房間代碼重複，請再試一次。",
    badpass: "房間密碼必須是 6 位數字。"
  };
  const netError = result => {
    const base = NET_ERRORS[result && result.error === "owned" ? "owned_limit" : result && result.error] || "操作失敗，請稍後再試。";
    const code = result && result.code && (result.error === "network" || result.error === "perm" || !NET_ERRORS[result.error]) ? `（${result.code}）` : "";
    return base + code;
  };
  const PHASE_LABELS = { waiting: "等待中", playing: "對局中", roundEnd: "回合結算", gameEnd: "遊戲結算" };
  const net = { stopRooms: null, checkedUid: "", resume: null };

  const myUid = () => { try { return MiniHub.player().uid || ""; } catch (error) { return ""; } };

  // 登入後才訂閱房間列表；登出就停掉
  function syncSession() {
    const uid = myUid();

    if (!uid || !NET || !NET.available()) {
      if (net.stopRooms) { net.stopRooms(); net.stopRooms = null; }
      net.checkedUid = "";
      if (state.rooms.length) { state.rooms = []; renderRooms(); }
      return;
    }

    // 在房間裡不需要房間列表：停止監聽，避免別間房的每次心跳都推送給你（省讀取量與重畫）
    if (state.inRoom) {
      if (net.stopRooms) { net.stopRooms(); net.stopRooms = null; }
      return;
    }

    if (!net.stopRooms) {
      net.stopRooms = NET.subscribeRooms(rows => { state.rooms = rows; renderRooms(); });
    }

    if (net.checkedUid !== uid) {
      net.checkedUid = uid;
      checkMyRoom();
    }

    runInvite();
  }

  // 房間邀請（平台帶入 ?join=房號，已登入）：直接走一般「加入房間」流程——
  // 先出現房間資訊＋「我是玩家／觀摩」確認框，有密碼的房間再輸入密碼，確認後才真的加入
  // 邀請不再「用一次就丟」：登入資料、雲端連線、暫停、忙碌中都會等到就緒再重試（最多 30 秒），直到確認框真的跳出來
  let inviteRunning = false;
  async function runInvite() {
    if (!state.inviteCode || inviteRunning) return;
    inviteRunning = true;
    const code = state.inviteCode;
    const deadline = Date.now() + 30000;
    let outcome = "retry";
    try {
      while (outcome === "retry" && Date.now() < deadline && !state.inRoom) {
        if (myUid() && NET && NET.available() && !state.isPaused && !state.busy) {
          outcome = await joinRoom(code, undefined, undefined, true);
        }
        if (outcome === "retry") await new Promise(resolve => setTimeout(resolve, 500));
      }
      if (outcome === "retry" && !state.inRoom) {
        showToast(NET && NET.available() && myUid() ? NET_ERRORS.network : "無法自動加入房間，請在大廳輸入房間代碼加入。", "error");
      }
    } finally {
      state.inviteCode = "";
      inviteRunning = false;
      setTimeout(() => { state.inviteHold = false; }, 1500);   // 稍等一下，避免同時間的「回到房間？」搶先跳出
    }
  }

  // 我還在某個房間裡（斷線、重新整理）：詢問要不要回去
  async function checkMyRoom() {
    const result = await NET.mine();
    if (!result.ok || !result.rooms.length || state.inRoom || state.entering) return;
    if (state.inviteHold) return;   // 正在處理房間邀請：joinRoom 自己會檢查是否還在別的房間
    offerResume(result.rooms[0]);
  }

  function offerResume(room) {
    net.resume = room;
    openModal("resume");
    dom.resumeIntro.textContent = room.phase === "waiting" ? "你還在這個房間裡，要回去嗎？" : "這個房間的遊戲還在進行，要回去嗎？";
    dom.resumeName.textContent = room.name;
    dom.resumePhase.textContent = PHASE_LABELS[room.phase] || "進行中";
    dom.resumePhase.dataset.phase = room.phase || "";
    dom.resumeCode.textContent = room.code || "";
    dom.resumePlayers.textContent = `${room.players}/${room.maxPlayers} 人`;
  }

  async function resumeRoom() {
    const room = net.resume;
    net.resume = null;
    if (!room) return;
    closeModal(false);
    showRoomBrowser(false);
    await enterRoom(room, "已回到房間");
  }

  async function leaveOldRoom() {
    const room = net.resume;
    net.resume = null;
    closeModal();
    if (room) await NET.leaveRoom(room.code);
  }

  const sound = new Proxy({}, {
    get(target, methodName) {
      return (...args) => {
        try {
          const audioApi = window.GameAudio;
          const method = audioApi && audioApi[methodName];

          if (typeof method === "function") {
            return method.apply(audioApi, args);
          }
        } catch (error) {
          return undefined;
        }

        return undefined;
      };
    }
  });

  // ================================
  // 本機儲存
  // ================================
  function loadPreferences() {
    try {
      const rawPreferences = MiniHub.local.get(STORAGE_KEY);

      if (!rawPreferences) {
        return {};
      }

      const preferences = JSON.parse(rawPreferences);
      return preferences && typeof preferences === "object" ? preferences : {};
    } catch (error) {
      return {};
    }
  }

  function savePreferences() {
    try {
      const preferences = {
        playerName: state.playerName,
        sfxEnabled: state.sfxEnabled
      };

      MiniHub.local.set(STORAGE_KEY, JSON.stringify(preferences));
    } catch (error) {
      // Private browsing or storage restrictions should not affect the lobby.
    }
  }

  function savePlayerName(name) {
    const normalizedName = String(name || "").trim().slice(0, 16);
    state.playerName = normalizedName || DEFAULT_PLAYER_NAME;
    savePreferences();
  }

  // ================================
  // 大廳整合
  // ================================
  function syncAudioPreferences() {
    // 大廳的「全部靜音 / 音效」由 audio.js 內的 MiniHub.sfxOn() 判斷；這裡只管遊戲內自己的音效開關
    const audioAllowed = state.sfxEnabled && MiniHub.sfxOn();
    sound.setEnabled(state.sfxEnabled);
    updateAudioButton(audioAllowed);
  }

  // 暫停：玩家點大廳左側導覽／開設定時呼叫；點一下畫面或按任意鍵即繼續
  function pause() {
    state.isPaused = true;
    document.body.classList.add("is-paused");
    closeModal(false);

    const resume = () => {
      state.isPaused = false;
      document.body.classList.remove("is-paused");
      document.removeEventListener("pointerdown", resume, true);
      document.removeEventListener("keydown", resume, true);
    };
    document.addEventListener("pointerdown", resume, true);
    document.addEventListener("keydown", resume, true);
  }

  MiniHub.onPause(pause);
  MiniHub.onChange(syncAudioPreferences);

  // ================================
  // HUD
  // ================================
  function updateRoomCount(count) {
    dom.roomCount.textContent = String(count).padStart(2, "0");
  }

  // 手機：不要自動叫出鍵盤（鍵盤一彈出畫面就會被推跑），由玩家自己點輸入框
  function isTouchDevice() {
    return Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  }

  function focusField(input) {
    if (input && !isTouchDevice()) {
      input.focus({ preventScroll: true });
    }
  }

  function showRoomBrowser(focusSearch = true) {
    state.currentView = "rooms";
    document.body.classList.add("is-room-browser");

    if (dom.homeNav) {
      dom.homeNav.classList.remove("is-current");
    }

    if (dom.roomsNav) {
      dom.roomsNav.classList.add("is-current");
    }

    // 電腦版是一頁不捲動的版面，捲動會把頂部導覽列推出畫面，所以回到頂端即可
    if (window.matchMedia("(min-width: 981px)").matches) {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
    } else {
      dom.lobbyContent.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    if (focusSearch && !isTouchDevice()) {
      dom.roomSearch.focus({ preventScroll: true });
    }
  }

  function showHome() {
    state.currentView = "home";
    document.body.classList.remove("is-room-browser");

    if (dom.homeNav) {
      dom.homeNav.classList.add("is-current");
    }

    if (dom.roomsNav) {
      dom.roomsNav.classList.remove("is-current");
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateAudioButton(isEnabled) {
    if (!dom.audioButton) {
      return;
    }

    dom.audioButton.setAttribute("aria-pressed", String(isEnabled));
    dom.audioButton.setAttribute("aria-label", isEnabled ? "關閉音效" : "開啟音效");
    dom.audioButton.title = isEnabled ? "關閉音效" : "開啟音效";

    const label = dom.audioButton.querySelector(".audio-label");

    if (label) {
      label.textContent = isEnabled ? "音效開啟" : "音效關閉";
    }
  }

  function showToast(message, type = "success") {
    if (state.toastTimer) {
      window.clearTimeout(state.toastTimer);
    }

    dom.toastMessage.textContent = message;
    dom.toast.dataset.type = type;
    dom.toast.hidden = false;
    state.toastTimer = window.setTimeout(() => {
      dom.toast.hidden = true;
      state.toastTimer = null;
    }, 3600);
  }

  // ================================
  // 遊戲流程（目前為大廳介面展示）
  // ================================
  function createRoomCode() {
    let code = "";

    for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
      const randomIndex = Math.floor(Math.random() * ROOM_CODE_CHARACTERS.length);
      code += ROOM_CODE_CHARACTERS[randomIndex];
    }

    return code;
  }

  function getUniqueRoomCode() {
    let code = createRoomCode();

    while (state.rooms.some(room => room.code === code)) {
      code = createRoomCode();
    }

    return code;
  }

  function getRoomTheme(room) {
    if (room && room.theme && room.theme.art) {
      return room.theme;
    }

    // 舊房間可能沒有卡片資料：用房號挑一個固定的主題，避免整個大廳報錯
    const seed = Number(room && room.code) || 0;
    return ROOM_THEMES[Math.abs(seed) % ROOM_THEMES.length];
  }

  function isCardUsed(card) {
    return state.rooms.some(room => getRoomTheme(room).art === card.art);
  }

  function getUniqueRoomCard() {
    const available = CARD_POOL.filter(card => !isCardUsed(card));
    const pool = available.length > 0 ? available : CARD_POOL;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function renderCreateCardPreview(card) {
    dom.createCardPreview.className = `head-card ${card.name}`;
    dom.createCardPreviewImage.src = card.art;
  }

  const ROOM_PASSWORD_PATTERN = /^\d{6}$/;
  const keepDigits = value => String(value || "").replace(/\D/g, "").slice(0, 6);

  function setCreateBusy(on) {
    const button = dom.createRoomForm.querySelector(".modal-submit");

    if (button) {
      button.disabled = on;
      button.classList.toggle("is-busy", on);
    }
  }

  async function createRoom(form) {
    if (state.isPaused || state.busy) {
      return;
    }

    const formData = new FormData(form);
    const roomName = String(formData.get("roomName") || "").trim();
    const password = String(formData.get("roomPassword") || "").trim();
    let code = String(formData.get("roomId") || "").trim();

    if (!roomName) {
      showToast("請先填寫房間名稱。", "error");
      sound.error();
      return;
    }

    if (password && !ROOM_PASSWORD_PATTERN.test(password)) {
      showToast("房間密碼必須是 6 位數字（不設密碼請留空）。", "error");
      sound.error();
      focusField(dom.createRoomPassword);
      return;
    }

    if (!NET || !NET.available()) {
      showToast("多人UNO需要從 MiniHub 首頁登入後進入才能連線。", "error");
      sound.error();
      return;
    }

    state.busy = true;
    setCreateBusy(true);
    showToast("建立房間中…");

    try {
      // 還在其他房間裡：先回去或離開，避免同時待在兩個房間
      const mine = await NET.mine();
      // 一個玩家只能創建一個房間：先看伺服器查到的，查不到（逾時）再用大廳列表備援
      const owned = (mine.ok ? mine.rooms : []).find(entry => entry.owner) || state.rooms.find(entry => entry.owner) || null;

      if (owned) {
        closeModal(false);
        showToast(NET_ERRORS.owned_limit, "error");
        sound.error();
        offerResume(owned);
        return;
      }

      if (mine.ok && mine.rooms.length) {
        closeModal(false);
        offerResume(mine.rooms[0]);
        return;
      }

      if (!/^\d{6}$/.test(code) || findRoomByCode(code)) {
        code = getUniqueRoomCode();
      }

      // 卡片若在開啟視窗後被其他房間佔用，重新抽一張不重複的
      const card = state.pendingCard && !isCardUsed(state.pendingCard) ? state.pendingCard : getUniqueRoomCard();
      let result = null;

      for (let attempt = 0; attempt < 5; attempt += 1) {
        result = await NET.createRoom({ name: roomName, code, password, theme: card, maxPlayers: DEFAULT_MAX_PLAYERS });

        if (result.ok || result.error !== "exists") {
          break;
        }

        code = getUniqueRoomCode();
      }

      if (!result.ok) {
        if (result.error === "owned") {
          closeModal(false);
          showToast(NET_ERRORS.owned_limit, "error");
          sound.error();
          if (result.room) offerResume(result.room);
          return;
        }
        showToast(netError(result), "error");
        sound.error();
        return;
      }

      closeModal(false);
      showRoomBrowser(false);
      dom.createRoomForm.reset();
      sound.success();
      await enterRoom(result.room, `${password ? "私人" : "公開"}房間已建立！房間ID：${result.room.code}。`);
    } catch (error) {
      try { console.error("[UNO create]", error); } catch (ignore) { /* 忽略 */ }
      showToast(`建立房間失敗：${(error && (error.code || error.message)) || "未知錯誤"}`, "error");
      sound.error();
    } finally {
      state.busy = false;
      setCreateBusy(false);
    }
  }

  // 連到伺服器並進入牌桌畫面
  async function enterRoom(room, message) {
    if (state.entering) {
      return false;
    }

    state.entering = true;

    try {
      const transport = await NET.connect(room.code, {
        // 房間被關閉（例如最後一位玩家離開）或自己已不在房內
        onGone: () => {
          showToast("這個房間已經關閉了。", "error");

          if (window.UnoRoom) {
            window.UnoRoom.leave();
          }
        }
      });

      state.inRoom = true;
      syncSession();
      window.UnoRoom.enter(room, {
        playerName: state.playerName,
        transport,
        onLeave: () => {
          state.inRoom = false;
          syncSession();
          showRoomBrowser(false);
        }
      });

      if (message) {
        showToast(message);
      }

      return true;
    } catch (error) {
      showToast(error && error.message === "gone" ? NET_ERRORS.gone : `${NET_ERRORS.network}（進入房間：${(error && (error.code || error.message)) || "未知"}）`, "error");
      sound.error();
      return false;
    } finally {
      state.entering = false;
    }
  }

  function findRoomByCode(code) {
    return state.rooms.find(room => room.code === code) || null;
  }

  // 回傳 "retry"＝來自邀請且暫時連不上（呼叫端稍後再試）；其餘一律結束
  async function joinRoom(code, enteredPassword, role, fromInvite = false) {
    if (state.isPaused || state.busy) {
      return fromInvite ? "retry" : undefined;
    }

    const normalizedCode = String(code || "").trim().toUpperCase();

    if (!normalizedCode) {
      showToast("請輸入房間代碼。", "error");
      sound.error();
      return;
    }

    if (!NET || !NET.available()) {
      if (fromInvite) {
        return "retry";
      }

      showToast("多人UNO需要從 MiniHub 首頁登入後進入才能連線。", "error");
      sound.error();
      return;
    }

    state.busy = true;

    try {
      // 大廳的房間列表是即時訂閱的：有就直接用，省掉兩趟網路往返（真正的人數／密碼／階段仍由伺服器在加入時再檢查一次）
      let room = findRoomByCode(normalizedCode);

      if (room) {
        const other = state.rooms.find(entry => entry.mine && entry.code !== room.code);

        if (other) {
          closeModal(false);
          offerResume(other);
          return;
        }
      } else {
        const found = await NET.getRoom(normalizedCode);

        if (!found.ok) {
          if (fromInvite && found.error === "network") {
            return "retry";   // 邀請：雲端還沒連上，稍後自動再試
          }

          showToast(netError(found), "error");
          sound.error();
          return;
        }

        room = found.room;

        // 還在其他房間裡：先回去或離開
        const mine = await NET.mine();

        if (mine.ok && mine.rooms.some(entry => entry.code !== room.code)) {
          closeModal(false);
          offerResume(mine.rooms.find(entry => entry.code !== room.code));
          return;
        }
      }

      const canPlay = room.players < room.maxPlayers && room.phase === "waiting";
      // 座位已滿或遊戲已開始：只能觀摩，不用再問一次「玩家／觀摩」
      const chosenRole = role || state.pendingRole || (!room.mine && !canPlay ? "spectate" : null);

      // 還不是這個房間的人：先選「我是玩家」或「觀摩遊戲」
      if (!room.mine && !chosenRole) {
        openModal("role", room.code);
        fillRoleRoom(room);
        dom.rolePlay.disabled = !canPlay;
        dom.roleNote.textContent = canPlay
          ? "觀摩者看得到牌桌，但看不到任何人的手牌，也不能出牌。"
          : (room.players >= room.maxPlayers ? "座位已滿，目前只能觀摩。" : "遊戲已經開始，只能觀摩；下一局開始前可以在等待室加入成玩家。");
        return;
      }

      const asSpectator = chosenRole === "spectate";
      state.pendingRole = chosenRole;

      if (!room.mine && !asSpectator && room.players >= room.maxPlayers) {
        showToast(NET_ERRORS.full, "error");
        sound.error();
        return;
      }

      if (!room.mine && !asSpectator && room.phase !== "waiting") {
        showToast(NET_ERRORS.started, "error");
        sound.error();
        return;
      }

      // 房間有密碼：彈出密碼視窗，由伺服器驗證密碼
      if (room.locked && !room.mine && !room.owner && enteredPassword === undefined) {
        openModal("password", room.code);
        return;
      }

      const result = await NET.joinRoom(room.code, enteredPassword === undefined ? "" : String(enteredPassword).trim(), asSpectator ? "spectate" : "play");

      if (!result.ok) {
        if (result.error === "pass" && enteredPassword === undefined) {
          openModal("password", room.code);   // 列表資料過期（房間剛設了密碼）：改問密碼
          return;
        }

        if (result.error === "pass") {
          dom.passwordInput.value = "";
          focusField(dom.passwordInput);
        }

        showToast(netError(result), "error");
        sound.error();
        return;
      }

      closeModal(false);
      sound.success();
      await enterRoom(result.room);
    } finally {
      state.busy = false;
      if (state.activeModal !== "password") state.pendingRole = null;
    }
  }

  // 進房前確認框：顯示房間資訊（房名、房主、人數、狀態、是否要密碼）
  function fillRoleRoom(room) {
    dom.roleRoom.hidden = false;
    dom.roleRoomName.textContent = room.name || "未命名房間";
    dom.roleRoomPhase.textContent = PHASE_LABELS[room.phase] || "進行中";
    dom.roleRoomPhase.dataset.phase = room.phase || "";
    dom.roleRoomCode.textContent = room.code || "";
    dom.roleRoomPlayers.textContent = `${room.players}/${room.maxPlayers} 人`;
    dom.roleRoomHost.textContent = room.host || "—";
    dom.roleRoomLock.hidden = !room.locked;
  }

  function openModal(modalName, roomCode = "") {
    if (state.isPaused) {
      return;
    }

    state.activeModal = modalName;
    dom.modalBackdrop.hidden = false;
    dom.createModal.hidden = modalName !== "create";
    dom.joinModal.hidden = modalName !== "join";
    dom.passwordModal.hidden = modalName !== "password";
    dom.resumeModal.hidden = modalName !== "resume";
    dom.roleModal.hidden = modalName !== "role";

    if (modalName === "create") {
      dom.createRoomName.value = "";
      dom.createRoomPassword.value = "";
      dom.createRoomId.value = getUniqueRoomCode();
      state.pendingCard = getUniqueRoomCard();
      renderCreateCardPreview(state.pendingCard);
    }

    if (modalName === "join") {
      dom.joinRoomCode.value = roomCode;
    }

    // 「玩家／觀摩」選擇視窗也要記住房間代碼，不然按下去時代碼是空的，會跳出「請輸入房間代碼」
    if (modalName === "role") {
      state.pendingRoomCode = roomCode;
    }

    if (modalName === "password") {
      state.pendingRoomCode = roomCode;
      dom.passwordInput.value = "";
      const room = findRoomByCode(roomCode);
      dom.passwordIntro.textContent = room ? `「${room.name}」需要密碼才能加入。` : "請輸入房間密碼才能加入。";
      setTimeout(() => focusField(dom.passwordInput), 0);
    }

    sound.open();
  }

  function closeModal(playSound = true) {
    if (!state.activeModal) {
      return;
    }

    state.activeModal = null;
    state.pendingRoomCode = null;
    state.pendingCard = null;
    state.pendingRole = null;
    dom.modalBackdrop.hidden = true;
    dom.createModal.hidden = true;
    dom.joinModal.hidden = true;
    dom.passwordModal.hidden = true;
    dom.resumeModal.hidden = true;
    dom.roleModal.hidden = true;

    if (playSound) {
      sound.close();
    }
  }

  function pauseLobby() {
    pause();
  }

  // ================================
  // 繪製
  // ================================
  function makeElement(tagName, className, text) {
    const element = document.createElement(tagName);

    if (className) {
      element.className = className;
    }

    if (typeof text === "string") {
      element.textContent = text;
    }

    return element;
  }

  function createRoomArt(room, theme) {
    const wrapper = makeElement("div", `room-art ${theme.name}`);
    const image = document.createElement("img");
    image.src = theme.art;
    image.alt = "";
    image.loading = "lazy";
    wrapper.append(image);
    return wrapper;
  }

  function createRoomMeta(room) {
    const meta = makeElement("div", "room-meta");
    const players = makeElement("span", "", `♟ ${room.players}/${room.maxPlayers} 人`);
    const roomId = makeElement("span", "room-id", `ID ${room.code}`);

    meta.append(players, roomId);
    return meta;
  }

  function createRoomCard(room, index) {
    const theme = getRoomTheme(room);
    const visibility = ROOM_VISIBILITY[room.visibility] || ROOM_VISIBILITY.public;
    const card = makeElement("article", "room-card");
    const info = makeElement("div", "room-info");
    const nameLine = makeElement("div", "room-name-line");
    const name = makeElement("strong", "room-name", room.name);
    const badge = makeElement("span", `room-badge ${visibility.badgeClass}`, visibility.label);
    const button = makeElement("button", "room-join-button", room.mine ? "回到房間" : (room.phase !== "waiting" || room.players >= room.maxPlayers) ? "觀摩" : room.owner ? "進入房間" : "加入房間");

    const art = createRoomArt(room, theme);

    card.dataset.roomId = room.id;
    card.classList.add(theme.name);
    art.append(badge);
    nameLine.append(name);
    info.append(nameLine, createRoomMeta(room));
    button.type = "button";
    button.dataset.joinCode = room.code;
    button.setAttribute("aria-label", `加入房間 ${room.name}`);

    card.append(art, info, button);

    // 只有房主看得到刪除鈕；連按兩次才刪除（遊戲 iframe 不能用 confirm()）
    if (room.owner) {
      const armed = state.armedDelete === room.code;
      const remove = makeElement("button", `room-delete-button${armed ? " is-armed" : ""}`, armed ? "再按一次確認刪除" : "刪除房間");
      remove.type = "button";
      remove.dataset.deleteCode = room.code;
      card.append(remove);
    }

    return card;
  }

  function getVisibleRooms() {
    const query = state.roomQuery.trim().toLocaleLowerCase();

    if (!query) {
      return state.rooms;
    }

    return state.rooms.filter(room => {
      const searchableText = `${room.name} ${room.code}`.toLocaleLowerCase();
      return searchableText.includes(query);
    });
  }

  function renderRooms() {
    const visibleRooms = getVisibleRooms();
    // 房間內容（名稱、人數、狀態…）和順序都沒變就不重畫（心跳寫入也會觸發列表更新）
    const signature = JSON.stringify([state.armedDelete, state.rooms.length, visibleRooms.map(room => [room.id, room.name, room.players, room.maxPlayers, room.visibility, room.locked, room.phase, room.mine, room.owner, room.theme])]);
    if (signature === state.roomSignature) return;
    state.roomSignature = signature;
    dom.roomList.replaceChildren();

    if (visibleRooms.length === 0) {
      const message = state.rooms.length === 0
        ? "目前沒有可加入的房間，創建一間邀請好友吧！"
        : "找不到符合條件的房間，試試其他名稱或代碼。";
      dom.roomList.append(makeElement("div", "empty-rooms", message));
    } else {
      visibleRooms.forEach((room, index) => {
        dom.roomList.append(createRoomCard(room, index));
      });
    }

    updateRoomCount(visibleRooms.length);
  }

  // ================================
  // 輸入
  // ================================
  function handleOpenModalClick(event) {
    const trigger = event.target.closest("[data-open-modal]");

    if (!trigger) {
      return false;
    }

    event.preventDefault();
    openModal(trigger.dataset.openModal);
    sound.tap();
    return true;
  }

  function handleCloseModalClick(event) {
    const trigger = event.target.closest("[data-close-modal]");

    if (!trigger) {
      return false;
    }

    closeModal();
    return true;
  }

  function handleRoomJoinClick(event) {
    const trigger = event.target.closest("[data-join-code]");

    if (!trigger) {
      return false;
    }

    // 直接進房（不再先跳出「確認房間代碼」視窗）；按鈕顯示「進入中…」避免連點
    if (trigger.disabled) {
      return true;
    }

    const label = trigger.textContent;
    trigger.disabled = true;
    trigger.textContent = "進入中…";
    sound.tap();
    Promise.resolve(joinRoom(trigger.dataset.joinCode)).finally(() => {
      trigger.disabled = false;
      trigger.textContent = label;
    });
    return true;
  }

  function handleDeleteClick(event) {
    const trigger = event.target.closest("[data-delete-code]");

    if (!trigger) {
      return false;
    }

    const code = trigger.dataset.deleteCode;
    window.clearTimeout(state.armTimer);

    if (state.armedDelete !== code) {
      state.armedDelete = code;
      state.armTimer = window.setTimeout(() => { state.armedDelete = null; renderRooms(); }, 3000);
      renderRooms();
      return true;
    }

    state.armedDelete = null;
    renderRooms();
    NET.deleteRoom(code).then(result => {
      showToast(result.ok ? "房間已刪除。" : netError(result), result.ok ? "success" : "error");
    });
    return true;
  }

  function regenerateRoomCode() {
    const current = dom.createRoomId.value;
    let code = getUniqueRoomCode();

    while (code === current) {
      code = getUniqueRoomCode();
    }

    dom.createRoomId.value = code;
    sound.tap();
  }

  function handleShowRoomsClick(event) {
    const trigger = event.target.closest("[data-show-rooms]");

    if (!trigger) {
      return false;
    }

    event.preventDefault();
    showRoomBrowser();
    sound.tap();
    return true;
  }

  function handleShowHomeClick(event) {
    const trigger = event.target.closest("[data-show-home]");

    if (!trigger) {
      return false;
    }

    event.preventDefault();
    showHome();
    sound.tap();
    return true;
  }

  function handleRoomSearchInput(event) {
    state.roomQuery = event.currentTarget.value;
    renderRooms();
  }

  function handleAudioClick(event) {
    const trigger = event.target.closest('[data-audio="sfx"]');

    if (!trigger) {
      return false;
    }

    state.sfxEnabled = !state.sfxEnabled;
    savePreferences();
    syncAudioPreferences();

    if (state.sfxEnabled) {
      sound.tap();
    }

    return true;
  }

  function handleDocumentClick(event) {
    if (event.target.closest("[data-resume-accept]")) {
      resumeRoom();
      return;
    }

    if (event.target.closest("[data-resume-discard]")) {
      leaveOldRoom();
      return;
    }

    if (event.target.closest("[data-regen-code]")) {
      regenerateRoomCode();
      return;
    }

    if (handleDeleteClick(event)) {
      return;
    }

    if (handleShowRoomsClick(event)) {
      return;
    }

    if (handleShowHomeClick(event)) {
      return;
    }

    if (handleOpenModalClick(event)) {
      return;
    }

    if (handleCloseModalClick(event)) {
      return;
    }

    if (handleRoomJoinClick(event)) {
      return;
    }

    const rolePick = event.target.closest("[data-role-pick]");

    if (rolePick) {
      pickRole(rolePick.dataset.rolePick);
      return;
    }

    handleAudioClick(event);

    if (event.target === dom.modalBackdrop) {
      closeModal();
    }
  }

  // 點「我是玩家 / 觀摩」：視窗保持開著並顯示「進入中…」，不再先關掉視窗讓人以為沒反應而重複點擊；
  // 成功會進入房間，需要密碼會換成密碼視窗，其他失敗才關掉並顯示原因
  let rolePicking = false;
  async function pickRole(role) {
    if (rolePicking) {
      return;
    }

    const code = state.pendingRoomCode;

    if (!code) {
      closeModal(false);
      showToast("找不到房間，請重新選擇房間。", "error");
      sound.error();
      return;
    }

    rolePicking = true;
    const buttons = Array.from(dom.roleModal.querySelectorAll("[data-role-pick]"));
    const labels = buttons.map(button => button.innerHTML);
    buttons.forEach(button => { button.disabled = true; });
    const picked = buttons.find(button => button.dataset.rolePick === role);

    if (picked) {
      picked.textContent = "進入中…";
    }

    try {
      for (let wait = 0; state.busy && wait < 40; wait += 1) {
        await new Promise(resolve => setTimeout(resolve, 150));   // 別的動作還沒結束：稍等，不要吞掉這次點擊
      }

      await joinRoom(code, undefined, role);
    } finally {
      buttons.forEach((button, index) => { button.innerHTML = labels[index]; button.disabled = false; });
      rolePicking = false;

      if (state.activeModal === "role") {
        closeModal(false);   // 失敗（已滿、已開始、連線錯誤…）：原因已用提示顯示，關掉選擇視窗
      }
    }
  }

  function handleCreateFormSubmit(event) {
    event.preventDefault();
    createRoom(event.currentTarget);
  }

  function handleJoinFormSubmit(event) {
    event.preventDefault();
    joinRoom(dom.joinRoomCode.value);
  }

  function handlePasswordFormSubmit(event) {
    event.preventDefault();
    joinRoom(state.pendingRoomCode, dom.passwordInput.value);
  }

  function handleQuickJoinSubmit(event) {
    event.preventDefault();
    const code = dom.quickRoomCode.value.trim().toUpperCase();
    dom.quickRoomCode.value = "";

    if (code.length === ROOM_CODE_LENGTH) {
      joinRoom(code);
      return;
    }

    openModal("join", code);
  }

  function normalizeRoomCodeInput(event) {
    const input = event.currentTarget;
    input.value = input.value.toUpperCase().replace(/\s+/g, "").slice(0, ROOM_CODE_LENGTH);
  }

  function handleKeyboardInput(event) {
    if (!MiniHub.kbdOn()) {
      return;
    }

    if (event.key === "Escape") {
      closeModal();
    }
  }

  // 大廳的遊戲 iframe 沒開 allow-forms，表單 submit 會被瀏覽器靜默擋掉，所以改用按鈕 click / Enter 自行處理
  function bindForm(form, handler) {
    const run = event => {
      event.preventDefault();
      handler({ preventDefault() {}, currentTarget: form });
    };

    form.querySelector('[type="submit"]').addEventListener("click", run);
    form.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.isComposing && event.target.tagName === "INPUT") {
        run(event);
      }
    });
    form.addEventListener("submit", event => event.preventDefault());
  }

  function attachInputHandlers() {
    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("keydown", handleKeyboardInput);
    bindForm(dom.createRoomForm, handleCreateFormSubmit);
    bindForm(dom.joinRoomForm, handleJoinFormSubmit);
    bindForm(dom.passwordForm, handlePasswordFormSubmit);
    bindForm(dom.quickJoinForm, handleQuickJoinSubmit);
    dom.roomSearch.addEventListener("input", handleRoomSearchInput);
    dom.joinRoomCode.addEventListener("input", normalizeRoomCodeInput);
    dom.createRoomPassword.addEventListener("input", () => { dom.createRoomPassword.value = keepDigits(dom.createRoomPassword.value); });
    dom.passwordInput.addEventListener("input", () => { dom.passwordInput.value = keepDigits(dom.passwordInput.value); });
    dom.quickRoomCode.addEventListener("input", normalizeRoomCodeInput);
    window.addEventListener("pagehide", savePreferences);

    MiniHub.onChange(syncSession);
  }

  // ================================
  // 啟動
  // ================================
  function initialize() {
    const savedPreferences = loadPreferences();
    const savedName = typeof savedPreferences.playerName === "string" ? savedPreferences.playerName : "";

    const accountName = MiniHub.player().loggedIn ? MiniHub.player().name : "";
    state.playerName = savedName.trim().slice(0, 16) || String(accountName || "").trim().slice(0, 16) || DEFAULT_PLAYER_NAME;
    state.sfxEnabled = true;   // 音效開關改由 MiniHub 頂端按鈕控制
    state.rooms = [];

    // 房間邀請：平台開啟遊戲時帶 ?join=6位房號；先記起來並清掉網址，等登入後再處理
    try {
      const joinParam = String(new URLSearchParams(window.location.search).get("join") || "").trim();
      if (/^\d{6}$/.test(joinParam)) { state.inviteCode = joinParam; state.inviteHold = true; }
      if (window.location.search) history.replaceState(null, "", window.location.pathname);
    } catch (error) { /* 沒有網址參數時略過 */ }

    attachInputHandlers();
    renderRooms();
    syncAudioPreferences();
    syncSession();
    runInvite();   // 不依賴登入事件：自己等到登入 / 連線就緒後再彈出加入視窗
  }

  initialize();
})();
