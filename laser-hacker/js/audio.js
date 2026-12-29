// Laser Hacker - Procedural Web Audio Engine
// Works in any browser with zero external audio files required.

const SoundManager = (() => {
  let ctx = null;
  let enabled = true;
  let bgmTimer = null;
  let bgmStep = 0;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  }

  function playTone(freq, duration, type = "sine", volume = 0.08, endFreq = null) {
    if (!enabled) return;
    ensureContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), ctx.currentTime + duration);
    }

    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  // Subtle looping cyberpunk synth bassline
  const BGM_NOTES = [110, 110, 130.81, 110, 146.83, 130.81, 98, 110];

  function startMusic() {
    if (bgmTimer || !enabled) return;
    ensureContext();
    bgmTimer = setInterval(() => {
      if (!enabled) return;
      const note = BGM_NOTES[bgmStep % BGM_NOTES.length];
      playTone(note, 0.22, "triangle", 0.035);
      bgmStep += 1;
    }, 340);
  }

  function stopMusic() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  return {
    isEnabled: () => enabled,
    toggle() {
      enabled = !enabled;
      if (enabled) {
        ensureContext();
        startMusic();
      } else {
        stopMusic();
      }
      return enabled;
    },
    startMusic,
    stopMusic,
    playLaser() {
      playTone(880, 0.12, "sawtooth", 0.06, 320);
    },
    playAlarm() {
      playTone(620, 0.16, "square", 0.06, 420);
      setTimeout(() => playTone(620, 0.16, "square", 0.06, 420), 180);
    },
    playWin() {
      playTone(523.25, 0.14, "triangle", 0.09);
      setTimeout(() => playTone(659.25, 0.14, "triangle", 0.09), 120);
      setTimeout(() => playTone(783.99, 0.24, "triangle", 0.1), 240);
    },
    playLose() {
      playTone(300, 0.22, "sawtooth", 0.08, 180);
      setTimeout(() => playTone(200, 0.35, "sawtooth", 0.08, 90), 200);
    }
  };
})();
