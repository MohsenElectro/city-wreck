import { AdminPanel, secureGame } from './AdminPanel.js';
import { AccountPanel } from '../profile/AccountPanel.js';
import { GAME_MODES, THEMES, VEHICLE_IDS } from '../shared/Constants.js';
import { UPGRADE_KEYS, UPGRADE_LABELS } from '../profile/ProfileManager.js';
import { VEHICLE_SPECS } from '../vehicles/VehicleSpecs.js';

const COLOR_SWATCHES = ['#ff2e7a', '#5cf6ff', '#ffd76a', '#39ffb0', '#ff6b35', '#a855f7'];
const PLAYER_PRESETS = [5, 12, 32, 64, 100];

/**
 * Manages all UI screens (Lobby, Garage, Create Room, Waiting Room, Pause, Results),
 * in-game HUD telemetry updates, screen FX pulses, and kill feed.
 */
export class UIManager {
  /**
   * @param {object} profileManager
   * @param {object} callbacks
   */
  constructor(profileManager, callbacks) {
    this.profile = profileManager;
    this.cb = callbacks;
    this.overlay = document.getElementById('overlay');
    this.hud = document.getElementById('hud');
    this.boot = document.getElementById('boot');
    this.killFeedEl = document.getElementById('killFeed');
    this.comboEl = document.getElementById('comboPop');
    this.countdownEl = document.getElementById('countdown');
    this.damageFlash = document.getElementById('damageFlash');
    this.explosionFlash = document.getElementById('explosionFlash');
    this.speedLines = document.getElementById('speedLines');
    this.nitroEdge = document.getElementById('nitroEdge');

    this.hudSpeed = document.getElementById('hudSpeed');
    this.hudSpeedFill = document.getElementById('hudSpeedFill');
    this.hudNitroFill = document.getElementById('hudNitroFill');
    this.hudHpText = document.getElementById('hudHpText');
    this.hudHpFill = document.getElementById('hudHpFill');
    this.hudAbilityName = document.getElementById('hudAbilityName');
    this.hudAbilityFill = document.getElementById('hudAbilityFill');
    this.hudModeLabel = document.getElementById('hudModeLabel');
    this.hudTimer = document.getElementById('hudTimer');
    this.hudAlive = document.getElementById('hudAlive');
    this.hudDist = document.getElementById('hudDist');
    this.hudRank = document.getElementById('hudRank');
    this.hudKills = document.getElementById('hudKills');
    this.hudScore = document.getElementById('hudScore');
    this.hudProgressFill = document.getElementById('hudProgressFill');

    this.selectedMode = 'point_to_point';
    this.selectedTheme = 'neon_night';
    this.roomSettings = { maxPlayers: 12, mode: 'point_to_point', theme: 'neon_night', fillBots: true };
  }

  hideBoot() {
    if (this.boot) this.boot.classList.add('hide');
  }

  setHudVisible(visible) {
    if (this.hud) this.hud.classList.toggle('on', !!visible);
  }

  hideOverlay() {
    if (this.overlay) {
      this.overlay.classList.remove('show');
      this.overlay.innerHTML = '';
    }
  }

  _showPanel(html) {
    if (!this.overlay) return;
    this.overlay.innerHTML = html;
    this.overlay.classList.add('show');
  }

