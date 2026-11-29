(function (global) {
  'use strict';

  const LiveArena = (global.LiveArena = global.LiveArena || {});
  const { GIFTS, DEMO_USERS, DEMO_CHATS } = LiveArena.Config;

  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .trim();
  }

  class TikTokBridge {
    constructor(world) {
      this.world = world;
      this.ws = null;
      this.wsUrl = '';
      this.manualClose = false;
      this.reconnectTimer = null;
      this.reconnectAttempt = 0;
      this.statusCb = null;
      this.systemCb = null;
      this.configCb = null;
      this.commandCb = null;

      this.demoEnabled = true;
      this.botCount = 8;
      this.demoIntensity = 2; // 1 | 2 | 3
      this.demoStarted = false;
      this.demoTimer = null;
      this.demoTick = 0;
    }

    onStatusChange(cb) {
      this.statusCb = cb;
    }

    onSystemUpdate(cb) {
      this.systemCb = cb;
    }

    onConfigChange(cb) {
      this.configCb = cb;
    }

    onRemoteCommand(cb) {
      this.commandCb = cb;
    }

    sendStageStats(stats) {
      if (this.ws && this.ws.readyState === 1) {
        this.ws.send(JSON.stringify({ event: 'stage_stats', data: stats }));
      }
    }

    _emitStatus(state, label) {
      this.statusCb?.(state, label);
    }

    getDefaultServerWsUrl() {
      if (global.location?.protocol === 'http:' || global.location?.protocol === 'https:') {
        const proto = global.location.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${proto}//${global.location.host}/ws`;
      }
      return '';
    }

    resolveGiftKey(giftName, diamondCount = 0) {
      const clean = normalizeText(giftName);
      if (clean) {
        for (const key of Object.keys(GIFTS)) {
          if (GIFTS[key].aliases.some((alias) => clean.includes(alias))) {
            return key;
          }
        }
      }
      const coins = Number(diamondCount) || 0;
      if (coins >= 400) return 'dragon';
      if (coins >= 180) return 'moto';
      if (coins >= 90) return 'lantern';
      if (coins >= 45) return 'bouquet';
      if (coins >= 28) return 'donut';
      if (coins >= 18) return 'perfume';
      if (coins >= 9) return 'lollipop';
      if (coins >= 5) return 'tiktok';
      return 'rose';
    }

    handleIncomingEvent(raw) {
      if (!raw || typeof raw !== 'object') return;
      const eventName = normalizeText(raw.event || raw.type || '');
      const data = raw.data && typeof raw.data === 'object' ? raw.data : raw;

      if (eventName === 'init') {
        if (data.tiktok) this.systemCb?.(data.tiktok);
        if (data.config) this.configCb?.(data.config);
        return;
      }

      if (eventName === 'config') {
        this.configCb?.(data);
        return;
      }

      if (eventName === 'command') {
        this.commandCb?.(data);
        return;
      }

      if (eventName === 'system') {
        this.systemCb?.(data);
        return;
      }

      const rawUser =
        data.user?.uniqueId ||
        data.uniqueId ||
        data.user?.nickname ||
        data.nickname ||
        data.user ||
        data.username ||
        'Khách';
      const user = String(rawUser).startsWith('@') ? String(rawUser) : `@${rawUser}`;

      if (eventName === 'chat' || eventName === 'comment') {
        const text = data.comment ?? data.content ?? data.text ?? data.message ?? '';
        this.world.handleChat(user, text);
        return;
      }

      if (eventName === 'member') {
        this.world.handleChat(user, 'Vào vườn hái xoài nè!');
        return;
      }

      if (eventName === 'like') {
        const likes = Number(data.likeCount || data.count || 5);
        this.world.handleLikes(user, likes);
        return;
      }

      if (eventName === 'follow' || eventName === 'share') {
        this.world.handleGift(user, 'tiktok', 1);
        return;
      }

      if (eventName === 'gift') {
        if (data.giftType === 1 && data.repeatEnd === false) return;
        const giftName = data.giftDetails?.giftName || data.giftName || data.name || data.gift || '';
        const coins = Number(data.giftDetails?.diamondCount ?? data.diamondCount ?? data.coins ?? 1);
        const repeat = Number(data.repeatCount || data.comboCount || data.count || 1);
        const giftKey = this.resolveGiftKey(giftName, coins * repeat);
        this.world.handleGift(user, giftKey, repeat);
      }
    }

    connectWebSocket(url) {
      const target = (url || '').trim();
      if (!target) {
        this._emitStatus('disconnected', 'Demo Offline');
        return;
      }
      this.disconnectWebSocket(false);
      this.wsUrl = target;
      this.manualClose = false;
      this._openWs();
    }

    _openWs() {
      if (!this.wsUrl) return;
      this._emitStatus('connecting', 'Đang nối WS...');
      try {
        const ws = new WebSocket(this.wsUrl);
        this.ws = ws;

        ws.addEventListener('open', () => {
          this.reconnectAttempt = 0;
          this._emitStatus('connected', 'Đã nối Server WS');
        });

        ws.addEventListener('message', (ev) => {
          try {
            const parsed = JSON.parse(ev.data);
            if (Array.isArray(parsed)) parsed.forEach((item) => this.handleIncomingEvent(item));
            else this.handleIncomingEvent(parsed);
          } catch {
            // Ignore malformed packets
          }
        });

        ws.addEventListener('close', () => {
          this.ws = null;
          if (this.manualClose) {
            this._emitStatus('disconnected', 'Đã ngắt WS');
            return;
          }
          this._emitStatus('disconnected', 'Thử nối lại WS...');
          const delay = Math.min(10000, 1500 * Math.pow(1.45, this.reconnectAttempt++));
          this.reconnectTimer = global.setTimeout(() => this._openWs(), delay);
        });

        ws.addEventListener('error', () => {
          // Handled by close
        });
      } catch {
        this._emitStatus('disconnected', 'WS không hợp lệ');
      }
    }

    disconnectWebSocket(manual = true) {
      this.manualClose = manual;
      if (this.reconnectTimer) {
        global.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      if (this.ws) {
        this.ws.close();
        this.ws = null;
      }
      if (manual) {
        this._emitStatus('disconnected', 'Demo Offline');
      }
    }

    async connectTikTokChannel(username) {
      if (global.location?.protocol === 'file:') {
        throw new Error('Hãy mở qua server (node server.mjs) để kết nối trực tiếp TikTok');
      }
      const res = await fetch('/api/tiktok/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Kết nối thất bại');
      return json;
    }

    async disconnectTikTokChannel() {
      if (global.location?.protocol === 'file:') return {};
      const res = await fetch('/api/tiktok/disconnect', { method: 'POST' });
      return res.json();
    }

    _getBotPool() {
      const pool = [];
      for (let i = 0; i < this.botCount; i++) {
        pool.push(i < DEMO_USERS.length ? DEMO_USERS[i] : `@bot_xoai_${i + 1}`);
      }
      return pool;
    }

    _isDemoBotName(name) {
      return DEMO_USERS.includes(name) || /^@bot_xoai_\d+$/.test(name);
    }

    setBotCount(count) {
      const next = Math.max(1, Math.min(30, Math.round(Number(count) || 8)));
      this.botCount = next;
      const allowed = new Set(this._getBotPool());

      // Remove excess demo bots if count was lowered (never remove real TikTok viewers)
      for (let i = this.world.kids.length - 1; i >= 0; i--) {
        const k = this.world.kids[i];
        if (this._isDemoBotName(k.name) && !allowed.has(k.name)) {
          this.world.kids.splice(i, 1);
          this.world.kidByName.delete(k.name);
        }
      }

      if (this.demoStarted && this.demoEnabled && !this.world.paused) {
        for (const botName of allowed) {
          if (!this.world.kidByName.has(botName)) {
            this.world.handleChat(botName, 'Vào vườn hái xoài nè!');
          }
        }
      }
    }

    setDemoEnabled(enabled) {
      this.demoEnabled = Boolean(enabled);
      if (this.demoEnabled) {
        this._scheduleDemoTick();
      } else if (this.demoTimer) {
        global.clearTimeout(this.demoTimer);
        this.demoTimer = null;
      }
    }

    setDemoIntensity(level) {
      this.demoIntensity = Math.max(1, Math.min(3, Number(level) || 2));
    }

    startDemo() {
      this.demoStarted = true;
      const starters = this._getBotPool();
      starters.forEach((u, idx) => {
        global.setTimeout(() => {
          if (this.demoEnabled && !this.world.paused && idx < this.botCount) {
            const line = DEMO_CHATS.banter[idx % DEMO_CHATS.banter.length];
            this.world.handleChat(u, line);
          }
        }, idx * 140);
      });

      if (this.demoEnabled) {
        this._scheduleDemoTick();
      }
    }

    _scheduleDemoTick() {
      if (this.demoTimer) global.clearTimeout(this.demoTimer);
      if (!this.demoEnabled) return;

      const base = this.demoIntensity === 3 ? 450 : this.demoIntensity === 2 ? 850 : 1450;
      const jitter = Math.random() * base * 0.5;
      this.demoTimer = global.setTimeout(() => {
        this._runDemoAction();
        this._scheduleDemoTick();
      }, base + jitter);
    }

    _runDemoAction() {
      if (!this.demoEnabled || this.world.paused || this.world.roundOver) return;
      this.demoTick++;

      const pool = this._getBotPool();
      const user = pool[Math.floor(Math.random() * pool.length)];
      const roll = Math.random();

      if (this.demoTick % 36 === 0) {
        this.world.handleGift(user, 'dragon', 1);
      } else if (this.demoTick % 21 === 0) {
        this.world.handleGift(user, 'moto', 1);
      } else if (roll < 0.04) {
        this.world.handleGift(user, 'lantern', 1);
      } else if (roll < 0.09) {
        this.world.handleGift(user, 'bouquet', 1);
      } else if (roll < 0.15) {
        this.world.handleGift(user, 'donut', 1);
      } else if (roll < 0.22) {
        this.world.handleGift(user, 'perfume', 1);
      } else if (roll < 0.29) {
        this.world.handleGift(user, 'lollipop', 1);
      } else if (roll < 0.37) {
        this.world.handleGift(user, Math.random() < 0.55 ? 'rose' : 'tiktok', 1);
      } else if (roll < 0.48) {
        const line = DEMO_CHATS.trip[Math.floor(Math.random() * DEMO_CHATS.trip.length)];
        this.world.handleChat(user, `gạt ${line}`);
      } else if (roll < 0.62) {
        const line = DEMO_CHATS.call[Math.floor(Math.random() * DEMO_CHATS.call.length)];
        this.world.handleChat(user, `la ${line}`);
      } else if (roll < 0.78) {
        const line = DEMO_CHATS.throw[Math.floor(Math.random() * DEMO_CHATS.throw.length)];
        this.world.handleChat(user, `ném ${line}`);
      } else {
        this.world.handleLikes(user, 6);
      }
    }
  }

  LiveArena.Bridge = TikTokBridge;
})(window);
