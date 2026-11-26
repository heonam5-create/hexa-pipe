/* Main game: canvas, scaling, input, scenes (title / stage select / play / overlays) */
(function () {
  'use strict';
  const HP = window.HP;
  const ui = HP.ui, fx = HP.fx, U = HP.util;

  const G = (HP.game = {
    scene: 'loading', overlay: null, btns: [], pointer: { x: -1, y: -1, down: false },
    LW: 720, LH: 1280, landscape: false, time: 0, loadP: 0, page: 0,
  });

  // ------------------------------------------------------------------
  // Canvas & scaling
  // ------------------------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let bgCache = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const vv = window.visualViewport;
    const cw = Math.max(1, Math.round(vv ? vv.width : window.innerWidth)), ch = Math.max(1, Math.round(vv ? vv.height : window.innerHeight));
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    G.landscape = cw / ch > 1.05;
    G.LW = G.landscape ? 1280 : 720;
    G.LH = G.landscape ? 720 : Math.round(U.clamp((720 * ch) / cw, 1180, 1720));
    G.scale = Math.min((cw * dpr) / G.LW, (ch * dpr) / G.LH);
    G.ox = (cw * dpr - G.LW * G.scale) / 2;
    G.oy = (ch * dpr - G.LH * G.scale) / 2;
    G.dpr = dpr;
    bgCache = null;
    computeLayout();
    if (G.play) G.play.relayout();
  }
  function toLogical(e) {
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) * G.dpr - G.ox) / G.scale;
    const y = ((e.clientY - r.top) * G.dpr - G.oy) / G.scale;
    return { x, y };
  }
  function computeLayout() {
    const L = {};
    if (G.landscape) {
      L.hud = { x: 0, y: 0, w: 1280, h: 114 };
      L.hexa = { x: 12, y: 118, w: 604, h: 280 };
      L.shop = { x: 12, y: 404, w: 604, h: 128 };
      L.inv = { x: 12, y: 538, w: 604, h: 92 };
      L.tools = { x: 12, y: 636, w: 604, h: 76 };
      L.board = { x: 628, y: 118, w: 640, h: 594 };
    } else {
      const extra = G.LH - 1280; // taller phones get bigger puzzle + board
      const eh = Math.round(extra * 0.35), eb = extra - eh;
      L.hud = { x: 0, y: 0, w: 720, h: 116 };
      L.hexa = { x: 10, y: 120, w: 700, h: 300 + eh };
      L.shop = { x: 10, y: 426 + eh, w: 700, h: 128 };
      L.inv = { x: 10, y: 560 + eh, w: 700, h: 92 };
      L.tools = { x: 10, y: 658 + eh, w: 700, h: 76 };
      L.board = { x: 10, y: 740 + eh, w: 700, h: 532 + eb };
    }
    G.L = L;
  }

  function drawBackground() {
    if (!bgCache) {
      bgCache = document.createElement('canvas');
      bgCache.width = canvas.width;
      bgCache.height = canvas.height;
      const b = bgCache.getContext('2d');
      const g = b.createLinearGradient(0, 0, 0, bgCache.height);
      g.addColorStop(0, '#071428');
      g.addColorStop(0.5, '#0a1d3a');
      g.addColorStop(1, '#050d1c');
      b.fillStyle = g;
      b.fillRect(0, 0, bgCache.width, bgCache.height);
      // faint hex lattice
      b.strokeStyle = 'rgba(70,170,255,0.05)';
      b.lineWidth = 1;
      const s = 34 * G.scale;
      for (let y = 0, row = 0; y < bgCache.height + s; y += s * 1.5, row++) {
        for (let x = (row % 2) * s * 0.866; x < bgCache.width + s; x += s * 1.732) {
          b.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i - Math.PI / 6;
            const px = x + s * Math.cos(a), py = y + s * Math.sin(a);
            i ? b.lineTo(px, py) : b.moveTo(px, py);
          }
          b.closePath();
          b.stroke();
        }
      }
      const rg = b.createRadialGradient(bgCache.width * 0.2, bgCache.height * 0.15, 0, bgCache.width * 0.2, bgCache.height * 0.15, bgCache.width * 0.7);
      rg.addColorStop(0, 'rgba(0,200,255,0.10)');
      rg.addColorStop(1, 'rgba(0,200,255,0)');
      b.fillStyle = rg;
      b.fillRect(0, 0, bgCache.width, bgCache.height);
      const rg2 = b.createRadialGradient(bgCache.width * 0.85, bgCache.height * 0.9, 0, bgCache.width * 0.85, bgCache.height * 0.9, bgCache.width * 0.6);
      rg2.addColorStop(0, 'rgba(255,180,40,0.06)');
      rg2.addColorStop(1, 'rgba(255,180,40,0)');
      b.fillStyle = rg2;
      b.fillRect(0, 0, bgCache.width, bgCache.height);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCache, 0, 0);
  }

  // ------------------------------------------------------------------
  // Immediate-mode buttons
  // ------------------------------------------------------------------
  function btn(r, label, o, fn) {
    o = o || {};
    const p = G.pointer;
    o.pressed = p.down && U.inRect(p.x, p.y, r) && !o.disabled;
    ui.button(ctx, r, label, o);
    G.btns.push({ r, fn, disabled: o.disabled, onDisabled: o.onDisabled });
  }
  function hitButton(x, y) {
    for (let i = G.btns.length - 1; i >= 0; i--) {
      const b = G.btns[i];
      if (U.inRect(x, y, b.r)) {
        if (b.disabled) {
          HP.audio.play('error');
          b.onDisabled && b.onDisabled();
        } else {
          if (!b.silent) HP.audio.play('click');
          b.fn();
        }
        return true;
      }
    }
    return false;
  }
  function zone(r, fn) {
    G.btns.push({ r, fn: fn, silent: true });
  }

  // ------------------------------------------------------------------
  // PLAY STATE — every stage starts with 0 gold and an empty inventory.
  // 5-second countdown, then the water starts slowly and follows the pipes.
  // ------------------------------------------------------------------
  const READY_TIME = 10;
  const MAX_STAGE = 80; // campaign ends here
  HP.MAX_STAGE = MAX_STAGE;
  // One new mechanic every few stages (campaign). Each gets a NEW card the first time it appears.
  const INTRO = [
    { lv: 1, id: 'fixed', title: '고정 파이프', desc: '나사가 박힌 파이프는 회수할 수 없지만 탭해서 돌릴 수 있어요. 방향을 맞춰 물길에 이으세요.', cell: { kind: 'empty', pipe: { type: 'cornerR', rot: 1, fixed: true } } },
    { lv: 3, id: 'rock', title: '바위', desc: '바위 칸에는 아무것도 설치할 수 없어요. 옆으로 돌아가는 길을 만드세요.', cell: { kind: 'rock' } },
    { lv: 6, id: 'blocked', title: '막힌 파이프', desc: '녹슨 파이프는 물이 지나가지 못하고 치울 수도 없어요. 다른 길로 우회하세요.', cell: { kind: 'blocked', rot: 1 } },
    { lv: 8, id: 'ice', title: '얼음 블록', desc: '얼음은 탭해서 골드를 내면 깨져요. 깬 뒤 그 칸에 파이프를 놓을 수 있어요.', cell: { kind: 'ice', iceCost: 6 } },
    { lv: 10, id: 'leakzone', title: '누수 구역 + 막음 마개', desc: '빗금 칸에서 물이 열린 끝에 닿으면 바로 샙니다. 미리 다음 파이프까지 이어 두세요. 상점에 막음 마개가 열렸어요: 새는 구멍을 막아 줘요.', cell: { kind: 'leakzone' } },
    { lv: 12, id: 'lock', title: '열쇠와 자물쇠', desc: '자물쇠는 물길이 꼭 지나야 하는 길목에 있어요. 먼저 점선 테두리의 열쇠 칸으로 파이프 라인을 지나가게 해서 열쇠를 얻고, 자물쇠를 탭해 여세요. 점선이 열쇠와 자물쇠를 이어 줘요.', pair: [0] },
    { lv: 15, id: 'golden', title: '황금 파이프 (희귀)', desc: '상점에 황금 파이프가 열렸어요. 주변 파이프에 자동으로 맞춰 연결돼서 복잡한 칸에 좋아요.', pipe: 'golden' },
    { lv: 16, id: 'tee', title: 'T자 파이프', desc: '상점에 T자형이 열렸어요. 물을 세 방향으로 나눌 수 있어요. 남는 구멍은 막음 마개로 막으세요.', pipe: 'tee' },
    { lv: 18, id: 'trap', title: '함정 소용돌이', desc: '보라색 소용돌이 칸으로 물이 들어가면 물을 잃고 실패해요. 절대 그쪽으로 잇지 마세요.', cell: { kind: 'trap' } },
    { lv: 21, id: 'branch', title: '도착지 여러 개', desc: '도착지가 2곳 이상인 스테이지가 나와요. T자 파이프로 물길을 나눠 모든 도착지에 보내야 성공이에요.', pipe: 'tee', sinks: true },
    { lv: 22, id: 'oneway', title: '일방통행 파이프', desc: '화살표가 있는 파이프는 화살표 방향으로만 물이 지나가요. 들어오는 방향을 맞춰 연결하세요.', cell: { kind: 'oneway', dir: 0, pipe: { type: 'straight', rot: 0, fixed: true, locked: true } } },
    { lv: 25, id: 'crack', title: '금 간 칸', desc: '금 간 칸에 놓은 파이프는 고정돼서 회수하거나 돌릴 수 없어요. 방향을 확인하고 놓으세요.', cell: { kind: 'crack' } },
    { lv: 30, id: 'lock2', title: '색깔 자물쇠', desc: '이제 자물쇠에 색이 있어요. 같은 색 열쇠로만 열 수 있어요.', pair: [0, 1] },
    { lv: 31, id: 'cross', title: '십자 파이프', desc: '상점에 십자형이 열렸어요. 네 방향 모두 연결돼요.', pipe: 'cross' },
    { lv: 40, id: 'multi', title: '출발지 여러 개 + 교차 파이프', desc: '물이 두 곳에서 동시에 출발해요. 상점의 교차 연결형은 두 물길을 섞지 않고 엇갈리게 지나가게 해 줘요.', pipe: 'bridge', sources: true },
    { lv: 65, id: 'slope', title: '경사 칸', desc: '물결 무늬 칸은 내리막이에요. 여기에 놓은 파이프로는 물이 2.5배 빠르게 지나가요. 경사 칸 다음 파이프는 더 일찍 이어 두세요.', cell: { kind: 'slope' } },
    { lv: 70, id: 'gate', title: '닫히는 수문', desc: '수문 칸 위 숫자는 닫히기까지 남은 시간이에요. 0이 되기 전에 그 칸에 파이프를 놓아야 해요. 비어 있으면 수문이 닫혀 길이 막혀요!', cell: { kind: 'gate' } },
    { lv: 75, id: 'bonus', title: '보너스 판', desc: '쉬어 가는 판이에요! 헥사로 버는 골드가 2배이고, 클리어하면 아이템 3종을 모두 받아요.', badge: '💰 x2' },
    { lv: 80, id: 'boss', title: '보스 스테이지', desc: '마지막 판! 가장 큰 맵에 물 출발지 2곳, 3색 자물쇠, 경사 칸, 수문 2개가 모두 나와요. 클리어하면 엔딩이에요.', badge: '👑 BOSS' },
    { lv: 60, id: 'lock3', title: '3색 자물쇠', desc: '노랑·빨강·파랑 세 가지 자물쇠가 나와요. 각 열쇠를 어디서 얻는지 점선을 따라 확인하세요.', pair: [0, 1, 2] },
  ];
  HP.INTRO = INTRO;
  const KEY_COLORS = [
    { name: '노랑', c: '#ffd23f' },
    { name: '빨강', c: '#ff5a6a' },
    { name: '파랑', c: '#4aa8ff' },
  ];
  HP.KEY_COLORS = KEY_COLORS;
  function drawKey(x, y, size, color, alpha) {
    ctx.save();
    ctx.globalAlpha *= alpha == null ? 1 : alpha;
    ctx.translate(x, y);
    ctx.rotate(-Math.PI / 4);
    const r = size * 0.2;
    ctx.fillStyle = color; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = Math.max(1.5, size * 0.05);
    ctx.beginPath(); ctx.arc(-size * 0.26, 0, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillRect(-size * 0.08, -size * 0.06, size * 0.5, size * 0.12); ctx.strokeRect(-size * 0.08, -size * 0.06, size * 0.5, size * 0.12);
    ctx.fillRect(size * 0.26, size * 0.04, size * 0.08, size * 0.12);
    ctx.fillRect(size * 0.36, size * 0.04, size * 0.07, size * 0.09);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(-size * 0.26, 0, r * 0.4, 0, 7); ctx.fill();
    ctx.restore();
  }
  HP.drawKey = drawKey;
  function challengeItems() { return { time: 1, slow: 2, coupon: 1 }; }

  class Play {
    constructor(mode, level) {
      this.mode = mode;
      this.boardsCleared = 0;
      this.chItems = challengeItems();
      this.loadStage(level);
    }
    seedFor(level) {
      if (this.mode === 'daily') return U.todayKey();
      if (this.mode === 'endless') return (Date.now() & 0xffff) + level * 13;
      return level * 101 + 7;
    }
    loadStage(level) {
      this.level = level;
      const seed = this.seedFor(level);
      this.stage = HP.StageGen.generate(level, seed);
      this.board = new HP.Board(this.stage);
      const s = HP.save.data;
      // fresh economy: gold 0, empty inventory; items are shared with the save in campaign
      this.econ = new HP.Economy({ gold: 0, items: this.mode === 'campaign' ? s.items : this.chItems, persistItems: this.mode === 'campaign' });
      this.econ.level = level;
      this.dispGold = 0;
      this.hexa = new HP.HexaPuzzle({
        rng: HP.RNG(seed * 31 + 5), colors: this.stage.hexColors, stones: this.stage.hexStones, level,
        priceMult: HP.StageGen.hexMult(level) * (this.stage.bonus ? 2 : 1), hints: s.settings.hints, firstAssist: true,
        onPop: (info) => this.onHexPop(info), onOverflow: () => this.onOverflow(),
        onMiss: () => { this.toast('헛수 누적! 돌 블록 생성 · 콤보 초기화', '#ff8090'); fx.shake = 5; },
      });
      this.phase = 'ready';
      this.readyT = READY_TIME;
      this.lastCount = 99;
      this.flow = null;
      this.selected = null;
      this.selRot = 0;
      this.tool = 'place';
      this.drag = null;
      this.toastMsg = null;
      this.discountTimer = 16 + Math.random() * 10;
      this.usedGold = 0;
      this.usedItem = false;
      this.missionDone = false;
      this.result = null;
      this.longPress = null;
      this.shopPress = null;
      this.shopPreview = null;
      this.firstPop = true;
      this.keys = {};
      this.lockColors = [];
      this.board.cells.forEach((r) => r.forEach((c) => { if (c.kind === 'lock' && this.lockColors.indexOf(c.lockColor) < 0) this.lockColors.push(c.lockColor); }));
      this.lockColors.sort();
      this.hasLocks = this.lockColors.length > 0;
      this.goldPulse = 0;
      this.clearTime = 0;
      this.stageT = 0;
      this.gates = [];
      this.board.cells.forEach((r) => r.forEach((c) => { if (c.kind === 'gate') this.gates.push(c); }));
      fx.clear();
      this.relayout();
      this.refreshPreview();
      if (this.mode === 'campaign') {
        s.currentStage = level;
        HP.save.touch();
      }
      if (G.helpOnStart) { G.helpOnStart = false; G.helpPage = 0; G.overlay = 'help'; }
      // NEW mechanic cards, shown once each when a stage first introduces something
      s.introSeen = s.introSeen || {};
      this.intros = this.mode === 'campaign' ? INTRO.filter((it) => it.lv === level && !s.introSeen[it.id]) : [];
      G.introPage = 0;
      if (this.stage.bonus) this.toast('💰 보너스 판! 헥사 골드 2배', '#ffe066'); else if (this.stage.boss) this.toast('👑 보스 스테이지! 마지막 판이에요', '#ffb347'); else
      this.toast(level <= 1 ? '헥사를 맞춰 골드를 벌고, 파이프를 사서 물길을 이으세요!' : '골드 0에서 시작! 10초 뒤 물이 출발합니다', '#7ff');
    }
    relayout() {
      const L = G.L;
      this.hexa.layout({ x: L.hexa.x + 8, y: L.hexa.y + 22, w: L.hexa.w - 16, h: L.hexa.h - 28 });
      const b = L.board;
      this.cs = Math.floor(Math.min((b.w - 16) / this.board.w, (b.h - 40) / this.board.h));
      this.bx = b.x + (b.w - this.cs * this.board.w) / 2;
      this.by = b.y + 30 + (b.h - 36 - this.cs * this.board.h) / 2;
    }
    toast(msg, color) {
      this.toastMsg = { msg, t: 0, color: color || '#fff' };
    }
    refreshPreview() {
      this.preview = this.board.traverse();
      for (const k of this.preview.cells) {
        const [x, y] = k.split(',').map(Number);
        const c = this.board.cell(x, y);
        if (c.kind === 'key' && !c.collected) {
          c.collected = true;
          this.keys[c.keyColor] = (this.keys[c.keyColor] || 0) + 1;
          const p = this.cellCenter(x, y), kc = KEY_COLORS[c.keyColor];
          fx.burst(p.x, p.y, 'p_gold_star', 14, { speed: 220, size: 24 });
          fx.text(p.x, p.y - 20, '🔑 ' + kc.name + ' 열쇠 획득!', kc.c, 22, 1.4);
          HP.audio.play('item');
          if (this.toast) this.toast('🔑 ' + kc.name + ' 열쇠 획득! 같은 색 자물쇠를 탭해서 여세요', kc.c);
        }
      }
      // pipes that receive water from the network but point the wrong way => red
      this.wrong = new Set();
      for (const lk of this.preview.leaks) {
        const nx = lk.x + HP.DIRS[lk.d][0], ny = lk.y + HP.DIRS[lk.d][1];
        const n = this.board.cell(nx, ny);
        if (n && n.pipe) this.wrong.add(nx + ',' + ny);
      }
    }
    priceMult() {
      return 1 + (this.level - 1) * 0.015;
    }
    isWet(x, y) {
      return !!(this.flow && this.flow.isWet(x, y));
    }
    cheapest() {
      return this.econ.price('straight');
    }
    // ---------- hexa callbacks ----------
    onHexPop(info) {
      let g = info.gold;
      fx.burst(info.x, info.y, 'p_white_spark', 14, { speed: 260, size: 26 });
      for (const p of info.cells) fx.burst(p.x, p.y, 'p_gold_spark', 3, { speed: 160, size: 20 });
      const label = '+' + g + 'G' + (info.combo > 1 ? '  COMBO x' + info.combo : '');
      fx.text(info.x, info.y - 10, label, info.combo > 2 ? '#ffb347' : '#ffe066', info.combo > 2 ? 30 : 26);
      if (info.fast) fx.text(info.x, info.y + 22, '빠른 제거 보너스!', '#7ff', 18, 0.9);
      const reason = '헥사 성공 ' + info.n + '개' + (info.combo > 1 ? ' 콤보x' + info.combo : '') + (info.fast ? ' 빠름' : '');
      this.econ.earn(g, reason);
      if (this.firstPop) {
        this.firstPop = false;
        // first success always affords the cheapest pipe
        const need = this.cheapest() + 2 - this.econ.gold;
        if (need > 0) {
          this.econ.earn(need, '첫 성공 보너스');
          g += need;
          fx.text(info.x, info.y + 46, '첫 성공 보너스 +' + need + 'G', '#9cff9c', 20, 1.4);
        }
        this.toast('골드 획득! 상점에서 파이프를 구매하세요', '#ffe680');
      }
      this.goldPulse = 1;
      fx.coinsTo(info.x, info.y, Math.ceil(g / 4), this.goldPos.x, this.goldPos.y, () => HP.audio.play('coin'));
      if (info.combo >= 3) fx.shake = 4;
      const sd = HP.save.data;
      if (this.mode === 'campaign' && this.hexa.maxCombo > sd.bestCombo) { sd.bestCombo = this.hexa.maxCombo; HP.save.touch(); }
      this.checkMission(false);
    }
    onOverflow() {
      const pen = Math.min(this.econ.gold, Math.round(5 * this.priceMult()));
      if (pen > 0) this.econ.spend(pen, '헥사 과부하 페널티');
      this.toast('헥사 보드 과부하! 콤보 초기화' + (pen ? ' · -' + pen + 'G' : ''), '#ff8090');
      fx.shake = 8;
    }
    checkMission(final) {
      if (this.missionDone || this.mode !== 'campaign') return;
      const m = this.stage.mission;
      let ok = false;
      if (m.type === 'combo') ok = this.hexa.maxCombo >= m.target;
      else if (m.type === 'pops') ok = this.hexa.pops >= m.target;
      else if (final && m.type === 'noitem') ok = !this.usedItem;
      else if (final && m.type === 'budget') ok = this.usedGold <= m.target;
      if (ok) {
        this.missionDone = true;
        const r = Math.round(m.reward * HP.StageGen.hexMult(this.level));
        this.econ.earn(r, '특별 미션: ' + m.text);
        this.missionReward = r;
        const hud = G.L.hud;
        if (!final) fx.text(hud.x + hud.w / 2, hud.y + 140, '미션 완료! +' + r + 'G', '#9cff9c', 28, 1.6);
        HP.audio.play('item');
      }
    }
    // ---------- shop / inventory ----------
    unlockedMax() {
      return this.mode === 'campaign' ? this.level : this.level + 5;
    }
    buy(type) {
      if (this.phase === 'result') return;
      if (HP.CATALOG[type].unlock > this.unlockedMax()) return this.toast('STAGE ' + HP.CATALOG[type].unlock + '부터 해금');
      const p = this.econ.price(type);
      if (this.econ.gold < p) {
        HP.audio.play('error');
        fx.shake = 3;
        return this.toast('골드 ' + (p - this.econ.gold) + 'G 부족! 헥사 퍼즐로 골드를 모으세요', '#ff8090');
      }
      this.econ.buy(type);
      HP.audio.play('buy');
      this.goldPulse = 1;
      if (this.selected !== type) this.selRot = 0;
      this.selected = type;
      this.toast(HP.CATALOG[type].name + ' 구매 -' + p + 'G → 보드로 끌어 놓으세요', '#ffe680');
    }
    select(type) {
      if (this.selected === type && type !== 'cap' && type !== 'golden') {
        this.selRot = (this.selRot + 1) % 4;
        HP.audio.play('rotate');
      } else {
        this.selected = type;
        this.selRot = 0;
        HP.audio.play('click');
        if (type === 'cap') this.toast('막음 마개: 물이 새려는 파이프(빨간 점)를 탭하세요');
      }
    }
    sellSelected() {
      if (!this.selected) return this.toast('판매할 파이프를 인벤토리에서 선택하세요');
      const t = this.selected;
      const v = this.econ.sell(t);
      if (!v) return;
      HP.audio.play('sell');
      this.goldPulse = 1;
      this.toast(HP.CATALOG[t].name + ' 판매 +' + v + 'G (교체용 재구매 가능)', '#ffe680');
      if (!this.econ.count(t)) this.selected = null;
    }
    useItem(id) {
      const it = HP.ITEMS[id];
      if (this.phase === 'result') return;
      if (this.econ.usesLeft(id) <= 0) { HP.audio.play('error'); return this.toast(it.name + ' 은(는) 이 스테이지에서 ' + it.limit + '회까지 사용 가능', '#ff8090'); }
      if (id === 'time' && this.flow && this.flow.freeze > 0) return this.toast('이미 물이 멈춰 있어요');
      if (id === 'slow' && this.flow && this.flow.slow > 0) return this.toast('이미 감속 중이에요');
      if (id === 'coupon' && this.econ.couponActive) return this.toast('교체 할인 쿠폰 적용 중');
      if (!this.econ.items[id]) {
        if (this.econ.gold < it.price) { HP.audio.play('error'); return this.toast(it.name + ' 구매에 ' + it.price + 'G 필요 (' + (it.price - this.econ.gold) + 'G 부족)', '#ff8090'); }
        this.econ.buyItem(id);
      }
      this.econ.useItem(id);
      this.usedItem = true;
      HP.audio.play('item');
      if (id === 'time') {
        if (this.phase === 'ready') this.readyT += 15;
        else this.flow.freeze = 15;
        this.toast('물 흐름 15초 정지!', '#7ff');
      }
      if (id === 'slow') {
        if (this.flow) this.flow.slow = 20;
        else this.pendingSlow = true;
        this.toast('20초 동안 물 속도 50%!', '#7ff');
      }
      if (id === 'coupon') { this.econ.couponActive = true; this.toast('다음 판매(교체) 시 100% 환급', '#7ff'); }
    }
    // ---------- board interaction ----------
    cellAt(x, y) {
      const cx = Math.floor((x - this.bx) / this.cs), cy = Math.floor((y - this.by) / this.cs);
      if (cx < 0 || cy < 0 || cx >= this.board.w || cy >= this.board.h) return null;
      return { x: cx, y: cy };
    }
    cellCenter(x, y) {
      return { x: this.bx + (x + 0.5) * this.cs, y: this.by + (y + 0.5) * this.cs };
    }
    placeAt(cx, cy, type, rot) {
      const b = this.board;
      const c = b.cell(cx, cy);
      if (!c || this.phase === 'result') return false;
      if (type === 'cap') {
        if (!c.pipe) return this.toast('마개는 배치된 파이프에 사용합니다'), false;
        // a stalled water end on this pipe? cap exactly that opening
        const st = this.flow ? this.flow.stalls.find((s) => s.x === cx && s.y === cy) : null;
        let ok;
        if (st) ok = b.applyCap(cx, cy, st.d);
        else if (this.isWet(cx, cy)) return this.toast('물이 지나간 파이프예요'), false;
        else ok = b.applyCap(cx, cy);
        if (!ok) { HP.audio.play('error'); return this.toast('이 파이프에는 막을 구멍이 없어요'), false; }
        this.econ.takeInv('cap');
        this.usedGold += this.econ.basePrice('cap');
        HP.audio.play('pipe');
        const p = this.cellCenter(cx, cy);
        fx.burst(p.x, p.y, 'p_white_spark', 6, { speed: 120 });
        if (!this.econ.count('cap')) this.selected = null;
        this.refreshPreview();
        return true;
      }
      if (c.kind === 'ice') return this.toast('얼음 블록: 탭해서 ' + c.iceCost + 'G로 부수세요'), false;
      if (c.kind === 'lock') return this.tapBoard(cx, cy), false;
      if (c.kind === 'rock') return this.toast('바위: 설치할 수 없어요'), false;
      if (c.kind === 'blocked') return this.toast('막힌 파이프: 물이 지나갈 수 없어요. 돌아가세요'), false;
      if (c.kind === 'source' || c.kind === 'sink') return false;
      if (c.pipe) return this.toast('이미 파이프가 있어요 (탭 = 회전)'), false;
      if (!b.canBuild(cx, cy)) return false;
      if (!this.econ.takeInv(type)) return false;
      b.place(cx, cy, type, rot);
      this.usedGold += this.econ.basePrice(type);
      HP.audio.play('pipe');
      HP.audio.vibrate(10);
      const p = this.cellCenter(cx, cy);
      fx.burst(p.x, p.y, 'p_blue_spark', 6, { speed: 140, size: 18 });
      if (c.kind === 'crack') this.toast('금 간 칸: 설치한 파이프는 고정됩니다', '#ffb0a0');
      if (c.kind === 'trap') this.toast('⚠ 함정 칸! 물이 들어오면 유실됩니다', '#ff8090');
      if (!this.econ.count(type)) this.selected = null;
      this.afterBoardChange();
      return true;
    }
    afterBoardChange() {
      this.refreshPreview();
      if (this.preview.complete && !this.wasComplete) {
        HP.audio.play('sink');
        this.toast('✔ 경로 완성! [빨리 흘리기 ▶▶]를 누르세요', '#7fffb0');
      }
      this.wasComplete = this.preview.complete;
    }
    pickup(cx, cy) {
      const b = this.board;
      if (this.phase === 'result') return;
      const c = b.cell(cx, cy);
      if (!c || !c.pipe) return;
      if (this.isWet(cx, cy)) return this.toast('물이 흐르는 파이프는 회수할 수 없어요');
      if (c.pipe.fixed) return this.toast('고정 파이프는 회수할 수 없어요 (회전만 가능)');
      if (c.pipe.locked) return this.toast('금 간 칸의 파이프는 회수할 수 없어요');
      let cost = 0;
      if (this.econ.pickupsFree <= 0) {
        cost = Math.max(1, Math.round(2 * this.priceMult()));
        if (!this.econ.spend(cost, '파이프 회수 수수료')) { HP.audio.play('error'); return this.toast('회수 수수료 ' + cost + 'G 부족', '#ff8090'); }
      } else this.econ.pickupsFree--;
      const t = b.remove(cx, cy);
      this.econ.addInv(t, 1);
      this.usedGold -= this.econ.basePrice(t);
      HP.audio.play('pickup');
      const p = this.cellCenter(cx, cy);
      fx.text(p.x, p.y, cost ? '회수 -' + cost + 'G' : '회수 (무료 ' + this.econ.pickupsFree + '회 남음)', '#ffd0a0', 18);
      this.selected = t;
      this.afterBoardChange();
    }
    tapBoard(cx, cy) {
      const b = this.board;
      const c = b.cell(cx, cy);
      if (this.phase === 'result') return;
      if (c.kind === 'ice') {
        if (!this.econ.spend(c.iceCost, '얼음 블록 파괴')) { HP.audio.play('error'); return this.toast('얼음을 부수려면 ' + c.iceCost + 'G 필요 (' + (c.iceCost - this.econ.gold) + 'G 부족)', '#ff8090'); }
        this.usedGold += c.iceCost;
        c.kind = 'empty';
        const p = this.cellCenter(cx, cy);
        fx.burst(p.x, p.y, 'p_white_star', 12, { speed: 220, size: 22 });
        HP.audio.play('item');
        return;
      }
      if (c.kind === 'lock') {
        const kc = KEY_COLORS[c.lockColor || 0];
        if (!(this.keys[c.lockColor || 0] > 0)) return this.toast('🔒 ' + kc.name + ' 열쇠 필요! 파이프 라인이 ' + kc.name + ' 열쇠 칸을 지나가야 얻어요', kc.c);
        this.keys[c.lockColor || 0]--;
        c.kind = 'empty';
        const p = this.cellCenter(cx, cy);
        fx.burst(p.x, p.y, 'p_gold_star', 12, { speed: 200, size: 26 });
        fx.text(p.x, p.y, '잠금 해제!', '#ffe066', 20);
        HP.audio.play('item');
        return;
      }
      if (c.kind === 'source') return this.toast('출발지: 여기서 물이 나옵니다');
      if (c.kind === 'sink') return this.toast('도착지: 물을 여기까지 보내세요');
      if (c.kind === 'oneway') return this.toast('일방통행 파이프: 화살표 방향으로만 물이 지나갑니다');
      if (c.kind === 'blocked') return this.toast('막힌 파이프: 물길을 막습니다. 다른 길로 돌아가세요');
      if (c.kind === 'rock') return this.toast('바위: 설치 불가');
      if (c.pipe) {
        if (this.selected === 'cap') return this.placeAt(cx, cy, 'cap', 0);
        if (this.tool === 'pickup') return this.pickup(cx, cy);
        if (this.isWet(cx, cy)) return this.toast('물이 흐르는 파이프는 돌릴 수 없어요');
        if (c.pipe.locked) return this.toast('금 간 칸: 고정된 파이프');
        if (b.rotate(cx, cy)) {
          HP.audio.play('rotate');
          this.afterBoardChange();
        } else this.toast('이 파이프는 회전할 필요가 없어요');
        return;
      }
      if (this.selected) return this.placeAt(cx, cy, this.selected, this.selRot);
      this.toast(this.econ.gold < this.cheapest() ? '먼저 헥사 퍼즐로 골드를 버세요!' : '상점에서 파이프를 사서 인벤토리에서 끌어오세요');
    }
    canFast() {
      if (!this.preview || !this.preview.complete) return false;
      if (this.phase === 'ready') return true;
      return this.phase === 'flow' && this.flow && !this.flow.fast && !this.flow.stalls.length;
    }
    fastFlow() {
      if (!this.canFast()) return;
      if (this.phase === 'ready') { this.readyT = 0; this.startFlow(); }
      this.flow.fast = true;
      this.flow.freeze = 0;
      HP.audio.play('water');
      HP.audio.vibrate(30);
      this.toast('💧 빨리 흘리기! 물이 빠르게 이동합니다', '#7ff');
    }
    startFlow() {
      this.phase = 'flow';
      HP.audio.play('water');
      this.flow = new HP.Flow(this.board, this.stage.flowSpeed * HP.waterMult(), (e, d) => this.onFlowEvent(e, d), { grace: this.stage.grace });
      if (this.pendingSlow) { this.flow.slow = 20; this.pendingSlow = false; }
      this.flow.start();
      this.toast('💧 물이 출발했습니다! 물보다 먼저 파이프를 이으세요', '#7ff');
    }
    onFlowEvent(e, d) {
      if (e === 'enter') {
        if (Math.random() < 0.6) HP.audio.play('flow');
        this.refreshPreview();
      } else if (e === 'stall') {
        if (this.flow) this.flow.fast = false;
        HP.audio.play('warn');
        HP.audio.vibrate(40);
        const n = this.cellCenter(d.x + HP.DIRS[d.d][0], d.y + HP.DIRS[d.d][1]);
        fx.text(n.x, n.y - 10, '누수 위험!', '#ff6070', 22, 1.2);
      } else if (e === 'resume') {
        HP.audio.play('sink');
        const p = this.cellCenter(d.x, d.y);
        fx.text(p.x, p.y - 20, '위기 해결!', '#7fffb0', 22, 1.1);
      } else if (e === 'capped') {
        HP.audio.play('pipe');
      } else if (e === 'sink') {
        const p = this.cellCenter(d.x, d.y);
        HP.audio.play('sink');
        fx.burst(p.x, p.y, 'p_blue_burst', 16, { speed: 260, size: 30 });
        fx.text(p.x, p.y - 20, '도착!', '#7ff', 26);
      } else if (e === 'leak') {
        const p = this.cellCenter(d.x, d.y);
        const ex = p.x + HP.DIRS[d.d][0] * this.cs * 0.5, ey = p.y + HP.DIRS[d.d][1] * this.cs * 0.5;
        HP.audio.play('leak');
        HP.audio.vibrate(120);
        fx.shake = 10;
        fx.burst(ex, ey, 'p_blue_spark', 30, { speed: 300, size: 22, gravity: 600 });
        fx.text(ex, ey, '누수!', '#ff6070', 28);
      } else if (e === 'trap') {
        const p = this.cellCenter(d.x, d.y);
        HP.audio.play('leak');
        fx.shake = 10;
        fx.burst(p.x, p.y, 'p_blue_spark', 40, { speed: 120, size: 20, gravity: -50 });
        fx.text(p.x, p.y, '함정! 물 유실', '#ff6070', 26);
      } else if (e === 'done') {
        this.phase = 'ending';
        setTimeout(() => this.finish(d === 'win', d), d === 'win' ? 600 : 1000);
      }
    }
    finish(win, why) {
      if (this.result) return;
      this.phase = 'result';
      this.hexa.paused = true;
      const sd = HP.save.data;
      const R = { win, why, lines: [], stars: 0 };
      if (win) {
        HP.audio.play('win');
        const minG = Math.max(1, this.stage.minGold + (HP.priceOffset || 0) * this.stage.pieces);
        const ratio = this.usedGold / minG;
        const stars = ratio <= 1.1 ? 3 : ratio <= 1.4 ? 2 : 1;
        R.stars = stars;
        this.checkMission(true);
        R.used = this.usedGold;
        R.min = minG;
        R.time = Math.round(this.clearTime);
        R.leftover = this.econ.gold;
        R.score = this.econ.stageEarned * 2 + stars * 100 + this.econ.gold * 3;
        R.lines.push(['헥사로 번 골드', this.econ.stageEarned]);
        R.lines.push(['남은 골드', this.econ.gold]);
        if (this.missionDone) R.lines.push(['특별 미션: ' + this.stage.mission.text, this.missionReward]);
        // item rewards (items are how stage rewards carry over — gold always restarts at 0)
        const ids = ['time', 'slow', 'coupon'];
        const items = this.mode === 'campaign' ? sd.items : this.chItems;
        if (this.mode === 'campaign' && (this.stage.bonus || this.stage.boss)) {
          ids.forEach((id) => (items[id] = (items[id] || 0) + 1));
          R.item = ids.map((id) => HP.ITEMS[id].name).join(', ');
        } else if (stars === 3 || this.level % 5 === 0) {
          const id = ids[(this.level + stars) % 3];
          items[id] = (items[id] || 0) + 1;
          R.item = HP.ITEMS[id].name;
        }
        if (this.mode === 'campaign') {
          sd.stars[this.level] = Math.max(sd.stars[this.level] || 0, stars);
          sd.unlocked = Math.min(MAX_STAGE, Math.max(sd.unlocked, this.level + 1));
          sd.currentStage = Math.min(MAX_STAGE, this.level + 1);
          if (this.level >= MAX_STAGE) { R.allClear = true; sd.allClear = true; }
          sd.stageScore = sd.stageScore || {};
          sd.stageScore[this.level] = Math.max(sd.stageScore[this.level] || 0, R.score);
          if (R.score > sd.bestScore) { sd.bestScore = R.score; R.newBest = true; }
        } else if (this.mode === 'endless') {
          this.boardsCleared++;
          R.endless = this.boardsCleared;
        } else if (this.mode === 'daily' && sd.dailyDone !== U.todayKey()) {
          sd.dailyDone = U.todayKey();
          sd.items.time++; sd.items.slow++; sd.items.coupon++;
          R.daily = true;
        }
        this.board.sinks.forEach((s) => { const p = this.cellCenter(s.x, s.y); fx.burst(p.x, p.y, 'p_gold_star', 18, { speed: 300, size: 30 }); });
      } else {
        HP.audio.play('lose');
        if (this.mode === 'endless') {
          R.endless = this.boardsCleared;
          if (this.boardsCleared > sd.endlessBest) { sd.endlessBest = this.boardsCleared; R.newBest = true; }
        }
      }
      HP.save.write();
      this.result = R;
      this.resultT = 0;
      G.overlay = 'result';
    }
    tickGates(dt) {
      this.stageT += dt;
      for (const c of this.gates) {
        if (c.gateShut || !c.closeAt || this.stageT < c.closeAt) continue;
        c.gateShut = true;
        if (c.pipe) {
          c.pipe.locked = true;
          HP.audio.play('pipe');
          this.toast('수문이 닫혔어요 — 파이프가 고정됐어요', '#9cf');
        } else {
          c.kind = 'rock';
          HP.audio.play('warn');
          HP.audio.vibrate(80);
          fx.shake = 6;
          this.toast('수문이 닫혀 길이 막혔어요!', '#ff8090');
          this.refreshPreview();
        }
      }
    }
    nextEndless() {
      G.overlay = null;
      const b = this.boardsCleared;
      this.loadStage(this.level + 3);
      this.boardsCleared = b;
      this.toast('보드 ' + (b + 1) + ' — 골드 0부터 다시! 물이 더 빨라집니다', '#7ff');
    }
    // ---------- update ----------
    update(dt) {
      if (!G.overlay && this.intros && this.intros.length && this.phase === 'ready') G.overlay = 'intro';
      if (G.overlay && G.overlay !== 'result') return;
      this.hexa.update(dt);
      const target = this.econ.gold;
      this.dispGold += (target - this.dispGold) * Math.min(1, dt * 8);
      if (Math.abs(target - this.dispGold) < 0.5) this.dispGold = target;
      this.goldPulse = Math.max(0, this.goldPulse - dt * 2.5);
      if (this.toastMsg) { this.toastMsg.t += dt; if (this.toastMsg.t > 2.8) this.toastMsg = null; }
      if (this.phase === 'ready' || this.phase === 'flow') this.tickGates(dt);
      if (this.phase === 'ready') {
        this.readyT -= dt;
        const sec = Math.ceil(this.readyT);
        if (sec !== this.lastCount && sec <= 5) {
          this.lastCount = sec;
          if (sec > 0) { HP.audio.play('count', 0); HP.audio.vibrate(20); }
        }
        if (this.readyT <= 0) { HP.audio.play('count', 1); this.startFlow(); }
      } else if (this.phase === 'flow' && this.flow) {
        this.clearTime += dt;
        this.flow.update(dt);
        if (this.flow.fronts.length && Math.random() < dt * 14) {
          const f = this.flow.fronts[Math.floor(Math.random() * this.flow.fronts.length)];
          const p = this.frontPos(f);
          fx.burst(p.x, p.y, 'p_blue_spark', 1, { speed: 60, size: 14, gravity: 0, life: 0.4 });
        }
      }
      if (this.phase === 'ready' || this.phase === 'flow') {
        this.discountTimer -= dt;
        if (this.econ.discount) {
          this.econ.discount.t -= dt;
          if (this.econ.discount.t <= 0) this.econ.discount = null;
        }
        if (this.discountTimer <= 0) {
          this.discountTimer = 22 + Math.random() * 14;
          const opts = HP.SHOP_ORDER.filter((t) => HP.CATALOG[t].unlock <= this.unlockedMax());
          const t = opts[Math.floor(Math.random() * opts.length)];
          this.econ.discount = { type: t, t: 12 };
          HP.audio.play('event');
          this.toast('할인 이벤트! ' + HP.CATALOG[t].name + ' 40% OFF (12초)', '#ffd23f');
        }
      }
      if (this.result) this.resultT += dt;
      const lp = this.longPress;
      if (lp && !lp.done && G.pointer.down && !G.dragging) {
        lp.t += dt;
        if (lp.t > 0.45) { lp.done = true; G.consumeTap = true; this.pickup(lp.x, lp.y); HP.audio.vibrate(30); }
      }
      const sp = this.shopPress;
      if (sp && G.pointer.down && !G.dragging) {
        sp.t += dt;
        if (sp.t > 0.35 && !this.shopPreview) { this.shopPreview = sp.type; G.consumeTap = true; }
      }
      if (!G.pointer.down) { this.shopPreview = null; this.shopPress = null; }
    }
    // water front position (for the droplet marker)
    frontPos(f) {
      const p = this.cellCenter(f.x, f.y);
      const h = this.cs / 2;
      if (f.entry < 0) return p;
      const ex = p.x + HP.DIRS[f.entry][0] * h, ey = p.y + HP.DIRS[f.entry][1] * h;
      if (f.t <= 0.5) return { x: U.lerp(ex, p.x, f.t * 2), y: U.lerp(ey, p.y, f.t * 2) };
      const outs = this.board.exitDirs(f.x, f.y, f.entry);
      if (!outs.length) return p;
      const o = outs[0];
      return { x: U.lerp(p.x, p.x + HP.DIRS[o][0] * h, (f.t - 0.5) * 2), y: U.lerp(p.y, p.y + HP.DIRS[o][1] * h, (f.t - 0.5) * 2) };
    }
    // ---------- input ----------
    pointerDown(x, y) {
      this.longPress = null;
      this.shopPress = null;
      for (const s of this.invSlots || []) {
        if (U.inRect(x, y, s.r)) { G.dragCandidate = { type: s.type, x, y }; return; }
      }
      for (const s of this.shopCards || []) {
        if (U.inRect(x, y, s.r)) { this.shopPress = { type: s.type, t: 0 }; return; }
      }
      const c = this.cellAt(x, y);
      if (c) {
        const cell = this.board.cell(c.x, c.y);
        if (cell.pipe && !cell.pipe.fixed && !cell.pipe.locked && this.phase !== 'result' && !this.isWet(c.x, c.y)) this.longPress = { x: c.x, y: c.y, t: 0 };
      }
    }
    startDrag(type) {
      this.drag = { type, rot: this.selected === type ? this.selRot : 0 };
      this.selected = type;
      this.selRot = this.drag.rot;
    }
    dropDrag(x, y) {
      const d = this.drag;
      this.drag = null;
      const c = this.cellAt(x, y);
      if (!c) return;
      if (d.type === 'cap') return this.placeAt(c.x, c.y, 'cap', 0);
      this.placeAt(c.x, c.y, d.type, d.rot);
    }
    tap(x, y) {
      if (this.phase === 'result') return;
      if (this.hexa.tap(x, y)) return;
      const c = this.cellAt(x, y);
      if (c) return this.tapBoard(c.x, c.y);
    }
    // ---------- draw ----------
    draw() {
      this.drawHUD();
      ui.glassPanel(ctx, G.L.hexa, '헥사 퍼즐 · 골드 채굴');
      this.hexa.draw(ctx);
      this.drawShop();
      this.drawInventory();
      this.drawTools();
      this.drawBoard();
      if (G.mouse && !this.drag && !G.overlay && this.phase !== 'result') {
        const hc = this.cellAt(G.pointer.x, G.pointer.y);
        if (hc) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
          ui.rr(ctx, this.bx + hc.x * this.cs + 3, this.by + hc.y * this.cs + 3, this.cs - 6, this.cs - 6, 8); ctx.stroke();
          ctx.restore();
          const hcell = this.board.cell(hc.x, hc.y);
          if (this.selected && this.selected !== 'cap' && !hcell.pipe && this.board.canBuild(hc.x, hc.y))
            ui.drawPipe(ctx, this.selected, this.selRot, this.bx + (hc.x + 0.5) * this.cs, this.by + (hc.y + 0.5) * this.cs, this.cs * 0.98, { alpha: 0.4 });
        }
      }
      if (this.drag) {
        const p = G.pointer;
        const c = this.cellAt(p.x, p.y);
        if (c) {
          const ok = this.drag.type === 'cap' ? !!this.board.cell(c.x, c.y).pipe : this.board.canBuild(c.x, c.y);
          ctx.save();
          ctx.fillStyle = ok ? 'rgba(80,255,140,0.3)' : 'rgba(255,60,80,0.3)';
          ctx.fillRect(this.bx + c.x * this.cs, this.by + c.y * this.cs, this.cs, this.cs);
          ctx.restore();
        }
        ui.drawPipe(ctx, this.drag.type, this.drag.rot, p.x, p.y - 30, this.cs * 1.05, { alpha: 0.85 });
      }
      if (this.shopPreview) this.drawShopPreview(this.shopPreview);
      fx.draw(ctx);
      if (this.toastMsg) {
        const t = this.toastMsg;
        const a = t.t < 0.2 ? t.t / 0.2 : t.t > 2.4 ? (2.8 - t.t) / 0.4 : 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, a);
        ctx.font = '700 20px ' + ui.FONT;
        const bd = G.L.board;
        const w = Math.min(bd.w - 20, ctx.measureText(HP.tr(t.msg)).width + 40);
        const y = bd.y + 56, tx = bd.x + bd.w / 2;
        ui.panel(ctx, tx - w / 2, y - 22, w, 44, 22, 'rgba(5,15,35,0.92)', 'rgba(120,220,255,0.6)');
        ui.text(ctx, t.msg, tx, y, 18, t.color, 'center', false, w - 24);
        ctx.restore();
      }
      // BIG 5-second countdown
      if (this.phase === 'ready' && !G.overlay) {
        const n = Math.ceil(this.readyT);
        const k = this.readyT - Math.floor(this.readyT);
        const b = G.L.board;
        ctx.save();
        ctx.fillStyle = 'rgba(0,10,30,' + (0.25 + 0.1 * k) + ')';
        ui.rr(ctx, this.bx, this.by, this.cs * this.board.w, this.cs * this.board.h, 10);
        ctx.fill();
        ctx.shadowColor = n <= 2 ? '#ff4060' : '#2ef';
        ctx.shadowBlur = 30;
        ui.text(ctx, n > 5 ? String(n) : String(n), b.x + b.w / 2, b.y + b.h / 2 - 10, 110 + k * 70, n <= 2 ? '#ff6070' : '#bff6ff', 'center', true);
        ctx.restore();
        ui.text(ctx, '물 방류 준비', b.x + b.w / 2, b.y + b.h / 2 + 80, 24, '#fff', 'center', true);
      }
    }
    drawHUD() {
      const h = G.L.hud;
      ctx.save();
      const g = ctx.createLinearGradient(0, h.y, 0, h.y + h.h);
      g.addColorStop(0, 'rgba(8,22,46,0.95)');
      g.addColorStop(1, 'rgba(8,22,46,0.6)');
      ctx.fillStyle = g;
      ctx.fillRect(h.x, h.y, h.w, h.h);
      ctx.fillStyle = 'rgba(80,200,255,0.35)';
      ctx.fillRect(h.x, h.y + h.h - 2, h.w, 2);
      ctx.restore();
      btn({ x: h.x + 8, y: h.y + 6, w: 54, h: 52 }, 'II', { color: '#33507a', size: 20 }, () => { G.overlay = 'pause'; });
      btn({ x: h.x + 68, y: h.y + 6, w: 54, h: 52 }, '↻', { color: '#7a4a1f', size: 26 }, () => { G.overlay = 'restart'; });
      const label = this.mode === 'campaign' ? 'STAGE ' + this.level + (this.stage.boss ? ' · BOSS' : this.stage.bonus ? ' · 보너스' : '') : this.mode === 'endless' ? '무한 · 보드 ' + (this.boardsCleared + 1) : '일일 도전';
      ui.text(ctx, label, h.x + 132, h.y + 22, 24, '#ffffff', 'left', true);
      const m = this.stage.mission;
      const mw = h.w - 132 - 250;
      if (this.mode === 'campaign') {
        const prog = m.type === 'combo' ? ' (' + Math.min(this.hexa.maxCombo, m.target) + '/' + m.target + ')' : m.type === 'pops' ? ' (' + Math.min(this.hexa.pops, m.target) + '/' + m.target + ')' : '';
        ui.text(ctx, (this.missionDone ? '✔ ' : '미션: ') + m.text + prog, h.x + 132, h.y + 46, 14, this.missionDone ? '#9cff9c' : '#a8d8ff', 'left', false, mw);
      } else ui.text(ctx, this.mode === 'endless' ? '최고 ' + HP.save.data.endlessBest + '보드' : '하루 1회 아이템 보상', h.x + 132, h.y + 46, 14, '#a8d8ff', 'left');
      // gold box — big and pulsing
      const gb = { x: h.x + h.w - 240, y: h.y + 4, w: 232, h: 56 };
      const pulse = this.goldPulse;
      ctx.save();
      if (pulse > 0) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 30 * pulse; }
      ui.panel(ctx, gb.x, gb.y, gb.w, gb.h, 28, 'rgba(50,36,0,0.92)', '#ffd23f', 2.5);
      ctx.restore();
      ui.sprite(ctx, 'coin', gb.x + 30, gb.y + 28, 44 * (1 + pulse * 0.2));
      ui.text(ctx, U.fmt(this.dispGold), gb.x + gb.w - 18, gb.y + 29, 36 * (1 + pulse * 0.15), '#ffe066', 'right', true);
      this.goldPos = { x: gb.x + 30, y: gb.y + 28 };
      zone(gb, () => { G.overlay = 'ledger'; });
      // water status bar
      const gr = { x: h.x + 10, y: h.y + 66, w: h.w - 20, h: 44 };
      ui.panel(ctx, gr.x, gr.y, gr.w, gr.h, 22, 'rgba(0,10,25,0.85)', 'rgba(80,200,255,0.5)');
      let frac = 0, txt = '', col = '#25c8ff';
      if (this.phase === 'ready') {
        frac = U.clamp(this.readyT / READY_TIME, 0, 1);
        txt = '물 방류까지 ' + Math.ceil(this.readyT) + '초';
        col = this.readyT <= 2 ? '#ff4060' : '#ffb020';
      } else if (this.flow) {
        frac = U.clamp(this.flow.traveled / Math.max(1, this.stage.maxDist), 0, 1);
        const st = this.flow.stalls;
        if (st.length) {
          const s = st.reduce((a, b) => (a.wait < b.wait ? a : b));
          txt = '⚠ 누수 위험! ' + s.wait.toFixed(1) + '초 안에 연결';
          col = Math.floor(G.time * 6) % 2 ? '#ff3050' : '#ff7040';
        } else if (this.flow.freeze > 0) { txt = '❄ 물 정지 ' + Math.ceil(this.flow.freeze) + '초'; col = '#9fe8ff'; }
        else txt = '물 진행 ' + Math.round(frac * 100) + '%' + (this.flow.fast ? '' : this.flow.slow > 0 ? ' · 감속 ' + Math.ceil(this.flow.slow) + '초' : '') + ' · 속도 ' + (this.flow.effSpeed() * 10).toFixed(1);
      }
      if (frac > 0) {
        ui.panel(ctx, gr.x + 3, gr.y + 3, Math.max(38, (gr.w - 6) * frac), gr.h - 6, 19, col);
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = '#fff';
        const sx = gr.x + ((G.time * 160) % Math.max(1, (gr.w - 6) * frac));
        ctx.fillRect(sx, gr.y + 6, 18, gr.h - 12);
        ctx.restore();
      }
      ui.text(ctx, '💧 ' + txt, gr.x + gr.w / 2 - (this.canFast() && !(this.flow && this.flow.fast) ? 120 : this.hasLocks ? 38 * this.lockColors.length : 0), gr.y + gr.h / 2, 19, '#fff', 'center', true);
      if (this.flow && this.flow.fast) ui.text(ctx, '▶▶ 빠르게', gr.x + gr.w - 16, gr.y + gr.h / 2, 17, '#bff6ff', 'right', true);
      else if (this.canFast() && this.phase !== 'result') {
        const fb = { x: gr.x + gr.w - 236, y: gr.y - 3, w: 238, h: gr.h + 6 };
        const k = 0.5 + 0.5 * Math.sin(G.time * 6);
        ctx.save(); ctx.shadowColor = '#3f8'; ctx.shadowBlur = 12 + 14 * k;
        btn(fb, '💧 빨리 흘리기 ▶▶', { color: '#11a866', size: 20 }, () => this.fastFlow());
        ctx.restore();
      } else if (this.hasLocks) {
        let kx = gr.x + gr.w - 18;
        for (let i = this.lockColors.length - 1; i >= 0; i--) {
          const ci = this.lockColors[i], kc = KEY_COLORS[ci];
          ui.text(ctx, 'x' + (this.keys[ci] || 0), kx, gr.y + gr.h / 2, 18, '#fff', 'right', true);
          drawKey(kx - 44, gr.y + gr.h / 2, 30, kc.c, 1);
          kx -= 76;
        }
      }
    }
    drawShop() {
      const r = G.L.shop;
      ui.glassPanel(ctx, r, '파이프 상점 · 탭 = 구매, 길게 = 미리보기');
      if (this.econ.discount) ui.text(ctx, '할인 ' + Math.ceil(this.econ.discount.t) + 's', r.x + r.w - 12, r.y + 15, 13, '#ffd23f', 'right', true);
      const n = HP.SHOP_ORDER.length, gap = 6;
      const cw = (r.w - 16 - gap * (n - 1)) / n;
      const ch = r.h - 34;
      const maxLv = this.unlockedMax();
      this.shopCards = [];
      HP.SHOP_ORDER.forEach((t, i) => {
        const def = HP.CATALOG[t];
        const cr = { x: r.x + 8 + i * (cw + gap), y: r.y + 28, w: cw, h: ch };
        const locked = def.unlock > maxLv;
        const price = this.econ.price(t);
        const afford = this.econ.gold >= price;
        const disc = this.econ.discount && this.econ.discount.type === t;
        const pressed = G.pointer.down && U.inRect(G.pointer.x, G.pointer.y, cr);
        ctx.save();
        ctx.globalAlpha = locked ? 0.4 : 1;
        const bg = ctx.createLinearGradient(0, cr.y, 0, cr.y + cr.h);
        bg.addColorStop(0, def.rare ? 'rgba(90,70,10,0.9)' : 'rgba(40,70,110,0.9)');
        bg.addColorStop(1, def.rare ? 'rgba(50,35,0,0.9)' : 'rgba(18,34,60,0.9)');
        ui.panel(ctx, cr.x, cr.y + (pressed ? 2 : 0), cr.w, cr.h, 10, bg, disc ? '#ffd23f' : !locked && afford ? 'rgba(120,255,170,0.7)' : 'rgba(120,200,255,0.3)', disc || (!locked && afford) ? 2.5 : 1.5);
        const ps = Math.min(cw * 0.7, ch * 0.5);
        const pcx = cr.x + cr.w / 2, pcy = cr.y + ps / 2 + 6;
        ui.drawPipe(ctx, t, 0, pcx, pcy, ps, {});
        if (def.mask && t !== 'bridge') ui.drawDirs(ctx, def.mask, pcx, pcy, ps, '#5ff2ff');
        ui.text(ctx, def.name, pcx, cr.y + ps + 14, 12, '#dbeeff', 'center', false, cw - 4);
        if (locked) ui.text(ctx, 'ST.' + def.unlock, pcx, cr.y + cr.h - 13, 13, '#aaa', 'center', true);
        else if (afford) {
          ui.sprite(ctx, 'coin', cr.x + 13, cr.y + cr.h - 13, 16);
          ui.text(ctx, String(price), cr.x + cr.w - 6, cr.y + cr.h - 13, 17, disc ? '#ffd23f' : '#ffe066', 'right', true);
        } else {
          ui.text(ctx, price + 'G', pcx, cr.y + cr.h - 22, 13, '#ff8090', 'center', true);
          ui.text(ctx, '-' + (price - this.econ.gold) + ' 부족', pcx, cr.y + cr.h - 8, 11, '#ff6070', 'center', false, cw - 4);
        }
        if (disc) ui.text(ctx, '-40%', cr.x + cr.w - 4, cr.y + 10, 12, '#ff4060', 'right', true);
        ctx.restore();
        this.shopCards.push({ r: cr, type: t });
        G.btns.push({ r: cr, fn: () => this.buy(t), silent: true });
      });
    }
    drawShopPreview(t) {
      const def = HP.CATALOG[t];
      const r = G.L.shop;
      const pr = { x: r.x + 20, y: r.y - 190, w: r.w - 40, h: 180 };
      ui.panel(ctx, pr.x, pr.y, pr.w, pr.h, 16, 'rgba(6,18,40,0.97)', '#7ff', 2);
      ui.drawPipe(ctx, t, 0, pr.x + 90, pr.y + 90, 130, {});
      if (def.mask && t !== 'bridge') ui.drawDirs(ctx, def.mask, pr.x + 90, pr.y + 90, 130, '#5ff2ff');
      ui.text(ctx, def.name + (def.unlock > this.unlockedMax() ? '  (STAGE ' + def.unlock + ' 해금)' : ''), pr.x + 175, pr.y + 34, 24, '#fff', 'left', true);
      ui.text(ctx, def.desc, pr.x + 175, pr.y + 72, 17, '#bfe6ff', 'left', false, pr.w - 190);
      const price = this.econ.price(t);
      const ok = this.econ.gold >= price;
      ui.text(ctx, '가격 ' + price + 'G   ·   보유 ' + this.econ.gold + 'G', pr.x + 175, pr.y + 112, 19, '#ffe066', 'left', true);
      ui.text(ctx, ok ? '✔ 구매 가능 (구매 후 ' + (this.econ.gold - price) + 'G 남음)' : '✖ ' + (price - this.econ.gold) + 'G 부족 — 헥사로 더 벌어야 해요', pr.x + 175, pr.y + 146, 16, ok ? '#7fffb0' : '#ff8090', 'left', false, pr.w - 190);
    }
    drawInventory() {
      const r = G.L.inv;
      ui.glassPanel(ctx, r, '인벤토리 · 끌어서 배치 / 다시 탭 = 회전');
      const types = HP.SHOP_ORDER.filter((t) => this.econ.count(t) > 0);
      this.invSlots = [];
      if (!types.length) {
        ui.text(ctx, this.econ.gold < this.cheapest() ? '비어 있음 — 헥사로 골드를 벌어 파이프를 사세요' : '비어 있음 — 상점에서 파이프를 구매하세요', r.x + r.w / 2, r.y + r.h / 2 + 10, 16, 'rgba(180,210,255,0.6)', 'center');
        return;
      }
      const n = 8, gap = 6;
      const sw = Math.min(r.h - 30, (r.w - 16 - gap * (n - 1)) / n);
      types.forEach((t, i) => {
        const sr = { x: r.x + 8 + i * (sw + gap), y: r.y + 26, w: sw, h: sw };
        const sel = this.selected === t;
        ui.panel(ctx, sr.x, sr.y, sr.w, sr.h, 10, sel ? 'rgba(30,120,180,0.85)' : 'rgba(15,35,65,0.85)', sel ? '#7ff' : 'rgba(120,200,255,0.3)', sel ? 3 : 1.5);
        const rot = sel ? this.selRot : 0;
        ui.drawPipe(ctx, t, rot, sr.x + sw / 2, sr.y + sw / 2, sw * 0.82, {});
        if (sel && HP.CATALOG[t].mask && t !== 'bridge') ui.drawDirs(ctx, HP.rotMask(HP.CATALOG[t].mask, rot), sr.x + sw / 2, sr.y + sw / 2, sw * 0.82, '#5ff2ff');
        ui.panel(ctx, sr.x + sr.w - 28, sr.y + sr.h - 22, 26, 20, 8, 'rgba(0,0,0,0.75)');
        ui.text(ctx, 'x' + this.econ.count(t), sr.x + sr.w - 15, sr.y + sr.h - 12, 14, '#fff', 'center', true);
        this.invSlots.push({ r: sr, type: t });
        G.btns.push({ r: sr, fn: () => this.select(t), silent: true });
      });
    }
    drawTools() {
      const r = G.L.tools;
      const items = [
        { label: '회전', sub: this.selected ? HP.CATALOG[this.selected].name : '선택 없음', color: '#2a6fd6', fn: () => {
          if (!this.selected) return this.toast('인벤토리 파이프 선택 후 회전 (보드의 파이프는 탭하면 회전)');
          this.selRot = (this.selRot + 1) % 4; HP.audio.play('rotate');
        } },
        { label: this.tool === 'pickup' ? '회수 ON' : '회수', sub: '무료 ' + this.econ.pickupsFree + '회', color: this.tool === 'pickup' ? '#d0702a' : '#4a5a7a', active: this.tool === 'pickup', fn: () => {
          this.tool = this.tool === 'pickup' ? 'place' : 'pickup';
          this.toast(this.tool === 'pickup' ? '회수 모드: 보드의 파이프를 탭하면 인벤토리로' : '배치 모드');
        } },
        { label: '판매', sub: this.selected ? '+' + this.econ.sellValue(this.selected) + 'G' : '50% 환급', color: '#8a6a1a', fn: () => this.sellSelected() },
      ];
      ['time', 'slow', 'coupon'].forEach((id) => {
        const it = HP.ITEMS[id];
        const cnt = this.econ.items[id] || 0;
        const left = this.econ.usesLeft(id);
        const active = (id === 'slow' && this.flow && this.flow.slow > 0) || (id === 'time' && this.flow && this.flow.freeze > 0) || (id === 'coupon' && this.econ.couponActive);
        items.push({ label: it.short, sub: left <= 0 ? '사용 완료' : cnt ? '보유 ' + cnt + ' · ' + left + '회' : it.price + 'G 구매', color: id === 'slow' ? '#1f8fa8' : '#6a3fb8', active, disabled: left <= 0, fn: () => this.useItem(id) });
      });
      const gap = 6;
      const bw = (r.w - gap * (items.length - 1)) / items.length;
      items.forEach((it, i) => {
        btn({ x: r.x + i * (bw + gap), y: r.y, w: bw, h: r.h }, it.label, { color: it.color, size: 20, sub: it.sub, active: it.active, disabled: it.disabled, subColor: '#e8e0ff' }, it.fn);
      });
    }
    drawBoard() {
      const r = G.L.board;
      ui.glassPanel(ctx, r, '파이프 연결 보드');
      const b = this.board, cs = this.cs;
      const pulse = 0.5 + 0.5 * Math.sin(G.time * 6);
      ui.text(ctx, '초록 = 연결됨 · 빨강 = 방향 틀림/누수', r.x + r.w - 14, r.y + 15, 12, 'rgba(160,210,255,0.7)', 'right');
      const filled = this.flow ? this.flow.filled : null;
      // cells where water is about to arrive
      const approach = new Set();
      if (this.flow) for (const f of this.flow.fronts) for (const d of b.exitDirs(f.x, f.y, f.entry)) approach.add((f.x + HP.DIRS[d][0]) + ',' + (f.y + HP.DIRS[d][1]));
      const stallCells = new Map();
      if (this.flow) for (const s of this.flow.stalls) stallCells.set((s.x + HP.DIRS[s.d][0]) + ',' + (s.y + HP.DIRS[s.d][1]), s);
      for (let y = 0; y < b.h; y++)
        for (let x = 0; x < b.w; x++) {
          const c = b.cells[y][x];
          const key = x + ',' + y;
          const px = this.bx + x * cs, py = this.by + y * cs;
          const cx = px + cs / 2, cy = py + cs / 2;
          ctx.save();
          ui.panel(ctx, px + 2, py + 2, cs - 4, cs - 4, 8, (x + y) % 2 ? 'rgba(20,40,70,0.9)' : 'rgba(24,46,80,0.9)', 'rgba(100,180,255,0.15)');
          ctx.globalAlpha = 0.08;
          ui.sprite(ctx, 'cell', cx, cy, cs - 6);
          ctx.restore();
          this.drawCellKind(c, x, y, px, py, cx, cy, cs, pulse);
          // connection colouring (green = connected to the water network, red = wrong direction)
          if (c.pipe && !this.isWet(x, y) && c.kind !== 'oneway') {
            const conn = this.preview.cells.has(key), wrong = this.wrong.has(key);
            if (conn || wrong) {
              ctx.save();
              ctx.globalAlpha = 0.22 + 0.1 * pulse;
              ctx.fillStyle = wrong ? '#ff3050' : '#30e070';
              ui.rr(ctx, px + 3, py + 3, cs - 6, cs - 6, 8);
              ctx.fill();
              ctx.restore();
            }
          }
          if (c.kind === 'source') this.drawSource(c, cx, cy, cs);
          if (c.kind === 'sink') this.drawSink(c, cx, cy, cs);
          if (c.pipe) {
            const o = { cap: c.pipe.cap };
            if (c.pipe.type === 'golden') o.mask = b.openings(x, y);
            if (filled) {
              if (c.pipe.type === 'bridge') {
                const fv = filled.get(key + 'v'), fh = filled.get(key + 'h');
                o.axes = { v: fv ? fv.t : 0, vEntry: fv ? fv.entry : 0, h: fh ? fh.t : 0, hEntry: fh ? fh.entry : 1 };
              } else {
                const f = filled.get(key);
                if (f) { o.water = f.t; o.entry = f.entry; }
              }
            }
            ui.drawPipe(ctx, c.pipe.type, c.pipe.rot, cx, cy, cs * 0.98, o);
            if (c.kind === 'oneway') this.drawArrow(cx, cy, cs, c.dir);
            if (c.kind === 'key' && !c.collected) drawKey(px + cs * 0.22, py + cs * 0.22, cs * 0.34, KEY_COLORS[c.keyColor || 0].c, 1);
            if (c.pipe.fixed && c.kind !== 'oneway') {
              ctx.save();
              ctx.fillStyle = '#c9d3e6'; ctx.strokeStyle = '#3a4253'; ctx.lineWidth = 1.5;
              [[0.14, 0.14], [0.86, 0.14], [0.14, 0.86], [0.86, 0.86]].forEach(([a, bb]) => { ctx.beginPath(); ctx.arc(px + cs * a, py + cs * bb, cs * 0.045, 0, 7); ctx.fill(); ctx.stroke(); });
              ctx.restore();
            }
            if (c.kind === 'gate' && !c.gateShut && c.closeAt) {
              const left = Math.max(0, Math.ceil(c.closeAt - this.stageT));
              ui.panel(ctx, cx - cs * 0.2, py + cs * 0.06, cs * 0.4, cs * 0.24, 6, 'rgba(0,0,0,0.75)');
              ui.text(ctx, String(left), cx, py + cs * 0.18, cs * 0.18, '#9f9', 'center', true);
            }
            if (c.pipe.locked && c.kind === 'crack') {
              ctx.save(); ctx.strokeStyle = 'rgba(255,120,90,0.8)'; ctx.lineWidth = 2;
              ctx.beginPath(); ctx.moveTo(px + cs * 0.1, py + cs * 0.2); ctx.lineTo(px + cs * 0.3, py + cs * 0.35); ctx.lineTo(px + cs * 0.22, py + cs * 0.5); ctx.stroke(); ctx.restore();
            }
          }
          // water approaching
          if (approach.has(key) && !stallCells.has(key)) {
            ctx.save(); ctx.strokeStyle = 'rgba(255,200,60,' + (0.5 + 0.5 * pulse) + ')'; ctx.lineWidth = 3; ctx.setLineDash([7, 5]);
            ui.rr(ctx, px + 4, py + 4, cs - 8, cs - 8, 8); ctx.stroke(); ctx.restore();
          }
          // stalled water: connect here NOW
          const st = stallCells.get(key);
          if (st) {
            ctx.save();
            ctx.fillStyle = 'rgba(255,40,70,' + (0.25 + 0.25 * pulse) + ')';
            ui.rr(ctx, px + 3, py + 3, cs - 6, cs - 6, 8); ctx.fill();
            ctx.strokeStyle = '#ff3050'; ctx.lineWidth = 5;
            ctx.beginPath(); ctx.arc(cx, cy, cs * 0.36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * U.clamp(st.wait / st.max, 0, 1)); ctx.stroke();
            ctx.restore();
            ui.text(ctx, st.wait.toFixed(1), cx, cy, cs * 0.26, '#fff', 'center', true);
          }
          if (this.tool === 'pickup' && c.pipe && !c.pipe.fixed && !c.pipe.locked && !this.isWet(x, y)) {
            ctx.save(); ctx.strokeStyle = 'rgba(255,160,60,' + (0.4 + 0.4 * pulse) + ')'; ctx.lineWidth = 3; ctx.setLineDash([6, 5]);
            ui.rr(ctx, px + 4, py + 4, cs - 8, cs - 8, 8); ctx.stroke(); ctx.restore();
          }
          if (this.longPress && !this.longPress.done && this.longPress.x === x && this.longPress.y === y && this.longPress.t > 0.1) {
            ctx.save(); ctx.strokeStyle = '#ffb060'; ctx.lineWidth = 4;
            ctx.beginPath(); ctx.arc(cx, cy, cs * 0.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (this.longPress.t / 0.45)); ctx.stroke(); ctx.restore();
          }
        }
      // dashed guide from each key to the lock it opens (until the lock is open)
      for (let y = 0; y < b.h; y++)
        for (let x = 0; x < b.w; x++) {
          const c = b.cells[y][x];
          if (c.kind !== 'lock' || !c.keyAt) continue;
          const a = this.cellCenter(c.keyAt[0], c.keyAt[1]), z = this.cellCenter(x, y);
          ctx.save();
          ctx.strokeStyle = KEY_COLORS[c.lockColor || 0].c;
          ctx.globalAlpha = 0.35 + 0.25 * pulse;
          ctx.lineWidth = 3; ctx.setLineDash([4, 8]); ctx.lineDashOffset = -G.time * 20;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y); ctx.stroke();
          ctx.restore();
        }
      // leak-risk points (open ends the water will reach)
      for (const lk of this.preview.leaks) {
        if (this.flow && this.flow.stalls.some((s) => s.x === lk.x && s.y === lk.y && s.d === lk.d)) continue;
        const p = this.cellCenter(lk.x, lk.y);
        const ex = p.x + HP.DIRS[lk.d][0] * cs * 0.46, ey = p.y + HP.DIRS[lk.d][1] * cs * 0.46;
        ctx.save();
        ctx.beginPath(); ctx.arc(ex, ey, cs * (0.09 + 0.03 * pulse), 0, 7);
        ctx.fillStyle = 'rgba(255,60,80,' + (0.6 + 0.4 * pulse) + ')'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.restore();
      }
      // water front droplets
      if (this.flow && !this.flow.done) {
        for (const f of this.flow.fronts) {
          const p = this.frontPos(f);
          ctx.save();
          ctx.shadowColor = '#2ef'; ctx.shadowBlur = 20;
          ctx.beginPath(); ctx.arc(p.x, p.y, cs * (0.12 + 0.03 * pulse), 0, 7);
          ctx.fillStyle = '#c8f6ff'; ctx.fill();
          ctx.restore();
        }
        for (const lk of this.flow.stalls) {
          const p = this.cellCenter(lk.x, lk.y);
          const ex = p.x + HP.DIRS[lk.d][0] * cs * 0.5, ey = p.y + HP.DIRS[lk.d][1] * cs * 0.5;
          if (Math.random() < 0.4) fx.burst(ex, ey, 'p_blue_spark', 1, { speed: 140, size: 14, gravity: 400, life: 0.4 });
        }
      }
      if (this.preview.complete && this.phase !== 'result') {
        ctx.save();
        ctx.shadowColor = '#3f8'; ctx.shadowBlur = 20 * pulse;
        ui.panel(ctx, this.bx - 5, this.by - 5, cs * b.w + 10, cs * b.h + 10, 12, null, 'rgba(80,255,150,' + (0.5 + 0.5 * pulse) + ')', 3);
        ctx.restore();
      }
    }
    drawCellKind(c, x, y, px, py, cx, cy, cs, pulse) {
      if (c.kind === 'rock') {
        ui.sprite(ctx, 'gem_stone', cx, cy, cs * 0.86);
        ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = '#000'; ui.rr(ctx, px + 6, py + 6, cs - 12, cs - 12, 8); ctx.fill(); ctx.restore();
      } else if (c.kind === 'blocked') {
        ctx.save();
        ctx.globalAlpha = 0.8;
        ui.sprite(ctx, ui.tinted('pipe_straight_empty', 'rgba(120,62,20,0.62)', 'pipe_rust'), cx, cy, cs * 0.95, c.rot || 0);
        ctx.restore();
        ctx.save(); ctx.strokeStyle = '#ff3a4a'; ctx.lineWidth = cs * 0.08; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx - cs * 0.22, cy - cs * 0.22); ctx.lineTo(cx + cs * 0.22, cy + cs * 0.22); ctx.moveTo(cx + cs * 0.22, cy - cs * 0.22); ctx.lineTo(cx - cs * 0.22, cy + cs * 0.22); ctx.stroke(); ctx.restore();
      } else if (c.kind === 'ice') {
        ctx.save();
        const ig = ctx.createLinearGradient(px, py, px + cs, py + cs);
        ig.addColorStop(0, 'rgba(210,245,255,0.85)'); ig.addColorStop(1, 'rgba(120,200,255,0.65)');
        ui.panel(ctx, px + 5, py + 5, cs - 10, cs - 10, 10, ig, '#fff', 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px + cs * 0.25, py + cs * 0.3); ctx.lineTo(px + cs * 0.5, py + cs * 0.45); ctx.lineTo(px + cs * 0.7, py + cs * 0.3); ctx.stroke();
        ctx.restore();
        ui.text(ctx, '얼음', cx, cy - 6, cs * 0.2, '#0b4a7a', 'center', false);
        ui.text(ctx, c.iceCost + 'G', cx, cy + cs * 0.2, cs * 0.25, '#063a66', 'center', true);
      } else if (c.kind === 'lock') {
        const kc = KEY_COLORS[c.lockColor || 0];
        const can = this.keys[c.lockColor || 0] > 0;
        ctx.save();
        if (can) { ctx.shadowColor = kc.c; ctx.shadowBlur = 10 + 12 * pulse; }
        ui.panel(ctx, px + 5, py + 5, cs - 10, cs - 10, 10, 'rgba(25,15,45,0.92)', kc.c, can ? 4 : 2.5);
        ctx.restore();
        ctx.save();
        ctx.fillStyle = kc.c;
        ui.rr(ctx, cx - cs * 0.17, cy - cs * 0.02, cs * 0.34, cs * 0.26, 5); ctx.fill();
        ctx.strokeStyle = kc.c; ctx.lineWidth = cs * 0.06;
        ctx.beginPath(); ctx.arc(cx, cy - cs * 0.04, cs * 0.11, Math.PI, 0); ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.arc(cx, cy + cs * 0.1, cs * 0.04, 0, 7); ctx.fill();
        ctx.restore();
        ui.text(ctx, can ? '탭: 열기' : '자물쇠', cx, py + cs * 0.2, cs * 0.16, '#fff', 'center', true);
      } else if (c.kind === 'key') {
        const kc = KEY_COLORS[c.keyColor || 0];
        ctx.save();
        ctx.globalAlpha = c.collected ? 0.35 : 1;
        ui.panel(ctx, px + 4, py + 4, cs - 8, cs - 8, 10, 'rgba(255,255,255,0.06)', kc.c, 2);
        ctx.setLineDash([6, 5]); ctx.strokeStyle = kc.c; ctx.lineWidth = 2; ui.rr(ctx, px + 9, py + 9, cs - 18, cs - 18, 8); ctx.stroke();
        ctx.restore();
        if (!c.pipe) {
          drawKey(cx, cy - cs * 0.04, cs * 0.5, kc.c, c.collected ? 0.35 : 0.85 + 0.15 * pulse);
          ui.text(ctx, c.collected ? '획득' : '열쇠', cx, py + cs * 0.84, cs * 0.16, '#fff', 'center', true);
        }
      } else if (c.kind === 'slope') {
        ctx.save();
        ui.rr(ctx, px + 3, py + 3, cs - 6, cs - 6, 8); ctx.clip();
        const sg = ctx.createLinearGradient(px, py, px, py + cs);
        sg.addColorStop(0, 'rgba(40,200,190,0.35)'); sg.addColorStop(1, 'rgba(20,90,140,0.15)');
        ctx.fillStyle = sg; ctx.fillRect(px, py, cs, cs);
        ctx.strokeStyle = 'rgba(120,255,230,0.55)'; ctx.lineWidth = cs * 0.05;
        const off = (G.time * 0.6 % 1) * cs * 0.3;
        for (let i = -1; i < 4; i++) { const yy = py + i * cs * 0.3 + off; ctx.beginPath(); ctx.moveTo(px + cs * 0.15, yy); ctx.lineTo(cx, yy + cs * 0.12); ctx.lineTo(px + cs * 0.85, yy); ctx.stroke(); }
        ctx.restore();
        ctx.save(); ctx.strokeStyle = 'rgba(120,255,230,0.8)'; ctx.lineWidth = 2; ui.rr(ctx, px + 3, py + 3, cs - 6, cs - 6, 8); ctx.stroke(); ctx.restore();
        if (!c.pipe) ui.text(ctx, '경사 x2.5', cx, py + cs * 0.84, cs * 0.16, '#bff', 'center', true);
      } else if (c.kind === 'gate') {
        const left = c.closeAt ? Math.max(0, Math.ceil(c.closeAt - (this.stageT || 0))) : null;
        const shut = c.gateShut;
        ctx.save();
        ui.panel(ctx, px + 4, py + 4, cs - 8, cs - 8, 8, shut ? 'rgba(60,70,90,0.6)' : 'rgba(255,170,40,0.12)', shut ? '#8899aa' : '#ffb040', 2.5);
        ctx.fillStyle = shut ? '#8899aa' : '#ffb040';
        ctx.fillRect(px + 6, py + 6, cs * 0.1, cs - 12); ctx.fillRect(px + cs - 6 - cs * 0.1, py + 6, cs * 0.1, cs - 12);
        ctx.restore();
        if (!c.pipe) ui.text(ctx, '수문', cx, py + cs * 0.8, cs * 0.17, '#ffd9a0', 'center', true);
        if (!shut) {
          const warn = left !== null && left <= 5;
          ui.panel(ctx, cx - cs * 0.2, py + cs * 0.06, cs * 0.4, cs * 0.24, 6, warn ? 'rgba(255,40,70,0.9)' : 'rgba(0,0,0,0.75)');
          ui.text(ctx, left === null ? '⏱' : String(left), cx, py + cs * 0.18, cs * 0.18, '#fff', 'center', true);
        }
      } else if (c.kind === 'crack') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,140,110,0.55)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px + cs * 0.1, py + cs * 0.2); ctx.lineTo(px + cs * 0.35, py + cs * 0.4); ctx.lineTo(px + cs * 0.3, py + cs * 0.6); ctx.lineTo(px + cs * 0.55, py + cs * 0.85);
        ctx.moveTo(px + cs * 0.9, py + cs * 0.15); ctx.lineTo(px + cs * 0.7, py + cs * 0.35); ctx.stroke();
        ctx.restore();
      } else if (c.kind === 'leakzone') {
        ctx.save();
        ui.rr(ctx, px + 3, py + 3, cs - 6, cs - 6, 8);
        ctx.clip();
        ctx.strokeStyle = 'rgba(255,60,80,0.35)'; ctx.lineWidth = cs * 0.07;
        for (let i = -1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(px + i * cs * 0.35, py + cs); ctx.lineTo(px + i * cs * 0.35 + cs, py); ctx.stroke(); }
        ctx.restore();
        ctx.save(); ctx.strokeStyle = 'rgba(255,60,80,0.8)'; ctx.lineWidth = 2; ui.rr(ctx, px + 3, py + 3, cs - 6, cs - 6, 8); ctx.stroke(); ctx.restore();
        if (!c.pipe) ui.text(ctx, '누수구역', cx, cy, cs * 0.17, '#ffb0b8', 'center', true);
      } else if (c.kind === 'trap') {
        ctx.save();
        const tg = ctx.createRadialGradient(cx, cy, 2, cx, cy, cs * 0.45);
        tg.addColorStop(0, 'rgba(10,0,20,0.95)'); tg.addColorStop(1, 'rgba(120,30,160,0.5)');
        ctx.fillStyle = tg; ui.rr(ctx, px + 4, py + 4, cs - 8, cs - 8, 10); ctx.fill();
        ctx.translate(cx, cy); ctx.rotate(-G.time * 2.5);
        ctx.strokeStyle = 'rgba(220,140,255,0.8)'; ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, cs * (0.12 + i * 0.09), i, i + 3.5); ctx.stroke(); }
        ctx.restore();
        if (!c.pipe) ui.text(ctx, '함정', cx, py + cs * 0.82, cs * 0.17, '#f0c0ff', 'center', true);
      }
    }
    drawArrow(cx, cy, cs, d) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((d * Math.PI) / 2);
      ctx.fillStyle = '#ffcf3a'; ctx.strokeStyle = '#3d2a00'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -cs * 0.24); ctx.lineTo(cs * 0.14, -cs * 0.04); ctx.lineTo(cs * 0.05, -cs * 0.04); ctx.lineTo(cs * 0.05, cs * 0.2); ctx.lineTo(-cs * 0.05, cs * 0.2); ctx.lineTo(-cs * 0.05, -cs * 0.04); ctx.lineTo(-cs * 0.14, -cs * 0.04); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    drawSource(c, cx, cy, cs) {
      ui.sprite(ctx, 'pipe_stub_full', cx, cy, cs * 0.98, c.dir);
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(G.time * 4);
      ctx.shadowColor = '#2cf';
      ctx.shadowBlur = 18 + 10 * pulse;
      ctx.beginPath(); ctx.arc(cx, cy, cs * 0.3, 0, 7);
      const g = ctx.createRadialGradient(cx - cs * 0.08, cy - cs * 0.08, 2, cx, cy, cs * 0.3);
      g.addColorStop(0, '#d8fbff'); g.addColorStop(0.5, '#2bc4ff'); g.addColorStop(1, '#0a5fa8');
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = cs * 0.05; ctx.strokeStyle = '#c9d3e6'; ctx.stroke();
      ctx.restore();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(G.time * 2);
      ui.sprite(ctx, 'p_white_ring', 0, 0, cs * 0.34, 0, 0.5);
      ctx.restore();
      ui.text(ctx, '출발', cx, cy, cs * 0.18, '#fff', 'center', true);
    }
    drawSink(c, cx, cy, cs) {
      const reached = this.flow && this.flow.sinksReached.has(c.id);
      ui.sprite(ctx, reached ? 'pipe_stub_full' : 'pipe_stub_empty', cx, cy, cs * 0.98, c.dir);
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(G.time * 4 + c.id);
      ctx.shadowColor = reached ? '#5f5' : '#ffcf3a';
      ctx.shadowBlur = 14 + 8 * pulse;
      ctx.beginPath(); ctx.arc(cx, cy, cs * 0.3, 0, 7);
      ctx.fillStyle = reached ? '#2bc4ff' : 'rgba(30,20,0,0.9)';
      ctx.fill();
      ctx.lineWidth = cs * 0.07; ctx.strokeStyle = reached ? '#7fff9c' : '#ffcf3a'; ctx.stroke();
      ctx.restore();
      ui.text(ctx, reached ? '✔' : '도착', cx, cy, cs * 0.18, reached ? '#fff' : '#ffe066', 'center', true);
    }
  }
  HP.Play = Play;

  // ------------------------------------------------------------------
  // Scenes
  // ------------------------------------------------------------------
  function startPlay(mode, level) {
    G.play = new Play(mode, level);
    G.scene = 'play';
    if (G.overlay !== 'help') G.overlay = null;
  }

  function drawTitle() {
    const W = G.LW, H = G.LH;
    const cx = W / 2;
    const ty = G.landscape ? 140 : 250;
    // decorative pipe row with flowing water
    const n = G.landscape ? 9 : 6;
    const s = G.landscape ? 96 : 100;
    const sx = cx - (n * s) / 2 + s / 2;
    const prog = (G.time * 0.9) % (n + 2);
    for (let i = 0; i < n; i++) {
      const w = U.clamp(prog - i, 0, 1);
      ui.drawPipe(ctx, 'straight', 1, sx + i * s, ty + (G.landscape ? 110 : 150), s, { water: w, entry: 3 });
    }
    ui.text(ctx, 'HEXA PIPE', cx, ty - 40, G.landscape ? 86 : 92, '#e9fbff', 'center', true);
    ctx.save();
    ctx.shadowColor = '#2ef';
    ctx.shadowBlur = 24;
    ui.text(ctx, 'WATER RUSH', cx, ty + 36, G.landscape ? 48 : 52, '#3ee0ff', 'center', true);
    ctx.restore();
    const sd = HP.save.data;
    if (G.canFullscreen) btn({ x: 16, y: 18, w: 160, h: 56 }, (document.fullscreenElement || document.webkitFullscreenElement) ? '⛶ 창 모드' : '⛶ 전체화면', { color: '#3a4f72', size: 20 }, () => G.toggleFullscreen());
    btn({ x: W - 176, y: 18, w: 160, h: 56 }, HP.lang === 'en' ? '🌐 한국어' : '🌐 English', { color: '#1f6f8a', size: 20 }, () => {
      sd.settings.lang = HP.lang === 'en' ? 'ko' : 'en';
      applySettings();
      HP.save.write();
    });
    const by = G.landscape ? 300 : 480;
    const bw = G.landscape ? 380 : 440, bh = G.landscape ? 60 : 74, gap = G.landscape ? 10 : 16;
    const colX = G.landscape ? [cx - bw - 12, cx + 12] : [cx - bw / 2, cx - bw / 2];
    const list = [
      ['이어하기 · STAGE ' + Math.min(MAX_STAGE, sd.currentStage), '#11a866', () => startPlay('campaign', Math.min(MAX_STAGE, sd.currentStage, sd.unlocked))],
      ['새로 시작', '#c0392b', () => { G.overlay = 'newgame'; }, '진행 초기화 후 STAGE 1부터'],
      ['스테이지 선택', '#1f78d1', () => { G.scene = 'select'; G.page = Math.floor((sd.unlocked - 1) / 20); }],
      ['무한 생존 모드', '#b8571f', () => startPlay('endless', 8), '최고 기록 ' + sd.endlessBest + '보드'],
      ['일일 도전', '#7a3fd1', () => startPlay('daily', 30), sd.dailyDone === U.todayKey() ? '오늘 보상 수령 완료' : '클리어 시 아이템 3종 +1'],
      ['설정', '#3a4f72', () => { G.overlay = 'settings'; }],
      ['도움말', '#3a4f72', () => { G.overlay = 'help'; }],
    ];
    list.forEach((it, i) => {
      const col = G.landscape ? i % 2 : 0;
      const row = G.landscape ? Math.floor(i / 2) : i;
      btn({ x: colX[col], y: by + row * (bh + gap), w: bw, h: bh }, it[0], { color: it[1], size: G.landscape ? 24 : 26, sub: it[3] }, it[2]);
    });
    // footer stats
    const fy = G.LH - (G.landscape ? 34 : 60);
    const totalStars = Object.values(sd.stars).reduce((a, b) => a + b, 0);
    ui.text(ctx, '★ ' + totalStars + '   ·   최고 콤보 ' + sd.bestCombo + '   ·   최고 점수 ' + U.fmt(sd.bestScore) + '   ·   아이템 ⏱' + sd.items.time + ' 🐢' + sd.items.slow + ' 🎫' + sd.items.coupon, cx, fy, 17, '#ffe8a0', 'center', true);
    ui.text(ctx, 'v' + HP.VERSION + ' · Graphics: Kenney Puzzle Pack 2 (CC0)', cx, G.LH - 12, 12, 'rgba(150,180,220,0.5)', 'center');
  }

  function drawSelect() {
    const W = G.LW, sd = HP.save.data;
    ui.text(ctx, '스테이지 선택', W / 2, 60, 40, '#e9fbff', 'center', true);
    btn({ x: 16, y: 30, w: 100, h: 56 }, '◀ 뒤로', { color: '#3a4f72', size: 20 }, () => { G.scene = 'title'; });
    const totalStars = Object.values(sd.stars).reduce((a, b) => a + b, 0);
    ui.text(ctx, '★ ' + totalStars, W - 20, 60, 22, '#ffd23f', 'right', true);
    const cols = G.landscape ? 10 : 5, rows = G.landscape ? 2 : 4;
    const per = 20;
    G.page = Math.min(G.page, Math.ceil(MAX_STAGE / per) - 1);
    const gw = G.landscape ? 1180 : 660;
    const cell = gw / cols;
    const sx = (W - gw) / 2, sy = G.landscape ? 150 : 170;
    const ch = G.landscape ? 190 : 200;
    for (let i = 0; i < per; i++) {
      const lv = G.page * per + i + 1;
      const col = i % cols, row = Math.floor(i / cols);
      const r = { x: sx + col * cell + 6, y: sy + row * ch * (G.landscape ? 1 : 0.95), w: cell - 12, h: (G.landscape ? ch : ch * 0.95) - 16 };
      const locked = lv > sd.unlocked;
      const st = sd.stars[lv] || 0;
      const tier = lv === 80 ? '#c08a10' : lv === 75 ? '#11a866' : lv <= 5 ? '#1f9a6a' : lv <= 15 ? '#1f78d1' : lv <= 30 ? '#7a3fd1' : '#c0392b';
      btn(r, locked ? '🔒' : String(lv), { color: locked ? '#2a3550' : tier, size: 34, disabled: locked, sub: locked ? '' : '★'.repeat(st) + '☆'.repeat(3 - st), subColor: '#ffd23f' }, () => startPlay('campaign', lv));
    }
    const py = G.LH - (G.landscape ? 90 : 160);
    btn({ x: W / 2 - 250, y: py, w: 140, h: 60 }, '◀ 이전', { color: '#3a4f72', disabled: G.page <= 0, size: 22 }, () => G.page--);
    ui.text(ctx, (G.page * per + 1) + ' ~ ' + (G.page * per + per), W / 2, py + 28, 24, '#fff', 'center', true);
    btn({ x: W / 2 + 110, y: py, w: 140, h: 60 }, '다음 ▶', { color: '#3a4f72', disabled: G.page >= Math.min(Math.ceil(MAX_STAGE / per) - 1, Math.floor((sd.unlocked - 1) / per)), size: 22 }, () => G.page++);
    const legend = '1~30 기본 · 31~64 복합 장애물 · 65~80 경사·수문·보너스·보스';
    ui.text(ctx, legend, W / 2, py - 30, 16, '#a8d8ff', 'center');
  }

  // ------------------------------------------------------------------
  // Overlays
  // ------------------------------------------------------------------
  function dim() {
    ctx.save();
    ctx.fillStyle = 'rgba(0,5,15,0.72)';
    ctx.fillRect(-10, -10, G.LW + 20, G.LH + 20);
    ctx.restore();
    zone({ x: -10, y: -10, w: G.LW + 20, h: G.LH + 20 }, () => {});
  }
  function modal(w, h) {
    const r = { x: (G.LW - w) / 2, y: (G.LH - h) / 2, w, h };
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, '#13305a');
    g.addColorStop(1, '#0a1a33');
    ui.panel(ctx, r.x, r.y, r.w, r.h, 22, g, 'rgba(110,220,255,0.7)', 2.5);
    return r;
  }
  function drawPause() {
    dim();
    const r = modal(G.landscape ? 640 : 560, G.mouse ? 590 : 470);
    ui.text(ctx, '일시정지', r.x + r.w / 2, r.y + 50, 36, '#fff', 'center', true);
    const p = G.play;
    const bx = r.x + 50, bw = r.w - 100;
    btn({ x: bx, y: r.y + 100, w: bw, h: 62 }, '계속하기', { color: '#11a866', size: 24 }, () => { G.overlay = null; p.hexa.paused = false; });
    btn({ x: bx, y: r.y + 176, w: bw, h: 62 }, '다시 시작', { color: '#1f78d1', size: 24 }, () => { startPlay(p.mode, p.mode === 'endless' ? 8 : p.level); });
    btn({ x: bx, y: r.y + 252, w: bw, h: 62 }, '도움말', { color: '#3a4f72', size: 24 }, () => { G.overlay = 'help'; });
    btn({ x: bx, y: r.y + 328, w: bw, h: 62 }, '메인 메뉴', { color: '#8a2a3a', size: 24 }, () => { G.play = null; G.scene = 'title'; G.overlay = null; });
    if (G.mouse) {
      ui.text(ctx, 'PC 단축키', r.x + r.w / 2, r.y + 420, 16, '#ffe066', 'center', true);
      wrapText('1~8 상점 구매 · Q/E·휠 회전 · 우클릭 회수 · S 판매 · Z/X/C 아이템 · F 빨리 흘리기 · Space 즉시 방류 · H 도움말 · Esc 일시정지 · F11 전체화면', r.x + r.w / 2, r.y + 450, r.w - 50, 15, '#cfe6ff');
    }
    ui.text(ctx, '다시 시작하면 골드 0부터 새로 시작합니다', r.x + r.w / 2, r.y + r.h - 24, 14, '#a8d8ff', 'center');
  }
  function drawRestart() {
    dim();
    const r = modal(480, 340);
    ui.text(ctx, '스테이지 다시 시작?', r.x + r.w / 2, r.y + 54, 30, '#fff', 'center', true);
    ui.text(ctx, '골드 0 · 빈 인벤토리로 처음부터', r.x + r.w / 2, r.y + 100, 18, '#a8d8ff', 'center');
    const p = G.play;
    btn({ x: r.x + 50, y: r.y + 140, w: r.w - 100, h: 70 }, '↻ 다시 시작', { color: '#c0602a', size: 26 }, () => startPlay(p.mode, p.mode === 'endless' ? 8 : p.level));
    btn({ x: r.x + 50, y: r.y + 230, w: r.w - 100, h: 70 }, '취소', { color: '#3a4f72', size: 24 }, () => { G.overlay = null; });
  }
  function drawIntro() {
    const p = G.play;
    if (!p || !p.intros || !p.intros.length) { G.overlay = null; return; }
    dim();
    const it = p.intros[Math.min(G.introPage || 0, p.intros.length - 1)];
    const r = modal(Math.min(600, G.LW - 30), 560);
    const cx = r.x + r.w / 2, iy = r.y + 210, cs = 110;
    ctx.save(); ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 20;
    ui.panel(ctx, cx - 70, r.y + 22, 140, 40, 20, '#ffb020');
    ctx.restore();
    ui.text(ctx, 'NEW!', cx, r.y + 43, 24, '#3a2000', 'center', true);
    ui.text(ctx, it.title, cx, r.y + 100, 30, '#fff', 'center', true, r.w - 40);
    const pulse = 0.5 + 0.5 * Math.sin(G.time * 6);
    const cell = (c, x) => {
      const px = x - cs / 2, py = iy - cs / 2;
      ui.panel(ctx, px + 2, py + 2, cs - 4, cs - 4, 10, 'rgba(24,46,80,0.95)', 'rgba(100,180,255,0.3)');
      p.drawCellKind(c, 0, 0, px, py, x, iy, cs, pulse);
      if (c.pipe) {
        ui.drawPipe(ctx, c.pipe.type, c.pipe.rot, x, iy, cs * 0.98, {});
        if (c.kind === 'oneway') p.drawArrow(x, iy, cs, c.dir);
        else if (c.pipe.fixed) {
          ctx.save(); ctx.fillStyle = '#c9d3e6';
          [[0.14, 0.14], [0.86, 0.14], [0.14, 0.86], [0.86, 0.86]].forEach(([a, bb]) => { ctx.beginPath(); ctx.arc(px + cs * a, py + cs * bb, cs * 0.045, 0, 7); ctx.fill(); });
          ctx.restore();
        }
      }
    };
    if (it.badge) {
      ctx.save(); ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 24;
      ui.panel(ctx, cx - 120, iy - 50, 240, 100, 20, 'rgba(60,40,0,0.85)', '#ffd23f', 3);
      ctx.restore();
      ui.text(ctx, it.badge, cx, iy, 40, '#ffe066', 'center', true);
    } else if (it.cell) cell(it.cell, cx);
    else if (it.pair) {
      const n = it.pair.length, gap = n === 1 ? 170 : 130;
      it.pair.forEach((col, i) => {
        const x = cx + (i - (n - 1) / 2) * gap;
        if (n === 1) {
          cell({ kind: 'key', keyColor: col }, x - 85);
          ui.text(ctx, '→', x, iy, 40, '#fff', 'center', true);
          cell({ kind: 'lock', lockColor: col }, x + 85);
        } else {
          drawKey(x, iy - 42, 44, KEY_COLORS[col].c, 1);
          ui.text(ctx, '↓', x, iy - 4, 26, '#fff', 'center', true);
          const sc = 70;
          ui.panel(ctx, x - sc / 2, iy + 14, sc, sc, 10, 'rgba(25,15,45,0.92)', KEY_COLORS[col].c, 3);
          ctx.save(); ctx.fillStyle = KEY_COLORS[col].c; ui.rr(ctx, x - 12, iy + 46, 24, 20, 4); ctx.fill();
          ctx.strokeStyle = KEY_COLORS[col].c; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, iy + 44, 8, Math.PI, 0); ctx.stroke(); ctx.restore();
        }
      });
    } else if (it.pipe) {
      const x0 = it.sinks || it.sources ? cx - 90 : cx;
      ui.drawPipe(ctx, it.pipe, 0, x0, iy, cs, {});
      if (it.pipe !== 'bridge' && it.pipe !== 'golden') ui.drawDirs(ctx, HP.CATALOG[it.pipe].mask, x0, iy, cs, '#5ff2ff');
      if (it.sinks) { p.drawSink({ id: 0, dir: 3 }, cx + 60, iy - 40, 70); p.drawSink({ id: 1, dir: 3 }, cx + 130, iy + 40, 70); }
      if (it.sources) { p.drawSource({ dir: 1 }, cx + 60, iy - 40, 70); p.drawSource({ dir: 1 }, cx + 130, iy + 40, 70); }
    }
    wrapText(it.desc, cx, r.y + 320, r.w - 70, 19, '#dbeeff');
    const last = (G.introPage || 0) >= p.intros.length - 1;
    btn({ x: r.x + 60, y: r.y + r.h - 86, w: r.w - 120, h: 64 }, last ? '알겠어요!' : '다음 ▶', { color: '#11a866', size: 24 }, () => {
      HP.save.data.introSeen[it.id] = true;
      HP.save.write();
      if (!last) { G.introPage++; return; }
      p.intros = [];
      G.overlay = null;
      p.hexa.paused = false;
    });
  }
  function drawNewGame() {
    dim();
    const r = modal(520, 400);
    ui.text(ctx, '새로 시작', r.x + r.w / 2, r.y + 54, 34, '#ff8090', 'center', true);
    wrapText('모든 스테이지 진행, 별, 아이템이 초기화되고 STAGE 1부터 시작합니다. (설정은 유지)', r.x + r.w / 2, r.y + 110, r.w - 70, 19, '#dbeeff');
    btn({ x: r.x + 50, y: r.y + 200, w: r.w - 100, h: 72 }, '초기화하고 새로 시작', { color: '#c0392b', size: 24 }, () => {
      const keep = Object.assign({}, HP.save.data.settings);
      HP.save.reset();
      HP.save.data.settings = keep;
      HP.save.data.tutorialSeen = true;
      HP.save.write();
      applySettings();
      G.helpOnStart = true;
      startPlay('campaign', 1);
    });
    btn({ x: r.x + 50, y: r.y + 290, w: r.w - 100, h: 70 }, '취소', { color: '#3a4f72', size: 24 }, () => { G.overlay = null; });
  }
  function drawResult() {
    const p = G.play, R = p.result;
    dim();
    const r = modal(560, R.win ? 600 : 480);
    const t = p.resultT;
    ui.text(ctx, R.win ? (p.mode === 'endless' ? '보드 클리어!' : '스테이지 성공!') : p.mode === 'endless' ? '생존 종료' : '실패...', r.x + r.w / 2, r.y + 52, 40, R.win ? '#7fffb0' : '#ff8090', 'center', true);
    let y = r.y + 110;
    if (R.win) {
      for (let i = 0; i < 3; i++) {
        const k = U.clamp((t - 0.2 - i * 0.25) * 4, 0, 1);
        const on = i < R.stars;
        const sx = r.x + r.w / 2 + (i - 1) * 90;
        const s = on ? 70 * U.easeOutBack(k) : 60;
        if (on && k > 0) ui.sprite(ctx, 'p_gold_star', sx, y + 10, s);
        else ui.sprite(ctx, 'p_white_star', sx, y + 10, 60, 0, 0.18);
      }
      y += 70;
      ui.text(ctx, '파이프에 쓴 골드 ' + R.used + 'G / 최소 ' + R.min + 'G · ' + R.time + '초', r.x + r.w / 2, y, 17, '#a8d8ff', 'center');
      y += 36;
      R.lines.forEach((l) => {
        ui.text(ctx, l[0], r.x + 40, y, 18, '#dbeeff', 'left', false, r.w - 170);
        ui.text(ctx, l[1] + 'G', r.x + r.w - 40, y, 20, '#ffe066', 'right', true);
        y += 32;
      });
      if (R.item) { ui.text(ctx, '아이템 획득: ' + R.item, r.x + r.w / 2, y, 18, '#d4b0ff', 'center', true); y += 30; }
      if (R.daily) { ui.text(ctx, '일일 도전 보상: 아이템 3종 +1', r.x + r.w / 2, y, 18, '#d4b0ff', 'center', true); y += 30; }
      if (R.score) { ui.text(ctx, (R.newBest ? '최고 점수 갱신! ' : '점수 ') + U.fmt(R.score), r.x + r.w / 2, y, 18, '#ffb347', 'center', true); y += 30; }
    } else {
      const why = R.why === 'leak' ? '물이 새어 나갔습니다! 물이 오기 전에 빨간 점(열린 끝)에 파이프를 이으세요.' : R.why === 'trap' ? '물이 함정에 빠졌습니다! 소용돌이 칸을 피해서 돌아가세요.' : '물이 도착지에 닿지 못했습니다.';
      wrapText(why, r.x + r.w / 2, y + 10, r.w - 60, 20, '#ffd0d0');
      y += 80;
      if (p.mode === 'endless') {
        ui.text(ctx, '클리어 보드: ' + R.endless + (R.newBest ? '  (최고 기록!)' : ''), r.x + r.w / 2, y, 22, '#ffe066', 'center', true); y += 36;
      } else ui.text(ctx, '팁: 물이 멈추면(빨간 원) 그 칸에 바로 파이프를 놓으세요!', r.x + r.w / 2, y, 16, '#a8d8ff', 'center');
    }
    const by = r.y + r.h - 150;
    const bw = (r.w - 80 - 20) / 2;
    if (R.win && p.mode === 'campaign' && R.allClear) {
      ui.text(ctx, '🏆 전 스테이지 클리어! 축하합니다!', r.x + r.w / 2, by - 24, 24, '#ffd23f', 'center', true, r.w - 40);
      btn({ x: r.x + 40, y: by, w: r.w - 80, h: 64 }, '🏆 엔딩 · 타이틀로', { color: '#c08a10', size: 24 }, () => { G.scene = 'title'; G.play = null; G.overlay = null; });
    } else if (R.win && p.mode === 'campaign') {
      btn({ x: r.x + 40, y: by, w: r.w - 80, h: 64 }, '다음 스테이지 ▶', { color: '#11a866', size: 26 }, () => startPlay('campaign', p.level + 1));
    } else if (R.win && p.mode === 'endless') {
      btn({ x: r.x + 40, y: by, w: r.w - 80, h: 64 }, '다음 보드 ▶', { color: '#11a866', size: 26 }, () => p.nextEndless());
    } else {
      btn({ x: r.x + 40, y: by, w: r.w - 80, h: 64 }, '다시 도전', { color: '#1f78d1', size: 26 }, () => startPlay(p.mode, p.mode === 'endless' ? 8 : p.level));
    }
    btn({ x: r.x + 40, y: by + 76, w: bw, h: 56 }, p.mode === 'campaign' ? '스테이지 선택' : '다시 하기', { color: '#3a4f72', size: 20 }, () => {
      if (p.mode === 'campaign') { G.scene = 'select'; G.play = null; G.overlay = null; } else startPlay(p.mode, p.mode === 'endless' ? 8 : p.level);
    });
    btn({ x: r.x + 60 + bw, y: by + 76, w: bw, h: 56 }, '메인 메뉴', { color: '#3a4f72', size: 20 }, () => { G.scene = 'title'; G.play = null; G.overlay = null; });
  }
  function wrapText(str, x, y, maxW, size, color) {
    str = HP.tr(str);
    ctx.font = '600 ' + size + 'px ' + ui.FONT;
    const words = str.split(' ');
    let line = '', ly = y;
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) {
        ui.text(ctx, line, x, ly, size, color, 'center');
        line = w;
        ly += size * 1.4;
      } else line = test;
    }
    if (line) ui.text(ctx, line, x, ly, size, color, 'center');
    return ly;
  }
  const WATER_STEP = 0.15; // each water-speed step = ±15%
  HP.waterMult = function () { return 1 + WATER_STEP * (HP.save.data.settings.waterLv || 0); };
  function drawSettings() {
    dim();
    const s = HP.save.data.settings;
    const land = G.landscape;
    const r = modal(land ? 980 : 560, land ? 560 : 740);
    ui.text(ctx, '설정', r.x + r.w / 2, r.y + 46, 34, '#fff', 'center', true);
    const colW = land ? (r.w - 120) / 2 : r.w - 80;
    const colX = land ? [r.x + 40, r.x + 80 + colW] : [r.x + 40, r.x + 40];
    let y0 = r.y + 92, y1 = land ? r.y + 92 : 0;
    const opts = [['sfx', '효과음'], ['music', '배경음악'], ['vibe', '진동'], ['hints', '헥사 힌트 (초반)']];
    opts.forEach(([k, label]) => {
      btn({ x: colX[0], y: y0, w: colW, h: 56 }, label + ' : ' + (s[k] ? 'ON' : 'OFF'), { color: s[k] ? '#11a866' : '#4a5a7a', size: 21 }, () => {
        s[k] = !s[k];
        applySettings();
        HP.save.write();
      });
      y0 += 66;
    });
    if (!land) y1 = y0 + 6;
    const stepper = (key, label, valText, y) => {
      const x = colX[1];
      ui.panel(ctx, x, y, colW, 64, 14, 'rgba(10,25,50,0.8)', 'rgba(120,200,255,0.35)');
      ui.text(ctx, label, x + 16, y + 32, 19, '#dbeeff', 'left', true, colW * 0.36);
      const v = s[key] || 0;
      btn({ x: x + colW - 214, y: y + 6, w: 58, h: 52 }, '−', { color: '#3a4f72', size: 30, disabled: v <= -3 }, () => { s[key] = Math.max(-3, v - 1); applySettings(); HP.save.write(); });
      ui.text(ctx, valText(v), x + colW - 110, y + 32, 19, v === 0 ? '#ffffff' : v > 0 ? '#ffb347' : '#7fe3ff', 'center', true, 92);
      btn({ x: x + colW - 64, y: y + 6, w: 58, h: 52 }, '+', { color: '#3a4f72', size: 30, disabled: v >= 3 }, () => { s[key] = Math.min(3, v + 1); applySettings(); HP.save.write(); });
    };
    stepper('waterLv', '💧 물 이동 속도', (v) => (v === 0 ? '기본' : (v > 0 ? '+' : '') + v + ' (' + Math.round((1 + WATER_STEP * v) * 100) + '%)'), y1);
    stepper('priceLv', '🪙 파이프 가격', (v) => (HP.CATALOG.straight.price + v) + 'G' + (v === 0 ? ' (기본)' : ''), y1 + 74);
    let y2 = y1 + 152;
    btn({ x: colX[1], y: y2, w: colW, h: 56 }, (s.lang === 'en' ? '🌐 Language: English' : '🌐 언어: 한국어'), { color: '#1f6f8a', size: 20 }, () => {
      s.lang = s.lang === 'en' ? 'ko' : 'en';
      applySettings();
      HP.save.write();
    });
    y2 += 66;
    btn({ x: colX[1], y: y2, w: colW, h: 52 }, G.resetArm ? '정말 초기화? (다시 탭)' : '진행 상황 초기화', { color: '#8a2a3a', size: 19 }, () => {
      if (!G.resetArm) { G.resetArm = true; setTimeout(() => (G.resetArm = false), 3000); return; }
      HP.save.reset(); G.resetArm = false; applySettings();
    });
    btn({ x: r.x + r.w / 2 - 150, y: r.y + r.h - 82, w: 300, h: 62 }, '닫기', { color: '#1f78d1', size: 22 }, () => { G.overlay = G.scene === 'play' ? 'pause' : null; });
  }
  function drawLedger() {
    dim();
    const r = modal(Math.min(620, G.LW - 30), Math.min(820, G.LH - 60));
    const econ = G.play ? G.play.econ : { gold: 0, ledger: [] };
    ui.text(ctx, '이번 스테이지 골드 내역', r.x + r.w / 2, r.y + 44, 30, '#ffe066', 'center', true);
    ui.text(ctx, '보유 ' + U.fmt(econ.gold) + 'G', r.x + r.w / 2, r.y + 80, 18, '#fff', 'center');
    const lines = econ.ledger.slice(0, Math.floor((r.h - 200) / 30));
    let y = r.y + 120;
    if (!lines.length) ui.text(ctx, '아직 내역이 없습니다', r.x + r.w / 2, y + 20, 18, '#a8d8ff', 'center');
    for (const l of lines) {
      const d = new Date(l.t);
      const ts = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      ui.text(ctx, ts, r.x + 24, y, 14, '#7f98b8', 'left');
      ui.text(ctx, l.r, r.x + 80, y, 16, '#dbeeff', 'left', false, r.w - 210);
      ui.text(ctx, (l.a > 0 ? '+' : '') + l.a, r.x + r.w - 24, y, 18, l.a > 0 ? '#7fffb0' : '#ff8090', 'right', true);
      y += 30;
    }
    btn({ x: r.x + 60, y: r.y + r.h - 76, w: r.w - 120, h: 58 }, '닫기', { color: '#1f78d1', size: 22 }, () => { G.overlay = null; });
  }
  const HELP = [
    ['① 골드 0에서 시작', '매 스테이지는 골드 0, 빈 인벤토리로 시작합니다. 헥사 퍼즐의 빈 칸을 탭하면 NEXT 블록이 놓이고, 같은 색 3개 이상이 이어지면 터지며 골드! 첫 성공은 항상 파이프 1개 값 이상을 줍니다. 콤보·빠른 제거는 보너스, 헛수가 6번 쌓이면 돌 블록이 생깁니다.'],
    ['② 골드로 파이프 구매', '상점 카드를 탭하면 구매, 길게 누르면 미리보기. 하늘색 점은 연결 방향, 빨간 숫자는 부족한 골드입니다. 할인 이벤트를 노리고, 아껴 쓰면 별 3개!'],
    ['③ 배치 · 회전 · 회수 · 판매', '인벤토리 파이프를 보드로 끌어다 놓거나 선택 후 칸을 탭. 인벤토리에서 다시 탭하면 회전, 보드의 파이프를 탭해도 회전. 길게 누르면 회수(무료 3회), 판매는 50% 환급(교체 쿠폰은 100%).'],
    ['④ 10초 뒤 물이 출발!', '카운트다운이 끝나면 물이 천천히 파이프를 따라 흐릅니다. 노란 점선 = 곧 물이 올 칸, 빨간 원 = 열린 끝에서 물이 멈춘 곳 — 시간 안에 파이프를 이으면 계속 흐르고, 못 이으면 누수 실패! 흐르는 동안에도 헥사와 구매가 가능합니다. 경로를 다 이으면 [빨리 흘리기 ▶▶]로 물을 빠르게 보낼 수 있어요.'],
    ['⑤ 장애물과 아이템', '바위·막힌 파이프는 돌아가기, 얼음은 골드로 깨기, 함정 소용돌이는 피하기, 화살표 칸은 한 방향만, 빗금 누수구역은 대기 시간이 짧아요. 아이템: 시간정지 15초 · 감속 50% · 교체 쿠폰.'],
    ['⑥ 열쇠와 자물쇠', '자물쇠는 물길이 꼭 지나야 하는 길목에 있어요. 열쇠는 점선 테두리의 열쇠 칸에 파이프를 놓고, 출발지부터 이어진 파이프 라인이 그 칸을 지나가야 얻습니다. 열쇠를 얻은 뒤 자물쇠를 탭하면 열려요. 점선이 열쇠와 자물쇠를 이어 줘요. 색깔 자물쇠는 같은 색 열쇠로만 열립니다.'],
  ];
  function drawHelp() {
    dim();
    const r = modal(Math.min(640, G.LW - 30), G.landscape ? 640 : 820);
    G.helpPage = G.helpPage || 0;
    const [title, body] = HELP[G.helpPage];
    ui.text(ctx, '게임 방법 ' + (G.helpPage + 1) + '/' + HELP.length, r.x + r.w / 2, r.y + 40, 18, '#7fe3ff', 'center', true);
    ui.text(ctx, title, r.x + r.w / 2, r.y + 90, 30, '#fff', 'center', true, r.w - 40);
    // illustration
    const iy = r.y + (G.landscape ? 200 : 230);
    const cx = r.x + r.w / 2;
    if (G.helpPage === 0) {
      const h = G.play ? G.play.hexa : new HP.HexaPuzzle({ rng: HP.RNG(1), colors: 3 });
      [-1, 0, 1].forEach((q, i) => h.drawHexTile(ctx, cx + q * 70, iy, 34, 0, i < 2 ? 1 : 0.35 + 0.65 * (Math.floor(G.time * 2) % 2)));
      ui.sprite(ctx, 'coin', cx + 150, iy, 50);
    } else if (G.helpPage === 1) {
      ['straight', 'cornerR', 'tee', 'cross'].forEach((t, i) => { ui.drawPipe(ctx, t, 0, cx + (i - 1.5) * 110, iy, 96, {}); ui.drawDirs(ctx, HP.CATALOG[t].mask, cx + (i - 1.5) * 110, iy, 96); });
    } else if (G.helpPage === 2) {
      ui.drawPipe(ctx, 'cornerR', Math.floor(G.time) % 4, cx - 80, iy, 110, {});
      ui.text(ctx, '탭 = 회전', cx - 80, iy + 75, 18, '#7ff', 'center', true);
      ui.drawPipe(ctx, 'straight', 1, cx + 90, iy, 110, {});
      ui.text(ctx, '길게 = 회수', cx + 90, iy + 75, 18, '#ffb060', 'center', true);
    } else if (G.helpPage === 3) {
      const w = (G.time * 0.8) % 4;
      ['straight', 'straight', 'straight'].forEach((t, i) => ui.drawPipe(ctx, t, 1, cx + (i - 1) * 100, iy, 100, { water: U.clamp(w - i, 0, 1), entry: 3 }));
    } else if (G.helpPage === 5) {
      const s = 84;
      ui.drawPipe(ctx, 'straight', 1, cx - 190, iy, s, { water: 1, entry: 3 });
      ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ui.rr(ctx, cx - 140, iy - 42, 84, 84, 10); ctx.stroke(); ctx.restore();
      ui.drawPipe(ctx, 'straight', 1, cx - 98, iy, s, { water: U.clamp((G.time % 3) - 0.5, 0, 1), entry: 3 });
      drawKey(cx - 120, iy - 22, 30, '#ffd23f', 1);
      ui.text(ctx, '→', cx - 10, iy, 40, '#fff', 'center', true);
      [['#ffd23f', 70], ['#ff5a6a', 170]].forEach(([col, dx]) => {
        ctx.save(); ui.panel(ctx, cx + dx - 40, iy - 40, 80, 80, 10, 'rgba(25,15,45,0.92)', col, 3);
        ctx.fillStyle = col; ui.rr(ctx, cx + dx - 14, iy - 2, 28, 22, 4); ctx.fill();
        ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx + dx, iy - 4, 9, Math.PI, 0); ctx.stroke(); ctx.restore();
      });
      ui.text(ctx, '같은 색만!', cx + 120, iy + 60, 16, '#ffe066', 'center', true);
    } else {
      ui.sprite(ctx, 'gem_stone', cx - 160, iy, 80);
      ctx.save(); ctx.fillStyle = 'rgba(210,245,255,0.85)'; ui.rr(ctx, cx - 95, iy - 40, 80, 80, 10); ctx.fill(); ctx.restore();
      ui.text(ctx, '얼음', cx - 55, iy, 18, '#0b4a7a', 'center', true);
      ctx.save(); ctx.fillStyle = 'rgba(40,20,70,0.9)'; ui.rr(ctx, cx + 5, iy - 40, 80, 80, 10); ctx.fill(); ctx.restore();
      ui.text(ctx, '🔒', cx + 45, iy, 30, '#fff', 'center');
      ctx.save(); ctx.translate(cx + 150, iy); ctx.rotate(-G.time * 2.5); ctx.strokeStyle = 'rgba(220,140,255,0.9)'; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, 12 + i * 10, i, i + 3.5); ctx.stroke(); }
      ctx.restore();
    }
    wrapText(body, r.x + r.w / 2, iy + (G.landscape ? 110 : 130), r.w - 70, 20, '#dbeeff');
    const by = r.y + r.h - 86;
    btn({ x: r.x + 30, y: by, w: 150, h: 60 }, '◀ 이전', { color: '#3a4f72', size: 20, disabled: G.helpPage === 0 }, () => G.helpPage--);
    if (G.helpPage < HELP.length - 1) btn({ x: r.x + r.w - 52, y: r.y + 14, w: 40, h: 40 }, '✕', { color: '#3a4f72', size: 18 }, () => {
      G.helpPage = 0; HP.save.data.tutorialSeen = true; HP.save.write(); G.overlay = null; if (G.play) G.play.hexa.paused = false;
    });
    const last = G.helpPage === HELP.length - 1;
    btn({ x: r.x + r.w - 230, y: by, w: 200, h: 60 }, last ? '시작하기!' : '다음 ▶', { color: last ? '#11a866' : '#1f78d1', size: 22 }, () => {
      if (!last) return G.helpPage++;
      G.helpPage = 0;
      HP.save.data.tutorialSeen = true;
      HP.save.write();
      G.overlay = null;
      if (G.play) G.play.hexa.paused = false;
    });
  }

  function applySettings() {
    const s = HP.save.data.settings;
    HP.audio.sfxOn = s.sfx;
    HP.audio.musicOn = s.music;
    HP.lang = s.lang === 'en' ? 'en' : 'ko';
    HP.priceOffset = s.priceLv || 0;
    if (G.play && G.play.flow) G.play.flow.speed = G.play.stage.flowSpeed * HP.waterMult();
    document.documentElement.lang = HP.lang;
  }

  // ------------------------------------------------------------------
  // Input
  // ------------------------------------------------------------------
  let downPos = null;
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    HP.audio.init();
    G.mouse = e.pointerType === 'mouse';
    if (e.button === 2) {
      // PC: right-click a board pipe = pick it up
      const p = toLogical(e);
      if (G.scene === 'play' && G.play && !G.overlay) {
        const c = G.play.cellAt(p.x, p.y);
        if (c && G.play.board.cell(c.x, c.y).pipe) G.play.pickup(c.x, c.y);
        else if (G.play.selected) { G.play.selected = null; HP.audio.play('click'); }
      }
      return;
    }
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    const p = toLogical(e);
    G.pointer.x = p.x; G.pointer.y = p.y; G.pointer.down = true;
    downPos = p;
    G.dragging = false;
    G.dragCandidate = null;
    G.consumeTap = false;
    if (G.scene === 'play' && !G.overlay && G.play) G.play.pointerDown(p.x, p.y);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = toLogical(e);
    G.pointer.x = p.x; G.pointer.y = p.y;
    G.mouse = e.pointerType === 'mouse';
    if (G.mouse) {
      let hand = G.btns.some((b) => !b.disabled && U.inRect(p.x, p.y, b.r));
      if (!hand && G.scene === 'play' && G.play && !G.overlay) hand = !!G.play.cellAt(p.x, p.y) || !!(G.play.hexa.hit && G.play.hexa.hit(p.x, p.y));
      canvas.style.cursor = G.dragging ? 'grabbing' : hand ? 'pointer' : 'default';
    }
    if (G.scene === 'play' && G.play && !G.overlay) {
      G.play.hexa.pointerMove(p.x, p.y);
      if (G.pointer.down && G.dragCandidate && !G.dragging && Math.hypot(p.x - downPos.x, p.y - downPos.y) > 12) {
        G.dragging = true;
        G.play.startDrag(G.dragCandidate.type);
      }
      if (G.play.longPress && downPos && Math.hypot(p.x - downPos.x, p.y - downPos.y) > 14) G.play.longPress = null;
    }
  });
  function endPointer(e, cancel) {
    const p = toLogical(e);
    G.pointer.down = false;
    if (cancel) { if (G.play) G.play.drag = null; G.dragging = false; return; }
    if (G.dragging && G.play) {
      G.dragging = false;
      G.play.dropDrag(p.x, p.y);
      return;
    }
    if (G.play) G.play.longPress = null;
    if (G.consumeTap) { G.consumeTap = false; return; }
    if (!downPos || Math.hypot(p.x - downPos.x, p.y - downPos.y) > 18) return;
    if (hitButton(p.x, p.y)) return;
    if (G.scene === 'play' && !G.overlay && G.play) G.play.tap(p.x, p.y);
  }
  canvas.addEventListener('pointerup', (e) => { if (e.button === 2) return; endPointer(e, false); });
  canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
  canvas.addEventListener('pointerleave', () => { if (G.play) G.play.hexa.hover = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // PC: mouse wheel rotates the pipe under the cursor (or the selected inventory pipe)
  let wheelT = 0;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (G.scene !== 'play' || !G.play || G.overlay) return;
    const now = performance.now();
    if (now - wheelT < 120) return;
    wheelT = now;
    const P = G.play, p = toLogical(e);
    const c = P.cellAt(p.x, p.y);
    if (c && P.board.cell(c.x, c.y).pipe && P.selected !== 'cap') {
      const sel = P.tool; P.tool = 'place'; P.tapBoard(c.x, c.y); P.tool = sel;
    } else if (P.selected) { P.selRot = (P.selRot + (e.deltaY < 0 ? 3 : 1)) % 4; HP.audio.play('rotate'); }
  }, { passive: false });
  G.toggleFullscreen = function () {
    const d = document, el = d.documentElement;
    const fs = d.fullscreenElement || d.webkitFullscreenElement;
    try {
      if (fs) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    } catch (err) {}
  };
  G.canFullscreen = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  document.addEventListener('fullscreenchange', () => setTimeout(resize, 60));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F11' || (e.altKey && e.key === 'Enter')) { e.preventDefault(); G.toggleFullscreen(); return; }
    if (G.scene !== 'play' || !G.play) return;
    if (e.key === ' ') e.preventDefault();
    const P = G.play;
    if (!G.overlay) {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= HP.SHOP_ORDER.length) { P.buy(HP.SHOP_ORDER[n - 1]); return; }
      const k = e.key.toLowerCase();
      if (k === 'q' && P.selected) { P.selRot = (P.selRot + 3) % 4; HP.audio.play('rotate'); }
      if (k === 'e' && P.selected) { P.selRot = (P.selRot + 1) % 4; HP.audio.play('rotate'); }
      if (k === 'z') P.useItem('time');
      if (k === 'x') P.useItem('slow');
      if (k === 'c') P.useItem('coupon');
      if (k === 's') P.sellSelected();
      if (k === 'h') { G.overlay = 'help'; G.helpPage = 0; }
    }
    if (e.key === 'r' || e.key === 'R') { if (G.play.selected) { G.play.selRot = (G.play.selRot + 1) % 4; HP.audio.play('rotate'); } }
    if (e.key === 'Escape') G.overlay = G.overlay ? null : 'pause';
    if (e.key === ' ' && G.play.phase === 'ready') G.play.readyT = Math.min(G.play.readyT, 0.01);
    if (e.key === 'f' || e.key === 'F') G.play.fastFlow();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && G.scene === 'play' && G.play && !G.overlay) G.overlay = 'pause';
  });
  window.addEventListener('resize', resize);
  // iOS/Android: toolbars, rotation and the address bar change the viewport after the event fires
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => { setTimeout(resize, 120); setTimeout(resize, 500); });
  window.addEventListener('pageshow', () => setTimeout(resize, 50));

  // ------------------------------------------------------------------
  // Main loop
  // ------------------------------------------------------------------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    G.time += dt;
    if (G.scene === 'play' && G.play) {
      if (G.overlay && G.overlay !== 'result') G.play.hexa.paused = true;
      else if (!G.play.result) G.play.hexa.paused = false;
      G.play.update(dt);
    }
    fx.update(dt);
    drawBackground();
    const sh = fx.shake ? (Math.random() - 0.5) * fx.shake : 0;
    ctx.setTransform(G.scale, 0, 0, G.scale, G.ox + sh * G.scale, G.oy + sh * G.scale);
    G.btns = [];
    if (G.scene === 'loading') {
      ui.text(ctx, 'HEXA PIPE', G.LW / 2, G.LH / 2 - 40, 60, '#e9fbff', 'center', true);
      ui.panel(ctx, G.LW / 2 - 200, G.LH / 2 + 20, 400, 20, 10, 'rgba(255,255,255,0.1)');
      ui.panel(ctx, G.LW / 2 - 200, G.LH / 2 + 20, 400 * G.loadP, 20, 10, '#2bc4ff');
    } else if (G.scene === 'title') {
      drawTitle();
      fx.draw(ctx);
    } else if (G.scene === 'select') {
      drawSelect();
    } else if (G.scene === 'play' && G.play) {
      G.play.draw();
    }
    if (G.overlay === 'pause') drawPause();
    else if (G.overlay === 'result') drawResult();
    else if (G.overlay === 'settings') drawSettings();
    else if (G.overlay === 'ledger') drawLedger();
    else if (G.overlay === 'help') drawHelp();
    else if (G.overlay === 'restart') drawRestart();
    else if (G.overlay === 'newgame') drawNewGame();
    else if (G.overlay === 'intro') drawIntro();
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------
  // Boot
  // ------------------------------------------------------------------
  HP.save.load();
  applySettings();
  resize();
  requestAnimationFrame(frame);
  HP.loadAssets((p) => (G.loadP = p), () => {
    G.scene = 'title';
  });
  G.startPlay = startPlay;
})();
