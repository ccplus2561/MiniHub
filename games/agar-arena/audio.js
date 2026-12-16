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

  window.GameAudio = Object.freeze({
    setEnabled,
    eat,
    split,
    eject,
    die,
    click
  });
})();
