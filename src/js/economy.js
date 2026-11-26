/* Gold economy, pipe catalog, shop & inventory */
(function () {
  'use strict';
  const HP = window.HP;

  // Base connection masks are bit flags: N=1, E=2, S=4, W=8
  // spriteRot: quarter-turns applied to the sprite so its drawing matches `mask` at rot 0.
  HP.CATALOG = {
    straight: { id: 'straight', name: '직선형', mask: 5, sprite: 'straight', spriteRot: 0, price: 18, unlock: 1, desc: '위↔아래 직선 연결' },
    cornerL: { id: 'cornerL', name: '좌회전형', mask: 12, sprite: 'corner', spriteRot: 1, price: 18, unlock: 1, desc: '아래에서 들어와 왼쪽으로' },
    cornerR: { id: 'cornerR', name: '우회전형', mask: 6, sprite: 'corner', spriteRot: 0, price: 18, unlock: 1, desc: '아래에서 들어와 오른쪽으로' },
    cap: { id: 'cap', name: '막음 마개', mask: 0, sprite: 'cap', spriteRot: 0, price: 10, unlock: 10, desc: '배치된 파이프의 새는 구멍 1개 차단', tool: true },
    tee: { id: 'tee', name: 'T자형', mask: 14, sprite: 'tee', spriteRot: 0, price: 26, unlock: 16, desc: '세 방향으로 물을 나눔' },
    cross: { id: 'cross', name: '십자형', mask: 15, sprite: 'cross', spriteRot: 0, price: 32, unlock: 31, desc: '네 방향 모두 연결' },
    golden: { id: 'golden', name: '황금 파이프', mask: 0, sprite: 'golden', spriteRot: 0, price: 62, unlock: 15, desc: '주변 파이프에 자동으로 맞춰 연결 (희귀)', rare: true },
    bridge: { id: 'bridge', name: '교차 연결형', mask: 15, sprite: 'bridge', spriteRot: 0, price: 38, unlock: 40, desc: '두 물길이 섞이지 않고 교차 (특수)' },
  };
  HP.SHOP_ORDER = ['straight', 'cornerL', 'cornerR', 'tee', 'cross', 'cap', 'golden', 'bridge'];

  // limit = uses per stage
  HP.ITEMS = {
    time: { id: 'time', name: '시간 +15초', short: '시간+15', price: 40, limit: 1, desc: '물 흐름을 15초 동안 멈춤' },
    slow: { id: 'slow', name: '물 감속', short: '물 감속', price: 25, limit: 2, desc: '20초 동안 물 속도 50%' },
    coupon: { id: 'coupon', name: '교체 할인', short: '교체할인', price: 12, limit: 2, desc: '다음 판매(교체) 시 100% 환급' },
  };

  class Economy {
    // Every stage gets a fresh Economy: gold 0, empty inventory (items may be shared with the save).
    constructor(opts) {
      this.persist = !!opts.persistItems;
      this.gold = opts.gold || 0;
      this.inv = {};
      this.items = opts.items || { time: 0, slow: 0, coupon: 0 };
      this.ledger = [];
      this.itemUses = {};
      this.level = 1;
      this.discount = null; // {type, t}
      this.couponActive = false;
      this.resetStageStats();
      this.listeners = [];
    }
    resetStageStats() {
      this.stageSpent = 0;
      this.stageEarned = 0;
      this.pickupsFree = 3;
      this.itemUses = {};
    }
    // pipe prices are flat on every stage (basic pipe = 18G); the settings offset moves them ±3G
    priceMult() {
      return 1;
    }
    basePrice(type) {
      // HP.priceOffset: player setting, -3..+3 coins per pipe
      return Math.max(1, Math.round(HP.CATALOG[type].price * this.priceMult()) + (HP.priceOffset || 0));
    }
    price(type) {
      const p = this.basePrice(type);
      if (this.discount && this.discount.type === type) return Math.max(1, Math.round(p * 0.6));
      return p;
    }
    sellValue(type) {
      return this.couponActive ? this.basePrice(type) : Math.floor(this.basePrice(type) * 0.5);
    }
    isUnlocked(type, maxLevel) {
      return HP.CATALOG[type].unlock <= maxLevel;
    }
    log(a, r) {
      this.ledger.unshift({ t: Date.now(), a: a, g: this.gold, r: r });
      if (this.ledger.length > 80) this.ledger.length = 80;
    }
    sync() {
      if (this.persist) HP.save.touch();
    }
    earn(amount, reason) {
      amount = Math.round(amount);
      if (amount <= 0) return 0;
      this.gold += amount;
      this.stageEarned += amount;
      if (this.persist) HP.save.data.totalEarned += amount;
      this.log(amount, reason);
      this.sync();
      return amount;
    }
    spend(amount, reason) {
      amount = Math.round(amount);
      if (this.gold < amount) return false;
      this.gold -= amount;
      this.stageSpent += amount;
      this.log(-amount, reason);
      this.sync();
      return true;
    }
    buy(type) {
      const p = this.price(type);
      if (!this.spend(p, HP.CATALOG[type].name + ' 구매')) return false;
      this.addInv(type, 1);
      return true;
    }
    sell(type) {
      if (!this.takeInv(type)) return 0;
      const v = this.sellValue(type);
      const used = this.couponActive;
      this.couponActive = false;
      this.gold += v;
      this.stageSpent -= Math.min(this.stageSpent, v);
      this.log(v, HP.CATALOG[type].name + ' 재활용' + (used ? ' (쿠폰 100%)' : ' (50%)'));
      this.sync();
      return v;
    }
    count(type) {
      return this.inv[type] || 0;
    }
    addInv(type, n) {
      this.inv[type] = (this.inv[type] || 0) + n;
      this.sync();
    }
    takeInv(type) {
      if (!this.inv[type]) return false;
      this.inv[type]--;
      if (this.inv[type] <= 0) delete this.inv[type];
      this.sync();
      return true;
    }
    buyItem(id) {
      const it = HP.ITEMS[id];
      if (!this.spend(it.price, it.name + ' 구매')) return false;
      this.items[id] = (this.items[id] || 0) + 1;
      this.sync();
      return true;
    }
    usesLeft(id) {
      return HP.ITEMS[id].limit - (this.itemUses[id] || 0);
    }
    useItem(id) {
      if (!this.items[id] || this.usesLeft(id) <= 0) return false;
      this.items[id]--;
      this.itemUses[id] = (this.itemUses[id] || 0) + 1;
      this.sync();
      return true;
    }
  }
  HP.Economy = Economy;
})();
