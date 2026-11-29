(function (global) {
  'use strict';

  const STAGE_PATH = '/?mode=live&v=portrait-output';

  function bootstrap() {
    const elConnBadge = document.getElementById('connBadge');
    const elUsername = document.getElementById('username');
    const elApiKey = document.getElementById('apiKey');
    const elStatPlayers = document.getElementById('statPlayers');
    const elStatRoom = document.getElementById('statRoom');
    const elStatLikes = document.getElementById('statLikes');
    const elObsPreview = document.getElementById('obsUrlPreview');

    const elBtnBot = document.getElementById('btnBotToggle');
    const elBotCount = document.getElementById('botCount');
    const elMaxKids = document.getElementById('maxKids');
    const elDemoIntensity = document.getElementById('demoIntensity');

    const elBtnVoice = document.getElementById('btnVoiceToggle');
    const elVoiceSelect = document.getElementById('voiceSelect');
    const elVoiceVol = document.getElementById('voiceVolume');
    const elVoiceVolLabel = document.getElementById('voiceVolLabel');
    const elSfxVol = document.getElementById('sfxVolume');
    const elSfxVolLabel = document.getElementById('sfxVolLabel');
    const elTtsCustom = document.getElementById('ttsCustomText');

    const elTestUser = document.getElementById('testUser');
    const elRoundDur = document.getElementById('roundDuration');
    const elShowRails = document.getElementById('showGiftRails');
    const elShowMvp = document.getElementById('showMvp');
    const elShowCaption = document.getElementById('showCaption');
    const elEventLog = document.getElementById('eventLog');

    const fullStageUrl = `${global.location.origin}${STAGE_PATH}`;
    elObsPreview.textContent = fullStageUrl;

    let currentConfig = {};

    function setBadge(tiktok) {
      elConnBadge.classList.remove('is-live', 'is-error');
      if (tiktok?.connected) {
        elConnBadge.textContent = `Đang LIVE @${tiktok.username}`;
        elConnBadge.classList.add('is-live');
      } else if (tiktok?.connecting) {
        elConnBadge.textContent = `Đang kết nối @${tiktok.username}...`;
      } else if (tiktok?.lastError) {
        elConnBadge.textContent = tiktok.lastError;
        elConnBadge.classList.add('is-error');
      } else {
        elConnBadge.textContent = 'Chưa kết nối';
      }
      elStatRoom.textContent = tiktok?.roomId || '—';
    }

    function applyConfigUI(cfg) {
      if (!cfg) return;
      currentConfig = { ...cfg };

      const botOn = Boolean(cfg.demoEnabled);
      elBtnBot.classList.toggle('is-on', botOn);
      elBtnBot.textContent = botOn ? 'Đang bật' : 'Đã tắt';
      elBotCount.value = String(cfg.botCount || 8);
      elMaxKids.value = String(cfg.maxKids || 45);
      elDemoIntensity.value = String(cfg.demoIntensity || 2);

      const voiceOn = Boolean(cfg.voiceEnabled);
      elBtnVoice.classList.toggle('is-on', voiceOn);
      elBtnVoice.textContent = voiceOn ? 'Đang bật' : 'Đã tắt';
      elVoiceSelect.value = cfg.voice || 'google-vi';

      const vv = Math.round((cfg.voiceVolume ?? 0.9) * 100);
      const sv = Math.round((cfg.sfxVolume ?? 0.65) * 100);
      elVoiceVol.value = String(vv);
      elVoiceVolLabel.textContent = `${vv}%`;
      elSfxVol.value = String(sv);
      elSfxVolLabel.textContent = `${sv}%`;

      elRoundDur.value = String(cfg.roundDuration || 180);
      elShowRails.checked = cfg.showGiftRails !== false;
      elShowMvp.checked = cfg.showMvp !== false;
      elShowCaption.checked = cfg.showCaption !== false;
    }

    function applyStatsUI(stats) {
      if (!stats) return;
      elStatPlayers.textContent = String(stats.playersCount || 0);
      elStatLikes.textContent = Number(stats.totalLikes || 0).toLocaleString('vi-VN');
    }

    function renderLogRow(entry) {
      const empty = elEventLog.querySelector('.log-empty');
      if (empty) empty.remove();

      const li = document.createElement('li');
      li.className = 'log-row';
      const ts = document.createElement('span');
      ts.className = 'log-ts';
      ts.textContent = entry.ts || '';
      const tag = document.createElement('span');
      tag.className = 'log-tag';
      tag.textContent = entry.tag || 'INFO';
      const msg = document.createElement('span');
      msg.textContent = entry.text || '';
      li.append(ts, tag, msg);
      return li;
    }

    function prependLog(entry) {
      elEventLog.prepend(renderLogRow(entry));
      while (elEventLog.children.length > 50) {
        elEventLog.lastElementChild?.remove();
      }
    }

    async function patchConfig(patch) {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (res.ok) {
        const updated = await res.json();
        applyConfigUI(updated);
      }
    }

    async function sendCommand(payload) {
      await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    // 1. Connect / Disconnect TikTok LIVE
    document.getElementById('connectForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = elUsername.value.trim();
      const apiKey = elApiKey.value.trim();
      if (!username) {
        elUsername.focus();
        return;
      }
      elConnBadge.classList.remove('is-live', 'is-error');
      elConnBadge.textContent = `Đang kết nối @${username.replace(/^@+/, '')}...`;

      try {
        const res = await fetch('/api/tiktok/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, apiKey })
        });
        const data = await res.json();
        setBadge(data);
      } catch (err) {
        setBadge({ lastError: err.message || 'Lỗi kết nối server' });
      }
    });

    document.getElementById('btnDisconnect').addEventListener('click', async () => {
      const res = await fetch('/api/tiktok/disconnect', { method: 'POST' });
      if (res.ok) setBadge(await res.json());
    });

    // Open dedicated 9:16 broadcast stage
    document.getElementById('btnStage').addEventListener('click', () => {
      global.open(STAGE_PATH, 'vuon-xoai-live-9x16', 'width=540,height=960,menubar=no,toolbar=no,location=no');
    });

    const elCopyBtn = document.getElementById('btnCopyObs');
    elCopyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(fullStageUrl);
        elCopyBtn.textContent = '✓ Đã copy';
        setTimeout(() => { elCopyBtn.textContent = '📋 Copy link OBS'; }, 1600);
      } catch {
        global.prompt('Copy link phát dọc 9:16 vào OBS:', fullStageUrl);
      }
    });

    // 2. Demo Bot controls
    elBtnBot.addEventListener('click', () => patchConfig({ demoEnabled: !currentConfig.demoEnabled }));
    elBotCount.addEventListener('change', () => {
      const val = Math.max(1, Math.min(30, Math.round(Number(elBotCount.value) || 1)));
      elBotCount.value = String(val);
      patchConfig({ botCount: val });
    });
    elMaxKids.addEventListener('change', () => patchConfig({ maxKids: Number(elMaxKids.value) || 45 }));
    elDemoIntensity.addEventListener('change', () => patchConfig({ demoIntensity: Number(elDemoIntensity.value) || 2 }));

    // 3. Voice controls
    elBtnVoice.addEventListener('click', () => patchConfig({ voiceEnabled: !currentConfig.voiceEnabled }));
    elVoiceSelect.addEventListener('change', () => patchConfig({ voice: elVoiceSelect.value }));
    elVoiceVol.addEventListener('input', () => {
      elVoiceVolLabel.textContent = `${elVoiceVol.value}%`;
    });
    elVoiceVol.addEventListener('change', () => patchConfig({ voiceVolume: Number(elVoiceVol.value) / 100 }));
    elSfxVol.addEventListener('input', () => {
      elSfxVolLabel.textContent = `${elSfxVol.value}%`;
    });
    elSfxVol.addEventListener('change', () => patchConfig({ sfxVolume: Number(elSfxVol.value) / 100 }));

    document.getElementById('speakForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = elTtsCustom.value.trim();
      if (!text) return;
      await sendCommand({ action: 'speak', text });
      elTtsCustom.value = '';
    });

    for (const btn of document.querySelectorAll('[data-speak]')) {
      btn.addEventListener('click', () => sendCommand({ action: 'speak', text: btn.dataset.speak }));
    }

    // 4. Remote gift & action triggers
    for (const btn of document.querySelectorAll('[data-gift]')) {
      btn.addEventListener('click', () => {
        const user = elTestUser.value.trim() || '@be_bo_hn';
        sendCommand({ action: 'gift', user, giftKey: btn.dataset.gift });
      });
    }

    for (const btn of document.querySelectorAll('[data-cmd]')) {
      btn.addEventListener('click', () => {
        const user = elTestUser.value.trim() || '@be_bo_hn';
        sendCommand({ action: btn.dataset.cmd, user });
      });
    }

    // 5. Stage visibility & duration settings
    elRoundDur.addEventListener('change', () => patchConfig({ roundDuration: Number(elRoundDur.value) || 180 }));
    elShowRails.addEventListener('change', () => patchConfig({ showGiftRails: elShowRails.checked }));
    elShowMvp.addEventListener('change', () => patchConfig({ showMvp: elShowMvp.checked }));
    elShowCaption.addEventListener('change', () => patchConfig({ showCaption: elShowCaption.checked }));

    document.getElementById('btnClearLog').addEventListener('click', () => {
      elEventLog.innerHTML = '<li class="log-empty">Đã dọn nhật ký hiển thị.</li>';
    });

    // Initial load + live WebSocket sync
    fetch('/api/status')
      .then((r) => r.json())
      .then((data) => {
        setBadge(data.tiktok);
        applyConfigUI(data.config);
        applyStatsUI(data.stats);
        if (Array.isArray(data.logs) && data.logs.length > 0) {
          elEventLog.innerHTML = '';
          data.logs.forEach((entry) => elEventLog.appendChild(renderLogRow(entry)));
        }
      })
      .catch(() => {});

    function connectWs() {
      const proto = global.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${global.location.host}/ws`);
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.event === 'init' && msg.data) {
            setBadge(msg.data.tiktok);
            applyConfigUI(msg.data.config);
            applyStatsUI(msg.data.stats);
          } else if (msg.event === 'system') {
            setBadge(msg.data);
          } else if (msg.event === 'config') {
            applyConfigUI(msg.data);
          } else if (msg.event === 'stats') {
            applyStatsUI(msg.data);
          } else if (msg.event === 'log' && msg.data) {
            prependLog(msg.data);
          }
        } catch {
          // Ignore malformed WS payloads
        }
      });
      ws.addEventListener('close', () => {
        global.setTimeout(connectWs, 2500);
      });
    }

    connectWs();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
