(function (global) {
  'use strict';

  const LiveArena = (global.LiveArena = global.LiveArena || {});

  const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

  class ComicSoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;
      this.volume = 0.65;
      this.lastTimes = new Map();
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    unlock() {
      this.ensureContext();
    }

    setVolume(val) {
      this.volume = Math.max(0, Math.min(1, Number(val) || 0));
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
      }
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
      }
    }

    _rateOk(tag, minGapMs) {
      const now = performance.now();
      const prev = this.lastTimes.get(tag) || 0;
      if (now - prev < minGapMs) return false;
      this.lastTimes.set(tag, now);
      return true;
    }

    _tone({ freq, endFreq, type = 'sine', duration = 0.14, gain = 0.14, delay = 0 }) {
      const ctx = this.ensureContext();
      if (!ctx || this.muted || this.volume <= 0.001) return;

      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + duration);
      }

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(gain, t0 + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      osc.connect(env);
      env.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    playThrow() {
      if (!this._rateOk('throw', 85)) return;
      this._tone({ freq: 290, endFreq: 680, type: 'triangle', duration: 0.1, gain: 0.08 });
    }

    playBonk() {
      if (!this._rateOk('bonk', 70)) return;
      this._tone({ freq: 420, endFreq: 140, type: 'sine', duration: 0.12, gain: 0.14 });
      this._tone({ freq: 620, endFreq: 210, type: 'triangle', duration: 0.08, gain: 0.08, delay: 0.02 });
    }

    playMangoDrop() {
      if (!this._rateOk('drop', 65)) return;
      const f = PENTATONIC[Math.floor(Math.random() * 4)];
      this._tone({ freq: f * 0.85, endFreq: f * 1.15, type: 'sine', duration: 0.11, gain: 0.09 });
    }

    playBasket() {
      if (!this._rateOk('basket', 90)) return;
      this._tone({ freq: 659.25, type: 'triangle', duration: 0.1, gain: 0.1 });
      this._tone({ freq: 987.77, type: 'triangle', duration: 0.16, gain: 0.11, delay: 0.055 });
    }

    playBark() {
      if (!this._rateOk('bark', 380)) return;
      this._tone({ freq: 340, endFreq: 165, type: 'sawtooth', duration: 0.09, gain: 0.09 });
      this._tone({ freq: 390, endFreq: 175, type: 'sawtooth', duration: 0.1, gain: 0.09, delay: 0.12 });
    }

    playAlarm() {
      if (!this._rateOk('alarm', 800)) return;
      this._tone({ freq: 740, endFreq: 520, type: 'square', duration: 0.13, gain: 0.07 });
      this._tone({ freq: 880, endFreq: 620, type: 'square', duration: 0.15, gain: 0.07, delay: 0.14 });
    }

    playGolden() {
      PENTATONIC.forEach((hz, idx) => {
        this._tone({ freq: hz, type: 'triangle', duration: 0.22, gain: 0.1, delay: idx * 0.045 });
      });
    }

    playVictory() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((hz, idx) => {
        this._tone({
          freq: hz,
          type: 'triangle',
          duration: idx === notes.length - 1 ? 0.55 : 0.2,
          gain: 0.12,
          delay: idx * 0.08
        });
      });
    }
  }

  LiveArena.Audio = new ComicSoundEngine();
})(window);
