// Lightweight Web Audio API sound engine for Quiz Game Arena (no external audio files required)

export interface QuizGameSoundEngine {
  studentJoin: () => void;
  questionOpen: () => void;
  allAnswered: () => void;
  revealCorrect: () => void;
  replayTick: (stepIndex?: number) => void;
  podiumFanfare: () => void;
  drumroll: (durationSec?: number) => void;
  podiumRankReveal: (rank: 2 | 3) => void;
  victoryCeremony: () => void;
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

    // Suspenseful snare drumroll crescendo before revealing Top 3
    drumroll(durationSec = 1.35) {
      const c = getCtx();
      if (!c) return;
      const sampleRate = c.sampleRate;
      const hitLen = Math.floor(sampleRate * 0.045);
      const buffer = c.createBuffer(1, hitLen, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < hitLen; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (hitLen * 0.35));
      }

      const hits = Math.max(10, Math.floor(durationSec * 16));
      for (let i = 0; i < hits; i++) {
        const progress = i / Math.max(1, hits - 1);
        const start = c.currentTime + progress * durationSec;
        const src = c.createBufferSource();
        src.buffer = buffer;

        const filter = c.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(900 + progress * 550, start);
        filter.Q.setValueAtTime(1.4, start);

        const gain = c.createGain();
        const vol = 0.04 + progress * 0.14;
        gain.gain.setValueAtTime(vol, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.045);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(c.destination);
        src.start(start);
        src.stop(start + 0.05);
      }
    },

    // Bright reveal chord for Rank 3 (Bronze) and Rank 2 (Silver)
    podiumRankReveal(rank: 2 | 3) {
      const c = getCtx();
      if (!c) return;
      // Rank 3: G major (G4-B4-D5-G5), Rank 2: A major (A4-C#5-E5-A5)
      const chord =
        rank === 3
          ? [392.0, 493.88, 587.33, 783.99]
          : [440.0, 554.37, 659.25, 880.0];
      chord.forEach((freq, i) => {
        playTone(c, freq, i * 0.06, 0.55, "triangle", 0.15);
      });
    },

    // Full ~5.2s celebratory Victory Ceremony music (2-voice brass fanfare + bass + sparkle chord)
    victoryCeremony() {
      const c = getCtx();
      if (!c) return;
      // Melody (Heroic Victory Fanfare in C Major): [freq, startSec, durSec]
      const melody: Array<[number, number, number]> = [
        [523.25, 0.0, 0.14], // C5
        [523.25, 0.15, 0.14], // C5
        [523.25, 0.3, 0.14], // C5
        [659.25, 0.45, 0.38], // E5
        [587.33, 0.85, 0.22], // D5
        [659.25, 1.1, 0.22], // E5
        [783.99, 1.35, 0.52], // G5
        // Phrase 2 (ascending climax)
        [659.25, 1.95, 0.18], // E5
        [783.99, 2.15, 0.18], // G5
        [880.0, 2.35, 0.34], // A5
        [783.99, 2.72, 0.22], // G5
        [880.0, 2.97, 0.22], // A5
        [987.77, 3.22, 0.26], // B5
        [1046.5, 3.52, 1.35], // C6 triumphant hold!
      ];

      // Warm bass harmony
      const bass: Array<[number, number, number]> = [
        [261.63, 0.0, 0.8], // C4
        [196.0, 0.85, 0.48], // G3
        [261.63, 1.35, 0.55], // C4
        [220.0, 1.95, 0.72], // A3
        [246.94, 2.72, 0.72], // B3
        [261.63, 3.52, 1.4], // C4
        [329.63, 3.52, 1.4], // E4
        [392.0, 3.52, 1.4], // G4
      ];

      for (const [freq, start, dur] of melody) {
        playTone(c, freq, start, dur, "triangle", 0.17);
        // Subtle bright harmonic layer
        playTone(c, freq * 2, start, dur * 0.7, "sine", 0.045);
      }

      for (const [freq, start, dur] of bass) {
        playTone(c, freq, start, dur, "sine", 0.11);
      }

      // Final celebratory sparkle arpeggio on the C6 climax
      const sparkle = [1046.5, 1318.51, 1567.98, 2093.0];
      sparkle.forEach((freq, i) => {
        playTone(c, freq, 3.6 + i * 0.09, 0.75, "sine", 0.07);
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
