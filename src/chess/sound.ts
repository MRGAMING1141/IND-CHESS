import type { SoundPackId } from './types';
import { triggerHaptic } from './haptics';

class ChessSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public enabled = true;
  public pack: SoundPackId = 'classic_wood';
  private _volume = 0.85;
  private previewTimers: number[] = [];

  get volume(): number {
    return this._volume;
  }

  set volume(val: number) {
    if (!Number.isFinite(val)) return;
    this._volume = Math.min(1, Math.max(0, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.effectiveGain(), this.ctx.currentTime, 0.015);
    }
  }

  private effectiveGain(): number {
    if (!this.enabled) return 0;
    return this._volume;
  }

  private ensureContext(): { ctx: AudioContext; out: AudioNode } | null {
    if (this.effectiveGain() <= 0 || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(14, ctx.currentTime);
      compressor.ratio.setValueAtTime(5, ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(this.effectiveGain(), ctx.currentTime);

      compressor.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.compressor = compressor;
      this.masterGain = master;
    }

    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(this.effectiveGain(), this.ctx.currentTime);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.compressor) return null;
    return { ctx: this.ctx, out: this.compressor };
  }

  public unlock() {
    this.ensureContext();
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private triggerWoodResonance(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    options: {
      startFreq: number;
      endFreq: number;
      duration: number;
      peak: number;
      type?: OscillatorType;
      filterFreq?: number;
      q?: number;
    },
  ) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = options.type ?? 'triangle';
    osc.frequency.setValueAtTime(options.startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(24, options.endFreq),
      startTime + options.duration,
    );

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(options.filterFreq ?? 1100, startTime);
    filter.Q.setValueAtTime(options.q ?? 1.8, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0005, options.peak), startTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + options.duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    osc.start(startTime);
    osc.stop(startTime + options.duration + 0.025);
  }

  private triggerNoiseBurst(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    options: {
      centerFreq: number;
      q: number;
      duration: number;
      peak: number;
      filterType?: BiquadFilterType;
    },
  ) {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType ?? 'bandpass';
    filter.frequency.setValueAtTime(options.centerFreq, startTime);
    filter.Q.setValueAtTime(options.q, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0005, options.peak), startTime + 0.0018);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + options.duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    src.start(startTime);
    src.stop(startTime + options.duration + 0.02);
  }

  private triggerTone(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    freq: number,
    duration: number,
    type: OscillatorType,
    peak: number,
    endFreq?: number,
    attackSec: number = 0.008,
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0005, peak), startTime + attackSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.025);
  }

  /** Rich wooden "tok" (or active equipped pack variation) for standard piece placement */
  playMove(overridePack?: SoundPackId) {
    if (!overridePack) triggerHaptic('move');
    try {
      const audio = this.ensureContext();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      const pack = overridePack ?? this.pack;

      if (pack === 'marble_click') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 2100, q: 3.1, duration: 0.022, peak: 0.36 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 760,
          endFreq: 260,
          duration: 0.055,
          peak: 0.42,
          type: 'sine',
          filterFreq: 2400,
        });
        this.triggerWoodResonance(ctx, out, now + 0.004, {
          startFreq: 310,
          endFreq: 135,
          duration: 0.048,
          peak: 0.24,
          type: 'triangle',
          filterFreq: 950,
        });
        return;
      }

      if (pack === 'crystal_chime') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 3200, q: 3.4, duration: 0.018, peak: 0.18 });
        this.triggerTone(ctx, out, now, 1174.66, 0.11, 'sine', 0.28, 1080, 0.003);
        this.triggerTone(ctx, out, now + 0.012, 1760.0, 0.09, 'triangle', 0.14, 1720, 0.003);
        return;
      }

      if (pack === 'blitz_percussion') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 2650, q: 3.4, duration: 0.016, peak: 0.42 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 560,
          endFreq: 205,
          duration: 0.042,
          peak: 0.5,
          type: 'triangle',
          filterFreq: 2200,
        });
        return;
      }

      if (pack === 'grandmaster_felt') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 520, q: 1.8, duration: 0.028, peak: 0.24 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 245,
          endFreq: 86,
          duration: 0.095,
          peak: 0.56,
          type: 'sine',
          filterFreq: 680,
        });
        return;
      }

      if (pack === 'bamboo_tap') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 1900, q: 3.8, duration: 0.018, peak: 0.28 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 680,
          endFreq: 310,
          duration: 0.055,
          peak: 0.48,
          type: 'sine',
          filterFreq: 1800,
        });
        return;
      }

      if (pack === 'vinyl_snap') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 1450, q: 2.2, duration: 0.022, peak: 0.36 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 420,
          endFreq: 165,
          duration: 0.05,
          peak: 0.46,
          type: 'triangle',
          filterFreq: 1400,
        });
        return;
      }

      if (pack === 'brass_bell') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 3200, q: 3.0, duration: 0.014, peak: 0.22 });
        this.triggerTone(ctx, out, now, 1174.66, 0.085, 'sine', 0.22, 1120, 0.002);
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 420,
          endFreq: 180,
          duration: 0.048,
          peak: 0.34,
          type: 'triangle',
          filterFreq: 1800,
        });
        return;
      }

      if (pack === 'thunder_board') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 620, q: 1.4, duration: 0.046, peak: 0.4 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 165,
          endFreq: 44,
          duration: 0.14,
          peak: 0.72,
          type: 'sine',
          filterFreq: 380,
        });
        return;
      }

      if (pack === 'oak_tournament') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 840, q: 2.2, duration: 0.028, peak: 0.3 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 265,
          endFreq: 96,
          duration: 0.088,
          peak: 0.54,
          type: 'triangle',
          filterFreq: 980,
        });
        return;
      }

      if (pack === 'porcelain_click') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 3100, q: 3.4, duration: 0.018, peak: 0.32 });
        this.triggerTone(ctx, out, now, 1396.91, 0.068, 'sine', 0.24, 1320, 0.001);
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 620,
          endFreq: 240,
          duration: 0.042,
          peak: 0.32,
          type: 'sine',
          filterFreq: 2400,
        });
        return;
      }

      if (pack === 'imperial_gong') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 540, q: 1.4, duration: 0.042, peak: 0.32 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 145,
          endFreq: 52,
          duration: 0.16,
          peak: 0.68,
          type: 'sine',
          filterFreq: 340,
        });
        this.triggerTone(ctx, out, now + 0.008, 523.25, 0.14, 'triangle', 0.18, 512, 0.004);
        return;
      }

      if (pack === 'studio_bass') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 680, q: 2.0, duration: 0.032, peak: 0.3 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 205,
          endFreq: 58,
          duration: 0.11,
          peak: 0.62,
          type: 'sine',
          filterFreq: 520,
        });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 340,
          endFreq: 120,
          duration: 0.07,
          peak: 0.34,
          type: 'triangle',
          filterFreq: 860,
        });
        return;
      }

      // Default: Warm tournament wooden "tok"
      this.triggerNoiseBurst(ctx, out, now, {
        centerFreq: 980,
        q: 2.4,
        duration: 0.024,
        peak: 0.32,
      });
      this.triggerWoodResonance(ctx, out, now, {
        startFreq: 335,
        endFreq: 132,
        duration: 0.072,
        peak: 0.48,
        type: 'triangle',
        filterFreq: 1050,
      });
      this.triggerWoodResonance(ctx, out, now + 0.002, {
        startFreq: 175,
        endFreq: 76,
        duration: 0.068,
        peak: 0.36,
        type: 'sine',
        filterFreq: 580,
      });
    } catch {
      // Ignore audio errors cleanly
    }
  }

  /** Sharper, heavier wooden snap + chesty thud for captures */
  playCapture(overridePack?: SoundPackId) {
    if (!overridePack) triggerHaptic('capture');
    try {
      const audio = this.ensureContext();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      const pack = overridePack ?? this.pack;

      if (pack === 'marble_click') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 2800, q: 1.8, duration: 0.048, peak: 0.52 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 960,
          endFreq: 230,
          duration: 0.078,
          peak: 0.52,
          type: 'triangle',
          filterFreq: 2900,
        });
        this.triggerWoodResonance(ctx, out, now + 0.012, {
          startFreq: 250,
          endFreq: 78,
          duration: 0.115,
          peak: 0.52,
          type: 'sine',
          filterFreq: 720,
        });
        return;
      }

      if (pack === 'crystal_chime') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 3600, q: 2.4, duration: 0.036, peak: 0.32 });
        this.triggerTone(ctx, out, now, 1318.51, 0.15, 'sine', 0.34, 1240, 0.003);
        this.triggerTone(ctx, out, now + 0.015, 1975.53, 0.14, 'triangle', 0.2, 1900, 0.003);
        this.triggerWoodResonance(ctx, out, now + 0.008, {
          startFreq: 280,
          endFreq: 90,
          duration: 0.12,
          peak: 0.42,
          type: 'sine',
          filterFreq: 680,
        });
        return;
      }

      if (pack === 'blitz_percussion') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 3100, q: 2.1, duration: 0.034, peak: 0.54 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 780,
          endFreq: 195,
          duration: 0.058,
          peak: 0.56,
          type: 'triangle',
          filterFreq: 2600,
        });
        this.triggerWoodResonance(ctx, out, now + 0.008, {
          startFreq: 290,
          endFreq: 95,
          duration: 0.075,
          peak: 0.44,
          type: 'sine',
          filterFreq: 900,
        });
        return;
      }

      if (pack === 'grandmaster_felt') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 860, q: 1.5, duration: 0.045, peak: 0.38 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 320,
          endFreq: 84,
          duration: 0.11,
          peak: 0.6,
          type: 'triangle',
          filterFreq: 980,
        });
        this.triggerWoodResonance(ctx, out, now + 0.01, {
          startFreq: 155,
          endFreq: 48,
          duration: 0.145,
          peak: 0.68,
          type: 'sine',
          filterFreq: 420,
        });
        return;
      }

      if (pack === 'bamboo_tap') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 2200, q: 3.2, duration: 0.028, peak: 0.42 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 820,
          endFreq: 340,
          duration: 0.072,
          peak: 0.54,
          type: 'sine',
          filterFreq: 2100,
        });
        this.triggerWoodResonance(ctx, out, now + 0.012, {
          startFreq: 520,
          endFreq: 240,
          duration: 0.08,
          peak: 0.4,
          type: 'triangle',
          filterFreq: 1400,
        });
        return;
      }

      if (pack === 'vinyl_snap') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 1750, q: 1.9, duration: 0.036, peak: 0.48 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 560,
          endFreq: 150,
          duration: 0.07,
          peak: 0.54,
          type: 'triangle',
          filterFreq: 1650,
        });
        this.triggerWoodResonance(ctx, out, now + 0.012, {
          startFreq: 240,
          endFreq: 72,
          duration: 0.1,
          peak: 0.48,
          type: 'sine',
          filterFreq: 680,
        });
        return;
      }

      if (pack === 'brass_bell') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 3600, q: 2.2, duration: 0.026, peak: 0.34 });
        this.triggerTone(ctx, out, now, 1396.91, 0.14, 'triangle', 0.3, 1340, 0.002);
        this.triggerTone(ctx, out, now + 0.012, 2093.0, 0.11, 'sine', 0.2, 2020, 0.002);
        this.triggerWoodResonance(ctx, out, now + 0.008, {
          startFreq: 260,
          endFreq: 86,
          duration: 0.11,
          peak: 0.44,
          type: 'sine',
          filterFreq: 640,
        });
        return;
      }

      if (pack === 'thunder_board') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 880, q: 1.2, duration: 0.085, peak: 0.58 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 220,
          endFreq: 42,
          duration: 0.21,
          peak: 0.85,
          type: 'sine',
          filterFreq: 340,
        });
        this.triggerWoodResonance(ctx, out, now + 0.015, {
          startFreq: 390,
          endFreq: 95,
          duration: 0.12,
          peak: 0.46,
          type: 'triangle',
          filterFreq: 980,
        });
        return;
      }

      if (pack === 'oak_tournament') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 1180, q: 1.8, duration: 0.044, peak: 0.44 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 310,
          endFreq: 92,
          duration: 0.115,
          peak: 0.62,
          type: 'triangle',
          filterFreq: 1120,
        });
        return;
      }

      if (pack === 'porcelain_click') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 3600, q: 3.0, duration: 0.028, peak: 0.42 });
        this.triggerTone(ctx, out, now, 1760.0, 0.11, 'sine', 0.28, 1680, 0.001);
        this.triggerTone(ctx, out, now + 0.012, 2637.02, 0.085, 'sine', 0.16, 2550, 0.001);
        return;
      }

      if (pack === 'imperial_gong') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 720, q: 1.2, duration: 0.075, peak: 0.5 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 180,
          endFreq: 40,
          duration: 0.24,
          peak: 0.82,
          type: 'sine',
          filterFreq: 320,
        });
        this.triggerTone(ctx, out, now + 0.01, 440.0, 0.24, 'triangle', 0.24, 430, 0.006);
        this.triggerTone(ctx, out, now + 0.018, 880.0, 0.18, 'sine', 0.14, 865, 0.006);
        return;
      }

      if (pack === 'studio_bass') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 1450, q: 1.5, duration: 0.056, peak: 0.46 });
        this.triggerWoodResonance(ctx, out, now, {
          startFreq: 490,
          endFreq: 112,
          duration: 0.088,
          peak: 0.52,
          type: 'triangle',
          filterFreq: 1550,
        });
        this.triggerWoodResonance(ctx, out, now + 0.008, {
          startFreq: 160,
          endFreq: 38,
          duration: 0.175,
          peak: 0.78,
          type: 'sine',
          filterFreq: 340,
        });
        return;
      }

      // Classic Wood Capture: crisp double-transient crack + weighted board thud
      this.triggerNoiseBurst(ctx, out, now, {
        centerFreq: 1850,
        q: 1.6,
        duration: 0.052,
        peak: 0.52,
      });
      this.triggerWoodResonance(ctx, out, now, {
        startFreq: 640,
        endFreq: 148,
        duration: 0.075,
        peak: 0.5,
        type: 'triangle',
        filterFreq: 2150,
      });
      this.triggerWoodResonance(ctx, out, now + 0.014, {
        startFreq: 215,
        endFreq: 52,
        duration: 0.135,
        peak: 0.66,
        type: 'sine',
        filterFreq: 460,
      });
    } catch {
      // Ignore audio errors cleanly
    }
  }

  /** Crisp viral bubble pop sound for Reel Mode CapturePop */
  playCapturePop() {
    try {
      const audio = this.ensureContext();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      this.triggerWoodResonance(ctx, out, now, {
        startFreq: 520,
        endFreq: 1450,
        duration: 0.065,
        peak: 0.44,
        type: 'sine',
        filterFreq: 3200,
      });
      this.triggerNoiseBurst(ctx, out, now + 0.01, {
        centerFreq: 2600,
        q: 2.2,
        duration: 0.028,
        peak: 0.28,
      });
    } catch {
      // Ignore audio errors cleanly
    }
  }

  /** Plays a rhythmic Move -> Capture -> Check preview sequence for Shop sound pack previews */
  previewSoundPack(pack: SoundPackId) {
    if (typeof window !== 'undefined') {
      this.previewTimers.forEach((id) => window.clearTimeout(id));
      this.previewTimers = [];
    }
    this.playMove(pack);
    if (typeof window !== 'undefined') {
      this.previewTimers.push(window.setTimeout(() => this.playCapture(pack), 260));
      this.previewTimers.push(window.setTimeout(() => this.playCheck(pack), 560));
    }
  }

  /** Double knock adapted to active sound pack for castling */
  playCastle(overridePack?: SoundPackId) {
    if (!overridePack) triggerHaptic('castle');
    try {
      const audio = this.ensureContext();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      const pack = overridePack ?? this.pack;
      const second = now + 0.095;

      if (pack === 'crystal_chime') {
        this.triggerTone(ctx, out, now, 1046.5, 0.1, 'sine', 0.25, 980, 0.003);
        this.triggerTone(ctx, out, second, 1318.51, 0.12, 'sine', 0.28, 1240, 0.003);
        return;
      }
      if (pack === 'studio_bass') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 190, endFreq: 56, duration: 0.1, peak: 0.56, type: 'sine', filterFreq: 480 });
        this.triggerWoodResonance(ctx, out, second, { startFreq: 220, endFreq: 64, duration: 0.11, peak: 0.6, type: 'sine', filterFreq: 540 });
        return;
      }
      if (pack === 'blitz_percussion') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 2600, q: 3.2, duration: 0.015, peak: 0.4 });
        this.triggerWoodResonance(ctx, out, now, { startFreq: 540, endFreq: 195, duration: 0.04, peak: 0.48, type: 'triangle', filterFreq: 2100 });
        this.triggerNoiseBurst(ctx, out, second, { centerFreq: 2950, q: 3.2, duration: 0.016, peak: 0.42 });
        this.triggerWoodResonance(ctx, out, second, { startFreq: 660, endFreq: 230, duration: 0.044, peak: 0.52, type: 'triangle', filterFreq: 2300 });
        return;
      }
      if (pack === 'grandmaster_felt') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 230, endFreq: 78, duration: 0.09, peak: 0.54, type: 'sine', filterFreq: 640 });
        this.triggerWoodResonance(ctx, out, second, { startFreq: 270, endFreq: 92, duration: 0.095, peak: 0.58, type: 'sine', filterFreq: 720 });
        return;
      }
      if (pack === 'bamboo_tap') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 650, endFreq: 300, duration: 0.055, peak: 0.46, type: 'sine', filterFreq: 1750 });
        this.triggerWoodResonance(ctx, out, second, { startFreq: 760, endFreq: 350, duration: 0.058, peak: 0.5, type: 'sine', filterFreq: 1950 });
        return;
      }
      if (pack === 'vinyl_snap') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 1450, q: 2.2, duration: 0.02, peak: 0.32 });
        this.triggerWoodResonance(ctx, out, now, { startFreq: 410, endFreq: 160, duration: 0.05, peak: 0.44, type: 'triangle', filterFreq: 1350 });
        this.triggerNoiseBurst(ctx, out, second, { centerFreq: 1650, q: 2.2, duration: 0.02, peak: 0.34 });
        this.triggerWoodResonance(ctx, out, second, { startFreq: 480, endFreq: 185, duration: 0.054, peak: 0.48, type: 'triangle', filterFreq: 1500 });
        return;
      }
      if (pack === 'brass_bell') {
        this.triggerTone(ctx, out, now, 1046.5, 0.09, 'sine', 0.24, 1010, 0.002);
        this.triggerTone(ctx, out, second, 1318.51, 0.11, 'sine', 0.26, 1280, 0.002);
        return;
      }
      if (pack === 'thunder_board') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 155, endFreq: 42, duration: 0.13, peak: 0.68, type: 'sine', filterFreq: 360 });
        this.triggerWoodResonance(ctx, out, second, { startFreq: 185, endFreq: 46, duration: 0.15, peak: 0.74, type: 'sine', filterFreq: 410 });
        return;
      }
      if (pack === 'oak_tournament') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 255, endFreq: 92, duration: 0.082, peak: 0.5, type: 'triangle', filterFreq: 980 });
        this.triggerWoodResonance(ctx, out, second, { startFreq: 300, endFreq: 112, duration: 0.09, peak: 0.54, type: 'triangle', filterFreq: 1120 });
        return;
      }
      if (pack === 'porcelain_click') {
        this.triggerTone(ctx, out, now, 1396.91, 0.068, 'sine', 0.22, 1340, 0.002);
        this.triggerTone(ctx, out, second, 1760.0, 0.08, 'sine', 0.24, 1690, 0.002);
        return;
      }
      if (pack === 'imperial_gong') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 145, endFreq: 48, duration: 0.14, peak: 0.66, type: 'sine', filterFreq: 340 });
        this.triggerTone(ctx, out, second, 523.25, 0.18, 'triangle', 0.24, 510, 0.005);
        return;
      }
      if (pack === 'marble_click') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 2200, q: 3.0, duration: 0.02, peak: 0.34 });
        this.triggerWoodResonance(ctx, out, now, { startFreq: 740, endFreq: 250, duration: 0.05, peak: 0.4, type: 'sine', filterFreq: 2300 });
        this.triggerNoiseBurst(ctx, out, second, { centerFreq: 2450, q: 3.0, duration: 0.022, peak: 0.36 });
        this.triggerWoodResonance(ctx, out, second, { startFreq: 860, endFreq: 290, duration: 0.055, peak: 0.44, type: 'sine', filterFreq: 2500 });
        return;
      }

      this.triggerNoiseBurst(ctx, out, now, { centerFreq: 920, q: 2.5, duration: 0.022, peak: 0.28 });
      this.triggerWoodResonance(ctx, out, now, {
        startFreq: 295,
        endFreq: 118,
        duration: 0.068,
        peak: 0.44,
        type: 'triangle',
      });
      this.triggerNoiseBurst(ctx, out, second, { centerFreq: 1080, q: 2.4, duration: 0.024, peak: 0.3 });
      this.triggerWoodResonance(ctx, out, second, {
        startFreq: 350,
        endFreq: 142,
        duration: 0.072,
        peak: 0.48,
        type: 'triangle',
      });
    } catch {
      // Ignore audio errors cleanly
    }
  }

  /** Clear alert harmonic chime when king is placed in check */
  playCheck(overridePack?: SoundPackId) {
    if (!overridePack) triggerHaptic('check');
    try {
      const audio = this.ensureContext();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      const pack = overridePack ?? this.pack;

      if (pack === 'crystal_chime') {
        this.triggerTone(ctx, out, now, 1396.91, 0.16, 'sine', 0.32, 1350, 0.004);
        this.triggerTone(ctx, out, now + 0.07, 1760.0, 0.24, 'triangle', 0.28, 1720, 0.004);
        return;
      }
      if (pack === 'studio_bass') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 175, endFreq: 48, duration: 0.14, peak: 0.64, type: 'sine', filterFreq: 420 });
        this.triggerTone(ctx, out, now + 0.03, 523.25, 0.16, 'triangle', 0.28, 493, 0.005);
        return;
      }
      if (pack === 'blitz_percussion') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 3100, q: 2.6, duration: 0.022, peak: 0.44 });
        this.triggerTone(ctx, out, now, 1174.66, 0.11, 'triangle', 0.36, 1120, 0.003);
        this.triggerTone(ctx, out, now + 0.055, 1567.98, 0.14, 'sine', 0.34, 1520, 0.003);
        return;
      }
      if (pack === 'grandmaster_felt') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 240, endFreq: 72, duration: 0.11, peak: 0.56, type: 'sine', filterFreq: 560 });
        this.triggerTone(ctx, out, now + 0.02, 659.25, 0.18, 'triangle', 0.3, 620, 0.006);
        return;
      }
      if (pack === 'bamboo_tap') {
        this.triggerTone(ctx, out, now, 987.77, 0.12, 'sine', 0.28, 940, 0.004);
        this.triggerTone(ctx, out, now + 0.06, 1318.51, 0.16, 'sine', 0.26, 1270, 0.004);
        return;
      }
      if (pack === 'vinyl_snap') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 1900, q: 2.0, duration: 0.026, peak: 0.34 });
        this.triggerTone(ctx, out, now, 880.0, 0.13, 'triangle', 0.3, 840, 0.005);
        this.triggerTone(ctx, out, now + 0.06, 1174.66, 0.18, 'sine', 0.32, 1130, 0.005);
        return;
      }
      if (pack === 'brass_bell') {
        this.triggerTone(ctx, out, now, 1318.51, 0.14, 'triangle', 0.34, 1290, 0.002);
        this.triggerTone(ctx, out, now + 0.06, 1975.53, 0.22, 'sine', 0.3, 1940, 0.002);
        return;
      }
      if (pack === 'thunder_board') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 160, endFreq: 38, duration: 0.18, peak: 0.78, type: 'sine', filterFreq: 360 });
        this.triggerTone(ctx, out, now + 0.03, 587.33, 0.18, 'triangle', 0.32, 540, 0.005);
        return;
      }
      if (pack === 'oak_tournament') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 270, endFreq: 96, duration: 0.1, peak: 0.54, type: 'triangle', filterFreq: 1050 });
        this.triggerTone(ctx, out, now + 0.03, 659.25, 0.15, 'triangle', 0.28, 635, 0.004);
        return;
      }
      if (pack === 'porcelain_click') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 3400, q: 3.0, duration: 0.022, peak: 0.34 });
        this.triggerTone(ctx, out, now, 1396.91, 0.12, 'sine', 0.3, 1340, 0.002);
        this.triggerTone(ctx, out, now + 0.06, 2093.0, 0.16, 'sine', 0.28, 2030, 0.002);
        return;
      }
      if (pack === 'imperial_gong') {
        this.triggerWoodResonance(ctx, out, now, { startFreq: 145, endFreq: 36, duration: 0.24, peak: 0.8, type: 'sine', filterFreq: 320 });
        this.triggerTone(ctx, out, now + 0.025, 440.0, 0.24, 'triangle', 0.3, 430, 0.006);
        this.triggerTone(ctx, out, now + 0.08, 659.25, 0.22, 'sine', 0.24, 645, 0.006);
        return;
      }
      if (pack === 'marble_click') {
        this.triggerNoiseBurst(ctx, out, now, { centerFreq: 2800, q: 2.8, duration: 0.026, peak: 0.36 });
        this.triggerTone(ctx, out, now, 987.77, 0.13, 'sine', 0.34, 940, 0.003);
        this.triggerTone(ctx, out, now + 0.065, 1318.51, 0.18, 'sine', 0.36, 1280, 0.003);
        return;
      }

      this.triggerNoiseBurst(ctx, out, now, { centerFreq: 1650, q: 2.0, duration: 0.03, peak: 0.28 });
      this.triggerWoodResonance(ctx, out, now, {
        startFreq: 310,
        endFreq: 120,
        duration: 0.065,
        peak: 0.36,
      });
      this.triggerTone(ctx, out, now, 740.0, 0.14, 'triangle', 0.32, 710, 0.005);
      this.triggerTone(ctx, out, now + 0.072, 1108.73, 0.22, 'sine', 0.36, 1080, 0.005);
    } catch {
      // Ignore audio errors cleanly
    }
  }

  /** Dramatic cinematic finish boom & fanfare on checkmate */
  playCheckmate(win: boolean, overridePack?: SoundPackId) {
    try {
      const audio = this.ensureContext();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      const pack = overridePack ?? this.pack;

      this.triggerNoiseBurst(ctx, out, now, {
        centerFreq: pack === 'marble_click' ? 2400 : 1500,
        q: 1.4,
        duration: 0.06,
        peak: 0.42,
      });
      this.triggerWoodResonance(ctx, out, now, {
        startFreq: pack === 'studio_bass' ? 140 : 165,
        endFreq: pack === 'studio_bass' ? 32 : 40,
        duration: 0.24,
        peak: pack === 'studio_bass' ? 0.82 : 0.72,
        type: 'sine',
        filterFreq: 360,
      });

      const baseBoost = pack === 'crystal_chime' ? 1.25 : 1;
      if (win) {
        this.triggerTone(ctx, out, now + 0.03, 523.25 * baseBoost, 0.22, 'triangle', 0.32);
        this.triggerTone(ctx, out, now + 0.13, 659.25 * baseBoost, 0.22, 'triangle', 0.34);
        this.triggerTone(ctx, out, now + 0.23, 783.99 * baseBoost, 0.26, 'triangle', 0.36);
        this.triggerTone(ctx, out, now + 0.34, 1046.5 * baseBoost, 0.62, 'sine', 0.42);
        this.triggerTone(ctx, out, now + 0.34, 523.25 * baseBoost, 0.62, 'triangle', 0.26);
        this.triggerTone(ctx, out, now + 0.36, 1567.98 * baseBoost, 0.55, 'sine', 0.16);
      } else {
        this.triggerTone(ctx, out, now + 0.03, 392.0 * baseBoost, 0.24, 'triangle', 0.32, 370);
        this.triggerTone(ctx, out, now + 0.18, 311.13 * baseBoost, 0.26, 'triangle', 0.3, 293);
        this.triggerTone(ctx, out, now + 0.34, 261.63 * baseBoost, 0.54, 'sine', 0.36, 232);
      }
    } catch {
      // Ignore audio errors cleanly
    }
  }

  /** Balanced neutral tone for stalemate / draw agreement */
  playDraw() {
    try {
      const audio = this.ensureContext();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      this.triggerTone(ctx, out, now, 440, 0.2, 'triangle', 0.26);
      this.triggerTone(ctx, out, now + 0.13, 554.37, 0.32, 'sine', 0.24);
    } catch {
      // Ignore audio errors cleanly
    }
  }

  /** Backward-compatible finish dispatcher */
  playGameOver(win: boolean, reason?: string) {
    triggerHaptic(win ? 'win' : 'loss');
    if (
      reason === 'stalemate' ||
      reason === 'draw_agreement' ||
      reason === 'repetition' ||
      reason === 'insufficient' ||
      reason === 'fifty_move'
    ) {
      this.playDraw();
      return;
    }
    this.playCheckmate(win);
  }

  /** Subtle tactile mechanical click for UI buttons and menu navigation */
  playUiClick() {
    try {
      const audio = this.ensureContext();
      if (!audio) return;
      const { ctx, out } = audio;
      const now = ctx.currentTime;
      this.triggerTone(ctx, out, now, 980, 0.022, 'sine', 0.14, 420, 0.002);
    } catch {
      // Ignore audio errors cleanly
    }
  }
}

export const chessSound = new ChessSoundEngine();
