(() => {
  "use strict";

  // 房間／牌桌畫面（階段 6）
  // 資料流向：
  //   玩家操作 → dispatch(action) → transport.send(action)
  //   伺服器回應 → receive({ state, events }) → 播事件動畫 → render(state)
  // transport 由 net-server.js 連到真正的伺服器（Firestore）；資料格式見 protocol.js。

  const P = window.UnoProtocol;
  const { ACTIONS: A, UI_ACTIONS: UI, EVENTS: E } = P;

  const AVATAR_COLORS = ["red", "teal", "yellow", "green"];
  const COLOR_LABELS = { red: "紅", blue: "藍", yellow: "黃", green: "綠" };
  const COLOR_NAMES = { red: "紅色", blue: "藍色", yellow: "黃色", green: "綠色" };
  const KIND_LABELS = { skip: "跳過", reverse: "迴轉", plus2: "+2" };
  const MIN_PLAYERS_TO_START = 3;   // 含房主

  // 道具文字只是占位，之後依你的遊戲規則再改
  const ITEMS = [
    { key: "draw_ten", name: "抽十張", desc: "指定一位玩家，讓他抽 10 張牌。", needsTarget: true },
    { key: "mirror_shield", name: "鏡面護盾", desc: "擋下下一次的懲罰，並反彈給對方。", needsTarget: false },
    { key: "rotation", name: "輪轉", desc: "所有玩家把手牌傳給下一位。", needsTarget: false },
    { key: "swap_hand", name: "交換手牌", desc: "指定一位玩家，和他交換整副手牌。", needsTarget: true }
  ];
  // 聊天室訊息若整句只有表情符號，泡泡會放大顯示
  const isEmojiText = text => /^[\p{Extended_Pictographic}\u200d\ufe0f\s]+$/u.test(String(text));

  // 房主可調整的遊戲設定（預設全部關閉）
  // 四種道具卡各自獨立開關（key 對應 net-server.js 的 ITEM_OPT）
  const ITEM_OPT = { draw_ten: "itemDrawTen", mirror_shield: "itemMirrorShield", rotation: "itemRotation", swap_hand: "itemSwapHand" };
  const ITEM_SETTING_DESC = {
    draw_ten: "指定一位玩家抽 10 張",
    mirror_shield: "擋下懲罰並反彈給對方",
    rotation: "所有人手牌傳給下一位",
    swap_hand: "和指定玩家交換手牌"
  };
  const OTHER_ICONS = { stack: "📚", multiSkip: "⛔", multiReverse: "🔄", noActionFinish: "🔢", hint: "💡", drawPlay: "📥" };
  const SETTINGS = [
    { key: "stack", name: "疊加懲罰", desc: "+2 / +4 可以一直往下接，接不了的人抽全部" },
    { key: "multiSkip", name: "連出禁止卡", desc: "一次打出多張，依張數禁止後面的玩家" },
    { key: "multiReverse", name: "連出迴轉卡", desc: "一次打出多張，每張各迴轉一次" },
    { key: "noActionFinish", name: "禁止功能牌收尾", desc: "最後一張只能是數字牌" },
    { key: "drawPlay", name: "抽牌後可出牌", desc: "抽到能出的牌可以立刻出；關閉時抽一張就換下一位" },
    { key: "hint", name: "出牌提示輔助", desc: "全員通用：亮出目前能出的牌（同數字、同顏色、萬用牌），不會提示該出哪張" }
  ];

  let screen = null;
  let state = null;        // 伺服器給的 RoomView（只讀，不在介面裡改）
  let ui = null;           // 只屬於這台裝置的畫面狀態
  let transport = null;
  let unsubscribe = null;
  let onLeave = null;
  let inbox = Promise.resolve();
  let lastFocus = null;
  let overlayDismissible = true;
  let tipTimer = null;

  const SEAT_COUNT = 10;   // 等待中固定 10 個座位（含房主）
  const SWAP_WAIT_MS = 20000;   // 換座位請求等多久沒回應就自動取消

  // 視角：side = 側面（橢圓桌，對手在上方）、god = 上帝視角（正圓桌，所有人繞桌一圈）
  let viewMode = (() => { try { return localStorage.getItem("uno-view") === "god" ? "god" : "side"; } catch (e) { return "side"; } })();
  function seatPos(angleDeg) {
    const rad = angleDeg * Math.PI / 180;
    return viewMode === "god"
      ? { left: `${50 + 41 * Math.cos(rad)}%`, top: `${50 + 41 * Math.sin(rad)}%` }
      : { left: `${50 + 44 * Math.cos(rad)}%`, top: `${49 + 34 * Math.sin(rad)}%` };
  }
  function toggleView() {
    viewMode = viewMode === "god" ? "side" : "god";
    try { localStorage.setItem("uno-view", viewMode); } catch (e) { /* 忽略 */ }
    applyView();
    renderSeats();
  }
  function applyView() {
    screen.dataset.view = viewMode;
    const btn = screen.querySelector('[data-tool="view"]');
    if (!btn) return;
    btn.querySelector(".tool-label").textContent = viewMode === "god" ? "側面" : "上帝";
    btn.querySelector(".tool-icon").textContent = viewMode === "god" ? "▱" : "◎";
    btn.setAttribute("aria-label", viewMode === "god" ? "切換成側面視角" : "切換成上帝視角");
  }

  function createUiState() {
    return {
      swapShownKey: "",     // 已經跳出過的換座位請求（避免重複跳）
      swapTimer: 0,         // 自己送出的請求：逾時自動取消
      swapOutKey: "",
      swapPromptTimer: 0,
      selectedId: null,     // 選中的手牌
      cursorId: null,       // 鍵盤游標停在哪張牌
      pendingWildId: null,  // 等待選色的萬用牌
      busy: false,          // 動畫播放中
      dealing: false,       // 發牌動畫中（先不宣告輪到你）
      lastTurnKey: "",
      timerKey: "",
      resultsKey: "",
      justJoined: new Set(),
      seatSig: "",          // 上一次畫座位的內容簽章（沒變就不重畫）
      handSig: "",          // 上一次畫手牌的內容簽章
      queued: 0,            // 排隊等著播放的伺服器訊息數（太多就跳過動畫直接追上最新狀態）
      handOrder: [],        // 我自己的手牌排列（只存在這台裝置，不用同步給別人）
      handRound: 0,
      sortMode: "number",   // 下一次按「整理」要用的方式：color = 依顏色、number = 依數字
      suppressClickAt: 0,
      chatLog: [],          // 這次進房後收到的聊天訊息
      guideKey: "skip",     // 牌圖鑑目前選到的牌
      bubbles: {}           // playerId → { text, timer }
    };
  }

  const sound = new Proxy({}, {
    get: (_, name) => (...args) => {
      try {
        const api = window.GameAudio;
        if (api && typeof api[name] === "function") return api[name](...args);
      } catch (error) { /* 音效失敗不影響畫面 */ }
      return undefined;
    }
  });

  const fx = new Proxy({}, {
    get: (_, name) => (...args) => {
      try { if (window.UnoFx) window.UnoFx[name](...args); } catch (error) { /* 特效失敗不影響遊戲 */ }
    }
  });
  function buzz(pattern) {
    try { if (pattern && navigator.vibrate) navigator.vibrate(pattern); } catch (error) { /* 忽略 */ }
  }

  // ---------- 動畫工具 ----------
  const mq = query => (window.matchMedia ? window.matchMedia(query) : { matches: false });
  const reducedMotionQuery = mq("(prefers-reduced-motion: reduce)");
  const compactHandQuery = mq("(max-width: 720px), (max-height: 560px) and (orientation: landscape)");
  const reduceMotion = () => reducedMotionQuery.matches;
  const wait = ms => new Promise(resolve => window.setTimeout(resolve, reduceMotion() ? 0 : ms));

  function flyCard(fromEl, toEl, face, options = {}) {
    const { delay = 0, duration = 420, fromRotate = 0, toRotate = 0 } = options;
    return new Promise(resolve => {
      if (!screen || !fromEl || !toEl || reduceMotion() || typeof toEl.animate !== "function") {
        resolve();
        return;
      }
      const from = fromEl.getBoundingClientRect();
      const to = toEl.getBoundingClientRect();
      const width = toEl.offsetWidth || to.width;
      const height = toEl.offsetHeight || to.height;
      if (!width || !height) {
        resolve();
        return;
      }
      const flyer = el("img", "fly-card");
      flyer.src = `assets/${face}.svg`;
      flyer.alt = "";
      flyer.setAttribute("aria-hidden", "true");
      Object.assign(flyer.style, {
        width: `${width}px`,
        height: `${height}px`,
        left: `${to.left + to.width / 2 - width / 2}px`,
        top: `${to.top + to.height / 2 - height / 2}px`
      });
      screen.appendChild(flyer);
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      const scale = Math.max(0.2, Math.min(3, (fromEl.offsetWidth || from.width) / width));
      const done = () => { flyer.remove(); resolve(); };
      const animation = flyer.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(${fromRotate}deg)`, opacity: 0.85 },
        { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 30}px) scale(${(scale + 1) / 2 * 1.08}) rotate(${(fromRotate + toRotate) / 2}deg)`, opacity: 1, offset: 0.55 },
        { transform: `rotate(${toRotate}deg)`, opacity: 1 }
      ], { duration, delay, easing: "cubic-bezier(.22, .8, .3, 1)", fill: "backwards" });
      animation.onfinish = done;
      animation.oncancel = done;
    });
  }
  function pulseClass(node, className) {
    if (!node || reduceMotion()) return;
    node.classList.remove(className);
    void node.offsetWidth;
    node.classList.add(className);
    node.addEventListener("animationend", () => node.classList.remove(className), { once: true });
  }
  function setBusy(isBusy) {
    ui.busy = isBusy;
    screen.classList.toggle("is-animating", isBusy);
  }

  const cardRot = button => (button && !compactHandQuery.matches ? parseFloat(button.style.getPropertyValue("--rot")) || 0 : 0);
  const drawPileTop = () => screen.querySelector(".draw-pile img:last-child");
  const discardSlot = () => screen.querySelector("[data-room-discard]");
  const handButton = id => screen.querySelector(`.hand-card[data-card-id="${id}"]`);
  const seatAvatar = id => {
    const seat = Array.from(screen.querySelectorAll(".seat")).find(node => node.dataset.key === id);
    return seat ? seat.querySelector(".seat-avatar") : null;
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  // ---------- 讀取狀態的小工具（只讀 state） ----------
  function cardLabel(face) {
    if (face === "wild") return "萬用牌";
    if (face === "wild_draw4") return "萬用 +4";
    const [kind, color] = face.split("_");
    const isNumber = kind.startsWith("num");
    return `${COLOR_NAMES[color]}${isNumber ? ` ${kind.slice(3)}` : KIND_LABELS[kind]}`;
  }

  function playCardSound(face) {
    const symbol = P.cardSymbol(face);
    if (symbol === "wild_draw4") sound.wildDraw4();
    else if (symbol === "wild") sound.wild();
    else if (symbol === "skip") sound.skip();
    else if (symbol === "reverse") sound.reverse();
    else if (symbol === "plus2") sound.plus2();
    else sound.play();
  }

  const playerById = id => state.players.find(player => player.id === id) || null;
  const isSpectator = () => Boolean(state.spectator);
  const getMe = () => (isSpectator() ? null : playerById(state.meId));
  const isHost = () => state.room.starterId === state.meId;   // 能開始遊戲的人
  const isOwner = () => state.room.hostId === state.meId;    // 建立房間的房主
  const inGame = () => state.room.phase !== "waiting";
  const isPlaying = () => state.room.phase === "playing" && Boolean(state.table);
  const isMyTurn = () => isPlaying() && state.table.turnPlayerId === state.meId;
  const nameOf = id => {
    const player = playerById(id);
    if (player) return player.name;
    const watcher = (state.spectators || []).find(entry => entry.id === id);
    return watcher ? watcher.name : "";
  };
  const displayName = id => (id === state.meId ? "你" : nameOf(id) || "玩家");

  // 座位編號（舊資料沒有 seat 時，用排列順序代替）
  const seatNo = player => (Number.isInteger(player.seat) ? player.seat : state.players.indexOf(player));

  // 其他玩家，從自己的下一位開始依座位順序排
  function getOthers() {
    const index = state.players.findIndex(player => player.id === state.meId);
    if (index < 0) return [...state.players];   // 觀摩者：所有玩家都是「別人」
    return [...state.players.slice(index + 1), ...state.players.slice(0, index)];
  }

  function colorIndexOf(id) {
    if (id === state.meId) return 0;
    return getOthers().findIndex(player => player.id === id) + 1;
  }

  // ---------- 畫面骨架 ----------
  function buildScreen() {
    const root = el("section", "room-screen");
    root.id = "room-screen";
    root.hidden = true;
    root.setAttribute("aria-label", "遊戲房間");
    root.innerHTML = `
      <header class="room-topbar">
        <button class="room-leave" type="button" data-room-leave aria-label="離開房間"><span aria-hidden="true">←</span><span class="room-leave-text">離開</span></button>
        <div class="room-title">
          <h1 data-room-name></h1>
          <div class="room-meta"><span class="room-badge" data-room-visibility></span><span data-room-host></span></div>
        </div>
        <div class="room-code"><span class="room-code-label">房間代碼</span><strong data-room-code></strong><button class="room-copy" type="button" data-room-copy>複製</button></div>
        <div class="room-top-right">
          <span class="room-count-chip" aria-live="polite">♟ <span data-room-count></span></span>
        </div>
      </header>

      <div class="room-table-wrap">
        <div class="room-table" data-room-table>
          <div class="table-felt" aria-hidden="true"></div>
          <div class="dir-orbit" data-dir-orbit aria-hidden="true">
            <svg viewBox="0 0 200 200" focusable="false">
              <circle cx="100" cy="100" r="86" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="6 14" stroke-linecap="round" opacity=".55"/>
              <g fill="currentColor">
                <path id="dir-arrow" d="M100 8 l-13 -9 v18 z" transform="translate(13 6)"/>
                <use href="#dir-arrow" transform="rotate(90 100 100)"/>
                <use href="#dir-arrow" transform="rotate(180 100 100)"/>
                <use href="#dir-arrow" transform="rotate(270 100 100)"/>
              </g>
            </svg>
          </div>
          <div class="table-center">
            <div class="pile-row">
              <div class="pile"><div class="pile-slot draw-pile" data-draw-pile role="button" tabindex="0" aria-label="抽牌（點牌堆抽一張）"><img src="assets/card_back.svg" alt=""><img src="assets/card_back.svg" alt=""><img src="assets/card_back.svg" alt=""></div><span data-room-draw-label>牌堆</span><div class="pile-badge" data-pile-badge hidden></div></div>
              <div class="direction-ring" data-room-direction title="出牌方向" aria-label="出牌方向：順時針">↻</div>
              <div class="pile"><div class="pile-slot discard-slot" data-room-discard role="button" tabindex="0" aria-label="查看上一張牌與出牌紀錄">✦<img class="discard-top" data-room-discard-img alt="" hidden></div><span>棄牌堆</span><span class="color-chip" data-room-color><i></i><span></span></span></div>
            </div>
            <div class="invite-card">
              <div class="table-status" role="status"><span data-room-status></span><span class="dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span><small data-room-hint></small></div>
              <div class="invite-row">
                <span class="invite-label">房間代碼</span><strong class="invite-code" data-room-code-center></strong>
                <button class="invite-btn" type="button" data-room-copy>複製代碼</button>
                <button class="invite-btn" type="button" data-room-qr>QR 邀請</button>
                <button class="invite-btn is-share" type="button" data-room-share>分享連結</button>
              </div>
              <div class="waiting-actions" data-room-waiting>
                <button class="room-action is-start" type="button" data-room-start></button>
                <button class="room-action is-addbot" type="button" data-room-addbot hidden>＋ 新增電腦</button>
                <p class="start-hint" data-room-start-hint></p>
              </div>
            </div>
          </div>
        </div>
        <div class="swap-pending" data-swap-pending hidden role="status"><span data-swap-pending-text></span><button type="button" data-swap-cancel>取消</button></div>
        <div class="table-tools">
          <button class="tool-btn tool-toggle" type="button" data-more aria-expanded="false" aria-label="更多功能"><span class="tool-icon" aria-hidden="true">☰</span><span class="tool-label">選單</span></button>
          <div class="tool-more">
          <button class="tool-btn" type="button" data-tool="view" aria-label="切換成上帝視角"><span class="tool-icon" aria-hidden="true">◎</span><span class="tool-label">上帝</span></button>
          <button class="tool-btn" type="button" data-tool="settings" aria-label="遊戲設定" hidden><span class="tool-icon" aria-hidden="true">⚙</span><span class="tool-label">設定</span></button>
          <button class="tool-btn" type="button" data-tool="rules" aria-label="查看本房規則"><span class="tool-icon" aria-hidden="true">📖</span><span class="tool-label">規則</span></button>
          <button class="tool-btn" type="button" data-tool="pause" aria-label="暫停遊戲" hidden><span class="tool-icon" aria-hidden="true" data-pause-icon>⏸</span><span class="tool-label" data-pause-label>暫停</span></button>
          <button class="tool-btn is-danger" type="button" data-tool="end" aria-label="結束遊戲" hidden><span class="tool-icon" aria-hidden="true">⏹</span><span class="tool-label">結束</span></button>
          <button class="tool-btn" type="button" data-tool="guide" aria-label="UNO 牌圖鑑"><span class="tool-icon" aria-hidden="true">🗂</span><span class="tool-label">圖鑑</span></button>
          <button class="tool-btn tool-keys" type="button" data-tool="keys" aria-label="鍵盤操作說明"><span class="tool-icon" aria-hidden="true">⌨</span><span class="tool-label">按鍵</span></button>
          </div>
          <button class="tool-btn" type="button" data-tool="chat" aria-expanded="false" aria-label="聊天室"><span class="tool-icon" aria-hidden="true"><svg class="ui-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a2.5 2.5 0 0 1 2.5 2.5v8A2.5 2.5 0 0 1 19 17h-7l-4.5 3.5V17H5a2.5 2.5 0 0 1-2.5-2.5v-8A2.5 2.5 0 0 1 5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="8.5" cy="10.5" r="1.3" fill="currentColor"/><circle cx="12" cy="10.5" r="1.3" fill="currentColor"/><circle cx="15.5" cy="10.5" r="1.3" fill="currentColor"/></svg></span><span class="tool-label">聊天室</span></button>
          <button class="tool-btn" type="button" data-tool="items" aria-label="道具"><span class="tool-icon" aria-hidden="true"><svg class="ui-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="7" width="11" height="14" rx="2.2" transform="rotate(-14 12 14)" fill="none" stroke="currentColor" stroke-width="1.8" opacity=".65"/><rect x="6.5" y="4" width="11" height="14" rx="2.2" transform="rotate(12 12 11)" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12.4 7.2l1 2.1 2.2.3-1.6 1.6.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.6 2.2-.3z" fill="currentColor" transform="rotate(12 12 11)"/></svg></span><span class="tool-label">道具</span><b class="tool-badge" data-room-item-total>5</b></button>
        </div>
        <section class="chat-pop" data-chat-pop hidden aria-label="聊天室">
          <header class="chat-head"><b>聊天室</b><button class="chat-close" type="button" data-chat-close aria-label="關閉聊天室">✕</button></header>
          <div class="chat-log" data-chat-log aria-live="polite"></div>
          <div class="chat-form" data-chat-form>
            <input class="chat-input" data-chat-input type="text" maxlength="60" placeholder="輸入訊息，按 Enter 送出" aria-label="聊天訊息" autocomplete="off">
            <button class="chat-send" type="button" data-chat-send>送出</button>
          </div>
        </section>
      </div>

      <div class="color-dock"><div class="color-bar" data-color-bar hidden role="group" aria-label="選擇顏色"></div></div>
      <div class="room-hand" aria-label="你的手牌">
        <div class="hand-fan" data-room-hand></div>
      </div>

      <footer class="room-actions">
        <div class="game-actions" data-room-game hidden>
          <div class="turn-timer" data-room-timer>
            <span class="turn-label" data-room-turn-label></span>
            <div class="timer-track" aria-hidden="true"><i class="timer-fill" data-room-timer-fill></i></div>
          </div>
          <div class="game-buttons">
            <button class="room-action is-sort" type="button" data-game-action="sort" title="自動整理手牌">整理</button>
            <button class="room-action is-play" type="button" data-game-action="play">出牌</button>
            <button class="room-action is-uno" type="button" data-game-action="uno">UNO!</button>
          </div>
          <div class="judge-row">
            <button class="room-action is-judge is-reject" type="button" data-judge-action="reject">⚖ 駁回出牌</button>
            <button class="room-action is-judge is-catch" type="button" data-judge-action="catch">🔔 抓 UNO</button>
          </div>
        </div>
      </footer>

      <div class="turn-banner" data-turn-banner aria-hidden="true" hidden><span>輪到你了！</span></div>
      <div class="spectator-flag" data-spectator-flag hidden>👀 觀摩中</div>
      <div class="watch-bar" data-watch-bar role="group" aria-label="切換視角" hidden></div>
      <div class="pause-flag" data-pause-flag hidden role="status"><span data-pause-text>⏸ 遊戲暫停中，等房主按「繼續」</span></div>
      <div class="myturn-flag" data-myturn-flag hidden aria-live="polite">👉 輪到你出牌了！</div>
      <div class="sort-pop" data-sort-pop hidden role="menu" aria-label="整理手牌">
        <button type="button" role="menuitem" data-sort="color">依顏色</button>
        <button type="button" role="menuitem" data-sort="number">依數字</button>
        <button type="button" role="menuitem" data-sort="action">功能牌優先</button>
        <button type="button" role="menuitem" data-sort="undo">↶ 還原上一次排列</button>
      </div>
      <div class="judge-bar" data-judge role="group" aria-label="裁判" hidden></div>
      <div class="item-tip" data-item-tip role="status" hidden></div>
      <div class="room-notice" data-room-notice role="status" hidden></div>
      <button class="chat-toast" type="button" data-chat-toast aria-live="polite" hidden></button>
      <div class="ov-backdrop" data-ov hidden>
        <section class="ov-card" data-ov-card role="dialog" aria-modal="true" tabindex="-1"></section>
      </div>`;
    return root;
  }
  // ================================
  // render(state)：所有畫面更新都從這裡進來
  // ================================
  function render(next) {
    state = next;
    if (!state.hand.some(card => card.id === ui.selectedId && card.playable)) ui.selectedId = null;
    screen.dataset.phase = inGame() ? "playing" : "waiting";
    screen.dataset.spectator = isSpectator() ? "1" : "0";
    screen.dataset.watching = isSpectator() && state.watching ? "1" : "0";
    screen.querySelector("[data-spectator-flag]").hidden = !isSpectator();
    applyView();
    renderHeader();
    const seatSig = seatSignature();
    if (seatSig !== ui.seatSig || ui.justJoined.size) { ui.seatSig = seatSig; renderSeats(); }
    paintFirst();
    renderSwapState();
    renderCenter();
    renderStatus();
    renderControls();
    renderJudge();
    renderWatchBar();
    syncColorBar();
    if (handSignature() !== ui.handSig) renderHand();
    applyBubbles();
    renderResults();
    checkTurnChange();
  }

  // 座位畫面只取決於這些資料；沒變（例如只是心跳）就不用整排重畫
  function seatSignature() {
    const turnId = isPlaying() ? state.table.turnPlayerId : "";
    return JSON.stringify([inGame(), turnId, viewMode, state.meId, isSpectator(), state.watching || null, state.room.hostId, state.players.map(p => [p.id, p.name, p.seat, p.isReady, p.handCount, p.connected, Boolean(p.bot), p.place || 0])]);
  }
  function handSignature() {
    const hintOn = Boolean(state.room.opts && state.room.opts.hint);
    return JSON.stringify([state.room.round, inGame(), hintOn, ui.selectedId, state.watching || null, compactHandQuery.matches, orderedHand().map(card => [card.id, card.face, Boolean(card.playable)])]);
  }

  function renderHeader() {
    const { room } = state;
    const isPrivate = room.visibility === "private";
    screen.querySelector("[data-room-name]").textContent = room.name;
    const badge = screen.querySelector("[data-room-visibility]");
    badge.textContent = isPrivate ? "🔒 私人房間" : "公開房間";
    badge.classList.toggle("is-private", isPrivate);
    screen.querySelector("[data-room-code]").textContent = room.code;
    screen.querySelector("[data-room-code-center]").textContent = room.code;
    screen.querySelector("[data-room-host]").textContent = `房主：${room.hostName}`;
    screen.querySelector("[data-room-count]").textContent = String(state.players.length) + ((state.spectators || []).length ? ` ・ 👀 ${state.spectators.length}` : "");
  }

  function createSeat(player, colorIndex, extraClass, meta = {}) {
    const seat = el("div", `seat ${extraClass || ""}`.trim());
    seat.dataset.color = AVATAR_COLORS[colorIndex % AVATAR_COLORS.length];
    seat.dataset.key = player ? player.id : "";
    if (Number.isInteger(meta.seatNo)) seat.style.order = String(meta.seatNo);
    const isMe = player && player.id === state.meId;
    const avatar = el("div", "seat-avatar");
    if (Number.isInteger(meta.seatNo)) avatar.appendChild(el("span", "seat-no", String(meta.seatNo + 1)));

    if (player) {
      if (ui.justJoined.has(player.id)) seat.classList.add("is-new");
      avatar.appendChild(document.createTextNode(player.bot ? "🤖" : (Array.from(player.name)[0] || "?")));
      if (player.bot) seat.classList.add("is-bot");
      if (player.id === state.room.hostId) avatar.appendChild(el("span", "seat-crown", "♛"));
      if (isMe) seat.classList.add("is-me");
      seat.title = player.name;
      if (isSpectator() && inGame()) {   // 觀摩者：點座位切換成這位玩家（含電腦）的視角
        seat.dataset.watch = player.id;
        seat.classList.add("is-watchable");
        seat.classList.toggle("is-watching", state.watching === player.id);
        seat.title = `${player.name}：點一下看他的手牌`;
      }
    } else {
      avatar.appendChild(document.createTextNode("＋"));
      seat.classList.add("is-empty");
    }

    if (player && player.place > 0) {   // 已出完牌：顯示名次，不再顯示剩牌數
      seat.classList.add("is-done");
      avatar.appendChild(el("span", "seat-place", `第${player.place}名`));
    } else if (player && meta.showCount) {
      const badge = el("div", "seat-count");
      badge.appendChild(el("span", "mini-card"));
      badge.appendChild(el("b", "", String(player.handCount)));
      badge.setAttribute("aria-label", `剩 ${player.handCount} 張牌`);
      avatar.appendChild(badge);
      if (player.handCount === 1) avatar.appendChild(el("span", "seat-uno", "UNO!"));
    }
    if (meta.isTurn) seat.classList.add("is-turn");
    if (player && !player.connected) {
      seat.classList.add("is-offline");
      avatar.appendChild(el("span", "seat-offline", "斷線中"));
    }

    seat.appendChild(avatar);
    seat.appendChild(el("div", "seat-name", player ? (isMe ? `${player.name}（你）` : player.name) : "等待玩家…"));
    if (player) {
      const info = player.bot ? "電腦" : (player.id === state.room.hostId ? "房主" : (player.isReady ? "已準備" : "已加入"));
      seat.appendChild(el("div", `seat-info${player.isReady ? " is-ready" : ""}`, info));
    }
    return seat;
  }

  function renderSeats() {
    const table = screen.querySelector("[data-room-table]");
    table.querySelectorAll(".seat").forEach(node => node.remove());
    const game = inGame();
    const turnId = isPlaying() ? state.table.turnPlayerId : null;

    if (!game) {
      // 等待中：固定 10 個座位繞整張桌子，自己在最下方；點空位直接換過去、點玩家可以請對方換座位
      const me = getMe();
      const mySeat = me ? seatNo(me) : 0;
      const bySeat = new Map(state.players.map(player => [seatNo(player), player]));
      if (isSpectator()) {   // 觀摩者：10 個座位繞一圈，不能換座位
        for (let index = 0; index < SEAT_COUNT; index += 1) {
          const player = bySeat.get(index) || null;
          const seat = createSeat(player, index, "", { seatNo: index });
          const pos = seatPos(90 + 360 / SEAT_COUNT * index);
          seat.style.left = pos.left;
          seat.style.top = pos.top;
          table.appendChild(seat);
        }
        table.dataset.seats = "ring";
        ui.justJoined.clear();
        return;
      }
      for (let step = 1; step < SEAT_COUNT; step += 1) {
        const index = (mySeat + step) % SEAT_COUNT;
        const player = bySeat.get(index) || null;
        const seat = createSeat(player, step, "is-pickable", { seatNo: index });
        seat.dataset.seatIndex = String(index);
        seat.setAttribute("role", "button");
        seat.tabIndex = 0;
        seat.setAttribute("aria-label", player ? `${player.name}：換座位` : "移到這個空位");
        const pos = seatPos(90 + 360 / SEAT_COUNT * step);
        seat.style.left = pos.left;
        seat.style.top = pos.top;
        table.appendChild(seat);
      }
      table.appendChild(createSeat(me, 0, "seat-me-slot", { seatNo: mySeat }));
      table.dataset.seats = "ring";
      ui.justJoined.clear();
      return;
    }

    // 遊戲中：隱藏沒人的座位，剩下的玩家沿牌桌上半圈均分
    table.dataset.seats = "arc";
    const others = getOthers();
    const slots = Math.max(1, others.length);
    for (let i = 0; i < others.length; i += 1) {
      const player = others[i];
      const seat = createSeat(player, i + 1, "", { showCount: true, isTurn: player.id === turnId });
      // 側面：對手沿上半圈均分；上帝：包含自己，所有人沿整圈均分（自己在最下方）
      const angle = viewMode === "god" ? 90 + 360 * (i + 1) / (others.length + 1) : (slots === 1 ? 270 : 190 + i * (160 / (slots - 1)));
      const pos = seatPos(angle);
      seat.style.left = pos.left;
      seat.style.top = pos.top;
      table.appendChild(seat);
    }
    if (!isSpectator()) table.appendChild(createSeat(getMe(), 0, "seat-me-slot", { isTurn: turnId === state.meId }));
    ui.justJoined.clear();
  }

  // ---------- 擲骰子決定誰先出牌（骰子面數 = 人數） ----------
  async function rollDice(roll) {
    if (!roll || !roll.sides || !ui) return;
    const session = ui;
    const wait = ms => new Promise(resolve => window.setTimeout(resolve, ms));
    const die = el("div", "dice-face", "?");
    const text = el("p", "dice-text", `擲骰子決定誰先出牌（1～${roll.sides}，依座位順序）`);
    const wrap = el("div", "dice-wrap");
    wrap.appendChild(die);
    wrap.appendChild(text);
    showOverlay([overlayHead("DICE", "擲骰子"), wrap], { label: "擲骰子", className: "is-compact", dismissible: false });
    if (!reduceMotion()) {
      die.classList.add("is-rolling");
      let delay = 60;
      for (let spent = 0; spent < 1600; spent += delay) {
        die.textContent = String(1 + Math.floor(Math.random() * roll.sides));
        sound.tick();
        await wait(delay);
        if (ui !== session) return;
        delay = Math.min(240, Math.round(delay * 1.15));
      }
      die.classList.remove("is-rolling");
    } else {
      await wait(400);
    }
    die.classList.add("is-landed");
    die.textContent = String(roll.value);
    text.textContent = `骰到 ${roll.value}！${roll.playerId === state.meId ? "你" : (nameOf(roll.playerId) || "玩家")} 先出牌`;
    await wait(1600);
    if (ui === session && die.isConnected) closeOverlay();
  }

  // ---------- 上一張牌 / 出牌紀錄 ----------
  function openDiscardHistory() {
    const history = (state.table && state.table.history) || [];
    const who = entry => (entry.by ? displayName(entry.by) : "開局牌");
    const note = entry => `${cardLabel(entry.face)}${entry.face.startsWith("wild") && entry.color ? `，指定${COLOR_NAMES[entry.color]}` : ""}${entry.count > 1 ? `（一次 ${entry.count} 張）` : ""}`;
    const nodes = [overlayHead("HISTORY", "出牌紀錄", "點桌上的棄牌堆可以隨時查看。")];
    const prev = history.length > 1 ? history[history.length - 2] : null;
    const box = el("div", "hist-prev");
    box.appendChild(el("div", "hist-label", "上一張牌"));
    if (prev) {
      const img = el("img", "hist-prev-img");
      img.src = `assets/${prev.face}.svg`;
      img.alt = cardLabel(prev.face);
      box.appendChild(img);
      box.appendChild(el("div", "hist-note", `${who(prev)}：${note(prev)}`));
    } else {
      box.appendChild(el("div", "hist-note", "還沒有上一張牌"));
    }
    nodes.push(box);
    const list = el("div", "hist-list");
    list.appendChild(el("div", "hist-label", `最近 ${history.length} 張（新 → 舊）`));
    history.slice().reverse().forEach((entry, index) => {
      const row = el("div", `hist-row${index === 0 ? " is-top" : ""}`);
      const img = el("img", "hist-img");
      img.src = `assets/${entry.face}.svg`;
      img.alt = "";
      row.appendChild(img);
      row.appendChild(el("span", "hist-text", `${index === 0 ? "【桌上】" : ""}${who(entry)}：${note(entry)}`));
      list.appendChild(row);
    });
    nodes.push(list);
    const actions = el("div", "ov-actions");
    actions.appendChild(overlayButton("關閉", "is-primary", { ovClose: "" }));
    nodes.push(actions);
    showOverlay(nodes, { label: "出牌紀錄", className: "is-compact" });
  }

  // ---------- 換座位 ----------
  function openSeatMenu(playerId) {
    const player = playerById(playerId);
    if (!player || player.id === state.meId || inGame()) return;
    if (player.bot) {   // 電腦：直接換座位，房主還可以移除
      const botActions = el("div", "ov-actions");
      botActions.appendChild(overlayButton("換座位", "is-primary", { seatSwap: playerId }));
      if (isHost()) botActions.appendChild(overlayButton("移除電腦", "is-danger", { botRemove: playerId }));
      botActions.appendChild(overlayButton("取消", "is-ghost", { ovClose: "" }));
      showOverlay([overlayHead("SEAT", player.name, isHost() ? "電腦會直接和你交換座位，也可以把這位電腦移除。" : "電腦會直接和你交換座位。"), botActions], { label: "電腦座位", className: "is-compact" });
      return;
    }
    const pending = state.swapOut && state.swapOut.toId === playerId;
    const actions = el("div", "ov-actions");
    actions.appendChild(overlayButton(pending ? "已送出，等待回應…" : "換座位", "is-primary", { seatSwap: playerId }));
    actions.lastChild.disabled = Boolean(pending);
    actions.appendChild(overlayButton("取消", "is-ghost", { ovClose: "" }));
    showOverlay([overlayHead("SEAT", player.name, "要和這位玩家交換座位嗎？對方同意後才會交換。"), actions], { label: "換座位", className: "is-compact" });
  }

  function renderSwapState() {
    const chip = screen.querySelector("[data-swap-pending]");
    const out = !inGame() && state.swapOut ? state.swapOut : null;
    chip.hidden = !out;
    if (out) chip.querySelector("[data-swap-pending-text]").textContent = `已向 ${nameOf(out.toId)} 送出換座位請求，等待回應…`;
    const outKey = out ? `${out.toId}:${out.at}` : "";
    if (outKey !== ui.swapOutKey) {
      window.clearTimeout(ui.swapTimer);
      ui.swapOutKey = outKey;
      if (out) {
        const currentUi = ui;
        ui.swapTimer = window.setTimeout(() => {
          if (ui === currentUi && ui.swapOutKey === outKey) { showNotice(`${nameOf(out.toId)} 沒有回應，已取消換座位請求`); dispatch({ type: A.SEAT_CANCEL }); }
        }, SWAP_WAIT_MS);
      }
    }

    // 別人想跟我換：跳出視窗讓我決定
    if (inGame()) {
      const open = screen.querySelector("[data-ov]");
      if (!open.hidden && open.querySelector("[data-seat-swap], [data-seat-from]")) closeOverlay();
    }
    const incoming = !inGame() && state.swapIn && state.swapIn.length ? state.swapIn[0] : null;
    if (!incoming) { ui.swapShownKey = ""; return; }
    const key = `${incoming.fromId}:${incoming.at}`;
    const backdrop = screen.querySelector("[data-ov]");
    if (key === ui.swapShownKey || !backdrop.hidden) return;
    ui.swapShownKey = key;
    const actions = el("div", "ov-actions");
    actions.appendChild(overlayButton("同意", "is-primary", { seatReply: "yes", seatFrom: incoming.fromId }));
    actions.appendChild(overlayButton("拒絕", "is-ghost", { seatReply: "no", seatFrom: incoming.fromId }));
    showOverlay([overlayHead("SEAT", "換座位", `${nameOf(incoming.fromId)} 想和你交換座位，要答應嗎？`), actions], { label: "換座位請求", className: "is-compact", dismissible: false });
    sound.open();
    const currentUi = ui;
    window.clearTimeout(ui.swapPromptTimer);
    ui.swapPromptTimer = window.setTimeout(() => {
      if (ui === currentUi && ui.swapShownKey === key && !backdrop.hidden && backdrop.querySelector("[data-seat-from]")) closeOverlay();
    }, SWAP_WAIT_MS - 2000);
  }

  function renderCenter() {
    const { table } = state;
    const discard = screen.querySelector("[data-room-discard]");
    const discardImg = screen.querySelector("[data-room-discard-img]");
    const chip = screen.querySelector("[data-room-color]");
    const direction = screen.querySelector("[data-room-direction]");

    discardImg.hidden = !table;
    if (table) {
      discardImg.src = `assets/${table.topCard.face}.svg`;
      discard.dataset.color = table.currentColor;
      const colorChanged = chip.dataset.color !== table.currentColor;
      chip.dataset.color = table.currentColor;
      chip.querySelector("span").textContent = `目前顏色：${COLOR_LABELS[table.currentColor]}`;
      if (colorChanged) { chip.classList.remove("is-pop"); void chip.offsetWidth; chip.classList.add("is-pop"); }   // 顏色變了（例如萬用牌指定）就彈一下提醒
    } else {
      delete discard.dataset.color;
    }

    const clockwise = !table || table.direction === 1;
    direction.textContent = clockwise ? "↻" : "↺";
    direction.setAttribute("aria-label", `出牌方向：${clockwise ? "順時針" : "逆時針"}`);
    direction.classList.toggle("is-ccw", !clockwise);
    const orbit = screen.querySelector("[data-dir-orbit]");
    orbit.classList.toggle("is-ccw", !clockwise);
    orbit.hidden = !isPlaying();
    screen.querySelector("[data-room-draw-label]").textContent = table ? `牌堆 ${table.drawPileCount}` : "牌堆";
  }

  function renderStatus() {
    const status = screen.querySelector("[data-room-status]");
    const hint = screen.querySelector("[data-room-hint]");
    const count = state.players.length;
    const max = state.room.maxPlayers;

    if (!inGame()) {
      status.textContent = count >= max ? "人數已滿" : "等待玩家加入";
      hint.textContent = count < MIN_PLAYERS_TO_START
        ? `還差 ${MIN_PLAYERS_TO_START - count} 位即可開始 ・ 目前 ${count} 人`
        : `目前 ${count} 人`;
    } else if (isPlaying()) {
      const { table } = state;
      const clockwise = table.direction === 1;
      status.textContent = isMyTurn() ? "輪到你了！" : `輪到 ${nameOf(table.turnPlayerId)}`;
      hint.textContent = `${clockwise ? "順時針" : "逆時針"} ・ 牌堆剩 ${table.drawPileCount} 張${table.pending ? ` ・ 累積 +${table.pending}` : ""}`;
    } else {
      status.textContent = state.room.phase === "gameEnd" ? "遊戲結束" : "本回合結束";
      hint.textContent = "";
    }
  }

  function renderControls() {
    const game = inGame();
    screen.querySelector("[data-room-waiting]").hidden = game;
    screen.querySelector("[data-room-game]").hidden = !game;
    const itemTotal = Object.values(state.items).reduce((sum, count) => sum + count, 0);
    screen.querySelector("[data-room-item-total]").textContent = String(itemTotal);
    screen.querySelector('[data-tool="items"]').hidden = !Object.keys(state.items).length;
    screen.querySelector('[data-tool="settings"]').hidden = game || !isOwner();
    const paused = Boolean(state.room.paused) && isPlaying();
    const hostInGame = isHost() && isPlaying();
    screen.querySelector('[data-tool="pause"]').hidden = !hostInGame;
    screen.querySelector('[data-tool="end"]').hidden = !(isHost() && (isPlaying() || state.room.phase === "roundEnd"));
    screen.querySelector("[data-pause-icon]").textContent = paused ? "▶" : "⏸";
    screen.querySelector("[data-pause-label]").textContent = paused ? "繼續" : "暫停";
    const pauseFlag = screen.querySelector("[data-pause-flag]");
    pauseFlag.hidden = !paused;
    screen.querySelector("[data-pause-text]").textContent = state.room.autoPaused ? "⏸ 所有玩家都離線了，遊戲已自動暫停" : "⏸ 遊戲暫停中，等房主按「繼續」";
    pauseFlag.querySelectorAll("button").forEach(node => node.remove());
    if (paused && state.room.autoPaused && !isHost() && !isSpectator()) {
      const resume = el("button", "judge-btn is-retract", "繼續遊戲");
      resume.type = "button";
      resume.dataset.pauseResume = "";
      pauseFlag.appendChild(resume);
    }
    screen.dataset.paused = paused ? "1" : "0";

    if (!game) {
      renderStartArea();
      ui.timerKey = "";
      window.clearTimeout(restartTimer.warn);
      return;
    }

    const myTurn = isMyTurn();
    const label = screen.querySelector("[data-room-turn-label]");
    if (isPlaying()) {
      const me0 = getMe();
      const donePlace = me0 && me0.place > 0 ? me0.place : 0;
      const base = donePlace ? `你第 ${donePlace} 名出完牌了，等其他人玩完（仍可駁回出牌）` : (myTurn ? "輪到你出牌！選一張發亮的牌" : `等待 ${nameOf(state.table.turnPlayerId)} 出牌…`);
      const info = [state.table.direction === 1 ? "順時針" : "逆時針", `顏色：${COLOR_LABELS[state.table.currentColor]}`, `牌堆 ${state.table.drawPileCount} 張`];
      if (state.table.pending) info.push(`累積 +${state.table.pending}`);
      const short = `${state.table.direction === 1 ? "↻" : "↺"} ${donePlace ? `你第 ${donePlace} 名` : (myTurn ? "輪到你出牌" : `等待 ${nameOf(state.table.turnPlayerId)}`)}${state.table.pending ? ` ・ 累積 +${state.table.pending}` : ""}`;
      label.textContent = short;   // 回合提示固定用精簡版（小標籤），完整資訊在牌桌中央
      restartTimer(`${state.table.turnPlayerId}:${state.table.turnStartedAt}`);
    } else {
      label.textContent = "等待結算…";
    }
    label.classList.toggle("is-mine", myTurn);

    const selected = state.hand.some(card => card.id === ui.selectedId && card.playable);
    const pile = screen.querySelector("[data-draw-pile]");
    const badge = screen.querySelector("[data-pile-badge]");
    pile.classList.toggle("is-ready", myTurn && !ui.busy);
    pile.setAttribute("aria-label", state.table.pending ? `抽 ${state.table.pending} 張` : "抽牌（點牌堆抽一張）");
    badge.hidden = !isPlaying();
    badge.textContent = state.table.pending ? `點我抽 ${state.table.pending} 張` : (myTurn ? "點牌堆抽牌" : `${state.table.drawPileCount} 張`);
    badge.classList.toggle("is-pending", Boolean(state.table.pending));
    badge.classList.toggle("is-mine", myTurn);    screen.querySelector(`[data-game-action="play"]`).disabled = !(myTurn && selected) || ui.busy;
    screen.querySelector(`[data-game-action="uno"]`).disabled = !isPlaying();
    screen.querySelectorAll("[data-judge-action=\"reject\"], [data-judge-action=\"catch\"]").forEach(node => { node.disabled = !isPlaying(); });
    const last = isPlaying() && !state.table.dispute ? state.table.lastPlay : null;
    const lastPlayer = last && last.by !== state.meId ? playerById(last.by) : null;
    screen.querySelector('[data-judge-action="reject"]').classList.toggle("is-live", Boolean(lastPlayer));
    screen.querySelector('[data-judge-action="catch"]').classList.toggle("is-live", Boolean(lastPlayer && lastPlayer.handCount === 1));
    const me = getMe();
    screen.querySelector('[data-game-action="uno"]').classList.toggle("is-urgent", Boolean(isPlaying() && me && !me.saidUno && state.hand.length <= 2));

    const flag = screen.querySelector("[data-myturn-flag]");
    flag.hidden = !(myTurn && !state.table.dispute && !state.room.paused);
    screen.dataset.myturn = myTurn ? "1" : "0";
    if (!document.hidden) document.title = myTurn ? "▶ 輪到你了！多人UNO" : "多人UNO";
  }

  // 觀摩者視角列：選一位玩家（含電腦）看他的手牌；再點一次同一位或選「不看牌」就收起來
  function renderWatchBar() {
    const bar = screen.querySelector("[data-watch-bar]");
    const show = isSpectator() && inGame();
    bar.hidden = !show;
    if (!show) { bar.textContent = ""; bar.dataset.sig = ""; return; }
    const sig = JSON.stringify([state.watching || null, state.players.map(p => [p.id, p.name, p.handCount, Boolean(p.bot), p.place || 0])]);
    if (bar.dataset.sig === sig) return;
    bar.dataset.sig = sig;
    bar.textContent = "";
    bar.appendChild(el("span", "watch-label", "👀 視角"));
    const none = el("button", `watch-chip${state.watching ? "" : " is-active"}`, "不看牌");
    none.type = "button";
    none.dataset.watchId = "";
    bar.appendChild(none);
    state.players.forEach(player => {
      const chip = el("button", `watch-chip${state.watching === player.id ? " is-active" : ""}`);
      chip.type = "button";
      chip.dataset.watchId = player.id;
      chip.appendChild(document.createTextNode(`${player.bot ? "🤖 " : ""}${player.name}`));
      if (player.place > 0) chip.appendChild(el("small", "", `第${player.place}名`));
      else chip.appendChild(el("small", "", `${player.handCount}張`));
      bar.appendChild(chip);
    });
  }

  // 裁判列：人人都是裁判。有人出牌後，其他玩家可以「駁回」或「抓 UNO」；被駁回的玩家看到「收回」
  function renderJudge() {
    const bar = screen.querySelector("[data-judge]");
    const table = isPlaying() ? state.table : null;
    const dispute = table && table.dispute;
    bar.textContent = "";
    if (dispute) {
      const mine = dispute.targetId === state.meId;
      bar.appendChild(el("span", "judge-text", mine
        ? `${displayName(dispute.byId)} 駁回了你的出牌！`
        : `${displayName(dispute.byId)} 駁回了 ${displayName(dispute.targetId)} 的出牌，等他收回…`));
      if (mine) {
        const button = el("button", "judge-btn is-retract", "收回");
        button.type = "button";
        button.dataset.judgeAction = "retract";
        bar.appendChild(button);
      }
      bar.hidden = false;
      return;
    }
    bar.hidden = true;
  }

  // 房主：開始遊戲；其他人：準備／取消準備
  function renderStartArea() {
    const button = screen.querySelector("[data-room-start]");
    const hint = screen.querySelector("[data-room-start-hint]");
    const count = state.players.length;
    const guests = state.players.filter(player => player.id !== state.room.starterId && !player.bot);
    const readyCount = guests.filter(player => player.isReady).length;
    const addBot = screen.querySelector("[data-room-addbot]");
    if (addBot) addBot.hidden = isSpectator() || !isHost() || count >= state.room.maxPlayers;

    if (isSpectator()) {
      const full = count >= state.room.maxPlayers;
      button.textContent = "加入成玩家";
      button.disabled = full;
      button.classList.toggle("is-ready", !full);
      hint.textContent = full ? "座位已滿，目前只能觀摩" : "你正在觀摩，按下按鈕可以加入成玩家";
      return;
    }
    if (isHost()) {
      const enough = count >= MIN_PLAYERS_TO_START;
      button.textContent = "開始遊戲";
      button.disabled = !enough;
      button.classList.toggle("is-ready", enough);
      hint.textContent = enough
        ? (guests.length ? `已準備 ${readyCount} / ${guests.length} 位 ・ 人到齊了就可以開始！` : "可以開始了！人不夠時也能再新增電腦")
        : `至少需要 ${MIN_PLAYERS_TO_START} 位玩家才能開始 ・ 人不夠可以按「新增電腦」`;
    } else {
      const ready = Boolean(getMe() && getMe().isReady);
      button.textContent = ready ? "取消準備" : "準備";
      button.disabled = false;
      button.classList.toggle("is-ready", !ready);
      hint.textContent = ready ? `已準備，等待「${nameOf(state.room.starterId)}」開始` : "按下準備，讓房主知道你好了";
    }
  }

  function restartTimer(key) {
    if (ui.timerKey === key) return;
    ui.timerKey = key;
    const seconds = state.table.turnSeconds;
    const elapsed = Math.max(0, (Date.now() - state.table.turnStartedAt) / 1000);
    const fill = screen.querySelector("[data-room-timer-fill]");
    fill.style.animation = "none";
    void fill.offsetWidth;
    fill.style.animation = "";
    fill.style.animationDuration = `${seconds}s`;
    fill.style.animationDelay = `${-Math.min(elapsed, seconds)}s`;
    window.clearTimeout(restartTimer.warn);
    (restartTimer.ticks || []).forEach(id => window.clearTimeout(id));
    restartTimer.ticks = [];
    if (isMyTurn()) {
      [3, 2, 1].forEach(left => {
        const at = (seconds - left - elapsed) * 1000;
        if (at > 0) restartTimer.ticks.push(window.setTimeout(() => {
          if (state && isMyTurn() && !state.room.paused && ui.timerKey === key) sound.tick();
        }, at));
      });
      const warnIn = (seconds - 4 - elapsed) * 1000;
      if (warnIn > 0) {
        restartTimer.warn = window.setTimeout(() => {
          if (state && isMyTurn() && ui.timerKey === key) sound.timerWarn();
        }, warnIn);
      }
    }
  }

  function renderHand() {
    const hand = screen.querySelector("[data-room-hand]");
    hand.textContent = "";
    const game = inGame();
    const cards = orderedHand();
    const mid = (cards.length - 1) / 2;
    const rotStep = Math.min(5, 36 / Math.max(1, cards.length - 1));
    const liftStep = 2 * Math.min(1, 7 / Math.max(1, cards.length));

    cards.forEach((card, index) => {
      const offset = index - mid;
      const playable = Boolean(card.playable);
      const button = el("button", "hand-card");
      button.type = "button";
      button.dataset.cardId = card.id;
      button.setAttribute("aria-disabled", String(!playable));   // 不用 disabled：不能出的牌也要能拖曳排序
      if (!playable) button.tabIndex = -1;
      button.setAttribute("aria-label", cardLabel(card.face));
      const hintOn = Boolean(state.room.opts && state.room.opts.hint);   // 房主關閉提示時，不亮牌也不變暗
      button.classList.toggle("is-playable", playable && hintOn);
      button.classList.toggle("is-dim", game && hintOn && !playable && !isSpectator());
      button.classList.toggle("is-selected", playable && ui.selectedId === card.id);
      button.classList.toggle("is-cursor", ui.cursorId === card.id);
      button.style.setProperty("--rot", `${offset * rotStep}deg`);
      button.style.setProperty("--lift", `${offset * offset * liftStep}px`);
      if (!game) button.tabIndex = -1;
      const img = el("img");
      img.src = `assets/${card.face}.svg`;
      img.alt = "";
      button.appendChild(img);
      hand.appendChild(button);
    });
    layoutHand();
    paintDrag();
    ui.handSig = handSignature();
  }

  // ---------- 手牌排序：自動整理 + 拖曳 ----------
  const COLOR_ORDER = { red: 0, blue: 1, yellow: 2, green: 3 };
  const SYMBOL_ORDER = { skip: 10, reverse: 11, plus2: 12, wild: 20, wild_draw4: 21 };
  function cardRank(face) {
    const symbol = P.cardSymbol(face);
    const value = symbol.startsWith("num") ? Number(symbol.slice(3)) : (SYMBOL_ORDER[symbol] ?? 30);
    const color = COLOR_ORDER[P.cardColor(face)] ?? 4;
    return { value, color };
  }
  function orderedHand() {
    if (ui.handRound !== state.room.round || !inGame()) { ui.handRound = state.room.round; ui.handOrder = []; }
    const byId = new Map(state.hand.map(card => [card.id, card]));
    const kept = ui.handOrder.filter(id => byId.has(id));
    const known = new Set(kept);
    ui.handOrder = [...kept, ...state.hand.filter(card => !known.has(card.id)).map(card => card.id)];   // 新抽到的牌排在最右邊
    return ui.handOrder.map(id => byId.get(id));
  }
  // 整理：按「整理」跳出選單，選了才會重新排列；可以還原上一次排列
  function toggleSortPop() {
    const pop = screen.querySelector("[data-sort-pop]");
    pop.hidden = !pop.hidden;
    sound.tap();
  }
  function closeSortPop() {
    const pop = screen && screen.querySelector("[data-sort-pop]");
    if (pop) pop.hidden = true;
  }
  function sortHand(mode) {
    if (mode === "undo") {
      if (!ui.prevOrder) { showNotice("沒有可以還原的排列"); return; }
      ui.handOrder = ui.prevOrder;
      ui.prevOrder = null;
      sound.tap();
      renderHand();
      showNotice("已還原上一次排列");
      return;
    }
    const isAction = face => !face.startsWith("num");
    const sorted = [...state.hand].sort((a, b) => {
      const x = cardRank(a.face), y = cardRank(b.face);
      if (mode === "color") return x.color - y.color || x.value - y.value;
      if (mode === "action") return isAction(b.face) - isAction(a.face) || x.color - y.color || x.value - y.value;
      return x.value - y.value || x.color - y.color;
    });
    ui.prevOrder = [...ui.handOrder];
    ui.handOrder = sorted.map(card => card.id);
    sound.tap();
    renderHand();
    showNotice({ color: "已依顏色整理手牌", action: "已把功能牌排在最前面", number: "已依數字整理手牌" }[mode] || "已整理手牌");
  }

  let handDrag = null;   // { id, pid, startX, startY, dx, dy, active, touch, timer, target }
  function clearSwipe() {
    screen.querySelectorAll(".hand-card.is-swiping").forEach(node => node.classList.remove("is-swiping"));
  }
  function paintDrag() {
    if (!handDrag || !handDrag.active) return;
    const button = handButton(handDrag.id);
    if (!button) return;
    button.classList.add("is-dragging");
    button.style.setProperty("--drag-x", `${handDrag.dx}px`);
    button.style.setProperty("--drag-y", `${handDrag.dy}px`);
    screen.querySelectorAll(".hand-card.is-drop-before, .hand-card.is-drop-after").forEach(node => node.classList.remove("is-drop-before", "is-drop-after"));
    const others = Array.from(screen.querySelectorAll(".hand-card")).filter(node => node !== button);
    if (!others.length) return;
    const index = handDrag.target;
    if (index < others.length) others[index].classList.add("is-drop-before"); else others[others.length - 1].classList.add("is-drop-after");
  }
  function endDrag(commit) {
    const drag = handDrag;
    handDrag = null;
    if (!drag) return;
    window.clearTimeout(drag.timer);
    const hand = screen.querySelector("[data-room-hand]");
    hand.classList.remove("is-sorting");
    try { hand.releasePointerCapture(drag.pid); } catch (e) { /* 忽略 */ }
    if (!drag.active) return;
    ui.suppressClickAt = Date.now();   // 拖完放開時瀏覽器會補一個 click，要忽略
    if (commit) {
      const order = ui.handOrder.filter(id => id !== drag.id);
      order.splice(drag.target, 0, drag.id);
      ui.handOrder = order;
    }
    renderHand();
  }
  function bindHandDrag() {
    const hand = screen.querySelector("[data-room-hand]");
    const LONG_PRESS = 260, MOVE_MIN = 6;
    const begin = () => {
      if (!handDrag || handDrag.active) return;
      handDrag.active = true;
      handDrag.target = Math.max(0, ui.handOrder.indexOf(handDrag.id));
      hand.classList.add("is-sorting");
      try { hand.setPointerCapture(handDrag.pid); } catch (e) { /* 忽略 */ }
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* 忽略 */ }
      paintDrag();
    };
    hand.addEventListener("pointerdown", event => {
      if ((event.pointerType === "mouse" && event.button !== 0) || !inGame() || ui.busy || ui.dealing) return;
      const card = event.target.closest(".hand-card");
      if (!card) return;
      handDrag = { id: card.dataset.cardId, pid: event.pointerId, startX: event.clientX, startY: event.clientY, dx: 0, dy: 0, active: false, touch: event.pointerType !== "mouse", timer: 0, target: 0 };
      // 手指：長按才開始拖（短按 = 選牌、橫向滑動 = 捲動手牌）
      if (handDrag.touch) handDrag.timer = window.setTimeout(begin, LONG_PRESS);
    });
    hand.addEventListener("pointermove", event => {
      if (!handDrag || event.pointerId !== handDrag.pid) return;
      const dx = event.clientX - handDrag.startX, dy = event.clientY - handDrag.startY;
      if (!handDrag.active) {
        if (handDrag.touch) {
          if (Math.hypot(dx, dy) <= 10) return;
          window.clearTimeout(handDrag.timer);
          const card = state.hand.find(entry => entry.id === handDrag.id);
          if (-dy > Math.abs(dx) * 1.3 && card && card.playable && isMyTurn()) {
            const button = handButton(handDrag.id);
            handDrag.swipe = Math.min(0, dy);
            if (button) { button.classList.add("is-swiping"); button.style.setProperty("--swipe-y", `${Math.max(-40, dy)}px`); }
          } else { clearSwipe(); handDrag = null; }
          return;
        }
        if (Math.hypot(dx, dy) < MOVE_MIN) return;
        begin();
      }
      handDrag.dx = dx;
      handDrag.dy = Math.max(-28, Math.min(0, dy));
      const dragged = handButton(handDrag.id);
      const others = Array.from(screen.querySelectorAll(".hand-card")).filter(node => node !== dragged);
      handDrag.target = others.filter(node => { const r = node.getBoundingClientRect(); return r.left + r.width / 2 < event.clientX; }).length;
      paintDrag();
    });
    hand.addEventListener("pointerup", event => {
      if (!handDrag || event.pointerId !== handDrag.pid) return;
      const { id, swipe, active } = handDrag;
      clearSwipe();
      endDrag(true);
      if (!active && swipe < -34) { ui.suppressClickAt = Date.now(); sound.swish(); playCard(id); }
    });
    hand.addEventListener("pointercancel", event => { if (handDrag && event.pointerId === handDrag.pid) { clearSwipe(); endDrag(false); } });
    // 長按拖曳時不要讓頁面捲動或跳出選單
    hand.addEventListener("touchmove", event => { if (handDrag && handDrag.active) event.preventDefault(); }, { passive: false });
    hand.addEventListener("contextmenu", event => { if (handDrag) event.preventDefault(); });
  }

  function layoutHand() {
    if (!screen) return;
    const hand = screen.querySelector("[data-room-hand]");
    const cards = hand.querySelectorAll(".hand-card");
    if (cards.length < 2) return;
    const width = cards[0].offsetWidth;
    if (!width) return;
    // 手機：固定重疊量，張數多就橫向捲動
    if (compactHandQuery.matches) {
      const room = screen.querySelector(".room-hand").clientWidth - 32;
      const step = Math.max(width * 0.52, Math.min(width * 0.74, (room - width) / (cards.length - 1)));
      cards.forEach((card, index) => { card.style.marginLeft = index === 0 ? "0" : `${step - width}px`; });
      return;
    }
    const available = hand.clientWidth - 24;
    if (!available) return;
    const step = Math.min(width * 0.58, (available - width) / (cards.length - 1));
    cards.forEach((card, index) => {
      card.style.marginLeft = index === 0 ? "0" : `${step - width}px`;
    });
  }
  function applyBubbles() {
    screen.querySelectorAll(".seat").forEach(seat => {
      const existing = seat.querySelector(".seat-bubble");
      if (existing) existing.remove();
      const bubble = ui.bubbles[seat.dataset.key];
      if (!bubble) return;
      const isEmoji = isEmojiText(bubble.text);
      seat.appendChild(el("div", `seat-bubble${isEmoji ? " is-emoji" : ""}`, bubble.text));
    });
  }

  function showBubble(playerId, text) {
    const old = ui.bubbles[playerId];
    if (old) window.clearTimeout(old.timer);
    const timer = window.setTimeout(() => {
      if (!ui) return;
      delete ui.bubbles[playerId];
      applyBubbles();
    }, 2800 + Math.min(4000, Array.from(text).length * 90));
    ui.bubbles[playerId] = { text, timer };
    applyBubbles();
    if (text === "UNO!") sound.uno(); else sound.emote();
  }

  // 結算視窗由 state.results 決定要不要出現
  function renderResults() {
    const { results } = state;
    if (results) {
      const key = `${results.kind}:${results.round}`;
      const showing = !screen.querySelector("[data-ov]").hidden && screen.querySelector("[data-ov-card]").classList.contains("is-results");
      if (ui.resultsKey !== key || !showing) {
        ui.resultsKey = key;
        openResults(results);
      }
    } else if (ui.resultsKey) {
      ui.resultsKey = "";
      const card = screen.querySelector("[data-ov-card]");
      if (card.classList.contains("is-results")) closeOverlay();
    }
  }

  function checkTurnChange() {
    if (!isPlaying()) {
      ui.lastTurnKey = "";
      return;
    }
    if (ui.dealing) return;
    const key = `${state.table.turnPlayerId}:${state.table.turnStartedAt}`;
    if (key === ui.lastTurnKey) return;
    ui.lastTurnKey = key;
    if (isMyTurn()) announceMyTurn(); else sound.otherTurn();
  }

  function announceMyTurn() {
    const banner = screen.querySelector("[data-turn-banner]");
    banner.hidden = false;
    pulseClass(banner, "is-show");
    pulseClass(screen.querySelector(".room-hand"), "is-turn-glow");
    sound.yourTurn();
    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (error) { /* 忽略 */ }
    window.clearTimeout(announceMyTurn.timer);
    announceMyTurn.timer = window.setTimeout(() => { banner.hidden = true; }, 1500);
  }

  function showNotice(message) {
    const notice = screen.querySelector("[data-room-notice]");
    notice.textContent = message;
    notice.hidden = false;
    window.clearTimeout(showNotice.timer);
    showNotice.timer = window.setTimeout(() => { notice.hidden = true; }, 2600);
  }
  // ================================
  // 伺服器訊息：先播事件動畫，再 render(state)
  // ================================
  function receive(message) {
    if (!ui) return;
    const session = ui;
    session.queued += 1;
    inbox = inbox
      .then(() => applyMessage(message, session.queued > 2))
      .catch(error => console.error(error))
      .finally(() => { session.queued -= 1; });
  }

  // fast = 後面還排著兩則以上的訊息：跳過飛牌等動畫，直接畫出最新狀態，畫面才不會越播越落後
  async function applyMessage({ state: next, events = [] }, fast = false) {
    if (!screen || !ui || !next) return;
    const session = ui;
    const skipFx = event => fast && FX[event.type] && FX[event.type].animated;
    const animated = !fast && events.some(event => FX[event.type] && FX[event.type].animated);
    if (animated) setBusy(true);
    for (const event of events) {
      const fx = FX[event.type];
      if (fx && fx.before && !skipFx(event)) await fx.before(event, next);
      if (ui !== session) return;
    }
    render(next);
    for (const event of events) {
      const fx = FX[event.type];
      if (fx && fx.after && !skipFx(event)) await fx.after(event);
      if (ui !== session) return;
    }
    if (animated) {
      setBusy(false);
      renderControls();
    }
  }

  // 每種事件的畫面效果：before 在畫新狀態之前（用舊的位置起飛），after 在之後
  const FX = {
    [E.DEALT]: {
      animated: true,
      before: () => { ui.dealing = true; },
      after: async event => {
        await dealAnimation();
        await rollDice(event.roll);
        ui.dealing = false;
        checkTurnChange();
      }
    },
    [E.CARD_PLAYED]: {
      animated: true,
      before: async event => {
        const mine = event.playerId === state.meId;
        const from = mine ? handButton(event.card.id) : seatAvatar(event.playerId);
        const flight = flyCard(from, discardSlot(), event.card.face, { duration: mine ? 380 : 420, fromRotate: mine ? cardRot(from) : 0, toRotate: (Math.random() - 0.5) * 16 });
        if (mine && from) from.style.visibility = "hidden";
        await flight;
      },
      after: async event => {
        pulseClass(discardSlot(), "is-landing");
        playCardSound(event.card.face);
        fx.cardPlayed(discardSlot(), event.card.face, event.chosenColor);
        buzz(event.playerId === state.meId ? 18 : 0);
        if (event.playerId !== state.meId) {
          const colorNote = event.chosenColor ? `，指定${COLOR_NAMES[event.chosenColor]}` : "";
          showNotice(`${nameOf(event.playerId)} 出了 ${cardLabel(event.card.face)}${colorNote}`);
        }
        await wait(350);
      }
    },
    [E.CARD_DRAWN]: {
      animated: true,
      before: async event => {
        if (event.playerId === state.meId) return;
        sound.draw();
        const flights = [];
        for (let i = 0; i < event.count; i += 1) flights.push(flyCard(drawPileTop(), seatAvatar(event.playerId), "card_back", { duration: 380, delay: i * 120 }));
        await Promise.all(flights);
      },
      after: async event => {
        if (event.playerId !== state.meId) {
          pulseClass(seatAvatar(event.playerId), "is-bump");
          return;
        }
        sound.draw();
        const cards = event.cards || [];
        if (cards.length > 1) { fx.penalty(screen.querySelector(".room-hand"), cards.length); sound.thud(); buzz([60, 40, 90]); }
        await Promise.all(cards.map(async (card, index) => {
          const button = handButton(card.id);
          if (!button) return;
          if (compactHandQuery.matches && index === cards.length - 1) {
            button.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "nearest", inline: "nearest" });
          }
          if (!reduceMotion()) button.style.visibility = "hidden";
          await flyCard(drawPileTop(), button, "card_back", { duration: 420, delay: index * 140, toRotate: cardRot(button) });
          button.style.visibility = "";
          pulseClass(button, "is-flip-in");
        }));
        if (cards.length === 1) showNotice(`你抽到了 ${cardLabel(cards[0].face)}`);
        else if (cards.length) showNotice(`你被罰抽了 ${cards.length} 張`);
      }
    },
    [E.PLAYER_JOINED]: {
      before: event => { ui.justJoined.add(event.playerId); },
      after: event => {
        sound.playerJoin();
        showNotice(`${nameOf(event.playerId)} 加入了房間`);
      }
    },
    [E.PLAYER_LEFT]: {
      after: event => {
        sound.playerLeave();
        showNotice(`${event.name} 離開了房間`);
      }
    },
    [E.HOST_CHANGED]: {
      after: event => {
        if (event.toId === state.meId) openHostNotice("you", nameOf(event.fromId));
        else if (event.fromId === state.meId) openHostNotice("away", nameOf(event.toId));
        else showNotice(`${nameOf(event.toId)} 成為新房主`);
      }
    },
    [E.CONNECTION]: {
      after: event => {
        const name = nameOf(event.playerId);
        showNotice(event.connected ? `${name} 已重新連線` : `${name} 斷線了，等待重新連線…`);
        if (event.connected) sound.success(); else sound.error();
      }
    },
    [E.UNO_CALLED]: { after: event => { showBubble(event.playerId, "UNO!"); fx.banner(screen, "UNO!", `${displayName(event.playerId)} 剩最後一點牌`, "#e23e57"); } },
    [E.UNO_CAUGHT]: {
      after: event => {
        sound.caught();
        fx.banner(screen, event.ok ? "抓到了！" : "亂抓！", `${displayName(event.ok ? event.targetId : event.byId)} 罰抽 2 張`, "#f5a623");
        showNotice(event.ok
          ? `${displayName(event.byId)} 抓到 ${displayName(event.targetId)} 沒喊 UNO，罰抽 2 張！`
          : `${displayName(event.targetId)} 有喊 UNO，${displayName(event.byId)} 亂抓，自罰抽 2 張！`);
      }
    },
    [E.REJECTED]: {
      after: event => {
        sound.caught();
        fx.banner(screen, "駁回！", `${displayName(event.targetId)} 的出牌`, "#e23e57");
        showNotice(`${displayName(event.byId)} 駁回了 ${displayName(event.targetId)} 的出牌`);
      }
    },
    [E.RETRACTED]: {
      after: event => {
        sound.success();
        showNotice(`${displayName(event.playerId)} 收回了出牌，重新輪到${event.playerId === state.meId ? "你" : "他"}`);
      }
    },
    [E.CHAT]: { after: event => { showBubble(event.playerId, event.text); addChatLog(event); } },
    [E.ITEM_USED]: {
      after: event => {
        const item = ITEMS.find(entry => entry.key === event.itemKey);
        if (!item) return;
        const toName = event.targetId ? displayName(event.targetId) : (item.needsTarget ? "對手" : "所有人");
        showItemTip(nameOf(event.playerId), toName, item, event.playerId === state.meId);
        sound.item();
        fx.burst(discardSlot(), "#f5a623", 16);
      }
    },
    [E.SEAT_SWAPPED]: {
      after: event => {
        sound.success();
        showNotice(`${displayName(event.fromId)} 和 ${displayName(event.toId)} 交換了座位`);
      }
    },
    [E.SEAT_SWAP_DECLINED]: {
      after: event => {
        if (event.fromId !== state.meId) return;
        sound.error();
        showNotice(`${nameOf(event.toId)} 拒絕了換座位`);
      }
    },
    [E.NOTICE]: { after: event => showNotice(event.text) },
    [E.ERROR]: {
      after: event => {
        sound.error();
        showNotice(event.message || "操作失敗");
      }
    }
  };

  // 發牌：牌從牌堆一張張飛到你的手牌，對手座位也各收到幾張牌背
  async function dealAnimation() {
    const buttons = Array.from(screen.querySelectorAll(".hand-card"));
    const source = drawPileTop();
    screen.querySelector(".room-hand").scrollLeft = 0;
    sound.shuffle();
    fx.banner(screen, "發牌！", `第 ${state.room.round} 回合`, "#2b6fd6");
    if (!reduceMotion()) buttons.forEach(button => { button.style.visibility = "hidden"; });
    const seats = getOthers().map(player => seatAvatar(player.id)).filter(Boolean);
    const step = 110;
    const flights = [];
    buttons.forEach((button, index) => {
      const delay = index * step;
      flights.push(flyCard(source, button, "card_back", { delay, duration: 360, toRotate: cardRot(button) }).then(() => {
        button.style.visibility = "";
        pulseClass(button, "is-flip-in");
        if (!reduceMotion() || index === 0) sound.deal();
      }));
      if (index < 3) {
        seats.forEach((avatar, seatIndex) => {
          flights.push(flyCard(source, avatar, "card_back", { delay: delay + (seatIndex + 1) * (step / (seats.length + 1)), duration: 320 }));
        });
      }
    });
    await Promise.all(flights);
  }

  // ================================
  // dispatch(action)：所有操作的單一入口
  // ================================
  function dispatch(action) {
    if (!action || !state || !transport) return;
    const { type } = action;

    if (type.startsWith("ui/")) {
      handleUiAction(action);
      return;
    }

    // 觀摩者只能聊天、離開、加入成玩家
    if (isSpectator() && ![A.CHAT, A.LEAVE, A.SIT, A.WATCH].includes(type)) return;

    // 開始新的一局（開局／下一回合／再來一局）前，先向大廳確認（未登入時會詢問同意條款）；回傳 false 就不開始
    if (type === A.START || type === A.NEXT_ROUND || type === A.RESTART) {
      if (ui.asking) return;
      ui.asking = true;
      const currentUi = ui;
      MiniHub.requestNext().then(ok => {
        currentUi.asking = false;
        if (ok !== false && ui === currentUi && transport) {
          sound.tap();
          transport.send(action);
        }
      });
      return;
    }

    // 介面先做最基本的檢查與回饋，真正的判斷交給伺服器
    if ((type === A.PLAY || type === A.DRAW) && (!isMyTurn() || ui.busy)) return;
    if (type === A.PLAY) ui.selectedId = null;
    if (type === A.READY || type === A.START || type === A.NEXT_ROUND || type === A.RESTART) sound.tap();
    if (type === A.CHAT && !action.keep) closeChat();

    transport.send(action);
    if (type === A.LEAVE) leave();
  }

  function handleUiAction(action) {
    switch (action.type) {
      case UI.SELECT_CARD: {
        const card = state.hand.find(entry => entry.id === action.cardId);
        if (!card || !card.playable || ui.busy) return;
        hideColorBar();
        ui.selectedId = ui.selectedId === card.id ? null : card.id;
        screen.querySelectorAll(".hand-card").forEach(node => {
          node.classList.toggle("is-selected", node.dataset.cardId === ui.selectedId);
        });
        const button = handButton(card.id);
        if (button && compactHandQuery.matches) button.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "nearest", inline: "nearest" });
        sound.tap();
        renderControls();
        break;
      }
      case UI.CHOOSE_COLOR: {
        const card = state.hand.find(entry => entry.id === action.cardId);
        sound.tap();
        ui.pendingWildId = card ? card.id : null;
        openColorPicker(card ? cardLabel(card.face) : "萬用牌");
        break;
      }
      case UI.OPEN_ITEMS:
        sound.tap();
        openItems(action.itemKey ? ITEMS.find(item => item.key === action.itemKey) : null);
        break;
      case UI.TOGGLE_EMOTE:
        sound.tap();
        toggleChat();
        break;
      case UI.REQUEST_LEAVE:
        requestLeave();
        break;
      default:
        break;
    }
  }

  // 手機版「選單」開合
  function setMenu(open) {
    const tools = screen.querySelector(".table-tools");
    tools.classList.toggle("is-open", open);
    tools.querySelector("[data-more]").setAttribute("aria-expanded", String(open));
  }
  // 打出指定的手牌（出牌按鈕、再點一次、往上滑 共用）
  function playCard(cardId) {
    const card = state.hand.find(entry => entry.id === cardId);
    if (!card || !card.playable || !isMyTurn() || ui.busy) return;
    if (card.face.startsWith("wild")) dispatch({ type: UI.CHOOSE_COLOR, cardId: card.id });
    else if (maxTogether(card) > 1) openCountPicker(card, maxTogether(card));
    else dispatch({ type: A.PLAY, cardId: card.id });
  }

  // 把畫面上的點擊翻譯成 action
  function handleClick(event) {
    const target = event.target;
    const hit = selector => target.closest(selector);

    if (handleOverlayClick(event)) return;
    if (!hit("[data-chat-pop], [data-tool=\"chat\"]")) closeChat();
    if (!hit("[data-sort-pop], [data-game-action=\"sort\"]")) closeSortPop();
    if (hit("[data-more]")) { sound.tap(); setMenu(!screen.querySelector(".table-tools").classList.contains("is-open")); return; }
    setMenu(false);
    if (hit("[data-sort]")) { sortHand(hit("[data-sort]").dataset.sort); closeSortPop(); return; }

    if (hit("[data-room-leave]")) {
      dispatch({ type: UI.REQUEST_LEAVE });
    } else if (hit("[data-room-copy]")) {
      const button = hit("[data-room-copy]");
      sound.tap();
      copyText(state.room.code, () => flash(button, "已複製"));
    } else if (hit("[data-room-qr]")) {
      sound.tap();
      openInviteQr();
    } else if (hit("[data-room-share]")) {
      sound.tap();
      shareLink(hit("[data-room-share]"));
    } else if (hit("[data-pick-color]")) {
      const color = hit("[data-pick-color]").dataset.pickColor;
      const wildId = ui.pendingWildId;
      hideColorBar();
      if (!wildId) return;
      sound.colorPick();
      dispatch({ type: A.PLAY, cardId: wildId, chosenColor: color });
    } else if (hit("[data-color-cancel]")) {
      sound.tap();
      hideColorBar();
    } else if (hit("[data-room-discard]")) {
      if (!state.table) return;
      sound.tap();
      openDiscardHistory();
    } else if (hit("[data-room-addbot]")) {
      if (!isHost() || inGame()) return;
      sound.tap();
      dispatch({ type: A.ADD_BOT });
    } else if (hit("[data-room-start]")) {
      if (hit("[data-room-start]").disabled) return;
      if (isSpectator()) dispatch({ type: A.SIT });
      else if (isHost()) dispatch({ type: A.START });
      else dispatch({ type: A.READY, ready: !(getMe() && getMe().isReady) });
    } else if (hit("[data-watch-id]") || hit("[data-watch]")) {
      if (!isSpectator()) return;
      const node = hit("[data-watch-id]") || hit("[data-watch]");
      const id = node.dataset.watchId !== undefined ? node.dataset.watchId : node.dataset.watch;
      sound.tap();
      dispatch({ type: A.WATCH, playerId: id && id !== state.watching ? id : null });   // 再點一次同一位 = 收起來
    } else if (hit(".hand-card")) {
      if (isSpectator()) return;
      if (Date.now() - ui.suppressClickAt < 350) return;
      if (!isPlaying()) return;
      const cardId = hit(".hand-card").dataset.cardId;
      if (compactHandQuery.matches && ui.selectedId === cardId && isMyTurn()) playCard(cardId);
      else dispatch({ type: UI.SELECT_CARD, cardId });
    } else if (hit("[data-chat-toast]")) {
      hideChatToast();
      if (screen.querySelector("[data-chat-pop]").hidden) toggleChat();
    } else if (hit("[data-chat-send]")) {
      submitChat();
    } else if (hit("[data-chat-close]")) {
      closeChat();
    } else if (hit("[data-pause-resume]")) {
      dispatch({ type: A.PAUSE, pause: false });
    } else if (hit("[data-draw-pile]")) {
      if (!isPlaying()) return;
      if (isSpectator()) { sound.error(); showNotice("你是觀摩者，不能操作"); return; }
      if (!isMyTurn()) { sound.error(); showNotice("還沒輪到你"); return; }
      dispatch({ type: A.DRAW });
    } else if (hit("[data-judge-action]")) {
      const button = hit("[data-judge-action]");
      const kind = button.dataset.judgeAction;
      sound.tap();
      if (kind === "reject") {
        const last = isPlaying() && state.table.lastPlay;
        if (!last || last.by === state.meId) { sound.error(); showNotice("現在沒有可以駁回的出牌（下一位玩家出手前才能駁回）"); return; }
        dispatch({ type: A.REJECT });
      } else if (kind === "retract") {
        dispatch({ type: A.RETRACT });
      } else if (kind === "catch") {
        const last = isPlaying() && state.table.lastPlay;
        const lastPlayer = last && last.by !== state.meId ? playerById(last.by) : null;
        const target = lastPlayer && lastPlayer.handCount === 1 ? lastPlayer : null;
        if (!target) { sound.error(); showNotice("現在沒有可以抓的人（剛出牌且剩 1 張的玩家，下一位出手前才能抓）"); return; }
        dispatch({ type: A.CATCH, targetId: target.id });
      }
    } else if (hit("[data-game-action]")) {
      const button = hit("[data-game-action]");
      if (button.disabled) return;
      const kind = button.dataset.gameAction;
      if (kind === "sort") {
        toggleSortPop();
      } else if (kind === "play") {
        playCard(ui.selectedId);
      } else if (kind === "draw") {
        dispatch({ type: A.DRAW });
      } else if (kind === "uno") {
        dispatch({ type: A.UNO });
      }
    } else if (hit('[data-tool="rules"]')) {
      sound.tap();
      openRules();
    } else if (hit('[data-tool="guide"]')) {
      sound.tap();
      openGuide();
    } else if (hit('[data-tool="pause"]')) {
      sound.tap();
      dispatch({ type: A.PAUSE, pause: !state.room.paused });
    } else if (hit('[data-tool="end"]')) {
      sound.tap();
      requestEnd();
    } else if (hit('[data-tool="keys"]')) {
      sound.tap();
      openKeyHelp();
    } else if (hit('[data-tool="view"]')) {
      toggleView();
    } else if (hit('[data-tool="settings"]')) {
      sound.tap();
      openSettings();
    } else if (hit("[data-tool]")) {
      dispatch(hit("[data-tool]").dataset.tool === "chat" ? { type: UI.TOGGLE_EMOTE } : { type: UI.OPEN_ITEMS });
    } else if (hit("[data-swap-cancel]")) {
      dispatch({ type: A.SEAT_CANCEL });
    } else if (hit("[data-seat-index]")) {
      if (inGame()) return;
      const seat = hit("[data-seat-index]");
      if (seat.dataset.key) openSeatMenu(seat.dataset.key);
      else dispatch({ type: A.SEAT_MOVE, seat: Number(seat.dataset.seatIndex) });
    }
  }

  function handleOverlayClick(event) {
    const target = event.target;
    const hit = selector => target.closest(selector);
    const backdrop = screen.querySelector("[data-ov]");

    if (target === backdrop) {
      if (overlayDismissible) closeOverlay();
      return true;
    }
    if (hit("[data-ov-close]")) {
      closeOverlay();
    } else if (hit("[data-guide-pick]")) {
      sound.tap();
      pickGuide(hit("[data-guide-pick]").dataset.guidePick);
    } else if (hit("[data-guide-replay]")) {
      sound.tap();
      pickGuide(ui.guideKey, true);
    } else if (hit("[data-open-guide]")) {
      sound.tap();
      openGuide(hit("[data-open-guide]").dataset.openGuide || undefined);
    } else if (hit("[data-seat-swap]")) {
      const id = hit("[data-seat-swap]").dataset.seatSwap;
      const swapBot = playerById(id) && playerById(id).bot;
      closeOverlay();
      dispatch({ type: A.SEAT_SWAP, targetId: id });
      showNotice(swapBot ? `已和 ${nameOf(id)} 交換座位` : `已向 ${nameOf(id)} 送出換座位請求`);
    } else if (hit("[data-bot-remove]")) {
      const id = hit("[data-bot-remove]").dataset.botRemove;
      closeOverlay();
      dispatch({ type: A.REMOVE_BOT, botId: id });
    } else if (hit("[data-seat-reply]")) {
      const button = hit("[data-seat-reply]");
      closeOverlay();
      dispatch({ type: A.SEAT_REPLY, fromId: button.dataset.seatFrom, accept: button.dataset.seatReply === "yes" });
    } else if (hit("[data-first-mode]")) {
      ui.first = { ...ui.first, mode: hit("[data-first-mode]").dataset.firstMode };
      paintFirst();
      dispatch({ type: A.SETTINGS, opts: { ...ui.opts }, first: { ...ui.first } });
    } else if (hit("[data-first-seat]")) {
      const chip = hit("[data-first-seat]");
      if (chip.disabled) return true;
      ui.first = { mode: "seat", seat: Number(chip.dataset.firstSeat) };
      paintFirst();
      dispatch({ type: A.SETTINGS, opts: { ...ui.opts }, first: { ...ui.first } });
    } else if (hit("[data-setting]")) {
      const button = hit("[data-setting]");
      const key = button.dataset.setting;
      ui.opts[key] = !ui.opts[key];
      paintSetting(button, ui.opts[key]);
      sound.tap();
      dispatch({ type: A.SETTINGS, opts: { ...ui.opts }, first: { ...ui.first } });
    } else if (hit("[data-play-count]")) {
      const button = hit("[data-play-count]");
      closeOverlay();
      dispatch({ type: A.PLAY, cardId: button.dataset.cardId, count: Number(button.dataset.playCount) });
    } else if (hit("[data-use-item]")) {
      const item = ITEMS.find(entry => entry.key === hit("[data-use-item]").dataset.useItem);
      if (item.needsTarget) {
        dispatch({ type: UI.OPEN_ITEMS, itemKey: item.key });
      } else {
        closeOverlay();
        dispatch({ type: A.USE_ITEM, itemKey: item.key });
      }
    } else if (hit("[data-item-target]")) {
      const button = hit("[data-item-target]");
      closeOverlay();
      dispatch({ type: A.USE_ITEM, itemKey: button.dataset.itemKey, targetId: button.dataset.itemTarget });
    } else if (hit("[data-items-back]")) {
      dispatch({ type: UI.OPEN_ITEMS });
    } else if (hit("[data-confirm-end]")) {
      closeOverlay();
      dispatch({ type: A.END });
    } else if (hit("[data-confirm-leave]")) {
      closeOverlay();
      dispatch({ type: A.LEAVE });
    } else if (hit("[data-result-again]")) {
      dispatch({ type: A.RESTART });
    } else if (hit("[data-result-next]")) {
      dispatch({ type: A.NEXT_ROUND });
    } else if (hit("[data-result-lobby]")) {
      closeOverlay();
      dispatch({ type: A.LEAVE });
    } else {
      return false;
    }
    return true;
  }

  // ---------- 小工具 ----------
  function flash(button, text) {
    if (!button.dataset.label) button.dataset.label = button.textContent;
    button.textContent = text;
    button.classList.add("is-done");
    window.clearTimeout(button._flashTimer);
    button._flashTimer = window.setTimeout(() => {
      button.textContent = button.dataset.label;
      button.classList.remove("is-done");
    }, 1600);
  }
  function copyText(text, onDone) {
    const fallback = () => {
      const input = el("input");
      input.value = text;
      document.body.appendChild(input);
      input.select();
      try { document.execCommand("copy"); onDone(); } catch (error) { /* 無法複製時維持原狀 */ }
      input.remove();
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone, fallback);
    } else {
      fallback();
    }
  }
  // QR 邀請視窗（js/invite.js）：QR 只含「遊戲 + 房號」，掃描後先登入平台，再於進房前確認框決定是否加入
  function openInviteQr() {
    const room = state.room;
    if (!room || !window.MiniHubInvite) return;
    MiniHubInvite.open({ game: "uno", room: room.code, name: room.name, locked: room.visibility === "private" });
  }
  function getInviteLink() {
    // 優先使用平台邀請連結（先登入，再進房前確認）；單獨開啟遊戲頁時才退回舊的連結
    try { if (window.MiniHub && MiniHub.inviteUrl) return MiniHub.inviteUrl("uno", state.room.code); } catch (error) { /* 退回舊連結 */ }
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("room", state.room.code);
    return url.toString();
  }

  function shareLink(button) {
    const link = getInviteLink();
    const data = { title: `加入「${state.room.name}」`, text: `來玩 UNO！房間代碼 ${state.room.code}`, url: link };
    if (navigator.share) {
      navigator.share(data).catch(() => { /* 使用者取消分享 */ });
    } else {
      copyText(link, () => flash(button, "連結已複製"));
    }
  }

  // ---------- 彈窗、面板、提示 ----------
  function avatarFor(name, colorIndex, extra) {
    const node = el("div", `mini-avatar ${extra || ""}`.trim());
    node.dataset.color = AVATAR_COLORS[colorIndex % AVATAR_COLORS.length];
    node.textContent = Array.from(name)[0] || "?";
    return node;
  }
  function overlayHead(eyebrow, title, intro) {
    const head = el("div", "ov-head");
    head.appendChild(el("div", "ov-eyebrow", eyebrow));
    head.appendChild(el("h2", "ov-title", title));
    if (intro) head.appendChild(el("p", "ov-intro", intro));
    return head;
  }
  function closeButton() {
    const button = el("button", "ov-close");
    button.type = "button";
    button.dataset.ovClose = "";
    button.setAttribute("aria-label", "關閉視窗");
    button.textContent = "✕";
    return button;
  }
  function overlayButton(label, kind, attrs = {}) {
    const button = el("button", `ov-btn ${kind || ""}`.trim(), label);
    button.type = "button";
    Object.entries(attrs).forEach(([key, value]) => { button.dataset[key] = value; });
    return button;
  }
  function showOverlay(nodes, options = {}) {
    const backdrop = screen.querySelector("[data-ov]");
    const card = screen.querySelector("[data-ov-card]");
    hideColorBar();
    if (backdrop.hidden) lastFocus = document.activeElement;
    overlayDismissible = options.dismissible !== false;
    card.textContent = "";
    card.className = `ov-card ${options.className || ""}`.trim();
    if (overlayDismissible) card.appendChild(closeButton());
    nodes.forEach(node => card.appendChild(node));
    card.setAttribute("aria-label", options.label || "彈出視窗");
    backdrop.hidden = false;
    closeChat();
    const first = card.querySelector("[data-autofocus]") || card.querySelector("button:not(:disabled)") || card;
    first.focus({ preventScroll: true });
  }
  function closeOverlay() {
    if (ui) ui.pendingWildId = null;
    if (!screen) return;
    const backdrop = screen.querySelector("[data-ov]");
    if (backdrop.hidden) return;
    backdrop.hidden = true;
    screen.querySelector("[data-ov-card]").textContent = "";
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
    // 結算還沒結束時，被其他視窗蓋掉的結算畫面要再打開
    if (state && state.results && ui) window.setTimeout(() => { if (state && state.results && ui) renderResults(); }, 0);
  }

  // 1. 萬用牌選色：手牌上方的選色列（不蓋住手牌，選完直接出牌）
  function openColorPicker(cardLabel) {
    const bar = screen.querySelector("[data-color-bar]");
    bar.textContent = "";
    bar.appendChild(el("span", "color-bar-label", `${cardLabel}：選顏色`));
    ["red", "blue", "yellow", "green"].forEach(color => {
      const button = el("button", "color-chip-btn", COLOR_LABELS[color]);
      button.type = "button";
      button.dataset.pickColor = color;
      button.dataset.color = color;
      button.setAttribute("aria-label", `選${COLOR_NAMES[color]}`);
      bar.appendChild(button);
    });
    const cancel = el("button", "color-bar-cancel", "取消");
    cancel.type = "button";
    cancel.dataset.colorCancel = "";
    bar.appendChild(cancel);
    bar.hidden = false;
  }
  function hideColorBar() {
    const bar = screen && screen.querySelector("[data-color-bar]");
    if (bar) { bar.hidden = true; bar.textContent = ""; }
    if (ui) ui.pendingWildId = null;
  }
  // 不是我的回合、或那張萬用牌已經不在手上：選色列自動收起
  function syncColorBar() {
    if (!ui || !ui.pendingWildId) return;
    if (!isMyTurn() || !state.hand.some(card => card.id === ui.pendingWildId)) hideColorBar();
  }
  // 遊戲設定（房主）
  function paintSetting(button, on) {
    button.setAttribute("aria-checked", String(on));
  }
  function paintFirst() {
    const box = screen && screen.querySelector("[data-first-box]");
    if (!box || !ui.first) return;
    box.querySelectorAll("[data-first-mode]").forEach(button => button.setAttribute("aria-checked", String(button.dataset.firstMode === ui.first.mode)));
    const seats = box.querySelector("[data-first-seats]");
    seats.hidden = ui.first.mode !== "seat";
    const bySeat = new Map(state.players.map(player => [seatNo(player), player]));
    seats.querySelectorAll("[data-first-seat]").forEach(chip => {
      const index = Number(chip.dataset.firstSeat);
      const player = bySeat.get(index);
      chip.disabled = !player;
      chip.setAttribute("aria-pressed", String(ui.first.mode === "seat" && ui.first.seat === index));
      chip.querySelector("small").textContent = player ? player.name : "空位";
    });
  }
  function openSettings() {
    ui.opts = { ...state.room.opts };
    ui.first = { mode: "random", seat: 0, ...(state.room.first || {}) };
    const list = el("div", "setting-list");
    const rulesCol = el("div", "setting-col");
    const itemsCol = el("div", "setting-col");
    list.appendChild(rulesCol);   // 左：出牌規則
    list.appendChild(itemsCol);   // 右：道具卡
    const addRow = (col, key, name, desc, icon) => {
      const button = el("button", "setting-row");
      button.type = "button";
      button.dataset.setting = key;
      button.setAttribute("role", "switch");
      button.appendChild(icon);
      const text = el("span", "setting-text");
      text.appendChild(el("b", "", name));
      text.appendChild(el("small", "", desc));
      button.appendChild(text);
      button.appendChild(el("i", "setting-switch"));
      paintSetting(button, ui.opts[key]);
      col.appendChild(button);
    };
    rulesCol.appendChild(el("p", "setting-group", "出牌規則"));
    itemsCol.appendChild(el("p", "setting-group", "道具卡（可各別開關）"));
    ITEMS.forEach(item => {
      const icon = el("span", "setting-icon is-card");
      const img = el("img");
      img.src = `assets/item_${item.key}.svg`;
      img.alt = "";
      icon.appendChild(img);
      addRow(itemsCol, ITEM_OPT[item.key], item.name, ITEM_SETTING_DESC[item.key], icon);
    });
    SETTINGS.forEach(setting => {
      addRow(rulesCol, setting.key, setting.name, setting.desc, el("span", "setting-icon", OTHER_ICONS[setting.key] || "⚙"));
    });
    // 開局誰先出牌
    const box = el("section", "setting-first");
    box.dataset.firstBox = "";
    box.appendChild(el("p", "setting-group", "誰先出牌"));
    const modes = el("div", "first-modes");
    modes.setAttribute("role", "radiogroup");
    [["random", "🎲", "電腦隨機"], ["seat", "📍", "房主指定座位"]].forEach(([key, icon, label]) => {
      const button = el("button", "first-mode");
      button.type = "button";
      button.dataset.firstMode = key;
      button.setAttribute("role", "radio");
      button.appendChild(el("span", "first-icon", icon));
      button.appendChild(el("b", "", label));
      modes.appendChild(button);
    });
    box.appendChild(modes);
    const seats = el("div", "first-seats");
    seats.dataset.firstSeats = "";
    for (let i = 0; i < SEAT_COUNT; i += 1) {
      const chip = el("button", "first-seat");
      chip.type = "button";
      chip.dataset.firstSeat = String(i);
      chip.appendChild(el("b", "", String(i + 1)));
      chip.appendChild(el("small", "", ""));
      seats.appendChild(chip);
    }
    box.appendChild(seats);
    box.appendChild(el("p", "setting-hint", "出牌方向一開始是順時針（座位編號由小到大）。"));
    list.appendChild(box);
    showOverlay([overlayHead("SETTINGS", "遊戲設定", "開始遊戲前可以調整。"), list], { label: "遊戲設定", className: "is-settings" });
    paintFirst();   // 要在視窗放進畫面之後才找得到元素，預設會選到「電腦隨機」
  }
  // 連出張數
  function maxTogether(card) {
    const symbol = P.cardSymbol(card.face);
    const { opts } = state.room;
    if (!((symbol === "skip" && opts.multiSkip) || (symbol === "reverse" && opts.multiReverse))) return 1;
    const same = state.hand.filter(entry => P.cardSymbol(entry.face) === symbol).length;
    return opts.noActionFinish && same === state.hand.length ? same - 1 : same;
  }
  function openCountPicker(card, max) {
    const actions = el("div", "ov-actions is-stack");
    for (let n = max; n >= 1; n -= 1) {
      actions.appendChild(overlayButton(`出 ${n} 張`, n === max ? "is-primary" : "", { playCount: n, cardId: card.id }));
    }
    actions.appendChild(overlayButton("取消", "is-ghost", { ovClose: "" }));
    showOverlay([overlayHead("COMBO", "要一次出幾張？", "你選的那張會放在最上面。"), actions], { label: "連出張數", className: "is-compact" });
  }
  // 2. 道具面板（可選目標）
  function openItems(pendingItem) {
    const myTurn = isMyTurn();
    const others = getOthers().filter(player => !(player.place > 0));

    if (pendingItem) {
      const list = el("div", "target-list");
      others.forEach(player => {
        const button = el("button", "target-option");
        button.type = "button";
        button.dataset.itemTarget = player.id;
        button.dataset.itemKey = pendingItem.key;
        button.appendChild(avatarFor(player.name, colorIndexOf(player.id)));
        button.appendChild(el("span", "target-name", player.name));
        if (inGame()) button.appendChild(el("span", "target-meta", `${player.handCount} 張`));
        list.appendChild(button);
      });
      const actions = el("div", "ov-actions");
      actions.appendChild(overlayButton("返回道具", "is-ghost", { itemsBack: "" }));
      showOverlay([overlayHead("ITEM", `「${pendingItem.name}」要對誰使用？`, pendingItem.desc), list, actions], { label: "選擇目標", className: "is-compact" });
      return;
    }

    const grid = el("div", "item-grid");
    ITEMS.filter(item => item.key in state.items).forEach(item => {
      const count = state.items[item.key] || 0;
      const card = el("article", "item-card");
      if (!count) card.classList.add("is-empty");
      const art = el("div", "item-art");
      const img = el("img");
      img.src = `assets/item_${item.key}.svg`;
      img.alt = "";
      art.appendChild(img);
      art.appendChild(el("b", "item-count", `×${count}`));
      card.appendChild(art);
      card.appendChild(el("h3", "item-name", item.name));
      card.appendChild(el("p", "item-desc", item.desc));
      const use = overlayButton(count ? "使用" : "已用完", "is-primary", { useItem: item.key });
      use.disabled = !count || !myTurn;
      card.appendChild(use);
      grid.appendChild(card);
    });
    const turnName = isPlaying() ? nameOf(state.table.turnPlayerId) : "其他人";
    const note = el("p", "ov-note", myTurn ? "選擇要使用的道具。" : `道具只能在輪到你時使用（目前輪到 ${turnName}）。`);
    showOverlay([overlayHead("ITEMS", "我的道具", "每種道具的數量會顯示在圖片右下角。"), grid, note], { label: "道具面板", className: "is-wide" });
  }

  // 道具提示（頂部橫幅）
  function showItemTip(fromName, toName, item, fromMe) {
    const tip = screen.querySelector("[data-item-tip]");
    tip.textContent = "";
    const img = el("img");
    img.src = `assets/item_${item.key}.svg`;
    img.alt = "";
    const text = el("div", "item-tip-text");
    const line = el("div", "item-tip-line");
    line.appendChild(el("b", "", fromMe ? "你" : fromName));
    line.appendChild(document.createTextNode(" 對 "));
    line.appendChild(el("b", "", toName));
    line.appendChild(document.createTextNode(" 使用了 "));
    line.appendChild(el("b", "is-item", item.name));
    text.appendChild(line);
    text.appendChild(el("small", "", item.desc));
    tip.appendChild(img);
    tip.appendChild(text);
    tip.hidden = false;
    tip.classList.remove("is-in");
    void tip.offsetWidth;
    tip.classList.add("is-in");
    window.clearTimeout(tipTimer);
    tipTimer = window.setTimeout(() => { tip.hidden = true; }, 3600);
    sound.open();
  }
  // 3. 聊天室
  function addChatLog(event) {
    ui.chatLog.push({ playerId: event.playerId, name: nameOf(event.playerId) || "玩家", text: event.text });
    ui.chatLog = ui.chatLog.slice(-60);
    const pop = screen.querySelector("[data-chat-pop]");
    if (pop.hidden && event.playerId !== state.meId) {
      screen.querySelector('[data-tool="chat"]').classList.add("has-unread");
      showChatToast(nameOf(event.playerId) || "玩家", event.text);
    }
    renderChatLog();
  }
  // 聊天室沒打開時，新訊息從上方彈出來一下（點一下直接打開聊天室）
  let chatToastTimer = 0;
  function showChatToast(name, text) {
    const toast = screen.querySelector("[data-chat-toast]");
    toast.textContent = "";
    toast.appendChild(el("b", "", name));
    toast.appendChild(el("span", isEmojiText(text) ? "is-emoji" : "", text));
    toast.hidden = false;
    toast.classList.remove("is-in");
    void toast.offsetWidth;
    toast.classList.add("is-in");
    window.clearTimeout(chatToastTimer);
    chatToastTimer = window.setTimeout(hideChatToast, 3800);
  }
  function hideChatToast() {
    window.clearTimeout(chatToastTimer);
    if (screen) screen.querySelector("[data-chat-toast]").hidden = true;
  }
  function renderChatLog() {
    const log = screen.querySelector("[data-chat-log]");
    log.textContent = "";
    if (!ui.chatLog.length) log.appendChild(el("p", "chat-empty", "還沒有人說話，打個招呼吧！"));
    ui.chatLog.forEach(entry => {
      const mine = entry.playerId === state.meId;
      const row = el("div", `chat-row${mine ? " is-mine" : ""}`);
      if (!mine) row.appendChild(el("b", "", entry.name));
      row.appendChild(el("span", `chat-text${isEmojiText(entry.text) ? " is-emoji" : ""}`, entry.text));
      log.appendChild(row);
    });
    log.scrollTop = log.scrollHeight;
  }
  // 大廳的遊戲 iframe 沒開 allow-forms，所以不用 <form>，改成按鈕 click 與 Enter 鍵
  function submitChat() {
    const input = screen.querySelector("[data-chat-input]");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    dispatch({ type: A.CHAT, text, keep: true });
    input.focus({ preventScroll: true });
  }
  function toggleChat() {
    const pop = screen.querySelector("[data-chat-pop]");
    const open = pop.hidden;
    pop.hidden = !open;
    const tool = screen.querySelector('[data-tool="chat"]');
    tool.setAttribute("aria-expanded", String(open));
    if (open) {
      hideChatToast();
      tool.classList.remove("has-unread");
      renderChatLog();
      screen.querySelector("[data-chat-input]").focus({ preventScroll: true });
    }
  }
  function closeChat() {
    if (!screen) return;
    const pop = screen.querySelector("[data-chat-pop]");
    if (pop.hidden) return;
    pop.hidden = true;
    screen.querySelector('[data-tool="chat"]').setAttribute("aria-expanded", "false");
  }
  // 4. 離開確認
  function requestLeave() {
    const others = getOthers();
    if (isSpectator() || (!others.length && !inGame())) {
      dispatch({ type: A.LEAVE });
      return;
    }
    let intro = `確定要離開「${state.room.name}」嗎？`;
    if (inGame()) intro = "遊戲還在進行中，現在離開會被視為棄權，這一局無法再加入。";
    else if (isOwner()) intro = "你是房主，離開後房間仍會保留，可隨時從所有房間回來。";

    const actions = el("div", "ov-actions");
    actions.appendChild(overlayButton("留下來", "is-ghost", { ovClose: "" }));
    actions.appendChild(overlayButton("離開房間", "is-danger", { confirmLeave: "" }));
    showOverlay([overlayHead("LEAVE", "要離開房間嗎？", intro), actions], { label: "離開房間確認", className: "is-compact" });
  }

  // 結束遊戲確認（房主）
  function requestEnd() {
    const actions = el("div", "ov-actions");
    actions.appendChild(overlayButton("繼續玩", "is-ghost", { ovClose: "" }));
    actions.appendChild(overlayButton("結束遊戲", "is-danger", { confirmEnd: "" }));
    showOverlay([overlayHead("END", "要結束遊戲嗎？", "會依目前的累計總分結算；如果還沒有人得分，就直接回到等待室。"), actions], { label: "結束遊戲確認", className: "is-compact" });
  }

  // 查看本房規則：左＝本房設定，右＝基礎玩法與規定
  function openRules() {
    const opts = state.room.opts || {};
    const first = state.room.first || { mode: "random", seat: 0 };
    const seconds = (state.table && state.table.turnSeconds) || 30;

    // ---- 左欄：本房設定 ----
    const left = el("section", "rules-col is-room");
    left.appendChild(el("h3", "rules-col-title", "⚙ 本房設定"));
    const group = (col, text) => col.appendChild(el("p", "setting-group", text));
    const row = (col, on, name, desc, icon) => {
      const item = el("div", `rules-row${on ? " is-on" : ""}`);
      item.appendChild(el("span", "rules-mark", on ? "✔" : "—"));
      if (icon) item.appendChild(icon);
      const text = el("span", "setting-text");
      text.appendChild(el("b", "", name));
      if (desc) text.appendChild(el("small", "", desc));
      item.appendChild(text);
      col.appendChild(item);
    };
    const emojiIcon = emoji => el("span", "rules-icon", emoji);
    group(left, "房主開啟的出牌規則");
    SETTINGS.forEach(setting => row(left, Boolean(opts[setting.key]), setting.name, setting.desc, emojiIcon(OTHER_ICONS[setting.key] || "⚙")));
    group(left, "道具卡");
    ITEMS.forEach(item => {
      const icon = el("span", "rules-icon is-card");
      const img = el("img");
      img.src = `assets/item_${item.key}.svg`;
      img.alt = "";
      icon.appendChild(img);
      row(left, Boolean(opts[ITEM_OPT[item.key]]), item.name, ITEM_SETTING_DESC[item.key], icon);
    });
    group(left, "開局與時間");
    row(left, true, first.mode === "seat" ? `${Number(first.seat) + 1} 號座位先出牌` : "隨機決定誰先出牌", "", emojiIcon(first.mode === "seat" ? "📍" : "🎲"));
    row(left, true, `每手 ${seconds} 秒`, "超時會自動抽牌並換下一位", emojiIcon("⏱"));
    group(left, "裁判規則（人人都是裁判）");
    row(left, true, "駁回出牌", "下一位玩家出手前，任何人可按「駁回」；被駁回的人按「收回」把牌拿回手上", emojiIcon("⚖"));
    row(left, true, "抓 UNO", "有人剩 1 張卻沒喊 UNO，下一位出手前被抓到要抽 2 張；他有喊卻被亂抓，抓的人抽 2 張", emojiIcon("🔔"));
    if (isHost()) group(left, "你是房主：可用「暫停」「結束」按鈕控制遊戲");

    // ---- 右欄：基礎玩法 ----
    const right = el("section", "rules-col is-basic");
    right.appendChild(el("h3", "rules-col-title", "📖 基礎玩法與規定"));
    const basic = (icon, title, desc) => {
      const item = el("div", "basic-row");
      item.appendChild(el("span", "basic-icon", icon));
      const text = el("span", "basic-text");
      text.appendChild(el("b", "", title));
      text.appendChild(el("small", "", desc));
      item.appendChild(text);
      right.appendChild(item);
    };
    basic("🎯", "遊戲目標", "最先把手上的牌全部出完就贏下這一回合；第一名出完後其他人繼續玩，直到只剩一位玩家才結算名次。");
    basic("🃏", "開局", "3–10 人同桌，每人先發 7 張牌，翻開牌堆頂一張當起始牌。");
    basic("🎨", "怎麼出牌", "輪到你時，出一張和場上最上面那張「同顏色、同數字或同符號」的牌；萬用牌隨時都能出。");
    // 圖示：出牌配對範例
    const demo = el("div", "match-demo");
    const top = el("figure", "match-top");
    top.appendChild(guideImg("num7_red"));
    top.appendChild(el("figcaption", "", "場上的牌"));
    demo.appendChild(top);
    demo.appendChild(el("span", "match-arrow", "→"));
    [["num2_red", "同顏色", "red"], ["num7_blue", "同數字", "blue"], ["wild", "萬用牌", "wild"]].forEach(([face, label, tone]) => {
      const fig = el("figure", `match-card is-${tone}`);
      fig.appendChild(guideImg(face));
      fig.appendChild(el("figcaption", "", `✔ ${label}`));
      demo.appendChild(fig);
    });
    right.appendChild(demo);
    basic("📥", "沒牌可出", opts.drawPlay ? "點牌堆抽 1 張；抽到的牌能出就可以立刻出，不能出（或不想出）就換下一位。" : "點牌堆抽 1 張，抽完就換下一位（本房未開啟「抽牌後可出牌」）。");
    basic("⏱", "時間限制", `每手 ${seconds} 秒，超時會自動抽牌並換下一位。`);
    basic("🔔", "喊 UNO！", "手牌剩 2 張以下時可按「UNO!」；剩 1 張卻沒喊，被抓到要抽 2 張。");
    basic("🏆", "計分", "贏家拿到其他人剩牌的分數（每張 10 分）；最先累積 500 分的人贏得整場遊戲。");
    const guideRow = el("button", "guide-link");
    guideRow.type = "button";
    guideRow.dataset.openGuide = "";
    ["skip_red", "reverse_blue", "plus2_yellow", "wild", "wild_draw4"].forEach(face => guideRow.appendChild(guideImg(face)));
    const guideText = el("span", "guide-link-text");
    guideText.appendChild(el("b", "", "功能牌怎麼用？"));
    guideText.appendChild(el("small", "", "打開「牌圖鑑」看動畫說明 ›"));
    guideRow.appendChild(guideText);
    right.appendChild(guideRow);

    const split = el("div", "rules-split");
    split.appendChild(left);
    split.appendChild(right);
    const actions = el("div", "ov-actions");
    actions.appendChild(overlayButton("知道了", "is-primary", { ovClose: "", autofocus: "" }));
    actions.querySelector("button").setAttribute("data-autofocus", "");
    showOverlay([overlayHead("RULES", "本房規則", `房主：${state.room.hostName || nameOf(state.room.hostId) || ""}`), split, actions], { label: "本房規則", className: "is-rules" });
  }

  // ================================
  // UNO 牌圖鑑：功能牌動畫與用法
  // ================================
  function guideImg(face) {
    const img = el("img", "guide-img");
    img.src = `assets/${face}.svg`;
    img.alt = "";
    img.draggable = false;
    return img;
  }
  // 動畫舞台座標（px）：B＝你（下）、L＝左、T＝上、R＝右，順時針依序 B→L→T→R
  const STAGE = { w: 300, h: 230 };
  const SEAT_XY = { B: [150, 196], L: [38, 112], T: [150, 34], R: [262, 112] };
  // 徽章位置（左上角 y、水平置中 x），避開頭像與中央的牌
  const BADGE_XY = { B: [150, 148], L: [54, 152], T: [208, 20], R: [246, 152] };
  const SEAT_NAME = { B: "你", L: "玩家 A", T: "玩家 B", R: "玩家 C" };
  // 每個示範用同一個 4 秒循環，k＝第幾秒開始（0–3）
  // lit＝輪到誰（亮圈）、ban＝被跳過、fly＝飛牌、badge＝文字徽章
  const GUIDE_GROUPS = [
    { title: "功能牌", keys: ["skip", "reverse", "plus2"] },
    { title: "萬用牌", keys: ["wild", "wild_draw4"] },
    { title: "道具卡", keys: ["draw_ten", "mirror_shield", "rotation", "swap_hand"] }
  ];
  const GUIDE = {
    skip: {
      name: "禁止", en: "Skip", face: "skip_red", tag: "功能牌",
      brief: "下一位玩家被跳過，直接輪到再下一位。",
      steps: ["輪到你時，出一張和場上同顏色、或同樣是「禁止」的牌。", "下一位玩家這一輪不能出牌，被跳過。", "跳過後，輪到再下一位繼續。"],
      note: "房主開啟「連出禁止卡」時，可一次打出多張，依張數跳過後面的玩家。",
      demo: { center: "skip_red", lit: [["B", 0], ["T", 2]], ban: [["L", 1]], badge: [["L", 1, "⛔ 被跳過"]], ring: "cw" }
    },
    reverse: {
      name: "迴轉", en: "Reverse", face: "reverse_blue", tag: "功能牌",
      brief: "把出牌方向反過來：順時針變逆時針，逆時針變順時針。",
      steps: ["輪到你時，出一張同顏色、或同樣是「迴轉」的牌。", "出牌方向立刻反轉，輪到「上一位」玩家。", "再出一次迴轉，方向又會轉回來。"],
      note: "房主開啟「連出迴轉卡」時，可一次打出多張，每張各迴轉一次（偶數張等於沒轉）。",
      demo: { center: "reverse_blue", lit: [["B", 0], ["R", 2]], badge: [["R", 1, "↺ 反方向"]], ring: "flip" }
    },
    plus2: {
      name: "+2", en: "Draw Two", face: "plus2_yellow", tag: "功能牌",
      brief: "下一位玩家抽 2 張牌，而且這一輪被跳過。",
      steps: ["輪到你時，出一張同顏色、或同樣是「+2」的牌。", "下一位玩家抽 2 張牌，不能出牌。", "輪到再下一位繼續。"],
      note: "房主開啟「疊加懲罰」時，下一位可以接著出 +2 或 +4 往下疊，接不了的人要抽走全部累積的牌。",
      demo: { center: "plus2_yellow", lit: [["B", 0], ["T", 2]], badge: [["L", 1, "+2"]], fly: [{ to: "L", n: 2, k: 1 }] }
    },
    wild: {
      name: "萬用牌", en: "Wild", face: "wild", tag: "萬用牌",
      brief: "任何時候都能出，並且由你指定接下來要出的顏色。",
      steps: ["輪到你時，可以直接出萬用牌，不用管場上是什麼牌。", "出牌後從紅、黃、藍、綠中選一個顏色。", "下一位玩家必須照你選的顏色（或同符號）出牌。"],
      note: "沒牌可出的時候，手上的萬用牌是最好的救星；但最後一張如果被「禁止功能牌收尾」限制，就不能用它收尾。",
      demo: { center: "wild", lit: [["B", 0], ["L", 2]], wild: true }
    },
    wild_draw4: {
      name: "萬用 +4", en: "Wild Draw Four", face: "wild_draw4", tag: "萬用牌",
      brief: "指定顏色，同時讓下一位玩家抽 4 張牌並跳過。",
      steps: ["輪到你時，可以直接出萬用 +4。", "出牌後選一個顏色。", "下一位玩家抽 4 張牌，不能出牌，由再下一位接著出。"],
      note: "房主開啟「疊加懲罰」時，下一位可以接 +2 或 +4 往下疊。",
      demo: { center: "wild_draw4", lit: [["B", 0], ["T", 2]], badge: [["L", 1, "+4"]], fly: [{ to: "L", n: 4, k: 1 }], wild: true }
    },
    draw_ten: {
      name: "抽十張", en: "Draw Ten", face: "item_draw_ten", tag: "道具卡", item: "draw_ten",
      brief: "指定一位玩家，讓他一次抽 10 張牌。",
      steps: ["道具卡混在牌堆裡，抽到會自動收進「道具」欄，不佔手牌。", "輪到你時，點右上角「道具」，選「抽十張」並指定一位玩家。", "對方立刻抽 10 張；用完道具你還能繼續出牌。"],
      note: "有人 +2 / +4 等你接牌時不能使用（只有鏡面護盾可以）。對方有護盾的話，10 張會被反彈回你身上。",
      demo: { center: "item_draw_ten", lit: [["B", 0]], badge: [["T", 1, "+10"]], fly: [{ to: "T", n: 10, k: 1 }] }
    },
    mirror_shield: {
      name: "鏡面護盾", en: "Mirror Shield", face: "item_mirror_shield", tag: "道具卡", item: "mirror_shield",
      brief: "擋下下一次的懲罰，並反彈給對方。",
      steps: ["輪到你時，點「道具」使用鏡面護盾，你身上會立起護盾。", "下一次有人讓你抽牌（+2、+4、抽十張、疊加懲罰），護盾會擋下來。", "原本要你抽的牌，會反彈給出牌的那個人。"],
      note: "護盾只能擋一次；有累積懲罰等你接牌時，也可以先開護盾再反彈。",
      demo: { center: "item_mirror_shield", lit: [["B", 0]], badge: [["B", 1, "🛡 擋下！"], ["L", 2, "+2 反彈"]], fly: [{ from: "L", to: "B", n: 2, k: 1 }, { from: "B", to: "L", n: 2, k: 2 }], shield: true }
    },
    rotation: {
      name: "輪轉", en: "Rotation", face: "item_rotation", tag: "道具卡", item: "rotation",
      brief: "所有玩家把整副手牌傳給下一位。",
      steps: ["輪到你時，點「道具」使用輪轉。", "每個人的手牌依照目前的出牌方向，傳給下一位玩家（包含你）。", "你拿到的是上一位的手牌，用完還能繼續出牌。"],
      note: "牌少的人可以用它把爛牌丟給別人；也可能換到更多牌，用之前先看看大家的牌數。",
      demo: { center: "item_rotation", lit: [["B", 0]], fly: [{ from: "B", to: "L", n: 3, k: 1 }, { from: "L", to: "T", n: 3, k: 1 }, { from: "T", to: "R", n: 3, k: 1 }, { from: "R", to: "B", n: 3, k: 1 }], ring: "cw" }
    },
    swap_hand: {
      name: "交換手牌", en: "Swap Hand", face: "item_swap_hand", tag: "道具卡", item: "swap_hand",
      brief: "指定一位玩家，和他交換整副手牌。",
      steps: ["輪到你時，點「道具」選「交換手牌」並指定一位玩家。", "你和對方的整副手牌互換。", "快贏的人手牌被換走，就是最大的反擊。"],
      note: "兩個人手牌張數會一起互換，剩 1 張的人可能瞬間變成大富翁。",
      demo: { center: "item_swap_hand", lit: [["B", 0]], badge: [["T", 1, "⇄ 交換"]], fly: [{ from: "B", to: "T", n: 3, k: 1 }, { from: "T", to: "B", n: 3, k: 1 }] }
    }
  };

  function buildStage(key) {
    const g = GUIDE[key];
    const d = g.demo;
    const stage = el("div", "d-stage");
    stage.dataset.demo = key;
    // 桌面與方向環
    stage.appendChild(el("div", "d-table"));
    if (d.ring) {
      const ring = el("div", `d-ring is-${d.ring}`);
      ring.textContent = "↻";
      stage.appendChild(ring);
    }
    // 座位
    Object.keys(SEAT_XY).forEach(id => {
      const [x, y] = SEAT_XY[id];
      const seat = el("div", `d-seat${id === "B" ? " is-me" : ""}`);
      seat.style.left = `${x}px`;
      seat.style.top = `${y}px`;
      const lit = (d.lit || []).find(entry => entry[0] === id);
      const ban = (d.ban || []).find(entry => entry[0] === id);
      const avatar = el("span", "d-avatar", id === "B" ? "你" : SEAT_NAME[id].slice(-1));
      if (lit) { avatar.classList.add("is-lit"); avatar.style.setProperty("--k", lit[1]); }
      seat.appendChild(avatar);
      const cards = el("span", "d-hand");
      for (let i = 0; i < 3; i += 1) cards.appendChild(el("i"));
      if (d.shield && id === "B") { const sh = el("span", "d-shield", "🛡"); seat.appendChild(sh); }
      seat.appendChild(cards);
      seat.appendChild(el("small", "d-name", SEAT_NAME[id]));
      if (ban) { const mark = el("span", "d-ban", "⛔"); mark.style.setProperty("--k", ban[1]); seat.appendChild(mark); }
      stage.appendChild(seat);
    });
    // 中央棄牌
    const center = el("div", "d-center");
    center.appendChild(guideImg(d.center));
    stage.appendChild(center);
    // 萬用牌選色
    if (d.wild) {
      const spin = el("div", "d-wheel");
      stage.appendChild(spin);
      const chosen = el("div", "d-chosen");
      stage.appendChild(chosen);
    }
    // 飛牌
    (d.fly || []).forEach(flight => {
      const from = SEAT_XY[flight.from || "B"];
      const to = SEAT_XY[flight.to];
      const startCenter = !flight.from;   // 沒指定出發點 = 從中央棄牌堆飛出
      const x0 = startCenter ? STAGE.w / 2 : from[0];
      const y0 = startCenter ? STAGE.h / 2 : from[1];
      for (let i = 0; i < flight.n; i += 1) {
        const card = el("i", "d-fly");
        card.style.left = `${x0}px`;
        card.style.top = `${y0}px`;
        card.style.setProperty("--dx", `${to[0] - x0 + ((i % 5) - 2) * 3}px`);
        card.style.setProperty("--dy", `${to[1] - y0 + (Math.floor(i / 5)) * 4}px`);
        card.style.setProperty("--k", flight.k);
        card.style.setProperty("--i", i);
        stage.appendChild(card);
      }
    });
    // 文字徽章
    (d.badge || []).forEach(([id, k, text]) => {
      const [x, y] = BADGE_XY[id];
      const badge = el("span", "d-badge", text);
      badge.style.left = `${x}px`;
      badge.style.top = `${y}px`;
      badge.style.setProperty("--k", k);
      stage.appendChild(badge);
    });
    return stage;
  }

  function renderGuideDetail(key) {
    const g = GUIDE[key];
    const box = el("div", "guide-detail-inner");
    const head = el("div", "guide-detail-head");
    const art = el("div", "guide-art");
    art.appendChild(guideImg(g.face));
    head.appendChild(art);
    const title = el("div", "guide-title");
    title.appendChild(el("span", "guide-tag", g.tag));
    title.appendChild(el("h3", "", g.name));
    title.appendChild(el("small", "", g.en));
    head.appendChild(title);
    box.appendChild(head);
    box.appendChild(el("p", "guide-brief", g.brief));
    const stageWrap = el("div", "d-wrap");
    stageWrap.appendChild(buildStage(key));
    const replay = el("button", "d-replay", "↻ 重播");
    replay.type = "button";
    replay.dataset.guideReplay = "";
    stageWrap.appendChild(replay);
    box.appendChild(stageWrap);
    const steps = el("ol", "guide-steps");
    g.steps.forEach(text => steps.appendChild(el("li", "", text)));
    box.appendChild(steps);
    const note = el("p", "guide-note");
    note.appendChild(el("b", "", "💡 小提醒　"));
    note.appendChild(document.createTextNode(g.note));
    box.appendChild(note);
    if (g.item) {
      const on = Boolean(state.room.opts && state.room.opts[ITEM_OPT[g.item]]);
      box.appendChild(el("p", `guide-room-flag${on ? " is-on" : ""}`, on ? "✔ 本房已開啟這張道具卡" : "— 本房沒有開啟這張道具卡（房主可在設定開啟）"));
    }
    return box;
  }

  function pickGuide(key, replay) {
    if (!GUIDE[key]) return;
    ui.guideKey = key;
    const detail = screen.querySelector("[data-guide-detail]");
    if (!detail) return;
    screen.querySelectorAll("[data-guide-pick]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.guidePick === key)));
    detail.textContent = "";
    detail.appendChild(renderGuideDetail(key));
    if (!replay) detail.scrollTop = 0;
  }

  function openGuide(startKey) {
    const key = GUIDE[startKey] ? startKey : (ui.guideKey && GUIDE[ui.guideKey] ? ui.guideKey : "skip");
    const wrap = el("div", "guide-wrap");
    const list = el("div", "guide-list");
    GUIDE_GROUPS.forEach(group => {
      list.appendChild(el("p", "setting-group", group.title));
      const grid = el("div", "guide-grid");
      group.keys.forEach(k => {
        const g = GUIDE[k];
        const button = el("button", "guide-card");
        button.type = "button";
        button.dataset.guidePick = k;
        button.setAttribute("aria-pressed", "false");
        button.appendChild(guideImg(g.face));
        button.appendChild(el("span", "guide-card-name", g.name));
        grid.appendChild(button);
      });
      list.appendChild(grid);
    });
    const detail = el("div", "guide-detail");
    detail.dataset.guideDetail = "";
    wrap.appendChild(list);
    wrap.appendChild(detail);
    const actions = el("div", "ov-actions");
    actions.appendChild(overlayButton("關閉", "is-ghost", { ovClose: "" }));
    showOverlay([overlayHead("GUIDE", "UNO 牌圖鑑", "點一張功能牌，看動畫示範與使用說明。"), wrap, actions], { label: "UNO 牌圖鑑", className: "is-guide" });
    pickGuide(key);
  }

  // 5. 房主移交提示
  function openHostNotice(kind, name) {
    const crown = el("div", "host-crown", "♛");
    const actions = el("div", "ov-actions");
    actions.appendChild(overlayButton("知道了", "is-primary", { ovClose: "", autofocus: "" }));
    const head = kind === "you"
      ? overlayHead("HOST", "你成為新房主了", `${name ? `「${name}」` : "原房主"}把房主移交給你。現在由你決定什麼時候開始遊戲。`)
      : overlayHead("HOST", "房主已移交", `你已把房主移交給「${name}」，之後由他決定開始遊戲。`);
    const buttons = actions.querySelector("button");
    buttons.setAttribute("data-autofocus", "");
    showOverlay([crown, head, actions], { label: "房主移交", className: "is-compact is-center" });
  }
  // 6. 回合／遊戲結算（資料來自 state.results）
  function openResults(results) {
    const isGame = results.kind === "game";
    const rows = results.rows;
    const winnerIsMe = results.winnerId === state.meId;
    const label = id => (id === state.meId ? `${nameOf(id)}（你）` : nameOf(id));
    const children = [];
    const title = isGame
      ? (winnerIsMe ? "你贏得了這場遊戲！" : `${nameOf(results.winnerId)} 贏得了這場遊戲`)
      : `${displayName(results.winnerId)} 先出完牌了！`;
    children.push(overlayHead(isGame ? "GAME OVER" : `ROUND ${results.round}`, isGame ? "遊戲結束" : "本回合結束", title));

    if (isGame) {
      const podium = el("div", "podium");
      [[rows[1], 2], [rows[0], 1], [rows[2], 3]].forEach(([row, place]) => {
        if (!row) return;
        const slot = el("div", `podium-slot place-${place}`);
        if (place === 1) slot.appendChild(el("span", "podium-crown", "♛"));
        slot.appendChild(avatarFor(nameOf(row.playerId), colorIndexOf(row.playerId), "is-big"));
        slot.appendChild(el("div", "podium-name", label(row.playerId)));
        slot.appendChild(el("div", "podium-step", String(place)));
        podium.appendChild(slot);
      });
      children.push(podium);
    }

    const table = el("div", "rank-table");
    const header = el("div", "rank-row is-head");
    ["名次", "玩家", isGame ? "回合勝場" : "剩牌", isGame ? "總分" : "本回合 / 總分"].forEach(text => header.appendChild(el("span", "", text)));
    table.appendChild(header);
    rows.forEach(row => {
      const line = el("div", "rank-row");
      if (row.playerId === state.meId) line.classList.add("is-me");
      line.appendChild(el("span", "rank-pos", String(row.rank)));
      const who = el("span", "rank-who");
      who.appendChild(avatarFor(nameOf(row.playerId), colorIndexOf(row.playerId)));
      who.appendChild(el("b", "", label(row.playerId)));
      line.appendChild(who);
      if (isGame) {
        line.appendChild(el("span", "", `${row.wins} 勝`));
        line.appendChild(el("span", "rank-score", String(row.totalScore)));
      } else {
        line.appendChild(el("span", "", row.cardsLeft ? `${row.cardsLeft} 張` : "出完"));
        line.appendChild(el("span", "rank-score", `${row.roundScore ? `+${row.roundScore}` : "0"} / ${row.totalScore}`));
      }
      table.appendChild(line);
    });
    children.push(table);

    const actions = el("div", "ov-actions is-stack");
    if (isGame) {
      const again = overlayButton(isHost() ? "再來一局" : "等待房主再來一局…", "is-primary", { resultAgain: "" });
      again.disabled = !isHost();
      actions.appendChild(again);
    } else {
      actions.appendChild(overlayButton("下一回合", "is-primary", { resultNext: "" }));
    }
    actions.appendChild(overlayButton("回大廳", "is-ghost", { resultLobby: "" }));
    children.push(actions);

    showOverlay(children, { dismissible: false, label: isGame ? "遊戲結算" : "回合結算", className: "is-wide is-results" });
    if (!isGame) sound.roundEnd(); else if (winnerIsMe) sound.win(); else sound.lose();
    if (winnerIsMe) fx.confetti(isGame ? 110 : 60);
  }

  // ---------- 鍵盤控制 ----------
  // 用 event.code 判斷字母鍵，注音／中文輸入法開著也能操作
  const KEY_HELP = [
    ["← →", "移動選牌"], ["↑ / Enter / 空白鍵", "打出選中的牌"], ["↓", "取消選牌"],
    ["D", "抽牌"], ["U", "喊 UNO"], ["C", "抓 UNO"], ["R", "駁回出牌"], ["B", "收回（被駁回時）"],
    ["S", "整理手牌"], ["T", "聊天室"], ["I", "道具"], ["V", "切換視角"], ["P", "暫停／繼續（房主）"],
    ["Enter", "開始遊戲／準備（等待室）"], ["1～4", "選顏色、選張數"], ["H", "顯示這份說明"], ["Esc", "關閉視窗／離開房間"]
  ];
  function openKeyHelp() {
    const list = el("div", "key-help");
    KEY_HELP.forEach(([key, text]) => {
      list.appendChild(el("kbd", "", key));
      list.appendChild(el("span", "", text));
    });
    const actions = el("div", "ov-actions");
    actions.appendChild(overlayButton("知道了", "is-primary", { ovClose: "" }));
    showOverlay([overlayHead("KEYS", "鍵盤操作"), list, actions], { label: "鍵盤操作", className: "is-compact" });
  }

  const press = selector => {
    const node = screen.querySelector(selector);
    if (node && !node.hidden && !node.disabled) node.click();
  };
  const dropFocus = () => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); };

  function paintCursor() {
    screen.querySelectorAll(".hand-card").forEach(node => {
      node.classList.toggle("is-cursor", node.dataset.cardId === ui.cursorId);
      node.classList.toggle("is-selected", node.dataset.cardId === ui.selectedId);
    });
  }
  function moveCursor(step) {
    const ids = ui.handOrder.filter(id => state.hand.some(card => card.id === id));
    if (!ids.length) return;
    const from = ids.indexOf(ui.cursorId || ui.selectedId);
    ui.cursorId = from < 0 ? ids[step > 0 ? 0 : ids.length - 1] : ids[(from + step + ids.length) % ids.length];
    const card = state.hand.find(entry => entry.id === ui.cursorId);
    ui.selectedId = card.playable ? card.id : null;
    dropFocus();
    paintCursor();
    renderControls();
    const button = handButton(card.id);
    if (button) button.scrollIntoView({ block: "nearest", inline: "nearest" });
    showNotice(cardLabel(card.face));
    sound.tap();
  }
  function playCursor() {
    const card = state.hand.find(entry => entry.id === (ui.cursorId || ui.selectedId));
    if (!card) return;
    if (!isMyTurn()) { sound.error(); showNotice("還沒輪到你"); return; }
    if (!card.playable) { sound.error(); showNotice("這張牌現在不能出"); return; }
    playCard(card.id);
  }

  // 彈窗／整理選單內：方向鍵移動焦點、數字鍵直接選
  function navigateButtons(event, box) {
    const buttons = Array.from(box.querySelectorAll("button:not(:disabled):not(.ov-close)"));
    if (!buttons.length) return;
    const arrows = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
    const digit = /^(Digit|Numpad)[1-9]$/.test(event.code) ? Number(event.code.slice(-1)) : 0;
    if (arrows[event.key]) {
      event.preventDefault();
      const from = buttons.indexOf(document.activeElement);
      buttons[from < 0 ? 0 : (from + arrows[event.key] + buttons.length) % buttons.length].focus();
    } else if (digit) {
      const colors = buttons.filter(node => node.dataset.pickColor);
      const count = buttons.find(node => node.dataset.playCount === String(digit));
      const target = colors.length ? colors[digit - 1] : count || (box.matches("[data-sort-pop]") ? buttons[digit - 1] : null);
      if (target) { event.preventDefault(); target.click(); }
    }
  }

  function handleKeydown(event) {
    if (!screen || screen.hidden || !state || !ui) return;
    if (!MiniHub.kbdOn()) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;   // 不搶瀏覽器快捷鍵
    const target = event.target;
    const typing = target.matches && target.matches("input, textarea");
    const confirmKey = event.key === "Enter" || event.key === " ";
    const backdrop = screen.querySelector("[data-ov]");
    const sortPop = screen.querySelector("[data-sort-pop]");

    if (event.key === "Escape") {
      if (!backdrop.hidden) { if (overlayDismissible) closeOverlay(); }
      else if (ui.pendingWildId) hideColorBar();
      else if (!sortPop.hidden) closeSortPop();
      else if (!screen.querySelector("[data-chat-pop]").hidden) closeChat();
      else if (!event.repeat) dispatch({ type: UI.REQUEST_LEAVE });
      return;
    }
    if (typing) return;
    if (!backdrop.hidden) {
      if (event.key === "Tab") {
        const focusable = Array.from(backdrop.querySelectorAll("button:not(:disabled)"));
        if (!focusable.length) { event.preventDefault(); return; }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      } else navigateButtons(event, backdrop);
      return;
    }
    if (!sortPop.hidden) { navigateButtons(event, sortPop); return; }

    // 用 Tab 停在某個按鈕上時，Enter／空白鍵交給那個按鈕
    const focused = target.closest && target.closest("button, [role=\"button\"]");
    if (confirmKey && focused && focused.matches(":focus-visible")) {
      if (focused.matches("[data-draw-pile], [data-room-discard], .seat[data-seat-index]")) { event.preventDefault(); focused.click(); }
      return;
    }

    const playing = isPlaying() && !isSpectator();
    if (playing && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      moveCursor(event.key === "ArrowLeft" ? -1 : 1);
      return;
    }
    if (playing && event.key === "ArrowDown") {
      event.preventDefault();
      ui.cursorId = ui.selectedId = null;
      paintCursor();
      renderControls();
      return;
    }
    if (event.repeat) return;
    if (playing && (confirmKey || event.key === "ArrowUp")) { event.preventDefault(); playCursor(); return; }
    if (!inGame() && confirmKey) { event.preventDefault(); press("[data-room-start]"); return; }

    const keys = {
      KeyD: () => press("[data-draw-pile]"),
      KeyU: () => press('[data-game-action="uno"]'),
      KeyC: () => press('[data-judge-action="catch"]'),
      KeyR: () => press('[data-judge-action="reject"]'),
      KeyB: () => press('[data-judge-action="retract"]'),
      KeyS: () => { press('[data-game-action="sort"]'); const first = sortPop.querySelector("button"); if (!sortPop.hidden && first) first.focus(); },
      KeyT: () => { press('[data-tool="chat"]'); const input = screen.querySelector("[data-chat-input]"); if (!screen.querySelector("[data-chat-pop]").hidden) input.focus(); },
      KeyI: () => { if (inGame()) press('[data-tool="items"]'); },
      KeyV: () => toggleView(),
      KeyP: () => press('[data-tool="pause"]'),
      KeyH: () => openKeyHelp()
    };
    const run = keys[event.code];
    if (!run) return;
    event.preventDefault();   // 避免按下的字母被打進剛開啟的聊天輸入框
    if (playing || !["KeyD", "KeyU", "KeyC", "KeyR", "KeyB", "KeyS"].includes(event.code)) run();
  }

  // ================================
  // 進入／離開房間
  // ================================
  // 進房後在閒置時間預載所有牌面，第一次抽牌／出牌時才不會閃一下空白
  let preloaded = null;
  function preloadCards() {
    if (preloaded) return;
    preloaded = [];
    const faces = ["card_back", "wild", "wild_draw4", ...P.ITEM_KEYS.map(key => `item_${key}`)];
    P.COLORS.forEach(color => {
      for (let n = 0; n <= 9; n += 1) faces.push(`num${n}_${color}`);
      ["skip", "reverse", "plus2"].forEach(kind => faces.push(`${kind}_${color}`));
    });
    const load = () => faces.forEach(face => { const img = new Image(); img.src = `assets/${face}.svg`; preloaded.push(img); });
    if (window.requestIdleCallback) window.requestIdleCallback(load, { timeout: 3000 }); else window.setTimeout(load, 600);
  }

  function enter(room, options = {}) {
    preloadCards();
    if (!screen) {
      screen = buildScreen();
      document.body.appendChild(screen);
      screen.addEventListener("click", handleClick);
      screen.addEventListener("pointerdown", () => { if (ui && ui.cursorId) { ui.cursorId = null; paintCursor(); } });
      screen.addEventListener("keydown", event => {
        if (event.key === "Enter" && event.target.matches && event.target.matches("[data-chat-input]")) { event.preventDefault(); submitChat(); }
      });
      window.addEventListener("resize", layoutHand);
      if (typeof compactHandQuery.addEventListener === "function") {
        compactHandQuery.addEventListener("change", () => { if (state && ui) { setMenu(false); renderControls(); renderHand(); } });
      }
      bindHandDrag();
    }

    handDrag = null;
    ui = createUiState();
    onLeave = options.onLeave;
    // 伺服器連線物件（net-server.js 的 UnoNet.connect 建立）
    transport = options.transport;
    unsubscribe = transport.subscribe(receive);
    inbox = Promise.resolve();

    screen.hidden = false;
    render(transport.getState());
    document.addEventListener("keydown", handleKeydown);
    document.body.classList.add("is-in-room");
    window.scrollTo(0, 0);
    const leaveButton = screen.querySelector("[data-room-leave]");
    if (leaveButton) leaveButton.focus({ preventScroll: true });
  }

  function leave() {
    if (!screen || screen.hidden) return;
    const callback = onLeave;
    Object.values(ui.bubbles).forEach(bubble => window.clearTimeout(bubble.timer));
    window.clearTimeout(tipTimer);
    hideChatToast();
    window.clearTimeout(restartTimer.warn);
    (restartTimer.ticks || []).forEach(id => window.clearTimeout(id));
    window.clearTimeout(announceMyTurn.timer);
    fx.clear();
    setMenu(false);
    if (unsubscribe) unsubscribe();
    if (transport) transport.close();
    screen.querySelectorAll(".fly-card").forEach(node => node.remove());
    screen.classList.remove("is-animating");
    screen.querySelector("[data-turn-banner]").hidden = true;
    screen.querySelector("[data-item-tip]").hidden = true;
    closeOverlay();
    closeChat();
    document.removeEventListener("keydown", handleKeydown);
    screen.hidden = true;
    document.body.classList.remove("is-in-room");
    state = null;
    ui = null;
    transport = null;
    unsubscribe = null;
    onLeave = null;
    sound.close();
    if (typeof callback === "function") callback();
  }

  window.UnoRoom = { enter, leave, dispatch, render };
})();
