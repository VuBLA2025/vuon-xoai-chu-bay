(function (global) {
  'use strict';

  const LiveArena = (global.LiveArena = global.LiveArena || {});

  function cleanDisplayName(user) {
    return String(user || 'bạn')
      .replace(/^@+/, '')
      .replace(/[_.-]+/g, ' ')
      .trim()
      .slice(0, 22);
  }

  class VoiceAnnouncer {
    constructor() {
      this.enabled = true;
      this.voice = 'google-vi';
      this.volume = 0.9;
      this.queue = [];
      this.speaking = false;
      this.currentAudio = null;
      this.currentUrl = null;
      this.categoryCooldown = new Map();
      this.unlocked = false;
      this.onCaption = null;
      this.onDone = null;
    }

    setHandlers({ onCaption, onDone }) {
      this.onCaption = onCaption;
      this.onDone = onDone;
    }

    unlock() {
      this.unlocked = true;
      if (this.queue.length > 0 && !this.speaking) {
        this._pump();
      }
    }

    setEnabled(val) {
      this.enabled = Boolean(val);
      if (!this.enabled) {
        this.stopCurrent();
        this.queue.length = 0;
        this.onDone?.();
      }
    }

    setVoice(voiceName) {
      this.voice = voiceName || 'vi-VN-HoaiMyNeural';
    }

    setVolume(vol) {
      this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
      if (this.currentAudio) {
        this.currentAudio.volume = this.volume;
      }
    }

    stopCurrent() {
      if (this.currentAudio) {
        this.currentAudio.pause();
        this.currentAudio = null;
      }
      if (this.currentUrl) {
        URL.revokeObjectURL(this.currentUrl);
        this.currentUrl = null;
      }
      if (global.speechSynthesis) {
        global.speechSynthesis.cancel();
      }
      this.speaking = false;
    }

    speak(text, { priority = 1, category = 'general', cooldownMs = 3500 } = {}) {
      if (!this.enabled || !text) return;

      const now = performance.now();
      const prev = this.categoryCooldown.get(category) || 0;
      if (cooldownMs > 0 && now - prev < cooldownMs) return;
      this.categoryCooldown.set(category, now);

      const cleanText = String(text).replace(/\s+/g, ' ').trim().slice(0, 160);
      if (!cleanText) return;

      if (priority >= 3) {
        // Big gift / dramatic moment interrupts routine chatter cleanly
        this.queue.length = 0;
      } else if (priority === 2) {
        // Drop lower-priority pending items so queue stays fresh
        this.queue = this.queue.filter((item) => item.priority >= 2);
        if (this.queue.length >= 2) this.queue.shift();
      } else {
        if (this.speaking || this.queue.length >= 1) return;
      }

      this.queue.push({ text: cleanText, priority });
      if (!this.speaking) {
        this._pump();
      }
    }

    formatUser(user) {
      return cleanDisplayName(user);
    }

    async _pump() {
      if (!this.enabled || this.speaking || this.queue.length === 0) return;

      const next = this.queue.shift();
      this.speaking = true;
      this.onCaption?.(next.text);

      try {
        if (this.voice !== 'browser' && global.location?.protocol !== 'file:') {
          const ok = await this._playNeuralTts(next.text);
          if (ok) return;
        }
        await this._playBrowserSpeech(next.text);
      } catch {
        // Fallback already handles errors
      } finally {
        this.speaking = false;
        if (this.queue.length > 0 && this.enabled) {
          this._pump();
        } else {
          this.onDone?.();
        }
      }
    }

    async _playNeuralTts(text) {
      try {
        const url = `/api/tts?text=${encodeURIComponent(text)}&voice=${encodeURIComponent(this.voice)}`;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeout);

        if (!res.ok) return false;
        const blob = await res.blob();
        if (!blob || blob.size === 0) return false;

        const objUrl = URL.createObjectURL(blob);
        this.currentUrl = objUrl;
        const audio = new Audio(objUrl);
        audio.volume = this.volume;
        audio.playbackRate = this.voice === 'google-vi' ? 1.12 : 1.0;
        this.currentAudio = audio;

        await new Promise((resolve) => {
          const done = () => {
            audio.removeEventListener('ended', done);
            audio.removeEventListener('error', done);
            if (this.currentAudio === audio) this.currentAudio = null;
            if (this.currentUrl === objUrl) {
              URL.revokeObjectURL(objUrl);
              this.currentUrl = null;
            }
            resolve();
          };
          audio.addEventListener('ended', done);
          audio.addEventListener('error', done);
          audio.play().catch(() => {
            // Browser blocked autoplay until first user click; exit gracefully
            done();
          });
        });
        return true;
      } catch {
        return false;
      }
    }

    _playBrowserSpeech(text) {
      return new Promise((resolve) => {
        const synth = global.speechSynthesis;
        if (!synth || typeof global.SpeechSynthesisUtterance !== 'function') {
          setTimeout(resolve, 1400);
          return;
        }

        const voices = synth.getVoices ? synth.getVoices() : [];
        const viVoice = voices.find(
          (v) => (v.lang && v.lang.toLowerCase().startsWith('vi')) || /vietnam/i.test(v.name || '')
        );
        // Never speak Vietnamese text with an English system voice
        if (!viVoice) {
          setTimeout(resolve, 1600);
          return;
        }

        const utter = new global.SpeechSynthesisUtterance(text);
        utter.lang = 'vi-VN';
        utter.rate = 1.08;
        utter.volume = this.volume;
        utter.voice = viVoice;

        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };

        utter.onend = finish;
        utter.onerror = finish;
        setTimeout(finish, 4800);
        try {
          synth.speak(utter);
        } catch {
          finish();
        }
      });
    }
  }

  LiveArena.Voice = new VoiceAnnouncer();
})(window);