  showLobby(statusText = '') {
    this.setHudVisible(false);
    const p = this.profile.data;
    const spec = VEHICLE_SPECS[p.carId] || VEHICLE_SPECS.speedster;

    const modeCards = Object.values(GAME_MODES).map((m) => `
      <button class="card ${this.selectedMode === m.id ? 'sel' : ''}" data-mode="${m.id}">
        <div style="font-weight:900;font-size:13px">${m.label}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px">${m.shortDesc}</div>
      </button>
    `).join('');

    const themeCards = Object.values(THEMES).map((t) => `
      <button class="card ${this.selectedTheme === t.id ? 'sel' : ''}" data-theme="${t.id}">
        <div style="font-weight:800;font-size:12px">${t.label}</div>
      </button>
    `).join('');

    this._showPanel(`
      <div class="panel">
        <div class="profile-bar">
          <div class="brand">CITY<b>WRECK</b><em>3D</em></div>
          <div class="profile-meta">
            <span class="chip cyan">سطح ${p.level}</span>
            <span class="chip gold">🪙 ${p.coins}</span>
            <span class="chip">🏆 ${p.stats.wins} برد</span>
            <span class="chip">${spec?.nameFa || p.carId}</span>
          </div>
        </div>

        <div id="accountPanel"></div>
        <div style="font-size:11px;color:var(--muted);margin-top:8px">
          نام و زمان شروع بازی برای مدیر ثبت می‌شود.
          <button type="button" id="openAdmin" class="btn">مدیریت</button>
        </div>

        <div class="section-title">حالت بازی</div>
        <div class="grid-4">${modeCards}</div>

        <div class="section-title">تم محیط شهر</div>
        <div class="grid-3">${themeCards}</div>

        <div class="btn-row">
          <button class="btn primary" id="btnQuickPlay">▶ بازی سریع (آفلاین با بات)</button>
          <button class="btn cyan" id="btnCreateRoom">🌐 ساخت اتاق آنلاین (تا 100 نفر)</button>
          <button class="btn" id="btnOpenGarage">🔧 گاراژ و ارتقا</button>
        </div>

        <div class="invite-box" style="margin-top:12px;direction:rtl">
          <input id="inpRoomCode" type="text" placeholder="کد اتاق برای ورود..." style="direction:ltr;text-transform:uppercase">
          <button class="btn" id="btnJoinCode" style="height:34px;padding:0 14px">ورود به اتاق</button>
        </div>

        <div style="margin-top:10px;font-size:11px;color:var(--muted);line-height:1.7;border-top:1px solid var(--panel-border);padding-top:8px">
          <div>📱 موبایل: حرکت خودکار • لمس چپ/راست: فرمان • دکمه‌های پایین: ترمز، دریفت، نیترو، قدرت</div>
          <div>💻 سیستم: حرکت خودکار • <kbd>A/D</kbd> یا <kbd>←/→</kbd>: فرمان • <kbd>S/↓</kbd>: ترمز • <kbd>Shift</kbd>: دریفت • <kbd>Space</kbd>: نیترو • <kbd>E</kbd>: قدرت</div>
        </div>

        <div id="lobbyStatus" class="status-line"></div>
      </div>
    `);

    document.getElementById('lobbyStatus').textContent = statusText;
    const panel = new AccountPanel(this.profile, () => this.showLobby());
    panel.mount(document.getElementById('accountPanel'));
    const admin = new AdminPanel(this);
    document.getElementById('openAdmin').onclick = () => admin.open();
    if (!isSecureContext) {
      const link = document.createElement('a');
      link.className = 'btn cyan';
      link.href = secureGame;
      link.textContent = 'HTTPS';
      document.getElementById('accountPanel').append(link);
    }
    const valid = () => !panel.validate || panel.validate();

    this.overlay.querySelectorAll('[data-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedMode = el.dataset.mode;
        this.showLobby(statusText);
      });
    });
    this.overlay.querySelectorAll('[data-theme]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedTheme = el.dataset.theme;
        this.cb.onThemeChange?.(this.selectedTheme);
        this.showLobby(statusText);
      });
    });

    document.getElementById('btnQuickPlay')?.addEventListener('click', () => {
      if (!valid()) return;
      this.cb.onQuickPlay?.(this.selectedMode, this.selectedTheme);
    });
    document.getElementById('btnCreateRoom')?.addEventListener('click', () => {
      if (!valid()) return;
      this.showCreateRoom();
    });
    document.getElementById('btnOpenGarage')?.addEventListener('click', () => {
      if (!valid()) return;
      this.showGarage();
    });
    document.getElementById('btnJoinCode')?.addEventListener('click', () => {
      const code = document.getElementById('inpRoomCode')?.value?.trim();
      if (code && valid()) this.cb.onJoinRoom?.(code);
    });
    if (location.hash === '#admin') admin.open();
  }

  showGarage() {
    this.setHudVisible(false);
    const p = this.profile.data;
    const up = this.profile.getUpgrades(p.carId);

    const carCards = VEHICLE_IDS.map((id) => {
      const s = VEHICLE_SPECS[id] || { nameFa: id, ability: { nameFa: '', desc: '' } };
      return `
        <button class="card ${p.carId === id ? 'sel' : ''}" data-car="${id}">
          <div style="font-weight:900;font-size:14px">${s.nameFa || id}</div>
          <div style="font-size:11px;color:var(--accent-2);margin-top:2px">${s.ability?.nameFa || ''}</div>
          <div style="font-size:10px;color:var(--muted)">${s.ability?.desc || ''}</div>
        </button>
      `;
    }).join('');

    const swatches = COLOR_SWATCHES.map((c) => `
      <button data-color="${c}" style="width:32px;height:32px;border-radius:50%;background:${c};border:${p.color === c ? '3px solid #fff' : '1px solid #fff4'}"></button>
    `).join('');

    const upgrades = UPGRADE_KEYS.map((key) => {
      const lv = up[key] || 0;
      const cost = this.profile.getUpgradeCost(lv);
      const pips = Array.from({ length: 5 }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      return `
        <div class="card">
          <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800">
            <span>${UPGRADE_LABELS[key]}</span><span style="color:var(--accent-2)">${lv}/5</span>
          </div>
          <div class="pips">${pips}</div>
          <button class="btn" data-up="${key}" style="width:100%;height:32px;font-size:12px" ${lv >= 5 || p.coins < cost ? 'disabled' : ''}>
            ${lv >= 5 ? 'حداکثر' : `ارتقا (${cost} 🪙)`}
          </button>
        </div>
      `;
    }).join('');

    this._showPanel(`
      <div class="panel">
        <div class="profile-bar">
          <div style="font-weight:900;font-size:18px">🔧 گاراژ و ارتقای خودرو</div>
          <span class="chip gold">🪙 ${p.coins}</span>
        </div>

        <div class="section-title">انتخاب خودرو</div>
        <div class="grid-3">${carCards}</div>

        <div class="section-title">رنگ بدنه</div>
        <div style="display:flex;gap:8px;margin-bottom:10px">${swatches}</div>

        <div class="section-title">ارتقای ۵ ویژگی</div>
        <div class="grid-5">${upgrades}</div>

        <div class="btn-row">
          <button class="btn primary" id="btnGarageBack">بازگشت به لابی</button>
        </div>
      </div>
    `);

    this.overlay.querySelectorAll('[data-car]').forEach((el) => {
      el.addEventListener('click', () => {
        this.profile.setCar(el.dataset.car);
        this.cb.onCarChange?.(el.dataset.car, this.profile.data.color);
        this.showGarage();
      });
    });
    this.overlay.querySelectorAll('[data-color]').forEach((el) => {
      el.addEventListener('click', () => {
        this.profile.setColor(el.dataset.color);
        this.cb.onCarChange?.(this.profile.data.carId, el.dataset.color);
        this.showGarage();
      });
    });
    this.overlay.querySelectorAll('[data-up]').forEach((el) => {
      el.addEventListener('click', () => {
        if (this.profile.upgradeStat(this.profile.data.carId, el.dataset.up)) {
          this.showGarage();
        }
      });
    });
    document.getElementById('btnGarageBack')?.addEventListener('click', () => this.showLobby());
  }

  showCreateRoom() {
    const r = this.roomSettings;
    const presets = PLAYER_PRESETS.map((n) => `
      <button class="btn ${r.maxPlayers === n ? 'cyan' : ''}" data-preset="${n}" style="height:34px;padding:0 12px">${n}</button>
    `).join('');

    this._showPanel(`
      <div class="panel small" style="text-align:right">
        <div style="font-weight:900;font-size:18px;margin-bottom:10px">🌐 ساخت اتاق آنلاین</div>

        <div class="field">
          <label>حداکثر بازیکن: <b id="lblMaxP">${r.maxPlayers}</b> نفر</label>
          <input id="rngMaxP" type="range" min="2" max="100" value="${r.maxPlayers}">
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">${presets}</div>
        </div>

        <div class="field">
          <label>حالت بازی</label>
          <select id="selRoomMode">
            ${Object.values(GAME_MODES).map((m) => `<option value="${m.id}" ${r.mode === m.id ? 'selected' : ''}>${m.label}</option>`).join('')}
          </select>
        </div>

        <div class="field">
          <label>تم شهر</label>
          <select id="selRoomTheme">
            ${Object.values(THEMES).map((t) => `<option value="${t.id}" ${r.theme === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
          </select>
        </div>

        <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin:10px 0">
          <input id="chkFillBots" type="checkbox" ${r.fillBots ? 'checked' : ''}>
          تکمیل جای خالی با بات‌های هوشمند
        </label>

        <div class="btn-row">
          <button class="btn primary" id="btnConfirmCreate">ساخت اتاق</button>
          <button class="btn" id="btnCancelCreate">انصراف</button>
        </div>
      </div>
    `);

    const rng = document.getElementById('rngMaxP');
    const lbl = document.getElementById('lblMaxP');
    rng?.addEventListener('input', () => {
      r.maxPlayers = Number(rng.value);
      if (lbl) lbl.textContent = String(r.maxPlayers);
    });
    this.overlay.querySelectorAll('[data-preset]').forEach((el) => {
      el.addEventListener('click', () => {
        r.maxPlayers = Number(el.dataset.preset);
        this.showCreateRoom();
      });
    });
    document.getElementById('btnConfirmCreate')?.addEventListener('click', () => {
      r.mode = document.getElementById('selRoomMode')?.value || r.mode;
      r.theme = document.getElementById('selRoomTheme')?.value || r.theme;
      r.fillBots = !!document.getElementById('chkFillBots')?.checked;
      this.cb.onCreateRoom?.({ ...r });
    });
    document.getElementById('btnCancelCreate')?.addEventListener('click', () => this.showLobby());
  }

  showWaitingRoom(roomCode, inviteUrl, roster = [], isHost = false) {
    const items = roster.map((p) => `
      <div class="roster-item">
        <span>${p.name || 'بازیکن'}</span>
        <span style="color:var(--accent-2)">${p.isBot ? 'BOT' : 'LIVE'}</span>
      </div>
    `).join('') || '<div class="roster-item">در انتظار بازیکنان...</div>';

    this._showPanel(`
      <div class="panel">
        <div class="profile-bar">
          <div style="font-weight:900;font-size:18px">اتاق انتظار: <span style="color:var(--accent-2);direction:ltr">${roomCode}</span></div>
          <span class="chip">${roster.length} بازیکن</span>
        </div>

        <div class="section-title">لینک دعوت (یک‌کلیک کپی)</div>
        <div class="invite-box">
          <input id="inpInviteUrl" type="text" readonly value="${inviteUrl}">
          <button class="btn cyan" id="btnCopyInvite" style="height:32px;padding:0 12px">کپی لینک</button>
        </div>

        <div class="roster-list">${items}</div>

        <div class="btn-row">
          ${isHost ? '<button class="btn primary" id="btnStartOnline">شروع مسابقه</button>' : '<span class="status-line">منتظر شروع مسابقه توسط میزبان...</span>'}
          <button class="btn" id="btnLeaveRoom">خروج</button>
        </div>
      </div>
    `);

    document.getElementById('btnCopyInvite')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        document.getElementById('btnCopyInvite').textContent = 'کپی شد ✓';
      } catch {
        const inp = document.getElementById('inpInviteUrl');
        inp?.select();
      }
    });
    document.getElementById('btnStartOnline')?.addEventListener('click', () => this.cb.onStartOnline?.());
    document.getElementById('btnLeaveRoom')?.addEventListener('click', () => this.cb.onLeaveRoom?.());
  }

  showPause() {
    this._showPanel(`
      <div class="panel small">
        <div style="font-weight:900;font-size:22px;margin-bottom:14px">توقف بازی</div>
        <div class="btn-row" style="justify-content:center">
          <button class="btn primary" id="btnResume">ادامه</button>
          <button class="btn" id="btnQuitLobby">خروج به لابی</button>
        </div>
      </div>
    `);
    document.getElementById('btnResume')?.addEventListener('click', () => this.cb.onResume?.());
    document.getElementById('btnQuitLobby')?.addEventListener('click', () => this.cb.onQuitToLobby?.());
  }

  showResults(leaderboard, rewards, won) {
    this.setHudVisible(false);
    const rows = leaderboard.slice(0, 10).map((r) => `
      <tr style="${r.isLocal ? 'color:var(--accent-2);font-weight:800' : ''}">
        <td>#${r.rank}</td>
        <td>${r.name}</td>
        <td>${r.kills}</td>
        <td>${r.score}</td>
      </tr>
    `).join('');

    this._showPanel(`
      <div class="panel">
        <div style="text-align:center">
          <div style="font-size:44px">${won ? '🏆' : '💥'}</div>
          <div style="font-weight:900;font-size:24px;color:${won ? 'var(--ok)' : 'var(--accent)'}">
            ${won ? 'پیروزی!' : 'پایان مسابقه'}
          </div>
          <div style="margin:6px 0;color:var(--gold);font-size:13px">
            +${rewards.coinsEarned} سکه  |  +${rewards.xpEarned} XP ${rewards.leveledUp ? '🎉 ارتقای سطح!' : ''}
          </div>
        </div>

        <table class="results-table">
          <thead><tr><th>رتبه</th><th>راننده</th><th>تخریب</th><th>امتیاز</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>

        <div class="btn-row" style="justify-content:center">
          <button class="btn primary" id="btnPlayAgain">بازی مجدد</button>
          <button class="btn" id="btnResultsLobby">بازگشت به لابی</button>
        </div>
      </div>
    `);

    document.getElementById('btnPlayAgain')?.addEventListener('click', () => this.cb.onPlayAgain?.());
    document.getElementById('btnResultsLobby')?.addEventListener('click', () => this.cb.onQuitToLobby?.());
  }

  updateHud(state) {
    const kmh = Math.round(Math.abs(state.speed || 0) * 3.6);
    if (this.hudSpeed) this.hudSpeed.textContent = String(kmh);
    if (this.hudSpeedFill) this.hudSpeedFill.style.width = `${Math.min(100, (kmh / 260) * 100)}%`;
    if (this.hudNitroFill) this.hudNitroFill.style.width = `${Math.round((state.nitro ?? 1) * 100)}%`;
    const hpPct = Math.max(0, Math.min(100, Math.round(state.hpPct ?? 100)));
    if (this.hudHpText) this.hudHpText.textContent = `${hpPct}%`;
    if (this.hudHpFill) this.hudHpFill.style.width = `${hpPct}%`;

    if (this.hudAbilityName && state.abilityName) this.hudAbilityName.textContent = state.abilityName;
    if (this.hudAbilityFill) this.hudAbilityFill.style.width = `${Math.round((state.abilityReady ?? 1) * 100)}%`;

    if (this.hudModeLabel) this.hudModeLabel.textContent = GAME_MODES[state.modeId]?.label || '';
    const sec = Math.max(0, Math.ceil(state.timeLeft || 0));
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    if (this.hudTimer) this.hudTimer.textContent = `${mm}:${ss}`;
    if (this.hudAlive) this.hudAlive.textContent = `زنده: ${state.aliveCount || 1}/${state.totalCount || 1}`;
    if (this.hudDist) this.hudDist.textContent = `${Math.round(state.distance || 0)}m`;
    if (this.hudRank) this.hudRank.textContent = `#${state.rank || 1}`;
    if (this.hudKills) this.hudKills.textContent = String(state.kills || 0);
    if (this.hudScore) this.hudScore.textContent = String(Math.round(state.score || 0));
    if (this.hudProgressFill) this.hudProgressFill.style.width = `${Math.max(0, Math.min(100, state.progress || 0))}%`;

    if (this.speedLines) this.speedLines.style.opacity = kmh > 135 ? String(Math.min(0.85, (kmh - 135) / 140)) : '0';
    if (this.nitroEdge) this.nitroEdge.style.opacity = state.nitroActive ? '0.9' : '0';
  }

  pushKillFeed(text) {
    if (!this.killFeedEl) return;
    const div = document.createElement('div');
    div.className = 'kill-item';
    div.textContent = text;
    this.killFeedEl.prepend(div);
    while (this.killFeedEl.children.length > 5) {
      this.killFeedEl.lastElementChild?.remove();
    }
    setTimeout(() => div.remove(), 4500);
  }

  flashDamage(intensity = 0.7) {
    if (!this.damageFlash) return;
    this.damageFlash.style.opacity = String(intensity);
    setTimeout(() => { if (this.damageFlash) this.damageFlash.style.opacity = '0'; }, 180);
  }

  flashExplosion() {
    if (!this.explosionFlash) return;
    this.explosionFlash.style.opacity = '0.9';
    setTimeout(() => { if (this.explosionFlash) this.explosionFlash.style.opacity = '0'; }, 240);
  }

  showCombo(text) {
    if (!this.comboEl) return;
    this.comboEl.textContent = text;
    this.comboEl.classList.remove('pop');
    void this.comboEl.offsetWidth;
    this.comboEl.classList.add('pop');
  }

  /**
   * Displays a countdown number (or "GO!") in the center overlay.
   * @param {number|string|null} sec
   */
  showCountdown(sec) {
    if (!this.countdownEl) return;
    if (sec === null || sec === undefined || sec === '') {
      this.countdownEl.textContent = '';
      this.countdownEl.classList.remove('pop', 'go');
      return;
    }
    const isGo = sec === 0 || sec === 'GO' || sec === 'GO!';
    this.countdownEl.textContent = isGo ? 'GO!' : String(sec);
    this.countdownEl.classList.remove('pop', 'go');
    void this.countdownEl.offsetWidth;
    this.countdownEl.classList.add('pop');
    if (isGo) this.countdownEl.classList.add('go');
  }
}
