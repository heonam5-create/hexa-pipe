/* UI drawing helpers, pipe renderer and visual effects (particles, floating text, flying coins) */
(function () {
  'use strict';
  const HP = window.HP;
  const ui = (HP.ui = {});
  const FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
  ui.FONT = FONT;

  ui.rr = function (ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  ui.panel = function (ctx, x, y, w, h, r, fill, stroke, lw) {
    ui.rr(ctx, x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = lw || 1.5; ctx.strokeStyle = stroke; ctx.stroke(); }
  };
  ui.glassPanel = function (ctx, r, title) {
    ctx.save();
    const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    g.addColorStop(0, 'rgba(22,44,80,0.78)');
    g.addColorStop(1, 'rgba(10,22,44,0.78)');
    ui.panel(ctx, r.x, r.y, r.w, r.h, 14, g, 'rgba(90,210,255,0.35)', 1.5);
    if (title) ui.text(ctx, title, r.x + 12, r.y + 15, 13, 'rgba(140,225,255,0.85)', 'left', true);
    ctx.restore();
  };
  ui.text = function (ctx, str, x, y, size, color, align, bold, maxW) {
    str = HP.tr(str);
    ctx.save();
    ctx.font = (bold ? '800 ' : '600 ') + Math.round(size) + 'px ' + FONT;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    if (bold) {
      ctx.lineWidth = Math.max(2, size * 0.16);
      ctx.strokeStyle = 'rgba(0,10,25,0.75)';
      ctx.lineJoin = 'round';
      maxW ? ctx.strokeText(str, x, y, maxW) : ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = color || '#fff';
    maxW ? ctx.fillText(str, x, y, maxW) : ctx.fillText(str, x, y);
    ctx.restore();
  };
  ui.button = function (ctx, r, label, o) {
    o = o || {};
    const col = o.color || '#1fa2ff';
    ctx.save();
    const pressed = o.pressed ? 2 : 0;
    ctx.globalAlpha = o.disabled ? 0.45 : 1;
    ui.panel(ctx, r.x, r.y + 4, r.w, r.h - 2, o.radius || 14, 'rgba(0,0,0,0.35)');
    const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    g.addColorStop(0, o.light || shade(col, 0.35));
    g.addColorStop(1, col);
    ui.panel(ctx, r.x, r.y + pressed, r.w, r.h - 4, o.radius || 14, g, o.active ? '#fff' : 'rgba(255,255,255,0.35)', o.active ? 3 : 1.5);
    if (o.icon) {
      const s = r.h * 0.5;
      HP.ui.sprite(ctx, o.icon, r.x + r.h * 0.5, r.y + r.h / 2 - 2, s);
      ui.text(ctx, label, r.x + r.h * 0.9 + (r.w - r.h * 0.9) / 2, r.y + r.h / 2 - 2, o.size || r.h * 0.36, '#fff', 'center', true, r.w - r.h);
    } else {
      ui.text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 - 2 - (o.sub ? (o.size || r.h * 0.36) * 0.42 : 0), o.size || r.h * 0.36, '#fff', 'center', true, r.w - 8);
    }
    if (o.sub) ui.text(ctx, o.sub, r.x + r.w / 2, r.y + r.h / 2 + (o.size || r.h * 0.36) * 0.5, (o.size || r.h * 0.36) * 0.62, o.subColor || '#ffe680', 'center', true, r.w - 8);
    ctx.restore();
  };
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.round(r + (255 - r) * amt); g = Math.round(g + (255 - g) * amt); b = Math.round(b + (255 - b) * amt);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  ui.shade = shade;
  ui.sprite = function (ctx, name, cx, cy, size, rotQ, alpha) {
    const im = HP.img[name];
    if (!im || !im.width) return;
    ctx.save();
    if (alpha != null) ctx.globalAlpha *= alpha;
    ctx.translate(cx, cy);
    if (rotQ) ctx.rotate((rotQ * Math.PI) / 2);
    const k = size / Math.max(im.width, im.height);
    ctx.drawImage(im, (-im.width * k) / 2, (-im.height * k) / 2, im.width * k, im.height * k);
    ctx.restore();
  };

  // tinted copy of a sprite (Safari has no ctx.filter, so tint with source-atop once and cache)
  ui.tinted = function (name, color, key) {
    if (HP.img[key]) return key;
    const im = HP.img[name];
    if (!im || !im.width) return name;
    const c = document.createElement('canvas');
    c.width = im.width; c.height = im.height;
    const x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    x.globalCompositeOperation = 'source-atop';
    x.fillStyle = color;
    x.fillRect(0, 0, c.width, c.height);
    HP.img[key] = c;
    return key;
  };

  // ---------------- Pipe renderer ----------------
  // o: {mask (golden openings), water (0..1), entry, axes:{v,h} for bridge, cap, alpha, ghost}
  ui.drawPipe = function (ctx, type, rot, cx, cy, size, o) {
    o = o || {};
    const def = HP.CATALOG[type];
    ctx.save();
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    if (type === 'cap') {
      drawCapIcon(ctx, cx, cy, size);
      ctx.restore();
      return;
    }
    if (type === 'golden') {
      const mask = o.mask == null ? 15 : o.mask;
      // golden glow
      const gl = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.6);
      gl.addColorStop(0, 'rgba(255,210,80,0.45)');
      gl.addColorStop(1, 'rgba(255,210,80,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
      for (let d = 0; d < 4; d++) {
        if (!(mask & (1 << d))) {
          if (o.mask == null) ui.sprite(ctx, 'pipe_stub_gold', cx, cy, size, d, 0.35);
          continue;
        }
        ui.sprite(ctx, 'pipe_stub_gold', cx, cy, size, d);
      }
      if (o.water > 0) clipWater(ctx, cx, cy, size, o.entry, o.water, () => {
        for (let d = 0; d < 4; d++) if (mask & (1 << d)) ui.sprite(ctx, 'pipe_stub_full', cx, cy, size, d);
      });
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.25, 0, Math.PI * 2);
      const hg = ctx.createRadialGradient(cx - size * 0.08, cy - size * 0.08, 2, cx, cy, size * 0.25);
      hg.addColorStop(0, '#fff6c8'); hg.addColorStop(0.5, '#ffcf3a'); hg.addColorStop(1, '#a86b00');
      ctx.fillStyle = o.water > 0.3 ? '#4fd0ff' : hg;
      ctx.fill();
      ctx.lineWidth = size * 0.035; ctx.strokeStyle = '#6b4300'; ctx.stroke();
      ui.sprite(ctx, 'p_gold_star', cx, cy, size * 0.26, 0, o.water > 0.3 ? 0.4 : 0.9);
    } else if (type === 'bridge') {
      const ax = o.axes || {};
      ui.sprite(ctx, 'pipe_straight_empty', cx, cy, size, 1);
      if (ax.h) clipWater(ctx, cx, cy, size, ax.hEntry, ax.h, () => ui.sprite(ctx, 'pipe_straight_full', cx, cy, size, 1));
      // over-pass: slightly lifted vertical pipe with shadow
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = size * 0.08;
      ui.sprite(ctx, 'pipe_straight_empty', cx, cy, size * 0.96, 0);
      ctx.restore();
      if (ax.v) clipWater(ctx, cx, cy, size * 0.96, ax.vEntry, ax.v, () => ui.sprite(ctx, 'pipe_straight_full', cx, cy, size * 0.96, 0));
      // purple bands = special
      ctx.fillStyle = 'rgba(180,120,255,0.55)';
      ctx.fillRect(cx - size * 0.26, cy - size * 0.03, size * 0.52, size * 0.06);
    } else {
      const q = def.spriteRot + rot;
      ui.sprite(ctx, 'pipe_' + def.sprite + '_' + (o.gold ? 'gold' : 'empty'), cx, cy, size, q);
      if (o.water > 0) clipWater(ctx, cx, cy, size, o.entry, o.water, () => ui.sprite(ctx, 'pipe_' + def.sprite + '_full', cx, cy, size, q));
    }
    if (o.cap) for (let d = 0; d < 4; d++) if (o.cap & (1 << d)) drawCapAt(ctx, cx, cy, size, d);
    ctx.restore();
  };
  function clipWater(ctx, cx, cy, size, entry, p, fn) {
    ctx.save();
    ctx.beginPath();
    const h = size / 2;
    if (p >= 1 || entry == null || entry < 0) {
      if (p >= 1 || entry == null) ctx.rect(cx - h, cy - h, size, size);
      else ctx.arc(cx, cy, size * 0.72 * p, 0, Math.PI * 2);
    } else {
      const L = size * p * 1.02;
      if (entry === 0) ctx.rect(cx - h, cy - h, size, L);
      else if (entry === 2) ctx.rect(cx - h, cy + h - L, size, L);
      else if (entry === 3) ctx.rect(cx - h, cy - h, L, size);
      else ctx.rect(cx + h - L, cy - h, L, size);
    }
    ctx.clip();
    fn();
    ctx.restore();
  }
  function drawCapAt(ctx, cx, cy, size, d) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((d * Math.PI) / 2);
    const w = size * 0.56, h = size * 0.14;
    ui.rr(ctx, -w / 2, -size / 2 + size * 0.02, w, h, h * 0.4);
    const g = ctx.createLinearGradient(0, -size / 2, 0, -size / 2 + h);
    g.addColorStop(0, '#ff8a3d'); g.addColorStop(1, '#a8410b');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = size * 0.02; ctx.strokeStyle = '#3d1500'; ctx.stroke();
    ctx.restore();
  }
  function drawCapIcon(ctx, cx, cy, size) {
    const r = size * 0.3;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 2, cx, cy, r);
    g.addColorStop(0, '#ffc08a'); g.addColorStop(0.6, '#ff7a1a'); g.addColorStop(1, '#8f3300');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = size * 0.04; ctx.strokeStyle = '#3d1500'; ctx.stroke();
    ctx.fillStyle = '#3d1500';
    ctx.fillRect(cx - r * 0.6, cy - r * 0.12, r * 1.2, r * 0.24);
  }
  // connection direction dots for previews
  ui.drawDirs = function (ctx, mask, cx, cy, size, color) {
    for (let d = 0; d < 4; d++) {
      if (!(mask & (1 << d))) continue;
      const x = cx + HP.DIRS[d][0] * size * 0.5, y = cy + HP.DIRS[d][1] * size * 0.5;
      ctx.beginPath(); ctx.arc(x, y, size * 0.07, 0, Math.PI * 2);
      ctx.fillStyle = color || '#5ff2ff'; ctx.fill();
    }
  };

  // ---------------- FX ----------------
  const fx = (HP.fx = { parts: [], texts: [], coins: [], shake: 0, flashes: [] });
  fx.clear = function () { fx.parts.length = 0; fx.texts.length = 0; fx.coins.length = 0; fx.flashes.length = 0; };
  fx.burst = function (x, y, img, n, o) {
    o = o || {};
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (o.speed || 220) * (0.4 + Math.random() * 0.8);
      fx.parts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0),
        g: o.gravity == null ? 400 : o.gravity, life: (o.life || 0.7) * (0.6 + Math.random() * 0.6), t: 0,
        size: (o.size || 22) * (0.6 + Math.random() * 0.8), rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8,
        img, tint: o.tint || null, add: o.add !== false,
      });
    }
  };
  fx.text = function (x, y, str, color, size, life) {
    fx.texts.push({ x, y, str, color: color || '#ffe066', size: size || 26, t: 0, life: life || 1.1 });
  };
  fx.coinsTo = function (x, y, n, tx, ty, onEach) {
    n = Math.min(n, 12);
    for (let i = 0; i < n; i++) {
      fx.coins.push({
        x, y, sx: x, sy: y, tx, ty, t: -i * 0.04,
        vx: (Math.random() - 0.5) * 260, vy: -160 - Math.random() * 200, dur: 0.75 + Math.random() * 0.25, cb: onEach,
      });
    }
  };
  fx.flash = function (r, color, life) {
    fx.flashes.push({ r, color, t: 0, life: life || 0.4 });
  };
  fx.update = function (dt) {
    fx.shake = Math.max(0, fx.shake - dt * 30);
    for (let i = fx.parts.length - 1; i >= 0; i--) {
      const p = fx.parts[i];
      p.t += dt;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.t >= p.life) fx.parts.splice(i, 1);
    }
    for (let i = fx.texts.length - 1; i >= 0; i--) {
      const t = fx.texts[i];
      t.t += dt;
      if (t.t >= t.life) fx.texts.splice(i, 1);
    }
    for (let i = fx.coins.length - 1; i >= 0; i--) {
      const c = fx.coins[i];
      c.t += dt;
      if (c.t < 0) continue;
      const k = c.t / c.dur;
      if (k < 0.35) {
        c.vy += 900 * dt; c.x += c.vx * dt; c.y += c.vy * dt;
        c.mx = c.x; c.my = c.y;
      } else {
        const e = HP.util.easeOutCubic((k - 0.35) / 0.65);
        c.x = HP.util.lerp(c.mx, c.tx, e); c.y = HP.util.lerp(c.my, c.ty, e);
      }
      if (k >= 1) {
        fx.coins.splice(i, 1);
        c.cb && c.cb();
      }
    }
    for (let i = fx.flashes.length - 1; i >= 0; i--) {
      fx.flashes[i].t += dt;
      if (fx.flashes[i].t > fx.flashes[i].life) fx.flashes.splice(i, 1);
    }
  };
  fx.draw = function (ctx) {
    for (const f of fx.flashes) {
      ctx.save();
      ctx.globalAlpha = 1 - f.t / f.life;
      ctx.fillStyle = f.color;
      ui.rr(ctx, f.r.x, f.r.y, f.r.w, f.r.h, 12);
      ctx.fill();
      ctx.restore();
    }
    for (const p of fx.parts) {
      const im = HP.img[p.img];
      if (!im || !im.width) continue;
      ctx.save();
      const k = 1 - p.t / p.life;
      ctx.globalAlpha = Math.min(1, k * 1.5);
      if (p.add) ctx.globalCompositeOperation = 'lighter';
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      const s = p.size * (0.5 + k * 0.5);
      ctx.drawImage(im, -s / 2, -s / 2, s, s);
      ctx.restore();
    }
    for (const c of fx.coins) {
      if (c.t < 0) continue;
      ui.sprite(ctx, 'coin', c.x, c.y, 30, 0);
    }
    for (const t of fx.texts) {
      const k = t.t / t.life;
      ctx.save();
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      const sc = k < 0.15 ? HP.util.easeOutBack(k / 0.15) : 1;
      ui.text(ctx, t.str, t.x, t.y - k * 50, t.size * sc, t.color, 'center', true);
      ctx.restore();
    }
  };
})();
