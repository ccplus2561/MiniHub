(() => {
  "use strict";

  /*
   * 多人UNO 介面資料格式（階段 6）
   * ------------------------------------------------------------
   * 介面只做兩件事：
   *   1. render(state)      把伺服器送來的 RoomView 畫出來
   *   2. dispatch(action)   把玩家的操作送出去
   * 伺服器（net-server.js，Firestore 即時同步）回傳 { state, events }：
   *   state  = 完整的 RoomView（每次都整包送，介面直接重畫）
   *   events = 這次變化的「一次性事件」，只用來播動畫、音效、提示，不存進狀態
   *
   * 每位玩家收到的 RoomView 都不同：只有自己的手牌（hand、items）看得到，
   * 其他人只會看到 handCount。
   */

  /**
   * @typedef {"red"|"blue"|"yellow"|"green"} CardColor
   * @typedef {"waiting"|"playing"|"roundEnd"|"gameEnd"} RoomPhase
   *
   * @typedef {Object} Card               一張牌
   * @property {string}  id               這張牌在本局唯一的 id（出牌時送回伺服器）
   * @property {string}  face             牌面，對應 assets/<face>.svg，例如 "num5_red"、"skip_blue"、"wild_draw4"
   * @property {boolean} [playable]       只出現在自己的手牌：現在能不能出（由伺服器判斷）
   *
   * @typedef {Object} RoomInfo           房間資訊
   * @property {string}  code             6 位房間代碼
   * @property {string}  name             房間名稱
   * @property {"public"|"private"} visibility  有密碼 = private（密碼本身不會送到前端）
   * @property {number}  maxPlayers       固定 10（含房主）
   * @property {string}  hostId           房主的 playerId
   * @property {RoomPhase} phase          等待中／對局中／回合結算／遊戲結算
   * @property {boolean} paused           房主暫停中（所有玩家離線時會自動暫停，autoPaused = true）
   * @property {number}  round            第幾回合（從 1 開始；等待中為 0）
   *
   * @typedef {Object} PlayerInfo         座位上的玩家（依座位順序排列，包含自己）
   * @property {string}  id
   * @property {string}  name
   * @property {number}  seat             座位編號 0–9（等待中固定 10 個座位，可以換位）
   * @property {boolean} isReady          等待中是否按了「準備」（房主不用準備）
   * @property {boolean} connected        false = 斷線中
   * @property {number}  handCount        剩幾張牌（等待中為 0）
   * @property {boolean} saidUno          剩一張時有沒有喊 UNO
   *
   * @typedef {Object} TableState         牌桌（只有對局中才有，否則為 null）
   * @property {Card}    topCard          棄牌堆最上面那張
   * @property {CardColor} currentColor   目前要跟的顏色（萬用牌會改這個）
   * @property {1|-1}    direction        1 = 順時針、-1 = 逆時針
   * @property {string}  turnPlayerId     輪到誰
   * @property {number}  turnSeconds      每回合秒數
   * @property {number}  turnStartedAt    這一手開始的時間（毫秒 timestamp），之後用來對齊倒數
   * @property {number}  drawPileCount    牌堆剩幾張
   * @property {{by:string, face:string}|null} lastPlay  剛出的牌（下一位玩家出手前，其他人可以駁回／抓 UNO）
   * @property {{targetId:string, byId:string, startedAt:number, seconds:number}|null} dispute  有人駁回時：等 targetId 按「收回」，逾時自動收回
   *
   * @typedef {Object} ResultRow
   * @property {string}  playerId
   * @property {number}  rank             名次（1 開始）
   * @property {number}  cardsLeft        回合結束時剩幾張
   * @property {number}  roundScore       這回合得分
   * @property {number}  totalScore       累計總分
   * @property {number}  wins             贏了幾回合
   *
   * @typedef {Object} Results            結算（phase 是 roundEnd / gameEnd 時才有）
   * @property {"round"|"game"} kind
   * @property {number}  round
   * @property {string}  winnerId
   * @property {ResultRow[]} rows         已依名次排序
   *
   * @typedef {Object} RoomView           介面要的全部資料 = render(state) 的 state
   * @property {number}  version          格式版本，目前 1
   * @property {RoomInfo} room
   * @property {string}  meId             我自己的 playerId
   * @property {PlayerInfo[]} players
   * @property {TableState|null} table
   * @property {Card[]}  hand             我的手牌
   * @property {Object<string, number>} items  我的道具數量，key 見 ITEM_KEYS
   * @property {Results|null} results
   */

  // 玩家操作 → 送給伺服器（dispatch 的 action.type）
  const ACTIONS = Object.freeze({
    JOIN: "room/join",          // { code, password?, name }   從大廳加入（目前由 game.js 處理）
    SETTINGS: "room/settings",  // { opts, first }             房主在等待中調整遊戲設定；first = { mode: "random"|"seat", seat }
    LEAVE: "room/leave",        // {}                          離開房間（對局中 = 棄權）
    READY: "player/ready",      // { ready: boolean }          非房主在等待中按準備
    START: "game/start",        // {}                          房主開始遊戲
    SIT: "spectator/sit",       // {}                          觀摩者在等待室加入成玩家
    WATCH: "spectator/watch",   // { playerId|null }           觀摩者切換視角：看某位玩家（含電腦）的手牌；null = 不看牌
    PAUSE: "game/pause",        // { pause: boolean }         房主暫停／繼續遊戲（暫停時不能出牌，倒數也不會走）
    END: "game/end",            // {}                          房主結束遊戲（有人得分 = 依目前總分結算；還沒人得分 = 回等待室）
    PLAY: "card/play",          // { cardId, chosenColor? }    出牌；萬用牌要帶 chosenColor
    DRAW: "card/draw",          // {}                          抽一張
    UNO: "uno/call",            // {}                          喊 UNO
    CATCH: "uno/catch",         // { targetId }                裁判：抓某位玩家沒喊 UNO（抓到對方抽 2 張；他有喊 = 亂抓，抓的人抽 2 張）
    REJECT: "judge/reject",     // {}                          裁判：駁回剛出的那張牌
    RETRACT: "judge/retract",   // {}                          被駁回的玩家按「收回」，把牌收回手上、輪回自己
    USE_ITEM: "item/use",       // { itemKey, targetId? }      使用道具；需要目標的帶 targetId
    CHAT: "chat/send",          // { text }                    表情或快速訊息
    NEXT_ROUND: "round/next",   // {}                          回合結算後進下一回合（房主）
    RESTART: "game/restart",    // {}                          遊戲結算後再來一局（房主）
    SEAT_MOVE: "seat/move",     // { seat }                    等待中換到空座位（直接換）
    SEAT_SWAP: "seat/swap",     // { targetId }                等待中向有人的座位提出換座位請求
    SEAT_REPLY: "seat/reply",   // { fromId, accept }          被請求的人同意／拒絕
    SEAT_CANCEL: "seat/cancel", // {}                          取消自己送出的請求
    ADD_BOT: "bot/add",         // { seat? }                   房主在等待中新增一位電腦玩家（湊人數用）
    REMOVE_BOT: "bot/remove"    // { botId }                   房主在等待中移除電腦玩家
  });

  // 只在介面內處理、不送伺服器的操作（也走 dispatch，統一入口）
  const UI_ACTIONS = Object.freeze({
    SELECT_CARD: "ui/select-card",     // { cardId }
    CHOOSE_COLOR: "ui/choose-color",   // { cardId }  打開萬用牌選色視窗
    OPEN_ITEMS: "ui/open-items",       // { itemKey? } 打開道具面板／選目標
    TOGGLE_EMOTE: "ui/toggle-emote",
    REQUEST_LEAVE: "ui/request-leave"  // 先跳確認視窗，確認後才送 room/leave
  });

  // 伺服器 → 介面的一次性事件（只播動畫、音效、提示）
  const EVENTS = Object.freeze({
    PLAYER_JOINED: "player_joined",   // { playerId }
    PLAYER_LEFT: "player_left",       // { playerId, name }
    HOST_CHANGED: "host_changed",     // { fromId, toId }
    CONNECTION: "player_connection",  // { playerId, connected }
    DEALT: "cards_dealt",             // { round }
    CARD_PLAYED: "card_played",       // { playerId, card, chosenColor? }
    CARD_DRAWN: "card_drawn",         // { playerId, count, cards? }  cards 只會給抽牌的本人
    UNO_CALLED: "uno_called",         // { playerId }
    UNO_CAUGHT: "uno_caught",         // { targetId, byId, ok }  ok = true 抓到；false = 亂抓
    REJECTED: "card_rejected",        // { targetId, byId }  出牌被駁回
    RETRACTED: "card_retracted",      // { playerId }  被駁回的玩家收回了牌
    ITEM_USED: "item_used",           // { playerId, targetId?, itemKey }
    CHAT: "chat",                     // { playerId, text }
    SEAT_SWAPPED: "seat_swapped",     // { fromId, toId }  兩人交換了座位
    SEAT_SWAP_DECLINED: "seat_swap_declined", // { fromId, toId }  對方拒絕了換座位
    NOTICE: "notice",                 // { text }
    ERROR: "error"                    // { code, message }  例如不是你的回合、這張不能出
  });

  const COLORS = Object.freeze(["red", "blue", "yellow", "green"]);
  const ITEM_KEYS = Object.freeze(["draw_ten", "mirror_shield", "rotation", "swap_hand"]);

  // 牌面工具：介面與假伺服器共用
  function cardColor(face) {
    const [kind, color] = face.split("_");
    return kind === "wild" ? null : color;
  }

  function cardSymbol(face) {
    return face === "wild_draw4" ? "wild_draw4" : face.split("_")[0];
  }

  window.UnoProtocol = Object.freeze({
    VERSION: 1,
    ACTIONS,
    UI_ACTIONS,
    EVENTS,
    COLORS,
    ITEM_KEYS,
    cardColor,
    cardSymbol
  });
})();
