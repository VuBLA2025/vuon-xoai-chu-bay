(function (global) {
  'use strict';

  const LiveArena = (global.LiveArena = global.LiveArena || {});
  const { DEFAULTS } = LiveArena.Config;

  const STORAGE_KEY = 'vuon_xoai_settings_v1';

  // Probe discrete display transition support (Firefox 129+ parses allow-discrete without transitioning display)
  let cachedDisplaySupport;
  function canTransitionDisplay() {
    if (cachedDisplaySupport !== undefined) return cachedDisplaySupport;
    if (!global.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
      return false;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    cachedDisplaySupport = getComputedStyle(probe).display === 'block';
    probe.remove();
    return cachedDisplaySupport;
  }

  function showElement(el) {
    if (!el) return;
    el.removeAttribute('data-closing');
    el.hidden = false;
  }

  async function hideElement(el) {
    if (!el || el.hidden) return;
    if (canTransitionDisplay()) {
      el.hidden = true;
    } else {
      el.setAttribute('data-closing', '');
    }

    const animations = el.getAnimations();
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 1200))
      ]);
    }

    if (el.hasAttribute('data-closing')) {
      el.removeAttribute('data-closing');
      el.hidden = true;
    }
  }

  async function removeFeedElement(el) {
    await hideElement(el);
    el.remove();
  }

  function formatTimer(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function loadStored() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function saveStored(patch) {
    try {
      const current = loadStored();
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...patch }));
    } catch {
      // Ignore quota errors
    }
  }

  function setupDialogPolyfills(dialog) {
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
      for (const btn of document.querySelectorAll('[command="show-modal"][commandfor]')) {
        btn.addEventListener('click', () => {
          const target = document.getElementById(btn.getAttribute('commandfor'));
          if (target && typeof target.showModal === 'function' && !target.open) {
            target.showModal();
          }
        });
      }
    }

    if (dialog && !('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e)) dialog.close();
      });
    }

    dialog?.addEventListener('close', () => {
      dialog.returnValue = '';
    });
  }

  function bootstrap() {
    const stored = loadStored();
    const canvas = document.getElementById('game-canvas');

    const elTimer = document.getElementById('match-timer');
    const elFeverBadge = document.getElementById('fever-badge');
    const elBtnPause = document.getElementById('btn-pause');
    const elBtnVoiceMute = document.getElementById('btn-voice-mute');
    const elBtnSfxMute = document.getElementById('btn-sfx-mute');
    const elNoiseFill = document.getElementById('noise-fill');
    const elChuBayState = document.getElementById('chu-bay-state');
    const elStatPlayers = document.getElementById('stat-players');
    const elStatMangoes = document.getElementById('stat-mangoes');
    const elMvpList = document.getElementById('mvp-list');
    const elFeed = document.getElementById('event-feed');

    const elVoiceCaption = document.getElementById('voice-caption');
    const elVoiceCaptionText = document.getElementById('voice-caption-text');
    const elUltBanner = document.getElementById('ultimate-banner');
    const elUltMain = document.getElementById('ult-main-text');
    const elUltSub = document.getElementById('ult-sub-text');

    const elVictory = document.getElementById('victory-overlay');
    const elVicWinner = document.getElementById('victory-winner');
    const elVicSub = document.getElementById('victory-sub');
    const elVicPodium = document.getElementById('victory-podium');
    const elVicCountdown = document.getElementById('victory-countdown');

    const elWsPill = document.getElementById('ws-status-pill');
    const elWsText = document.getElementById('ws-status-text');
    const elDialogWsState = document.getElementById('dialog-ws-state');
    const elTikTokMsg = document.getElementById('tiktok-live-msg');
    const elSettingsDialog = document.getElementById('settings-dialog');

    setupDialogPolyfills(elSettingsDialog);

    let ultHideTimer = null;

    LiveArena.Voice.setHandlers({
      onCaption: (text) => {
        elVoiceCaptionText.textContent = text;
        showElement(elVoiceCaption);
      },
      onDone: () => {
        hideElement(elVoiceCaption);
      }
    });

    function pushFeed({ user, color, message, isGift }) {
      if (!elFeed) return;
      const li = document.createElement('li');
      li.className = isGift ? 'feed-item is-gift' : 'feed-item';

      const dot = document.createElement('span');
      dot.className = 'feed-dot';
      dot.style.backgroundColor = color || '#fbbf24';

      const userSpan = document.createElement('span');
      userSpan.className = 'feed-user';
      userSpan.textContent = user;

      const msgSpan = document.createElement('span');
      msgSpan.className = 'feed-msg';
      msgSpan.textContent = message;

      li.append(dot, userSpan, msgSpan);
      elFeed.appendChild(li);

      const activeItems = [...elFeed.children].filter(
        (el) => !el.hidden && !el.hasAttribute('data-closing') && !el.dataset.removing
      );
      while (activeItems.length > 4) {
        const oldest = activeItems.shift();
        oldest.dataset.removing = '1';
        removeFeedElement(oldest);
      }
    }

    function syncHud(snap) {
      elTimer.textContent = formatTimer(snap.timeRemaining);
      if (snap.fever && elFeverBadge.hidden) showElement(elFeverBadge);
      if (!snap.fever && !elFeverBadge.hidden) hideElement(elFeverBadge);

      elNoiseFill.style.width = `${snap.noise}%`;
      if (snap.vipBuyout) {
        elChuBayState.textContent = 'Chú Bảy đang cúi chào Sếp 😎';
        elChuBayState.classList.remove('is-angry');
      } else if (snap.chuBayAngry) {
        elChuBayState.textContent = 'CHÚ BẢY ĐANG RƯỢT! 🧹💢';
        elChuBayState.classList.add('is-angry');
      } else if (snap.noise >= 70) {
        elChuBayState.textContent = 'Sắp thức giấc rồi!! 😠';
        elChuBayState.classList.add('is-angry');
      } else {
        elChuBayState.textContent = 'Chú Bảy đang ngủ trưa 😴';
        elChuBayState.classList.remove('is-angry');
      }

      elStatPlayers.textContent = String(snap.playersCount);
      elStatMangoes.textContent = String(snap.mangoesCount);

      if (snap.roundOver) {
        elVicCountdown.textContent = String(snap.nextRoundCountdown);
      }

      if (snap.top3.length === 0) {
        elMvpList.innerHTML = '<li class="mvp-empty">Thả tim &amp; tặng quà để nhảy vào vườn!</li>';
      } else {
        elMvpList.innerHTML = '';
        snap.top3.forEach((m, rankIdx) => {
          const li = document.createElement('li');
          li.className = 'mvp-row';

          const r = document.createElement('span');
          r.className = 'mvp-rank';
          r.textContent = rankIdx === 0 ? '👑' : `#${rankIdx + 1}`;

          const name = document.createElement('span');
          name.className = 'mvp-name';
          name.textContent = m.name;

          const pts = document.createElement('span');
          pts.className = 'mvp-pts';
          pts.textContent = `${m.score}đ`;

          li.append(r, name, pts);
          elMvpList.appendChild(li);
        });
      }
    }

    const world = new LiveArena.GardenWorld(canvas, {
      onHudSync: syncHud,
      onFeedEvent: pushFeed,
      onPauseChange: (paused) => {
        elBtnPause.textContent = paused ? 'Tiếp tục' : 'Tạm dừng';
      },
      onUltimate: ({ title, subtitle }) => {
        elUltMain.textContent = title;
        elUltSub.textContent = subtitle;
        showElement(elUltBanner);
        if (ultHideTimer) global.clearTimeout(ultHideTimer);
        ultHideTimer = global.setTimeout(() => hideElement(elUltBanner), 3000);
      },
      onVictory: (info) => {
        elVicWinner.textContent = info.winner.name;
        elVicSub.textContent = `Giành ${info.winner.score.toLocaleString('vi-VN')} điểm — Trùm Hái Xoài số 1!`;
        elVicPodium.innerHTML = '';

        info.podium.forEach((p, idx) => {
          const row = document.createElement('div');
          row.className = idx === 0 ? 'podium-row is-first' : 'podium-row';
          row.innerHTML = `<span>${idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'} ${p.name}</span><strong>${p.score.toLocaleString('vi-VN')}đ</strong>`;
          elVicPodium.appendChild(row);
        });

        elVicCountdown.textContent = String(info.countdown);
        showElement(elVictory);
      },
      onRoundReset: (snap) => {
        hideElement(elVictory);
        hideElement(elUltBanner);
        syncHud(snap);
      }
    });

    // Apply stored settings
    const initDur = Number(stored.roundDuration) || DEFAULTS.roundDuration;
    const initMaxKids = Number(stored.maxKids) || DEFAULTS.maxKids;
    world.setConfig({ roundDuration: initDur, maxKids: initMaxKids });

    const initVoice = stored.voice || DEFAULTS.voice;
    const initVoiceVol = stored.voiceVolume !== undefined ? Number(stored.voiceVolume) : DEFAULTS.voiceVolume;
    const initSfxVol = stored.sfxVolume !== undefined ? Number(stored.sfxVolume) : DEFAULTS.sfxVolume;
    const initVoiceEnabled = stored.voiceEnabled !== undefined ? Boolean(stored.voiceEnabled) : true;
    const initSfxMuted = Boolean(stored.sfxMuted);

    LiveArena.Voice.setVoice(initVoice);
    LiveArena.Voice.setVolume(initVoiceVol);
    LiveArena.Voice.setEnabled(initVoiceEnabled);
    LiveArena.Audio.setVolume(initSfxVol);
    LiveArena.Audio.setMuted(initSfxMuted);

    const elVoiceToggle = document.getElementById('btn-voice-toggle');
    const syncVoiceButtons = (enabled) => {
      elBtnVoiceMute.textContent = enabled ? '🎙️' : '🤐';
      elVoiceToggle.classList.toggle('is-on', enabled);
      elVoiceToggle.textContent = enabled ? '🎙️ Giọng Đọc: ĐANG BẬT' : '🤐 Giọng Đọc: ĐÃ TẮT';
    };
    syncVoiceButtons(initVoiceEnabled);
    elBtnSfxMute.textContent = initSfxMuted ? '🔇' : '🔊';

    syncHud(world.getSnapshot());

    // Bridge & WebSocket setup
    const bridge = new LiveArena.Bridge(world);
    bridge.onStatusChange((state, label) => {
      elWsPill.dataset.state = state;
      elWsText.textContent = label;
      elDialogWsState.textContent = label;
    });
    bridge.onSystemUpdate((sys) => {
      if (sys.connected) {
        elTikTokMsg.textContent = `Đang nhận LIVE thật từ @${sys.username} (Phòng ${sys.roomId})`;
        elWsPill.dataset.state = 'connected';
        elWsText.textContent = `LIVE @${sys.username}`;
      } else if (sys.connecting) {
        elTikTokMsg.textContent = `Đang kết nối vào phòng @${sys.username}...`;
      } else if (sys.lastError) {
        elTikTokMsg.textContent = `Lỗi: ${sys.lastError}`;
      }
    });

    const defaultWs = stored.customWsUrl || bridge.getDefaultServerWsUrl();
    if (defaultWs) {
      bridge.connectWebSocket(defaultWs);
    }

    // Unlock audio/voice on first user gesture
    const unlockOnce = () => {
      LiveArena.Audio.unlock();
      LiveArena.Voice.unlock();
      document.removeEventListener('pointerdown', unlockOnce);
      document.removeEventListener('keydown', unlockOnce);
    };
    document.addEventListener('pointerdown', unlockOnce);
    document.addEventListener('keydown', unlockOnce);

    // OBS Clean Mode (?obs=1)
    if (new URLSearchParams(global.location.search).get('obs') === '1') {
      document.body.classList.add('obs-mode');
    }

    // Top HUD Controls
    elBtnPause.addEventListener('click', () => {
      LiveArena.Audio.unlock();
      world.togglePause();
    });

    const toggleVoice = () => {
      const next = !LiveArena.Voice.enabled;
      LiveArena.Voice.setEnabled(next);
      syncVoiceButtons(next);
      saveStored({ voiceEnabled: next });
    };
    elBtnVoiceMute.addEventListener('click', toggleVoice);
    elVoiceToggle.addEventListener('click', toggleVoice);

    elBtnSfxMute.addEventListener('click', () => {
      const nextMuted = !LiveArena.Audio.muted;
      LiveArena.Audio.setMuted(nextMuted);
      elBtnSfxMute.textContent = nextMuted ? '🔇' : '🔊';
      saveStored({ sfxMuted: nextMuted });
      if (!nextMuted) LiveArena.Audio.unlock();
    });

    document.getElementById('btn-next-round').addEventListener('click', () => {
      LiveArena.Audio.unlock();
      world.resetRound();
    });

    // Voice selector & test
    const elSelectVoice = document.getElementById('select-voice');
    elSelectVoice.value = initVoice;
    elSelectVoice.addEventListener('change', () => {
      LiveArena.Voice.setVoice(elSelectVoice.value);
      saveStored({ voice: elSelectVoice.value });
    });

    document.getElementById('btn-voice-test').addEventListener('click', () => {
      LiveArena.Audio.unlock();
      LiveArena.Voice.unlock();
      LiveArena.Voice.speak('Chú Bảy cầm chổi lông gà lao ra sân rồi anh em ơi, chạy lẹ lên!', {
        priority: 3,
        category: 'test',
        cooldownMs: 0
      });
    });

    // Direct TikTok Live Connect
    const elTikTokInput = document.getElementById('dock-tiktok-user');
    if (stored.tiktokUser) elTikTokInput.value = stored.tiktokUser;

    document.getElementById('tiktok-connect-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = elTikTokInput.value.trim();
      if (!username) return;
      saveStored({ tiktokUser: username });
      elTikTokMsg.textContent = `Đang kết nối tới ${username}...`;
      try {
        const st = await bridge.connectTikTokChannel(username);
        elTikTokMsg.textContent = `Đã kết nối LIVE @${st.username}!`;
      } catch (err) {
        elTikTokMsg.textContent = err.message;
      }
    });

    document.getElementById('btn-dock-disconnect').addEventListener('click', async () => {
      await bridge.disconnectTikTokChannel();
      elTikTokMsg.textContent = 'Đã ngắt kết nối TikTok LIVE.';
    });

    // Demo Bot & Arena Controls
    const elDemoToggle = document.getElementById('btn-demo-toggle');
    elDemoToggle.addEventListener('click', () => {
      LiveArena.Audio.unlock();
      const next = !bridge.demoEnabled;
      bridge.setDemoEnabled(next);
      elDemoToggle.classList.toggle('is-on', next);
      elDemoToggle.textContent = next ? '🤖 Bot Live Demo: ĐANG BẬT' : '🤖 Bot Live Demo: ĐÃ TẮT';
    });

    const elIntensity = document.getElementById('demo-intensity');
    const elIntensityLabel = document.getElementById('demo-intensity-label');
    const intensityText = { 1: 'Nhẹ nhàng', 2: 'Vui nhộn', 3: 'Hỗn loạn' };
    elIntensity.addEventListener('input', () => {
      const lvl = Number(elIntensity.value);
      bridge.setDemoIntensity(lvl);
      elIntensityLabel.textContent = intensityText[lvl] || 'Vui nhộn';
    });

    document.getElementById('btn-obs-mode').addEventListener('click', () => {
      document.body.classList.toggle('obs-mode');
    });

    document.getElementById('btn-golden-mango').addEventListener('click', () => {
      LiveArena.Audio.unlock();
      world.spawnGoldenMango();
    });

    document.getElementById('btn-restart').addEventListener('click', () => {
      LiveArena.Audio.unlock();
      world.resetRound();
    });

    // Manual Comment Simulator
    document.getElementById('sim-comment-form').addEventListener('submit', (e) => {
      e.preventDefault();
      LiveArena.Audio.unlock();
      LiveArena.Voice.unlock();
      const rawUser = document.getElementById('sim-user').value.trim() || '@viewer';
      const user = rawUser.startsWith('@') ? rawUser : `@${rawUser}`;
      const text = document.getElementById('sim-text').value.trim();
      if (!text) return;
      world.handleChat(user, text);
    });

    // Quick Troll & Gift Test Buttons
    for (const btn of document.querySelectorAll('.gift-test-btn')) {
      btn.addEventListener('click', () => {
        LiveArena.Audio.unlock();
        LiveArena.Voice.unlock();
        const testUser = document.getElementById('sim-user').value.trim() || '@dai_gia_vn';
        if (btn.dataset.gift) {
          world.handleGift(testUser, btn.dataset.gift, 1);
        } else if (btn.dataset.test === 'slipper') {
          world.handleChat(testUser, 'ném dép');
        } else if (btn.dataset.test === 'trip') {
          world.handleChat(testUser, 'gạt giò');
        } else if (btn.dataset.test === 'call') {
          world.handleChat(testUser, 'la lên gọi Chú Bảy');
        }
      });
    }

    // Settings Modal Controls
    const elInputWs = document.getElementById('input-ws-url');
    const elSelectDur = document.getElementById('select-duration');
    const elSelectMaxKids = document.getElementById('select-max-kids');
    const elInputVoiceVol = document.getElementById('input-voice-vol');
    const elVoiceVolLabel = document.getElementById('voice-vol-label');
    const elInputSfxVol = document.getElementById('input-sfx-vol');
    const elSfxVolLabel = document.getElementById('sfx-vol-label');

    elInputWs.value = stored.customWsUrl || bridge.getDefaultServerWsUrl() || 'ws://localhost:21213';
    elSelectDur.value = String(initDur);
    elSelectMaxKids.value = String(initMaxKids);
    elInputVoiceVol.value = String(Math.round(initVoiceVol * 100));
    elVoiceVolLabel.textContent = `${elInputVoiceVol.value}%`;
    elInputSfxVol.value = String(Math.round(initSfxVol * 100));
    elSfxVolLabel.textContent = `${elInputSfxVol.value}%`;

    document.getElementById('btn-ws-connect').addEventListener('click', () => {
      const url = elInputWs.value.trim();
      saveStored({ customWsUrl: url });
      bridge.connectWebSocket(url);
    });

    document.getElementById('btn-ws-reset').addEventListener('click', () => {
      saveStored({ customWsUrl: '' });
      const localWs = bridge.getDefaultServerWsUrl();
      elInputWs.value = localWs;
      if (localWs) bridge.connectWebSocket(localWs);
    });

    elSelectDur.addEventListener('change', () => {
      const dur = Number(elSelectDur.value);
      saveStored({ roundDuration: dur });
      world.setConfig({ roundDuration: dur });
    });

    elSelectMaxKids.addEventListener('change', () => {
      const maxKids = Number(elSelectMaxKids.value);
      saveStored({ maxKids });
      world.setConfig({ maxKids });
    });

    elInputVoiceVol.addEventListener('input', () => {
      const pct = Number(elInputVoiceVol.value);
      elVoiceVolLabel.textContent = `${pct}%`;
      const vol = pct / 100;
      LiveArena.Voice.setVolume(vol);
      saveStored({ voiceVolume: vol });
    });

    elInputSfxVol.addEventListener('input', () => {
      const pct = Number(elInputSfxVol.value);
      elSfxVolLabel.textContent = `${pct}%`;
      const vol = pct / 100;
      LiveArena.Audio.setVolume(vol);
      saveStored({ sfxVolume: vol });
    });

    document.getElementById('btn-clear-scores').addEventListener('click', () => {
      world.resetRound();
    });

    // Global Hotkeys
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || elSettingsDialog.open) return;

      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        world.togglePause();
      } else if (key === 'c') {
        document.body.classList.toggle('obs-mode');
      } else if (key === 'v') {
        toggleVoice();
      } else if (key === 'm') {
        elBtnSfxMute.click();
      } else if (key === '1') {
        LiveArena.Audio.unlock();
        world.handleChat('@streamer', 'ném dép');
      } else if (key === '2') {
        LiveArena.Audio.unlock();
        world.handleChat('@streamer', 'gạt giò');
      } else if (key === '3') {
        LiveArena.Audio.unlock();
        world.handleChat('@streamer', 'la lên');
      } else if (key === 'g') {
        LiveArena.Audio.unlock();
        world.spawnGoldenMango();
      } else if (key === 'r') {
        LiveArena.Audio.unlock();
        world.resetRound();
      }
    });

    world.start();
    bridge.startDemo();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
