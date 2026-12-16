/**
 * 遊戲清單
 * 新增遊戲：把資料夾放進 games/，再在這裡加一筆資料。
 *   id        唯一代號（英文）
 *   title     顯示名稱
 *   category  分類（街機／益智／動作／桌遊／紙牌／射擊／音樂；按鈕由 app.js 固定產生）
 *   emoji     卡片圖示（之後可改成 icon: "games/xxx/icon.png"）
 *   colors    卡片漸層 [起, 終]
 *   path      遊戲入口；留空 = 顯示「封測中」
 *   joinPath  （選填）支援「房間邀請連結 / QR」的遊戲才寫：收到邀請時改開這一頁並帶 ?join=房號（遊戲在該頁顯示進房前確認框）。
 *             平台只負責「先登入 → 進入遊戲」，不碰房間資料；邀請視窗見 js/invite.js
 *   desc      一句話介紹
 *   featured  是否顯示在首頁精選
 *   music     false = 這款遊戲沒有背景音樂：遊戲頂端的音樂按鈕會停用（不寫 = 有音樂）
 *   tags      遊戲特色（true = ✔、false = ✘、不寫 = ─）：
 *               single 單人遊玩／multi 多人連線／desktop 支援電腦／mobileP 手機直式／
 *               kbd 鍵盤控制／touch 觸碰滑動／score 成績紀錄（個人最高與排行榜）／cloud 雲端存檔（登入後進度存雲端；遊戲內用 MiniHub.cloud(id) 讀寫）
 *   board     排行榜規格（沒有排行榜的遊戲不要寫）：
 *               order   "desc" = 分數越高越好；"asc" = 越低越好（例如用時）
 *               unit    單位文字（例如 "分"、"秒"）
 *               max     最大合理值（選填；超過視為不合法、不寫入）
 *               modes   多個排行榜（選填，例如 ["easy","hard"]，限小寫英數；第一個為預設）
 *               fields  允許附帶儲存的額外欄位（選填，例如 ["level"]，最多 5 個）
 *             遊戲裡只要呼叫 MiniHub.board(id, ...).submit(分數)；Firebase 的存取、排序、
 *             刪除帳號時的清除，大廳都會依這份規格自動處理，不需要再改 firebase.js。
 */
