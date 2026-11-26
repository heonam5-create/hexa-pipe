/* Hexa puzzle module — the gold-earning mini puzzle.
   Place the NEXT colour onto the hex board; 3+ connected same colours pop for gold.
   Independent module: talks to the game only through callbacks (onPop/onOverflow/onPlace). */
(function () {
  'use strict';
  const HP = window.HP;

  HP.HEX_COLORS = [
    { name: 'blue', c: '#2aa7ff', d: '#0b5fa8', l: '#9fdcff', gem: 'gem_blue' },
    { name: 'red', c: '#ff4d5e', d: '#a81d2c', l: '#ffb3ba', gem: 'gem_red' },
    { name: 'green', c: '#46d16a', d: '#1d7d3a', l: '#b6f2c4', gem: 'gem_green' },
    { name: 'yellow', c: '#ffd23f', d: '#b38600', l: '#fff0b0', gem: 'gem_yellow' },
    { name: 'orange', c: '#ff9a3c', d: '#b35400', l: '#ffd1a3', gem: 'gem_orange' },
    { name: 'pink', c: '#ff6ad5', d: '#a8238a', l: '#ffc4ee', gem: 'gem_pink' },
  ];
  const WILD = -2;
  const AXIAL = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const SQ3 = Math.sqrt(3);
  const COMBO_WINDOW = 4.5;

  class HexaPuzzle {
    constructor(opts) {
      this.rng = opts.rng;
      this.nColors = opts.colors;
      this.level = opts.level || 1;
      this.priceMult = opts.priceMult || 1;
      this.onPop = opts.onPop || function () {};
      this.onOverflow = opts.onOverflow || function () {};
      this.onPlace = opts.onPlace || function () {};
      this.onMiss = opts.onMiss || function () {};
      this.missStreak = 0;
      this.MISS_LIMIT = 6;
      this.hints = opts.hints !== false;
      this.R = 3;
      this.cells = [];
      this.map = {};
      for (let q = -this.R; q <= this.R; q++)
        for (let r = -this.R; r <= this.R; r++) {
          if (Math.abs(q + r) > this.R) continue;
          const c = { q, r, color: -1, stone: false, placeT: 1, popT: -1, popColor: -1, hintOn: false };
          this.cells.push(c);
          this.map[q + ',' + r] = c;
        }
      const empties = this.rng.shuffle(this.cells.slice());
      for (let i = 0; i < (opts.stones || 0); i++) empties[i].stone = true;
      this.queue = [this.randColor(), this.randColor(), this.randColor()];
      if (opts.firstAssist) {
        // two same-colour blocks next to the centre + that colour as NEXT => first move always succeeds
        const c0 = this.rng.int(0, this.nColors - 1);
        [this.map['0,0'], this.map['1,0']].forEach((c) => { c.stone = false; c.color = c0; });
        this.map['-1,0'].stone = false;
        this.map['0,1'].stone = false;
        this.queue[0] = c0;
      }
      this.hold = null;
      this.holdUsed = false;
      this.time = 0;
      this.lastPop = -99;
      this.combo = 0;
      this.maxCombo = 0;
      this.pops = 0;
      this.placements = 0;
      this.lockout = 0;
      this.hover = null;
      this.paused = false;
      this.rect = { x: 0, y: 0, w: 100, h: 100 };
    }
    randColor() {
      if (this.level >= 5 && this.rng.chance(0.04)) return WILD;
      return this.rng.int(0, this.nColors - 1);
    }
    key(q, r) {
      return q + ',' + r;
    }
    neighbors(c) {
      const out = [];
      for (const [dq, dr] of AXIAL) {
        const n = this.map[this.key(c.q + dq, c.r + dr)];
        if (n) out.push(n);
      }
      return out;
    }
    group(start, color) {
      const seen = new Set([start]);
      const st = [start];
      while (st.length) {
        const c = st.pop();
        for (const n of this.neighbors(c)) if (!seen.has(n) && n.color === color && !n.stone) { seen.add(n); st.push(n); }
      }
      return Array.from(seen);
    }
    // size of the group that would form if `color` were placed on empty cell c
    previewSize(c, color) {
      if (color === WILD) return this.bestWild(c).size;
      const old = c.color;
      c.color = color;
      const n = this.group(c, color).length;
      c.color = old;
      return n;
    }
    bestWild(c) {
      let best = { color: this.rng.int(0, this.nColors - 1), size: 1 };
      const tried = new Set();
      for (const n of this.neighbors(c)) {
        if (n.color < 0 || n.stone || tried.has(n.color)) continue;
        tried.add(n.color);
        const old = c.color;
        c.color = n.color;
        const s = this.group(c, n.color).length;
        c.color = old;
        if (s > best.size) best = { color: n.color, size: s };
      }
      return best;
    }

    // ---------- layout & geometry ----------
    layout(rect) {
      this.rect = rect;
      const sideW = Math.min(150, rect.w * 0.28);
      this.boardRect = { x: rect.x, y: rect.y, w: rect.w - sideW, h: rect.h };
      this.sideRect = { x: rect.x + rect.w - sideW, y: rect.y, w: sideW, h: rect.h };
      const n = this.R * 2 + 1;
      const sizeW = this.boardRect.w / (SQ3 * n + 0.2);
      const sizeH = this.boardRect.h / (1.5 * (n - 1) + 2.1);
      this.size = Math.min(sizeW, sizeH);
      this.cx = this.boardRect.x + this.boardRect.w / 2;
      this.cy = this.boardRect.y + this.boardRect.h / 2;
      const s = this.sideRect;
      const bs = Math.min(s.w * 0.62, s.h * 0.2);
      this.queueRects = [
        { x: s.x + s.w / 2 - bs / 2, y: s.y + 26, w: bs, h: bs },
        { x: s.x + s.w / 2 - bs * 0.62, y: s.y + 34 + bs, w: bs * 0.55, h: bs * 0.55 },
        { x: s.x + s.w / 2 + bs * 0.07, y: s.y + 34 + bs, w: bs * 0.55, h: bs * 0.55 },
      ];
      this.holdRect = { x: s.x + s.w / 2 - bs / 2, y: s.y + 60 + bs * 1.6, w: bs, h: bs };
    }
    pixel(c) {
      return { x: this.cx + this.size * SQ3 * (c.q + c.r / 2), y: this.cy + this.size * 1.5 * c.r };
    }
    hit(x, y) {
      let best = null, bd = 1e9;
      for (const c of this.cells) {
        const p = this.pixel(c);
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      return bd <= (this.size * 0.95) ** 2 ? best : null;
    }

    // ---------- input ----------
    pointerMove(x, y) {
      this.hover = this.hit(x, y);
    }
    tap(x, y) {
      if (this.paused) return false;
      if (HP.util.inRect(x, y, this.holdRect)) {
        this.swapHold();
        return true;
      }
      const c = this.hit(x, y);
      if (!c) return HP.util.inRect(x, y, this.rect);
      if (this.lockout > 0) { HP.audio.play('error'); return true; }
      if (c.color >= 0 || c.stone) { HP.audio.play('error'); return true; }
      this.place(c);
      return true;
    }
    swapHold() {
      if (this.holdUsed || this.lockout > 0) { HP.audio.play('error'); return; }
      HP.audio.play('click');
      if (this.hold === null) {
        this.hold = this.queue.shift();
        this.queue.push(this.randColor());
      } else {
        const t = this.hold;
        this.hold = this.queue[0];
        this.queue[0] = t;
      }
      this.holdUsed = true;
    }
    place(c) {
      let color = this.queue.shift();
      this.queue.push(this.randColor());
      this.holdUsed = false;
      if (color === WILD) color = this.bestWild(c).color;
      c.color = color;
      c.placeT = 0;
      this.placements++;
      HP.audio.play('place');
      this.onPlace(c);
      const g = this.group(c, color);
      if (g.length >= 3) {
        this.missStreak = 0;
        this.pop(g, c);
      } else {
        // strategic penalty: too many non-scoring placements in a row creates a stone
        this.missStreak++;
        if (this.missStreak >= this.MISS_LIMIT) {
          this.missStreak = 0;
          this.combo = 0;
          if (this.spawnStone()) this.onMiss();
        }
      }
      if (!this.cells.some((q) => q.color < 0 && !q.stone)) this.overflow();
    }
    spawnStone() {
      const e = this.cells.filter((q) => q.color < 0 && !q.stone);
      if (e.length > 4) {
        const c = this.rng.pick(e);
        c.stone = true;
        c.placeT = 0;
        return true;
      }
      return false;
    }
    pop(g, origin) {
      const dt = this.time - this.lastPop;
      this.combo = dt <= COMBO_WINDOW ? this.combo + 1 : 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      const fast = dt <= 2.5;
      this.lastPop = this.time;
      this.pops++;
      const n = g.length;
      let gold = 4 + (n - 3) * 3;
      gold *= Math.min(2.5, 1 + 0.2 * (this.combo - 1));
      let fastBonus = fast ? 2 : 0;
      // break neighbouring stones
      const stones = new Set();
      for (const c of g) for (const nb of this.neighbors(c)) if (nb.stone) stones.add(nb);
      stones.forEach((s) => { s.stone = false; s.popT = 0; s.popColor = 'stone'; });
      const stoneBonus = stones.size * 2;
      const total = Math.round((gold + fastBonus + stoneBonus) * this.priceMult);
      const color = origin.color;
      let sx = 0, sy = 0;
      for (const c of g) {
        c.popT = 0;
        c.popColor = c.color;
        c.color = -1;
        const p = this.pixel(c);
        sx += p.x; sy += p.y;
      }
      HP.audio.play('pop', this.combo);
      HP.audio.vibrate(20);
      this.onPop({ gold: total, n, combo: this.combo, fast, stones: stones.size, x: sx / n, y: sy / n, color, cells: g.map((c) => this.pixel(c)) });
    }
    overflow() {
      this.lockout = 2.2;
      this.combo = 0;
      HP.audio.play('overflow');
      for (const c of this.cells) {
        if (c.color >= 0) { c.popT = 0; c.popColor = c.color; c.color = -1; }
      }
      this.onOverflow();
    }

    // ---------- update / draw ----------
    update(dt) {
      if (this.paused) return;
      this.time += dt;
      if (this.lockout > 0) this.lockout -= dt;
      for (const c of this.cells) {
        if (c.placeT < 1) c.placeT = Math.min(1, c.placeT + dt * 5);
        if (c.popT >= 0) { c.popT += dt * 2.6; if (c.popT >= 1) c.popT = -1; }
      }
      if (this.combo > 0 && this.time - this.lastPop > COMBO_WINDOW) this.combo = 0;
      // hint cells
      const cur = this.queue[0];
      const showHints = this.hints && this.level <= 12;
      for (const c of this.cells) c.hintOn = showHints && c.color < 0 && !c.stone && this.previewSize(c, cur) >= 3;
    }

    hexPath(ctx, x, y, s) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 180 * (60 * i - 30);
        const px = x + s * Math.cos(a), py = y + s * Math.sin(a);
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath();
    }
    drawHexTile(ctx, x, y, s, colorIdx, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha == null ? 1 : alpha;
      if (colorIdx === 'stone') {
        this.hexPath(ctx, x, y, s * 0.94);
        const g = ctx.createLinearGradient(x, y - s, x, y + s);
        g.addColorStop(0, '#8a93a6'); g.addColorStop(1, '#3c4252');
        ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = s * 0.08; ctx.strokeStyle = '#262a35'; ctx.stroke();
        const im = HP.img.gem_stone;
        if (im && im.width) ctx.drawImage(im, x - s * 0.45, y - s * 0.45, s * 0.9, s * 0.9);
        ctx.restore();
        return;
      }
      if (colorIdx === WILD) {
        this.hexPath(ctx, x, y, s * 0.94);
        const g = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
        HP.HEX_COLORS.forEach((hc, i) => g.addColorStop(i / 5, hc.c));
        ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = s * 0.08; ctx.strokeStyle = '#fff'; ctx.stroke();
        const im = HP.img.p_white_star;
        if (im && im.width) ctx.drawImage(im, x - s * 0.42, y - s * 0.42, s * 0.84, s * 0.84);
        ctx.restore();
        return;
      }
      const hc = HP.HEX_COLORS[colorIdx];
      this.hexPath(ctx, x, y, s * 0.94);
      const g = ctx.createRadialGradient(x - s * 0.3, y - s * 0.4, s * 0.1, x, y, s * 1.05);
      g.addColorStop(0, hc.l); g.addColorStop(0.45, hc.c); g.addColorStop(1, hc.d);
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = s * 0.07; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.stroke();
      // glossy top edge
      this.hexPath(ctx, x, y - s * 0.05, s * 0.78);
      ctx.lineWidth = s * 0.05; ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.stroke();
      const im = HP.img[hc.gem];
      if (im && im.width) ctx.drawImage(im, x - s * 0.42, y - s * 0.42, s * 0.84, s * 0.84);
      ctx.restore();
    }
    draw(ctx) {
      const s = this.size;
      // board backplate
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i, rr = s * (this.R * SQ3 + 1.2);
        i ? ctx.lineTo(this.cx + rr * Math.cos(a), this.cy + rr * Math.sin(a)) : ctx.moveTo(this.cx + rr * Math.cos(a), this.cy + rr * Math.sin(a));
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(10,25,50,0.55)';
      ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(60,200,255,0.25)'; ctx.stroke();
      ctx.restore();
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
      for (const c of this.cells) {
        const p = this.pixel(c);
        // empty socket
        ctx.save();
        this.hexPath(ctx, p.x, p.y, s * 0.92);
        ctx.fillStyle = c.hintOn ? `rgba(90,220,255,${0.12 + 0.12 * pulse})` : 'rgba(255,255,255,0.045)';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = this.hover === c && c.color < 0 && !c.stone ? 'rgba(120,240,255,0.9)' : 'rgba(80,190,255,0.22)';
        ctx.stroke();
        ctx.restore();
        if (c.stone) {
          const k = HP.util.easeOutBack(c.placeT);
          this.drawHexTile(ctx, p.x, p.y, s * k, 'stone');
        } else if (c.color >= 0) {
          const k = HP.util.easeOutBack(c.placeT);
          this.drawHexTile(ctx, p.x, p.y, s * k, c.color);
        } else if (this.hover === c && this.lockout <= 0) {
          this.drawHexTile(ctx, p.x, p.y, s * 0.9, this.queue[0], 0.35);
        }
        if (c.popT >= 0) {
          const t = c.popT;
          this.drawHexTile(ctx, p.x, p.y, s * (1 + t * 0.5), c.popColor, 1 - t);
          ctx.save();
          ctx.globalAlpha = (1 - t) * 0.8;
          ctx.globalCompositeOperation = 'lighter';
          this.hexPath(ctx, p.x, p.y, s * (0.9 + t * 0.8));
          ctx.lineWidth = 4 * (1 - t);
          ctx.strokeStyle = '#fff';
          ctx.stroke();
          ctx.restore();
        }
      }
      if (this.lockout > 0) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,40,60,0.18)';
        const r = this.boardRect;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        HP.ui.text(ctx, '과부하! 보드 초기화', this.cx, this.cy, 26, '#ff8090', 'center', true);
        ctx.restore();
      }
      this.drawSide(ctx);
    }
    drawSide(ctx) {
      const ui = HP.ui;
      const q = this.queueRects;
      ui.text(ctx, 'NEXT', q[0].x + q[0].w / 2, q[0].y - 10, 15, '#7fe3ff', 'center', true);
      ui.panel(ctx, q[0].x - 6, q[0].y - 2, q[0].w + 12, q[0].h + 4, 12, 'rgba(20,50,90,0.6)', 'rgba(90,220,255,0.6)');
      this.drawHexTile(ctx, q[0].x + q[0].w / 2, q[0].y + q[0].h / 2, q[0].w * 0.46, this.queue[0]);
      for (let i = 1; i < 3; i++) {
        ui.panel(ctx, q[i].x, q[i].y, q[i].w, q[i].h, 8, 'rgba(20,40,70,0.5)', 'rgba(90,220,255,0.25)');
        this.drawHexTile(ctx, q[i].x + q[i].w / 2, q[i].y + q[i].h / 2, q[i].w * 0.44, this.queue[i], 0.85);
      }
      const h = this.holdRect;
      ui.panel(ctx, h.x - 6, h.y, h.w + 12, h.h + 4, 12, this.holdUsed ? 'rgba(40,40,60,0.6)' : 'rgba(40,30,80,0.6)', 'rgba(200,150,255,0.6)');
      ui.text(ctx, 'HOLD', h.x + h.w / 2, h.y - 8, 14, '#d4b0ff', 'center', true);
      if (this.hold !== null) this.drawHexTile(ctx, h.x + h.w / 2, h.y + h.h / 2 + 2, h.w * 0.42, this.hold, this.holdUsed ? 0.5 : 1);
      else ui.text(ctx, '탭: 보관', h.x + h.w / 2, h.y + h.h / 2 + 6, 13, 'rgba(220,200,255,0.7)', 'center');
      // combo meter
      const cy = Math.min(h.y + h.h + 30, this.sideRect.y + this.sideRect.h - 40);
      const cx = this.sideRect.x + this.sideRect.w / 2;
      if (this.combo > 0) {
        const left = HP.util.clamp(1 - (this.time - this.lastPop) / COMBO_WINDOW, 0, 1);
        const sc = 1 + Math.max(0, 0.4 - (this.time - this.lastPop)) ;
        ui.text(ctx, 'COMBO x' + this.combo, cx, cy, 20 * sc, '#ffe066', 'center', true);
        const bw = this.sideRect.w * 0.8;
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(cx - bw / 2, cy + 10, bw, 6);
        ctx.fillStyle = '#ffd23f';
        ctx.fillRect(cx - bw / 2, cy + 10, bw * left, 6);
      } else {
        ui.text(ctx, '3개 연결 = 골드', cx, cy, 13, 'rgba(180,220,255,0.7)', 'center');
      }
      // miss streak pips (penalty when full)
      const my = Math.min(cy + 30, this.sideRect.y + this.sideRect.h - 4), pw = 12, gap = 4, tot = this.MISS_LIMIT * (pw + gap) - gap;
      ui.text(ctx, '헛수', cx - tot / 2 - 6, my + 1, 11, 'rgba(255,170,170,0.8)', 'right');
      for (let i = 0; i < this.MISS_LIMIT; i++) {
        ctx.fillStyle = i < this.missStreak ? (this.missStreak >= this.MISS_LIMIT - 2 ? '#ff4d5e' : '#ffb347') : 'rgba(255,255,255,0.15)';
        ctx.fillRect(cx - tot / 2 + i * (pw + gap), my - 4, pw, 8);
      }
    }
  }
  HexaPuzzle.WILD = WILD;
  HP.HexaPuzzle = HexaPuzzle;
})();
