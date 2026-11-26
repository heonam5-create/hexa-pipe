/* Pipe board logic: cells, pipes, obstacles, connection checks, live water flow, stage generator
   Cell kinds:
     empty      – buildable
     rock       – ① fixed obstacle, nothing can be built
     blocked    – ② blocked (rusted) pipe, blocks water, cannot be removed
     leakzone   – ③ leak zone: buildable, but water leaks instantly at any open end here
     ice        – ④ breakable obstacle: pay gold to break, then buildable
     lock       – ⑤ locked section (lockColor): tap with a same-colour key to open
     key        – key zone (keyColor): buildable; a key is collected when the pipeline passes through it
     trap       – ⑥ trap: buildable, but water entering here is lost -> fail
     oneway     – ⑦ one-way pipe (fixed): water may pass only in its arrow direction
     crack      – pipe placed here becomes permanent
     source / sink
*/
(function () {
  'use strict';
  const HP = window.HP;
  const { DIRS, opp, bit, rotMask, maskDirs } = HP;

  // ------------------------------------------------------------------
  // Board
  // ------------------------------------------------------------------
  class Board {
    constructor(stage) {
      this.w = stage.w;
      this.h = stage.h;
      this.cells = stage.cells.map((row) => row.map((c) => JSON.parse(JSON.stringify(c))));
      this.sources = stage.sources.map((s) => Object.assign({}, s));
      this.sinks = stage.sinks.map((s) => Object.assign({}, s));
    }
    inB(x, y) {
      return x >= 0 && y >= 0 && x < this.w && y < this.h;
    }
    cell(x, y) {
      return this.inB(x, y) ? this.cells[y][x] : null;
    }
    staticOpen(x, y) {
      const c = this.cell(x, y);
      if (!c) return 0;
      if (c.kind === 'source' || c.kind === 'sink') return bit(c.dir);
      if (!c.pipe) return 0;
      if (c.pipe.type === 'golden') return 0;
      return rotMask(HP.CATALOG[c.pipe.type].mask, c.pipe.rot) & ~(c.pipe.cap || 0);
    }
    openings(x, y) {
      const c = this.cell(x, y);
      if (!c) return 0;
      if (c.pipe && c.pipe.type === 'golden') {
        let m = 0;
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
          const n = this.cell(nx, ny);
          if (!n) continue;
          if (n.pipe && n.pipe.type === 'golden') m |= bit(d);
          else if (this.staticOpen(nx, ny) & bit(opp(d))) m |= bit(d);
        }
        return m & ~(c.pipe.cap || 0);
      }
      return this.staticOpen(x, y);
    }
    // Can water enter cell (x,y) through its `side`?
    accepts(x, y, side) {
      const c = this.cell(x, y);
      if (!c) return false;
      if (c.kind === 'source' || c.kind === 'blocked' || c.kind === 'rock') return false;
      if (c.kind === 'sink') return side === c.dir;
      if (c.kind === 'oneway') return side === opp(c.dir);
      if (!c.pipe) return false;
      return !!(this.openings(x, y) & bit(side));
    }
    canBuild(x, y) {
      const c = this.cell(x, y);
      return !!c && !c.pipe && (c.kind === 'empty' || c.kind === 'crack' || c.kind === 'leakzone' || c.kind === 'trap' || c.kind === 'key' || c.kind === 'slope' || c.kind === 'gate');
    }
    place(x, y, type, rot) {
      if (!this.canBuild(x, y)) return false;
      const c = this.cells[y][x];
      c.pipe = { type, rot: rot || 0, cap: 0, fixed: false, locked: c.kind === 'crack' };
      return true;
    }
    canRotate(x, y) {
      const c = this.cell(x, y);
      return !!(c && c.pipe && !c.pipe.locked && c.kind !== 'oneway' && c.pipe.type !== 'golden' && c.pipe.type !== 'cross' && c.pipe.type !== 'bridge');
    }
    rotate(x, y) {
      if (!this.canRotate(x, y)) return false;
      const p = this.cells[y][x].pipe;
      p.rot = (p.rot + 1) % 4;
      p.cap = rotMask(p.cap, 1);
      return true;
    }
    canRemove(x, y) {
      const c = this.cell(x, y);
      return !!(c && c.pipe && !c.pipe.fixed && !c.pipe.locked);
    }
    remove(x, y) {
      if (!this.canRemove(x, y)) return null;
      const t = this.cells[y][x].pipe.type;
      this.cells[y][x].pipe = null;
      return t;
    }
    leakDirs(x, y) {
      const c = this.cell(x, y);
      if (!c || !c.pipe) return [];
      return maskDirs(this.openings(x, y)).filter((d) => !this.accepts(x + DIRS[d][0], y + DIRS[d][1], opp(d)) && !(this.cell(x + DIRS[d][0], y + DIRS[d][1]) || {}).pipe);
    }
    applyCap(x, y, dir) {
      const c = this.cell(x, y);
      if (!c || !c.pipe) return false;
      if (dir == null) {
        const leaks = maskDirs(this.openings(x, y)).filter((d) => !this.accepts(x + DIRS[d][0], y + DIRS[d][1], opp(d)));
        if (!leaks.length) return false;
        dir = leaks[0];
      }
      c.pipe.cap |= bit(dir);
      return true;
    }
    exitDirs(x, y, entry) {
      const c = this.cell(x, y);
      if (c.kind === 'source') return [c.dir];
      if (c.kind === 'sink') return [];
      if (c.kind === 'oneway') return [c.dir];
      if (c.pipe && c.pipe.type === 'bridge') return entry >= 0 ? [opp(entry)] : [];
      return maskDirs(this.openings(x, y)).filter((d) => d !== entry);
    }
    fillKey(x, y, entry) {
      const c = this.cell(x, y);
      if (c.pipe && c.pipe.type === 'bridge') return x + ',' + y + (entry % 2 === 0 ? 'v' : 'h');
      return x + ',' + y;
    }
    // Instant traversal: live connection preview + solvability checks
    traverse() {
      const visited = new Set(), cells = new Set(), sinks = new Set(), leaks = [], traps = [], dist = {};
      const q = this.sources.map((s) => ({ x: s.x, y: s.y, entry: -1, d: 0 }));
      while (q.length) {
        const it = q.shift();
        const key = this.fillKey(it.x, it.y, it.entry);
        if (visited.has(key)) continue;
        visited.add(key);
        cells.add(it.x + ',' + it.y);
        if (dist[it.x + ',' + it.y] == null) dist[it.x + ',' + it.y] = it.d;
        const c = this.cell(it.x, it.y);
        if (c.kind === 'sink') { sinks.add(c.id); continue; }
        if (c.kind === 'trap') { traps.push({ x: it.x, y: it.y }); continue; }
        for (const d of this.exitDirs(it.x, it.y, it.entry)) {
          const nx = it.x + DIRS[d][0], ny = it.y + DIRS[d][1];
          if (!this.accepts(nx, ny, opp(d))) leaks.push({ x: it.x, y: it.y, d });
          else q.push({ x: nx, y: ny, entry: opp(d), d: it.d + 1 });
        }
      }
      return { cells, sinks, leaks, traps, dist, complete: leaks.length === 0 && traps.length === 0 && sinks.size === this.sinks.length };
    }
  }
  HP.Board = Board;

  // ------------------------------------------------------------------
  // Live water flow. Water advances through connected pipes; at an open end it
  // STALLS for a short grace time — build the next pipe in time to keep it going.
  // ------------------------------------------------------------------
  class Flow {
    constructor(board, speed, onEvent, opts) {
      opts = opts || {};
      this.b = board;
      this.speed = speed;
      this.grace = opts.grace || 2.5;
      this.onEvent = onEvent || function () {};
      this.fronts = [];
      this.stalls = [];
      this.filled = new Map();
      this.wet = new Set();
      this.sinksReached = new Set();
      this.done = false;
      this.result = null;
      this.time = 0;
      this.freeze = 0; // seconds water is halted (item)
      this.slow = 0; // seconds water runs at 50% (item)
      this.traveled = 0; // cells travelled by the furthest front
    }
    start() {
      for (const s of this.b.sources) {
        const key = s.x + ',' + s.y;
        const f = { x: s.x, y: s.y, entry: -1, t: 0.5, key, d: 0 };
        this.filled.set(key, f);
        this.wet.add(key);
        this.fronts.push(f);
      }
    }
    isWet(x, y) {
      return this.wet.has(x + ',' + y);
    }
    effSpeed() {
      return this.speed * (this.fast ? Flow.FAST : this.slow > 0 ? 0.5 : 1);
    }
    graceAt(x, y) {
      const c = this.b.cell(x, y);
      return c && c.kind === 'leakzone' ? 0.35 : this.grace;
    }
    tryExit(x, y, d, depth) {
      const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
      if (!this.b.accepts(nx, ny, opp(d))) return false;
      const ne = opp(d);
      const key = this.b.fillKey(nx, ny, ne);
      if (this.filled.has(key)) return true; // merges into existing water
      const nf = { x: nx, y: ny, entry: ne, t: 0, key, d: depth + 1 };
      this.filled.set(key, nf);
      this.wet.add(nx + ',' + ny);
      this.fronts.push(nf);
      this.onEvent('enter', nf);
      return true;
    }
    fail(why, data) {
      if (this.done) return;
      this.done = true;
      this.result = why;
      this.onEvent(why, data);
      this.onEvent('done', why);
    }
    update(dt) {
      if (this.done) return;
      if (this.freeze > 0) { this.freeze -= dt; return; }
      if (this.slow > 0) this.slow -= dt;
      this.time += dt;
      const sp = this.effSpeed();
      const moving = this.fronts;
      this.fronts = [];
      for (const f of moving) {
        const fc = this.b.cell(f.x, f.y);
        f.t += dt * sp * (fc && fc.kind === 'slope' ? Flow.SLOPE : 1);
        this.traveled = Math.max(this.traveled, f.d + Math.min(1, f.t));
        if (f.t < 1) { this.fronts.push(f); continue; }
        f.t = 1;
        const c = this.b.cell(f.x, f.y);
        if (c.kind === 'sink') {
          if (!this.sinksReached.has(c.id)) { this.sinksReached.add(c.id); this.onEvent('sink', f); }
          continue;
        }
        if (c.kind === 'trap') return this.fail('trap', f);
        for (const d of this.b.exitDirs(f.x, f.y, f.entry)) {
          if (!this.tryExit(f.x, f.y, d, f.d)) {
            const g = this.graceAt(f.x, f.y);
            const st = { x: f.x, y: f.y, d, wait: g, max: g, depth: f.d };
            this.stalls.push(st);
            this.onEvent('stall', st);
          }
        }
      }
      // stalled ends: resolved by building / rotating / capping in time, else leak
      for (let i = this.stalls.length - 1; i >= 0; i--) {
        const s = this.stalls[i];
        const c = this.b.cell(s.x, s.y);
        if (c.pipe && c.pipe.cap & bit(s.d)) { this.stalls.splice(i, 1); this.onEvent('capped', s); continue; }
        if (this.tryExit(s.x, s.y, s.d, s.depth)) { this.stalls.splice(i, 1); this.onEvent('resume', s); continue; }
        s.wait -= dt * (this.slow > 0 ? 0.5 : 1);
        if (s.wait <= 0) return this.fail('leak', s);
      }
      if (this.sinksReached.size === this.b.sinks.length) {
        this.done = true;
        this.result = 'win';
        this.onEvent('done', 'win');
        return;
      }
      if (!this.fronts.length && !this.stalls.length) this.fail('unreached', null);
    }
  }
  Flow.SLOPE = 2.5; // 경사 칸: water runs 2.5× faster through it
  Flow.FAST = 30.6; // [빨리 흘리기] multiplier (6 × 1.7 × 3)
  HP.Flow = Flow;

  // ------------------------------------------------------------------
  // Stage generator — builds the solution first, then obstacles around it,
  // verifies it with the real flow rules and tunes water speed so the stage is
  // winnable from 0 gold by playing the hexa puzzle.
  // ------------------------------------------------------------------
  const Gen = (HP.StageGen = {});
  const READY = 10; // seconds before the water starts (game.js READY_TIME)
  // target time margin (seconds) for the reference player: 5s on stage 1 → 2.5s on stage 80
  // reference player = a slightly slower-than-average 20-30s player (85% of the measured average income),
  // so most players in that range can clear every stage; faster players get a bit more room.
  Gen.REF_PACE = 0.85;
  // Water speed does NOT follow pipe prices: it is tuned as if a basic pipe cost SPEED_REF_PRICE,
  // then sped up by SPEED_BOOST. Changing prices only changes how hard it is to keep up.
  Gen.SPEED_REF_PRICE = 15;
  Gen.SPEED_BOOST = 1.1; // water +10% (time pressure)
  Gen.slack = function (level) { return 5 - 2.5 * Math.min(1, (level - 1) / 79); };

  Gen.params = function (L) {
    let w = 5, h = 5;
    if (L > 5) { w = 6; h = 6; }
    if (L > 15) { w = 6; h = 7; }
    if (L > 30) { w = 7; h = 8; }
    const bonus = L === 75, boss = L === 80; // campaign specials
    if (boss) { w = 8; h = 9; }
    const cells = w * h;
    const multi = L >= 40 && L % 5 === 0 && !bonus;
    let minLen = Math.min(Math.floor(cells * 0.38), L <= 2 ? 4 : 4 + Math.floor(L * 0.35));
    if (multi) minLen = Math.floor(minLen * 0.55);
    const R = {
      w, h,
      minDist: Math.min(w + h - 4, L <= 2 ? 3 : 3 + Math.floor(L / 4)),
      minLen,
      maxLen: minLen + 4 + Math.floor(Math.min(L, 60) / 10),
      minTurns: L <= 2 ? 1 : L <= 5 ? 2 : Math.min(multi ? 4 : 10, 2 + Math.floor(L / 4)),
      multiSource: multi,
      branches: L >= 20 && L % 3 === 0 ? (L >= 35 && L % 2 === 0 ? 2 : 1) : 0,
      rockRatio: L <= 2 ? 0 : L <= 5 ? 0.08 : L <= 15 ? 0.15 : 0.2,
      blocked: L >= 6 ? Math.min(4, 1 + Math.floor(L / 15)) : 0,
      ice: L >= 8 ? 1 + (L > 25 ? 1 : 0) + (L > 45 ? 1 : 0) : 0,
      leakzone: L >= 10 ? Math.min(3, 1 + Math.floor((L - 10) / 15)) : 0,
      // new mechanics are introduced one at a time (see HP.INTRO in game.js); locks grow slowly
      lock: L < 12 ? 0 : L < 30 ? 1 : L < 60 ? 2 : L < 100 ? 3 : 4,
      lockColors: L < 30 ? 1 : L < 60 ? 2 : 3,
      trap: L >= 18 ? Math.min(4, 1 + Math.floor((L - 18) / 12)) : 0,
      oneway: L >= 22 ? (L >= 45 ? 2 : 1) : 0,
      crack: L >= 25 ? (L >= 50 ? 2 : 1) : 0,
      fixed: L <= 2 ? 1 : L >= 6 ? Math.min(2, 1 + Math.floor(L / 30)) : 0,
      colors: L <= 9 ? 3 : L <= 24 ? 4 : L <= 44 ? 5 : 6,
      stones: L <= 5 ? 0 : Math.min(6, 1 + Math.floor(L / 10)),
      speed: Math.min(0.5, 0.15 + 0.004 * L),
      grace: Math.max(1.4, 3.2 - L * 0.03),
      slope: L >= 65 ? (boss ? 3 : 2) : 0, // 경사 칸 (L65)
      gate: L >= 70 ? (boss ? 2 : 1) : 0, // 닫히는 수문 (L70)
      bonus, boss,
    };
    if (bonus) Object.assign(R, { lock: 0, trap: 0, gate: 0, slope: 1, oneway: 0, crack: 0, branches: 0, blocked: 2, rockRatio: 0.12, leakzone: 1 });
    if (boss) Object.assign(R, { lock: 4, branches: 1 });
    return R;
  };
  // Conservative estimate of gold/sec an average player earns from the hexa puzzle
  // Hexa rewards grow faster (3%/stage) than pipe prices (1.5%/stage), so later stages can have faster water.
  // Early stages (tutorial) pay extra so beginners can afford pipes before the water arrives.
  Gen.hexMult = function (level) {
    const early = 1 + 0.6 * Math.max(0, (20 - level) / 19);
    return (1 + (level - 1) * 0.015) * (1 + (level - 1) * 0.03) * early;
  };
  // gold/sec of an average player, measured with a bot playing the real hexa puzzle at human pace (~1 move / 1.6s)
  Gen.goldRate = function (colors, level) {
    return ({ 3: 1.04, 4: 1.07, 5: 1.1, 6: 1.07 }[colors] || 1.05) * Gen.hexMult(level);
  };

  function cornerPiece(inDir, outDir) {
    const moving = opp(inDir);
    const type = outDir === (moving + 3) % 4 ? 'cornerL' : 'cornerR';
    return pieceFor(bit(inDir) | bit(outDir), type);
  }
  function pieceFor(mask, preferType) {
    const types = preferType ? [preferType] : ['straight', 'cornerR', 'tee', 'cross'];
    for (const t of types) for (let r = 0; r < 4; r++) if (rotMask(HP.CATALOG[t].mask, r) === mask) return { type: t, rot: r };
    return null;
  }
  function pieceFromDirs(dirs) {
    let mask = 0;
    dirs.forEach((d) => (mask |= bit(d)));
    if (dirs.length === 2) {
      if (dirs[0] === opp(dirs[1])) return pieceFor(mask, 'straight');
      return cornerPiece(dirs[0], dirs[1]);
    }
    if (dirs.length === 3) return pieceFor(mask, 'tee');
    return pieceFor(mask, 'cross');
  }
  function dirBetween(ax, ay, bx, by) {
    for (let d = 0; d < 4; d++) if (ax + DIRS[d][0] === bx && ay + DIRS[d][1] === by) return d;
    return -1;
  }
  const man = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

  function randomPath(rng, w, h, used, sx, sy, ex, ey, minLen, maxLen, minTurns) {
    let budget = 9000;
    const path = [];
    const seen = new Set(used);
    function dfs(x, y, prev, turns) {
      if (--budget < 0) return false;
      path.push([x, y]);
      seen.add(x + ',' + y);
      if (x === ex && y === ey) {
        if (path.length >= minLen && turns >= minTurns) return true;
      } else if (path.length < maxLen) {
        const opts = [0, 1, 2, 3].map((d) => {
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
          const dist = man(nx, ny, ex, ey);
          const needLong = path.length + 1 + dist < minLen;
          let k = (needLong ? -dist * 0.6 : dist) + rng.next() * 2.2;
          if (prev >= 0 && d !== prev && turns < minTurns) k -= 0.9;
          return { d, k };
        });
        opts.sort((a, b) => a.k - b.k);
        for (const { d } of opts) {
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen.has(nx + ',' + ny)) continue;
          if (path.length + 1 + man(nx, ny, ex, ey) > maxLen) continue;
          if (dfs(nx, ny, d, turns + (prev >= 0 && d !== prev ? 1 : 0))) return true;
        }
      }
      path.pop();
      seen.delete(x + ',' + y);
      return false;
    }
    return dfs(sx, sy, -1, 0) ? path.slice() : null;
  }

  function edgeCell(rng, w, h, side) {
    if (side === 0) return { x: rng.int(0, w - 1), y: 0, dir: 2 };
    if (side === 2) return { x: rng.int(0, w - 1), y: h - 1, dir: 0 };
    if (side === 1) return { x: w - 1, y: rng.int(0, h - 1), dir: 3 };
    return { x: 0, y: rng.int(0, h - 1), dir: 1 };
  }

  function tryRoute(rng, P, used) {
    const w = P.w, h = P.h;
    const sideA = rng.int(0, 3);
    // early stages: opposite sides; later: any other side (forces up/down detours)
    const sideB = P.minTurns <= 2 ? (sideA + 2) % 4 : (sideA + rng.int(1, 3)) % 4;
    const S = edgeCell(rng, w, h, sideA);
    const K = edgeCell(rng, w, h, sideB);
    if (used.has(S.x + ',' + S.y) || used.has(K.x + ',' + K.y)) return null;
    if (man(S.x, S.y, K.x, K.y) < P.minDist) return null;
    // avoid source & sink on the same row/column in a straight line (too easy)
    if (P.minTurns >= 2 && (S.x === K.x || S.y === K.y)) return null;
    const sx = S.x + DIRS[S.dir][0], sy = S.y + DIRS[S.dir][1];
    const ex = K.x + DIRS[K.dir][0], ey = K.y + DIRS[K.dir][1];
    const u = new Set(used);
    u.add(S.x + ',' + S.y);
    u.add(K.x + ',' + K.y);
    if (u.has(sx + ',' + sy) || u.has(ex + ',' + ey)) return null;
    const path = randomPath(rng, w, h, u, sx, sy, ex, ey, P.minLen, P.maxLen, P.minTurns);
    if (!path) return null;
    return { S, K, path };
  }

  Gen.generate = function (level, seed) {
    const P = Gen.params(level);
    for (let pass = 0; pass < 5; pass++) {
      if (pass === 1) P.branches = Math.min(P.branches, 1);
      if (pass === 2) { P.multiSource = false; P.minTurns = Math.max(1, P.minTurns - 2); }
      if (pass === 3) { P.minLen = Math.max(4, P.minLen - 3); P.minDist = Math.max(3, P.minDist - 2); }
      if (pass === 4) { P.branches = 0; P.minTurns = 1; P.minLen = 4; P.minDist = 3; }
      for (let attempt = 0; attempt < 120; attempt++) {
        const rng = HP.RNG(seed * 7919 + attempt * 104729 + level + pass * 31);
        const st = buildAttempt(rng, P, level);
        if (st) { st.seed = seed; return st; }
      }
    }
    throw new Error('stage generation failed ' + level);
  };

  function buildAttempt(rng, P, level) {
    const w = P.w, h = P.h;
    const used = new Set();
    const conn = {};
    const flowIn = {}; // cell -> direction water moves when leaving (main routes)
    const addConn = (x, y, d) => {
      const k = x + ',' + y;
      (conn[k] = conn[k] || []).includes(d) || conn[k].push(d);
    };
    const sources = [], sinks = [];
    const routes = P.multiSource ? 2 : 1;
    let mainFull = null;
    for (let r = 0; r < routes; r++) {
      let route = null;
      for (let t = 0; t < 30 && !route; t++) route = tryRoute(rng, P, used);
      if (!route) return null;
      const { S, K, path } = route;
      sources.push({ x: S.x, y: S.y, dir: S.dir, id: sources.length });
      sinks.push({ x: K.x, y: K.y, dir: K.dir, id: sinks.length });
      used.add(S.x + ',' + S.y);
      used.add(K.x + ',' + K.y);
      const full = [[S.x, S.y]].concat(path).concat([[K.x, K.y]]);
      for (let i = 1; i < full.length - 1; i++) {
        const [x, y] = full[i];
        used.add(x + ',' + y);
        addConn(x, y, dirBetween(x, y, full[i - 1][0], full[i - 1][1]));
        const out = dirBetween(x, y, full[i + 1][0], full[i + 1][1]);
        addConn(x, y, out);
        flowIn[x + ',' + y] = out;
      }
      if (!mainFull) mainFull = full;
    }
    // Branches (water split missions) -> T / cross junctions
    if (P.branches) {
      const cands = rng.shuffle(mainFull.slice(3, -2).filter(([x, y]) => {
        const c = conn[x + ',' + y];
        return c && c.length === 2 && c[0] === opp(c[1]);
      }));
      let done = false;
      for (const [x, y] of cands) {
        if (done) break;
        const c = conn[x + ',' + y];
        const perp = rng.shuffle([(c[0] + 1) % 4, (c[0] + 3) % 4]);
        const made = [];
        for (const p of perp) {
          if (made.length >= P.branches) break;
          const br = makeBranch(rng, w, h, used, x, y, p);
          if (br) made.push(br);
        }
        if (made.length === P.branches) {
          for (const br of made) {
            addConn(x, y, br.dir0);
            br.cells.forEach(([bx, by, dirs]) => dirs.forEach((d) => addConn(bx, by, d)));
            sinks.push({ x: br.K.x, y: br.K.y, dir: br.K.dir, id: sinks.length });
            used.add(br.K.x + ',' + br.K.y);
          }
          delete flowIn[x + ',' + y];
          done = true;
        } else {
          made.forEach((br) => { br.cells.forEach(([bx, by]) => used.delete(bx + ',' + by)); });
        }
      }
    }

    const cells = [];
    for (let y = 0; y < h; y++) {
      const row = [];
      for (let x = 0; x < w; x++) row.push({ kind: 'empty', pipe: null });
      cells.push(row);
    }
    sources.forEach((s) => Object.assign(cells[s.y][s.x], { kind: 'source', dir: s.dir, id: s.id }));
    sinks.forEach((s) => Object.assign(cells[s.y][s.x], { kind: 'sink', dir: s.dir, id: s.id }));

    const solution = [];
    for (const k in conn) {
      const [x, y] = k.split(',').map(Number);
      const pc = pieceFromDirs(conn[k]);
      if (!pc) return null;
      solution.push({ x, y, type: pc.type, rot: pc.rot });
    }
    const turns = solution.filter((s) => s.type === 'cornerL' || s.type === 'cornerR').length;
    if (turns < P.minTurns) return null;

    // distance of each solution cell from its source (for timing & obstacle placement)
    const test = new Board({ w, h, cells, sources, sinks });
    solution.forEach((s) => { test.cells[s.y][s.x].pipe = { type: s.type, rot: s.rot, cap: 0, fixed: true, locked: false }; });
    const tr = test.traverse();
    if (!tr.complete) return null;
    solution.forEach((s) => (s.dist = tr.dist[s.x + ',' + s.y]));

    // ---- off-path obstacles ----
    const isUsed = (x, y) => used.has(x + ',' + y);
    const free = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!isUsed(x, y)) free.push([x, y]);
    const nearPath = (x, y) => [0, 1, 2, 3].some((d) => isUsed(x + DIRS[d][0], y + DIRS[d][1]));
    // rocks: prefer the "shortcut" box between source and sink so the route must detour
    const S0 = sources[0], K0 = sinks[0];
    const inBox = (x, y) => x >= Math.min(S0.x, K0.x) && x <= Math.max(S0.x, K0.x) && y >= Math.min(S0.y, K0.y) && y <= Math.max(S0.y, K0.y);
    rng.shuffle(free);
    free.sort((a, b) => (inBox(b[0], b[1]) ? 1 : 0) - (inBox(a[0], a[1]) ? 1 : 0));
    let fi = 0;
    const nRocks = Math.floor(free.length * P.rockRatio);
    for (let i = 0; i < nRocks && fi < free.length; i++, fi++) cells[free[fi][1]][free[fi][0]].kind = 'rock';
    const rest = rng.shuffle(free.slice(fi)).sort((a, b) => (nearPath(b[0], b[1]) ? 1 : 0) - (nearPath(a[0], a[1]) ? 1 : 0));
    let ri = 0;
    for (let i = 0; i < P.trap && ri < rest.length; i++, ri++) cells[rest[ri][1]][rest[ri][0]].kind = 'trap';
    for (let i = 0; i < P.blocked && ri < rest.length; i++, ri++) cells[rest[ri][1]][rest[ri][0]] = { kind: 'blocked', pipe: null, rot: rng.int(0, 3) };

    // ---- on-path obstacles (solution passes through them; each is solvable) ----
    const sol = rng.shuffle(solution.filter((s) => s.dist >= 2));
    const taken = new Set();
    const take = (pred) => {
      const s = sol.find((q) => !taken.has(q) && pred(q));
      if (s) taken.add(s);
      return s;
    };
    for (let i = 0; i < P.oneway; i++) {
      const s = take((q) => q.type === 'straight' && flowIn[q.x + ',' + q.y] != null && q.dist >= 2);
      if (!s) break;
      const d = flowIn[s.x + ',' + s.y];
      Object.assign(cells[s.y][s.x], { kind: 'oneway', dir: d, pipe: { type: 'straight', rot: d % 2 === 0 ? 0 : 1, cap: 0, fixed: true, locked: true } });
      s.fixed = true;
    }
    // locks + matching keys. A lock sits on a CHOKEPOINT of the water route (no way around it; extra rocks are
    // added beside it if needed) and its key sits on the route before it, so the player must fetch the key first.
    const passable = (x, y, block) => {
      if (x < 0 || y < 0 || x >= w || y >= h || (block && block.x === x && block.y === y)) return false;
      const k = cells[y][x].kind;
      return k !== 'rock' && k !== 'blocked' && k !== 'trap' && k !== 'source' && k !== 'sink';
    };
    const reach = (block) => {
      const seen = new Map(), q = [];
      for (const src of sources) {
        const nx = src.x + DIRS[src.dir][0], ny = src.y + DIRS[src.dir][1];
        if (passable(nx, ny, block) && !seen.has(nx + ',' + ny)) { seen.set(nx + ',' + ny, null); q.push([nx, ny]); }
      }
      while (q.length) {
        const [x, y] = q.shift();
        for (let d = 0; d < 4; d++) {
          const nx = x + DIRS[d][0], ny = y + DIRS[d][1], k = nx + ',' + ny;
          if (!seen.has(k) && passable(nx, ny, block)) { seen.set(k, x + ',' + y); q.push([nx, ny]); }
        }
      }
      const sk = sinks.filter((t) => seen.has((t.x + DIRS[t.dir][0]) + ',' + (t.y + DIRS[t.dir][1])));
      return { seen, sinks: sk };
    };
    const makeChoke = (lk, maxRocks) => {
      const base = reach(null).sinks.length;
      const added = [];
      for (let it = 0; it <= maxRocks; it++) {
        const r = reach(lk);
        if (r.sinks.length < base) return true;
        if (!r.sinks.length) break;
        // walk back along one alternative route and wall off the free cell closest to the lock
        const t = r.sinks[0];
        let k = (t.x + DIRS[t.dir][0]) + ',' + (t.y + DIRS[t.dir][1]);
        let best = null, bd = 1e9;
        while (k) {
          const [x, y] = k.split(',').map(Number);
          if (!used.has(k) && cells[y][x].kind === 'empty') { const dd = man(x, y, lk.x, lk.y); if (dd < bd) { bd = dd; best = [x, y]; } }
          k = r.seen.get(k);
        }
        if (!best || it === maxRocks) break;
        cells[best[1]][best[0]].kind = 'rock';
        added.push(best);
      }
      added.forEach(([x, y]) => (cells[y][x].kind = 'empty'));
      return false;
    };
    for (let i = 0; i < P.lock; i++) {
      const color = i % P.lockColors;
      let placed = false;
      for (const lk of sol) {
        if (taken.has(lk) || lk.dist < 3 || lk.fixed) continue;
        if (cells[lk.y][lk.x].kind !== 'empty') continue;
        const ky = sol.find((q) => !taken.has(q) && q !== lk && q.dist >= 1 && q.dist < lk.dist - 1 && cells[q.y][q.x].kind === 'empty' && reach(lk).seen.has(q.x + ',' + q.y));
        if (!ky) continue;
        if (!makeChoke(lk, level < 30 ? 6 : 9)) continue;
        taken.add(lk); taken.add(ky);
        Object.assign(cells[lk.y][lk.x], { kind: 'lock', lockColor: color, keyAt: [ky.x, ky.y] });
        Object.assign(cells[ky.y][ky.x], { kind: 'key', keyColor: color, collected: false });
        placed = true;
        break;
      }
      if (!placed) return null;
    }
    for (let i = 0; i < P.leakzone; i++) { const s = take((q) => q.dist >= 2); if (!s) break; cells[s.y][s.x].kind = 'leakzone'; }
    for (let i = 0; i < P.ice; i++) { const s = take((q) => q.dist >= 2); if (!s) break; Object.assign(cells[s.y][s.x], { kind: 'ice', iceCost: Math.round(6 * (1 + (level - 1) * 0.015)) }); }
    for (let i = 0; i < P.crack; i++) { const s = take((q) => q.dist >= 2); if (!s) break; cells[s.y][s.x].kind = 'crack'; }
    for (let i = 0; i < P.slope; i++) { const s = take((q) => q.dist >= 2); if (!s) break; cells[s.y][s.x].kind = 'slope'; }
    const maxD = Math.max(...solution.map((q) => q.dist));
    for (let i = 0; i < P.gate; i++) { const s = take((q) => q.dist >= 2 && q.dist <= Math.max(3, maxD * 0.6)) || take((q) => q.dist >= 2); if (!s) break; cells[s.y][s.x].kind = 'gate'; }
    // pre-placed fixed pipes, wrongly rotated: rotate them before the water arrives
    let fixedPlaced = 0;
    for (const s of sol) {
      if (fixedPlaced >= P.fixed) break;
      if (taken.has(s) || s.type === 'cross' || cells[s.y][s.x].kind !== 'empty') continue;
      taken.add(s);
      cells[s.y][s.x].pipe = { type: s.type, rot: (s.rot + rng.int(1, 3)) % 4, cap: 0, fixed: true, locked: false };
      s.fixed = true;
      fixedPlaced++;
    }

    const stage = { level, w, h, cells, sources, sinks, solution };
    if (!Gen.verify(stage)) return null;

    // ---- economy & water speed tuned so it is winnable from 0 gold ----
    const mult = 1; // flat pipe prices (economy.js)
    let minGold = 0, pieces = 0;
    solution.forEach((s) => {
      if (s.fixed) return;
      pieces++;
      minGold += Math.round(HP.CATALOG[s.type].price * mult);
    });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (cells[y][x].kind === 'ice') minGold += cells[y][x].iceCost;
    stage.minGold = minGold;
    // tdist: travel time in cells — slope cells take only 1/SLOPE of a cell's time (conservative across routes)
    const slopeD = solution.filter((q) => cells[q.y][q.x].kind === 'slope').map((q) => q.dist);
    solution.forEach((q) => { q.tdist = q.dist - slopeD.filter((d) => d < q.dist).length * (1 - 1 / Flow.SLOPE); });
    stage.pieces = pieces;
    // Water speed is set from a 20-30s player's pace (Gen.goldRate = measured gold/sec of that player, hexa at ~1.6s/move):
    // for every pipe on the route, (time until the water gets there) - (time to earn + place it) >= Gen.slack(level).
    // So the margin is the same whatever the pipe prices are, and it shrinks slowly as stages go up (more tension).
    const rate = Gen.goldRate(P.colors, level) * Gen.REF_PACE * (P.bonus ? 2 : 1);
    const T = Gen.slack(level) + (P.bonus ? 3 : 0);
    const byDist = solution.slice().sort((a, b) => a.dist - b.dist);
    const refK = Gen.SPEED_REF_PRICE / HP.CATALOG.straight.price;
    let cum = 0, real = 0, acts = 0, sp = P.speed;
    for (const s of byDist) {
      const c = cells[s.y][s.x];
      if (!s.fixed) { const pr = Math.round(HP.CATALOG[s.type].price * mult); cum += pr * refK; real += pr; acts += 1.2; }
      if (c.kind === 'ice') { cum += c.iceCost; real += c.iceCost; acts += 1; }
      if (c.kind === 'lock') acts += 1;
      const need = cum / rate + acts;
      s.need = real / rate + acts; // real time to afford it (for gates)
      const den = need + T - READY - P.grace * 0.5;
      if (den > 0) sp = Math.min(sp, (s.tdist - 0.5) / den);
    }
    stage.flowSpeed = Math.max(0.04, sp) * Gen.SPEED_BOOST;
    stage.slack = T;
    // gates close before the water arrives (forces building them early) but never before a player can afford them
    for (const s of solution) {
      const c = cells[s.y][s.x];
      if (c.kind !== 'gate') continue;
      const arrive = 10 + (s.tdist - 0.5) / stage.flowSpeed;
      c.closeAt = Math.round(Math.min(arrive - 1, Math.max(s.need + T + 2, 10 + 0.6 * (arrive - 10))));
    }
    stage.bonus = P.bonus;
    stage.boss = P.boss;
    stage.designSpeed = P.speed;
    stage.grace = P.grace;
    stage.maxDist = Math.max(...Object.values(tr.dist));
    stage.estTime = Math.round(10 + stage.maxDist / stage.flowSpeed);
    stage.hexColors = P.colors;
    stage.hexStones = P.stones;
    stage.turns = turns;
    stage.mission = makeMission(rng, level, stage);
    return stage;
  }

  function makeBranch(rng, w, h, used, x, y, p) {
    const sx = x + DIRS[p][0], sy = y + DIRS[p][1];
    if (sx < 0 || sy < 0 || sx >= w || sy >= h || used.has(sx + ',' + sy)) return null;
    const L = rng.int(2, 4);
    const cells = [[sx, sy]];
    const local = new Set(used);
    local.add(sx + ',' + sy);
    let cx = sx, cy = sy;
    for (let i = 1; i < L; i++) {
      const opts = rng.shuffle([0, 1, 2, 3]).filter((d) => {
        const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
        return nx >= 0 && ny >= 0 && nx < w && ny < h && !local.has(nx + ',' + ny);
      });
      if (!opts.length) break;
      cx += DIRS[opts[0]][0];
      cy += DIRS[opts[0]][1];
      cells.push([cx, cy]);
      local.add(cx + ',' + cy);
    }
    const sinkDirs = rng.shuffle([0, 1, 2, 3]).filter((d) => {
      const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      return nx >= 0 && ny >= 0 && nx < w && ny < h && !local.has(nx + ',' + ny);
    });
    if (!sinkDirs.length) return null;
    const kd = sinkDirs[0];
    const K = { x: cx + DIRS[kd][0], y: cy + DIRS[kd][1], dir: opp(kd) };
    const full = [[x, y]].concat(cells).concat([[K.x, K.y]]);
    const out = [];
    for (let i = 1; i < full.length - 1; i++) {
      const [bx, by] = full[i];
      out.push([bx, by, [dirBetween(bx, by, full[i - 1][0], full[i - 1][1]), dirBetween(bx, by, full[i + 1][0], full[i + 1][1])]]);
      used.add(bx + ',' + by);
    }
    return { dir0: p, cells: out, K };
  }

  function makeMission(rng, level, stage) {
    const types = ['combo', 'pops', 'budget', 'noitem'];
    const t = types[rng.int(0, level < 4 ? 1 : 3)];
    if (t === 'combo') { const k = Math.min(6, 3 + Math.floor(level / 25)); return { type: t, target: k, reward: 10 + k * 3, text: '콤보 x' + k + ' 달성' }; }
    if (t === 'pops') { const k = 4 + Math.floor(level / 6); return { type: t, target: k, reward: 12 + k, text: '헥사 ' + k + '회 성공' }; }
    if (t === 'noitem') return { type: t, target: 0, reward: 20, text: '아이템 없이 클리어' };
    const k = Math.round(stage.minGold * 1.25);
    return { type: 'budget', target: k, reward: 22, text: '파이프 비용 ' + k + 'G 이하로 클리어' };
  }

  // Solvable = the solution (with ice broken & locks opened) carries water to every sink,
  // never touches a trap and respects one-way pipes.
  // Locks are opened the way a player must: build every solution pipe that is not behind a lock,
  // collect the keys the connected pipeline passes through, open locks of those colours, repeat.
  Gen.verify = function (stage) {
    const b = new Board(stage);
    const pending = [];
    for (const s of stage.solution) {
      const c = b.cells[s.y][s.x];
      if (c.kind === 'ice') c.kind = 'empty';
      if (c.kind === 'oneway') continue;
      if (c.kind === 'lock') { pending.push(s); continue; }
      c.pipe = { type: s.type, rot: s.rot, cap: 0, fixed: true, locked: false };
    }
    const keys = {};
    for (let guard = 0; guard < 20; guard++) {
      const tr = b.traverse();
      for (const k of tr.cells) {
        const [x, y] = k.split(',').map(Number);
        const c = b.cells[y][x];
        if (c.kind === 'key' && !c.collected) { c.collected = true; keys[c.keyColor] = (keys[c.keyColor] || 0) + 1; }
      }
      let opened = false;
      for (let i = pending.length - 1; i >= 0; i--) {
        const s = pending[i], c = b.cells[s.y][s.x];
        // a lock can only be opened once the pipeline touches it (an open end points at it)
        const touched = tr.leaks.some((l) => l.x + DIRS[l.d][0] === s.x && l.y + DIRS[l.d][1] === s.y);
        if (touched && keys[c.lockColor] > 0) {
          keys[c.lockColor]--;
          c.kind = 'empty';
          c.pipe = { type: s.type, rot: s.rot, cap: 0, fixed: true, locked: false };
          pending.splice(i, 1);
          opened = true;
        }
      }
      if (!opened) break;
    }
    return !pending.length && b.traverse().complete;
  };
})();
