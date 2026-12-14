class ChessSoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(freq: number, duration: number, type: OscillatorType, gainPeak: number, endFreq?: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playMove() {
    this.playTone(190, 0.07, 'triangle', 0.14, 115);
  }

  playCapture() {
    this.playTone(270, 0.09, 'sawtooth', 0.14, 95);
  }

  playCheck() {
    this.playTone(580, 0.12, 'sine', 0.13, 440);
    setTimeout(() => this.playTone(720, 0.14, 'sine', 0.11, 520), 60);
  }

  playCastle() {
    this.playTone(210, 0.06, 'triangle', 0.12, 130);
    setTimeout(() => this.playTone(240, 0.07, 'triangle', 0.12, 140), 75);
  }

  playGameOver(win: boolean) {
    if (win) {
      this.playTone(440, 0.16, 'sine', 0.12);
      setTimeout(() => this.playTone(554, 0.18, 'sine', 0.12), 110);
      setTimeout(() => this.playTone(659, 0.28, 'sine', 0.14), 220);
    } else {
      this.playTone(360, 0.18, 'triangle', 0.12, 260);
      setTimeout(() => this.playTone(260, 0.25, 'triangle', 0.12, 190), 140);
    }
  }
}

export const chessSound = new ChessSoundEngine();
