// Lightweight Web Audio API sound engine for Quiz Game Arena (no external audio files required)

export interface QuizGameSoundEngine {
  studentJoin: () => void;
  questionOpen: () => void;
  allAnswered: () => void;
  revealCorrect: () => void;
  replayTick: (stepIndex?: number) => void;
  podiumFanfare: () => void;
  studentCorrect: (streak?: number) => void;
  studentWrong: () => void;
  close: () => void;
}

export function createQuizGameSoundEngine(): QuizGameSoundEngine {
  let ctx: AudioContext | null = null;

  function getCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    try {
      if (!ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          ctx = new AudioCtx();
        }
      }
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return ctx;
    } catch {
      return null;
    }
  }

  function playTone(
    c: AudioContext,
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = "sine",
    volume = 0.14,
    endFreq?: number
  ) {
    const now = c.currentTime + startOffset;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    // Gentle pop when a student enters lobby
    studentJoin() {
      const c = getCtx();
      if (!c) return;
      playTone(c, 520, 0, 0.09, "sine", 0.09, 780);
    },

    // Crisp attention chime when opening a new question or starting game
    questionOpen() {
      const c = getCtx();
      if (!c) return;
      playTone(c, 587.33, 0, 0.14, "triangle", 0.13); // D5
      playTone(c, 880.0, 0.09, 0.22, "triangle", 0.14); // A5
    },

    // Soft completion bell when 100% of students answered
    allAnswered() {
      const c = getCtx();
      if (!c) return;
      playTone(c, 659.25, 0, 0.16, "sine", 0.12); // E5
      playTone(c, 987.77, 0.1, 0.28, "sine", 0.13); // B5
    },

    // Bright triumphant reveal chord when teacher reveals the correct answer
    revealCorrect() {
      const c = getCtx();
      if (!c) return;
      // C5 -> E5 -> G5 -> C6 bright chime
      playTone(c, 523.25, 0, 0.22, "triangle", 0.16);
      playTone(c, 659.25, 0.07, 0.25, "triangle", 0.16);
      playTone(c, 783.99, 0.14, 0.3, "triangle", 0.17);
      playTone(c, 1046.5, 0.21, 0.55, "sine", 0.18);
    },

    // Crisp ascending tick during unfreeze leaderboard replay
    replayTick(stepIndex = 0) {
      const c = getCtx();
      if (!c) return;
      const pitch = 520 * Math.pow(1.06, stepIndex % 10);
      playTone(c, pitch, 0, 0.11, "triangle", 0.13, pitch * 1.18);
    },

    // Celebratory fanfare for Top 3 podium / end of replay
    podiumFanfare() {
      const c = getCtx();
      if (!c) return;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach((freq, i) => {
        playTone(c, freq, i * 0.085, i === notes.length - 1 ? 0.65 : 0.28, "triangle", 0.15);
      });
    },

    // Student answered correctly (pitch rises slightly with streak)
    studentCorrect(streak = 1) {
      const c = getCtx();
      if (!c) return;
      const mult = Math.pow(1.045, Math.min(8, Math.max(0, streak - 1)));
      playTone(c, 587.33 * mult, 0, 0.14, "sine", 0.14);
      playTone(c, 880.0 * mult, 0.08, 0.28, "triangle", 0.15);
    },

    // Student answered incorrectly (soft low muted tone)
    studentWrong() {
      const c = getCtx();
      if (!c) return;
      playTone(c, 260, 0, 0.16, "sawtooth", 0.07, 195);
      playTone(c, 195, 0.12, 0.22, "triangle", 0.08, 150);
    },

    close() {
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
