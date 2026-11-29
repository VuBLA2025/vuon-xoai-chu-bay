(function (global) {
  'use strict';

  const LiveArena = (global.LiveArena = global.LiveArena || {});
  const { DEFAULTS } = LiveArena.Config;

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

  function formatTimer(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function bootstrap() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas) return;

    const elTimer = document.getElementById('match-timer');
    const elFeverBadge = document.getElementById('fever-badge');
    const elBtnPause = document.getElementById('btn-pause');
    const elBtnVoiceMute = document.getElementById('btn-voice-mute');
    const elBtnSfxMute = document.getElementById('btn-sfx-mute');
    const elNoiseFill = document.getElementById('noise-fill');
    const elChuBayState = document.getElementById('chu-bay-state');
    const elStatPlayers = document.getElementById('stat-players');
    const elStatMangoes = document.getElementById('stat-mangoes');
    const elMvpBoard = document.getElementById('mvp-board');
    const elMvpList = document.getElementById('mvp-list');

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

    let ultHideTimer = null;
    let allowCaption = true;

    LiveArena.Voice.setHandlers({
      onCaption: (text) => {
        if (!allowCaption) return;
        elVoiceCaptionText.textContent = text;
        showElement(elVoiceCaption);
      },
      onDone: () => {
        hideElement(elVoiceCaption);
      }
    });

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

    const bridge = new LiveArena.Bridge(world);

    function applyStageConfig(cfg) {
      if (!cfg) return;
      if (cfg.botCount !== undefined) bridge.setBotCount(cfg.botCount);
      if (typeof cfg.demoEnabled === 'boolean') bridge.setDemoEnabled(cfg.demoEnabled);
      if (cfg.demoIntensity !== undefined) bridge.setDemoIntensity(cfg.demoIntensity);
      world.setConfig({
        roundDuration: Number(cfg.roundDuration) || DEFAULTS.roundDuration,
        maxKids: Number(cfg.maxKids) || DEFAULTS.maxKids
      });

      if (typeof cfg.voiceEnabled === 'boolean') {
        LiveArena.Voice.setEnabled(cfg.voiceEnabled);
        elBtnVoiceMute.textContent = cfg.voiceEnabled ? '🎙️' : '🤐';
      }
      if (cfg.voice) LiveArena.Voice.setVoice(cfg.voice);
      if (cfg.voiceVolume !== undefined) LiveArena.Voice.setVolume(cfg.voiceVolume);
      if (cfg.sfxVolume !== undefined) LiveArena.Audio.setVolume(cfg.sfxVolume);

      const showRails = cfg.showGiftRails !== false;
      for (const rail of document.querySelectorAll('.gift-rail')) {
        rail.hidden = !showRails;
      }
      if (elMvpBoard) elMvpBoard.hidden = cfg.showMvp === false;
      allowCaption = cfg.showCaption !== false;
      if (!allowCaption) hideElement(elVoiceCaption);
    }

    bridge.onConfigChange(applyStageConfig);

    bridge.onRemoteCommand((cmd) => {
      if (!cmd || !cmd.action) return;
      const user = (cmd.user || '@be_bo_hn').trim();
      switch (cmd.action) {
        case 'gift':
          world.handleGift(user, cmd.giftKey || 'rose', 1);
          break;
        case 'slipper':
          world.handleChat(user, 'ném dép');
          break;
        case 'trip':
          world.handleChat(user, 'gạt giò');
          break;
        case 'call':
          world.handleChat(user, 'la lên gọi Chú Bảy');
          break;
        case 'golden':
          world.spawnGoldenMango();
          break;
        case 'pause':
          world.togglePause();
          break;
        case 'restart':
          world.resetRound();
          break;
        case 'speak':
          if (cmd.text) {
            LiveArena.Voice.speak(cmd.text, { priority: 3, category: 'manual', cooldownMs: 0 });
          }
          break;
      }
    });

    // Load initial config before starting demo so botCount=1 is respected from frame 1
    let demoBooted = false;
    const bootDemoOnce = () => {
      if (demoBooted) return;
      demoBooted = true;
      bridge.startDemo();
    };

    if (global.location?.protocol !== 'file:') {
      fetch('/api/config')
        .then((r) => (r.ok ? r.json() : null))
        .then((cfg) => { if (cfg) applyStageConfig(cfg); })
        .catch(() => {})
        .finally(bootDemoOnce);
      global.setTimeout(bootDemoOnce, 600);
    } else {
      bootDemoOnce();
    }

    const defaultWs = bridge.getDefaultServerWsUrl();
    if (defaultWs) {
      bridge.connectWebSocket(defaultWs);
    }

    // Unlock audio/voice on first user gesture inside the 9:16 window
    const unlockOnce = () => {
      LiveArena.Audio.unlock();
      LiveArena.Voice.unlock();
      document.removeEventListener('pointerdown', unlockOnce);
      document.removeEventListener('keydown', unlockOnce);
    };
    document.addEventListener('pointerdown', unlockOnce);
    document.addEventListener('keydown', unlockOnce);

    // Stage HUD Buttons & Hotkeys
    elBtnPause.addEventListener('click', () => {
      LiveArena.Audio.unlock();
      world.togglePause();
    });

    elBtnVoiceMute.addEventListener('click', () => {
      const next = !LiveArena.Voice.enabled;
      LiveArena.Voice.setEnabled(next);
      elBtnVoiceMute.textContent = next ? '🎙️' : '🤐';
    });

    elBtnSfxMute.addEventListener('click', () => {
      const nextMuted = !LiveArena.Audio.muted;
      LiveArena.Audio.setMuted(nextMuted);
      elBtnSfxMute.textContent = nextMuted ? '🔇' : '🔊';
      if (!nextMuted) LiveArena.Audio.unlock();
    });

    document.getElementById('btn-next-round').addEventListener('click', () => {
      LiveArena.Audio.unlock();
      world.resetRound();
    });

    document.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        world.togglePause();
      } else if (key === 'v') {
        elBtnVoiceMute.click();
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

    // Periodically send live stage stats back to Management Dashboard
    global.setInterval(() => {
      const snap = world.getSnapshot();
      bridge.sendStageStats({
        playersCount: snap.playersCount,
        mangoesCount: snap.mangoesCount,
        top1: snap.top3[0]?.name || ''
      });
    }, 2000);

    syncHud(world.getSnapshot());
    world.start();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
