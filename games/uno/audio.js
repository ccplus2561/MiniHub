(() => {
  "use strict";

  let audioContext = null;
  let enabled = true;
  let lastSoundAt = -1000;   // 最近一次發出音效的時間（讓「所有按鈕都有聲音」不會跟原本的音效重疊）

  function getAudioContext() {
    if (audioContext) {
      return audioContext;
    }

    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;

    if (!AudioContextConstructor) {
      return null;
    }

    try {
      audioContext = new AudioContextConstructor();
      return audioContext;
    } catch (error) {
      return null;
    }
  }

  // 大廳的「全部靜音 / 音效」開關（MiniHub.sfxOn）＋ 遊戲內自己的音效開關
  function allowed() {
    return enabled && (!window.MiniHub || window.MiniHub.sfxOn());
  }

  function playTone(frequency, startOffset, duration, waveform, volume) {
    lastSoundAt = performance.now();
    if (!allowed()) {
      return;
    }

    const context = getAudioContext();

    if (!context) {
      return;
    }

    try {
      if (context.state === "suspended") {
        context.resume().catch(() => {});
      }

      const startTime = context.currentTime + startOffset;
      const oscillator = context.createOscillator();
      const gain = context.createGain();

      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(frequency, startTime);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      oscillator.connect(gain);
      gain.connect(window.MiniHub ? window.MiniHub.volume(context, "sfx") : context.destination);   // 大廳音效音量滑桿
      oscillator.start(startTime);
      oscillator.stop(startTime + duration + 0.02);
    } catch (error) {
      // Audio failures should never interrupt the lobby.
    }
  }

  // 短噪音：模擬紙牌摩擦、拍桌聲
  let noiseBuffer = null;
  function playNoise(startOffset, duration, frequency, volume) {
    lastSoundAt = performance.now();
    const context = allowed() && getAudioContext();
    if (!context) return;
    try {
      if (context.state === "suspended") context.resume().catch(() => {});
      if (!noiseBuffer) {
        noiseBuffer = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      }
      const start = context.currentTime + startOffset;
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      source.buffer = noiseBuffer;
      filter.type = "bandpass";
      filter.frequency.value = frequency;
      filter.Q.value = 0.8;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(window.MiniHub ? window.MiniHub.volume(context, "sfx") : context.destination);
      source.start(start);
      source.stop(start + duration + 0.02);
    } catch (error) { /* 音效失敗不影響遊戲 */ }
  }

  function setEnabled(value) {
    enabled = Boolean(value);
  }

  function tap() {
    playTone(640, 0, 0.075, "sine", 0.035);
  }

  function success() {
    playTone(523.25, 0, 0.11, "triangle", 0.045);
    playTone(783.99, 0.09, 0.16, "triangle", 0.04);
  }

  function error() {
    playTone(220, 0, 0.13, "triangle", 0.035);
    playTone(185, 0.1, 0.16, "triangle", 0.03);
  }

  function open() {
    playTone(392, 0, 0.08, "sine", 0.025);
    playTone(587.33, 0.07, 0.1, "sine", 0.025);
  }

  function close() {
    playTone(587.33, 0, 0.07, "sine", 0.022);
    playTone(392, 0.06, 0.09, "sine", 0.02);
  }

  // ---------- 階段 5：遊戲事件音效掛點 ----------
  // 每個事件先用簡單合成音當占位；之後有音檔時，在 SOUND_FILES 填路徑即可，
  // 或在別的程式呼叫 GameAudio.register("play", "assets/sfx/play.mp3")。
  const SOUND_FILES = {
    deal: null,        // 發牌（每張）
    play: null,        // 出牌
    draw: null,        // 抽牌
    yourTurn: null,    // 輪到你
    otherTurn: null,   // 輪到別人
    skip: null,        // 出「跳過」
    reverse: null,     // 出「迴轉」
    plus2: null,       // 出「+2」
    wild: null,        // 出萬用牌
    wildDraw4: null,   // 出萬用 +4
    colorPick: null,   // 選好顏色
    uno: null,         // 喊 UNO
    timerWarn: null,   // 倒數快結束
    item: null,        // 使用道具
    emote: null,       // 表情／快速訊息
    playerJoin: null,  // 玩家加入
    playerLeave: null, // 玩家離開
    roundEnd: null,    // 回合結算
    win: null,         // 獲勝
    lose: null,        // 落敗
    swish: null,       // 往上滑出牌
    shuffle: null,     // 洗牌
    thud: null,        // 被罰抽多張
    tick: null,        // 倒數最後 3 秒
    caught: null       // 抓 UNO／駁回
  };

  const PLACEHOLDER_TONES = {
    deal: [["noise", 0, 0.05, 2600, 0.09]],
    play: [["noise", 0, 0.09, 1800, 0.14], [170, 0.06, 0.09, "sine", 0.07]],
    draw: [["noise", 0, 0.13, 1100, 0.11], [390, 0.05, 0.08, "sine", 0.02]],
    yourTurn: [[659.25, 0, 0.1, "triangle", 0.04], [987.77, 0.09, 0.16, "triangle", 0.035]],
    otherTurn: [[330, 0, 0.06, "sine", 0.015]],
    skip: [[300, 0, 0.08, "square", 0.018], [300, 0.1, 0.08, "square", 0.015]],
    reverse: [[700, 0, 0.07, "sine", 0.03], [500, 0.06, 0.09, "sine", 0.03]],
    plus2: [[440, 0, 0.07, "sawtooth", 0.018], [554.37, 0.07, 0.1, "sawtooth", 0.018]],
    wild: [[523.25, 0, 0.07, "triangle", 0.03], [659.25, 0.06, 0.07, "triangle", 0.03], [783.99, 0.12, 0.12, "triangle", 0.03]],
    wildDraw4: [[392, 0, 0.08, "sawtooth", 0.02], [311.13, 0.08, 0.08, "sawtooth", 0.02], [261.63, 0.16, 0.16, "sawtooth", 0.02]],
    colorPick: [[783.99, 0, 0.1, "sine", 0.03]],
    uno: [[880, 0, 0.09, "square", 0.02], [1174.66, 0.08, 0.16, "square", 0.02]],
    timerWarn: [[1046.5, 0, 0.05, "sine", 0.02]],
    item: [[600, 0, 0.06, "triangle", 0.03], [900, 0.05, 0.12, "triangle", 0.03]],
    emote: [[740, 0, 0.06, "sine", 0.025]],
    playerJoin: [[523.25, 0, 0.08, "sine", 0.03], [659.25, 0.07, 0.1, "sine", 0.03]],
    playerLeave: [[493.88, 0, 0.08, "sine", 0.025], [392, 0.07, 0.1, "sine", 0.02]],
    roundEnd: [[523.25, 0, 0.1, "triangle", 0.035], [659.25, 0.1, 0.1, "triangle", 0.035], [783.99, 0.2, 0.18, "triangle", 0.035]],
    win: [[523.25, 0, 0.1, "triangle", 0.04], [659.25, 0.1, 0.1, "triangle", 0.04], [783.99, 0.2, 0.1, "triangle", 0.04], [1046.5, 0.3, 0.25, "triangle", 0.04]],
    lose: [[392, 0, 0.14, "triangle", 0.03], [349.23, 0.14, 0.14, "triangle", 0.03], [293.66, 0.28, 0.24, "triangle", 0.03]],
    swish: [["noise", 0, 0.16, 3200, 0.1]],
    shuffle: [0, 1, 2, 3, 4, 5, 6].map(i => ["noise", i * 0.055, 0.05, 1500 + (i % 3) * 500, 0.1]),
    thud: [[110, 0, 0.22, "sine", 0.16], ["noise", 0, 0.12, 500, 0.14]],
    tick: [[1318.5, 0, 0.04, "square", 0.025]],
    caught: [[880, 0, 0.08, "square", 0.03], [587.33, 0.09, 0.08, "square", 0.03], [880, 0.18, 0.14, "square", 0.03]]
  };

  const fileCache = {};

  function register(name, url) {
    if (!(name in SOUND_FILES)) return false;
    SOUND_FILES[name] = url || null;
    delete fileCache[name];
    return true;
  }

  function playFile(name) {
    const url = SOUND_FILES[name];
    if (!url || typeof Audio === "undefined") return false;
    try {
      if (!fileCache[name]) fileCache[name] = new Audio(url);
      const node = fileCache[name].cloneNode();
      node.volume = window.MiniHub ? Math.min(1, window.MiniHub.volGain("sfx") / 3) : 0.6;
      const result = node.play();
      if (result && typeof result.catch === "function") result.catch(() => {});
      return true;
    } catch (error) {
      return false;
    }
  }

  function playEvent(name) {
    lastSoundAt = performance.now();
    if (!allowed()) return;
    if (playFile(name)) return;
    (PLACEHOLDER_TONES[name] || []).forEach(tone => (tone[0] === "noise" ? playNoise(...tone.slice(1)) : playTone(...tone)));
  }

  const events = {};
  Object.keys(SOUND_FILES).forEach(name => {
    events[name] = () => playEvent(name);
  });

  // ---------- 所有按鈕都有音效 ----------
  // 點到任何按鈕／開關／連結時，如果這次點擊沒有別的程式發出聲音，就補一個點擊音
  const CLICKABLE = 'button, [role="button"], [role="switch"], a[href], summary, select, input[type="checkbox"], input[type="radio"], label[for]';
  document.addEventListener("click", event => {
    const target = event.target && event.target.closest ? event.target.closest(CLICKABLE) : null;
    if (!target || target.disabled || target.getAttribute("aria-disabled") === "true") return;
    const clickedAt = performance.now();
    window.setTimeout(() => { if (lastSoundAt < clickedAt) tap(); }, 0);
  }, true);

  // ---------- 背景音樂 ----------
  // 全部用 Web Audio 即時合成（不需要音檔）。開關與音量一律跟著 MiniHub 頂端的「背景音樂」按鈕與設定頁。
  const musicAllowed = () => { try { return !window.MiniHub || window.MiniHub.musicOn(); } catch (error) { return true; } };
  const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);
  const BEAT = 60 / 108;   // 108 BPM
  const CHORDS = [         // C → Am → F → G
    { bass: 48, tri: [60, 64, 67] },
    { bass: 45, tri: [57, 60, 64] },
    { bass: 41, tri: [57, 60, 65] },
    { bass: 43, tri: [59, 62, 67] }
  ];
  const MELODY_ODDS = [0.9, 0.35, 0.65, 0.3, 0.85, 0.35, 0.65, 0.5];
  let musicBus = null;
  let musicTimer = 0;
  let nextBar = 0;
  let barIndex = 0;
  let melodyPos = 3;

  function ensureMusicBus(context) {
    if (musicBus) return musicBus;
    musicBus = context.createGain();
    musicBus.gain.value = musicAllowed() ? 1 : 0;
    musicBus.connect(window.MiniHub ? window.MiniHub.volume(context, "music") : context.destination);
    return musicBus;
  }

  function musicTone(context, time, midi, duration, type, volume, lowpass) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz(midi), time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(gain);
    let out = gain;
    if (lowpass) {
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = lowpass;
      gain.connect(filter);
      out = filter;
    }
    out.connect(musicBus);
    osc.start(time);
    osc.stop(time + duration + 0.05);
  }

  function scheduleBar(context, time) {
    const chord = CHORDS[barIndex % CHORDS.length];
    barIndex += 1;
    if (!musicAllowed()) return;   // 音樂關閉時不排程，重新開啟後從下一小節接上
    const step = BEAT / 2;
    // 低音：第 1、3 拍＋偶爾加一個五度
    musicTone(context, time, chord.bass, BEAT * 0.9, "triangle", 0.07, 520);
    musicTone(context, time + BEAT * 2, chord.bass, BEAT * 0.9, "triangle", 0.06, 520);
    if (Math.random() < 0.45) musicTone(context, time + step * 7, chord.bass + 7, BEAT * 0.45, "triangle", 0.045, 520);
    // 和弦：反拍輕快的短音
    [2, 6].forEach(position => chord.tri.forEach(midi => musicTone(context, time + step * position, midi, 0.2, "square", 0.01, 1500)));
    // 旋律：在和弦音與五聲音階之間隨機漫步
    const pool = [];
    chord.tri.forEach(midi => pool.push(midi + 12, midi + 24));
    pool.sort((a, b) => a - b);
    for (let i = 0; i < 8; i += 1) {
      if (Math.random() >= MELODY_ODDS[i]) continue;
      melodyPos = Math.max(0, Math.min(pool.length - 1, melodyPos + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
      musicTone(context, time + step * i, pool[melodyPos], 0.3, "triangle", 0.04, 3200);
    }
  }

  function musicTick() {
    const context = audioContext;
    if (!context || context.state !== "running") return;
    while (nextBar < context.currentTime + 1.0) {
      nextBar = Math.max(nextBar, context.currentTime + 0.05);
      scheduleBar(context, nextBar);
      nextBar += BEAT * 4;
    }
  }

  function startMusic() {
    const context = getAudioContext();
    if (!context || musicTimer) return;
    ensureMusicBus(context);
    nextBar = context.currentTime + 0.1;
    musicTimer = window.setInterval(musicTick, 250);
    musicTick();
  }

  function syncMusic() {
    if (!audioContext || !musicBus) return;
    musicBus.gain.cancelScheduledValues(audioContext.currentTime);
    musicBus.gain.setTargetAtTime(musicAllowed() ? 1 : 0, audioContext.currentTime, 0.08);
  }

  // 瀏覽器規定要玩家操作過才能出聲：第一次點擊／按鍵後開始播放
  const UNLOCK_EVENTS = ["pointerdown", "pointerup", "touchend", "keydown", "click"];
  function unlockAudio() {
    const context = getAudioContext();
    if (!context) return;
    const go = () => {
      if (context.state !== "running") return;
      startMusic();
      UNLOCK_EVENTS.forEach(name => document.removeEventListener(name, unlockAudio, true));
    };
    context.resume().then(go, () => {});
    go();
  }
  UNLOCK_EVENTS.forEach(name => document.addEventListener(name, unlockAudio, true));
  document.addEventListener("visibilitychange", () => {
    if (!audioContext) return;
    if (document.hidden) audioContext.suspend().catch(() => {});
    else audioContext.resume().catch(() => {});
  });
  try { if (window.MiniHub) window.MiniHub.onChange(syncMusic); } catch (error) { /* 略過 */ }

  window.GameAudio = Object.freeze({
    setEnabled,
    tap,
    success,
    error,
    open,
    close,
    register,
    play: playEvent,
    eventNames: Object.freeze(Object.keys(SOUND_FILES)),
    ...events
  });
})();
