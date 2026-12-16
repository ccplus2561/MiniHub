(() => {
  "use strict";

  // 設定常數
  const GAME_ID = "agar-arena";
  // MiniHub 共用 SDK（單獨開啟本專案時不存在）
  const MH = window.MiniHub || null;
  const SKIN_PRICE = 1; // M 點
  const STORAGE_PREFIX = "agarArena:v1:";
  const CONFIG = Object.freeze({
    // 世界尺度採用較小的單機練習場；質量與核心規則則對齊 Agar.io FFA。
    worldWidth: 4200,
    worldHeight: 3600,
    startMass: 36,
    radiusScale: 3,
    foodRadius: 3.6,
    foodMass: 1,
    foodCount: 900,
    maxFoodCount: 1100,
    botCount: 14,
    winMass: 4500,
    maxPlayerPieces: 16,
    splitMinMass: 36,
    mergeBaseMs: 30000,
    mergeRadiusStepMs: 2000,
    eatRatio: 1.25,
    launchMs: 450,
    speedExponent: -0.14,
    speedMinFactor: 0.35,
    speedMaxFactor: 1.5,
    ejectMinMass: 32,
    ejectCost: 12,
    ejectMass: 16,
    ejectSpeed: 340,
    splitLaunchSpeed: 850,
    splitPauseMs: 0,
    spawnProtectionMs: 1800,
    steerResponse: 16,
    playerSpeed: 280,
    botSpeed: 280,
    botRespawnMs: 3000,
    botVisionBase: 620,
    botChaseMinMs: 4500,
    botChaseMaxMs: 8500,
    botGiveUpMs: 2400,
    botChaseCooldownMin: 9000,
    botChaseCooldownMax: 16000,
    botMaxHuntersPerTarget: 2,
    botMaxHuntersOnPlayer: 2,
    botSplitMinMass: 120,
    botMaxPiecesPerTeam: 16,
    botEjectMinMass: 36,
    virusCount: 12,
    maxVirusCount: 20,
    virusMass: 100,
    virusPopMass: 125,
    virusMinFragments: 8,
    virusMassPerFragment: 300,
    virusFeedCount: 7,
    virusShotSpeed: 340,
    ejectIntervalMs: 80,
    massDecayStart: 500,
    massDecayRate: 0.0021,
    massDecayHighStart: 25000,
    massDecayHighRate: 0.0084,
    gridSize: 80,
    leaderboardRows: 6,
    palette: ["#55dfb1", "#56a9ff", "#b38aff", "#ff7a9e", "#ffc66e", "#8dd7e8"],
    botNames: ["Mochi", "Byte", "Nova", "Orbit", "Mango", "Bubble", "Pixel", "Comet", "Kiwi", "Echo", "Zap", "Lumi", "Rex", "Pika"],
    botMasses: [200, 280, 360, 480, 600, 720, 840, 960, 1100, 1250, 320, 520, 780, 1000]
  });

  const SKIN_CATEGORIES = {
    solid: [
      { id: "solid-mint", name: "薄荷綠", style: "solid", pattern: "solid", palette: ["#55dfb1", "#7cf0c9", "#2eb88a", "#d8fff1"] },
      { id: "solid-sky", name: "晴空藍", style: "solid", pattern: "solid", palette: ["#56a9ff", "#87c4ff", "#2e7fd8", "#dceeff"] },
      { id: "solid-violet", name: "幻夢紫", style: "solid", pattern: "solid", palette: ["#b38aff", "#cbb0ff", "#885cd6", "#efe5ff"] },
      { id: "solid-rose", name: "珊瑚粉", style: "solid", pattern: "solid", palette: ["#ff7a9e", "#ffa3bc", "#d65277", "#ffe3eb"] },
      { id: "solid-amber", name: "琥珀金", style: "solid", pattern: "solid", palette: ["#ffc66e", "#ffd99c", "#d69a3e", "#fff2db"] },
      { id: "solid-cyan", name: "冰晶青", style: "solid", pattern: "solid", palette: ["#64d8e8", "#96e7f2", "#35a7b8", "#e0faff"] },
      { id: "solid-emerald", name: "森翠綠", style: "solid", pattern: "solid", palette: ["#48c774", "#7be09e", "#2b9952", "#dcfce7"] },
      { id: "solid-crimson", name: "赤霞紅", style: "solid", pattern: "solid", palette: ["#f26464", "#ff9494", "#c43b3b", "#ffe3e3"] },
      { id: "solid-indigo", name: "深海靛", style: "solid", pattern: "solid", palette: ["#5b7cfa", "#8ca4ff", "#3956cc", "#e3e9ff"] },
      { id: "solid-pearl", name: "月光白", style: "solid", pattern: "solid", palette: ["#dce8ee", "#f2f8fb", "#9fb6c2", "#ffffff"] }
    ],
    marble: [
      { id: "opal", name: "虹彩蛋白石", style: "marble", pattern: "opal", palette: ["#55d9cc", "#7e8cff", "#ed86c8", "#fff0b0"] },
      { id: "bubble", name: "幻彩氣泡", style: "marble", pattern: "bubbles", palette: ["#38b8d4", "#7fe8d1", "#8c9cff", "#f6b7df"] },
      { id: "tiger", name: "赤焰虎紋", style: "marble", pattern: "stripes", palette: ["#f28a42", "#f8d477", "#51374a", "#fff0c2"] },
      { id: "leopard", name: "金斑豹紋", style: "marble", pattern: "rosettes", palette: ["#d6a34d", "#f1d18b", "#6d493b", "#f8e7bd"] },
      { id: "panda", name: "熊貓墨斑", style: "marble", pattern: "patches", palette: ["#e8eef2", "#303c50", "#83c7bd", "#ffffff"] },
      { id: "tide", name: "深海潮汐", style: "marble", pattern: "tide", palette: ["#176b93", "#35b5c4", "#8ce0d3", "#b0c5ff"] },
      { id: "galaxy", name: "星雲漩渦", style: "marble", pattern: "nebula", palette: ["#5146a9", "#a45fd0", "#39a9d1", "#f3a8d8"] },
      { id: "orbit", name: "行星軌道", style: "marble", pattern: "orbit", palette: ["#284b90", "#5db9d7", "#e9a86b", "#d7e6ff"] },
      { id: "circuit", name: "量子電路", style: "marble", pattern: "circuit", palette: ["#167f91", "#3ad8c7", "#7da8ff", "#dcfaff"] },
      { id: "honeycomb", name: "蜂巢裝甲", style: "marble", pattern: "hex", palette: ["#d28a35", "#f3c55f", "#8d6339", "#ffedb0"] }
    ]
  };

  const DIFFICULTIES = {
    easy: { name: "簡單", botCount: 10, reactionMin: 470, reactionMax: 700, aggression: 0.72, caution: 0.9, chaseRange: 0.78, threatRange: 0.9, massScale: 0.82, splitMassScale: 1.28, splitCooldown: 12500, splitDistance: 0.82, ejectChance: 0.72 },
    normal: { name: "普通", botCount: 14, reactionMin: 180, reactionMax: 360, aggression: 1, caution: 1, chaseRange: 1, threatRange: 1, massScale: 1, splitMassScale: 1, splitCooldown: 9000, splitDistance: 1, ejectChance: 1 },
    advanced: { name: "進階", botCount: 18, reactionMin: 95, reactionMax: 175, aggression: 1.28, caution: 1.18, chaseRange: 1.24, threatRange: 1.17, massScale: 1.08, splitMassScale: 0.86, splitCooldown: 6800, splitDistance: 1.12, ejectChance: 1.3 }
  };

  const DEFAULT_SKIN_ID = "solid-mint";
  const ALL_SKINS = Object.values(SKIN_CATEGORIES).flat();
  const SKIN_BY_ID = new Map(ALL_SKINS.map(skin => [skin.id, skin]));
  const getSkinById = skinId => SKIN_BY_ID.get(skinId) || SKIN_BY_ID.get(DEFAULT_SKIN_ID);
  let botPieceSequence = 1;

  const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

  // DOM
  const $ = id => document.getElementById(id);
  const dom = {
    lobby: $("lobby"),
    gameScreen: $("gameScreen"),
    canvas: $("gameCanvas"),
    lobbyCanvas: $("lobbyCanvas"),
    playButton: $("playButton"),
    playButtonLabel: $("playButtonLabel"),
    mpLoginNote: $("mpLoginNote"),
    skinPickerButton: $("skinPickerButton"),
    selectedSkinIcon: $("selectedSkinIcon"),
    selectedSkinName: $("selectedSkinName"),
    skinModal: $("skinModal"),
    closeSkinModal: $("closeSkinModal"),
    modalSelectedSkinIcon: $("modalSelectedSkinIcon"),
    modalSelectedSkinName: $("modalSelectedSkinName"),
    skinCatalog: $("skinCatalog"),
    skinCategoryTabs: [...document.querySelectorAll("[data-skin-category], [data-skin-tab]")],
    modeOptions: [...document.querySelectorAll(".mode-option")],
    difficultyGroup: $("difficultyGroup"),
    difficultyDescription: $("difficultyDescription"),
    difficultyOptions: [...document.querySelectorAll(".difficulty-option")],
    gameModeValue: $("gameModeValue"),
    exitButton: $("exitButton"),
    pauseButton: $("pauseButton"),
    resumeButton: $("resumeButton"),
    pauseExitButton: $("pauseExitButton"),
    restartButton: $("restartButton"),
    resultExitButton: $("resultExitButton"),
    pauseOverlay: $("pauseOverlay"),
    resultOverlay: $("resultOverlay"),
    massValue: $("massValue"),
    timeValue: $("timeValue"),
    leaderboardList: $("leaderboardList"),
    splitButton: $("splitButton"),
    ejectButton: $("ejectButton"),
    finalScore: $("finalScore"),
    resultTitle: $("resultTitle"),
    resultEyebrow: $("resultEyebrow"),
    resultLabel: $("resultLabel"),
    goalValue: $("goalValue"),
    bestMessage: $("bestMessage"),
    toast: $("toast"),
    mBalance: $("mBalance"),
    buyOverlay: $("buyOverlay"),
    buyDesc: $("buyDesc"),
    buyOk: $("buyOk"),
    buyCancel: $("buyCancel")
  };
  const gameCtx = dom.canvas.getContext("2d", { alpha: false });
  const lobbyCtx = dom.lobbyCanvas.getContext("2d", { alpha: false });
  let ctx = gameCtx;
  const sound = new Proxy({}, {
    get: (_, method) => (...args) => {
      try {
        const audio = window.GameAudio;
        if (audio && typeof audio[method] === "function") {
          audio[method](...args);
        }
      } catch (error) {
        // 音效失敗不可影響遊戲流程。
      }
    }
  });

  // 狀態
  const state = {
    playerName: "Player",
    playerColor: CONFIG.palette[0],
    playerSkin: DEFAULT_SKIN_ID,
    skinCategoryFilter: "all",
    gameMode: "practice",
    difficulty: "normal",
    bestScore: 0,
    playerPieces: [],
    bots: [],
    foods: [],
    ejectedMass: [],
    viruses: [],
    botRespawns: [],
    camera: { x: CONFIG.worldWidth / 2, y: CONFIG.worldHeight / 2 },
    zoom: 1,
    pointer: { sx: 0, sy: 0, x: CONFIG.worldWidth / 2, y: CONFIG.worldHeight / 2, active: false },
    won: false,
    keys: new Set(),
    ejectHeld: false,
    lastEjectAt: 0,
    gameActive: false,
    paused: false,
    ended: false,
    firstPlaceNotified: false,
    runStartAt: 0,
    runBestMass: CONFIG.startMass,
    lastFrameAt: 0,
    lastHudAt: 0,
    leaderboardAt: 0,
    canvasWidth: 0,
    canvasHeight: 0,
    pixelRatio: 1,
    toastTimer: 0
  };

  // 本機儲存
  const storageKeys = {
    profile: `${STORAGE_PREFIX}profile`,
    best: `${STORAGE_PREFIX}best`
  };

  function readStorage(key, fallback) {
    try {
      const value = MH ? MH.local.get(key) : window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      if (MH) MH.local.set(key, value);
      else window.localStorage.setItem(key, value);
      return true;
    } catch (error) {
      return false;
    }
  }

  function loadLocalData() {
    try {
      const profileText = readStorage(storageKeys.profile, "");
      if (profileText) {
        const profile = JSON.parse(profileText);
        if (profile && SKIN_BY_ID.has(profile.skin)) {
          wantedSkin = profile.skin;
        }
        if (profile && DIFFICULTIES[profile.difficulty]) {
          state.difficulty = profile.difficulty;
        }
      }
    } catch (error) {
      // 存檔損毀時沿用預設值
    }

    if (!SKIN_BY_ID.has(state.playerSkin)) state.playerSkin = DEFAULT_SKIN_ID;
    const storedBest = Number(readStorage(storageKeys.best, "0"));
    state.playerColor = getSkinById(state.playerSkin).palette[0];
    state.bestScore = Number.isFinite(storedBest) ? Math.max(0, storedBest) : 0;
    updateModeSelection();
    renderSkinCatalog();
    updateSkinPickerButton();
  }

  function saveProfile() {
    const profile = {
      color: getSkinById(state.playerSkin).palette[0],
      skin: wantedSkin,
      difficulty: state.difficulty
    };
    writeStorage(storageKeys.profile, JSON.stringify(profile));
  }

  function saveBestScore(score) {
    if (score <= state.bestScore) return false;
    state.bestScore = score;
    // 已登入的成績走雲端排行榜，不寫入本機訪客紀錄
    if (!MH || !MH.player().loggedIn) writeStorage(storageKeys.best, String(score));
    return true;
  }

  // ── MiniHub 整合 ──────────────────────────────
  const cloud = MH ? MH.cloud(GAME_ID) : null;
  const unlocked = new Set();
  let wantedSkin = DEFAULT_SKIN_ID; // 玩家上次選的樣式（解鎖資料載入後套用）
  let board = null;
  let accountUid = null;
  let redeeming = false;
  let starting = false;

  const hubSfxAllowed = () => !MH || MH.sfxOn();
  const currentUid = () => (MH ? MH.player().uid : "");
  const mBalance = () => (MH ? Number(MH.mPoints.balance()) || 0 : 0);
  const formatM = value => String(Math.round(value * 100) / 100);
  const isSkinUnlocked = id => id === DEFAULT_SKIN_ID || unlocked.has(id);

  function applySkin(skinId) {
    const skin = getSkinById(skinId);
    state.playerSkin = skin.id;
    state.playerColor = skin.palette[0];
    // 玩家每一個分裂細胞會立即同步新造型與多色配色。
    state.playerPieces.forEach(piece => {
      piece.skin = skin.id;
      piece.color = skin.palette[0];
    });
    updateSkinPickerButton();
  }

  // 讀取雲端已兌換清單並合併；回傳 false 代表讀取失敗
  async function loadUnlocks(uid) {
    const result = await cloud.load();
    if (uid !== currentUid() || !result.ok) return false;
    const skins = result.data && Array.isArray(result.data.skins) ? result.data.skins : [];
    skins.forEach(id => { if (SKIN_BY_ID.has(id)) unlocked.add(id); });
    applySkin(isSkinUnlocked(wantedSkin) ? wantedSkin : DEFAULT_SKIN_ID);
    return true;
  }

  // 名稱：已登入用 MiniHub 名稱；未登入隨機產生（同一次開啟內固定）
  const GUEST_WORDS = ["泡泡", "果凍", "星塵", "麻糬", "湯圓", "彗星", "水母", "布丁", "閃電", "棉花糖"];
  const guestName = `${GUEST_WORDS[Math.floor(Math.random() * GUEST_WORDS.length)]}${Math.floor(1000 + Math.random() * 9000)}`;

  function getPlayerName() {
    const player = MH ? MH.player() : null;
    const name = player && player.loggedIn ? String(player.name || player.displayName || "") : "";
    return Array.from(name.trim().replace(/[<>]/g, "")).slice(0, 16).join("") || guestName;
  }

  function updateBalance() {
    dom.mBalance.textContent = currentUid() ? `M 點 ${formatM(mBalance())}` : "登入後可兌換";
  }

  function syncAccount() {
    updateSoundControls();
    updateBalance();
    updateModeSelection();
    state.playerName = getPlayerName();
    const uid = currentUid();
    if (uid === accountUid) return;
    accountUid = uid;
    unlocked.clear();
    closeBuyDialog(false);
    updateSkinSelection();
    applySkin(DEFAULT_SKIN_ID);
    state.bestScore = Math.max(0, Number(readStorage(storageKeys.best, "0")) || 0);
    if (uid) loadUnlocks(uid);
  }

  function initializeHub() {
    if (!MH) return;
    MH.onPause(pause);
    MH.onChange(syncAccount);
    board = MH.board(GAME_ID, {
      onUpdate: st => { if (st.logged) state.bestScore = st.best; }
    });
    syncAccount();
  }

  function submitHubScore(score) {
    if (board) board.submit(score);
  }

  function requestStart() {
    // 多人場：登入後進入多人大廳（介面在 mp-ui.js）；不走單機的開始流程
    if (state.gameMode === "multiplayer") {
      if (window.AgarMP) window.AgarMP.open();
      return;
    }
    if (!MH) return startGame();
    if (starting) return;
    starting = true;
    MH.requestNext().then(ok => { if (ok) startGame(); }).finally(() => { starting = false; });
  }

  // ── 樣式兌換（使用 MiniHub 帳號的 M 點）──────────
  function hubNotice(message, type = "info") {
    if (typeof window.MiniHubNotice === "function") window.MiniHubNotice(message, { type });
    else showToast(message);
  }

  let buyResolve = null;

  function closeBuyDialog(confirmed) {
    if (!buyResolve) return;
    const resolve = buyResolve;
    buyResolve = null;
    dom.buyOverlay.hidden = true;
    resolve(confirmed);
  }

  function confirmPurchase(name) {
    const balance = mBalance();
    dom.buyDesc.textContent = `要用 ${SKIN_PRICE} M 點兌換「${name}」嗎？目前餘額 ${formatM(balance)} M 點，兌換後剩 ${formatM(balance - SKIN_PRICE)} M 點。`;
    dom.buyOverlay.hidden = false;
    dom.buyCancel.focus();
    return new Promise(resolve => { buyResolve = resolve; });
  }

  // M 點扣除後確認雲端真的存到，失敗就重試
  async function persistUnlocks(uid) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (uid !== currentUid()) return false;
      cloud.save({ skins: [...unlocked] });
      await cloud.flush();
      const result = await cloud.load();
      const saved = result.ok && result.data && result.data.skins;
      if (Array.isArray(saved) && [...unlocked].every(id => saved.includes(id))) return true;
      await new Promise(resolve => window.setTimeout(resolve, 800 * (attempt + 1)));
    }
    return false;
  }

  async function redeemSkin(skin) {
    if (redeeming) return;
    const uid = currentUid();
    if (!uid) return hubNotice("登入 MiniHub 後，才能用 M 點兌換。");
    redeeming = true;
    try {
      // 扣點前先讀最新清單：避免覆蓋存檔或在其他裝置兌換過又扣一次
      if (!(await loadUnlocks(uid))) return hubNotice("雲端存檔讀取失敗，請稍後再試。", "error");
      if (unlocked.has(skin.id)) return selectSkin(skin.id);
      if (mBalance() + 1e-9 < SKIN_PRICE) {
        return hubNotice(`M 點不足：兌換「${skin.name}」需要 ${SKIN_PRICE} M 點，目前只有 ${formatM(mBalance())} M 點。`, "warn");
      }
      if (!(await confirmPurchase(skin.name)) || uid !== currentUid()) return;
      const result = await MH.mPoints.spend(SKIN_PRICE);
      if (!result.ok) return hubNotice(result.code === "not-enough-m" ? "M 點不足，無法兌換。" : "兌換失敗，請稍後再試。", "error");
      if (uid !== currentUid()) return;
      unlocked.add(skin.id);
      updateBalance();
      selectSkin(skin.id);
      hubNotice(`已兌換「${skin.name}」！剩餘 ${formatM(mBalance())} M 點。`, "success");
      if (!(await persistUnlocks(uid)) && uid === currentUid()) {
        hubNotice("已扣除 M 點，但雲端存檔暫時失敗，請保持連線並先不要離開。", "warn");
      }
    } catch (error) {
      hubNotice("兌換失敗，請稍後再試。", "error");
    } finally {
      redeeming = false;
    }
  }

  // HUD
  // 音效開關與音量由 MiniHub 頂端列 / 設定控制
  function updateSoundControls() {
    sound.setEnabled(hubSfxAllowed());
  }

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add("is-visible");
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      dom.toast.classList.remove("is-visible");
    }, 1900);
  }

  function getTotalMass() {
    return state.playerPieces.reduce((total, piece) => total + piece.mass, 0);
  }

  function getPlayerCenter() {
    if (state.playerPieces.length === 0) {
      return { x: state.camera.x, y: state.camera.y };
    }

    let totalMass = 0;
    let x = 0;
    let y = 0;

    state.playerPieces.forEach(piece => {
      totalMass += piece.mass;
      x += piece.x * piece.mass;
      y += piece.y * piece.mass;
    });

    return {
      x: x / totalMass,
      y: y / totalMass
    };
  }

  function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remaining = Math.floor(seconds % 60);
    return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
  }

  function getRanking() {
    const botTeams = new Map();
    state.bots.forEach(bot => {
      const team = botTeams.get(bot.teamId) || { name: bot.name, mass: 0, player: false };
      team.mass += bot.mass;
      botTeams.set(bot.teamId, team);
    });
    const entries = [...botTeams.values()];

    if (state.playerPieces.length > 0) {
      entries.push({
        name: state.playerName,
        mass: getTotalMass(),
        player: true
      });
    }

    entries.sort((a, b) => b.mass - a.mass);
    return entries;
  }

  function updateLeaderboard() {
    const entries = getRanking();
    const rows = entries.slice(0, CONFIG.leaderboardRows).map((entry, index) => ({ entry, rank: index + 1 }));
    const playerIndex = entries.findIndex(entry => entry.player);

    // 玩家不在前幾名時，仍在最後一列顯示自己的真實名次
    if (playerIndex >= CONFIG.leaderboardRows) {
      rows[rows.length - 1] = { entry: entries[playerIndex], rank: playerIndex + 1 };
    }

    const fragment = document.createDocumentFragment();

    rows.forEach(({ entry, rank: rankNumber }) => {
      const row = document.createElement("li");
      const rank = document.createElement("span");
      const name = document.createElement("span");
      const mass = document.createElement("span");

      rank.className = "rank";
      rank.textContent = String(rankNumber).padStart(2, "0");
      name.className = "leader-name";
      name.textContent = entry.name;
      mass.className = "leader-mass";
      mass.textContent = Math.floor(entry.mass).toLocaleString("en-US");
      if (entry.player) row.classList.add("is-player");

      row.append(rank, name, mass);
      fragment.append(row);
    });

    dom.leaderboardList.replaceChildren(fragment);
  }

  function updateHUD(force = false) {
    const now = performance.now();
    if (!force && now - state.lastHudAt < 160) return;
    state.lastHudAt = now;

    const currentMass = getTotalMass();
    dom.massValue.textContent = Math.floor(currentMass).toLocaleString("en-US");
    dom.timeValue.textContent = formatTime((now - state.runStartAt) / 1000);

    if (force || now - state.leaderboardAt > 700) {
      state.leaderboardAt = now;
      updateLeaderboard();
    }
  }

  // 遊戲流程
  function radiusFromMass(mass) {
    return Math.sqrt(Math.max(1, mass)) * CONFIG.radiusScale;
  }

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function distanceSquared(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return dx * dx + dy * dy;
  }

  // 記錄每一幀移動前的位置，避免高速移動時兩個細胞擦身而過卻漏判吞噬。
  function capturePreviousPositions() {
    state.playerPieces.forEach(piece => {
      piece.prevX = piece.x;
      piece.prevY = piece.y;
    });
    state.bots.forEach(bot => {
      bot.prevX = bot.x;
      bot.prevY = bot.y;
    });
    state.viruses.forEach(virus => {
      virus.prevX = virus.x;
      virus.prevY = virus.y;
    });
  }

  // 計算兩個細胞本幀移動路徑上的最近距離，而不只檢查幀結束時的位置。
  function sweptDistanceSquared(a, b) {
    if (!Number.isFinite(a.prevX) || !Number.isFinite(a.prevY) ||
        !Number.isFinite(b.prevX) || !Number.isFinite(b.prevY)) {
      return distanceSquared(a, b);
    }

    const startX = a.prevX - b.prevX;
    const startY = a.prevY - b.prevY;
    const moveX = (a.x - a.prevX) - (b.x - b.prevX);
    const moveY = (a.y - a.prevY) - (b.y - b.prevY);
    const moveLengthSquared = moveX * moveX + moveY * moveY;
    const t = moveLengthSquared > 0
      ? clamp(-(startX * moveX + startY * moveY) / moveLengthSquared, 0, 1)
      : 0;
    const closestX = startX + moveX * t;
    const closestY = startY + moveY * t;
    return closestX * closestX + closestY * closestY;
  }

  // FFA 的吞食倍率固定為 1.25；分裂衝刺不會降低或提高吞食資格。
  function getEatRatio() {
    return CONFIG.eatRatio;
  }

  function canEatCell(big, small) {
    if (!big || !small || big === small || big.mass + 1e-9 < small.mass * getEatRatio()) return false;
    const now = performance.now();
    // 出生保護只保護被追逐的一方；受保護的大球仍可正常吞食其他細胞。
    if (now < (small.spawnProtectedUntil || 0)) return false;
    // 以大球的有效吞食半徑判定，額外留少量網格／幀間容差，避免視覺已貼合卻漏判。
    const captureDistance = Math.max(0, big.radius - small.radius * 0.12);
    const tolerance = Math.max(4, small.radius * 0.08);
    const allowedDistance = captureDistance + tolerance;
    const pathDistance = sweptDistanceSquared(big, small);
    const currentDistance = distanceSquared(big, small);
    return Math.min(pathDistance, currentDistance) <= allowedDistance * allowedDistance;
  }

  // FFA 自動合併：30 秒起，每 100 單位半徑再增加約 2 秒。
  // 專案內半徑為縮放後的顯示單位，因此直接使用 √mass 保持質量比例。
  function getMergeDelay(pieceMass) {
    return CONFIG.mergeBaseMs + Math.sqrt(Math.max(0, pieceMass)) * CONFIG.mergeRadiusStepMs / 10;
  }

  // 質量越大移動越慢，質量越小移動越快（反比關係）。
  function getMassSpeedFactor(mass) {
    return clamp(
      Math.pow(Math.max(1, mass) / CONFIG.startMass, CONFIG.speedExponent),
      CONFIG.speedMinFactor,
      CONFIG.speedMaxFactor
    );
  }

  function normalizedDirection(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: dx / length, y: dy / length };
  }

  function randomWorldPoint(margin = 100) {
    return {
      x: randomBetween(margin, CONFIG.worldWidth - margin),
      y: randomBetween(margin, CONFIG.worldHeight - margin)
    };
  }

  function randomPointAwayFromPlayer(minDistance = 600) {
    const center = state.playerPieces.length > 0
      ? getPlayerCenter()
      : { x: CONFIG.worldWidth / 2, y: CONFIG.worldHeight / 2 };
    let point = randomWorldPoint(180);
    let attempts = 0;

    while (distanceSquared(point, center) < minDistance * minDistance && attempts < 60) {
      point = randomWorldPoint(180);
      attempts += 1;
    }

    return point;
  }

  function createPlayerPiece(x, y, mass, options = {}) {
    return {
      x,
      y,
      mass,
      radius: radiusFromMass(mass),
      color: getSkinById(state.playerSkin).palette[0],
      skin: state.playerSkin,
      lookX: 0,
      lookY: 0,
      vx: options.vx || 0,
      vy: options.vy || 0,
      mergeAt: options.mergeAt || 0,
      launchUntil: options.launchUntil || 0,
      spawnProtectedUntil: options.spawnProtectedUntil || 0
    };
  }

  function createBot(teamId) {
    const difficulty = getDifficultySettings();
    const mass = CONFIG.startMass;
    const position = randomPointAwayFromPlayer(700);
    const color = CONFIG.palette[(teamId + 1) % CONFIG.palette.length];
    const skin = ALL_SKINS[(teamId * 3 + 2) % ALL_SKINS.length];

    return {
      id: botPieceSequence++,
      teamId,
      name: teamId < CONFIG.botNames.length
        ? CONFIG.botNames[teamId]
        : `${CONFIG.botNames[teamId % CONFIG.botNames.length]} ${Math.floor(teamId / CONFIG.botNames.length) + 1}`,
      x: position.x,
      y: position.y,
      mass,
      radius: radiusFromMass(mass),
      color: skin.palette[0] || color,
      skin: skin.id,
      lookX: 0,
      lookY: 0,
      vx: 0,
      vy: 0,
      steerX: 0,
      steerY: 0,
      mergeAt: 0,
      spawnProtectedUntil: performance.now() + CONFIG.spawnProtectionMs,
      lastSplitAt: performance.now() - randomBetween(9000, 15000),
      lastEjectAt: performance.now() + randomBetween(2500, 6500),
      wanderAngle: randomBetween(0, Math.PI * 2),
      thinkAt: 0,
      target: null,
      targetType: "food",
      fleeing: false,
      ignore: new Map(),
      chaseTarget: null,
      chaseStartAt: 0,
      chaseMaxMs: 0,
      chaseBestGap: Infinity,
      chaseProgressAt: 0,
      aggression: randomBetween(difficulty.aggression * 0.88, difficulty.aggression * 1.12),
      caution: randomBetween(difficulty.caution * 0.9, difficulty.caution * 1.1)
    };
  }

  function createFood() {
    const point = randomWorldPoint(25);
    return {
      x: point.x,
      y: point.y,
      radius: CONFIG.foodRadius * randomBetween(0.78, 1.2),
      mass: CONFIG.foodMass,
      color: CONFIG.palette[Math.floor(Math.random() * CONFIG.palette.length)]
    };
  }

  function getRandomVirusRadius() {
    // 病毒質量仍維持標準 100；僅隨機化外觀／碰撞大小，讓地圖不再全是同尺寸小病毒。
    return radiusFromMass(CONFIG.virusMass) * randomBetween(0.9, 1.6);
  }

  function createVirus(x = null, y = null, vx = 0, vy = 0, radiusOverride = null) {
    const point = x === null || y === null ? randomPointAwayFromPlayer(420) : { x, y };
    const virusRadius = Number.isFinite(radiusOverride) ? radiusOverride : getRandomVirusRadius();
    const virusX = clamp(point.x, 70, CONFIG.worldWidth - 70);
    const virusY = clamp(point.y, 70, CONFIG.worldHeight - 70);
    return {
      x: virusX,
      y: virusY,
      prevX: virusX,
      prevY: virusY,
      mass: CONFIG.virusMass,
      radius: virusRadius,
      sizeScale: virusRadius / radiusFromMass(CONFIG.virusMass),
      color: "#72d96b",
      feedCount: 0,
      vx,
      vy
    };
  }

  function createGameWorld() {
    state.playerPieces = [createPlayerPiece(
      CONFIG.worldWidth / 2,
      CONFIG.worldHeight / 2,
      CONFIG.startMass,
      { spawnProtectedUntil: performance.now() + CONFIG.spawnProtectionMs }
    )];
    state.bots = Array.from({ length: getDifficultySettings().botCount }, (_, index) => createBot(index));
    state.foods = Array.from({ length: CONFIG.foodCount }, createFood);
    state.ejectedMass = [];
    state.botRespawns = [];
    state.viruses = Array.from({ length: CONFIG.virusCount }, () => createVirus());
    state.camera.x = CONFIG.worldWidth / 2;
    state.camera.y = CONFIG.worldHeight / 2;
    state.zoom = 1;
    state.pointer.sx = state.canvasWidth / 2;
    state.pointer.sy = state.canvasHeight / 2;
    state.pointer.x = CONFIG.worldWidth / 2;
    state.pointer.y = CONFIG.worldHeight / 2;
    state.pointer.active = false;
    state.keys.clear();
    state.runBestMass = CONFIG.startMass;
  }

  function getDifficultySettings() {
    return DIFFICULTIES[state.difficulty] || DIFFICULTIES.normal;
  }

  function updateModeSelection() {
    dom.modeOptions.forEach(button => {
      const selected = button.dataset.mode === state.gameMode;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    if (dom.difficultyGroup) dom.difficultyGroup.hidden = state.gameMode !== "practice";
    // 多人場：按鈕改成進入多人大廳，未登入時提示需要登入
    const multi = state.gameMode === "multiplayer";
    if (dom.playButtonLabel) dom.playButtonLabel.textContent = multi ? "進入多人大廳" : "開始遊戲";
    if (dom.mpLoginNote) dom.mpLoginNote.hidden = !(multi && !(window.AgarGate && window.AgarGate.isLoggedIn()));
    updateDifficultySelection();
  }

  function updateDifficultySelection() {
    const difficulty = getDifficultySettings();
    dom.difficultyOptions.forEach(button => {
      const selected = button.dataset.difficulty === state.difficulty;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    if (dom.difficultyDescription) {
      const descriptions = {
        easy: "",
        normal: "",
        advanced: ""
      };
      dom.difficultyDescription.textContent = descriptions[state.difficulty] || difficulty.name;
    }
  }

  const SKIN_CATEGORY_NAMES = {
    solid: "純色",
    marble: "彈珠"
  };

  function isSolidSkin(skin) {
    return Boolean(skin && (skin.style === "solid" || skin.pattern === "solid"));
  }

  function drawSkinPreview(element, skin) {
    if (!element || element.dataset.skinPreview === skin.id) return;
    const canvas = document.createElement("canvas");
    canvas.width = 224;
    canvas.height = 224;
    canvas.className = "skin-preview-canvas";
    const previewCtx = canvas.getContext("2d");
    if (!previewCtx) return;
    previewCtx.scale(2, 2);
    const palette = skin.palette;

    if (isSolidSkin(skin)) {
      const gradient = previewCtx.createRadialGradient(40, 36, 6, 56, 56, 54);
      gradient.addColorStop(0, palette[1] || palette[0]);
      gradient.addColorStop(0.55, palette[0]);
      gradient.addColorStop(1, palette[2] || shadeColor(palette[0], -24));
      previewCtx.fillStyle = gradient;
      previewCtx.beginPath();
      previewCtx.arc(56, 56, 50, 0, Math.PI * 2);
      previewCtx.fill();
      previewCtx.strokeStyle = palette[2] || "rgba(255,255,255,.65)";
      previewCtx.lineWidth = 4;
      previewCtx.stroke();
    } else {
      const gradient = previewCtx.createRadialGradient(32, 25, 3, 56, 58, 58);
      gradient.addColorStop(0, "#ffffff");
      gradient.addColorStop(0.22, palette[3]);
      gradient.addColorStop(0.62, palette[1]);
      gradient.addColorStop(1, palette[0]);
      previewCtx.fillStyle = gradient;
      previewCtx.beginPath();
      previewCtx.arc(56, 56, 51, 0, Math.PI * 2);
      previewCtx.fill();
      previewCtx.strokeStyle = "rgba(255,255,255,.82)";
      previewCtx.lineWidth = 3;
      previewCtx.stroke();
      drawSkinArtwork(previewCtx, 56, 56, 48, skin);
      previewCtx.beginPath();
      previewCtx.ellipse(40, 30, 17, 6, -0.58, 0, Math.PI * 2);
      previewCtx.fillStyle = "rgba(255,255,255,.3)";
      previewCtx.fill();
    }

    element.replaceChildren(canvas);
    element.dataset.skinPreview = skin.id;
  }

  function updateSkinPickerButton() {
    const skin = getSkinById(state.playerSkin);
    drawSkinPreview(dom.selectedSkinIcon, skin);
    drawSkinPreview(dom.modalSelectedSkinIcon, skin);
    if (dom.selectedSkinName) dom.selectedSkinName.textContent = skin.name;
    if (dom.modalSelectedSkinName) dom.modalSelectedSkinName.textContent = skin.name;
    updateSkinSelection();
  }

  function updateSkinSelection() {
    if (!dom.skinCatalog) return;
    dom.skinCatalog.querySelectorAll(".skin-option").forEach(button => {
      const selected = button.dataset.skin === state.playerSkin;
      const locked = !isSkinUnlocked(button.dataset.skin);
      const name = getSkinById(button.dataset.skin).name;
      button.classList.toggle("is-locked", locked);
      button.dataset.price = `🔒 ${SKIN_PRICE}M`;
      button.setAttribute("aria-label", locked ? `用 ${SKIN_PRICE} M 點兌換${name}` : `套用${name}細胞樣式`);
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }

  function updateSkinCategoryTabs() {
    if (!dom.skinCategoryTabs || dom.skinCategoryTabs.length === 0) return;
    dom.skinCategoryTabs.forEach(tab => {
      const tabCategory = tab.dataset.skinCategory || tab.dataset.skinTab || "all";
      const selected = tabCategory === state.skinCategoryFilter;
      tab.classList.toggle("is-selected", selected);
      tab.setAttribute("aria-pressed", String(selected));
    });
  }

  // 將已選取的卡片捲到每列中央
  function centerSelectedSkin() {
    if (!dom.skinCatalog) return;
    dom.skinCatalog.querySelectorAll(".skin-grid").forEach(grid => {
      const selected = grid.querySelector(".skin-option.is-selected");
      grid.scrollLeft = selected
        ? Math.max(0, selected.offsetLeft - (grid.clientWidth - selected.offsetWidth) / 2)
        : 0;
    });
  }

  // 桌機：滾輪轉橫向捲動、滑鼠拖曳捲動（觸控裝置使用原生滑動）
  function enableRowScrolling(grid) {
    grid.addEventListener("wheel", event => {
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const max = grid.scrollWidth - grid.clientWidth;
      if (max <= 0) return;
      const atEdge = (event.deltaY < 0 && grid.scrollLeft <= 0) || (event.deltaY > 0 && grid.scrollLeft >= max);
      if (atEdge) return;
      event.preventDefault();
      grid.scrollLeft += event.deltaY;
    }, { passive: false });

    grid.addEventListener("pointerdown", event => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      const startX = event.clientX;
      const startScroll = grid.scrollLeft;
      let dragged = false;
      const onMove = moveEvent => {
        const dx = moveEvent.clientX - startX;
        if (!dragged && Math.abs(dx) > 5) {
          dragged = true;
          grid.classList.add("is-dragging");
        }
        if (dragged) grid.scrollLeft = startScroll - dx;
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        if (dragged) {
          grid.dataset.justDragged = "1";
          setTimeout(() => {
            delete grid.dataset.justDragged;
            grid.classList.remove("is-dragging");
          }, 0);
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
  }

  function openSkinModal() {
    if (!dom.skinModal) return;
    updateSkinPickerButton();
    updateSkinCategoryTabs();
    dom.skinModal.hidden = false;
    centerSelectedSkin();
    if (dom.closeSkinModal) dom.closeSkinModal.focus({ preventScroll: true });
  }

  function closeSkinModal() {
    if (!dom.skinModal || dom.skinModal.hidden) return;
    dom.skinModal.hidden = true;
    if (dom.skinPickerButton) dom.skinPickerButton.focus();
  }

  function selectSkin(skinId) {
    const skin = SKIN_BY_ID.get(skinId);
    if (!skin) return;
    if (!isSkinUnlocked(skin.id)) {
      redeemSkin(skin);
      return;
    }
    updateSkinSelection();
    wantedSkin = skin.id;
    applySkin(skin.id);
    updateSkinSelection();
    saveProfile();
    closeSkinModal();
    showToast(`已套用「${skin.name}」`);
  }

  function renderSkinCatalog() {
    if (!dom.skinCatalog) return;
    const fragment = document.createDocumentFragment();
    Object.entries(SKIN_CATEGORIES).forEach(([categoryId, skins]) => {
      if (state.skinCategoryFilter !== "all" && state.skinCategoryFilter !== categoryId) return;
      const section = document.createElement("section");
      const heading = document.createElement("h3");
      const count = document.createElement("span");
      const grid = document.createElement("div");
      section.className = "skin-category-group";
      section.dataset.category = categoryId;
      heading.className = "skin-category-heading";
      heading.textContent = SKIN_CATEGORY_NAMES[categoryId] || categoryId;
      count.className = "skin-category-count";
      count.textContent = `${skins.length} 款`;
      heading.append(count);
      grid.className = "skin-grid";
      skins.forEach(skin => {
        const button = document.createElement("button");
        const preview = document.createElement("span");
        const label = document.createElement("span");
        button.type = "button";
        button.className = `skin-option ${isSolidSkin(skin) ? "is-solid" : "is-marble"}`;
        button.dataset.skin = skin.id;
        button.setAttribute("aria-label", `套用${skin.name}細胞樣式`);
        button.setAttribute("aria-pressed", String(skin.id === state.playerSkin));
        preview.className = "skin-symbol";
        label.textContent = skin.name;
        button.append(preview, label);
        drawSkinPreview(preview, skin);
        button.addEventListener("click", () => {
          if (grid.dataset.justDragged) return;
          selectSkin(skin.id);
        });
        grid.append(button);
      });
      enableRowScrolling(grid);
      section.append(heading, grid);
      fragment.append(section);
    });
    dom.skinCatalog.replaceChildren(fragment);
    updateSkinSelection();
    updateSkinCategoryTabs();
  }

  function startGame() {
    if (state.gameMode !== "practice") {
      showToast("多人場未開放");
      return;
    }
    state.playerName = getPlayerName();
    saveProfile();
    createGameWorld();

    state.gameActive = true;
    state.paused = false;
    state.ended = false;
    state.won = false;
    state.firstPlaceNotified = false;
    state.runStartAt = performance.now();
    state.lastHudAt = 0;
    state.lastFrameAt = 0;

    dom.lobby.hidden = true;
    dom.gameScreen.hidden = false;
    dom.pauseOverlay.hidden = true;
    dom.resultOverlay.hidden = true;
    dom.pauseButton.textContent = "Ⅱ";

    resizeCanvas();
    dom.goalValue.textContent = CONFIG.winMass.toLocaleString("en-US");
    dom.gameModeValue.textContent = state.gameMode === "practice" ? `練習場・${getDifficultySettings().name}` : "多人場";
    state.pointer.sx = state.canvasWidth / 2;
    state.pointer.sy = state.canvasHeight / 2;
    updateHUD(true);
    updateSoundControls();
    sound.click();
    showToast(`達 ${CONFIG.winMass.toLocaleString("en-US")} 並登頂後，仍可繼續遊玩`);
  }

  function pause(force) {
    if (!state.gameActive || state.ended) return;

    const nextPaused = typeof force === "boolean" ? force : !state.paused;
    if (nextPaused === state.paused) return;

    const nowMs = performance.now();
    if (nextPaused) {
      state.pausedAt = nowMs;
    } else if (state.pausedAt) {
      const pauseStartedAt = state.pausedAt;
      const shift = nowMs - pauseStartedAt;
      state.pausedAt = 0;
      state.runStartAt += shift;
      const shiftTimers = cell => {
        // 只凍結暫停當下尚未到期的倒數；已到期的計時不會被重新啟動。
        ["mergeAt", "launchUntil", "stopUntil", "spawnProtectedUntil", "lastEjectAt", "thinkAt"].forEach(key => {
          if (cell[key] > pauseStartedAt) cell[key] += shift;
        });
        // lastSplitAt 是起算時間，無論是否已到期都必須平移，才能凍結分裂冷卻。
        if (cell.lastSplitAt) cell.lastSplitAt += shift;
      };
      state.playerPieces.forEach(shiftTimers);
      state.bots.forEach(shiftTimers);
      state.botRespawns.forEach(entry => {
        if (entry.at > pauseStartedAt) entry.at += shift;
      });
    }

    state.paused = nextPaused;
    if (state.paused) state.ejectHeld = false;
    dom.pauseOverlay.hidden = !state.paused;
    dom.pauseButton.textContent = state.paused ? "▶" : "Ⅱ";

    if (state.paused) sound.click();
    else state.lastFrameAt = 0;
  }

  function getRunScore() {
    return Math.floor(Math.max(state.runBestMass, getTotalMass()));
  }

  function finishGame(won = false) {
    if (state.ended) return;

    state.gameActive = false;
    state.paused = false;
    state.ended = true;
    state.won = won;

    const score = getRunScore();
    const newRecord = saveBestScore(score);
    submitHubScore(score);
    const seconds = Math.floor((performance.now() - state.runStartAt) / 1000);

    dom.resultEyebrow.textContent = won ? "VICTORY" : "ROUND OVER";
    dom.resultTitle.textContent = won ? "獲勝！" : "遊戲結束";
    dom.resultLabel.textContent = won ? `第一名・${formatTime(seconds)}` : "最高質量";
    dom.finalScore.textContent = score.toLocaleString("en-US");
    dom.bestMessage.textContent = newRecord
      ? "新紀錄！"
      : `最佳 ${state.bestScore.toLocaleString("en-US")}`;
    dom.pauseOverlay.hidden = true;
    dom.resultOverlay.hidden = false;
    dom.pauseButton.textContent = "Ⅱ";
    if (won) sound.click();
    else sound.die();
  }

  function exitToLobby() {
    if (state.gameActive || state.runBestMass > 0) {
      submitHubScore(getRunScore());
    }

    state.gameActive = false;
    state.paused = false;
    state.ended = false;
    state.keys.clear();
    state.ejectHeld = false;
    dom.gameScreen.hidden = true;
    dom.lobby.hidden = false;
    dom.pauseOverlay.hidden = true;
    dom.resultOverlay.hidden = true;
    window.scrollTo(0, 0);
  }

  // 滑鼠位置以螢幕座標保存，每次依目前鏡頭換算，移動中不用晃滑鼠也會持續朝同方向
  function getPointerWorld() {
    return {
      x: clamp(state.camera.x + (state.pointer.sx - state.canvasWidth / 2) / state.zoom, 0, CONFIG.worldWidth),
      y: clamp(state.camera.y + (state.pointer.sy - state.canvasHeight / 2) / state.zoom, 0, CONFIG.worldHeight)
    };
  }

  function splitPlayer(splitLevels = 1) {
    if (!state.gameActive || state.paused) return;
    if (state.playerPieces.length >= CONFIG.maxPlayerPieces) {
      showToast("細胞已達上限");
      return;
    }

    const center = getPlayerCenter();
    const splitTarget = state.pointer.active ? getPointerWorld() : { x: center.x + 1, y: center.y };
    const now = performance.now();
    let totalCreated = 0;

    // Space：每顆可分裂細胞分裂一次；Q/R/Ctrl 依序再分裂新細胞。
    // 接近 16 顆上限時依最大質量優先，避免小細胞先佔滿名額。
    for (let level = 0; level < splitLevels; level += 1) {
      let slots = CONFIG.maxPlayerPieces - state.playerPieces.length;
      if (slots <= 0) break;
      const candidates = state.playerPieces.slice().sort((a, b) => b.mass - a.mass);
      let createdThisLevel = 0;

      for (const piece of candidates) {
        if (slots <= 0) break;
        if (!state.playerPieces.includes(piece) || piece.mass < CONFIG.splitMinMass) continue;

        const halfMass = piece.mass / 2;
        const direction = normalizedDirection(piece, splitTarget);
        const inheritVx = (piece.steerX || 0) + piece.vx;
        const inheritVy = (piece.steerY || 0) + piece.vy;
        const mergeDelay = getMergeDelay(halfMass);

        piece.mass = halfMass;
        piece.radius = radiusFromMass(halfMass);
        piece.mergeAt = now + mergeDelay;
        piece.vx = 0;
        piece.vy = 0;
        piece.steerX = 0;
        piece.steerY = 0;
        piece.stopUntil = now + CONFIG.splitPauseMs;

        const newX = clamp(piece.x + direction.x * piece.radius * 1.9, piece.radius, CONFIG.worldWidth - piece.radius);
        const newY = clamp(piece.y + direction.y * piece.radius * 1.9, piece.radius, CONFIG.worldHeight - piece.radius);
        const newPiece = createPlayerPiece(newX, newY, halfMass, {
          vx: direction.x * CONFIG.splitLaunchSpeed + inheritVx,
          vy: direction.y * CONFIG.splitLaunchSpeed + inheritVy,
          mergeAt: now + mergeDelay,
          launchUntil: now + CONFIG.launchMs
        });
        newPiece.prevX = newX;
        newPiece.prevY = newY;
        state.playerPieces.push(newPiece);
        slots -= 1;
        createdThisLevel += 1;
        totalCreated += 1;
      }

      if (createdThisLevel === 0) break;
    }

    if (totalCreated === 0) {
      showToast("質量不足，無法分裂");
      return;
    }

    state.playerPieces.forEach(piece => { piece.spawnProtectedUntil = 0; });
    sound.split();
    updateHUD(true);
  }

  function ejectMass() {
    if (!state.gameActive || state.paused) return;

    const center = getPlayerCenter();
    const target = state.pointer.active ? getPointerWorld() : { x: center.x + 1, y: center.y };
    let ejected = false;

    state.playerPieces.forEach(piece => {
      if (piece.mass < CONFIG.ejectMinMass) return;
      const direction = normalizedDirection(piece, target);

      piece.mass -= CONFIG.ejectCost;
      piece.radius = radiusFromMass(piece.mass);
      state.ejectedMass.push({
        x: piece.x + direction.x * (piece.radius + 9),
        y: piece.y + direction.y * (piece.radius + 9),
        vx: direction.x * CONFIG.ejectSpeed,
        vy: direction.y * CONFIG.ejectSpeed,
        mass: CONFIG.ejectMass,
        radius: Math.max(3, radiusFromMass(CONFIG.ejectMass) * 0.9),
        color: state.playerColor,
        life: 6,
        owner: "player"
      });
      ejected = true;
    });

    if (ejected) {
      state.playerPieces.forEach(piece => { piece.spawnProtectedUntil = 0; });
      sound.eject();
    } else {
      showToast(`質量不足，無法吐出`);
    }
  }

  function updatePlayer(dt) {
    const center = getPlayerCenter();
    let target = state.pointer.active ? getPointerWorld() : center;

    if (state.keys.size > 0) {
      let dx = 0;
      let dy = 0;
      if (state.keys.has("ArrowLeft")) dx -= 1;
      if (state.keys.has("ArrowRight")) dx += 1;
      if (state.keys.has("ArrowUp")) dy -= 1;
      if (state.keys.has("ArrowDown")) dy += 1;
      const length = Math.hypot(dx, dy) || 1;
      target = {
        x: center.x + (dx / length) * 850,
        y: center.y + (dy / length) * 850
      };
    }

    const nowMs = performance.now();
    const steerBlend = 1 - Math.exp(-dt * CONFIG.steerResponse);
    const usingKeys = state.keys.size > 0;

    state.playerPieces.forEach(piece => {
      const offsetX = piece.x - center.x;
      const offsetY = piece.y - center.y;
      const dx = target.x + offsetX * 0.28 - piece.x;
      const dy = target.y + offsetY * 0.28 - piece.y;
      const distance = Math.hypot(dx, dy);
      const dirX = distance > 0.001 ? dx / distance : 0;
      const dirY = distance > 0.001 ? dy / distance : 0;
      const maxSpeed = CONFIG.playerSpeed * getMassSpeedFactor(piece.mass);

      // 距離滑鼠越近速度越慢（有小死區），避免在游標附近抖動；遠處則全速跟隨。
      const deadZone = piece.radius * 0.2;
      const rampLength = Math.max(70, piece.radius * 1.4);
      let ratio = usingKeys ? 1 : clamp((distance - deadZone) / rampLength, 0, 1);
      ratio = ratio * ratio * (3 - 2 * ratio);

      if (distance > 0.001) {
        piece.lookX = dirX;
        piece.lookY = dirY;
      }

      if (nowMs < (piece.stopUntil || 0) || nowMs < (piece.launchUntil || 0)) {
        piece.steerX = 0;
        piece.steerY = 0;
      } else {
        // 速度向目標速度快速平滑靠近，轉向跟手又不會突然跳動。
        piece.steerX = (piece.steerX || 0) + (dirX * maxSpeed * ratio - (piece.steerX || 0)) * steerBlend;
        piece.steerY = (piece.steerY || 0) + (dirY * maxSpeed * ratio - (piece.steerY || 0)) * steerBlend;
      }

      piece.x += (piece.steerX || 0) * dt + piece.vx * dt;
      piece.y += (piece.steerY || 0) * dt + piece.vy * dt;
      piece.vx *= Math.pow(0.025, dt);
      piece.vy *= Math.pow(0.025, dt);
      piece.radius = radiusFromMass(piece.mass);
      piece.x = clamp(piece.x, piece.radius, CONFIG.worldWidth - piece.radius);
      piece.y = clamp(piece.y, piece.radius, CONFIG.worldHeight - piece.radius);
    });

    const updatedCenter = getPlayerCenter();
    state.camera.x += (updatedCenter.x - state.camera.x) * Math.min(1, dt * 9);
    state.camera.y += (updatedCenter.y - state.camera.y) * Math.min(1, dt * 9);

    // 細胞越大視野越廣；小螢幕預設再縮一點
    const baseZoom = Math.min(state.canvasWidth, state.canvasHeight) < 520 ? 0.82 : 1;
    const sizeFactor = Math.pow(radiusFromMass(CONFIG.startMass) / radiusFromMass(Math.max(getTotalMass(), CONFIG.startMass)), 0.32);
    const targetZoom = baseZoom * clamp(sizeFactor, 0.5, 1);
    state.zoom += (targetZoom - state.zoom) * Math.min(1, dt * 2.5);
  }

  function findNearestFood(position) {
    let nearest = null;
    let nearestDistance = Infinity;

    state.foods.forEach(food => {
      const distance = distanceSquared(position, food);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = food;
      }
    });

    return nearest;
  }

  function getNearestPlayerPiece(position) {
    let nearest = null;
    let nearestDistance = Infinity;

    state.playerPieces.forEach(piece => {
      const distance = distanceSquared(position, piece);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = piece;
      }
    });

    return nearest ? { piece: nearest, distance: Math.sqrt(nearestDistance) } : null;
  }

  function getBotTravelSpeed(bot) {
    // 電腦與玩家使用完全相同的質量／速度關係；難度只影響判斷，不影響速度。
    return CONFIG.botSpeed * getMassSpeedFactor(bot.mass);
  }

  function estimateCellVelocity(cell) {
    const isPlayer = state.playerPieces.includes(cell);
    const baseSpeed = isPlayer ? CONFIG.playerSpeed : CONFIG.botSpeed;
    const maxSpeed = baseSpeed * getMassSpeedFactor(cell.mass) * 1.12;
    const directionX = Number.isFinite(cell.lookX) ? cell.lookX : 0;
    const directionY = Number.isFinite(cell.lookY) ? cell.lookY : 0;
    const directionLength = Math.hypot(directionX, directionY) || 1;
    const impulseX = clamp(cell.vx || 0, -240, 240);
    const impulseY = clamp(cell.vy || 0, -240, 240);
    return {
      x: directionX / directionLength * maxSpeed + impulseX,
      y: directionY / directionLength * maxSpeed + impulseY
    };
  }

  function getBotInterceptPoint(bot, target, dt) {
    if (!target || bot.targetType !== "prey") return target;
    const distance = Math.sqrt(distanceSquared(bot, target));
    const targetVelocity = estimateCellVelocity(target);
    const interceptTime = clamp(distance / Math.max(120, getBotTravelSpeed(bot) + 35), 0.14, 0.9);
    return {
      x: clamp(target.x + targetVelocity.x * interceptTime, target.radius, CONFIG.worldWidth - target.radius),
      y: clamp(target.y + targetVelocity.y * interceptTime, target.radius, CONFIG.worldHeight - target.radius)
    };
  }

  function getBotSeparation(bot) {
    const now = performance.now();
    let x = 0;
    let y = 0;
    state.bots.forEach(other => {
      if (other === bot || other === bot.target) return;
      const dx = bot.x - other.x;
      const dy = bot.y - other.y;
      const distance = Math.hypot(dx, dy) || 0.001;
      const sameTeam = other.teamId === bot.teamId;

      // 冷卻結束後，同隊細胞會互相靠近重新合體。
      if (sameTeam && !bot.fleeing && now >= Math.max(bot.mergeAt || 0, other.mergeAt || 0)) {
        x -= dx / distance * 0.7;
        y -= dy / distance * 0.7;
        return;
      }

      const desiredGap = bot.radius + other.radius + (sameTeam ? 55 : 34);
      if (distance >= desiredGap) return;
      const strength = clamp((desiredGap - distance) / Math.max(50, desiredGap), 0, 1);
      const weight = sameTeam ? 0.75 : 0.28;
      x += dx / distance * strength * weight;
      y += dy / distance * strength * weight;
    });
    return { x, y };
  }

  function updateBots(dt) {
    const now = performance.now();

    state.bots.forEach(bot => {
      // 目標已被吃掉或消失時立即重新判斷。
      if (bot.targetType === "prey" && bot.target &&
          !state.bots.includes(bot.target) && !state.playerPieces.includes(bot.target)) {
        bot.target = null;
        bot.thinkAt = 0;
      }
      if (now >= bot.thinkAt) {
        thinkBot(bot);
        const difficulty = getDifficultySettings();
        bot.thinkAt = now + randomBetween(difficulty.reactionMin, difficulty.reactionMax);
      }

      let direction;
      if (bot.target) {
        const destination = getBotInterceptPoint(bot, bot.target, dt);
        direction = normalizedDirection(bot, destination);
        if (bot.fleeing) {
          direction.x *= -1;
          direction.y *= -1;
          // 逃跑時加入輕微側向變化，不會只沿一條直線被追著跑。
          const drift = Math.sin(now * 0.0017 + bot.id) * 0.14;
          const oldX = direction.x;
          direction.x = oldX * Math.cos(drift) - direction.y * Math.sin(drift);
          direction.y = oldX * Math.sin(drift) + direction.y * Math.cos(drift);
        }
      } else {
        direction = { x: Math.cos(bot.wanderAngle), y: Math.sin(bot.wanderAngle) };
      }

      const separation = getBotSeparation(bot);
      direction.x += separation.x;
      direction.y += separation.y;

      // 靠近邊界時往場內修正，避免逃跑時被卡在牆角。
      const margin = 185;
      if (bot.x < margin) direction.x += (margin - bot.x) / margin * 1.55;
      if (bot.x > CONFIG.worldWidth - margin) direction.x -= (bot.x - (CONFIG.worldWidth - margin)) / margin * 1.55;
      if (bot.y < margin) direction.y += (margin - bot.y) / margin * 1.55;
      if (bot.y > CONFIG.worldHeight - margin) direction.y -= (bot.y - (CONFIG.worldHeight - margin)) / margin * 1.55;
      const length = Math.hypot(direction.x, direction.y) || 1;
      direction.x /= length;
      direction.y /= length;

      const intent = bot.fleeing ? "flee" : bot.target ? "hunt" : "wander";
      const speed = getBotTravelSpeed(bot);
      bot.lookX = direction.x;
      bot.lookY = direction.y;
      // 與玩家相同：速度平滑靠近目標速度，分裂衝刺／停頓期間無法自行操控。
      const steerBlend = 1 - Math.exp(-dt * CONFIG.steerResponse);
      if (now < (bot.stopUntil || 0) || now < (bot.launchUntil || 0)) {
        bot.steerX = 0;
        bot.steerY = 0;
      } else {
        bot.steerX = (bot.steerX || 0) + (direction.x * speed - (bot.steerX || 0)) * steerBlend;
        bot.steerY = (bot.steerY || 0) + (direction.y * speed - (bot.steerY || 0)) * steerBlend;
      }
      bot.x += (bot.steerX || 0) * dt + bot.vx * dt;
      bot.y += (bot.steerY || 0) * dt + bot.vy * dt;
      bot.vx *= Math.pow(0.025, dt);
      bot.vy *= Math.pow(0.025, dt);
      bot.x = clamp(bot.x, bot.radius, CONFIG.worldWidth - bot.radius);
      bot.y = clamp(bot.y, bot.radius, CONFIG.worldHeight - bot.radius);
      tryBotEject(bot, now);
    });
  }

  // 電腦會比較威脅與獵物的距離、體型差及行動方向，再決定追擊或撤退。
  // 電腦的視野：與玩家相同，細胞越大看得越遠；超出視野的細胞不會被察覺。
  function getBotVisionRange(bot) {
    const teamMass = state.bots.reduce((sum, other) => other.teamId === bot.teamId ? sum + other.mass : sum, 0);
    const sizeFactor = Math.pow(
      radiusFromMass(CONFIG.startMass) / radiusFromMass(Math.max(teamMass, CONFIG.startMass)),
      0.32
    );
    return CONFIG.botVisionBase / clamp(sizeFactor, 0.5, 1);
  }

  function countHunters(target, exceptBot) {
    let count = 0;
    state.bots.forEach(other => {
      if (other !== exceptBot && other.target === target && other.targetType === "prey" && !other.fleeing) count += 1;
    });
    return count;
  }

  function countBotsHuntingPlayer(exceptBot) {
    const huntingTeams = new Set();
    state.bots.forEach(other => {
      if (other.teamId === exceptBot.teamId) return;
      if (other.targetType === "prey" && !other.fleeing && state.playerPieces.includes(other.target)) {
        huntingTeams.add(other.teamId);
      }
    });
    return huntingTeams.size;
  }

  function giveUpChase(bot, target, now) {
    bot.ignore.set(target, now + randomBetween(CONFIG.botChaseCooldownMin, CONFIG.botChaseCooldownMax));
    bot.chaseTarget = null;
  }

  function thinkBot(bot) {
    const now = performance.now();
    const vision = getBotVisionRange(bot);
    if (!bot.ignore) bot.ignore = new Map();
    bot.ignore.forEach((until, cell) => {
      if (until <= now) bot.ignore.delete(cell);
    });

    // 追擊有時間上限；距離一直拉不近也會放棄，並在一段時間內不再追同一個目標。
    if (bot.chaseTarget) {
      const chased = bot.chaseTarget;
      const alive = state.bots.includes(chased) || state.playerPieces.includes(chased);
      if (!alive) {
        bot.chaseTarget = null;
      } else {
        const gap = Math.sqrt(distanceSquared(bot, chased)) - bot.radius - chased.radius;
        if (gap < bot.chaseBestGap - 15) {
          bot.chaseBestGap = gap;
          bot.chaseProgressAt = now;
        }
        if (now - bot.chaseStartAt > bot.chaseMaxMs || now - bot.chaseProgressAt > CONFIG.botGiveUpMs || gap > vision) {
          giveUpChase(bot, chased, now);
        }
      }
    }

    let threat = null;
    let threatScore = 0;
    let prey = null;
    let preyScore = 0;

    const consider = (other, isPlayerPiece) => {
      if (!other || other === bot) return;
      const distance = Math.sqrt(distanceSquared(bot, other));
      const gap = distance - bot.radius - other.radius;
      if (now < (other.spawnProtectedUntil || 0)) return;
      const massRatio = other.mass / Math.max(1, bot.mass);
      if (gap > vision) return;

      if (other.mass >= bot.mass * CONFIG.eatRatio) {
        const dangerRange = (bot.radius * 1.9 + other.radius * 1.75 + 110) * bot.caution * getDifficultySettings().threatRange;
        if (gap < dangerRange * 1.55) {
          const urgency = clamp((dangerRange * 1.55 - gap) / Math.max(80, dangerRange), 0, 1.8);
          const sizePressure = clamp(Math.sqrt(massRatio), 1, 2.2);
          const score = urgency * sizePressure;
          if (score > threatScore) {
            threatScore = score;
            threat = other;
          }
        }
        return;
      }

      if (bot.mass >= other.mass * CONFIG.eatRatio) {
        const chaseRange = Math.min(vision, (300 + bot.radius * 2.2) * bot.aggression * getDifficultySettings().chaseRange);
        const ignored = bot.ignore.has(other);
        const tooManyHunters = other !== bot.chaseTarget && countHunters(other, bot) >= CONFIG.botMaxHuntersPerTarget;
        const tooManyOnPlayer = isPlayerPiece && other !== bot.chaseTarget && countBotsHuntingPlayer(bot) >= CONFIG.botMaxHuntersOnPlayer;
        if (gap < chaseRange && !ignored && !tooManyHunters && !tooManyOnPlayer) {
          const distanceWeight = 1 / Math.pow(Math.max(90, distance + bot.radius * 0.3), 1.12);
          const sizeValue = Math.pow(Math.max(1, other.mass), 0.72);
          const targetAlreadyHunted = state.bots.some(ally =>
            ally !== bot && ally.teamId === bot.teamId && ally.target === other && !ally.fleeing
          );
          const coordinationPenalty = targetAlreadyHunted ? 0.76 : 1;
          const score = sizeValue * distanceWeight * coordinationPenalty * bot.aggression;
          if (score > preyScore) {
            preyScore = score;
            prey = other;
          }
        }
      }
    };

    state.playerPieces.forEach(piece => consider(piece, true));
    state.bots.forEach(other => {
      if (other !== bot && other.teamId !== bot.teamId) consider(other, false);
    });

    // 質量不足以吃掉病毒的 AI 會把病毒視為分裂風險，避免直接撞上。
    if (bot.mass >= CONFIG.virusPopMass) {
      state.viruses.forEach(virus => {
        const distance = Math.sqrt(distanceSquared(bot, virus));
        const gap = distance - bot.radius - virus.radius;
        const dangerRange = (bot.radius * 1.35 + virus.radius * 1.8 + 90) * bot.caution;
        if (gap >= dangerRange) return;
        const urgency = clamp((dangerRange - gap) / Math.max(80, dangerRange), 0, 1.6);
        const score = urgency * 1.25;
        if (score > threatScore) {
          threatScore = score;
          threat = virus;
        }
      });
    }

    // 威脅只有在接近時才優先，否則 AI 會一直逃跑、完全不參與爭奪。
    if (threat && threatScore > 0.22) {
      bot.chaseTarget = null;
      bot.target = threat;
      bot.targetType = "threat";
      bot.fleeing = true;
      return;
    }

    // 新目標不一定會追：依積極度擲骰，沒追的目標暫時忽略，改去吃東西。
    if (prey && prey !== bot.chaseTarget) {
      if (Math.random() > Math.min(0.9, 0.55 * bot.aggression)) {
        bot.ignore.set(prey, now + randomBetween(3000, 6000));
        prey = null;
      } else {
        bot.chaseTarget = prey;
        bot.chaseStartAt = now;
        bot.chaseMaxMs = randomBetween(CONFIG.botChaseMinMs, CONFIG.botChaseMaxMs);
        bot.chaseBestGap = Math.sqrt(distanceSquared(bot, prey)) - bot.radius - prey.radius;
        bot.chaseProgressAt = now;
      }
    }

    if (prey) {
      bot.target = prey;
      bot.targetType = "prey";
      bot.fleeing = false;
      maybeSplitBot(bot, prey);
      return;
    }

    bot.chaseTarget = null;
    bot.target = findNearestFood(bot);
    bot.targetType = "food";
    bot.fleeing = false;
    bot.wanderAngle += randomBetween(-0.48, 0.48);
  }

  function getBotTeamPieces(teamId) {
    return state.bots.filter(bot => bot.teamId === teamId);
  }

  function maybeSplitBot(bot, target) {
    const now = performance.now();
    const difficulty = getDifficultySettings();
    if (bot.mass < CONFIG.splitMinMass || bot.mass < CONFIG.botSplitMinMass * difficulty.splitMassScale || now - bot.lastSplitAt < difficulty.splitCooldown) return;
    if (getBotTeamPieces(bot.teamId).length >= CONFIG.botMaxPiecesPerTeam) return;

    const targetMass = target.mass || CONFIG.foodMass;
    const distance = Math.sqrt(distanceSquared(bot, target));
    if (distance > 560 * difficulty.splitDistance || bot.mass / 2 < targetMass * CONFIG.eatRatio || bot.mass < targetMass * 2.5) return;

    const direction = normalizedDirection(bot, target);
    const halfMass = bot.mass / 2;
    const mergeDelay = getMergeDelay(halfMass);
    bot.mass = halfMass;
    bot.radius = radiusFromMass(halfMass);
    bot.mergeAt = now + mergeDelay;
    bot.lastSplitAt = now;
    const botInheritVx = (bot.steerX || 0) + bot.vx;
    const botInheritVy = (bot.steerY || 0) + bot.vy;
    bot.vx = 0;
    bot.vy = 0;
    bot.steerX = 0;
    bot.steerY = 0;
    bot.stopUntil = now + CONFIG.splitPauseMs;

    const teammate = {
      ...bot,
      id: botPieceSequence++,
      x: clamp(bot.x + direction.x * bot.radius * 1.9, bot.radius, CONFIG.worldWidth - bot.radius),
      y: clamp(bot.y + direction.y * bot.radius * 1.9, bot.radius, CONFIG.worldHeight - bot.radius),
      mass: halfMass,
      radius: radiusFromMass(halfMass),
      vx: direction.x * CONFIG.splitLaunchSpeed + botInheritVx,
      vy: direction.y * CONFIG.splitLaunchSpeed + botInheritVy,
      steerX: 0,
      steerY: 0,
      stopUntil: 0,
      launchUntil: now + CONFIG.launchMs,
      mergeAt: now + mergeDelay,
      spawnProtectedUntil: 0,
      lastSplitAt: now,
      thinkAt: now + 180,
      target,
      targetType: "prey",
      fleeing: false
    };
    // 分裂出的新細胞從自己的生成座標開始計算掃掠碰撞，避免繼承母體的舊軌跡。
    teammate.prevX = teammate.x;
    teammate.prevY = teammate.y;
    state.bots.forEach(piece => {
      if (piece.teamId === bot.teamId) piece.spawnProtectedUntil = 0;
    });
    state.bots.push(teammate);
  }

  function tryBotEject(bot, now) {
    if (bot.mass < Math.max(CONFIG.ejectMinMass, CONFIG.botEjectMinMass) || now < bot.lastEjectAt) return;
    const allies = state.bots.filter(other => other.teamId === bot.teamId && other !== bot && other.mass < bot.mass * 1.25);
    let target = null;
    let targetDistance = Infinity;
    let feedingAlly = false;

    if (allies.length > 0) {
      allies.forEach(other => {
        const distance = Math.sqrt(distanceSquared(bot, other));
        if (distance < targetDistance) {
          targetDistance = distance;
          target = other;
        }
      });
      feedingAlly = true;
    } else {
      target = bot.fleeing ? findNearestFood(bot) : (bot.target || findNearestFood(bot));
      if (target) targetDistance = Math.sqrt(distanceSquared(bot, target));
    }

    const minDistance = feedingAlly ? 95 : 120;
    const maxDistance = feedingAlly ? 270 : 520;
    const chance = clamp((feedingAlly ? 0.55 : 0.2) * getDifficultySettings().ejectChance, 0.05, 0.85);
    if (!target || targetDistance < minDistance || targetDistance > maxDistance || Math.random() > chance) {
      bot.lastEjectAt = now + randomBetween(1800, 3600);
      return;
    }

    const direction = normalizedDirection(bot, target);
    bot.mass -= CONFIG.ejectCost;
    bot.radius = radiusFromMass(bot.mass);
    state.bots.forEach(piece => {
      if (piece.teamId === bot.teamId) piece.spawnProtectedUntil = 0;
    });
    state.ejectedMass.push({
      x: bot.x + direction.x * (bot.radius + 8),
      y: bot.y + direction.y * (bot.radius + 8),
      vx: direction.x * CONFIG.ejectSpeed,
      vy: direction.y * CONFIG.ejectSpeed,
      mass: CONFIG.ejectMass,
      radius: Math.max(3, radiusFromMass(CONFIG.ejectMass) * 0.9),
      color: bot.color,
      life: 6,
      owner: "bot",
      ownerId: bot.teamId
    });
    bot.lastEjectAt = now + randomBetween(4500, 8500);
  }

  function refillFood() {
    while (state.foods.length < CONFIG.maxFoodCount) {
      state.foods.push(createFood());
    }
  }

  function consumeFood() {
    for (let foodIndex = state.foods.length - 1; foodIndex >= 0; foodIndex -= 1) {
      const food = state.foods[foodIndex];
      let consumed = false;

      for (const piece of state.playerPieces) {
        const reach = piece.radius + food.radius;
        if (distanceSquared(piece, food) <= reach * reach) {
          piece.mass += food.mass;
          piece.radius = radiusFromMass(piece.mass);
          consumed = true;
          break;
        }
      }

      if (consumed) {
        state.foods.splice(foodIndex, 1);
        sound.eat();
      }
    }

    state.bots.forEach(bot => {
      for (let index = state.foods.length - 1; index >= 0; index -= 1) {
        const food = state.foods[index];
        const reach = bot.radius + food.radius;
        if (distanceSquared(bot, food) <= reach * reach) {
          bot.mass += food.mass;
          bot.radius = radiusFromMass(bot.mass);
          state.foods.splice(index, 1);
        }
      }
    });

    refillFood();
  }

  // 被吃掉的電腦細胞直接消失；整隊都被吃光後，延遲一小段時間以初始質量重生（與玩家重新開始相同）。
  function removeBotPiece(bot) {
    const index = state.bots.indexOf(bot);
    if (index < 0) return;
    state.bots.splice(index, 1);
    queueBotRespawnIfWiped(bot.teamId);
  }

  function queueBotRespawnIfWiped(teamId) {
    if (state.bots.some(other => other.teamId === teamId)) return;
    if (state.botRespawns.some(entry => entry.teamId === teamId)) return;
    state.botRespawns.push({ teamId, at: performance.now() + CONFIG.botRespawnMs });
  }

  function processBotRespawns() {
    if (state.botRespawns.length === 0) return;
    const now = performance.now();
    for (let index = state.botRespawns.length - 1; index >= 0; index -= 1) {
      const entry = state.botRespawns[index];
      if (now < entry.at) continue;
      state.botRespawns.splice(index, 1);
      const bot = createBot(entry.teamId);
      bot.prevX = bot.x;
      bot.prevY = bot.y;
      state.bots.push(bot);
    }
  }

  function resolvePlayerBotCollisions() {
    for (let botIndex = state.bots.length - 1; botIndex >= 0; botIndex -= 1) {
      const bot = state.bots[botIndex];
      let botWasEaten = false;

      for (let pieceIndex = state.playerPieces.length - 1; pieceIndex >= 0; pieceIndex -= 1) {
        const piece = state.playerPieces[pieceIndex];

        if (canEatCell(piece, bot)) {
          piece.mass += bot.mass;
          piece.radius = radiusFromMass(piece.mass);
          state.bots.splice(botIndex, 1);
          queueBotRespawnIfWiped(bot.teamId);
          sound.eat();
          botWasEaten = true;
          break;
        }

        if (canEatCell(bot, piece)) {
          bot.mass += piece.mass;
          bot.radius = radiusFromMass(bot.mass);
          state.playerPieces.splice(pieceIndex, 1);
          sound.eat();
          if (state.playerPieces.length === 0) return;
        }
      }

      if (botWasEaten) continue;
    }
  }

  // 電腦之間也會互相吞噬，場面更真實，也避免電腦無限制長大
  function resolveBotBotCollisions() {
    // 同一個細胞本幀只能被吃一次；被吃的細胞最後統一移除。
    const eaten = new Set();
    const list = state.bots.slice();

    for (let i = 0; i < list.length; i += 1) {
      const a = list[i];
      if (eaten.has(a)) continue;

      for (let j = i + 1; j < list.length; j += 1) {
        const b = list[j];
        if (eaten.has(a) || eaten.has(b) || a.teamId === b.teamId) continue;

        const big = a.mass >= b.mass ? a : b;
        const small = big === a ? b : a;
        if (!canEatCell(big, small)) continue;

        big.mass += small.mass;
        big.radius = radiusFromMass(big.mass);
        eaten.add(small);
      }
    }

    if (eaten.size === 0) return;
    state.bots = state.bots.filter(bot => !eaten.has(bot));
    eaten.forEach(bot => queueBotRespawnIfWiped(bot.teamId));
  }

  function updateEjectedMass(dt) {
    for (let index = state.ejectedMass.length - 1; index >= 0; index -= 1) {
      const pellet = state.ejectedMass[index];
      pellet.x += pellet.vx * dt;
      pellet.y += pellet.vy * dt;
      pellet.vx *= Math.pow(0.08, dt);
      pellet.vy *= Math.pow(0.08, dt);
      pellet.life -= dt;

      let eaten = false;
      let virusFed = false;
      for (const virus of state.viruses) {
        if (distanceSquared(virus, pellet) > (virus.radius + pellet.radius + 4) ** 2) continue;
        virus.feedCount += 1;
        const feedDirection = normalizedDirection(virus, { x: virus.x + pellet.vx, y: virus.y + pellet.vy });
        if (virus.feedCount >= CONFIG.virusFeedCount && state.viruses.length < CONFIG.maxVirusCount) {
          const childRadius = getRandomVirusRadius();
          const spawnDistance = virus.radius + childRadius + 8;
          state.viruses.push(createVirus(
            virus.x + feedDirection.x * spawnDistance,
            virus.y + feedDirection.y * spawnDistance,
            feedDirection.x * CONFIG.virusShotSpeed,
            feedDirection.y * CONFIG.virusShotSpeed,
            childRadius
          ));
          virus.feedCount = 0;
        }
        virusFed = true;
        break;
      }
      if (virusFed) {
        state.ejectedMass.splice(index, 1);
        continue;
      }

      for (const piece of state.playerPieces) {
        if (pellet.owner === "player" && pellet.life > 5.75) continue;
        if (piece.mass > pellet.mass && distanceSquared(piece, pellet) < (piece.radius + pellet.radius) ** 2) {
          piece.mass += pellet.mass;
          piece.radius = radiusFromMass(piece.mass);
          eaten = true;
          break;
        }
      }

      if (!eaten) {
        for (const bot of state.bots) {
          if (pellet.owner === "bot" && pellet.ownerId === bot.teamId && pellet.life > 5.75) continue;
          if (bot.mass > pellet.mass && distanceSquared(bot, pellet) < (bot.radius + pellet.radius) ** 2) {
            bot.mass += pellet.mass;
            bot.radius = radiusFromMass(bot.mass);
            eaten = true;
            break;
          }
        }
      }

      if (eaten || pellet.life <= 0) {
        state.ejectedMass.splice(index, 1);
      }
    }
  }

  function updateViruses(dt) {
    state.viruses.forEach(virus => {
      virus.x += (virus.vx || 0) * dt;
      virus.y += (virus.vy || 0) * dt;
      virus.vx = (virus.vx || 0) * Math.pow(0.08, dt);
      virus.vy = (virus.vy || 0) * Math.pow(0.08, dt);
      virus.x = clamp(virus.x, virus.radius, CONFIG.worldWidth - virus.radius);
      virus.y = clamp(virus.y, virus.radius, CONFIG.worldHeight - virus.radius);
    });
    while (state.viruses.length < CONFIG.virusCount) state.viruses.push(createVirus());
  }

  function getVirusFragmentCount(mass, availableSlots) {
    if (availableSlots < 2) return 0;
    const desired = Math.max(CONFIG.virusMinFragments, Math.ceil(mass / CONFIG.virusMassPerFragment));
    return Math.min(CONFIG.maxPlayerPieces, availableSlots, desired);
  }

  function popPlayerPiece(piece, virus) {
    const currentIndex = state.playerPieces.indexOf(piece);
    if (currentIndex < 0) return false;
    const availableSlots = CONFIG.maxPlayerPieces - state.playerPieces.length + 1;
    const totalMass = piece.mass + CONFIG.virusMass;
    const count = getVirusFragmentCount(totalMass, availableSlots);

    // 已達 16 顆時，病毒會被吃掉並提供 100 質量，不再造成額外爆裂。
    if (count < 2) {
      piece.mass = totalMass;
      piece.radius = radiusFromMass(totalMass);
      return true;
    }

    const fragmentMass = totalMass / count;
    const now = performance.now();
    const fragments = [];
    const baseAngle = Math.atan2(piece.y - virus.y, piece.x - virus.x);
    const fragmentRadius = radiusFromMass(fragmentMass);
    const ringDistance = Math.max(
      virus.radius + fragmentRadius * 0.72 + 8,
      fragmentRadius / Math.sin(Math.PI / count) + 1
    );
    const centerPadX = Math.min(fragmentRadius + ringDistance, CONFIG.worldWidth / 2);
    const centerPadY = Math.min(fragmentRadius + ringDistance, CONFIG.worldHeight / 2);
    const spawnCenterX = clamp(piece.x, centerPadX, CONFIG.worldWidth - centerPadX);
    const spawnCenterY = clamp(piece.y, centerPadY, CONFIG.worldHeight - centerPadY);

    for (let i = 0; i < count; i += 1) {
      const angle = baseAngle + (Math.PI * 2 * i / count) + randomBetween(-0.08, 0.08);
      const x = clamp(spawnCenterX + Math.cos(angle) * ringDistance, fragmentRadius, CONFIG.worldWidth - fragmentRadius);
      const y = clamp(spawnCenterY + Math.sin(angle) * ringDistance, fragmentRadius, CONFIG.worldHeight - fragmentRadius);
      const fragment = createPlayerPiece(x, y, fragmentMass, {
        vx: Math.cos(angle) * randomBetween(720, 1050),
        vy: Math.sin(angle) * randomBetween(720, 1050),
        mergeAt: now + getMergeDelay(fragmentMass),
        launchUntil: now + CONFIG.launchMs
      });
      fragment.prevX = x;
      fragment.prevY = y;
      fragments.push(fragment);
    }
    state.playerPieces.splice(currentIndex, 1, ...fragments);
    sound.split();
    return true;
  }

  function popBotPiece(bot, virus) {
    const currentIndex = state.bots.indexOf(bot);
    if (currentIndex < 0) return false;
    const teamCount = getBotTeamPieces(bot.teamId).length;
    const availableSlots = CONFIG.botMaxPiecesPerTeam - teamCount + 1;
    const totalMass = bot.mass + CONFIG.virusMass;
    const count = getVirusFragmentCount(totalMass, availableSlots);

    if (count < 2) {
      bot.mass = totalMass;
      bot.radius = radiusFromMass(totalMass);
      return true;
    }

    const fragmentMass = totalMass / count;
    const fragmentRadius = radiusFromMass(fragmentMass);
    const now = performance.now();
    const baseAngle = Math.atan2(bot.y - virus.y, bot.x - virus.x);
    const ringDistance = Math.max(
      virus.radius + fragmentRadius * 0.72 + 8,
      fragmentRadius / Math.sin(Math.PI / count) + 1
    );
    const centerPadX = Math.min(fragmentRadius + ringDistance, CONFIG.worldWidth / 2);
    const centerPadY = Math.min(fragmentRadius + ringDistance, CONFIG.worldHeight / 2);
    const spawnCenterX = clamp(bot.x, centerPadX, CONFIG.worldWidth - centerPadX);
    const spawnCenterY = clamp(bot.y, centerPadY, CONFIG.worldHeight - centerPadY);
    const fragments = [];

    for (let i = 0; i < count; i += 1) {
      const angle = baseAngle + (Math.PI * 2 * i / count) + randomBetween(-0.08, 0.08);
      const x = clamp(spawnCenterX + Math.cos(angle) * ringDistance, fragmentRadius, CONFIG.worldWidth - fragmentRadius);
      const y = clamp(spawnCenterY + Math.sin(angle) * ringDistance, fragmentRadius, CONFIG.worldHeight - fragmentRadius);
      const fragment = {
        ...bot,
        id: botPieceSequence++,
        x,
        y,
        prevX: x,
        prevY: y,
        mass: fragmentMass,
        radius: fragmentRadius,
        vx: Math.cos(angle) * randomBetween(720, 1050),
        vy: Math.sin(angle) * randomBetween(720, 1050),
        mergeAt: now + getMergeDelay(fragmentMass),
        steerX: 0,
        steerY: 0,
        launchUntil: now + CONFIG.launchMs,
        spawnProtectedUntil: 0,
        lastSplitAt: now,
        thinkAt: now + randomBetween(250, 650),
        target: null,
        targetType: "food",
        fleeing: false
      };
      fragments.push(fragment);
    }
    state.bots.splice(currentIndex, 1, ...fragments);
    return true;
  }

  function canConsumeVirusSafely(cell, pieceCount, maxPieces) {
    return Boolean(cell) && cell.mass >= CONFIG.virusPopMass && pieceCount >= maxPieces;
  }

  function getVirusDisplayState() {
    if (!state.gameActive || state.playerPieces.length === 0) return "cannot-eat";
    const largestMass = state.playerPieces.reduce((largest, piece) => Math.max(largest, piece.mass), 0);
    if (largestMass < CONFIG.virusPopMass) return "can-hide";
    if (canConsumeVirusSafely({ mass: largestMass }, state.playerPieces.length, CONFIG.maxPlayerPieces)) return "can-eat";
    return "cannot-eat";
  }

  function consumeVirus(cell, virus) {
    cell.mass += virus.mass;
    cell.radius = radiusFromMass(cell.mass);
  }

  function resolveVirusCollisions() {
    // 低於爆裂門檻可躲在病毒下；滿 16 顆時，大細胞可安全吃掉病毒並獲得病毒質量。
    for (const piece of [...state.playerPieces]) {
      if (!state.playerPieces.includes(piece)) continue;
      for (let index = 0; index < state.viruses.length; index += 1) {
        const virus = state.viruses[index];
        const reach = piece.radius + virus.radius;
        if (sweptDistanceSquared(piece, virus) > reach * reach) continue;
        if (piece.mass < CONFIG.virusPopMass) break;

        if (canConsumeVirusSafely(piece, state.playerPieces.length, CONFIG.maxPlayerPieces)) {
          consumeVirus(piece, virus);
          state.viruses.splice(index, 1);
        } else if (popPlayerPiece(piece, virus)) {
          state.viruses.splice(index, 1);
        }
        break;
      }
    }

    for (const bot of [...state.bots]) {
      if (!state.bots.includes(bot)) continue;
      for (let index = 0; index < state.viruses.length; index += 1) {
        const virus = state.viruses[index];
        const reach = bot.radius + virus.radius;
        if (sweptDistanceSquared(bot, virus) > reach * reach) continue;
        if (bot.mass < CONFIG.virusPopMass) break;

        const teamPieceCount = state.bots.reduce((count, piece) => count + (piece.teamId === bot.teamId ? 1 : 0), 0);
        if (canConsumeVirusSafely(bot, teamPieceCount, CONFIG.botMaxPiecesPerTeam)) {
          consumeVirus(bot, virus);
          state.viruses.splice(index, 1);
        } else if (popBotPiece(bot, virus)) {
          state.viruses.splice(index, 1);
        }
        break;
      }
    }
  }

  function applyMassDecay(dt) {
    const decay = cell => {
      if (cell.mass <= CONFIG.massDecayStart) return;
      const rate = cell.mass > CONFIG.massDecayHighStart
        ? CONFIG.massDecayHighRate
        : CONFIG.massDecayRate;
      cell.mass = Math.max(CONFIG.massDecayStart, cell.mass * Math.pow(1 - rate, dt));
      cell.radius = radiusFromMass(cell.mass);
    };
    state.playerPieces.forEach(decay);
    state.bots.forEach(decay);
  }

  // 分裂／病毒爆裂後的同隊細胞應保持分離；多輪校正也處理中心完全重合的情況。
  function separateCoolingPieces(list, sameGroup) {
    const now = performance.now();
    for (let pass = 0; pass < 4; pass += 1) {
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i];
          const b = list[j];
          if (!sameGroup(a, b)) continue;
          if (now >= Math.max(a.mergeAt || 0, b.mergeAt || 0)) continue;

          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let distance = Math.hypot(dx, dy);
          const minDistance = a.radius + b.radius + 1.5;
          if (distance >= minDistance) continue;

          // 完全同座標時建立固定分離方向，避免原本 0 向量導致永遠推不開。
          if (distance < 0.001) {
            const angle = (i + 1) * 2.399963229728653 + (j + 1) * 0.7548776662466927;
            dx = Math.cos(angle);
            dy = Math.sin(angle);
            distance = 1;
          }

          const overlap = minDistance - distance;
          const correction = overlap * 0.62;
          const total = Math.max(1, a.mass + b.mass);
          const nx = dx / distance;
          const ny = dy / distance;
          a.x -= nx * correction * (b.mass / total);
          a.y -= ny * correction * (b.mass / total);
          b.x += nx * correction * (a.mass / total);
          b.y += ny * correction * (a.mass / total);
          a.x = clamp(a.x, a.radius, CONFIG.worldWidth - a.radius);
          a.y = clamp(a.y, a.radius, CONFIG.worldHeight - a.radius);
          b.x = clamp(b.x, b.radius, CONFIG.worldWidth - b.radius);
          b.y = clamp(b.y, b.radius, CONFIG.worldHeight - b.radius);
        }
      }
    }
  }

  function mergePlayerPieces() {
    const now = performance.now();

    for (let first = 0; first < state.playerPieces.length; first += 1) {
      for (let second = first + 1; second < state.playerPieces.length; second += 1) {
        const a = state.playerPieces[first];
        const b = state.playerPieces[second];
        if (now < Math.max(a.mergeAt, b.mergeAt)) continue;

        const reach = a.radius + b.radius;
        if (distanceSquared(a, b) < reach * reach) {
          const combinedMass = a.mass + b.mass;
          a.x = (a.x * a.mass + b.x * b.mass) / combinedMass;
          a.y = (a.y * a.mass + b.y * b.mass) / combinedMass;
          a.mass = combinedMass;
          a.radius = radiusFromMass(combinedMass);
          a.vx = (a.vx + b.vx) * 0.5;
          a.vy = (a.vy + b.vy) * 0.5;
          a.mergeAt = 0;
          state.playerPieces.splice(second, 1);
          second -= 1;
        }
      }
    }
  }

  function mergeBotPieces() {
    const now = performance.now();
    for (let first = 0; first < state.bots.length; first += 1) {
      for (let second = first + 1; second < state.bots.length; second += 1) {
        const a = state.bots[first];
        const b = state.bots[second];
        if (a.teamId !== b.teamId || now < Math.max(a.mergeAt, b.mergeAt)) continue;
        const reach = a.radius + b.radius;
        if (distanceSquared(a, b) < reach * reach) {
          const combinedMass = a.mass + b.mass;
          a.x = (a.x * a.mass + b.x * b.mass) / combinedMass;
          a.y = (a.y * a.mass + b.y * b.mass) / combinedMass;
          a.mass = combinedMass;
          a.radius = radiusFromMass(combinedMass);
          a.vx = (a.vx + b.vx) * 0.5;
          a.vy = (a.vy + b.vy) * 0.5;
          a.mergeAt = 0;
          state.bots.splice(second, 1);
          second -= 1;
        }
      }
    }
  }

  function updateGame(dt) {
    capturePreviousPositions();
    updatePlayer(dt);
    if (state.ejectHeld && performance.now() - state.lastEjectAt >= CONFIG.ejectIntervalMs) {
      ejectMass();
      state.lastEjectAt = performance.now();
    }
    updateBots(dt);
    updateViruses(dt);
    consumeFood();
    resolvePlayerBotCollisions();
    resolveBotBotCollisions();
    processBotRespawns();
    resolveVirusCollisions();
    updateEjectedMass(dt);
    applyMassDecay(dt);
    separateCoolingPieces(state.playerPieces, () => true);
    separateCoolingPieces(state.bots, (a, b) => a.teamId === b.teamId);
    mergePlayerPieces();
    mergeBotPieces();

    const currentMass = getTotalMass();
    if (currentMass > state.runBestMass) {
      state.runBestMass = currentMass;
    }

    if (state.playerPieces.length === 0) {
      finishGame(false);
      return;
    }

    // 達標並登頂後不結束遊戲；持續遊玩，失去第一名後再次登頂也會重新提示。
    const rivalTeams = getRanking().filter(entry => !entry.player);
    const isFirstPlace = currentMass >= CONFIG.winMass && rivalTeams.every(team => team.mass < currentMass);
    if (isFirstPlace && !state.firstPlaceNotified) {
      updateHUD(true);
      showToast("恭喜登頂！你仍可繼續遊玩，挑戰更高質量！");
      state.firstPlaceNotified = true;
    } else if (!isFirstPlace) {
      state.firstPlaceNotified = false;
    }

    updateHUD();
  }

  // 繪製
  function resizeCanvas() {
    const rect = dom.canvas.getBoundingClientRect();
    state.canvasWidth = Math.max(1, rect.width);
    state.canvasHeight = Math.max(1, rect.height);
    state.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    dom.canvas.width = Math.round(state.canvasWidth * state.pixelRatio);
    dom.canvas.height = Math.round(state.canvasHeight * state.pixelRatio);
    ctx.setTransform(state.pixelRatio, 0, 0, state.pixelRatio, 0, 0);
  }

  const shadeCache = new Map();
  function shadeColor(hex, amount) {
    const key = `${hex}|${amount}`;
    const cached = shadeCache.get(key);
    if (cached) return cached;
    const result = computeShade(hex, amount);
    shadeCache.set(key, result);
    return result;
  }

  function computeShade(hex, amount) {
    const value = hex.replace("#", "");
    const number = parseInt(value, 16);
    const red = clamp((number >> 16) + amount, 0, 255);
    const green = clamp(((number >> 8) & 255) + amount, 0, 255);
    const blue = clamp((number & 255) + amount, 0, 255);
    return `rgb(${red}, ${green}, ${blue})`;
  }

  function drawBackground(view = state) {
    ctx.fillStyle = "#0a1b2a";
    ctx.fillRect(0, 0, view.canvasWidth, view.canvasHeight);

    const zoom = view.zoom || 1;
    const viewWidth = view.canvasWidth / zoom;
    const viewHeight = view.canvasHeight / zoom;
    const left = view.camera.x - viewWidth / 2;
    const top = view.camera.y - viewHeight / 2;
    const startX = Math.floor(left / CONFIG.gridSize) * CONFIG.gridSize;
    const startY = Math.floor(top / CONFIG.gridSize) * CONFIG.gridSize;

    ctx.save();
    ctx.translate(view.canvasWidth / 2, view.canvasHeight / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-view.camera.x, -view.camera.y);
    ctx.strokeStyle = "rgba(132, 188, 207, .115)";
    ctx.lineWidth = 1 / zoom;
    ctx.beginPath();

    for (let x = startX; x < left + viewWidth + CONFIG.gridSize; x += CONFIG.gridSize) {
      ctx.moveTo(x, top - CONFIG.gridSize);
      ctx.lineTo(x, top + viewHeight + CONFIG.gridSize);
    }
    for (let y = startY; y < top + viewHeight + CONFIG.gridSize; y += CONFIG.gridSize) {
      ctx.moveTo(left - CONFIG.gridSize, y);
      ctx.lineTo(left + viewWidth + CONFIG.gridSize, y);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(117, 193, 174, .4)";
    ctx.lineWidth = 7;
    ctx.strokeRect(0, 0, CONFIG.worldWidth, CONFIG.worldHeight);
    ctx.restore();

    const glow = ctx.createRadialGradient(
      view.canvasWidth / 2,
      view.canvasHeight / 2,
      20,
      view.canvasWidth / 2,
      view.canvasHeight / 2,
      Math.max(view.canvasWidth, view.canvasHeight) * 0.75
    );
    glow.addColorStop(0, "rgba(29, 90, 88, .1)");
    glow.addColorStop(1, "rgba(1, 9, 17, .25)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, view.canvasWidth, view.canvasHeight);
  }

  // 食物貼圖快取：每種顏色只畫一次，之後用 drawImage 繪製（比每幀建立漸層快很多）
  const FOOD_SPRITE_SIZE = 40;
  const foodSprites = new Map();

  function getFoodSprite(color) {
    let sprite = foodSprites.get(color);
    if (sprite) return sprite;
    sprite = document.createElement("canvas");
    sprite.width = FOOD_SPRITE_SIZE;
    sprite.height = FOOD_SPRITE_SIZE;
    const sctx = sprite.getContext("2d");
    const c = FOOD_SPRITE_SIZE / 2;
    const gradient = sctx.createRadialGradient(c - c * 0.3, c - c * 0.35, 0, c, c, c * 1.2);
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.25, color);
    gradient.addColorStop(1, shadeColor(color, -28));
    sctx.fillStyle = gradient;
    sctx.beginPath();
    sctx.arc(c, c, c - 1, 0, Math.PI * 2);
    sctx.fill();
    // 加強養分的亮邊與對比，讓較大的養分在深色地圖上更容易辨識。
    sctx.strokeStyle = "rgba(255, 255, 255, .78)";
    sctx.lineWidth = 2.2;
    sctx.stroke();
    foodSprites.set(color, sprite);
    return sprite;
  }

  function drawFood(food) {
    const size = food.radius * 2;
    ctx.drawImage(getFoodSprite(food.color), food.x - food.radius, food.y - food.radius, size, size);
  }

  function drawVirus(virus) {
    const radius = virus.radius;
    const displayState = getVirusDisplayState();
    const palettes = {
      "cannot-eat": {
        glow: "rgba(92, 231, 104, .35)",
        highlight: "#e1ffc1",
        middle: "#91ef7b",
        edge: "#319e55",
        stroke: "#d8ffc0",
        ring: "rgba(27, 116, 64, .56)"
      },
      "can-eat": {
        glow: "rgba(176, 112, 68, .42)",
        highlight: "#f7dfbf",
        middle: "#bd875c",
        edge: "#70452e",
        stroke: "#f1c79e",
        ring: "rgba(92, 49, 28, .62)"
      },
      "can-hide": {
        glow: "rgba(235, 246, 250, .52)",
        highlight: "#ffffff",
        middle: "#edf4f7",
        edge: "#aebfc8",
        stroke: "#ffffff",
        ring: "rgba(112, 137, 150, .55)"
      }
    };
    const palette = palettes[displayState] || palettes["cannot-eat"];
    ctx.save();
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 12;
    const spikes = 20;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i += 1) {
      const angle = -Math.PI / 2 + (Math.PI * 2 * i) / (spikes * 2);
      const r = i % 2 === 0 ? radius : radius * 0.79;
      const x = virus.x + Math.cos(angle) * r;
      const y = virus.y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const gradient = ctx.createRadialGradient(
      virus.x - radius * 0.28, virus.y - radius * 0.32, radius * 0.04,
      virus.x, virus.y, radius
    );
    gradient.addColorStop(0, palette.highlight);
    gradient.addColorStop(0.42, palette.middle);
    gradient.addColorStop(1, palette.edge);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = Math.max(1.8, radius * 0.075);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(virus.x, virus.y, radius * 0.43, 0, Math.PI * 2);
    ctx.strokeStyle = palette.ring;
    ctx.lineWidth = Math.max(1.4, radius * 0.055);
    ctx.stroke();
    ctx.restore();
  }

  function drawSkinArtwork(targetCtx, x, y, radius, skin) {
    if (!skin || isSolidSkin(skin)) return;
    const c = targetCtx;
    const p = skin.palette;
    const line = Math.max(1.6, radius * 0.055);
    c.save();
    c.beginPath();
    c.arc(x, y, radius * 0.93, 0, Math.PI * 2);
    c.clip();
    c.lineCap = "round";
    c.lineJoin = "round";

    const dot = (dx, dy, r, color, alpha = 0.9) => {
      c.globalAlpha = alpha;
      c.fillStyle = color;
      c.beginPath();
      c.arc(x + dx * radius, y + dy * radius, Math.max(1.2, r * radius), 0, Math.PI * 2);
      c.fill();
    };
    const path = (points, color, width = line, alpha = 0.82) => {
      c.globalAlpha = alpha;
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      points(c, radius, x, y);
      c.stroke();
    };

    switch (skin.pattern) {
      case "opal":
        [0.28, 0.48, 0.68].forEach((r, i) => {
          c.globalAlpha = 0.7 - i * 0.12;
          c.strokeStyle = p[(i + 1) % p.length];
          c.lineWidth = line * (1.5 - i * 0.2);
          c.beginPath(); c.arc(x, y, radius * r, i * 1.2, Math.PI * 1.8 + i * 1.2); c.stroke();
        });
        for (let i = 0; i < 7; i++) { const a = i * 2.399; dot(Math.cos(a) * .58, Math.sin(a) * .58, .045, p[i % 4]); }
        break;
      case "bubbles":
        for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .18 + (i % 3) * .13; const dx = Math.cos(a) * (.18 + (i % 2) * .28), dy = Math.sin(a) * (.18 + (i % 2) * .28); c.globalAlpha = .7; c.fillStyle = p[i % 4]; c.beginPath(); c.arc(x + dx * radius, y + dy * radius, radius * r * .45, 0, Math.PI * 2); c.fill(); c.globalAlpha = .8; c.strokeStyle = "rgba(255,255,255,.8)"; c.lineWidth = Math.max(1, radius * .025); c.stroke(); }
        break;
      case "stripes":
        for (let i = -3; i <= 3; i++) { c.globalAlpha = .78; c.strokeStyle = p[2]; c.lineWidth = radius * .13; c.beginPath(); c.moveTo(x + (i * .35 - .5) * radius, y - radius); c.quadraticCurveTo(x + (i * .35 + .15) * radius, y, x + (i * .35 - .08) * radius, y + radius); c.stroke(); }
        break;
      case "rosettes":
        for (let i = 0; i < 8; i++) { const a = i * 2.4, dx = Math.cos(a) * .53, dy = Math.sin(a) * .53; c.globalAlpha = .8; c.strokeStyle = p[2]; c.lineWidth = radius * .08; c.beginPath(); c.arc(x + dx * radius, y + dy * radius, radius * .12, 0, Math.PI * 2); c.stroke(); dot(dx, dy, .035, p[1]); }
        break;
      case "patches":
        [[-.38,-.27,.28,.34],[.36,-.31,.2,.27],[-.16,.38,.24,.2],[.48,.34,.17,.21]].forEach((v,i)=>{ c.globalAlpha=.92; c.fillStyle=p[1]; c.beginPath(); c.ellipse(x+v[0]*radius,y+v[1]*radius,v[2]*radius,v[3]*radius,(i-1)*.3,0,Math.PI*2); c.fill(); });
        c.globalAlpha=.55; c.strokeStyle=p[2]; c.lineWidth=line; c.beginPath(); c.arc(x,y,radius*.69,.15,2.9); c.stroke();
        break;
      case "tide":
        for(let i=-2;i<=2;i++){c.globalAlpha=.78;c.strokeStyle=p[(i+2)%4];c.lineWidth=line*1.35;c.beginPath();c.moveTo(x-radius,y+i*radius*.3);c.bezierCurveTo(x-radius*.45,y+(i*.3-.22)*radius,x-radius*.1,y+(i*.3+.22)*radius,x+radius*.28,y+i*radius*.3);c.bezierCurveTo(x+radius*.62,y+(i*.3-.2)*radius,x+radius*.78,y+i*radius*.3,x+radius,y+i*radius*.3);c.stroke();}
        break;
      case "nebula":
        for(let i=0;i<7;i++){const a=i*2.399, d=.32+(i%2)*.22; c.globalAlpha=.25;c.fillStyle=p[i%4];c.beginPath();c.arc(x+Math.cos(a)*d*radius,y+Math.sin(a)*d*radius,radius*(.18+(i%3)*.05),0,Math.PI*2);c.fill();}
        for(let i=0;i<3;i++){c.globalAlpha=.72;c.strokeStyle=p[(i+1)%4];c.lineWidth=line;c.beginPath();c.arc(x,y,radius*(.28+i*.18),i*.8,Math.PI*1.65+i*.8);c.stroke();}
        break;
      case "orbit":
        for(let i=0;i<3;i++){c.save();c.translate(x,y);c.rotate(i*Math.PI/3);c.globalAlpha=.8;c.strokeStyle=p[(i+1)%4];c.lineWidth=line;c.beginPath();c.ellipse(0,0,radius*(.35+i*.12),radius*(.72-i*.08),0,0,Math.PI*2);c.stroke();c.restore();dot(Math.cos(i*2.1)*.65,Math.sin(i*2.1)*.42,.075,p[(i+2)%4]);}
        dot(0,0,.16,p[3]);
        break;
      case "circuit":
        for(let i=0;i<6;i++){const yy=(i-2.5)*.25;c.globalAlpha=.88;c.strokeStyle=p[i%3];c.lineWidth=line;c.beginPath();c.moveTo(x-radius,y+yy*radius);c.lineTo(x-radius*.25,y+yy*radius);c.lineTo(x-radius*.1,y+(yy+.18)*radius);c.lineTo(x+radius*.72,y+(yy+.18)*radius);c.stroke();dot(.72,yy+.18,.045,p[3]);}
        break;
      case "hex":
        for(let row=-2;row<=2;row++)for(let col=-2;col<=2;col++){const hx=(col*.34+(row%2)*.17)*radius,hy=row*.3*radius;c.globalAlpha=.7;c.strokeStyle=p[(row+col+8)%3];c.lineWidth=line*.85;c.beginPath();for(let k=0;k<6;k++){const a=Math.PI/3*k;const px=x+hx+Math.cos(a)*radius*.17,py=y+hy+Math.sin(a)*radius*.17;k?c.lineTo(px,py):c.moveTo(px,py);}c.closePath();c.stroke();}
        break;
    }
    c.restore();
  }

  function drawCell(cell, name, isPlayer = false) {
    const radius = cell.radius;
    const skin = getSkinById(cell.skin);
    const solid = isSolidSkin(skin);
    const palette = skin.palette || [cell.color, shadeColor(cell.color, 28), shadeColor(cell.color, -24), "#ffffff"];
    const baseColor = palette[0] || cell.color;

    ctx.save();
    if (isPlayer) {
      ctx.shadowColor = `${baseColor}99`;
      ctx.shadowBlur = 22;
    }

    if (solid) {
      const gradient = ctx.createRadialGradient(
        cell.x - radius * 0.28,
        cell.y - radius * 0.3,
        radius * 0.08,
        cell.x,
        cell.y,
        radius * 1.06
      );
      gradient.addColorStop(0, palette[1] || shadeColor(baseColor, 26));
      gradient.addColorStop(0.58, baseColor);
      gradient.addColorStop(1, palette[2] || shadeColor(baseColor, -24));
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(cell.x, cell.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = palette[2] || shadeColor(baseColor, -30);
      ctx.lineWidth = isPlayer ? Math.max(3.2, radius * 0.045) : Math.max(2.4, radius * 0.04);
      ctx.stroke();
    } else {
      const gradient = ctx.createRadialGradient(
        cell.x - radius * 0.38,
        cell.y - radius * 0.43,
        radius * 0.035,
        cell.x,
        cell.y,
        radius * 1.12
      );
      gradient.addColorStop(0, "rgba(255, 255, 255, .98)");
      gradient.addColorStop(0.16, palette[3] || shadeColor(baseColor, 54));
      gradient.addColorStop(0.43, palette[1] || baseColor);
      gradient.addColorStop(0.76, baseColor);
      gradient.addColorStop(1, shadeColor(baseColor, -36));
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(cell.x, cell.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = palette[2] || (isPlayer ? "rgba(238, 255, 249, .8)" : "rgba(255, 255, 255, .48)");
      ctx.lineWidth = isPlayer ? 3.2 : 2.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cell.x, cell.y, radius * .84, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,.2)";
      ctx.lineWidth = Math.max(1, radius * .025);
      ctx.stroke();
      drawSkinArtwork(ctx, cell.x, cell.y, radius, skin);

      ctx.beginPath();
      ctx.ellipse(
        cell.x - radius * 0.24,
        cell.y - radius * 0.38,
        radius * 0.28,
        radius * 0.105,
        -0.58,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = "rgba(255, 255, 255, .34)";
      ctx.fill();
    }

    if (performance.now() < (cell.spawnProtectedUntil || 0)) {
      ctx.save();
      ctx.globalAlpha = 0.72 + Math.sin(performance.now() * 0.012) * 0.12;
      ctx.strokeStyle = "rgba(175, 247, 255, .98)";
      ctx.lineWidth = Math.max(2, radius * 0.045);
      ctx.setLineDash([Math.max(5, radius * 0.22), Math.max(3, radius * 0.12)]);
      ctx.beginPath();
      ctx.arc(cell.x, cell.y, radius + Math.max(5, radius * 0.1), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (radius > 20) {
      const fontSize = clamp(radius * 0.31, 12, 26);
      const nameY = cell.y + radius * 0.48;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(3, fontSize * 0.2);
      ctx.strokeStyle = "rgba(255, 255, 255, .58)";
      ctx.fillStyle = "rgba(5, 25, 34, .95)";
      ctx.font = `800 ${fontSize}px system-ui, "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
      ctx.strokeText(name, cell.x, nameY, radius * 1.65);
      ctx.fillText(name, cell.x, nameY, radius * 1.65);

      if (radius > 38) {
        const massSize = clamp(fontSize * 0.72, 10, 18);
        ctx.lineWidth = Math.max(3, massSize * 0.2);
        ctx.font = `700 ${massSize}px system-ui, sans-serif`;
        ctx.fillStyle = "rgba(5, 25, 34, .85)";
        ctx.strokeText(String(Math.floor(cell.mass)), cell.x, nameY + fontSize * 0.88);
        ctx.fillText(String(Math.floor(cell.mass)), cell.x, nameY + fontSize * 0.88);
      }
    }
    ctx.restore();
  }

  function drawEjectedMass(pellet) {
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = pellet.color;
    ctx.beginPath();
    ctx.arc(pellet.x, pellet.y, pellet.radius * 1.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(pellet.x, pellet.y, pellet.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawWorld() {
    drawBackground();

    ctx.save();
    ctx.translate(state.canvasWidth / 2, state.canvasHeight / 2);
    ctx.scale(state.zoom, state.zoom);
    ctx.translate(-state.camera.x, -state.camera.y);

    // 視野裁切：只繪製畫面內（含邊緣餘量）的物件
    const halfW = state.canvasWidth / state.zoom / 2;
    const halfH = state.canvasHeight / state.zoom / 2;
    const minX = state.camera.x - halfW;
    const maxX = state.camera.x + halfW;
    const minY = state.camera.y - halfH;
    const maxY = state.camera.y + halfH;
    const visible = (o, pad = 0) =>
      o.x + o.radius + pad >= minX && o.x - o.radius - pad <= maxX &&
      o.y + o.radius + pad >= minY && o.y - o.radius - pad <= maxY;

    for (const food of state.foods) if (visible(food)) drawFood(food);
    for (const pellet of state.ejectedMass) if (visible(pellet, 12)) drawEjectedMass(pellet);
    for (const bot of state.bots) if (visible(bot, 20)) drawCell(bot, bot.name);
    for (const piece of state.playerPieces) drawCell(piece, state.playerName, true);
    // 病毒畫在細胞上方：小細胞可躲在下方
    ctx.globalAlpha = 0.93;
    for (const virus of state.viruses) if (visible(virus, 20)) drawVirus(virus);
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  // 大廳背景：與遊戲場景相同的網格、食物與細胞，緩慢漂移
  const lobbyScene = {
    view: { canvasWidth: 0, canvasHeight: 0, zoom: 1, camera: { x: CONFIG.worldWidth / 2, y: CONFIG.worldHeight / 2 } },
    pixelRatio: 1,
    foods: [],
    viruses: [],
    cells: [],
    time: 0,
    lastAt: 0
  };

  function createLobbyScene() {
    const cx = CONFIG.worldWidth / 2;
    const cy = CONFIG.worldHeight / 2;
    lobbyScene.foods = Array.from({ length: CONFIG.foodCount }, createFood);
    lobbyScene.viruses = Array.from({ length: 10 }, () => createVirus());
    lobbyScene.cells = Array.from({ length: CONFIG.botCount }, (_, index) => {
      const cell = createBot(index);
      cell.mass = CONFIG.botMasses[index % CONFIG.botMasses.length];
      cell.radius = radiusFromMass(cell.mass);
      cell.x = cx + randomBetween(-900, 900);
      cell.y = cy + randomBetween(-600, 600);
      return cell;
    });
  }

  function resizeLobbyCanvas() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    lobbyScene.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    lobbyScene.view.canvasWidth = width;
    lobbyScene.view.canvasHeight = height;
    dom.lobbyCanvas.width = Math.round(width * lobbyScene.pixelRatio);
    dom.lobbyCanvas.height = Math.round(height * lobbyScene.pixelRatio);
    lobbyCtx.setTransform(lobbyScene.pixelRatio, 0, 0, lobbyScene.pixelRatio, 0, 0);
  }

  function updateLobbyScene(dt) {
    const view = lobbyScene.view;
    lobbyScene.time += dt;
    const ampX = clamp(CONFIG.worldWidth / 2 - view.canvasWidth / 2 - 40, 0, 520);
    const ampY = clamp(CONFIG.worldHeight / 2 - view.canvasHeight / 2 - 40, 0, 320);
    view.camera.x = CONFIG.worldWidth / 2 + Math.sin(lobbyScene.time * 0.09) * ampX;
    view.camera.y = CONFIG.worldHeight / 2 + Math.cos(lobbyScene.time * 0.07) * ampY;

    const minX = CONFIG.worldWidth / 2 - 1100;
    const maxX = CONFIG.worldWidth / 2 + 1100;
    const minY = CONFIG.worldHeight / 2 - 800;
    const maxY = CONFIG.worldHeight / 2 + 800;
    lobbyScene.cells.forEach(cell => {
      cell.wanderAngle += randomBetween(-1, 1) * dt;
      cell.x += Math.cos(cell.wanderAngle) * CONFIG.botSpeed * 0.35 * dt;
      cell.y += Math.sin(cell.wanderAngle) * CONFIG.botSpeed * 0.35 * dt;
      if (cell.x < minX || cell.x > maxX || cell.y < minY || cell.y > maxY) {
        cell.x = clamp(cell.x, minX, maxX);
        cell.y = clamp(cell.y, minY, maxY);
        cell.wanderAngle += Math.PI;
      }
    });
  }

  function renderLobby() {
    const view = lobbyScene.view;
    ctx = lobbyCtx;
    drawBackground(view);
    ctx.save();
    ctx.translate(view.canvasWidth / 2 - view.camera.x, view.canvasHeight / 2 - view.camera.y);
    const lMinX = view.camera.x - view.canvasWidth / 2;
    const lMaxX = view.camera.x + view.canvasWidth / 2;
    const lMinY = view.camera.y - view.canvasHeight / 2;
    const lMaxY = view.camera.y + view.canvasHeight / 2;
    const lobbyVisible = (o, pad = 0) =>
      o.x + o.radius + pad >= lMinX && o.x - o.radius - pad <= lMaxX &&
      o.y + o.radius + pad >= lMinY && o.y - o.radius - pad <= lMaxY;
    for (const food of lobbyScene.foods) if (lobbyVisible(food)) drawFood(food);
    for (const virus of lobbyScene.viruses) if (lobbyVisible(virus, 20)) drawVirus(virus);
    for (const cell of lobbyScene.cells) if (lobbyVisible(cell, 20)) drawCell(cell, cell.name);
    ctx.restore();
    ctx = gameCtx;
  }

  function renderFrame() {
    if (dom.gameScreen.hidden) return;
    drawWorld();
  }

  // 輸入
  function updatePointerFromEvent(event) {
    if (MH && event.pointerType === "touch" && !MH.touchOn()) return;
    const rect = dom.canvas.getBoundingClientRect();
    state.pointer.sx = event.clientX - rect.left;
    state.pointer.sy = event.clientY - rect.top;
    state.pointer.active = true;
  }

  function handleKeyDown(event) {
    if (buyResolve) {
      if (event.key === "Escape") closeBuyDialog(false);
      return;
    }
    if (event.key === "Escape") {
      if (dom.skinModal && !dom.skinModal.hidden) {
        closeSkinModal();
        return;
      }
      if (!dom.gameScreen.hidden && !dom.resultOverlay.hidden) return;
      pause();
      return;
    }
    if (dom.skinModal && !dom.skinModal.hidden) return;

    if (dom.gameScreen.hidden || !state.gameActive || state.paused) return;
    if (MH && !MH.kbdOn()) return;

    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) splitPlayer(1);
      return;
    }

    const key = event.key.toLowerCase();
    if (key === "q") {
      if (!event.repeat) splitPlayer(2);
      return;
    }
    if (key === "r") {
      if (!event.repeat) splitPlayer(3);
      return;
    }
    if (event.key === "Control") {
      if (!event.repeat) splitPlayer(4);
      return;
    }
    if (key === "w") {
      if (!event.repeat) ejectMass();
      return;
    }
    if (key === "e") {
      state.ejectHeld = true;
      return;
    }

    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      state.keys.add(event.key);
    }
  }

  function handleKeyUp(event) {
    state.keys.delete(event.key);
    if (event.key.toLowerCase() === "e") state.ejectHeld = false;
  }

  function handleVisibilityChange() {
    if (document.hidden && state.gameActive && !state.paused) {
      pause(true);
    }
  }

  function handlePageHide() {
    if (state.gameActive || state.runBestMass > 0) {
      submitHubScore(getRunScore());
    }
  }

  // 啟動
  function bindEvents() {
    dom.skinPickerButton.addEventListener("click", openSkinModal);
    dom.closeSkinModal.addEventListener("click", closeSkinModal);
    dom.skinModal.addEventListener("click", event => {
      if (event.target === dom.skinModal) closeSkinModal();
    });
    if (dom.skinCategoryTabs) {
      dom.skinCategoryTabs.forEach(tab => {
        tab.addEventListener("click", () => {
          state.skinCategoryFilter = tab.dataset.skinCategory || tab.dataset.skinTab || "all";
          renderSkinCatalog();
        });
      });
    }

    dom.modeOptions.forEach(button => {
      button.addEventListener("click", () => {
        if (button.disabled) return;
        state.gameMode = button.dataset.mode;
        updateModeSelection();
        // 多人場需要登入：未登入先跳出登入提示，取消就回到練習場
        if (state.gameMode === "multiplayer" && window.AgarGate) {
          window.AgarGate.require({
            onLogin: updateModeSelection,
            onCancel: () => { state.gameMode = "practice"; updateModeSelection(); }
          });
        }
      });
    });

    dom.difficultyOptions.forEach(button => {
      button.addEventListener("click", () => {
        if (!DIFFICULTIES[button.dataset.difficulty]) return;
        state.difficulty = button.dataset.difficulty;
        updateDifficultySelection();
        saveProfile();
      });
    });

    dom.buyOk.addEventListener("click", () => closeBuyDialog(true));
    dom.buyCancel.addEventListener("click", () => closeBuyDialog(false));
    dom.buyOverlay.addEventListener("click", event => {
      if (event.target === dom.buyOverlay) closeBuyDialog(false);
    });
    dom.playButton.addEventListener("click", requestStart);
    dom.exitButton.addEventListener("click", exitToLobby);
    dom.pauseButton.addEventListener("click", () => pause());
    dom.resumeButton.addEventListener("click", () => pause(false));
    dom.pauseExitButton.addEventListener("click", exitToLobby);
    dom.restartButton.addEventListener("click", requestStart);
    dom.resultExitButton.addEventListener("click", exitToLobby);
    dom.splitButton.addEventListener("click", splitPlayer);
    dom.ejectButton.addEventListener("click", ejectMass);

    dom.canvas.addEventListener("pointermove", updatePointerFromEvent);
    dom.canvas.addEventListener("pointerdown", event => {
      updatePointerFromEvent(event);
      if (event.pointerType === "touch") event.preventDefault();
    });
    dom.canvas.addEventListener("contextmenu", event => event.preventDefault());

    // 多人場畫面通知：登入提示按了取消 / 中途登出 → 回到練習場
    document.addEventListener("agar:mp-exit", () => {
      state.gameMode = "practice";
      updateModeSelection();
    });

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("resize", resizeLobbyCanvas);
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  function frame(timestamp) {
    if (state.gameActive && !state.paused) {
      const delta = state.lastFrameAt ? Math.min((timestamp - state.lastFrameAt) / 1000, 0.04) : 0;
      state.lastFrameAt = timestamp;
      if (delta > 0) updateGame(delta);
    } else {
      state.lastFrameAt = 0;
    }

    if (!dom.lobby.hidden && !document.hidden && !(dom.skinModal && !dom.skinModal.hidden)) {
      const lobbyDelta = lobbyScene.lastAt ? Math.min((timestamp - lobbyScene.lastAt) / 1000, 0.05) : 0;
      lobbyScene.lastAt = timestamp;
      if (!REDUCED_MOTION.matches) updateLobbyScene(lobbyDelta);
      renderLobby();
    } else {
      lobbyScene.lastAt = 0;
    }

    renderFrame();
    window.requestAnimationFrame(frame);
  }

  function initialize() {
    loadLocalData();
    state.playerName = getPlayerName();
    updateBalance();
    initializeHub();
    updateSoundControls();
    bindEvents();
    resizeCanvas();
    resizeLobbyCanvas();
    createLobbyScene();
    updateLeaderboard();
    window.requestAnimationFrame(frame);
  }

  initialize();
})();
