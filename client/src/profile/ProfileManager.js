import { driverName } from '../shared/DriverName.js';
import { VEHICLE_IDS } from '../shared/Constants.js';

const STORAGE_KEY = 'citywreck_profile_v1';

export const UPGRADE_KEYS = ['engine', 'armor', 'bumper', 'nitro', 'handling'];
export const UPGRADE_LABELS = {
  engine: 'موتور',
  armor: 'زره',
  bumper: 'سپر ضربه‌گیر',
  nitro: 'نیترو',
  handling: 'فرمان‌پذیری'
};

/**
 * Generates a short random player identifier.
 * @returns {string}
 */
function makePlayerId() {
  return 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/**
 * Creates a default per-car upgrade object (0..5).
 * @returns {Record<string, number>}
 */
function defaultUpgrades() {
  return { engine: 0, armor: 0, bumper: 0, nitro: 0, handling: 0 };
}

/**
 * Manages persistent player profile, currency, XP, career stats,
 * and per-vehicle 5-stat upgrades in localStorage.
 */
export class ProfileManager {
  constructor() {
    this.switchAccount(null);
  }

  switchAccount(account) {
    this.account = account;
    this.key = account ? STORAGE_KEY + ':' + account.name : STORAGE_KEY;
    this.data = this._load();
    if (account) this.data.name = account.name;
  }

  /** @returns {object} */
  _createDefault() {
    const upgrades = {};
    for (const id of VEHICLE_IDS) upgrades[id] = defaultUpgrades();
    return {
      id: makePlayerId(),
      name: 'راننده ' + Math.floor(100 + Math.random() * 899),
      carId: VEHICLE_IDS[0],
      color: '#ff2e7a',
      xp: 0,
      level: 1,
      coins: 500,
      stats: {
        matches: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        bestScore: 0
      },
      upgrades
    };
  }

  /** @returns {object} */
  _load() {
    const base = this._createDefault();
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      const merged = {
        ...base,
        ...parsed,
        stats: { ...base.stats, ...(parsed.stats || {}) },
        upgrades: { ...base.upgrades }
      };
      for (const id of VEHICLE_IDS) {
        merged.upgrades[id] = {
          ...defaultUpgrades(),
          ...((parsed.upgrades && parsed.upgrades[id]) || {})
        };
      }
      if (!VEHICLE_IDS.includes(merged.carId)) merged.carId = VEHICLE_IDS[0];
      merged.name = driverName(merged.name) || base.name;
      return merged;
    } catch {
      return base;
    }
  }

  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.data));
    } catch {
      // ignore quota errors
    }
  }

  /** @param {string} name */
  setName(name) {
    const clean = driverName(name);
    if (!clean || this.account) return false;
    this.data.name = clean;
    this.save();
    return true;
  }

  /** @param {string} carId */
  setCar(carId) {
    if (VEHICLE_IDS.includes(carId)) {
      this.data.carId = carId;
      this.save();
    }
  }

  /** @param {string} color */
  setColor(color) {
    if (/^#[0-9a-f]{6}$/i.test(color)) {
      this.data.color = color;
      this.save();
    }
  }

  /**
   * Returns upgrade object for the given car (defaults to selected car).
   * @param {string} [carId]
   * @returns {Record<string, number>}
   */
  getUpgrades(carId = this.data.carId) {
    if (!this.data.upgrades[carId]) this.data.upgrades[carId] = defaultUpgrades();
    return { ...this.data.upgrades[carId] };
  }

  /**
   * Cost to upgrade a stat from `currentLevel` to `currentLevel + 1`.
   * @param {number} currentLevel
   * @returns {number}
   */
  getUpgradeCost(currentLevel) {
    if (currentLevel >= 5) return 0;
    return 150 + currentLevel * 125;
  }

  /**
   * Purchases one upgrade level for a car stat if affordable.
   * @param {string} carId
   * @param {string} statKey
   * @returns {boolean}
   */
  upgradeStat(carId, statKey) {
    if (!VEHICLE_IDS.includes(carId) || !UPGRADE_KEYS.includes(statKey)) return false;
    const up = this.data.upgrades[carId] || (this.data.upgrades[carId] = defaultUpgrades());
    const lv = up[statKey] || 0;
    if (lv >= 5) return false;
    const cost = this.getUpgradeCost(lv);
    if (this.data.coins < cost) return false;
    this.data.coins -= cost;
    up[statKey] = lv + 1;
    this.save();
    return true;
  }

  /**
   * Records match outcome and awards XP and coins.
   * @param {{ won?: boolean, kills?: number, score?: number, rank?: number, dead?: boolean }} summary
   * @returns {{ coinsEarned: number, xpEarned: number, leveledUp: boolean }}
   */
  recordMatch(summary = {}) {
    const won = !!summary.won;
    const kills = Math.max(0, summary.kills || 0);
    const score = Math.max(0, Math.round(summary.score || 0));

    const coinsEarned = (won ? 200 : 60) + kills * 35 + Math.floor(score * 0.1);
    const xpEarned = (won ? 180 : 75) + kills * 40 + Math.floor(score * 0.15);

    this.data.stats.matches += 1;
    if (won) this.data.stats.wins += 1;
    this.data.stats.kills += kills;
    if (summary.dead) this.data.stats.deaths += 1;
    if (score > this.data.stats.bestScore) this.data.stats.bestScore = score;

    this.data.coins += coinsEarned;
    this.data.xp += xpEarned;

    let leveledUp = false;
    while (this.data.xp >= this.data.level * 300) {
      this.data.xp -= this.data.level * 300;
      this.data.level += 1;
      leveledUp = true;
    }

    this.save();
    return { coinsEarned, xpEarned, leveledUp };
  }

  /**
   * Returns a safe summary payload for network room joins.
   * @returns {object}
   */
  toPlayerInfo() {
    return {
      token: this.account?.token,
      id: this.data.id,
      name: this.data.name,
      carId: this.data.carId,
      color: this.data.color,
      level: this.data.level,
      upgrades: this.getUpgrades(this.data.carId)
    };
  }
}
