(function (global) {
  'use strict';

  const LiveArena = (global.LiveArena = global.LiveArena || {});

  const TREE_POS = { x: 270, y: 455 };
  const FENCE_Y = 785;
  const HOUSE_Y = 165;

  function lerpColor(a, b, t) {
    const ar = (a >> 16) & 255;
    const ag = (a >> 8) & 255;
    const ab = a & 255;
    const br = (b >> 16) & 255;
    const bg = (b >> 8) & 255;
    const bb = b & 255;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bl = Math.round(ab + (bb - ab) * t);
    return `rgb(${r}, ${g}, ${bl})`;
  }

  class GardenRenderer {
    constructor() {
      this.canopyBlobs = [
        { dx: -68, dy: -82, r: 58, c1: '#15803d', c2: '#22c55e' },
        { dx: 66, dy: -78, r: 56, c1: '#166534', c2: '#4ade80' },
        { dx: -95, dy: -32, r: 52, c1: '#14532d', c2: '#22c55e' },
        { dx: 95, dy: -28, r: 50, c1: '#15803d', c2: '#4ade80' },
        { dx: 0, dy: -115, r: 64, c1: '#16a34a', c2: '#86efac' },
        { dx: 0, dy: -56, r: 68, c1: '#15803d', c2: '#4ade80' }
      ];
      this.canopyCanvas = this._buildCanopyCache();
    }

    _buildCanopyCache() {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 240;
      const g = c.getContext('2d');
      g.translate(160, 190);
      for (const b of this.canopyBlobs) {
        const grad = g.createRadialGradient(b.dx - 12, b.dy - 14, 8, b.dx, b.dy, b.r);
        grad.addColorStop(0, b.c2);
        grad.addColorStop(1, b.c1);
        g.fillStyle = grad;
        g.beginPath();
        g.arc(b.dx, b.dy, b.r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(20, 83, 45, 0.75)';
        g.lineWidth = 2;
        g.stroke();
      }
      return c;
    }

    drawScene(ctx, world) {
      const dusk = Math.min(1, world.elapsed / Math.max(60, world.roundDuration * 0.85));

      this._drawSkyAndGarden(ctx, world, dusk);
      this._drawHouseAndDoghouse(ctx, world, dusk);
      this._drawBambooFence(ctx, world);
      this._drawGroundMangoes(ctx, world.groundMangoes, world.elapsed);
      this._drawBananas(ctx, world.bananas || []);

      // Sort characters by Y depth for natural 2.5D overlap
      const actors = [];
      for (const k of world.kids) actors.push({ type: 'kid', y: k.y, obj: k });
      for (const d of world.dogs) actors.push({ type: 'dog', y: d.y, obj: d });
      if (world.chuBay.active || world.vipBuyoutTimer > 0) {
        actors.push({ type: 'chubay', y: world.chuBay.y, obj: world.chuBay });
      }
      actors.sort((a, b) => a.y - b.y);

      // Draw tree trunk behind actors in front of it, and canopy over top
      this._drawTreeTrunk(ctx, world);

      for (const act of actors) {
        if (act.type === 'kid') this._drawKid(ctx, act.obj, world);
        else if (act.type === 'dog') this._drawDog(ctx, act.obj, world);
        else this._drawChuBay(ctx, act.obj, world);
      }

      this._drawTreeCanopyAndMangoes(ctx, world);

      // Speech bubbles always crisp on top of canopy
      for (const k of world.kids) {
        if (k.bubbleTimer > 0 && k.bubbleText) {
          this._drawSpeechBubble(ctx, k.x, k.y - (k.vipTier >= 3 ? 52 : 44), k.bubbleText);
        }
      }
      if (world.chuBay.bubbleTimer > 0 && world.chuBay.bubbleText) {
        this._drawSpeechBubble(ctx, world.chuBay.x, world.chuBay.y - 54, world.chuBay.bubbleText, '#fee2e2', '#991b1b');
      }

      LiveArena.VFX.drawFireflies(ctx, dusk);
      LiveArena.VFX.draw(ctx);
    }

    _drawSkyAndGarden(ctx, world, dusk) {
      // Sky gradient (warm golden sunset -> violet twilight -> starry night)
      const topSky = dusk < 0.5
        ? lerpColor(0x3b1d5e, 0x1e1b4b, dusk * 2)
        : lerpColor(0x1e1b4b, 0x090d1f, (dusk - 0.5) * 2);
      const midSky = dusk < 0.5
        ? lerpColor(0xf97316, 0x9333ea, dusk * 2)
        : lerpColor(0x9333ea, 0x1e1b4b, (dusk - 0.5) * 2);

      const skyGrad = ctx.createLinearGradient(0, 0, 0, 275);
      skyGrad.addColorStop(0, topSky);
      skyGrad.addColorStop(0.65, midSky);
      skyGrad.addColorStop(1, '#fde047');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, 540, 275);

      // Stars fade in as dusk deepens
      if (dusk > 0.25) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.85, (dusk - 0.25) * 1.15);
        ctx.fillStyle = '#fffbeb';
        for (let i = 0; i < 36; i++) {
          const sx = ((i * 97) % 520) + 10;
          const sy = ((i * 53) % 150) + 18;
          const twinkle = 0.8 + 0.5 * Math.sin(world.elapsed * 3 + i);
          ctx.beginPath();
          ctx.arc(sx, sy, twinkle, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Setting sun / rising moon disc
      const sunY = 178 + dusk * 58;
      ctx.save();
      const sunGlow = ctx.createRadialGradient(435, sunY, 8, 435, sunY, 72);
      sunGlow.addColorStop(0, '#fef08a');
      sunGlow.addColorStop(0.45, dusk > 0.65 ? 'rgba(254, 240, 138, 0.28)' : 'rgba(251, 146, 60, 0.45)');
      sunGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(435, sunY, 72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(435, sunY, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Lush grassy garden terrain
      const grassGrad = ctx.createLinearGradient(0, 215, 0, 960);
      grassGrad.addColorStop(0, lerpColor(0x2f6b2f, 0x163826, dusk));
      grassGrad.addColorStop(0.45, lerpColor(0x3a8236, 0x1c452d, dusk));
      grassGrad.addColorStop(0.78, lerpColor(0x2d6a32, 0x153524, dusk));
      grassGrad.addColorStop(1, '#10251c');
      ctx.fillStyle = grassGrad;
      ctx.fillRect(0, 215, 540, 745);

      // Soft dirt yard near house & cobblestone path
      ctx.fillStyle = 'rgba(180, 132, 82, 0.34)';
      ctx.beginPath();
      ctx.ellipse(270, 245, 195, 42, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stepping stones path from fence to mango tree
      ctx.fillStyle = 'rgba(226, 202, 165, 0.25)';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.ellipse(268 + Math.sin(i * 1.4) * 26, 560 + i * 38, 18, 9, 0.1 * i, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft ambient tree shadow on grass
      ctx.fillStyle = 'rgba(6, 20, 12, 0.34)';
      ctx.beginPath();
      ctx.ellipse(TREE_POS.x, TREE_POS.y + 42, 125, 44, 0, 0, Math.PI * 2);
      ctx.fill();

      // Warm diagonal sunbeams during sunset
      if (dusk < 0.7) {
        ctx.save();
        ctx.globalAlpha = (1 - dusk / 0.7) * 0.11;
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(435, sunY);
        ctx.lineTo(90, 820);
        ctx.lineTo(240, 820);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    _drawHouseAndDoghouse(ctx, world, dusk) {
      ctx.save();
      // Neighbor fence/hedges at top
      ctx.fillStyle = '#14532d';
      ctx.fillRect(0, 204, 540, 18);

      // Chu Bay's Vietnamese country house (top center-left)
      const hx = 195;
      const hy = HOUSE_Y;

      // House walls
      ctx.fillStyle = '#f5d08a';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2;
      ctx.fillRect(hx - 62, hy - 14, 124, 62);
      ctx.strokeRect(hx - 62, hy - 14, 124, 62);

      // Doorway (glows inside when Chu Bay comes out!)
      ctx.fillStyle = world.chuBay.active ? '#fef08a' : '#5c2d16';
      ctx.fillRect(hx - 15, hy + 8, 30, 40);

      // Terracotta Roof
      ctx.fillStyle = '#c2410c';
      ctx.beginPath();
      ctx.moveTo(hx - 76, hy - 10);
      ctx.lineTo(hx, hy - 54);
      ctx.lineTo(hx + 76, hy - 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#7c2d12';
      ctx.stroke();

      // Roof ridge highlight
      ctx.strokeStyle = '#fdba74';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(hx - 72, hy - 12);
      ctx.lineTo(hx, hy - 52);
      ctx.lineTo(hx + 72, hy - 12);
      ctx.stroke();

      // Porch lantern
      const lanternGlow = 0.55 + 0.35 * Math.sin(world.elapsed * 4) + dusk * 0.3;
      ctx.fillStyle = `rgba(251, 191, 36, ${Math.min(1, lanternGlow)})`;
      ctx.beginPath();
      ctx.arc(hx + 34, hy + 10, 6, 0, Math.PI * 2);
      ctx.fill();

      // Signboard
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.roundRect(hx - 40, hy - 28, 80, 15, 4);
      ctx.fill();
      ctx.font = '800 8.5px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde68a';
      ctx.fillText('NHÀ CHÚ BẢY', hx, hy - 18);

      // Doghouse on the right
      const dx = 368;
      const dy = hy + 20;
      ctx.fillStyle = '#92400e';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 2;
      ctx.fillRect(dx - 24, dy - 8, 48, 36);
      ctx.strokeRect(dx - 24, dy - 8, 48, 36);
      // Doghouse roof
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(dx - 30, dy - 6);
      ctx.lineTo(dx, dy - 30);
      ctx.lineTo(dx + 30, dy - 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Arch entrance
      ctx.fillStyle = '#1c1917';
      ctx.beginPath();
      ctx.arc(dx, dy + 16, 11, Math.PI, 0);
      ctx.lineTo(dx + 11, dy + 28);
      ctx.lineTo(dx - 11, dy + 28);
      ctx.closePath();
      ctx.fill();

      // Sleeping dog eyes inside doghouse when calm
      if (world.dogs.length === 0) {
        ctx.fillStyle = world.noise > 55 ? '#ef4444' : '#fde047';
        ctx.beginPath();
        ctx.arc(dx - 4, dy + 17, 2, 0, Math.PI * 2);
        ctx.arc(dx + 4, dy + 17, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawBambooFence(ctx, world) {
      ctx.save();
      // Safe zone ground tint below fence
      ctx.fillStyle = 'rgba(251, 191, 36, 0.1)';
      ctx.fillRect(0, FENCE_Y, 540, 175);

      // Horizontal bamboo rails
      ctx.fillStyle = '#ca8a04';
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 1.5;
      ctx.fillRect(0, FENCE_Y - 14, 540, 6);
      ctx.strokeRect(0, FENCE_Y - 14, 540, 6);
      ctx.fillRect(0, FENCE_Y + 2, 540, 6);
      ctx.strokeRect(0, FENCE_Y + 2, 540, 6);

      // Vertical bamboo stakes
      for (let x = 18; x < 540; x += 28) {
        // Leave center gate opening
        if (x > 225 && x < 315) continue;
        ctx.fillStyle = '#eab308';
        ctx.beginPath();
        ctx.roundRect(x - 4, FENCE_Y - 26, 8, 42, 3);
        ctx.fill();
        ctx.stroke();
      }

      // Woven basket next to gate
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(270, FENCE_Y + 24, 16, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.stroke();
      // Mini mangoes inside basket
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(264, FENCE_Y + 22, 5, 0, Math.PI * 2);
      ctx.arc(273, FENCE_Y + 20, 5.5, 0, Math.PI * 2);
      ctx.arc(278, FENCE_Y + 23, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Safe zone label
      ctx.fillStyle = 'rgba(20, 14, 34, 0.85)';
      ctx.beginPath();
      ctx.roundRect(175, FENCE_Y - 12, 190, 20, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
      ctx.stroke();
      ctx.font = '800 10px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fef08a';
      ctx.fillText('🧺 KHU CẤT XOÀI AN TOÀN', 270, FENCE_Y - 2);
      ctx.restore();
    }

    _drawTreeTrunk(ctx, world) {
      ctx.save();
      ctx.translate(TREE_POS.x + world.treeShakeX * 0.35, TREE_POS.y + 42);
      ctx.rotate(world.treeShakeAngle * 0.45);

      // Trunk body
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-26, 4);
      ctx.quadraticCurveTo(-18, -34, -22, -88);
      ctx.lineTo(22, -88);
      ctx.quadraticCurveTo(18, -34, 28, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bark lines
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7, -8);
      ctx.quadraticCurveTo(-4, -40, -8, -72);
      ctx.moveTo(8, -14);
      ctx.quadraticCurveTo(5, -45, 9, -76);
      ctx.stroke();

      ctx.restore();
    }

    _drawTreeCanopyAndMangoes(ctx, world) {
      ctx.save();
      ctx.translate(TREE_POS.x + world.treeShakeX, TREE_POS.y);
      ctx.rotate(world.treeShakeAngle);

      // Cached canopy foliage layers
      ctx.drawImage(this.canopyCanvas, -160, -190);

      // Hanging mangoes on canopy
      for (const m of world.treeMangoes) {
        const sway = Math.sin(world.elapsed * 3 + m.phase) * 0.14;
        ctx.save();
        ctx.translate(m.dx, m.dy);
        ctx.rotate(sway);

        if (m.golden) {
          const glow = ctx.createRadialGradient(0, 6, 2, 0, 6, 24);
          glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
          glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 6, 24, 0, Math.PI * 2);
          ctx.fill();
        }

        // Stem
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(0, 0);
        ctx.stroke();

        // Mango shape
        ctx.fillStyle = m.golden ? '#fef08a' : (m.ripe ? '#fbbf24' : '#84cc16');
        ctx.strokeStyle = m.golden ? '#d97706' : '#713f12';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(0, 7, m.golden ? 8.5 : 6.5, m.golden ? 11 : 8.5, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Glossy highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        ctx.ellipse(-2, 4, 2, 3.5, 0.25, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      ctx.restore();
    }

    _drawGroundMangoes(ctx, groundMangoes, elapsed) {
      for (const m of groundMangoes) {
        ctx.save();
        ctx.translate(m.x, m.y);

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(0, 8, 7, 3, 0, 0, Math.PI * 2);
        ctx.fill();

        if (m.golden) {
          const pulse = 18 + Math.sin(elapsed * 7) * 4;
          const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, pulse);
          glow.addColorStop(0, 'rgba(254, 240, 138, 0.9)');
          glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, pulse, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.rotate(m.rot || 0.3);
        ctx.fillStyle = m.golden ? '#fef08a' : (m.ripe ? '#fbbf24' : '#a3e635');
        ctx.strokeStyle = m.golden ? '#b45309' : '#3f6212';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, m.golden ? 9 : 6.5, m.golden ? 11.5 : 8.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.ellipse(-2.5, -2.5, 2, 3.5, 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _drawBananas(ctx, bananas) {
      for (const b of bananas) {
        ctx.save();
        ctx.translate(b.x, b.y);
        // Subtle shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.beginPath();
        ctx.ellipse(0, 6, 9, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        // Curved banana peel legs
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-2, -6);
        ctx.quadraticCurveTo(-9, 0, -10, 5);
        ctx.quadraticCurveTo(-4, 2, 0, 1);
        ctx.quadraticCurveTo(4, 3, 10, 5);
        ctx.quadraticCurveTo(9, 0, 2, -6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Stem top
        ctx.fillStyle = '#713f12';
        ctx.fillRect(-1.5, -8, 3, 3);
        ctx.restore();
      }
    }

    _drawKid(ctx, k, world) {
      ctx.save();
      ctx.translate(k.x, k.y);
      if (k.giantTimer > 0) {
        ctx.scale(1.45, 1.45);
        ctx.save();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2.5;
        ctx.fillStyle = 'rgba(249, 115, 22, 0.2)';
        ctx.beginPath();
        ctx.arc(0, -6, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      const isMoving = Math.hypot(k.vx, k.vy) > 12;
      const swing = isMoving ? Math.sin(world.elapsed * 16 + k.id) : 0;

      // Target crosshair if Chó Mực locked onto this player!
      if (world.dogs.some((d) => d.targetId === k.id)) {
        ctx.save();
        ctx.rotate(world.elapsed * 3);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(0, 6, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Gold shield ring
      if (k.shieldTimer > 0) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.5;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
        ctx.beginPath();
        ctx.arc(0, -6, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 12, k.vipTier >= 3 ? 18 : 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stunned / Tripped pose tilt
      if (k.stunTimer > 0) {
        ctx.rotate(0.45 * Math.sin(k.id));
      }

      // VIP Tier 3: Glowing Electric Bike (Xe Dap Dien)
      if (k.vipTier >= 3) {
        this._drawMiniBike(ctx, world.elapsed);
        ctx.translate(0, -8);
      }

      // VIP Tier 2+: Flowing Hero Cape
      if (k.vipTier >= 2) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(-6, -12);
        ctx.lineTo(-17 - swing * 3, 4);
        ctx.lineTo(14 + swing * 2, 5);
        ctx.lineTo(6, -12);
        ctx.closePath();
        ctx.fill();
      }

      // Legs & little honeycomb slippers
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, 2);
      ctx.lineTo(-5 + swing * 4, 10);
      ctx.moveTo(4, 2);
      ctx.lineTo(5 - swing * 4, 10);
      ctx.stroke();

      // Carried mango sack behind back if carrying mangoes
      if (k.carrying > 0) {
        const sackR = Math.min(11, 5 + k.carrying * 1.4);
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(-8 * k.facing, -4, sackR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Shirt / Torso
      ctx.fillStyle = k.shirtColor;
      ctx.strokeStyle = '#1e1b4b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-8, -12, 16, 15, 5);
      ctx.fill();
      ctx.stroke();

      // Arms
      ctx.strokeStyle = '#fed7aa';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-8, -8);
      ctx.lineTo(-12, -2 - swing * 4);
      ctx.moveTo(8, -8);
      ctx.lineTo(12, -2 + swing * 4);
      ctx.stroke();

      // Head
      ctx.fillStyle = '#ffedd5';
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -20, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hair
      ctx.fillStyle = k.hairColor;
      ctx.beginPath();
      ctx.arc(0, -23, 10.5, Math.PI * 1.05, Math.PI * 1.95);
      ctx.fill();

      // Face expression
      this._drawKidFace(ctx, k);

      // VIP Tier 1+: Non La (Vietnamese Conical Hat) + Sunglasses
      if (k.vipTier >= 1) {
        // Sunglasses
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-7, -23, 6, 3.5);
        ctx.fillRect(1, -23, 6, 3.5);
        ctx.fillRect(-1, -22, 2, 1.5);

        // Non La conical hat
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-15, -26);
        ctx.lineTo(0, -39);
        ctx.lineTo(15, -26);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Dizzy orbiting stars when tripped
      if (k.stunTimer > 0) {
        for (let s = 0; s < 3; s++) {
          const a = world.elapsed * 7 + (s * Math.PI * 2) / 3;
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 12, -34 + Math.sin(a) * 4, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Nameplate pill
      const isTop1 = world.top1Id === k.id;
      const label = isTop1 ? `👑 ${k.name}` : k.name;
      ctx.font = '700 9.5px "Be Vietnam Pro", sans-serif';
      const w = Math.min(110, ctx.measureText(label).width + 10);
      const ny = k.vipTier >= 1 ? -48 : -37;
      ctx.fillStyle = isTop1 ? 'rgba(180, 83, 9, 0.92)' : 'rgba(15, 10, 28, 0.78)';
      ctx.beginPath();
      ctx.roundRect(-w / 2, ny, w, 14, 7);
      ctx.fill();
      if (isTop1) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isTop1 ? '#fef08a' : '#f8fafc';
      ctx.fillText(label, 0, ny + 7.5);

      ctx.restore();
    }

    _drawKidFace(ctx, k) {
      if (k.stunTimer > 0) {
        // Dizzy X eyes
        ctx.strokeStyle = '#1e1b4b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-5.5, -22); ctx.lineTo(-2.5, -19);
        ctx.moveTo(-2.5, -22); ctx.lineTo(-5.5, -19);
        ctx.moveTo(2.5, -22); ctx.lineTo(5.5, -19);
        ctx.moveTo(5.5, -22); ctx.lineTo(2.5, -19);
        ctx.stroke();
        return;
      }

      if (k.panicTimer > 0) {
        // O_O panic face + sweat drop
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(-4, -20.5, 2.7, 0, Math.PI * 2);
        ctx.arc(4, -20.5, 2.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(-4, -20.5, 1.2, 0, Math.PI * 2);
        ctx.arc(4, -20.5, 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, -15, 2.2, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        // Sweat drop
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(9, -24, 2.1, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      // Cheerful eyes + blush
      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath();
      ctx.arc(-3.8, -20.5, 1.6, 0, Math.PI * 2);
      ctx.arc(3.8, -20.5, 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
      ctx.beginPath();
      ctx.arc(-6.2, -17.5, 1.8, 0, Math.PI * 2);
      ctx.arc(6.2, -17.5, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#9a3412';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, -17.5, 2.6, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }

    _drawMiniBike(ctx, elapsed) {
      ctx.save();
      // Neon underglow
      ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.beginPath();
      ctx.ellipse(0, 10, 18, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      // Wheels
      for (const wx of [-11, 11]) {
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(wx, 7, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // Frame
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-11, 7);
      ctx.lineTo(0, 0);
      ctx.lineTo(11, 7);
      ctx.stroke();
      ctx.restore();
    }

    _drawDog(ctx, d, world) {
      ctx.save();
      ctx.translate(d.x, d.y);

      const bob = Math.abs(Math.sin(world.elapsed * 18 + d.id)) * 3;
      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.ellipse(0, 9, 13, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(d.facing, 1);
      ctx.translate(0, -bob);

      // Tail
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, -2);
      ctx.quadraticCurveTo(-17, -10 + Math.sin(world.elapsed * 22) * 4, -14, -14);
      ctx.stroke();

      // Black body
      ctx.fillStyle = '#18181b';
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Red collar
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(6, -6);
      ctx.lineTo(8, 5);
      ctx.stroke();

      // Head & ears
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.arc(10, -6, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(6, -12); ctx.lineTo(4, -19); ctx.lineTo(10, -13);
      ctx.moveTo(11, -12); ctx.lineTo(14, -19); ctx.lineTo(15, -11);
      ctx.fill();

      // Glowing red eyes
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(12.5, -7, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawChuBay(ctx, cb, world) {
      ctx.save();
      ctx.translate(cb.x, cb.y);

      const isFriendly = world.vipBuyoutTimer > 0;
      const swing = Math.sin(world.elapsed * 14);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(0, 16, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      ctx.strokeStyle = '#fed7aa';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-5, 4); ctx.lineTo(-6 + swing * 4, 14);
      ctx.moveTo(5, 4); ctx.lineTo(6 - swing * 4, 14);
      ctx.stroke();

      // White tank top + shorts
      ctx.fillStyle = '#334155';
      ctx.fillRect(-10, -2, 20, 8);
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-11, -18, 22, 18, 6);
      ctx.fill();
      ctx.stroke();

      // Head
      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      ctx.arc(0, -28, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mustache
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.ellipse(-3, -24, 3.8, 1.8, -0.2, 0, Math.PI * 2);
      ctx.ellipse(3, -24, 3.8, 1.8, 0.2, 0, Math.PI * 2);
      ctx.fill();

      if (!isFriendly) {
        // Angry eyebrows + Choi Long Ga (feather duster)
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-7, -33); ctx.lineTo(-2, -30);
        ctx.moveTo(7, -33); ctx.lineTo(2, -30);
        ctx.stroke();

        // Feather duster broom in hand
        ctx.save();
        ctx.translate(12 * cb.facing, -10);
        ctx.rotate(cb.broomSwing * 1.4 - 0.5);
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(18 * cb.facing, -16);
        ctx.stroke();
        // Colorful feathers
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(21 * cb.facing, -19, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(23 * cb.facing, -21, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Friendly smile
        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, -23, 4, 0.2, Math.PI - 0.2);
        ctx.stroke();
      }

      // Label
      ctx.font = '900 10px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isFriendly ? '#4ade80' : '#fca5a5';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 3;
      const tag = isFriendly ? '😊 CHÚ BẢY HIỀN LÀNH' : '💢 CHÚ BẢY';
      ctx.strokeText(tag, 0, -47);
      ctx.fillText(tag, 0, -47);

      ctx.restore();
    }

    _drawSpeechBubble(ctx, x, y, text, bg = '#ffffff', fg = '#0f172a') {
      ctx.save();
      ctx.font = '700 10px "Be Vietnam Pro", sans-serif';
      const clipped = text.length > 26 ? `${text.slice(0, 25)}…` : text;
      const tw = ctx.measureText(clipped).width;
      const w = Math.max(46, Math.min(168, tw + 14));
      const h = 20;
      const bx = Math.max(w / 2 + 8, Math.min(540 - w / 2 - 8, x));
      const by = Math.max(24, y);

      ctx.fillStyle = bg;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bx - w / 2, by - h, w, h, 9);
      ctx.fill();
      ctx.stroke();

      // Tail pointer
      ctx.beginPath();
      ctx.moveTo(bx - 4, by - 1);
      ctx.lineTo(bx, by + 5);
      ctx.lineTo(bx + 4, by - 1);
      ctx.closePath();
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = fg;
      ctx.fillText(clipped, bx, by - h / 2 + 0.5);
      ctx.restore();
    }
  }

  LiveArena.Renderer = GardenRenderer;
})(window);
