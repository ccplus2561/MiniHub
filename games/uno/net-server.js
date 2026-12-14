(() => {
  "use strict";

  /*
   * 多人UNO 真伺服器連線（取代原本的 mock-server.js）
   * ------------------------------------------------------------
   * 後端：Firestore（透過大廳 parent 的 MiniHubAuth.uno，見 js/firebase.js）
   *   games/uno/rooms/{房號}            公開牌桌
   *   games/uno/rooms/{房號}/priv/{uid}  自己的手牌 / 道具
   *   games/uno/rooms/{房號}/priv/_deck  牌堆
   * 每個操作 = 一次交易：讀房間 →（依需要）讀手牌與牌堆 → 套用規則 → 寫回。
   * 所有玩家即時監聽同一份文件，所以畫面一定一致。
   *
   * transport 介面與舊的假伺服器相同：getState() / send(action) / subscribe(fn) / close()
   */

  const P = window.UnoProtocol;
  const { ACTIONS: A, EVENTS: E } = P;

  const TURN_SECONDS = 30;
  const MIN_PLAYERS = 2;       // 對局中少於這個人數就結束
  const MIN_TO_START = 3;      // 開始遊戲所需人數（含房主）
  const HAND_SIZE = 7;         // 每人起始手牌
  const MAX_PLAYERS = 10;      // 人數上限（含房主）＝座位數
  const WIN_SCORE = 500;
  // 房主可調整的遊戲設定，預設全部關閉
  // 四種道具卡各自獨立開關（舊房間的 items=true 視為四種全開）
  const ITEM_OPT = { draw_ten: "itemDrawTen", mirror_shield: "itemMirrorShield", rotation: "itemRotation", swap_hand: "itemSwapHand" };
  const OPT_KEYS = [...Object.values(ITEM_OPT), "stack", "multiSkip", "multiReverse", "noActionFinish", "hint", "drawPlay"];
  const optsOf = room => {
    const raw = room.opts || {};
    const legacy = raw.items === true && !Object.values(ITEM_OPT).some(k => k in raw);
    return Object.fromEntries(OPT_KEYS.map(k => [k, legacy && Object.values(ITEM_OPT).includes(k) ? true : Boolean(raw[k])]));
  };
  // 開局誰先出牌：random = 電腦隨機、seat = 房主指定座位（座位編號 0–9）
  const normFirst = raw => ({
    mode: raw && raw.mode === "seat" ? "seat" : "random",
    seat: raw && Number.isInteger(raw.seat) && raw.seat >= 0 && raw.seat < 10 ? raw.seat : 0
  });
  const enabledItems = room => { const o = optsOf(room); return Object.keys(ITEM_OPT).filter(k => o[ITEM_OPT[k]]); };
  const HB_MS = 25000;        // 心跳間隔
  const STALE_MS = 70000;     // 超過這麼久沒心跳 = 顯示斷線
  const GRACE_MS = 10000;      // 輪到別人且超時後，多等幾秒才代為出牌
  const EVENT_KEEP = 12;
  const HISTORY_KEEP = 10;   // 出牌紀錄保留幾張
  const ITEM_START = { draw_ten: 0, mirror_shield: 0, rotation: 0, swap_hand: 0 };   // 道具只靠牌堆裡唯一的那張道具卡取得
  const MAX_SPECTATORS = 20;     // 觀摩人數上限
  const SPEC_STALE_MS = 300000;  // 觀摩者超過這麼久沒心跳就請出房間
  const DISPUTE_MS = 25000;   // 被駁回後等多久，玩家沒按「收回」就自動收回
  const WAIT_MS = 8000;
  const OP_MS = 10000;
  const RETRY_MS = 1500;

  const P_ = (() => { try { return parent !== window && parent.document ? parent : null; } catch (e) { return null; } })();
  const api = () => { try { return P_ && P_.MiniHubAuth && P_.MiniHubAuth.uno; } catch (e) { return null; } };
  const cloud = () => { const a = api(); return a && a.on() ? a : null; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clone = o => JSON.parse(JSON.stringify(o));

  async function ready(waitMs = WAIT_MS) {
    const t = Date.now();
    let c = cloud();
    while (!c && Date.now() - t < waitMs) { await sleep(200); c = cloud(); }
    return c;
  }
  async function run(fn, opMs = OP_MS, waitMs = WAIT_MS) {
    const c = await ready(waitMs);
    if (!c) { const e = new Error("offline"); e.code = "offline"; throw e; }
    return Promise.race([fn(c), sleep(opMs).then(() => { const e = new Error("timeout"); e.code = "timeout"; throw e; })]);
  }
  // 即時監聽：尚未登入 / SDK 未載入時等待；連線中斷或權限錯誤時自動重試
  function watch(start) {
    let off = null, dead = false, timer = 0;
    const stop = () => { if (off) { try { off(); } catch (e) { /* 忽略 */ } off = null; } };
    function attach() {
      clearTimeout(timer);
      if (dead || off) return;
      const c = cloud();
      let u = null;
      if (c) { try { u = start(c, () => { stop(); if (!dead) timer = setTimeout(attach, RETRY_MS); }); } catch (e) { u = null; } }
      if (u) off = u; else if (!dead) timer = setTimeout(attach, RETRY_MS);
    }
    attach();
    return () => { dead = true; clearTimeout(timer); stop(); };
  }
  function errCode(e) {
    const code = String((e && e.code) || "");
    if (/permission-denied|unauthenticated/.test(code)) return "perm";
    return "network";
  }
  const safe = fn => async (...a) => {
    try { return await fn(...a); } catch (e) {
      try { console.error("[UNO online]", e && e.code, e && e.message); } catch (x) { /* 忽略 */ }
      return { ok: false, error: errCode(e), code: String((e && (e.code || e.message)) || "") };
    }
  };

  // ===== 身份 =====
  function me() {
    let p = {};
    try { p = (window.MiniHub && MiniHub.player()) || {}; } catch (e) { /* 忽略 */ }
    if (p.loggedIn && p.uid) return { uid: p.uid, name: Array.from(String(p.name || p.displayName || "玩家").trim()).slice(0, 16).join("") || "玩家" };
    return { uid: "", name: "" };
  }

  async function hashPass(pass, salt) {
    const text = "uno|" + salt + "|" + pass;
    try {
      if (window.crypto && crypto.subtle) {
        const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
      }
    } catch (e) { /* 改用備援 */ }
    let h1 = 5381, h2 = 52711;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = ((h1 * 33) ^ c) >>> 0; h2 = ((h2 * 31) + c) >>> 0; }
    return "f" + h1.toString(16) + h2.toString(16);
  }
  const randomSalt = () => Array.from({ length: 12 }, () => Math.floor(Math.random() * 10)).join("");

  // ================================
  // 規則引擎：全部是對 ctx 的純函式，在交易裡執行
  // ================================
  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  // 牌組組成（每種牌的張數）：
  //   數字0：四色各1；數字1~9：四色各2；skip / reverse / plus2：四色各2；wild、wild_draw4：各4；道具：全場只有1張
  const isItemCard = face => String(face).startsWith("item_");
  function deckFaces(room) {
    const d = [];
    P.COLORS.forEach(color => {
      d.push(`num0_${color}`);
      for (let n = 1; n <= 9; n += 1) d.push(`num${n}_${color}`, `num${n}_${color}`);
      ["skip", "reverse", "plus2"].forEach(kind => d.push(`${kind}_${color}`, `${kind}_${color}`));
    });
    for (let i = 0; i < 4; i += 1) d.push("wild", "wild_draw4");
    const items = enabledItems(room);   // 道具卡：有開啟任一道具才放入，種類隨機
    if (items.length) d.push(`item_${items[Math.floor(Math.random() * items.length)]}`);
    return d;
  }
  // 每張牌在本回合有唯一 id（c0、c1…），牌從牌堆 → 手牌 → 棄牌堆 → 重洗都帶著同一個 id
  function buildDeck(room) {
    const cards = shuffle(deckFaces(room)).map((face, i) => ({ id: `c${i}`, face }));
    return { draw: cards, discard: [], gone: [], n: cards.length, total: cards.length };
  }
  // 舊版牌堆存的是字串，讀進來時補成 { id, face }
  function normDeck(d) {
    let fixed = false;
    ["draw", "discard"].forEach(k => {
      d[k] = (d[k] || []).map(c => { if (typeof c === "string") { fixed = true; return { id: `c${d.n++}`, face: c }; } return c; });
    });
    if (!d.gone) { d.gone = []; fixed = true; }
    return fixed;
  }
  // 對帳：牌堆 + 棄牌 + 桌面 + 所有手牌 + 已轉成道具的牌，id 不可重複，張數與種類要和牌組規格完全一致
  function auditCards(ctx) {
    const r = ctx.room, d = ctx.deck;
    const all = [...d.draw, ...d.discard, ...(d.gone || [])];
    if (r.table) all.push(r.table.topCard);
    r.players.forEach(p => { const pr = ctx.priv[p.id]; if (pr) all.push(...pr.hand); });
    if (new Set(all.map(c => c.id)).size !== all.length) return "牌 id 重複";
    const count = list => list.reduce((m, f) => { const k = isItemCard(f) ? "item" : f; m[k] = (m[k] || 0) + 1; return m; }, {});
    const want = count(deckFaces(r)), got = count(all.map(c => c.face));
    const keys = new Set([...Object.keys(want), ...Object.keys(got)]);
    for (const k of keys) if ((want[k] || 0) !== (got[k] || 0)) return `牌數不符：${k}`;
    return null;
  }

  // 座位：等待中固定 MAX_PLAYERS 個座位，players 陣列永遠依座位編號排序（出牌順序 = 座位順序）
  function seatMapOf(players) {
    const used = new Set(), map = new Map();
    players.forEach(p => { if (Number.isInteger(p.seat) && p.seat >= 0 && p.seat < MAX_PLAYERS && !used.has(p.seat)) { used.add(p.seat); map.set(p, p.seat); } });
    players.forEach(p => { if (!map.has(p)) { let s = 0; while (used.has(s)) s += 1; used.add(s); map.set(p, s); } });
    return map;
  }
  function normSeats(room) { seatMapOf(room.players).forEach((seat, p) => { p.seat = seat; }); }
  function sortSeats(room) { room.players.sort((a, b) => a.seat - b.seat); }
  function dropSwaps(room, id) {
    if (!room.swaps) return;
    delete room.swaps[id];
    Object.keys(room.swaps).forEach(k => { if (room.swaps[k] && room.swaps[k].to === id) delete room.swaps[k]; });
  }
  const idxOf = (room, id) => room.players.findIndex(p => p.id === id);
  const isBot = p => Boolean(p && p.bot);
  const humansOf = room => room.players.filter(p => !isBot(p));
  // 可以開始 / 再開一局的人：房主；房主不在房內時由第一位真人代理（電腦不能代理）
  const starterOf = room => (idxOf(room, room.hostId) >= 0 || !room.players.length ? room.hostId : (humansOf(room)[0] || room.players[0]).id);
  const nameOf = (room, id) => { const p = room.players.find(x => x.id === id); return p ? p.name : "玩家"; };
  const privOf = (ctx, uid) => (ctx.priv[uid] || (ctx.priv[uid] = { hand: [], items: {}, hv: 0 }));
  // 已出完牌的玩家（名次記在 table.finished，依出完順序）：不再輪到、不能當道具目標，但座位與連線仍保留
  const isDone = (room, id) => Boolean(room.table && (room.table.finished || []).includes(id));
  const activeOf = room => room.players.filter(p => !isDone(room, p.id));
  // 依目前方向往後數 steps 位「還在玩」的玩家（自動跳過已出完牌的人）
  const stepIdx = (room, from, steps) => {
    const n = room.players.length, dir = room.table.direction;
    let i = from;
    for (let k = 0; k < steps; k += 1) {
      let guard = 0;
      do { i = ((i + dir) % n + n) % n; guard += 1; } while (isDone(room, room.players[i].id) && guard <= n);
    }
    return i;
  };

  function ev(ctx, event) {
    const r = ctx.room;
    r.evN = (r.evN || 0) + 1;
    r.events = (r.events || []).concat({ ...event, n: r.evN }).slice(-EVENT_KEEP);
  }
  // 手牌有變動：版本 +1（介面等「手牌版本 = 房間版本」才畫，避免兩份文件不同步）
  function touch(ctx, uid) {
    const pl = ctx.room.players[idxOf(ctx.room, uid)];
    const pr = privOf(ctx, uid);
    if (!pl) return;
    pl.hv = (pl.hv || 0) + 1;
    pr.hv = pl.hv;
    pl.handCount = pr.hand.length;
    ctx.dirty.add(uid);
  }
  const ITEM_NAMES = { draw_ten: "抽十張", mirror_shield: "鏡面護盾", rotation: "輪轉", swap_hand: "交換手牌" };
  // 抽到唯一的道具卡：不進手牌，直接變成一個道具，再多抽一張補滿
  function claimItem(ctx, uid, card) {
    const key = card.face.slice(5), pr = privOf(ctx, uid);
    pr.items = pr.items || {};
    pr.items[key] = (pr.items[key] || 0) + 1;
    ctx.deck.gone.push(card);
    ctx.dirty.add(uid);
    ev(ctx, { type: E.NOTICE, text: `${nameOf(ctx.room, uid)} 抽到道具卡「${ITEM_NAMES[key] || key}」！` });
  }
  // 牌堆抽完：只洗「棄牌堆」。桌上最上面那張、所有玩家手上的牌（已讀到的）一律不放回去，id 也去重
  function reshuffle(ctx) {
    const d = ctx.deck, r = ctx.room;
    const held = new Set();
    if (r.table && r.table.topCard) held.add(r.table.topCard.id);
    Object.keys(ctx.priv).forEach(u => { const pr = ctx.priv[u]; if (pr) pr.hand.forEach(c => held.add(c.id)); });
    d.draw.forEach(c => held.add(c.id));
    const seen = new Set();
    d.draw = shuffle(d.discard.filter(c => !held.has(c.id) && !seen.has(c.id) && seen.add(c.id)));
    d.discard = [];
    ev(ctx, { type: E.NOTICE, text: "牌堆用完了，已把棄牌重新洗牌" });
  }
  function give(ctx, uid, count) {
    const d = ctx.deck, pr = privOf(ctx, uid);
    let got = 0;
    while (got < count) {
      if (!d.draw.length && d.discard.length) reshuffle(ctx);
      if (!d.draw.length) break;
      const card = d.draw.pop();
      if (isItemCard(card.face)) { claimItem(ctx, uid, card); continue; }
      pr.hand.push(card);
      got += 1;
    }
    ctx.deckDirty = true;
    if (ctx.room.table) ctx.room.table.drawPileCount = d.draw.length;
    return got;
  }
  function drawCards(ctx, uid, count) {
    const got = give(ctx, uid, count);
    const pl = ctx.room.players[idxOf(ctx.room, uid)];
    if (pl) pl.saidUno = false;
    touch(ctx, uid);
    if (got) ev(ctx, { type: E.CARD_DRAWN, playerId: uid, count: got });
    return got;
  }
  // 懲罰（+2、+4、抽十張）：對方有鏡面護盾就反彈給出牌的人
  function penalize(ctx, targetId, count, byId) {
    const pr = ctx.priv[targetId];
    if (pr && pr.shield && byId && byId !== targetId) {
      pr.shield = false;
      ctx.dirty.add(targetId);
      ev(ctx, { type: E.NOTICE, text: `${nameOf(ctx.room, targetId)} 的鏡面護盾把懲罰反彈給 ${nameOf(ctx.room, byId)}！` });
      drawCards(ctx, byId, count);
    } else {
      drawCards(ctx, targetId, count);
    }
  }
  const isPlusCard = face => ["plus2", "wild_draw4"].includes(P.cardSymbol(face));
  function canPlay(room, face, handSize) {
    const table = room.table;
    if (optsOf(room).noActionFinish && handSize === 1 && !face.startsWith("num")) return false;
    if (table.pending) return isPlusCard(face);   // 疊加中：只能接 +2 / +4
    return face.startsWith("wild") || P.cardColor(face) === table.currentColor || P.cardSymbol(face) === P.cardSymbol(table.topCard.face);
  }
  // 承受累積的懲罰
  function takePending(ctx, uid) {
    const t = ctx.room.table, count = t.pending, by = t.pendingBy || null;
    t.pending = 0;
    t.pendingBy = null;
    penalize(ctx, uid, count, by);
  }

  function setTurn(ctx, steps) {
    const r = ctx.room, t = r.table;
    t.turnPlayerId = r.players[stepIdx(r, idxOf(r, t.turnPlayerId), steps)].id;
    t.turnStartedAt = Date.now();
    t.drew = false;
  }

  // 套用牌效果，回傳要前進幾位
  function applyCard(ctx, uid, card, chosenColor, count) {
    const r = ctx.room, t = r.table;
    ctx.deck.discard.push({ id: t.topCard.id, face: t.topCard.face });
    ctx.deckDirty = true;
    t.topCard = { id: card.id, face: card.face };
    t.currentColor = P.cardColor(card.face) || chosenColor;
    const symbol = P.cardSymbol(card.face);
    if (symbol === "reverse" && activeOf(r).length > 2) { if (count % 2) t.direction *= -1; return 1; }
    if (symbol === "skip" || symbol === "reverse") return count + 1;
    if (symbol === "plus2" || symbol === "wild_draw4") {
      if (optsOf(r).stack) {
        t.pending = (t.pending || 0) + (symbol === "plus2" ? 2 : 4);
        t.pendingBy = uid;
        ev(ctx, { type: E.NOTICE, text: `懲罰累積 +${t.pending}` });
        return 1;
      }
      const next = r.players[stepIdx(r, idxOf(r, uid), 1)].id;
      penalize(ctx, next, symbol === "plus2" ? 2 : 4, uid);
      return 2;
    }
    return 1;
  }

  // 第一名的得分：「第一位出完牌的那一刻」其他人剩牌 × 10（沒人剩牌 = 85）。
  // 先記在 table.firstFinish，回合真正結束（或房主中途結束遊戲）時才一次計入總分，這樣第一名被駁回收回時不會多算
  function bankScore(ctx, fallbackWinner) {
    const r = ctx.room, t = r.table;
    r.totals = r.totals || {}; r.wins = r.wins || {};
    let id = null, gained = 0;
    if (t && t.firstFinish) { id = t.firstFinish.id; gained = t.firstFinish.gained; t.firstFinish = null; }
    else if (fallbackWinner) {   // 沒有人出完牌就結束（例如其他人都離開）：贏家 = 最後留下的人
      id = fallbackWinner.id;
      gained = r.players.filter(p => p !== fallbackWinner).reduce((sum, p) => sum + (p.handCount || 0) * 10, 0) || 85;
    } else return null;
    r.totals[id] = (r.totals[id] || 0) + gained;
    r.wins[id] = (r.wins[id] || 0) + 1;
    return { id, gained };
  }

  // 回合結束：名次 = 出完牌的順序，最後還在玩的人依剩牌數排在後面
  function finishRound(ctx, forceKind, forceWinnerId) {
    const r = ctx.room, t = r.table || {};
    const left = p => p.handCount || 0;
    const done = (t.finished || []).map(id => r.players.find(p => p.id === id)).filter(Boolean);
    const rest = r.players.filter(p => !done.includes(p)).sort((a, b) => left(a) - left(b));
    const order = [...done, ...rest];
    const first = (forceWinnerId && r.players.find(p => p.id === forceWinnerId)) || order[0] || r.players[0];
    const banked = bankScore(ctx, first);
    const winner = r.players.find(p => p.id === banked.id) || first;
    const kind = forceKind || (r.totals[banked.id] >= WIN_SCORE ? "game" : "round");
    const ordered = kind === "game"
      ? [...r.players].sort((a, b) => (b === winner) - (a === winner) || (r.totals[b.id] || 0) - (r.totals[a.id] || 0))
      : order;
    r.results = {
      kind, round: r.round, winnerId: winner.id,
      rows: ordered.map((p, i) => ({
        playerId: p.id, rank: i + 1, cardsLeft: done.includes(p) ? 0 : left(p), roundScore: p.id === banked.id ? banked.gained : 0,
        totalScore: r.totals[p.id] || 0, wins: r.wins[p.id] || 0
      }))
    };
    r.phase = kind === "game" ? "gameEnd" : "roundEnd";
    r.paused = false; r.autoPaused = false;
  }
  // 玩家出完牌：記名次、退出出牌順序；只剩一位還在玩時整個回合結束。回傳 true = 回合已結束
  function finishPlayer(ctx, uid) {
    const r = ctx.room, t = r.table, pr = privOf(ctx, uid);
    if (pr.hand.length) {   // 例如累積懲罰被護盾反彈回來：這些牌丟回棄牌堆，名次不受影響
      ctx.deck.discard.push(...pr.hand.map(c => ({ id: c.id, face: c.face })));
      ctx.deckDirty = true;
      pr.hand = [];
      touch(ctx, uid);
    }
    t.finished = t.finished || [];
    if (!t.finished.length && !t.firstFinish) {
      t.firstFinish = { id: uid, gained: r.players.filter(p => p.id !== uid).reduce((sum, p) => sum + (p.handCount || 0) * 10, 0) || 85 };
    }
    t.finished.push(uid);
    ev(ctx, { type: E.NOTICE, text: `${nameOf(r, uid)} 第 ${t.finished.length} 名出完牌！` });
    if (activeOf(r).length <= 1) { finishRound(ctx); return true; }
    return false;
  }
  // 房主結束遊戲：有人得過分 → 依目前總分結算；還沒有人得分 → 直接回等待室
  function endGame(ctx) {
    const r = ctx.room;
    r.paused = false; r.autoPaused = false;
    if (r.table) { r.table.lastPlay = null; r.table.dispute = null; }
    r.totals = r.totals || {}; r.wins = r.wins || {};
    bankScore(ctx, null);   // 本回合已有人出完牌：他的得分算進去
    if (!Object.values(r.totals).some(v => v > 0)) {
      r.phase = "waiting"; r.round = 0; r.table = null; r.results = null; r.totals = {}; r.wins = {};
      r.players.forEach(p => { p.handCount = 0; p.saidUno = false; p.isReady = false; p.hv = (p.hv || 0) + 1; ctx.priv[p.id] = null; ctx.dirty.add(p.id); });
      ev(ctx, { type: E.NOTICE, text: "房主結束了遊戲，回到等待室" });
      return true;
    }
    const ordered = [...r.players].sort((a, b) => (r.totals[b.id] || 0) - (r.totals[a.id] || 0));
    r.results = {
      kind: "game", round: r.round, winnerId: ordered[0].id,
      rows: ordered.map((p, i) => ({ playerId: p.id, rank: i + 1, cardsLeft: p.handCount || 0, roundScore: 0, totalScore: r.totals[p.id] || 0, wins: r.wins[p.id] || 0 }))
    };
    r.phase = "gameEnd";
    ev(ctx, { type: E.NOTICE, text: "房主結束了遊戲，依目前總分結算" });
    return true;
  }

  function dealRound(ctx, resetItems) {
    const r = ctx.room;
    // 第一回合依房主設定決定誰先出牌（預設電腦隨機）；之後的回合維持隨機。方向一律從順時針開始
    const first = normFirst(r.first);
    const starter = r.round === 0 && first.mode === "seat" ? r.players.find(p => p.seat === first.seat) : null;
    ctx.deck = buildDeck(r);
    ctx.deckDirty = true;
    r.phase = "playing";
    r.paused = false; r.autoPaused = false;
    r.round += 1;
    r.results = null;
    // 開局桌上的牌：強制只能是數字牌（從牌堆裡隨機挑一張，不會被發進任何人手裡）
    const nums = ctx.deck.draw.map((c, i) => (c.face.startsWith("num") ? i : -1)).filter(i => i >= 0);
    const start = ctx.deck.draw.splice(nums[Math.floor(Math.random() * nums.length)], 1)[0];
    // 電腦隨機：擲一顆「面數 = 人數」的骰子，點數 k = 依座位順序的第 k 位玩家先出牌
    const rolled = starter ? null : Math.floor(Math.random() * r.players.length);
    r.table = {
      topCard: { id: start.id, face: start.face }, currentColor: P.cardColor(start.face), direction: 1,
      turnPlayerId: (starter || r.players[rolled]).id,
      turnSeconds: TURN_SECONDS, turnStartedAt: Date.now(), drawPileCount: 0, drew: false,
      finished: [], firstFinish: null,   // 出完牌的名次（依順序）、第一名的待入帳得分
      history: [{ face: start.face, by: null, color: P.cardColor(start.face) }]   // 出牌紀錄（最近 10 張，最後一筆 = 桌上這張）
    };
    // 每人從洗好的牌堆依序拿 7 張（同一副牌、同一個交易，所以不可能重複）
    r.players.forEach(p => {
      const old = ctx.priv[p.id];
      ctx.priv[p.id] = { hand: [], items: resetItems || !old ? { ...ITEM_START } : old.items, hv: p.hv || 0 };
      p.saidUno = false;
      give(ctx, p.id, HAND_SIZE);
      touch(ctx, p.id);
    });
    r.table.drawPileCount = ctx.deck.draw.length;
    const bad = auditCards(ctx);
    if (bad) return { error: "deck_error", message: `發牌檢查失敗（${bad}），請再按一次開始` };
    if (rolled !== null) r.table.rollAt = r.table.turnStartedAt;   // 讓電腦等骰子動畫播完再出牌
    ev(ctx, { type: E.DEALT, round: r.round, ...(rolled !== null ? { roll: { sides: r.players.length, value: rolled + 1, playerId: r.players[rolled].id } } : {}) });
    return true;
  }

  // 離開房間（對局中 = 棄權）
  function leaveRoom(ctx, uid) {
    const r = ctx.room, i = idxOf(r, uid);
    if (i < 0) return null;
    const pl = r.players[i];
    const wasTurn = Boolean(r.table && r.phase === "playing" && r.table.turnPlayerId === uid);
    const nextId = wasTurn ? r.players[stepIdx(r, i, 1)].id : null;
    if (ctx.deck && ctx.priv[uid]) { ctx.deck.discard.push(...ctx.priv[uid].hand.map(c => ({ id: c.id, face: c.face }))); ctx.deckDirty = true; }
    ctx.priv[uid] = null;
    ctx.dirty.add(uid);
    r.players.splice(i, 1);
    dropSwaps(r, uid);
    r.memberUids = (r.memberUids || []).filter(u => u !== uid);
    ev(ctx, { type: E.PLAYER_LEFT, playerId: uid, name: pl.name });
    if (r.table && r.table.pendingBy === uid) r.table.pendingBy = null;
    if (r.table) { r.table.lastPlay = null; r.table.dispute = null; }
    // 房主離開或房間沒人都保留房間；沒人（或只剩電腦）時重置成等待中，電腦一起移除
    if (!r.players.some(p => !p.bot)) {
      r.players = [];
      r.phase = "waiting"; r.round = 0; r.table = null; r.results = null; r.totals = {}; r.wins = {};
      return true;
    }
    if (r.phase === "playing") {
      if (r.players.length < MIN_PLAYERS) finishRound(ctx, "game", r.players[0].id);
      else if (activeOf(r).length <= 1) finishRound(ctx);   // 還在玩的人只剩一位（或沒有）：回合結束
      else if (wasTurn) { r.table.turnPlayerId = nextId; r.table.turnStartedAt = Date.now(); r.table.drew = false; }
    } else if (r.results) {
      r.results.rows = r.results.rows.filter(row => idxOf(r, row.playerId) >= 0).map((row, n) => ({ ...row, rank: n + 1 }));
      if (r.players.length < MIN_PLAYERS && r.phase === "roundEnd") { r.results.kind = "game"; r.phase = "gameEnd"; }
    }
    return true;
  }

  // ===== 裁判：駁回 / 收回 =====
  // 出牌前先把「出牌前的整個牌局」存進牌堆文件（deck.undo，別人看不到），被駁回時照著還原
  function makeUndo(ctx, uid) {
    const r = ctx.room, d = ctx.deck;
    return clone({
      n: Date.now(), by: uid, table: r.table,
      players: r.players.map(p => ({ id: p.id, handCount: p.handCount || 0, saidUno: Boolean(p.saidUno) })),
      priv: Object.fromEntries(r.players.map(p => [p.id, ctx.priv[p.id] || null])),
      deck: { draw: d.draw, discard: d.discard, gone: d.gone || [], n: d.n },
      after: []   // 出牌之後、被駁回之前發生的「亂抓 UNO」處罰，收回後要補上
    });
  }
  function retract(ctx, dispute) {
    const r = ctx.room, u = ctx.deck && ctx.deck.undo;
    if (!u || u.n !== dispute.n) {   // 找不到可還原的存檔：取消爭議，牌局繼續
      r.table.dispute = null; r.table.lastPlay = null;
      ev(ctx, { type: E.NOTICE, text: "無法收回這張牌，牌局繼續" });
      return true;
    }
    r.table = { ...clone(u.table), turnStartedAt: Date.now(), lastPlay: null, dispute: null };
    r.players.forEach(p => {
      const s = u.players.find(x => x.id === p.id);
      if (!s) return;
      p.handCount = s.handCount; p.saidUno = s.saidUno;
      const pr = u.priv[p.id] ? clone(u.priv[p.id]) : null;
      ctx.priv[p.id] = pr;
      p.hv = (p.hv || 0) + 1;
      if (pr) pr.hv = p.hv;
      ctx.dirty.add(p.id);
    });
    const d = ctx.deck;
    d.draw = clone(u.deck.draw); d.discard = clone(u.deck.discard); d.gone = clone(u.deck.gone); d.n = u.deck.n; d.undo = null;
    ctx.deckDirty = true;
    r.table.drawPileCount = d.draw.length;
    (u.after || []).forEach(a => { if (idxOf(r, a.uid) >= 0) drawCards(ctx, a.uid, a.count); });
    ev(ctx, { type: E.RETRACTED, playerId: u.by });
    return true;
  }

  // 超時代打：還沒抽牌 → 抽一張（能出也不出，直接換人）；已抽過 → 換人
  function autoTurn(ctx, uid) {
    const r = ctx.room, t = r.table;
    if (!t || r.phase !== "playing" || t.turnPlayerId !== uid || t.dispute) return null;
    t.lastPlay = null;
    if (t.pending) takePending(ctx, uid);
    else if (!t.drew) drawCards(ctx, uid, 1);
    ev(ctx, { type: E.NOTICE, text: `${nameOf(r, uid)} 超過時間，自動換下一位` });
    setTurn(ctx, 1);
    return true;
  }

  // ================================
  // 電腦玩家（湊人數用）
  // ================================
  // 公平：電腦只用真人也看得到的資訊（自己的手牌、桌面牌與顏色、各家剩幾張、方向、累積懲罰），
  // 而且每個動作都走跟真人一模一樣的 apply()：能不能出、抽牌、喊 UNO、道具、駁回／抓 UNO 規則全由同一套檢查，不可能作弊。
  // 不太笨：萬用牌留著救急、優先出手上顏色多的牌、下家快出完就用功能牌壓制、會喊 UNO、會用道具。
  const BOT_THINK_MS = 1500;   // 出牌前的思考時間（再加一點隨機），也讓真人有時間抓 UNO / 駁回

  // 電腦的手牌與道具存在牌堆文件的 bots 欄位（不另外開 priv 文件，也不需要它的登入身分）
  function withBots(ctx, fn) {
    const before = ctx.room.players.filter(isBot).map(p => p.id);
    if (ctx.deck && ctx.deck.bots) before.forEach(id => { ctx.priv[id] = ctx.deck.bots[id] ? clone(ctx.deck.bots[id]) : null; });
    const res = fn();
    const after = ctx.room.players.filter(isBot).map(p => p.id);
    if (ctx.deck) {
      const next = {};
      after.forEach(id => { if (ctx.priv[id]) next[id] = ctx.priv[id]; });
      if (JSON.stringify(next) !== JSON.stringify(ctx.deck.bots || {})) { ctx.deck.bots = next; ctx.deckDirty = true; }
    }
    new Set([...before, ...after]).forEach(id => { delete ctx.priv[id]; ctx.dirty.delete(id); });
    return res;
  }

  const botCount = (r, id, steps) => r.players[stepIdx(r, idxOf(r, id), steps)].handCount || 0;
  // 選色：手上剩下哪個顏色最多就選哪個（同數量隨機）
  function botPickColor(hand) {
    const n = Object.fromEntries(P.COLORS.map(c => [c, 0]));
    hand.forEach(c => { const col = P.cardColor(c.face); if (col) n[col] += 1; });
    const top = Math.max(...Object.values(n));
    const best = P.COLORS.filter(c => n[c] === top);
    return best[Math.floor(Math.random() * best.length)];
  }
  function botScore(r, botId, card, hand) {
    const sym = P.cardSymbol(card.face), col = P.cardColor(card.face);
    const next = botCount(r, botId, 1), prev = botCount(r, botId, -1);
    let s = Math.random() * 2;
    if (sym === "wild" || sym === "wild_draw4") {
      s -= 40;                                          // 萬用牌留著救急
      if (hand.length <= 2) s += 60;                    // 快出完了就直接用掉
      if (sym === "wild_draw4" && next <= 2) s += 55;   // 下家快贏了：+4 壓制
      return s;
    }
    s += hand.filter(c => P.cardColor(c.face) === col).length * 3;   // 手上這個顏色越多，之後越不容易卡住
    if (sym === "plus2") s += next <= 3 ? 35 : 5;
    else if (sym === "skip") s += next <= 2 ? 35 : 4;
    else if (sym === "reverse") s += activeOf(r).length === 2 ? (next <= 2 ? 35 : 4) : (next <= 2 && prev > 2 ? 30 : 3);
    return s;
  }

  function botTurn(ctx, botId) {
    const r = ctx.room, t = r.table;
    if (!t || r.phase !== "playing" || t.turnPlayerId !== botId || t.dispute) return null;
    const pr = () => privOf(ctx, botId);
    let acted = false;
    const step = action => { const res = apply(ctx, action, botId); if (res === true) acted = true; return res; };
    const play = card => {
      const rest = pr().hand.filter(c => c !== card);
      const res = step({ type: A.PLAY, cardId: card.id, chosenColor: card.face.startsWith("wild") ? botPickColor(rest) : undefined });
      if (res === true && r.phase === "playing" && pr().hand.length === 1 && Math.random() < 0.92) apply(ctx, { type: A.UNO }, botId);   // 偶爾忘記喊，真人可以抓
      return res;
    };

    // 1) 道具：護盾有就先開；抽十張 / 交換手牌鎖定剩最少張的人；輪轉在拿到的手牌比我少很多時才用
    const enabled = enabledItems(r);
    for (let guard = 0; guard < 6; guard += 1) {
      const p = pr(), mine = p.hand.length;
      const lowest = r.players.filter(x => x.id !== botId && !isDone(r, x.id)).reduce((a, b) => ((a.handCount || 0) <= (b.handCount || 0) ? a : b));
      let used = false;
      for (const key of enabled) {
        if (!(p.items && p.items[key] > 0)) continue;
        if (t.pending && key !== "mirror_shield") continue;
        let ok = false, targetId = null;
        if (key === "mirror_shield") ok = !p.shield;
        else if (key === "draw_ten") { ok = (lowest.handCount || 0) <= 3; targetId = lowest.id; }
        else if (key === "swap_hand") { ok = mine - (lowest.handCount || 0) >= 4; targetId = lowest.id; }
        else if (key === "rotation") ok = mine - botCount(r, botId, -1) >= 4;
        if (ok && step({ type: A.USE_ITEM, itemKey: key, targetId }) === true) { used = true; break; }
      }
      if (!used) break;
    }

    // 2) 出牌（有累積懲罰時 canPlay 只剩 +2 / +4，沒得接就抽牌吃下懲罰）
    const hand = pr().hand;
    const scored = hand.filter(c => canPlay(r, c.face, hand.length)).map(c => ({ c, s: botScore(r, botId, c, hand) })).sort((a, b) => b.s - a.s);
    let played = false;
    for (const { c } of scored) { if (play(c) === true) { played = true; break; } }
    if (!played) {
      if (step({ type: A.DRAW }) === true && r.table && r.phase === "playing" && r.table.turnPlayerId === botId && r.table.drew) {
        const h = pr().hand, drawn = h[h.length - 1];   // 抽到能出的牌：直接出
        if (drawn) play(drawn);
      }
    }
    return acted ? true : null;
  }

  // 每個操作需要讀哪些文件
  const BOT_DECK_ACTIONS = new Set([A.PLAY, A.DRAW, A.USE_ITEM, A.NEXT_ROUND, A.CATCH, A.RETRACT, A.LEAVE, "retract_auto", "auto", "bot"]);
  function planFor(action, uid) {
    const base = planBase(action, uid);
    return room => {
      const need = base(room) || {};
      const bots = room.players.some(isBot);
      const botIds = new Set(room.players.filter(isBot).map(p => p.id));
      return { ...need, uids: (need.uids || []).filter(u => !botIds.has(u)), deck: Boolean(need.deck) || (bots && BOT_DECK_ACTIONS.has(action.type)) };
    };
  }
  function planBase(action, uid) {
    switch (action.type) {
      case A.CATCH: return () => ({ uids: [action.targetId, uid], deck: true });
      case A.RETRACT: case "retract_auto": return () => ({ uids: [], deck: true });
      case A.PLAY: case A.USE_ITEM: case A.NEXT_ROUND: return room => ({ uids: room.players.map(p => p.id), deck: action.type !== A.NEXT_ROUND });
      case A.LEAVE: return () => ({ uids: [uid], deck: true });
      // 有累積懲罰時可能反彈給別人，要先讀所有人的手牌
      case A.DRAW: return room => ({ uids: room.table && room.table.pending ? room.players.map(p => p.id) : [uid], deck: true });
      case "auto": return room => ({ uids: room.table && room.table.pending ? room.players.map(p => p.id) : [action.target], deck: true });
      case "bot": return room => ({ uids: room.players.map(p => p.id), deck: true });
      default: return () => ({});
    }
  }

  function apply(ctx, action, uid) {
    const r = ctx.room;
    if (ctx.deck && normDeck(ctx.deck)) ctx.deckDirty = true;
    if (r.phase === "waiting") { normSeats(r); sortSeats(r); r.maxPlayers = MAX_PLAYERS; }
    const i = idxOf(r, uid);
    const spec = i < 0 ? (r.spectators || []).find(s => s.id === uid) : null;
    if (spec) {   // 觀摩者：只能心跳、聊天、離開，或在等待室加入成玩家
      switch (action.type) {
        case "hb": spec.hb = (spec.hb || 0) + 1; spec.connected = action.connected !== false; spec.last = Date.now(); return true;
        case A.CHAT: ev(ctx, { type: E.CHAT, playerId: uid, text: String(action.text || "").slice(0, 60) }); return true;
        case A.LEAVE:
          r.spectators = r.spectators.filter(s => s.id !== uid);
          r.memberUids = (r.memberUids || []).filter(u => u !== uid);
          return true;
        case A.SIT: {
          if (r.phase !== "waiting") return { error: "started", message: "遊戲已經開始，等下一局再加入" };
          if (r.players.length >= MAX_PLAYERS) return { error: "full", message: "座位已滿" };
          normSeats(r);
          const taken = new Set(r.players.map(x => x.seat));
          let seat = 0;
          while (taken.has(seat)) seat += 1;
          r.players.push({ id: uid, name: spec.name, seat, isReady: false, connected: true, handCount: 0, saidUno: false, hb: 0, hv: 0 });
          sortSeats(r);
          r.spectators = r.spectators.filter(s => s.id !== uid);
          ev(ctx, { type: E.PLAYER_JOINED, playerId: uid });
          return true;
        }
        default: return { error: "spectator", message: "觀摩中不能操作" };
      }
    }
    if (action.type !== A.LEAVE && i < 0) return { error: "not_member", message: "你不在這個房間裡" };
    const me_ = r.players[i];
    const isHost = starterOf(r) === uid;
    const myTurn = r.phase === "playing" && r.table && r.table.turnPlayerId === uid;

    // 暫停中：不能出牌、抽牌、用道具、駁回、抓 UNO，也不會超時代打
    if (r.paused && [A.PLAY, A.DRAW, A.USE_ITEM, A.CATCH, A.REJECT, A.RETRACT].includes(action.type)) return { error: "paused", message: "房主暫停了遊戲" };
    if (r.paused && (action.type === "auto" || action.type === "retract_auto" || action.type === "bot")) return null;

    switch (action.type) {
      case "hb": {
        const now = Date.now(), idle = now - (r.at || now);
        me_.hb = (me_.hb || 0) + 1; me_.connected = action.connected !== false;
        if (r.spectators && r.spectators.length) {   // 清掉很久沒心跳的觀摩者
          const keep = r.spectators.filter(s => now - (s.last || now) < SPEC_STALE_MS);
          if (keep.length !== r.spectators.length) {
            const gone = r.spectators.filter(s => !keep.includes(s)).map(s => s.id);
            r.spectators = keep;
            r.memberUids = (r.memberUids || []).filter(u => !gone.includes(u));
          }
        }
        // 所有玩家都離線（都切到背景，或很久沒有任何人連線）→ 自動暫停
        if (r.phase === "playing" && r.table && !r.paused && (idle > STALE_MS || humansOf(r).every(p => p.connected === false))) {
          r.paused = true; r.autoPaused = true;
          ev(ctx, { type: E.NOTICE, text: "所有玩家都離線了，遊戲已自動暫停" });
        }
        return true;
      }
      case A.LEAVE: return leaveRoom(ctx, uid);
      case A.SETTINGS:
        if (r.hostId !== uid) return { error: "not_host", message: "只有房主可以修改設定" };
        if (r.phase !== "waiting") return null;
        r.opts = optsOf({ opts: action.opts });
        r.first = normFirst(action.first);
        ev(ctx, { type: E.NOTICE, text: "房主更新了遊戲設定" });
        return true;
      case A.READY:
        if (r.phase !== "waiting" || isHost) return null;
        me_.isReady = Boolean(action.ready);
        return true;
      case A.START:
        if (!isHost) return { error: "not_host", message: "只有房主可以開始遊戲" };
        if (r.phase !== "waiting") return null;
        if (r.players.length < MIN_TO_START) return { error: "few_players", message: `至少需要 ${MIN_TO_START} 位玩家` };
        if (normFirst(r.first).mode === "seat" && !r.players.some(p => p.seat === normFirst(r.first).seat)) return { error: "first_seat_empty", message: `指定先出牌的 ${normFirst(r.first).seat + 1} 號座位沒有人，請到設定重新選擇` };
        r.round = 0; r.totals = {}; r.wins = {}; r.swaps = {};
        return dealRound(ctx, true);
      case A.PAUSE: {
        if (!isHost && !(r.autoPaused && !action.pause)) return { error: "not_host", message: "只有房主可以暫停遊戲" };
        if (r.phase !== "playing" || !r.table) return null;
        const pause = Boolean(action.pause);
        if (pause === Boolean(r.paused)) return null;
        r.paused = pause; r.autoPaused = false;
        if (!pause) r.table.turnStartedAt = Date.now();   // 繼續：這一手重新倒數
        ev(ctx, { type: E.NOTICE, text: pause ? "房主暫停了遊戲" : "房主繼續了遊戲" });
        return true;
      }
      case A.END:
        if (!isHost) return { error: "not_host", message: "只有房主可以結束遊戲" };
        if (r.phase !== "playing" && r.phase !== "roundEnd") return null;
        return endGame(ctx);
      case A.ADD_BOT: {
        if (!isHost) return { error: "not_host", message: "只有房主可以新增電腦" };
        if (r.phase !== "waiting") return { error: "started", message: "遊戲已經開始，不能新增電腦" };
        if (r.players.length >= MAX_PLAYERS) return { error: "full", message: "座位已滿" };
        normSeats(r);
        const taken = new Set(r.players.map(x => x.seat));
        const want = Number(action.seat);
        let seat = Number.isInteger(want) && want >= 0 && want < MAX_PLAYERS && !taken.has(want) ? want : 0;
        while (taken.has(seat)) seat += 1;
        let no = 1;
        while (r.players.some(x => x.name === `電腦${no}`)) no += 1;
        const id = `bot_${Math.random().toString(36).slice(2, 8)}`;
        r.players.push({ id, name: `電腦${no}`, seat, bot: true, isReady: true, connected: true, handCount: 0, saidUno: false, hb: 0, hv: 0 });
        sortSeats(r);
        ev(ctx, { type: E.PLAYER_JOINED, playerId: id });
        return true;
      }
      case A.REMOVE_BOT: {
        if (!isHost) return { error: "not_host", message: "只有房主可以移除電腦" };
        if (r.phase !== "waiting") return { error: "started", message: "遊戲已經開始，不能移除電腦" };
        const bot = r.players.find(x => x.id === action.botId && x.bot);
        if (!bot) return null;
        r.players = r.players.filter(x => x !== bot);
        dropSwaps(r, bot.id);
        ev(ctx, { type: E.PLAYER_LEFT, playerId: bot.id, name: bot.name });
        return true;
      }
      case "bot": {   // 輪到電腦：由任一真人的畫面代為執行（同一手只會成功一次）
        const bot = r.players.find(x => x.id === action.botId && x.bot);
        if (!bot || !r.table || r.phase !== "playing" || r.table.turnPlayerId !== bot.id || r.table.turnStartedAt !== action.startedAt) return null;
        return botTurn(ctx, bot.id);
      }
      case A.SEAT_MOVE: {
        if (r.phase !== "waiting") return { error: "started", message: "遊戲已經開始，不能換座位" };
        const seat = Number(action.seat);
        if (!Number.isInteger(seat) || seat < 0 || seat >= MAX_PLAYERS) return null;
        if (r.players.some(p => p.seat === seat)) return { error: "seat_taken", message: "這個座位已經有人了" };
        me_.seat = seat;
        sortSeats(r);
        return true;
      }
      case A.SEAT_SWAP: {
        if (r.phase !== "waiting") return { error: "started", message: "遊戲已經開始，不能換座位" };
        const target = r.players.find(p => p.id === action.targetId);
        if (!target || target.id === uid) return { error: "no_target", message: "找不到這位玩家" };
        if (target.bot) {
          const keep = me_.seat;
          me_.seat = target.seat;
          target.seat = keep;
          sortSeats(r);
          ev(ctx, { type: E.SEAT_SWAPPED, fromId: uid, toId: target.id });
          return true;
        }
        r.swaps = r.swaps || {};
        r.swaps[uid] = { to: target.id, at: Date.now() };
        return true;
      }
      case A.SEAT_CANCEL:
        if (r.swaps) delete r.swaps[uid];
        return true;
      case A.SEAT_REPLY: {
        const req = r.swaps && r.swaps[action.fromId];
        if (!req || req.to !== uid) return { error: "no_request", message: "這個換座位請求已經失效" };
        delete r.swaps[action.fromId];
        const from = r.players.find(p => p.id === action.fromId);
        if (r.phase !== "waiting" || !from) return { error: "no_request", message: "這個換座位請求已經失效" };
        if (action.accept) {
          const keep = from.seat;
          from.seat = me_.seat;
          me_.seat = keep;
          sortSeats(r);
          ev(ctx, { type: E.SEAT_SWAPPED, fromId: from.id, toId: uid });
        } else {
          ev(ctx, { type: E.SEAT_SWAP_DECLINED, fromId: from.id, toId: uid });
        }
        return true;
      }
      case A.PLAY: {
        if (!myTurn) return { error: "not_your_turn", message: "還沒輪到你" };
        if (r.table.dispute) return { error: "disputed", message: "裁判爭議處理中，請稍候" };
        const pr = privOf(ctx, uid);
        const card = pr.hand.find(c => c.id === action.cardId);
        if (!card || !canPlay(r, card.face, pr.hand.length)) return { error: "not_playable", message: "這張牌現在不能出" };
        if (card.face.startsWith("wild") && !P.COLORS.includes(action.chosenColor)) return { error: "need_color", message: "萬用牌要先選顏色" };
        // 連出：同時打出多張禁止 / 迴轉，選到的那張放最上面（決定顏色）
        const symbol = P.cardSymbol(card.face), opts = optsOf(r);
        const count = Math.max(1, Math.floor(Number(action.count) || 1));
        const extras = pr.hand.filter(c => c !== card && P.cardSymbol(c.face) === symbol).slice(0, count - 1);
        if (count > 1 && (!((symbol === "skip" && opts.multiSkip) || (symbol === "reverse" && opts.multiReverse)) || extras.length !== count - 1)) return { error: "not_playable", message: "不能這樣連出" };
        if (opts.noActionFinish && count === pr.hand.length && !card.face.startsWith("num")) return { error: "not_playable", message: "最後一張不能是功能牌" };
        r.table.lastPlay = null;   // 上一位的駁回／抓 UNO 時機到此結束
        const undo = makeUndo(ctx, uid);
        pr.hand = pr.hand.filter(c => c !== card && !extras.includes(c));
        ctx.deck.discard.push(...extras.map(c => ({ id: c.id, face: c.face })));
        if (count > 1) ev(ctx, { type: E.NOTICE, text: `${me_.name} 一次打出 ${count} 張${symbol === "skip" ? "禁止" : "迴轉"}` });
        touch(ctx, uid);
        if (me_.handCount !== 1) me_.saidUno = false;
        ev(ctx, { type: E.CARD_PLAYED, playerId: uid, card: { id: card.id, face: card.face }, chosenColor: action.chosenColor || null });
        const steps = applyCard(ctx, uid, card, action.chosenColor, count);
        r.table.history = (r.table.history || []).concat({ face: card.face, by: uid, color: P.cardColor(card.face) || action.chosenColor || null, ...(count > 1 ? { count } : {}) }).slice(-HISTORY_KEEP);
        let roundOver = false;
        if (!pr.hand.length) {   // 出完牌：退出出牌順序，其他人繼續玩到只剩一位
          if (r.table.pending) takePending(ctx, r.players[stepIdx(r, idxOf(r, uid), 1)].id);
          roundOver = finishPlayer(ctx, uid);
        }
        if (!roundOver) setTurn(ctx, steps);
        if (r.phase === "playing") {   // 開放裁判：下一位玩家出手前，其他人可以駁回這手牌或抓 UNO
          ctx.deck.undo = undo; ctx.deckDirty = true;
          r.table.lastPlay = { by: uid, face: card.face, n: undo.n };
        }
        return true;
      }
      case A.DRAW: {
        if (!myTurn) return { error: "not_your_turn", message: "還沒輪到你" };
        if (r.table.dispute) return { error: "disputed", message: "裁判爭議處理中，請稍候" };
        r.table.lastPlay = null;
        if (r.table.pending) { takePending(ctx, uid); setTurn(ctx, 1); return true; }
        if (r.table.drew) { setTurn(ctx, 1); ev(ctx, { type: E.NOTICE, text: "略過這一手，換下一位" }); return true; }
        drawCards(ctx, uid, 1);
        const drawn = privOf(ctx, uid).hand[me_.handCount - 1];
        if (optsOf(r).drawPlay && drawn && canPlay(r, drawn.face, me_.handCount)) r.table.drew = true;   // 房主開啟「抽牌可出牌」：抽到能出的牌可以立刻出
        else { setTurn(ctx, 1); ev(ctx, { type: E.NOTICE, text: optsOf(r).drawPlay ? "抽到的牌不能出，換下一位" : "抽牌後換下一位" }); }
        return true;
      }
      case A.UNO:
        if (r.phase !== "playing" || me_.handCount > 2) return null;
        me_.saidUno = true;
        ev(ctx, { type: E.UNO_CALLED, playerId: uid });
        return true;
      case A.USE_ITEM: {
        if (!myTurn) return { error: "not_your_turn", message: "道具只能在輪到你時使用" };
        if (r.table.dispute) return { error: "disputed", message: "裁判爭議處理中，請稍候" };
        r.table.lastPlay = null;
        const pr = privOf(ctx, uid), key = action.itemKey;
        if (!enabledItems(r).includes(key)) return { error: "no_item", message: "本房間沒有開啟這個道具卡" };
        if (r.table.pending && key !== "mirror_shield") return { error: "pending", message: "請先接牌或抽取累積的懲罰" };
        if (!P.ITEM_KEYS.includes(key) || !(pr.items[key] > 0)) return { error: "no_item", message: "這個道具已經用完了" };
        const needsTarget = key === "draw_ten" || key === "swap_hand";
        const target = needsTarget ? r.players.find(p => p.id === action.targetId && p.id !== uid && !isDone(r, p.id)) : null;
        if (needsTarget && !target) return { error: "need_target", message: "請先選一位玩家" };
        pr.items[key] -= 1;
        ctx.dirty.add(uid);
        ev(ctx, { type: E.ITEM_USED, playerId: uid, targetId: target ? target.id : null, itemKey: key });
        if (key === "draw_ten") penalize(ctx, target.id, 10, uid);
        else if (key === "mirror_shield") pr.shield = true;
        else if (key === "swap_hand") {
          const other = privOf(ctx, target.id), mine = pr.hand;
          pr.hand = other.hand; other.hand = mine;
          touch(ctx, uid); touch(ctx, target.id);
        } else if (key === "rotation") {
          const hands = r.players.map(p => privOf(ctx, p.id).hand);
          r.players.forEach((p, n) => {
            if (isDone(r, p.id)) return;
            // 每個人的手牌傳給「下一位還在玩的人」（依目前方向）
            privOf(ctx, r.players[stepIdx(r, n, 1)].id).hand = hands[n];
          });
          r.players.forEach(p => { if (!isDone(r, p.id)) touch(ctx, p.id); });
        }
        return true;
      }
      case A.REJECT: {
        const t = r.table;
        if (r.phase !== "playing" || !t || !t.lastPlay) return { error: "no_judge", message: "現在沒有可以駁回的出牌" };
        if (t.dispute) return { error: "disputed", message: "已經有人提出駁回了" };
        if (t.lastPlay.by === uid) return { error: "self", message: "不能駁回自己的出牌" };
        t.dispute = { targetId: t.lastPlay.by, byId: uid, at: Date.now(), n: t.lastPlay.n };
        ev(ctx, { type: E.REJECTED, targetId: t.lastPlay.by, byId: uid });
        return true;
      }
      case A.RETRACT: case "retract_auto": {
        const d = r.table && r.table.dispute;
        if (r.phase !== "playing" || !d) return null;
        if (action.type === A.RETRACT && d.targetId !== uid) return { error: "not_target", message: "只有被駁回的玩家可以收回" };
        if (action.type === "retract_auto" && action.n !== d.n) return null;
        return retract(ctx, d);
      }
      case A.CATCH: {
        const t = r.table;
        if (r.phase !== "playing" || !t) return null;
        if (t.dispute) return { error: "disputed", message: "裁判爭議處理中，請稍候" };
        if (isDone(r, uid)) return { error: "finished", message: "你已經出完牌了，不能抓 UNO" };
        const target = r.players.find(p => p.id === action.targetId);
        if (!target || target.id === uid) return { error: "no_target", message: "找不到可以抓的玩家" };
        // 只能在「下一位玩家出手前」抓，而且對方要剛好剩 1 張
        if (!t.lastPlay || t.lastPlay.by !== target.id || (target.handCount || 0) !== 1) return { error: "late", message: "現在不能抓 UNO（已被抓過，或下一位玩家已經出手）" };
        if (target.saidUno) {   // 他有喊：亂抓，抓的人自罰 2 張（若之後這手牌被駁回收回，這個處罰要補上）
          drawCards(ctx, uid, 2);
          if (ctx.deck.undo && ctx.deck.undo.n === t.lastPlay.n) { ctx.deck.undo.after.push({ uid, count: 2 }); ctx.deckDirty = true; }
          ev(ctx, { type: E.UNO_CAUGHT, targetId: target.id, byId: uid, ok: false });
          return true;
        }
        drawCards(ctx, target.id, 2);
        t.lastPlay = null;   // 這手牌已被裁判處理，不能再駁回
        ev(ctx, { type: E.UNO_CAUGHT, targetId: target.id, byId: uid, ok: true });
        return true;
      }
      case A.CHAT:
        ev(ctx, { type: E.CHAT, playerId: uid, text: String(action.text || "").slice(0, 60) });
        return true;
      case A.NEXT_ROUND:
        if (r.phase !== "roundEnd") return null;
        return dealRound(ctx, false);
      case A.RESTART:
        if (!isHost) return { error: "not_host", message: "只有房主可以再開一局" };
        if (r.phase !== "gameEnd") return null;
        r.phase = "waiting"; r.round = 0; r.table = null; r.results = null; r.totals = {}; r.wins = {};
        r.players.forEach(p => { p.handCount = 0; p.saidUno = false; p.isReady = false; p.hv = (p.hv || 0) + 1; ctx.priv[p.id] = null; ctx.dirty.add(p.id); });
        return true;
      case "auto":
        // 超時代打：必須還是同一手（避免多個人同時代打、或剛好有人出牌）
        if (!r.table || r.table.turnPlayerId !== action.target || r.table.turnStartedAt !== action.startedAt) return null;
        return autoTurn(ctx, action.target);
      default:
        return { error: "unknown_action", message: `不認得的操作：${action.type}` };
    }
  }

  async function exec(code, action, who) {
    const uid = who || me().uid;
    if (!uid) return { ok: false, error: "login" };
    return run(c => c.run(code, planFor(action, uid), ctx => withBots(ctx, () => apply(ctx, action, uid))));
  }

  // ================================
  // 連線：回傳 transport（getState / send / subscribe / close）
  // ================================
  function connect(code, options = {}) {
    const uid = me().uid;
    return new Promise((resolve, reject) => {
      const listeners = new Set();
      let closed = false, room = null, priv = null, lastJson = "", lastN = null, prevHand = new Set(), ready_ = false;
      let lastBeat = true, wasPaused = false, turnKey = "", turnAt = Date.now(), disputeKey = "", disputeAt = Date.now(), autoBusy = false, lastAuto = 0, chain = Promise.resolve();
      const seen = {};   // uid → { hb, at }：用「心跳數字有沒有變」判斷斷線，不受各裝置時鐘誤差影響
      const offs = [];
      const timers = [];
      // 觀摩者視角：看某位玩家（真人讀 priv/{uid}，電腦的手牌存在 priv/_deck.bots）的手牌；只在自己畫面，不寫入任何資料
      let watchId = null, watchDoc = null, watchOff = null;
      function setWatch(id) {
        const target = id && room ? room.players.find(p => p.id === id) : null;
        const nextId = target ? target.id : null;
        if (nextId === watchId && (watchOff || !nextId)) return;
        if (watchOff) { try { watchOff(); } catch (e) { /* 忽略 */ } watchOff = null; }
        watchId = nextId; watchDoc = null;
        if (!target) return;
        const docId = target.bot ? "_deck" : target.id;
        watchOff = watch((c, onErr) => c.subscribePriv(code, docId, next => { if (closed || watchId !== target.id) return; watchDoc = next; sync(); }, onErr));
      }
      function watchedHand() {
        if (!watchId || !room || room.phase === "waiting" || !watchDoc) return [];
        const target = room.players.find(p => p.id === watchId);
        if (!target) return [];
        const src = target.bot ? (watchDoc.bots && watchDoc.bots[watchId]) : watchDoc;
        return src && Array.isArray(src.hand) ? src.hand : [];
      }

      const mePlayer = () => (room ? room.players.find(p => p.id === uid) : null);
      const isSpec = () => Boolean(room && !mePlayer() && (room.spectators || []).some(s => s.id === uid));
      const consistent = () => {
        if (isSpec()) return true;
        const pl = mePlayer();
        if (!room || !pl) return false;
        if (room.phase === "waiting") return true;
        return Boolean(priv) && priv.hv === pl.hv;
      };

      function view() {
        const now = Date.now();
        const playing = room.phase === "playing";
        const myTurn = playing && room.table && room.table.turnPlayerId === uid;
        const hand = isSpec() ? watchedHand() : (room.phase === "waiting" || !priv ? [] : priv.hand);
        const seatMap = seatMapOf(room.players);
        const swaps = room.phase === "waiting" ? room.swaps || {} : {};
        return {
          version: P.VERSION,
          room: { code: room.code, name: room.name, visibility: room.visibility, maxPlayers: MAX_PLAYERS, hostId: room.hostId, hostName: room.hostName, starterId: starterOf(room), phase: room.phase, paused: Boolean(room.paused), autoPaused: Boolean(room.autoPaused), round: room.round, opts: optsOf(room), first: normFirst(room.first) },
          meId: uid,
          spectator: isSpec(),
          watching: isSpec() && room.players.some(p => p.id === watchId) ? watchId : null,
          spectators: (room.spectators || []).map(s => ({ id: s.id, name: s.name })),
          swapIn: Object.keys(swaps).filter(f => swaps[f] && swaps[f].to === uid && room.players.some(p => p.id === f)).map(f => ({ fromId: f, at: swaps[f].at })),
          swapOut: swaps[uid] && room.players.some(p => p.id === swaps[uid].to) ? { toId: swaps[uid].to, at: swaps[uid].at } : null,
          players: room.players.map(p => ({
            id: p.id, name: p.name, seat: seatMap.get(p), bot: Boolean(p.bot), isReady: Boolean(p.isReady), handCount: p.handCount || 0, saidUno: Boolean(p.saidUno),
            place: room.table ? (room.table.finished || []).indexOf(p.id) + 1 : 0,
            connected: Boolean(p.bot) || p.id === uid || (p.connected !== false && now - (seen[p.id] ? seen[p.id].at : now) < STALE_MS)
          })),
          table: room.table ? { topCard: room.table.topCard, currentColor: room.table.currentColor, direction: room.table.direction, turnPlayerId: room.table.turnPlayerId, turnSeconds: room.table.turnSeconds, turnStartedAt: turnAt, drawPileCount: room.table.drawPileCount, pending: room.table.pending || 0, history: (room.table.history || []).map(h => ({ ...h })),
            lastPlay: room.table.lastPlay ? { by: room.table.lastPlay.by, face: room.table.lastPlay.face } : null,
            dispute: room.table.dispute ? { targetId: room.table.dispute.targetId, byId: room.table.dispute.byId, startedAt: disputeAt, seconds: DISPUTE_MS / 1000 } : null } : null,
          // 出牌提示（房主設定）：開啟 = 只有能出的牌 playable；關閉 = 輪到我時每張都能點，不透露哪些能出（真正能不能出仍由伺服器判斷）
          hand: hand.map(c => ({ id: c.id, face: c.face, playable: Boolean(myTurn && (optsOf(room).hint ? canPlay(room, c.face, hand.length) : true)) })),
          items: isSpec() ? {} : Object.fromEntries(enabledItems(room).map(k => [k, priv && room.phase !== "waiting" && priv.items && priv.items[k] != null ? priv.items[k] : ITEM_START[k]])),
          results: room.results ? clone(room.results) : null
        };
      }

      function sync() {
        if (closed || !room || !consistent()) return;
        const events = lastN === null ? [] : (room.events || []).filter(e => e.n > lastN).map(e => ({ ...e }));
        lastN = room.evN || 0;
        const handNow = new Set((priv && room.phase !== "waiting" ? priv.hand : []).map(c => c.id));
        events.forEach(e => {
          if (e.type === E.CARD_DRAWN && e.playerId === uid) {
            e.cards = (priv ? priv.hand : []).filter(c => !prevHand.has(c.id)).slice(-e.count).map(c => ({ id: c.id, face: c.face }));
          }
        });
        prevHand = handNow;
        const state = view();
        const json = JSON.stringify(state);
        if (!ready_) { ready_ = true; lastJson = json; resolve(transport); return; }
        if (json === lastJson && !events.length) return;
        lastJson = json;
        const message = { state, events };
        setTimeout(() => { if (!closed) listeners.forEach(fn => fn(message)); }, 0);
      }

      function onRoom(next) {
        if (closed) return;
        if (!next || !(next.players.some(p => p.id === uid) || (next.spectators || []).some(s => s.id === uid))) {
          // 房間被刪除 / 我已不在房內
          if (!ready_) { closed = true; cleanup(); reject(new Error("gone")); return; }
          if (!closed) { closed = true; cleanup(); if (options.onGone) options.onGone(); }
          return;
        }
        room = next;
        const now = Date.now();
        room.players.forEach(p => { if (!seen[p.id] || seen[p.id].hb !== p.hb) seen[p.id] = { hb: p.hb, at: now }; });
        const key = room.table ? `${room.table.turnPlayerId}:${room.table.turnStartedAt}` : "";
        if (key !== turnKey) { turnKey = key; turnAt = now; }
        const dKey = room.table && room.table.dispute ? String(room.table.dispute.n) : "";
        if (dKey !== disputeKey) { disputeKey = dKey; disputeAt = now; }
        if (Boolean(room.paused) !== wasPaused) { wasPaused = Boolean(room.paused); disputeAt = now; }
        sync();
      }
      function onPriv(next) { if (closed) return; priv = next; sync(); }

      function cleanup() {
        if (watchOff) { try { watchOff(); } catch (e) { /* 忽略 */ } watchOff = null; }
        offs.forEach(off => { try { off(); } catch (e) { /* 忽略 */ } });
        offs.length = 0;
        timers.forEach(t => clearInterval(t));
        timers.length = 0;
        document.removeEventListener("visibilitychange", onVisible);
        listeners.clear();
      }

      function localError(code, message) {
        if (closed || !room || !consistent()) return;
        const message_ = { state: view(), events: [{ type: E.ERROR, code, message }] };
        setTimeout(() => { if (!closed) listeners.forEach(fn => fn(message_)); }, 0);
      }

      const ERRORS = { network: "連線不穩，請稍後再試", perm: "沒有權限：請先在 Firebase 開放 UNO 房間規則", login: "請先登入", gone: "房間已不存在" };
      function send(action) {
        if (!action || (closed && action.type !== A.LEAVE)) return;
        if (action.type === A.WATCH) {   // 只改自己的視角，不用送到伺服器
          if (isSpec()) { setWatch(action.playerId || null); sync(); }
          return;
        }
        chain = chain.then(async () => {
          try {
            const res = await safe(() => exec(code, action, uid))();
            if (!res.ok && res.error !== "rejected") localError(res.error, res.message || ERRORS[res.error] || "操作失敗");
          } catch (e) { /* 忽略 */ }
        });
        return undefined;
      }

      // 背景分頁已經回報過「離線」就不再重複寫入（每次心跳都會推送給房內所有人，等於多一份讀取量）
      function heartbeat(connected = true, force = false) {
        if (!force && !connected && !lastBeat) return;
        lastBeat = connected;
        exec(code, { type: "hb", connected }, uid).catch(() => {});
      }
      function onVisible() { heartbeat(document.visibilityState !== "hidden", true); }

      // 超時代打：輪到我 → 時間到馬上處理；輪到別人 → 多等幾秒（對方可能斷線了）
      // 距離「該動作的負責人」往後數第幾位 → 每位多等 1.5 秒，第一位處理後其他人的交易就不必再送出
      const staggerMs = ownerId => {
        const n = room.players.length, a = idxOf(room, ownerId), b = idxOf(room, uid);
        if (a < 0 || b < 0 || a === b) return 0;
        return Math.max(0, ((b - a + n) % n) - 1) * 1500;
      };
      // 我是第幾順位的真人（房主 = 0）：電腦的動作先由順位小的畫面送出，其他人晚一點備援
      const botRank = () => {
        const hs = humansOf(room), a = hs.findIndex(p => p.id === starterOf(room)), b = hs.findIndex(p => p.id === uid);
        return a < 0 || b < 0 ? 0 : (b - a + hs.length) % hs.length;
      };
      function tick() {
        if (closed || !room || room.phase !== "playing" || !room.table || autoBusy || room.paused || isSpec() || !mePlayer()) return;
        const t = room.table;
        if (t.dispute) {   // 被駁回的玩家一直沒按「收回」：時間到，任何人的畫面都會幫他收回（電腦很快就收回）
          const botTarget = room.players.some(p => p.id === t.dispute.targetId && p.bot);
          const wait = botTarget ? 1500 + botRank() * 2000 : DISPUTE_MS + staggerMs(t.dispute.targetId);
          if (Date.now() - disputeAt < wait || Date.now() - lastAuto < 3000) return;
          lastAuto = Date.now();
          autoBusy = true;
          exec(code, { type: "retract_auto", n: t.dispute.n }, uid).catch(() => {}).finally(() => { autoBusy = false; });
          return;
        }
        const turnP = room.players.find(p => p.id === t.turnPlayerId);
        if (turnP && turnP.bot && Date.now() - turnAt < t.turnSeconds * 1000) {   // 輪到電腦：想一下再出（排第一的真人先動，其他人備援）
          const delay = BOT_THINK_MS + (t.turnStartedAt % 1200) + botRank() * 2500 + (t.rollAt === t.turnStartedAt ? 4500 : 0);
          if (Date.now() - turnAt < delay || Date.now() - lastAuto < 2500) return;
          lastAuto = Date.now();
          autoBusy = true;
          exec(code, { type: "bot", botId: turnP.id, startedAt: t.turnStartedAt }, uid).catch(() => {}).finally(() => { autoBusy = false; });
          return;
        }
        const mine = t.turnPlayerId === uid;
        const waited = Date.now() - turnAt;
        if (waited < t.turnSeconds * 1000 + (mine ? 0 : GRACE_MS + staggerMs(t.turnPlayerId))) return;
        if (Date.now() - lastAuto < 3000) return;
        lastAuto = Date.now();
        autoBusy = true;
        exec(code, { type: "auto", target: t.turnPlayerId, startedAt: t.turnStartedAt }, uid).catch(() => {}).finally(() => { autoBusy = false; });
      }

      const transport = {
        getState: () => view(),
        send,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        close() {
          if (closed) return;
          closed = true;
          cleanup();
        }
      };

      offs.push(watch((c, onErr) => c.subscribe(code, onRoom, onErr)));
      offs.push(watch((c, onErr) => c.subscribePriv(code, uid, onPriv, onErr)));
      timers.push(setInterval(() => heartbeat(document.visibilityState !== "hidden"), HB_MS));
      timers.push(setInterval(tick, 1000));
      document.addEventListener("visibilitychange", onVisible);
      heartbeat(true);
      setTimeout(() => { if (!ready_ && !closed) { closed = true; cleanup(); reject(new Error("timeout")); } }, WAIT_MS + OP_MS);
    });
  }

  // ================================
  // 大廳用：房間列表、建立、加入、離開
  // ================================
  const toLobby = r => ({
    id: r.code, code: r.code, name: r.name, host: r.hostName, players: r.players.length, maxPlayers: MAX_PLAYERS,
    visibility: r.visibility, locked: Boolean(r.passHash), phase: r.phase, mine: r.players.some(p => p.id === me().uid) || (r.spectators || []).some(s => s.id === me().uid), spectating: (r.spectators || []).some(s => s.id === me().uid), owner: r.hostId === me().uid, theme: r.theme || null, at: r.at
  });

  async function createRoom({ name, code, password, theme, maxPlayers }) {
    const m = me();
    if (!m.uid) return { ok: false, error: "login" };
    if (password && !/^\d{6}$/.test(String(password))) return { ok: false, error: "badpass" };
    // 一個玩家只能創建一個房間（伺服器端再擋一次，避免多裝置／連點／畫面資料過期）
    try {
      const mineRows = await run(c => c.mine(m.uid), 5000, 3000);
      const owned = (mineRows || []).filter(r => r.hostId === m.uid).sort((a, b) => b.at - a.at)[0];
      if (owned) return { ok: false, error: "owned", room: toLobby(owned) };
    } catch (e) { /* 查不到就交給大廳那邊的檢查 */ }
    const salt = password ? randomSalt() : "";
    const room = {
      code, name, visibility: password ? "private" : "public", passSalt: salt, passHash: password ? await hashPass(password, salt) : "",
      maxPlayers: MAX_PLAYERS, hostId: m.uid, hostName: m.name, phase: "waiting", round: 0, theme: theme || null, swaps: {}, first: { mode: "random", seat: 0 },
      players: [{ id: m.uid, name: m.name, seat: 0, isReady: false, connected: true, handCount: 0, saidUno: false, hb: 0, hv: 0 }],
      memberUids: [m.uid], table: null, results: null, totals: {}, wins: {}, events: [], evN: 0, at: Date.now()
    };
    const res = await run(c => c.create(room));
    if (res && res.error === "owned" && res.room) return { ok: false, error: "owned", room: toLobby(res.room) };
    return res.ok ? { ok: true, room: toLobby(room) } : res;
  }

  async function joinRoom(code, password, role) {
    const m = me();
    if (!m.uid) return { ok: false, error: "login" };
    let hash = "";
    // 沒輸入密碼就不必先讀一次房間（交易裡本來就會讀並檢查密碼／房間是否還在），少一趟網路往返
    if (password) {
      const cur = await run(c => c.get(code));
      if (!cur) return { ok: false, error: "gone" };
      const member = cur.players.some(p => p.id === m.uid) || (cur.spectators || []).some(s => s.id === m.uid);
      if (cur.passHash && !member && cur.hostId !== m.uid) {
        hash = await hashPass(String(password), cur.passSalt || "");
        if (hash !== cur.passHash) return { ok: false, error: "pass" };
      }
    }
    const res = await run(c => c.run(code, () => ({}), ctx => {
      const r = ctx.room, p = r.players.find(x => x.id === m.uid);
      if (p) { p.connected = true; p.hb = (p.hb || 0) + 1; return true; }
      const sp = (r.spectators || []).find(x => x.id === m.uid);
      if (sp) { sp.connected = true; sp.hb = (sp.hb || 0) + 1; sp.last = Date.now(); return true; }
      if (r.passHash && r.hostId !== m.uid && r.passHash !== hash) return { error: "pass" };
      if (role === "spectate") {   // 觀摩：任何階段都能進，看不到別人的手牌
        r.spectators = r.spectators || [];
        if (r.spectators.length >= MAX_SPECTATORS) return { error: "full" };
        r.spectators.push({ id: m.uid, name: m.name, hb: 0, connected: true, last: Date.now() });
        r.memberUids = (r.memberUids || []).concat(m.uid);
        ev({ room: r }, { type: E.NOTICE, text: `${m.name} 來觀摩了` });
        return true;
      }
      if (r.phase !== "waiting") return { error: "started" };
      r.maxPlayers = MAX_PLAYERS;   // 舊房間（上限 6）也升級成 10；Firestore 規則用寫入後的 maxPlayers 檢查人數
      if (r.players.length >= MAX_PLAYERS) return { error: "full" };
      normSeats(r);
      const taken = new Set(r.players.map(x => x.seat));
      let seat = 0;
      while (taken.has(seat)) seat += 1;
      r.players.push({ id: m.uid, name: m.name, seat, isReady: false, connected: true, handCount: 0, saidUno: false, hb: 0, hv: 0 });
      sortSeats(r);
      r.memberUids = (r.memberUids || []).concat(m.uid);
      ev({ room: r }, { type: E.PLAYER_JOINED, playerId: m.uid });
      return true;
    }));
    return res.ok ? { ok: true, room: toLobby(res.room) } : res;
  }

  const api_ = {
    available: () => Boolean(api()),
    me,
    subscribeRooms: cb => watch((c, onErr) => c.subscribeList(rows => cb(rows.map(toLobby)), onErr)),
    getRoom: safe(async code => { const r = await run(c => c.get(code)); return r ? { ok: true, room: toLobby(r) } : { ok: false, error: "gone" }; }),
    mine: safe(async () => {
      const uid = me().uid;
      if (!uid) return { ok: true, rooms: [] };
      const rows = await run(c => c.mine(uid), 5000, 3000);   // 只是檢查有沒有舊房間，不要讓它卡住建立流程
      return { ok: true, rooms: rows.sort((a, b) => b.at - a.at).map(toLobby) };
    }),
    createRoom: safe(createRoom),
    joinRoom: safe(joinRoom),
    leaveRoom: safe(code => exec(code, { type: A.LEAVE })),
    deleteRoom: safe(code => run(c => c.remove(code))),
    connect
  };
  window.UnoNet = Object.freeze(api_);
})();
