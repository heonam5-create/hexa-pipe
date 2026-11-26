/* Sound module: synthesized SFX + light procedural BGM (no external audio files needed) */
(function () {
  'use strict';
  const HP = window.HP;
  const A = (HP.audio = { ctx: null, master: null, sfxOn: true, musicOn: true, musicTimer: null, step: 0 });

  A.init = function () {
    if (A.ctx) {
      if (A.ctx.state === 'suspended') A.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    A.ctx = new AC();
    A.master = A.ctx.createGain();
    A.master.gain.value = 0.5;
    A.master.connect(A.ctx.destination);
    A.musicGain = A.ctx.createGain();
    A.musicGain.gain.value = 0.12;
    A.musicGain.connect(A.master);
    A.startMusic();
  };

  function tone(freq, dur, type, vol, slideTo, delay, dest) {
    if (!A.ctx) return;
    const t0 = A.ctx.currentTime + (delay || 0);
    const o = A.ctx.createOscillator();
    const g = A.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.3, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(dest || A.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, filterFreq, delay) {
    if (!A.ctx) return;
    const t0 = A.ctx.currentTime + (delay || 0);
    const len = Math.floor(A.ctx.sampleRate * dur);
    const buf = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = A.ctx.createBufferSource();
    src.buffer = buf;
    const f = A.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = filterFreq || 1200;
    const g = A.ctx.createGain();
    g.gain.value = vol || 0.2;
    src.connect(f);
    f.connect(g);
    g.connect(A.master);
    src.start(t0);
  }

  A.play = function (name, p) {
    if (!A.ctx || !A.sfxOn) return;
    p = p || 0;
    switch (name) {
      case 'place': tone(520, 0.08, 'triangle', 0.25, 380); break;
      case 'pop': {
        const base = 440 * Math.pow(1.12, Math.min(p, 10));
        tone(base, 0.12, 'square', 0.12, base * 2);
        tone(base * 1.5, 0.18, 'sine', 0.2, base * 3, 0.04);
        noise(0.15, 0.15, 3000);
        break;
      }
      case 'coin': tone(1320, 0.07, 'square', 0.08); tone(1760, 0.12, 'square', 0.08, null, 0.06); break;
      case 'buy': tone(660, 0.06, 'triangle', 0.2); tone(990, 0.1, 'triangle', 0.2, null, 0.06); break;
      case 'error': tone(180, 0.18, 'sawtooth', 0.15, 120); break;
      case 'rotate': tone(300, 0.05, 'triangle', 0.18, 420); break;
      case 'pipe': tone(220, 0.1, 'triangle', 0.3, 160); noise(0.06, 0.1, 800); break;
      case 'pickup': tone(400, 0.1, 'triangle', 0.2, 600); break;
      case 'sell': tone(900, 0.06, 'square', 0.08); tone(700, 0.1, 'square', 0.08, null, 0.05); break;
      case 'warn': tone(880, 0.12, 'square', 0.12); break;
      case 'count': tone(p ? 1046 : 784, 0.18, 'square', 0.16); break;
      case 'water': noise(0.5, 0.18, 600); tone(150, 0.4, 'sine', 0.2, 90); break;
      case 'flow': noise(0.12, 0.05, 500 + Math.random() * 300); break;
      case 'leak': noise(0.6, 0.3, 1800); tone(200, 0.4, 'sawtooth', 0.12, 80); break;
      case 'sink': tone(784, 0.1, 'sine', 0.25); tone(1175, 0.2, 'sine', 0.25, null, 0.08); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.22, null, i * 0.1)); break;
      case 'lose': [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'sawtooth', 0.12, null, i * 0.13)); break;
      case 'overflow': tone(300, 0.5, 'sawtooth', 0.15, 60); noise(0.4, 0.2, 400); break;
      case 'event': tone(988, 0.08, 'square', 0.1); tone(1318, 0.15, 'square', 0.1, null, 0.08); break;
      case 'click': tone(700, 0.04, 'triangle', 0.12); break;
      case 'item': tone(600, 0.25, 'sine', 0.2, 1200); break;
    }
  };

  // Light ambient arpeggio loop
  const SCALE = [0, 3, 7, 10, 12, 15, 19];
  A.startMusic = function () {
    if (A.musicTimer || !A.ctx) return;
    A.musicTimer = setInterval(() => {
      if (!A.musicOn || !A.ctx || A.ctx.state !== 'running') return;
      const chord = [57, 53, 48, 55][Math.floor(A.step / 16) % 4];
      const n = chord + SCALE[(A.step * 5 + Math.floor(A.step / 3)) % SCALE.length];
      const f = 440 * Math.pow(2, (n - 69) / 12);
      tone(f, 0.35, 'sine', 0.5, null, 0, A.musicGain);
      if (A.step % 8 === 0) tone(f / 4, 1.2, 'triangle', 0.6, null, 0, A.musicGain);
      A.step++;
    }, 220);
  };

  A.vibrate = function (ms) {
    if (HP.save && HP.save.data.settings.vibe && navigator.vibrate) navigator.vibrate(ms);
  };
})();
