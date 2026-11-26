/* Save / load module (localStorage, auto-save) */
(function () {
  'use strict';
  const HP = window.HP;
  const KEY = 'hexapipe_water_rush_save_v1';

  function defaults() {
    return {
      version: 1,
      gold: 40,
      inventory: {},
      items: { time: 1, slow: 1, coupon: 1 },
      unlocked: 1,
      introSeen: {},
      currentStage: 1,
      stars: {},
      bestScore: 0,
      bestCombo: 0,
      endlessBest: 0,
      dailyDone: 0,
      totalEarned: 0,
      ledger: [],
      tutorialSeen: false,
      settings: { sfx: true, music: true, vibe: true, hints: true, waterLv: 0, priceLv: 0, lang: /^ko/i.test((navigator.language || 'ko')) ? 'ko' : 'en' },
    };
  }

  const S = (HP.save = { data: defaults(), _dirty: false, _timer: null });

  S.load = function () {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        const def = defaults();
        S.data = Object.assign(def, d);
        S.data.settings = Object.assign(def.settings, d.settings || {});
        S.data.items = Object.assign({ time: 0, slow: 0, coupon: 0 }, d.items || {});
      }
    } catch (e) {
      console.warn('save load failed', e);
      S.data = defaults();
    }
    return S.data;
  };

  S.write = function () {
    try {
      localStorage.setItem(KEY, JSON.stringify(S.data));
      S._dirty = false;
    } catch (e) {
      console.warn('save failed', e);
    }
  };

  // Throttled autosave
  S.touch = function () {
    S._dirty = true;
    if (S._timer) return;
    S._timer = setTimeout(() => {
      S._timer = null;
      if (S._dirty) S.write();
    }, 600);
  };

  S.reset = function () {
    S.data = defaults();
    S.write();
  };

  window.addEventListener('visibilitychange', () => {
    if (document.hidden && S._dirty) S.write();
  });
  window.addEventListener('pagehide', () => S._dirty && S.write());
})();
