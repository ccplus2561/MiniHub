(() => {
  "use strict";

  let context = null;
  let enabled = true;

  function getContext() {
    if (context) return context;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;

    context = new AudioContextClass();
    return context;
  }

  function tone(frequency, duration, type = "sine", volume = 0.035, endFrequency = frequency) {
    if (!enabled) return;

    try {
      const audioContext = getContext();
      if (!audioContext) return;

      if (audioContext.state === "suspended") {
        audioContext.resume().catch(() => {});
      }

      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const now = audioContext.currentTime;

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(1, endFrequency),
        now + duration
      );

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      oscillator.connect(gain);
      // 在 MiniHub 內套用大廳的音效音量
      gain.connect(window.MiniHub ? window.MiniHub.volume(audioContext, "sfx") : audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.02);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    } catch (error) {
      // Audio is optional; playback failures must never interrupt the game.
    }
  }

  function setEnabled(value) {
    enabled = Boolean(value);
  }

  function eat() {
    tone(660, 0.075, "sine", 0.025, 880);
  }

  function split() {
    tone(270, 0.12, "triangle", 0.04, 620);
  }

  function eject() {
    tone(460, 0.08, "sine", 0.025, 300);
  }

  function die() {
    tone(250, 0.34, "triangle", 0.045, 75);
  }

  function click() {
    tone(520, 0.045, "sine", 0.018, 620);
  }

  /* ---------- 背景音樂：柔和的空靈循環（Am - F - C - G），即時合成 ----------
     是否播放跟著大廳頂端的「背景音樂」按鈕與設定（MiniHub.musicOn）；單獨開啟本頁時預設播放。 */
  const musicOk = () => { try { return !window.MiniHub || window.MiniHub.musicOn(); } catch (e) { return true; } };
  const BPM = 92, STEP = 60 / BPM / 2;   // 八分音符
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  const CHORDS = [
    { bass: 33, notes: [57, 60, 64, 67] },   // Am
    { bass: 29, notes: [53, 57, 60, 64] },   // F
    { bass: 36, notes: [55, 60, 64, 67] },   // C
    { bass: 31, notes: [55, 59, 62, 67] }    // G
  ];
  const ARP = [0, 2, 1, 3, 2, 1, 3, 2];
  let musicBus = null, schedTimer = 0, nextTime = 0, stepIndex = 0;
  let musicPlaying = false, wantMusic = false;

  function ensureMusic() {
    if (musicBus) return true;
    const audioContext = getContext();
    if (!audioContext) return false;
    const lowpass = audioContext.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 2400;
    musicBus = audioContext.createGain();
    musicBus.gain.value = 0.55;
    musicBus.connect(lowpass);
    lowpass.connect(window.MiniHub && window.MiniHub.volume ? window.MiniHub.volume(audioContext, "music") : audioContext.destination);
    return true;
  }

  function musicNote(audioContext, time, frequency, duration, type, volume, attack = 0.012) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(gain);
    gain.connect(musicBus);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.02);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }

  function scheduleStep(index, time) {
    const audioContext = context;
    const chord = CHORDS[Math.floor(index / 8) % CHORDS.length];
    const k = index % 8;
    if (k === 0) {
      musicNote(audioContext, time, hz(chord.bass), STEP * 7.5, "triangle", 0.15, 0.03);          // 低音
      chord.notes.forEach(n => musicNote(audioContext, time, hz(n), STEP * 8.5, "sine", 0.04, 0.5)); // 和弦墊音
    }
    if (k === 4) musicNote(audioContext, time, hz(chord.bass + 7), STEP * 3.5, "triangle", 0.08, 0.03);
    musicNote(audioContext, time, hz(chord.notes[ARP[k]] + 12), STEP * 1.8, "sine", 0.05);          // 琶音
  }

  function scheduler() {
    if (!context) return;
    while (nextTime < context.currentTime + 0.3) {
      scheduleStep(stepIndex++, nextTime);
      nextTime += STEP;
    }
  }

  function haltMusic() {
    musicPlaying = false;
    clearInterval(schedTimer);
  }

  function musicStart() {
    wantMusic = true;
    try {
      if (musicPlaying || !musicOk() || !ensureMusic()) return;
      if (context.state === "suspended") context.resume().catch(() => {});
      musicPlaying = true;
      nextTime = context.currentTime + 0.08;
      scheduler();
      schedTimer = setInterval(scheduler, 100);
    } catch (error) {
      haltMusic();
    }
  }

  function musicStop() {
    wantMusic = false;
    haltMusic();
  }

  // 大廳設定 / 頂端音樂按鈕改變時：關閉就停、重新開啟就接著播
  function syncMusic() {
    if (!musicOk()) haltMusic();
    else if (wantMusic) musicStart();
  }
  try { if (window.MiniHub) window.MiniHub.onChange(syncMusic); } catch (e) { /* 忽略 */ }

  window.GameAudio = Object.freeze({
    musicStart,
    musicStop,
    sync: syncMusic,
    setEnabled,
    eat,
    split,
    eject,
    die,
    click
  });
})();