window.GAMES = [
  {
    id: "snake", title: "貪吃蛇", category: "街機", emoji: "🐍", icon: "icons/snake.svg",
    colors: ["#1f7a4d", "#0c3b2a"], path: "games/snake/index.html",
    desc: "經典街機遊戲，操控小蛇吃食物、越長越高分。\n規則：20 × 20 地圖，撞牆或撞到自己即結束。\n操作：方向鍵／WASD，或在畫面上滑動、拖曳。\n復活：登入後，遊戲結束可花 0.5 M 點復活繼續（按 R 或復活按鈕）。",
    how: "", featured: true, board: { order: "desc", unit: "分", max: 400 },
    tags: { single: true, multi: false, desktop: true, kbd: true, mobileP: true, touch: true, score: true, cloud: false }
  },
  {
    id: "agar-arena", title: "細胞吞食", category: "街機", emoji: "🟢", icon: "icons/agar-arena.svg",
    colors: ["#29bce1", "#071421"], path: "games/agar-arena/index.html",
    desc: "操控小細胞吞噬更小的對手、越長越大，在競技場中生存下去！\n規則：吃小的、躲大的；質量達標即獲勝，被更大的細胞吞掉即結束。可選簡單／普通／進階電腦對手，並可更換細胞樣式。\n操作：滑鼠移動、SPACE／Q 分裂、W／E 吐出質量；手機使用畫面按鍵。",
    how: "", featured: false, music: false, board: { order: "desc", unit: "質量", max: 100000 },
    tags: { single: true, multi: false, desktop: true, kbd: true, mobileP: true, touch: true, score: true, cloud: true },
    tagShow: { cloud: false },   // 只改「雲端存檔」標籤顯示為 ✘；cloud 仍需為 true，已兌換的細胞樣式才會存進帳號
  },
  {
    id: "puzzle", title: "2048", category: "益智", emoji: "🧩", icon: "icons/puzzle.svg",
    colors: ["#5b4bd6", "#2a2178"], path: "games/puzzle/index.html",
    desc: "合併相同數字，湊出 2048！\n規則：相同數字相鄰就合併成兩倍，棋盤全滿且無法合併即結束；可用分數買道具，登入後也可改用 M 點（清除 1 M、交換 0.5 M、復原 0.5 M）。\n操作：方向鍵／WASD，或滑動畫面。",
    how: "", featured: true, board: { order: "desc", unit: "分", max: 5000000 },
    tags: { single: true, multi: false, desktop: true, kbd: true, mobileP: true, touch: true, score: true, cloud: false }
  },
  {
    id: "block-blast", title: "方塊消消樂", category: "益智", emoji: "🟦", icon: "icons/block-blast.svg",
    colors: ["#2b62e0", "#0a1128"], path: "games/block-blast/index.html",
    desc: "把方塊放進棋盤，填滿整排或整列就消除！\n規則：10 × 10 棋盤，每次有 3 個方塊可放；連續消除有加成，可花分數換方塊、炸彈、清橫排；沒位置可放且買不起道具即結束。\n操作：拖曳方塊到棋盤，或點選方塊後點棋盤；電腦可按 P 暫停。",
    how: "", featured: true, board: { order: "desc", unit: "分", max: 2000000 },
    tags: { single: true, multi: false, desktop: true, kbd: false, mobileP: true, touch: true, score: true, cloud: true }
  },
  {
    id: "tetris", title: "俄羅斯方塊", category: "益智", emoji: "🧱", icon: "icons/tetris.svg",
    colors: ["#7a3fd1", "#120a30"], path: "games/tetris/index.html",
    desc: "經典俄羅斯方塊，疊滿整行就消除！\n規則：10 × 20 棋盤，方塊越落越快；除了經典 7 種，還有單格、長條等特殊方塊；可花分數換方塊、消底行、減速（每次使用加價）；方塊堆到頂端即結束。\n操作：←→ 移動、↑ 旋轉、↓ 加速、空白鍵直落、1–3 使用道具、P 暫停；手機使用畫面按鍵。",
    how: "", featured: false, board: { order: "desc", unit: "分", max: 2000000 },
    tags: { single: true, multi: false, desktop: true, kbd: true, mobileP: true, touch: true, score: true, cloud: true }
  },
  {
    id: "ooxx", title: "OOXX 圈叉", category: "益智", emoji: "⭕", icon: "icons/ooxx.svg",
    colors: ["#4a8f1c", "#17240f"], path: "games/ooxx/index.html", joinPath: "games/ooxx/online.html",
    desc: "經典圈圈叉叉，單人挑戰無敵電腦，或與朋友同機對戰！\n規則：3 × 3 棋盤，先連成一線（橫、直、斜）者獲勝，下滿平手；單人模式的電腦不會輸，可選符號與先後手。\n操作：點擊格子落子，或按 1–9 鍵、R 重新開始。",
    how: "", featured: false,
    tags: { single: true, multi: true, desktop: true, kbd: true, mobileP: true, touch: true, score: false, cloud: false }
  },
  {
    id: "1a2b", title: "1A2B 數字猜謎", category: "益智", emoji: "🔢", icon: "icons/1a2b.svg",
    colors: ["#5b4bd6", "#141a38"], path: "games/1a2b/index.html",
    desc: "經典 1A2B 猜數字，用最少次數破解電腦的答案！\n規則：猜出 4～10 位數字；A＝數字與位置都對，B＝數字對但位置不對；可自訂位數、答案與猜測是否重複，以及特殊 B 計分。遊戲會記錄各種規則下的個人最佳猜測次數。\n操作：點格子輸入、長按鎖定數字；電腦可用數字鍵、Backspace、Enter 送出、Esc 清除。",
    how: "", featured: false,
    tags: { single: true, multi: false, desktop: true, kbd: true, mobileP: true, touch: true, score: true, cloud: false }
  },
  {
    id: "fruit-slice", title: "水果忍者", category: "動作", emoji: "🍉", icon: "icons/fruit-slice.svg",
    colors: ["#0f766e", "#073b4c"], path: "games/fruit-slice/index.html",
    desc: "揮動刀刃切開飛出的水果，連擊越多分數越高！\n規則：60 秒內盡量得分，漏接水果會扣生命，切到炸彈直接結束。\n操作：滑鼠拖曳或手指滑動切水果。",
    how: "", featured: true, board: { order: "desc", unit: "分", max: 5000 },
    tags: { single: true, multi: false, desktop: true, kbd: false, mobileP: true, touch: true, score: true, cloud: false }
  },
  {
    id: "daily-crossing", title: "天天過馬路", category: "動作", emoji: "🐥", icon: "icons/daily-crossing.svg",
    colors: ["#3c8f4a", "#14301f"], path: "games/daily-crossing/index.html",
    desc: "躲開車流、穿越河流，看你能前進幾步！\n規則：每往前一步累積步數；被車撞到、落水或停太久被畫面追上即結束。可選主題、天氣與角色。\n操作：點擊畫面或按空白鍵前進，← → 或左右滑動橫移。",
    how: "", featured: false, board: { order: "desc", unit: "步", max: 100000 },
    tags: { single: true, multi: false, desktop: true, kbd: true, mobileP: true, touch: true, score: true, cloud: true },
    tagShow: { cloud: false },   // 只改「雲端存檔」標籤的顯示（✘：中途退出無法續玩）；cloud 仍需為 true，已兌換的角色／主題才會存進帳號
  },
  {
    id: "bingo", title: "賓果抽獎盤", category: "桌遊", emoji: "🧧", icon: "icons/bingo.svg",
    colors: ["#a8142a", "#4a0a14"], path: "games/bingo/index.html",
    desc: "聚會用的賓果抽獎盤：抽號、名次與進度一目了然。\n規則：主持人抽號、玩家用紙卡對號，並登錄名次。\n操作：滑鼠／觸控點擊，建議用電腦或平板橫向投屏。",
    how: "", featured: false, music: false,
    tags: { single: true, multi: false, desktop: true, kbd: false, mobileP: false, touch: true, score: false, cloud: true }
  },
  {
    id: "bingo-card", title: "賓果電子卡", category: "桌遊", emoji: "🎱", icon: "icons/bingo-card.svg",
    colors: ["#1f6a80", "#143b49"], path: "games/bingo-card/index.html",
    desc: "自己填號碼的 5 × 5 賓果卡，連線就 BINGO！\n規則：填入 24 格不重複的 1～75 號碼（中央 FREE），鎖定後點擊被叫出的號碼標記，連成線即得分。\n操作：滑鼠／觸控點擊。",
    how: "", featured: false, music: false,
    tags: { single: true, multi: false, desktop: true, kbd: false, mobileP: true, touch: true, score: false, cloud: true }
  },
  {
    id: "bingo-lobby", title: "多人賓果", category: "桌遊", emoji: "🎤", icon: "icons/bingo-lobby.svg",
    colors: ["#6d3fe0", "#241352"], path: "games/bingo-lobby/index.html", needLogin: true, joinPath: "games/bingo-lobby/index.html",
    desc: "多人一起玩的賓果（需登入）：選身份、建立或加入房間。\n規則：主持人建立房間並抽號，玩家用電子卡對號，連成線即 BINGO；旁觀者可看大螢幕，也可單機玩電子卡。\n操作：滑鼠／觸控點擊；大廳可用鍵盤 1–3 選身份。",
    how: "", featured: false, music: false,
    tags: { single: false, multi: true, desktop: true, kbd: false, mobileP: true, touch: true, score: false, cloud: true }
  },
  {
    id: "uno", title: "多人UNO", category: "紙牌", emoji: "🃏", icon: "icons/uno.svg",
    colors: ["#d7263d", "#3a0a14"], path: "games/uno/index.html", needLogin: true, joinPath: "games/uno/index.html",
    desc: "和朋友一起玩的多人 UNO（需登入）！\n規則：2–10 位玩家同場，先出完手牌者獲勝；有跳過、迴轉、+2、萬用牌與特殊道具，可建立公開或私人房間。\n操作：滑鼠／觸控點擊選牌與出牌；可用房間代碼加入好友的房間。\n連線同步：房間與牌桌由伺服器即時同步，斷線或重新整理後可回到原本的房間。",
    how: "", featured: false, music: true,
    tags: { single: false, multi: true, desktop: true, kbd: false, mobileP: true, touch: true, score: false, cloud: true }
  }
];
