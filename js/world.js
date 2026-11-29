(function (global) {
  'use strict';

  const LiveArena = (global.LiveArena = global.LiveArena || {});
  const { SHIRT_COLORS, HAIR_COLORS, GIFTS, DEFAULTS } = LiveArena.Config;

  const TREE_POS = { x: 270, y: 455 };
  const FENCE_Y = 785;

  let nextKidId = 1;

  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .trim();
  }

  class GardenWorld {
    constructor(canvas, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.renderer = new LiveArena.Renderer();
      this.callbacks = callbacks;

      this.width = DEFAULTS.logicalWidth;
      this.height = DEFAULTS.logicalHeight;
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);

      this.roundDuration = DEFAULTS.roundDuration;
      this.maxKids = DEFAULTS.maxKids;

      this.kids = [];
      this.kidByName = new Map();
      this.lastTripperByUser = new Map();
      this.scores = new Map();
      this.treeMangoes = [];
      this.groundMangoes = [];
      this.bananas = [];
      this.dogs = [];

      this.chuBay = {
        active: false,
        x: 195,
        y: 195,
        facing: 1,
        broomSwing: 0,
        timer: 0,
        targetId: null,
        sweepCd: 0,
        bubbleText: '',
        bubbleTimer: 0
      };

      this.noise = 12;
      this.treeShakeX = 0;
      this.treeShakeVel = 0;
      this.treeShakeAngle = 0;

      this.timeRemaining = this.roundDuration;
      this.elapsed = 0;
      this.fever = false;
      this.paused = false;
      this.roundOver = false;
      this.vipBuyoutTimer = 0;
      this.vipOwnerName = '';
      this.shakeMag = 0;
      this.nextRoundTimer = 0;
      this.top1Id = null;

      this.rafId = 0;
      this.lastFrameAt = 0;
      this.lastHudSync = 0;
      this.reducedMotionQuery = global.matchMedia?.('(prefers-reduced-motion: reduce)');

      this._resizeCanvas();
      this.resetRound();
    }

    _resizeCanvas() {
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
    }

    setConfig({ roundDuration, maxKids }) {
      let needReset = false;
      if (roundDuration && roundDuration !== this.roundDuration) {
        this.roundDuration = roundDuration;
        needReset = true;
      }
      if (maxKids && maxKids !== this.maxKids) {
        this.maxKids = maxKids;
      }
      if (needReset) this.resetRound();
    }

    resetRound() {
      this.kids = [];
      this.kidByName.clear();
      this.lastTripperByUser.clear();
      this.scores.clear();
      this.groundMangoes = [];
      this.bananas = [];
      this.dogs = [];
      LiveArena.VFX.reset();

      this.chuBay.active = false;
      this.chuBay.x = 195;
      this.chuBay.y = 195;
      this.chuBay.timer = 0;
      this.chuBay.bubbleTimer = 0;

      this.noise = 14;
      this.treeShakeX = 0;
      this.treeShakeVel = 0;
      this.treeShakeAngle = 0;
      this.timeRemaining = this.roundDuration;
      this.elapsed = 0;
      this.fever = false;
      this.roundOver = false;
      this.vipBuyoutTimer = 0;
      this.vipOwnerName = '';
      this.shakeMag = 0;
      this.nextRoundTimer = 0;
      this.top1Id = null;

      this._fillTreeMangoes(18);
      this._seedInitialMangoesOnGround(4);

      this.callbacks.onRoundReset?.(this.getSnapshot());
    }

    _fillTreeMangoes(targetCount) {
      while (this.treeMangoes.length < targetCount) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 0.25 + Math.random() * 0.72;
        this.treeMangoes.push({
          dx: Math.cos(angle) * 104 * radius,
          dy: -68 + Math.sin(angle) * 48 * radius,
          phase: Math.random() * Math.PI * 2,
          ripe: Math.random() < 0.72,
          golden: false
        });
      }
    }

    _seedInitialMangoesOnGround(count) {
      for (let i = 0; i < count; i++) {
        this.groundMangoes.push({
          x: TREE_POS.x + (Math.random() - 0.5) * 190,
          y: TREE_POS.y + 40 + Math.random() * 120,
          ripe: Math.random() < 0.8,
          golden: false,
          rot: (Math.random() - 0.5) * 0.8,
          life: 32
        });
      }
    }

    togglePause() {
      this.paused = !this.paused;
      this.callbacks.onPauseChange?.(this.paused);
      return this.paused;
    }

    _addShake(mag) {
      if (this.reducedMotionQuery?.matches) return;
      this.shakeMag = Math.min(14, Math.max(this.shakeMag, mag));
    }

    _getOrSpawnKid(username) {
      const cleanName = username.startsWith('@') ? username : `@${username}`;
      if (this.kidByName.has(cleanName)) {
        return this.kidByName.get(cleanName);
      }

      if (this.kids.length >= this.maxKids) {
        // Evict idle lowest-score non-VIP kid so new viewers always appear on screen
        let evictIdx = this.kids.findIndex((k) => k.vipTier === 0 && k.carrying === 0);
        if (evictIdx === -1) evictIdx = 0;
        const removed = this.kids.splice(evictIdx, 1)[0];
        this.kidByName.delete(removed.name);
      }

      const id = nextKidId++;
      const kid = {
        id,
        name: cleanName,
        x: 65 + Math.random() * 410,
        y: FENCE_Y + 22 + Math.random() * 20,
        vx: 0,
        vy: 0,
        facing: 1,
        shirtColor: SHIRT_COLORS[id % SHIRT_COLORS.length],
        hairColor: HAIR_COLORS[id % HAIR_COLORS.length],
        carrying: 0,
        score: this.scores.get(cleanName)?.score || 0,
        vipTier: this.scores.get(cleanName)?.vipTier || 0,
        shieldTimer: 0,
        giantTimer: 0,
        stunTimer: 0,
        panicTimer: 0,
        escaping: false,
        wanderX: TREE_POS.x + (Math.random() - 0.5) * 230,
        wanderY: TREE_POS.y + 45 + Math.random() * 210,
        wanderCd: 0.6 + Math.random() * 2,
        bubbleText: '',
        bubbleTimer: 0
      };

      this.kids.push(kid);
      this.kidByName.set(cleanName, kid);
      LiveArena.VFX.spawnDust(kid.x, kid.y, 4);
      return kid;
    }

    _awardPoints(kid, pts) {
      const finalPts = this.fever ? pts * 2 : pts;
      kid.score += finalPts;
      const prev = this.scores.get(kid.name) || { name: kid.name, score: 0, vipTier: 0 };
      prev.score = kid.score;
      prev.vipTier = Math.max(prev.vipTier, kid.vipTier);
      this.scores.set(kid.name, prev);
    }

    spawnGoldenMango() {
      if (this.roundOver) return;
      this.treeMangoes.push({
        dx: (Math.random() - 0.5) * 110,
        dy: -85 + Math.random() * 45,
        phase: 0,
        ripe: true,
        golden: true
      });
      LiveArena.VFX.spawnShockwave(TREE_POS.x, TREE_POS.y - 50, '#fef08a', 110, 0.5);
      LiveArena.VFX.spawnPopText(TREE_POS.x, TREE_POS.y - 125, '✨ MỌC XOÀI HOÀNG KIM!', '#fef08a', 1.15);
      LiveArena.Audio.playGolden();
      LiveArena.Voice.speak('Ối giời ơi! Trên cây vừa mọc Xoài Hoàng Kim năm trăm điểm, anh em ném dép lẹ lên!', {
        priority: 2,
        category: 'golden',
        cooldownMs: 9000
      });
    }

    handleChat(username, rawComment) {
      if (this.roundOver) return;
      const kid = this._getOrSpawnKid(username);
      const text = String(rawComment || '').trim();
      if (text) {
        kid.bubbleText = text;
        kid.bubbleTimer = 3.6;
      }

      const clean = normalizeText(text);
      const tokens = clean.split(/[^a-z0-9@]+/).filter(Boolean);

      // Check targeted @mention for trip troll
      const mention = tokens.find((t) => t.startsWith('@') && t.length > 1);

      if (tokens.includes('gat') || tokens.includes('day') || tokens.includes('troll') || clean === '2') {
        this._actionTrip(kid, mention);
        return;
      }

      if (tokens.includes('chay') || tokens.includes('ve') || tokens.includes('cat') || clean === '3') {
        this._actionEscape(kid);
        return;
      }

      if (tokens.includes('la') || tokens.includes('mach') || clean.includes('chu bay') || clean === '4') {
        this._actionCallChuBay(kid);
        return;
      }

      if (tokens.includes('nem') || tokens.includes('dep') || tokens.includes('hai') || clean === '1') {
        this._actionThrowSlipper(kid, false);
        return;
      }

      // General comment still joins & throws a friendly slipper to stay interactive!
      this._actionThrowSlipper(kid, false, text);
    }

    handleLikes(username, likeCount = 5) {
      if (this.roundOver) return;
      const kid = this._getOrSpawnKid(username);
      this._awardPoints(kid, likeCount * 2);
      kid.bubbleText = `❤️ +${likeCount} tim`;
      kid.bubbleTimer = 1.8;

      if (likeCount >= 4) {
        this._actionThrowSlipper(kid, false, '', true);
      }
    }

    _actionThrowSlipper(kid, gold = false, originalComment = '', silentFeed = false) {
      if (kid.stunTimer > 0) return;
      const tx = TREE_POS.x + (Math.random() - 0.5) * 140;
      const ty = TREE_POS.y - 65 + (Math.random() - 0.5) * 65;

      LiveArena.Audio.playThrow();
      this._addNoise(gold ? 10 : 4);

      LiveArena.VFX.spawnSlipper({
        startX: kid.x,
        startY: kid.y - 16,
        targetX: tx,
        targetY: ty,
        gold,
        onHit: (hx, hy) => {
          this.treeShakeVel += (hx < TREE_POS.x ? -1 : 1) * (gold ? 340 : 190);
          LiveArena.VFX.spawnLeaves(hx, hy, gold ? 10 : 4);
          LiveArena.VFX.spawnBurst(hx, hy, gold ? '#fde047' : '#86efac', gold ? 14 : 6, 130, 4.5);
          LiveArena.Audio.playMangoDrop();

          const dropCount = gold ? 4 : (Math.random() < 0.7 ? 1 : 2);
          this._dropMangoesFromTree(dropCount, hx, hy);
          if (gold) {
            LiveArena.VFX.spawnShockwave(hx, hy, '#fde047', 95, 0.4);
            this._addShake(5);
          }
        }
      });

      if (!silentFeed && originalComment) {
        this.callbacks.onFeedEvent?.({
          user: kid.name,
          color: kid.shirtColor,
          message: `"${originalComment}"`,
          isGift: false
        });
      }
    }

    _dropMangoesFromTree(count, originX, originY) {
      for (let i = 0; i < count; i++) {
        if (this.groundMangoes.length >= 42) break;
        const idx = this.treeMangoes.findIndex((m) => m.golden);
        const picked = idx !== -1
          ? this.treeMangoes.splice(idx, 1)[0]
          : this.treeMangoes.pop();

        const isGolden = picked ? picked.golden : false;
        const isRipe = picked ? picked.ripe : Math.random() < 0.7;

        const landX = Math.max(40, Math.min(500, originX + (Math.random() - 0.5) * 140));
        const landY = Math.max(380, Math.min(FENCE_Y - 35, originY + 125 + Math.random() * 145));

        this.groundMangoes.push({
          x: landX,
          y: landY,
          ripe: isRipe,
          golden: isGolden,
          rot: (Math.random() - 0.5) * 0.7,
          life: 30
        });
      }
      this._fillTreeMangoes(16);
    }

    _actionTrip(kid, mentionToken) {
      if (kid.stunTimer > 0) return;

      let target = null;
      if (mentionToken) {
        const cleanMention = normalizeText(mentionToken.slice(1));
        target = this.kids.find(
          (o) => o.id !== kid.id && normalizeText(o.name).includes(cleanMention)
        );
      }
      if (!target) {
        let bestDist = 180;
        for (const o of this.kids) {
          if (o.id === kid.id || o.stunTimer > 0) continue;
          const d = Math.hypot(o.x - kid.x, o.y - kid.y);
          // Prefer kids carrying mangoes!
          const scoreDist = d - o.carrying * 18;
          if (scoreDist < bestDist) {
            bestDist = scoreDist;
            target = o;
          }
        }
      }

      if (!target) {
        kid.bubbleText = 'Không thấy ai để gạt!';
        kid.bubbleTimer = 2;
        return;
      }

      // Dash toward victim
      const dx = target.x - kid.x;
      const dy = target.y - kid.y;
      const dist = Math.hypot(dx, dy) || 1;
      kid.vx = (dx / dist) * 260;
      kid.vy = (dy / dist) * 260;

      if (target.shieldTimer > 0) {
        LiveArena.VFX.spawnShockwave(target.x, target.y, '#fde047', 45, 0.3);
        LiveArena.VFX.spawnPopText(target.x, target.y - 36, '🛡️ KHIÊN VIP!', '#fde047', 0.95);
        return;
      }

      target.stunTimer = 2.6;
      target.bubbleText = 'Á á ai gạt tui!';
      target.bubbleTimer = 2.6;
      this.lastTripperByUser.set(target.name, kid.name);

      const spilled = Math.max(1, Math.ceil(target.carrying * 0.6));
      if (target.carrying > 0) {
        target.carrying = Math.max(0, target.carrying - spilled);
        for (let i = 0; i < Math.min(5, spilled); i++) {
          this.groundMangoes.push({
            x: Math.max(40, Math.min(500, target.x + (Math.random() - 0.5) * 65)),
            y: Math.max(300, Math.min(FENCE_Y - 30, target.y + (Math.random() - 0.5) * 45)),
            ripe: true,
            golden: false,
            rot: Math.random(),
            life: 24
          });
        }
      }

      this._awardPoints(kid, 25);
      this._addNoise(9);
      LiveArena.VFX.spawnBurst(target.x, target.y, '#fb7185', 14, 150, 5);
      LiveArena.VFX.spawnPopText(target.x, target.y - 42, 'BỐP! TÉ SẤP MẶT!', '#fb7185', 1.1);
      LiveArena.Audio.playBonk();
      this._addShake(4);

      const spokenSrc = LiveArena.Voice.formatUser(kid.name);
      const spokenDst = LiveArena.Voice.formatUser(target.name);
      LiveArena.Voice.speak(`${spokenSrc} vừa gạt giò ${spokenDst} té sấp mặt, rơi hết xoài rồi!`, {
        priority: 1,
        category: 'trip',
        cooldownMs: 4500
      });

      this.callbacks.onFeedEvent?.({
        user: kid.name,
        color: kid.shirtColor,
        message: `gạt giò ${target.name} rơi hết xoài!`,
        isGift: false
      });
    }

    _actionEscape(kid) {
      kid.escaping = true;
      kid.wanderX = 270 + (Math.random() - 0.5) * 140;
      kid.wanderY = FENCE_Y + 26;
      kid.bubbleText = 'Chạy lẹ về rào!';
      kid.bubbleTimer = 2.2;
      LiveArena.VFX.spawnDust(kid.x, kid.y, 5);
    }

    _actionCallChuBay(kid) {
      kid.bubbleText = 'CHÚ BẢY ƠI CÓ NGƯỜI RUNG CÂY!!';
      kid.bubbleTimer = 3.2;
      this._addNoise(36);
      LiveArena.VFX.spawnPopText(kid.x, kid.y - 45, '📢 CHÚ BẢY ƠI!!', '#fca5a5', 1.15);
      LiveArena.Audio.playAlarm();
      this._awardPoints(kid, 15);

      const spoken = LiveArena.Voice.formatUser(kid.name);
      LiveArena.Voice.speak(`${spoken} vừa la toáng lên gọi Chú Bảy ra cầm chổi lông gà!`, {
        priority: 2,
        category: 'chubay',
        cooldownMs: 5500
      });

      this.callbacks.onFeedEvent?.({
        user: kid.name,
        color: kid.shirtColor,
        message: 'la lên gọi Chú Bảy ra sân!',
        isGift: true
      });
    }

    handleGift(username, giftKey, count = 1) {
      if (this.roundOver) return;
      const gift = GIFTS[giftKey] || GIFTS.rose;
      const kid = this._getOrSpawnKid(username);
      const repeat = Math.max(1, Math.min(5, Number(count) || 1));

      this._awardPoints(kid, gift.score * repeat);
      const spokenUser = LiveArena.Voice.formatUser(kid.name);

      if (giftKey === 'rose') {
        // Lock-on slipper bonking last tripper or Top 1 + 4 mangoes
        let victim = null;
        const lastTripperName = this.lastTripperByUser.get(kid.name);
        if (lastTripperName) victim = this.kidByName.get(lastTripperName);
        if (!victim || victim.id === kid.id) {
          victim = this.kids.find((k) => k.id !== kid.id && k.carrying > 0) || this.kids.find((k) => k.id !== kid.id);
        }

        if (victim) {
          LiveArena.VFX.spawnSlipper({
            startX: kid.x,
            startY: kid.y - 16,
            targetX: victim.x,
            targetY: victim.y - 10,
            gold: true,
            onHit: (hx, hy) => {
              victim.stunTimer = 2.2;
              LiveArena.VFX.spawnBurst(hx, hy, '#fb7185', 16, 170, 5);
              LiveArena.VFX.spawnPopText(hx, hy - 40, '🩴 TRẢ ĐŨA!', '#fde047', 1.15);
              LiveArena.Audio.playBonk();
            }
          });
        }
        this._actionThrowSlipper(kid, true, '', true);
        LiveArena.Voice.speak(`Cảm ơn ${spokenUser} tặng hoa hồng, phóng dép khóa mục tiêu!`, {
          priority: 2,
          category: 'rose',
          cooldownMs: 3000
        });
      } else if (giftKey === 'tiktok') {
        kid.vipTier = Math.max(kid.vipTier, 1);
        kid.shieldTimer = Math.max(kid.shieldTimer, 8);
        this._actionThrowSlipper(kid, true, '', true);
        LiveArena.VFX.spawnShockwave(kid.x, kid.y, '#fde047', 65, 0.4);
        LiveArena.VFX.spawnPopText(kid.x, kid.y - 46, '🎵 NÓN LÁ VIP!', '#fde047', 1.15);
        LiveArena.Voice.speak(`${spokenUser} lên đời Nón Lá kính râm siêu ngầu!`, {
          priority: 2,
          category: 'tiktok',
          cooldownMs: 3000
        });
      } else if (giftKey === 'lollipop') {
        // 10 xu: Drop 5 banana traps around the mango tree + shake down 5 mangoes
        for (let b = 0; b < 5; b++) {
          if (this.bananas.length >= 16) this.bananas.shift();
          const a = (b / 5) * Math.PI * 2 + Math.random() * 0.5;
          const dist = 55 + Math.random() * 115;
          this.bananas.push({
            x: Math.max(42, Math.min(498, TREE_POS.x + Math.cos(a) * dist)),
            y: Math.max(295, Math.min(FENCE_Y - 26, TREE_POS.y + 85 + Math.sin(a) * 85)),
            owner: kid.name,
            life: 24
          });
        }
        this._dropMangoesFromTree(5, TREE_POS.x, TREE_POS.y - 50);
        LiveArena.VFX.spawnPopText(kid.x, kid.y - 44, '🍭 RẢI 5 VỎ CHUỐI!', '#fde047', 1.15);
        LiveArena.Audio.playMangoDrop();
        LiveArena.Voice.speak(`${spokenUser} tặng mười xu rải năm vỏ chuối bẫy cả vườn!`, {
          priority: 2,
          category: 'lollipop',
          cooldownMs: 3500
        });
      } else if (giftKey === 'perfume') {
        // 20 xu: Swirling wind gust knocks rival kids away and rains 10 ripe mangoes
        this.treeShakeVel += (Math.random() < 0.5 ? -1 : 1) * 460;
        LiveArena.VFX.spawnShockwave(TREE_POS.x, TREE_POS.y + 20, '#4ade80', 220, 0.6);
        LiveArena.VFX.spawnLeaves(TREE_POS.x, TREE_POS.y - 40, 18);
        this._dropMangoesFromTree(10, TREE_POS.x, TREE_POS.y - 45);
        for (const other of this.kids) {
          if (other.id === kid.id || other.shieldTimer > 0) continue;
          const dx = other.x - TREE_POS.x;
          const dy = other.y - TREE_POS.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < 210) {
            other.vx += (dx / d) * 280;
            other.vy += (dy / d) * 280;
            other.panicTimer = 1.6;
          }
        }
        LiveArena.VFX.spawnPopText(TREE_POS.x, TREE_POS.y - 105, '🧴 GIÓ LỐC RUNG CÂY!', '#86efac', 1.2);
        LiveArena.Audio.playGolden();
        this._addShake(6);
        LiveArena.Voice.speak(`${spokenUser} gọi cơn gió lốc rung rụng mười quả xoài chín thơm lừng!`, {
          priority: 2,
          category: 'perfume',
          cooldownMs: 3500
        });
      } else if (giftKey === 'donut') {
        // Call Chó Mực chasing Top 1 specifically + drop Golden Mango!
        kid.vipTier = Math.max(kid.vipTier, 2);
        const topTarget = this._findTopVictim(kid.id);
        this._spawnDog(topTarget ? topTarget.id : null, 11);
        this.spawnGoldenMango();
        this._actionThrowSlipper(kid, true, '', true);

        const victimSpoken = topTarget ? LiveArena.Voice.formatUser(topTarget.name) : 'Top một';
        LiveArena.Voice.speak(
          `${spokenUser} tặng trà sữa! Chó Mực mắt lửa khóa mục tiêu rượt riêng ${victimSpoken}!`,
          { priority: 3, category: 'gift' }
        );
        this.callbacks.onUltimate?.({
          title: '🧋 CHÓ MỰC KHÓA TOP 1!',
          subtitle: `${kid.name} gọi Chó Mực dí ${topTarget ? topTarget.name : 'cả sân'} + rụng Xoài Vàng!`
        });
      } else if (giftKey === 'bouquet') {
        // 50 xu: Giant Fiery Armor — knocks away anyone bumped
        kid.giantTimer = 12;
        kid.vipTier = Math.max(kid.vipTier, 2);
        kid.shieldTimer = Math.max(kid.shieldTimer, 12);
        LiveArena.VFX.spawnBurst(kid.x, kid.y - 10, '#fb923c', 22, 190, 6);
        LiveArena.VFX.spawnShockwave(kid.x, kid.y, '#f97316', 110, 0.45);
        LiveArena.VFX.spawnPopText(kid.x, kid.y - 54, '💐 KHỔNG LỒ GIÁP LỬA!', '#fed7aa', 1.2);
        LiveArena.Audio.playGolden();
        this._addShake(6);
        LiveArena.Voice.speak(`${spokenUser} hóa khổng lồ giáp lửa, đụng ai là hất bay người đó!`, {
          priority: 3,
          category: 'gift'
        });
      } else if (giftKey === 'lantern') {
        // Unleash 3 dogs + angry Chu Bay + 20 mango rain + golden shield
        kid.vipTier = Math.max(kid.vipTier, 2);
        kid.shieldTimer = 11;
        for (let i = 0; i < 3; i++) this._spawnDog(null, 12);
        this._triggerChuBayRampage(12);
        this._dropMangoesFromTree(14, TREE_POS.x, TREE_POS.y - 50);
        LiveArena.Audio.playAlarm();
        this._addShake(9);

        LiveArena.Voice.speak(
          `Ối giời ơi! ${spokenUser} mở toang cổng thả ba Chó Mực với Chú Bảy ra quét cả vườn!`,
          { priority: 3, category: 'gift' }
        );
        this.callbacks.onUltimate?.({
          title: '🏮 ĐẠI NÁO 3 CHÓ MỰC!',
          subtitle: `${kid.name} mở cổng thả Chú Bảy & bầy Chó Mực + Mưa Xoài!`
        });
      } else if (giftKey === 'moto') {
        // 200 xu: Rain 10 Giant Golden Slippers + 2 Golden Mangoes
        kid.vipTier = Math.max(kid.vipTier, 2);
        kid.shieldTimer = Math.max(kid.shieldTimer, 10);
        this.spawnGoldenMango();
        this.spawnGoldenMango();
        for (let s = 0; s < 10; s++) {
          const rx = 65 + Math.random() * 410;
          const ry = TREE_POS.y - 80 + Math.random() * 210;
          LiveArena.VFX.spawnSlipper({
            startX: rx + (Math.random() - 0.5) * 100,
            startY: -25 - s * 16,
            targetX: rx,
            targetY: ry,
            gold: true,
            onHit: (hx, hy) => {
              this.treeShakeVel += (Math.random() < 0.5 ? -1 : 1) * 180;
              LiveArena.VFX.spawnShockwave(hx, hy, '#fde047', 80, 0.36);
              LiveArena.VFX.spawnBurst(hx, hy, '#fde047', 12, 160, 5);
              this._dropMangoesFromTree(2, hx, hy - 30);
              for (const other of this.kids) {
                if (other.id !== kid.id && other.shieldTimer <= 0 && Math.hypot(other.x - hx, other.y - hy) < 42) {
                  other.stunTimer = 2.0;
                  LiveArena.VFX.spawnPopText(other.x, other.y - 36, '🩴 BỐP VÀNG!', '#fef08a', 1.0);
                }
              }
            }
          });
        }
        LiveArena.Audio.playGolden();
        this._addShake(10);
        LiveArena.Voice.speak(
          `Trời đất ơi! ${spokenUser} triệu hồi mưa mười chiếc dép tổ ong vàng đập rụng hai Xoài Hoàng Kim!`,
          { priority: 3, category: 'gift' }
        );
        this.callbacks.onUltimate?.({
          title: '🏍️ MƯA 10 DÉP TỔ ONG VÀNG!',
          subtitle: `${kid.name} xả mưa dép vàng đập rụng 2 Xoài Hoàng Kim!`
        });
      } else if (giftKey === 'dragon') {
        // Buy out the entire garden!
        kid.vipTier = 3;
        kid.shieldTimer = 16;
        this.vipBuyoutTimer = 12;
        this.vipOwnerName = kid.name;
        this.dogs.length = 0;
        this.chuBay.active = true;
        this.chuBay.bubbleText = 'Dạ mời sếp hái tự nhiên!';
        this.chuBay.bubbleTimer = 5;

        // Golden vortex drops & feeds mangoes to the VIP!
        this._dropMangoesFromTree(16, kid.x, kid.y - 80);
        this._awardPoints(kid, 450);
        LiveArena.Audio.playVictory();
        LiveArena.VFX.spawnFirework(270, 290, '#fde047');
        LiveArena.VFX.spawnFirework(140, 380, '#fb7185');
        LiveArena.VFX.spawnFirework(400, 380, '#38bdf8');
        this._addShake(11);

        LiveArena.Voice.speak(
          `Chấn động! Đại gia ${spokenUser} đã mua đứt vườn xoài, Chú Bảy cúi chào mời sếp hái tự nhiên!`,
          { priority: 3, category: 'gift' }
        );
        this.callbacks.onUltimate?.({
          title: '🐉 ĐẠI GIA MUA ĐỨT VƯỜN!',
          subtitle: `${kid.name} cưỡi xe điện VIP, Chú Bảy cúi chào mời sếp hái tự nhiên!`
        });
      }

      this.callbacks.onFeedEvent?.({
        user: kid.name,
        color: kid.shirtColor,
        message: `tặng ${gift.icon} ${gift.label}!`,
        isGift: true
      });
    }

    _findTopVictim(excludeId) {
      const candidates = this.kids.filter((k) => k.id !== excludeId);
      if (candidates.length === 0) return null;
      candidates.sort((a, b) => (b.carrying * 100 + b.score) - (a.carrying * 100 + a.score));
      return candidates[0];
    }

    _addNoise(amount) {
      if (this.vipBuyoutTimer > 0) return;
      this.noise = Math.min(100, this.noise + amount);
      if (this.noise >= 100 && !this.chuBay.active) {
        this._triggerChuBayRampage(10);
        this._spawnDog(null, 10);
        LiveArena.Audio.playAlarm();
        LiveArena.Voice.speak('Ồn quá trời rồi! Chú Bảy thức giấc cầm chổi lông gà lao ra rượt cả sân!', {
          priority: 2,
          category: 'chubay',
          cooldownMs: 6000
        });
      }
    }

    _triggerChuBayRampage(duration = 10) {
      if (this.vipBuyoutTimer > 0) return;
      this.chuBay.active = true;
      this.chuBay.timer = Math.max(this.chuBay.timer, duration);
      this.chuBay.x = 195;
      this.chuBay.y = 215;
      this.chuBay.bubbleText = 'Tụi bây đứng lại!!';
      this.chuBay.bubbleTimer = 2.6;
    }

    _spawnDog(targetId = null, duration = 10) {
      if (this.dogs.length >= 5) return;
      this.dogs.push({
        id: Math.random(),
        x: 368 + (Math.random() - 0.5) * 20,
        y: 215,
        facing: 1,
        targetId,
        timer: duration,
        biteCd: 0
      });
      LiveArena.Audio.playBark();
    }

    start() {
      if (this.rafId) return;
      this.lastFrameAt = performance.now();
      const loop = (now) => {
        const rawDt = (now - this.lastFrameAt) / 1000;
        this.lastFrameAt = now;
        const dt = Math.min(0.05, Math.max(0.001, rawDt));

        if (!this.paused) {
          this.update(dt);
        }
        this.render();

        if (now - this.lastHudSync > 130) {
          this.lastHudSync = now;
          this.callbacks.onHudSync?.(this.getSnapshot());
        }

        this.rafId = global.requestAnimationFrame(loop);
      };
      this.rafId = global.requestAnimationFrame(loop);
    }

    update(dt) {
      if (this.shakeMag > 0) this.shakeMag = Math.max(0, this.shakeMag - dt * 32);

      // Spring physics for swaying mango tree
      const springForce = -110 * this.treeShakeX - 10 * this.treeShakeVel;
      this.treeShakeVel += springForce * dt;
      this.treeShakeX += this.treeShakeVel * dt;
      this.treeShakeAngle = this.treeShakeX * 0.0045;

      LiveArena.VFX.update(dt, this.elapsed);

      if (this.roundOver) {
        this.nextRoundTimer -= dt;
        if (Math.random() < dt * 2.4) {
          LiveArena.VFX.spawnFirework(
            70 + Math.random() * 400,
            150 + Math.random() * 400,
            SHIRT_COLORS[Math.floor(Math.random() * SHIRT_COLORS.length)]
          );
        }
        if (this.nextRoundTimer <= 0) {
          this.resetRound();
        }
        return;
      }

      this.elapsed += dt;
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);

      if (!this.fever && this.timeRemaining <= DEFAULTS.feverWindowSec) {
        this.fever = true;
        this.spawnGoldenMango();
        LiveArena.Voice.speak('Bốn mươi giây cuối giờ vàng nhân đôi điểm! Nhào vô hái Xoài Hoàng Kim!', {
          priority: 2,
          category: 'fever',
          cooldownMs: 30000
        });
      }

      if (this.vipBuyoutTimer > 0) {
        this.vipBuyoutTimer = Math.max(0, this.vipBuyoutTimer - dt);
        if (this.vipBuyoutTimer <= 0) {
          this.chuBay.active = false;
        }
      }

      // Noise decay
      if (!this.chuBay.active) {
        this.noise = Math.max(8, this.noise - dt * 4.2);
      } else {
        this.noise = Math.max(0, this.noise - dt * 8);
      }

      // Periodically spawn a golden mango mid-round
      if (Math.random() < dt * 0.045 && !this.treeMangoes.some((m) => m.golden)) {
        this.spawnGoldenMango();
      }

      this._updateGroundMangoes(dt);
      this._updateBananas(dt);
      this._updateKids(dt);
      this._updateChuBay(dt);
      this._updateDogs(dt);

      // Update Top 1 ID
      const top = this.getLeaderboard(1)[0];
      this.top1Id = top ? (this.kidByName.get(top.name)?.id || null) : null;

      if (this.timeRemaining <= 0) {
        this._finishRound();
      }
    }

    _updateGroundMangoes(dt) {
      for (let i = this.groundMangoes.length - 1; i >= 0; i--) {
        this.groundMangoes[i].life -= dt;
        if (this.groundMangoes[i].life <= 0) {
          this.groundMangoes.splice(i, 1);
        }
      }
    }

    _updateBananas(dt) {
      for (let i = this.bananas.length - 1; i >= 0; i--) {
        const b = this.bananas[i];
        b.life -= dt;
        if (b.life <= 0) {
          this.bananas.splice(i, 1);
          continue;
        }
        for (const k of this.kids) {
          if (k.name === b.owner || k.stunTimer > 0 || k.shieldTimer > 0 || k.giantTimer > 0) continue;
          if (Math.hypot(k.x - b.x, k.y - b.y) < 18) {
            this.bananas.splice(i, 1);
            k.stunTimer = 2.4;
            k.bubbleText = 'Ối dồi ôi trượt vỏ chuối!!';
            k.bubbleTimer = 2.4;
            if (k.carrying > 0) {
              const drop = Math.min(3, k.carrying);
              k.carrying = Math.max(0, k.carrying - drop);
              for (let m = 0; m < drop; m++) {
                this.groundMangoes.push({
                  x: Math.max(40, Math.min(500, k.x + (Math.random() - 0.5) * 45)),
                  y: Math.max(300, Math.min(FENCE_Y - 30, k.y + (Math.random() - 0.5) * 35)),
                  ripe: true,
                  golden: false,
                  rot: Math.random(),
                  life: 24
                });
              }
            }
            LiveArena.VFX.spawnBurst(k.x, k.y, '#fde047', 12, 135, 4.5);
            LiveArena.VFX.spawnPopText(k.x, k.y - 38, '🍌 TRƯỢT VỎ CHUỐI!', '#fef08a', 1.05);
            LiveArena.Audio.playBonk();
            break;
          }
        }
      }
    }

    _updateKids(dt) {
      const dangerActive = (this.chuBay.active || this.dogs.length > 0) && this.vipBuyoutTimer <= 0;

      for (const k of this.kids) {
        if (k.bubbleTimer > 0) k.bubbleTimer = Math.max(0, k.bubbleTimer - dt);
        if (k.shieldTimer > 0) k.shieldTimer = Math.max(0, k.shieldTimer - dt);
        if (k.giantTimer > 0) k.giantTimer = Math.max(0, k.giantTimer - dt);
        if (k.panicTimer > 0) k.panicTimer = Math.max(0, k.panicTimer - dt);
        if (k.stunTimer > 0) {
          k.stunTimer = Math.max(0, k.stunTimer - dt);
          k.vx *= 0.85;
          k.vy *= 0.85;
          continue;
        }

        // 1. Choose movement goal
        let gx = k.wanderX;
        let gy = k.wanderY;

        if (dangerActive && k.y < FENCE_Y + 5 && k.shieldTimer <= 0) {
          // Run south toward bamboo safe zone!
          k.panicTimer = 0.4;
          gx = k.x + (270 - k.x) * 0.25;
          gy = FENCE_Y + 28;
        } else if (k.escaping || k.carrying >= 4) {
          gx = 270 + (Math.random() - 0.5) * 90;
          gy = FENCE_Y + 24;
        } else {
          // Seek nearest ground mango
          let nearest = null;
          let minD = 240;
          for (const m of this.groundMangoes) {
            const d = Math.hypot(m.x - k.x, m.y - k.y) - (m.golden ? 140 : 0);
            if (d < minD) {
              minD = d;
              nearest = m;
            }
          }
          if (nearest) {
            gx = nearest.x;
            gy = nearest.y;
          } else {
            k.wanderCd -= dt;
            if (k.wanderCd <= 0) {
              k.wanderCd = 1.6 + Math.random() * 2.2;
              k.wanderX = 55 + Math.random() * 430;
              k.wanderY = 300 + Math.random() * (FENCE_Y - 340);
            }
            gx = k.wanderX;
            gy = k.wanderY;
          }
        }

        const dx = gx - k.x;
        const dy = gy - k.y;
        const dist = Math.hypot(dx, dy) || 1;
        const baseSpeed = (k.vipTier >= 3 ? 132 : k.vipTier >= 1 ? 105 : 88)
          * (k.panicTimer > 0 ? 1.25 : 1)
          * (k.giantTimer > 0 ? 1.25 : 1);

        if (dist > 8) {
          const dvx = (dx / dist) * baseSpeed;
          const dvy = (dy / dist) * baseSpeed;
          k.vx += (dvx - k.vx) * Math.min(1, dt * 7);
          k.vy += (dvy - k.vy) * Math.min(1, dt * 7);
          if (Math.abs(k.vx) > 6) k.facing = k.vx >= 0 ? 1 : -1;
        } else {
          k.vx *= 0.85;
          k.vy *= 0.85;
        }

        k.x = Math.max(26, Math.min(514, k.x + k.vx * dt));
        k.y = Math.max(248, Math.min(822, k.y + k.vy * dt));

        // Giant fiery armor knockback
        if (k.giantTimer > 0) {
          for (const other of this.kids) {
            if (other.id === k.id || other.stunTimer > 0 || other.shieldTimer > 0) continue;
            const bdx = other.x - k.x;
            const bdy = other.y - k.y;
            const bd = Math.hypot(bdx, bdy);
            if (bd > 0.1 && bd < 28) {
              other.stunTimer = 1.6;
              other.vx = (bdx / bd) * 240;
              other.vy = (bdy / bd) * 240;
              if (other.carrying > 0) {
                const drop = Math.min(2, other.carrying);
                other.carrying = Math.max(0, other.carrying - drop);
                for (let m = 0; m < drop; m++) {
                  this.groundMangoes.push({
                    x: Math.max(40, Math.min(500, other.x + (Math.random() - 0.5) * 40)),
                    y: Math.max(300, Math.min(FENCE_Y - 30, other.y + (Math.random() - 0.5) * 30)),
                    ripe: true,
                    golden: false,
                    rot: Math.random(),
                    life: 24
                  });
                }
              }
              LiveArena.VFX.spawnPopText(other.x, other.y - 36, '💥 HÚC BAY!', '#fb923c', 1.0);
              LiveArena.Audio.playBonk();
            }
          }
        }

        // 2. Pick up ground mangoes
        for (let mIdx = this.groundMangoes.length - 1; mIdx >= 0; mIdx--) {
          const m = this.groundMangoes[mIdx];
          if (Math.hypot(m.x - k.x, m.y - k.y) < 22) {
            this.groundMangoes.splice(mIdx, 1);
            if (m.golden) {
              this._awardPoints(k, 500);
              LiveArena.VFX.spawnFirework(k.x, k.y - 16, '#fef08a');
              LiveArena.VFX.spawnPopText(k.x, k.y - 44, '+500 XOÀI VÀNG!', '#fef08a', 1.25);
              LiveArena.Audio.playGolden();
              const spoken = LiveArena.Voice.formatUser(k.name);
              LiveArena.Voice.speak(`Quá đỉnh! ${spoken} lượm trọn Xoài Hoàng Kim năm trăm điểm!`, {
                priority: 2,
                category: 'golden',
                cooldownMs: 7000
              });
            } else {
              k.carrying += 1;
              this._awardPoints(k, m.ripe ? 25 : 12);
              LiveArena.VFX.spawnPopText(k.x, k.y - 32, m.ripe ? '+25🥭' : '+12🍏', '#fde68a', 0.85);
            }
            break;
          }
        }

        // 3. Deposit mangoes safely behind bamboo fence!
        if (k.y >= FENCE_Y + 6 && k.carrying > 0) {
          const bonus = k.carrying * 35;
          this._awardPoints(k, bonus);
          LiveArena.VFX.spawnPopText(k.x, k.y - 38, `Cất giỏ +${bonus}đ!`, '#86efac', 1);
          LiveArena.Audio.playBasket();
          k.carrying = 0;
          k.escaping = false;
        }
      }
    }

    _updateChuBay(dt) {
      const cb = this.chuBay;
      if (cb.bubbleTimer > 0) cb.bubbleTimer = Math.max(0, cb.bubbleTimer - dt);

      if (this.vipBuyoutTimer > 0) {
        // Politely stand near porch bowing to the Big Boss
        cb.x += (195 - cb.x) * Math.min(1, dt * 3);
        cb.y += (220 - cb.y) * Math.min(1, dt * 3);
        return;
      }

      if (!cb.active) return;

      cb.timer -= dt;
      if (cb.sweepCd > 0) cb.sweepCd -= dt;
      cb.broomSwing = Math.sin(this.elapsed * 18) * 0.6;

      if (cb.timer <= 0) {
        // Walk back inside house
        cb.x += (195 - cb.x) * Math.min(1, dt * 4);
        cb.y += (195 - cb.y) * Math.min(1, dt * 4);
        if (Math.hypot(195 - cb.x, 195 - cb.y) < 10) {
          cb.active = false;
          this.noise = 15;
        }
        return;
      }

      // Chase nearest kid inside garden
      let target = null;
      let bestDist = Infinity;
      for (const k of this.kids) {
        if (k.y >= FENCE_Y + 4 || k.stunTimer > 0 || k.shieldTimer > 0) continue;
        const d = Math.hypot(k.x - cb.x, k.y - cb.y);
        if (d < bestDist) {
          bestDist = d;
          target = k;
        }
      }

      if (target) {
        const dx = target.x - cb.x;
        const dy = target.y - cb.y;
        const d = Math.hypot(dx, dy) || 1;
        cb.facing = dx >= 0 ? 1 : -1;
        cb.x += (dx / d) * 136 * dt;
        cb.y += (dy / d) * 136 * dt;

        if (d < 34 && cb.sweepCd <= 0) {
          cb.sweepCd = 0.75;
          target.stunTimer = 2.4;
          const spilled = target.carrying;
          target.carrying = 0;
          target.bubbleText = 'Á á đau quá Chú Bảy ơi!';
          target.bubbleTimer = 2.4;
          if (spilled > 0) {
            this._dropMangoesFromTree(Math.min(4, spilled), target.x, target.y - 60);
          }
          LiveArena.VFX.spawnShockwave(target.x, target.y, '#fb923c', 55, 0.32);
          LiveArena.VFX.spawnPopText(target.x, target.y - 44, '🧹 QUÉT CHỔI!', '#fb923c', 1.15);
          LiveArena.Audio.playBonk();
          this._addShake(5);
        }
      } else {
        // Patrol under mango tree
        const dx = TREE_POS.x + Math.sin(this.elapsed * 2) * 90 - cb.x;
        const dy = TREE_POS.y + 80 - cb.y;
        const d = Math.hypot(dx, dy) || 1;
        cb.x += (dx / d) * 90 * dt;
        cb.y += (dy / d) * 90 * dt;
      }
    }

    _updateDogs(dt) {
      if (this.vipBuyoutTimer > 0) return;

      for (let i = this.dogs.length - 1; i >= 0; i--) {
        const d = this.dogs[i];
        d.timer -= dt;
        if (d.biteCd > 0) d.biteCd -= dt;
        if (d.timer <= 0) {
          this.dogs.splice(i, 1);
          continue;
        }

        let target = d.targetId ? this.kids.find((k) => k.id === d.targetId) : null;
        if (!target || target.y >= FENCE_Y + 6 || target.shieldTimer > 0) {
          let bestDist = Infinity;
          target = null;
          for (const k of this.kids) {
            if (k.y >= FENCE_Y + 6 || k.stunTimer > 0 || k.shieldTimer > 0) continue;
            const dist = Math.hypot(k.x - d.x, k.y - d.y);
            if (dist < bestDist) {
              bestDist = dist;
              target = k;
            }
          }
        }

        if (target) {
          const dx = target.x - d.x;
          const dy = target.y - d.y;
          const dist = Math.hypot(dx, dy) || 1;
          d.facing = dx >= 0 ? 1 : -1;
          const speed = d.targetId ? 156 : 142;
          d.x += (dx / dist) * speed * dt;
          d.y += (dy / dist) * speed * dt;

          if (Math.random() < dt * 8) {
            LiveArena.VFX.spawnDust(d.x, d.y + 6, 1);
          }

          if (dist < 24 && d.biteCd <= 0) {
            d.biteCd = 1.2;
            target.stunTimer = 2.2;
            target.panicTimer = 2.2;
            if (target.carrying > 0) {
              const drop = target.carrying;
              target.carrying = 0;
              this._dropMangoesFromTree(Math.min(4, drop), target.x, target.y - 50);
            }
            target.bubbleText = 'Gâu gâu chạy lẹ!!';
            target.bubbleTimer = 2.2;
            LiveArena.VFX.spawnBurst(target.x, target.y, '#ef4444', 12, 140, 4.5);
            LiveArena.VFX.spawnPopText(target.x, target.y - 40, '🐕 GÂU GÂU!', '#fca5a5', 1.1);
            LiveArena.Audio.playBark();
          }
        } else {
          // Circle around the tree waiting
          const gx = TREE_POS.x + Math.cos(this.elapsed * 2.5 + i) * 95;
          const gy = TREE_POS.y + 70 + Math.sin(this.elapsed * 2.5 + i) * 55;
          const dx = gx - d.x;
          const dy = gy - d.y;
          const dist = Math.hypot(dx, dy) || 1;
          d.facing = dx >= 0 ? 1 : -1;
          d.x += (dx / dist) * 115 * dt;
          d.y += (dy / dist) * 115 * dt;
        }
      }
    }

    _finishRound() {
      this.roundOver = true;
      this.nextRoundTimer = 8;
      const top3 = this.getLeaderboard(3);
      const winner = top3[0] || { name: 'Cả Phòng Live', score: 0 };

      LiveArena.Audio.playVictory();
      LiveArena.VFX.spawnFirework(270, 320, '#fde047');

      const spokenWinner = LiveArena.Voice.formatUser(winner.name);
      LiveArena.Voice.speak(
        `Hết giờ! Trùm Hái Xoài lượt này gọi tên ${spokenWinner} với ${winner.score} điểm!`,
        { priority: 3, category: 'victory' }
      );

      this.callbacks.onVictory?.({
        winner,
        podium: top3,
        countdown: 8
      });
    }

    getLeaderboard(limit = 3) {
      return [...this.scores.values()]
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    }

    getSnapshot() {
      return {
        timeRemaining: Math.ceil(this.timeRemaining),
        fever: this.fever,
        paused: this.paused,
        roundOver: this.roundOver,
        nextRoundCountdown: Math.max(0, Math.ceil(this.nextRoundTimer)),
        noise: Math.round(this.noise),
        chuBayAngry: this.chuBay.active && this.vipBuyoutTimer <= 0,
        vipBuyout: this.vipBuyoutTimer > 0,
        playersCount: this.kids.length,
        mangoesCount: this.treeMangoes.length + this.groundMangoes.length,
        top3: this.getLeaderboard(3)
      };
    }

    render() {
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      if (this.shakeMag > 0.2) {
        ctx.translate((Math.random() - 0.5) * this.shakeMag, (Math.random() - 0.5) * this.shakeMag);
      }

      this.renderer.drawScene(ctx, this);
      ctx.restore();
    }
  }

  LiveArena.GardenWorld = GardenWorld;
})(window);
