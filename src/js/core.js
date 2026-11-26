/* HEXA PIPE: WATER RUSH - core utilities, constants, asset loader */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});

  HP.VERSION = '2.5.1';

  // ---- Direction helpers (N=0, E=1, S=2, W=3) ----
  HP.DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  HP.opp = (d) => (d + 2) % 4;
  HP.bit = (d) => 1 << d;
  HP.rotMask = function (mask, r) {
    r = ((r % 4) + 4) % 4;
    let out = 0;
    for (let d = 0; d < 4; d++) if (mask & (1 << d)) out |= 1 << ((d + r) % 4);
    return out;
  };
  HP.maskDirs = function (mask) {
    const a = [];
    for (let d = 0; d < 4; d++) if (mask & (1 << d)) a.push(d);
    return a;
  };

  // ---- Seeded RNG (mulberry32) ----
  HP.RNG = function (seed) {
    let s = seed >>> 0;
    const next = function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      next,
      int: (a, b) => a + Math.floor(next() * (b - a + 1)),
      pick: (arr) => arr[Math.floor(next() * arr.length)],
      chance: (p) => next() < p,
      shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
      },
    };
  };

  HP.util = {
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp: (a, b, t) => a + (b - a) * t,
    easeOutBack(t) {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
    inRect: (x, y, r) => r && x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h,
    fmt: (n) => Math.floor(n).toLocaleString('ko-KR'),
    todayKey() {
      const d = new Date();
      return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    },
  };

  // ---- Asset loader (works with files or with embedded data URLs) ----
  HP.ASSET_LIST = [
    'pipe_straight_empty', 'pipe_straight_full', 'pipe_straight_gold',
    'pipe_corner_empty', 'pipe_corner_full', 'pipe_corner_gold',
    'pipe_tee_empty', 'pipe_tee_full', 'pipe_tee_gold',
    'pipe_cross_empty', 'pipe_cross_full', 'pipe_cross_gold',
    'pipe_stub_empty', 'pipe_stub_full', 'pipe_stub_gold',
    'gem_blue', 'gem_red', 'gem_green', 'gem_yellow', 'gem_orange', 'gem_pink', 'gem_stone',
    'coin', 'coin_plain',
    'p_blue_burst', 'p_blue_spark', 'p_gold_spark', 'p_gold_star', 'p_white_spark', 'p_white_ring', 'p_white_star',
    'cell', 'cell_frame',
  ];
  HP.img = {};
  HP.loadAssets = function (onProgress, onDone) {
    const embed = window.HP_EMBED || null;
    let done = 0;
    const total = HP.ASSET_LIST.length;
    HP.ASSET_LIST.forEach((name) => {
      const im = new Image();
      im.onload = im.onerror = () => {
        done++;
        onProgress && onProgress(done / total);
        if (done === total) onDone();
      };
      im.src = embed && embed[name] ? embed[name] : 'assets/' + name + '.png';
      HP.img[name] = im;
    });
  };
})();
