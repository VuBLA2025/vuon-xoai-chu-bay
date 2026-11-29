(function (global) {
  'use strict';

  const LiveArena = (global.LiveArena = global.LiveArena || {});

  class VFXManager {
    constructor() {
      this.particles = [];
      this.leaves = [];
      this.shockwaves = [];
      this.slippers = [];
      this.popTexts = [];
      this.fireflies = [];
      this.glowCache = new Map();
      this._initFireflies();
    }

    _initFireflies() {
      this.fireflies = [];
      for (let i = 0; i < 24; i++) {
        this.fireflies.push({
          x: 30 + Math.random() * 480,
          y: 230 + Math.random() * 540,
          phase: Math.random() * Math.PI * 2,
          speed: 14 + Math.random() * 18,
          angle: Math.random() * Math.PI * 2,
          size: 1.8 + Math.random() * 2.2
        });
      }
    }

    reset() {
      this.particles.length = 0;
      this.leaves.length = 0;
      this.shockwaves.length = 0;
      this.slippers.length = 0;
      this.popTexts.length = 0;
    }

    _getGlowStamp(color) {
      if (this.glowCache.has(color)) return this.glowCache.get(color);
      const size = 64;
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const g = c.getContext('2d');
      const half = size / 2;
      const grad = g.createRadialGradient(half, half, 1, half, half, half);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      this.glowCache.set(color, c);
      return c;
    }

    spawnBurst(x, y, color, count = 12, speed = 150, size = 5) {
      for (let i = 0; i < count; i++) {
        if (this.particles.length >= 520) this.particles.shift();
        const a = Math.random() * Math.PI * 2;
        const mag = (0.3 + Math.random() * 0.75) * speed;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * mag,
          vy: Math.sin(a) * mag - 25,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.4,
          size: size * (0.7 + Math.random() * 0.7),
          color,
          gravity: 120,
          additive: true
        });
      }
    }

    spawnDust(x, y, count = 3) {
      for (let i = 0; i < count; i++) {
        if (this.particles.length >= 520) this.particles.shift();
        this.particles.push({
          x: x + (Math.random() - 0.5) * 12,
          y: y + (Math.random() - 0.5) * 4,
          vx: (Math.random() - 0.5) * 35,
          vy: -12 - Math.random() * 20,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.25,
          size: 4 + Math.random() * 4,
          color: 'rgba(235, 213, 179, 0.55)',
          gravity: -10,
          additive: false
        });
      }
    }

    spawnLeaves(x, y, count = 6) {
      for (let i = 0; i < count; i++) {
        if (this.leaves.length >= 70) this.leaves.shift();
        this.leaves.push({
          x: x + (Math.random() - 0.5) * 60,
          y: y + (Math.random() - 0.5) * 40,
          vx: (Math.random() - 0.5) * 85,
          vy: -20 + Math.random() * 35,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 8,
          life: 0,
          maxLife: 1.2 + Math.random() * 0.8,
          color: Math.random() < 0.75 ? '#4ade80' : '#facc15'
        });
      }
    }

    spawnShockwave(x, y, color, maxRadius = 90, duration = 0.42) {
      this.shockwaves.push({ x, y, color, maxRadius, life: 0, duration });
    }

    spawnFirework(x, y, color) {
      this.spawnBurst(x, y, color, 28, 220, 6.5);
      this.spawnShockwave(x, y, color, 95, 0.48);
    }

    spawnPopText(x, y, text, color = '#fef08a', scale = 1) {
      if (this.popTexts.length >= 45) this.popTexts.shift();
      this.popTexts.push({
        x,
        y,
        vy: -42,
        text,
        color,
        scale,
        life: 0,
        maxLife: 0.95
      });
    }

    spawnSlipper({ startX, startY, targetX, targetY, gold = false, onHit }) {
      const dx = targetX - startX;
      const dy = targetY - startY;
      const dist = Math.hypot(dx, dy) || 1;
      const duration = Math.max(0.24, Math.min(0.55, dist / 680));
      this.slippers.push({
        x: startX,
        y: startY,
        startX,
        startY,
        targetX,
        targetY,
        progress: 0,
        duration,
        rot: 0,
        gold,
        trail: [],
        onHit
      });
    }

    update(dt, timeElapsed) {
      // Fireflies
      for (const f of this.fireflies) {
        f.angle += (Math.random() - 0.5) * dt * 2.2;
        f.x += Math.cos(f.angle) * f.speed * dt;
        f.y += Math.sin(f.angle) * f.speed * dt;
        if (f.x < 16) f.x = 524;
        if (f.x > 524) f.x = 16;
        if (f.y < 210) f.y = 780;
        if (f.y > 790) f.y = 220;
        f.alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(timeElapsed * 2.8 + f.phase));
      }

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vx *= Math.pow(0.35, dt);
        p.vy = p.vy * Math.pow(0.35, dt) + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      // Leaves
      for (let i = this.leaves.length - 1; i >= 0; i--) {
        const l = this.leaves[i];
        l.life += dt;
        if (l.life >= l.maxLife) {
          this.leaves.splice(i, 1);
          continue;
        }
        l.vx += Math.sin(l.life * 8) * 40 * dt;
        l.vy += 58 * dt;
        l.x += l.vx * dt;
        l.y += l.vy * dt;
        l.rot += l.rotSpeed * dt;
      }

      // Shockwaves
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const s = this.shockwaves[i];
        s.life += dt;
        if (s.life >= s.duration) this.shockwaves.splice(i, 1);
      }

      // Flying slippers
      for (let i = this.slippers.length - 1; i >= 0; i--) {
        const s = this.slippers[i];
        s.progress += dt / s.duration;
        const t = Math.min(1, s.progress);
        const arc = Math.sin(t * Math.PI) * 52;
        s.x = s.startX + (s.targetX - s.startX) * t;
        s.y = s.startY + (s.targetY - s.startY) * t - arc;
        s.rot += dt * 19;
        s.trail.push({ x: s.x, y: s.y });
        if (s.trail.length > 7) s.trail.shift();

        if (s.progress >= 1) {
          s.onHit?.(s.targetX, s.targetY);
          this.slippers.splice(i, 1);
        }
      }

      // Comic Pop Texts
      for (let i = this.popTexts.length - 1; i >= 0; i--) {
        const txt = this.popTexts[i];
        txt.life += dt;
        if (txt.life >= txt.maxLife) {
          this.popTexts.splice(i, 1);
          continue;
        }
        txt.y += txt.vy * dt;
        txt.vy *= Math.pow(0.25, dt);
      }
    }

    drawFireflies(ctx, duskFactor) {
      const baseOpacity = 0.25 + duskFactor * 0.75;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const stamp = this._getGlowStamp('#fde047');
      for (const f of this.fireflies) {
        const r = f.size * 3.5;
        ctx.globalAlpha = f.alpha * baseOpacity;
        ctx.drawImage(stamp, f.x - r, f.y - r, r * 2, r * 2);
      }
      ctx.restore();
    }

    draw(ctx) {
      // Leaves
      for (const l of this.leaves) {
        const alpha = Math.max(0, 1 - l.life / l.maxLife);
        ctx.save();
        ctx.translate(l.x, l.y);
        ctx.rotate(l.rot);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = l.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Shockwaves
      for (const s of this.shockwaves) {
        const t = s.life / s.duration;
        const ease = 1 - Math.pow(1 - t, 3);
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = Math.max(1.5, (1 - t) * 5);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.maxRadius * ease, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Particles (dust & glow sparks)
      for (const p of this.particles) {
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (p.additive) {
          ctx.globalCompositeOperation = 'lighter';
          const stamp = this._getGlowStamp(p.color);
          const r = p.size * (0.4 + 0.6 * alpha) * 2.2;
          ctx.drawImage(stamp, p.x - r, p.y - r, r * 2, r * 2);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.6 + 0.6 * (1 - alpha)), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Flying Honeycomb Slippers (Dep To Ong)
      for (const s of this.slippers) {
        if (s.trail.length > 1) {
          ctx.save();
          ctx.strokeStyle = s.gold ? 'rgba(250, 204, 21, 0.65)' : 'rgba(255, 255, 255, 0.5)';
          ctx.lineWidth = s.gold ? 8 : 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(s.trail[0].x, s.trail[0].y);
          for (let i = 1; i < s.trail.length; i++) {
            ctx.lineTo(s.trail[i].x, s.trail[i].y);
          }
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        const sc = s.gold ? 1.55 : 1;
        ctx.scale(sc, sc);
        // Slipper sole
        ctx.fillStyle = s.gold ? '#facc15' : '#f8fafc';
        ctx.strokeStyle = s.gold ? '#92400e' : '#334155';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-6, -11, 12, 22, 6);
        ctx.fill();
        ctx.stroke();
        // Strap
        ctx.fillStyle = s.gold ? '#fef08a' : '#38bdf8';
        ctx.beginPath();
        ctx.roundRect(-6, -5, 12, 7, 3);
        ctx.fill();
        // Honeycomb dots
        ctx.fillStyle = s.gold ? '#b45309' : '#94a3b8';
        ctx.beginPath();
        ctx.arc(-2, -1.5, 1.1, 0, Math.PI * 2);
        ctx.arc(2, -1.5, 1.1, 0, Math.PI * 2);
        ctx.arc(0, 1, 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Pop Texts
      if (this.popTexts.length > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const txt of this.popTexts) {
          const t = txt.life / txt.maxLife;
          const popScale = t < 0.16 ? 0.6 + (t / 0.16) * 0.55 : 1.05;
          ctx.globalAlpha = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
          const fontSize = Math.round(14 * txt.scale * popScale);
          ctx.font = `900 ${fontSize}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
          ctx.lineWidth = 4;
          ctx.strokeStyle = 'rgba(18, 10, 28, 0.92)';
          ctx.strokeText(txt.text, txt.x, txt.y);
          ctx.fillStyle = txt.color;
          ctx.fillText(txt.text, txt.x, txt.y);
        }
        ctx.restore();
      }
    }
  }

  LiveArena.VFX = new VFXManager();
})(window);
