/* ==========================================================================
   程序化复古 8-bit / 漫画音效引擎 (Web Audio API)
   ========================================================================== */
class RetroAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopBgm();
    return this.muted;
  }

  tone(freq, endFreq, dur, type = 'square', gainVal = 0.08, delay = 0) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }
    gain.gain.setValueAtTime(gainVal, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  click() { this.tone(540, 760, 0.06, 'triangle', 0.08); }
  typeTick() { this.tone(680 + Math.random() * 140, 620, 0.025, 'square', 0.03); }
  lane() { this.tone(300, 480, 0.08, 'triangle', 0.07); }
  jump() { this.tone(260, 640, 0.16, 'square', 0.08); }
  slide() { this.tone(360, 140, 0.16, 'sawtooth', 0.07); }
  coin(combo = 1) {
    const base = 760 + Math.min(combo, 18) * 28;
    this.tone(base, base * 1.32, 0.09, 'sine', 0.09);
  }
  hit() {
    this.tone(170, 55, 0.24, 'sawtooth', 0.14);
    this.tone(120, 45, 0.22, 'square', 0.1);
  }
  skill() {
    [440, 554, 659, 880].forEach((f, i) => this.tone(f, f * 1.08, 0.12, 'square', 0.08, i * 0.055));
  }
  smash() {
    this.tone(220, 70, 0.16, 'sawtooth', 0.11);
    this.tone(520, 880, 0.1, 'triangle', 0.07);
  }
  victory() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.18, 'square', 0.09, i * 0.11));
  }
  caught() {
    [392, 349, 311, 261].forEach((f, i) => this.tone(f, f * 0.92, 0.2, 'sawtooth', 0.09, i * 0.13));
  }

  startBgm() {
    if (this.muted || this.bgmTimer) return;
    const bassNotes = [130.8, 164.8, 196.0, 164.8, 146.8, 174.6, 220.0, 196.0];
    this.bgmTimer = setInterval(() => {
      if (this.muted || !this.ctx) return;
      const n = bassNotes[this.bgmStep % bassNotes.length];
      this.tone(n, n * 0.98, 0.13, 'triangle', 0.04);
      if (this.bgmStep % 2 === 0) this.tone(n * 2, n * 2.02, 0.07, 'square', 0.02);
      this.bgmStep++;
    }, 210);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

const audio = new RetroAudio();
