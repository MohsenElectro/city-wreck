import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * Debounced atomic JSON persistence for player stats and global leaderboard.
 * Zero native binary dependencies.
 */
export class LeaderboardStore {
  /**
   * @param {Object} [options]
   * @param {string} [options.filePath]
   * @param {number} [options.debounceMs]
   * @param {number} [options.maxEntries]
   */
  constructor(options = {}) {
    this.filePath = options.filePath || path.resolve(process.cwd(), 'data', 'leaderboard.json');
    this.debounceMs = options.debounceMs ?? 1500;
    this.maxEntries = options.maxEntries ?? 100;
    /** @type {Map<string, {name: string, score: number, wins: number, takedowns: number, matches: number, updatedAt: number}>} */
    this.entries = new Map();
    /** @type {NodeJS.Timeout|null} */
    this._saveTimer = null;
    this._writing = false;
    this._dirty = false;
  }

  /**
   * Load existing leaderboard data from disk if present.
   * @returns {Promise<void>}
   */
  async load() {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.name === 'string') {
            this.entries.set(this._normalizeKey(item.name), {
              name: item.name.slice(0, 24),
              score: Number(item.score) || 0,
              wins: Number(item.wins) || 0,
              takedowns: Number(item.takedowns) || 0,
              matches: Number(item.matches) || 0,
              updatedAt: Number(item.updatedAt) || Date.now(),
            });
          }
        }
      }
    } catch (err) {
      if (err && err.code !== 'ENOENT') {
        console.warn('[LeaderboardStore] Failed to load leaderboard:', err.message);
      }
    }
  }

  /**
   * Record a player's match result and schedule a debounced atomic write.
   * @param {Object} result
   * @param {string} result.name
   * @param {number} [result.score]
   * @param {boolean} [result.won]
   * @param {number} [result.takedowns]
   */
  recordResult({ name, score = 0, won = false, takedowns = 0 }) {
    if (!name || typeof name !== 'string') return;
    const cleanName = name.trim().slice(0, 24);
    if (!cleanName) return;

    const key = this._normalizeKey(cleanName);
    const existing = this.entries.get(key) || {
      name: cleanName,
      score: 0,
      wins: 0,
      takedowns: 0,
      matches: 0,
      updatedAt: Date.now(),
    };

    existing.name = cleanName;
    existing.score += Math.max(0, Math.round(score));
    existing.wins += won ? 1 : 0;
    existing.takedowns += Math.max(0, Math.round(takedowns));
    existing.matches += 1;
    existing.updatedAt = Date.now();

    this.entries.set(key, existing);
    this._scheduleSave();
  }

  /**
   * Return top leaderboard entries sorted by score, wins, takedowns.
   * @param {number} [limit=50]
   * @returns {Array<Object>}
   */
  getTop(limit = 50) {
    const sorted = Array.from(this.entries.values()).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.takedowns - a.takedowns;
    });
    return sorted.slice(0, Math.max(1, Math.min(limit, this.maxEntries)));
  }

  /**
   * Flush pending writes immediately (useful for graceful shutdown).
   * @returns {Promise<void>}
   */
  async flush() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    await this._writeAtomic();
  }

  /**
   * @param {string} name
   * @returns {string}
   */
  _normalizeKey(name) {
    return name.trim().toLowerCase();
  }

  _scheduleSave() {
    this._dirty = true;
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._writeAtomic().catch((err) => {
        console.warn('[LeaderboardStore] Atomic write failed:', err.message);
      });
    }, this.debounceMs);
  }

  async _writeAtomic() {
    if (this._writing || !this._dirty) return;
    this._writing = true;
    this._dirty = false;
    try {
      const dir = path.dirname(this.filePath);
      await fs.mkdir(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      const payload = JSON.stringify(this.getTop(this.maxEntries), null, 2);
      await fs.writeFile(tmpPath, payload, 'utf8');
      await fs.rename(tmpPath, this.filePath);
    } finally {
      this._writing = false;
      if (this._dirty) {
        this._scheduleSave();
      }
    }
  }
}
