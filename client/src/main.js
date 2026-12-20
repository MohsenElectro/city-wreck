import { DEFAULT_SERVER_URL } from './config.js';
import { DriftCombo } from './shared/DriftCombo.js';
import { TireTracks } from './vfx/TireTracks.js';
import { Engine } from './core/Engine.js';
import { CameraRig } from './core/CameraRig.js';
import { InputManager } from './core/InputManager.js';
import { AudioFX } from './core/AudioFX.js';
import { ThemeManager } from './world/ThemeManager.js';
import { CityMap } from './world/CityMap.js';
import { SpatialCollider } from './world/SpatialCollider.js';
import { BeaconSystem } from './world/BeaconSystem.js';
import { VEHICLE_SPECS, computeEffectiveStats } from './vehicles/VehicleSpecs.js';
import { CarPhysics } from './vehicles/CarPhysics.js';
import { VehicleRenderer } from './vehicles/VehicleRenderer.js';
import { BotController } from './vehicles/BotController.js';
import { ParticlePool } from './vfx/ParticlePool.js';
import { ProfileManager } from './profile/ProfileManager.js';
import { NetworkClient } from './network/NetworkClient.js';
import { ClientModeManager } from './modes/ClientModeManager.js';
import { MinimapRadar } from './ui/MinimapRadar.js';
import { UIManager } from './ui/UIManager.js';

/**
 * Root application orchestrator connecting core engine, world, physics,
 * rendering, AI bots, networking, modes, profile, radar, and UI.
 */
export class GameApp {
  constructor() {
    this.canvas = document.getElementById('game');
    this.engine = new Engine(this.canvas);
    this.cameraRig = new CameraRig(this.engine.camera);
    this.input = new InputManager(document.body);
    this.audio = new AudioFX();

    this.themeManager = new ThemeManager(this.engine.scene, this.engine.renderer);
    this.cityMap = new CityMap(this.engine.scene, this.themeManager);
    this.collider = new SpatialCollider(this.cityMap);
    this.beacons = new BeaconSystem(this.engine.scene, this.themeManager);

    this.physics = new CarPhysics();
    this.vehicles = new VehicleRenderer(this.engine.scene, this.themeManager);
    this.tracks = new TireTracks(this.engine.scene);
    this.vehicles.terrain = this.collider;
    this.botAI = new BotController(this.cityMap);
    this.particles = new ParticlePool(this.engine.scene);

    this.profile = new ProfileManager();
    this.network = new NetworkClient();
    this.modes = new ClientModeManager();
    this.radar = new MinimapRadar(document.getElementById('minimapCanvas'));

    this.ui = new UIManager(this.profile, {
      onThemeChange: (themeId) => this.themeManager.applyTheme(themeId),
      onCarChange: (carId, color) => this._syncGaragePreview(carId, color),
      onQuickPlay: (mode, theme) => this.startOfflineMatch(mode, theme, 9),
      onCreateRoom: (settings) => this.createOnlineRoom(settings),
      onJoinRoom: (code) => this.joinOnlineRoom(code),
      onStartOnline: () => this.network.startMatch(),
      onLeaveRoom: () => {
        this.network.disconnect();
        this.state = 'lobby';
        this.ui.showLobby();
      },
      onResume: () => this.setPaused(false),
      onQuitToLobby: () => this.returnToLobby(),
      onPlayAgain: () => this.startOfflineMatch(this.modes.modeId, this.ui.selectedTheme, 9)
    });

    this.state = 'lobby'; // 'lobby' | 'waiting' | 'playing' | 'paused' | 'results'
    this.isOnline = false;
    this.entities = [];
    this.localPlayer = null;
    this.initialDist = 1;
    this.netSendAcc = 0;

    this._bindHudButtons();
    this._bindNetworkEvents();
    this._bindMobileBackButton();
    this._initWorld();
  }

  _bindMobileBackButton() {
    if (typeof window === 'undefined' || !window.history?.pushState) return;
    this._lastBackAt = 0;
    try {
      window.history.pushState({ cityWreck: true }, '', window.location.href);
    } catch { /* ignore */ }
    window.addEventListener('popstate', () => {
      if (this.state === 'playing') {
        this.pauseGame?.();
        window.history.pushState({ cityWreck: true }, '', window.location.href);
        return;
      }
      if (this.state === 'paused') {
        this.resumeGame?.();
        window.history.pushState({ cityWreck: true }, '', window.location.href);
        return;
      }
      if (this.state === 'waiting' || this.state === 'results' || this.state === 'garage') {
        if (this.isOnline) this.network.disconnect();
        this.isOnline = false;
        this.state = 'lobby';
        this.ui.showLobby();
        window.history.pushState({ cityWreck: true }, '', window.location.href);
        return;
      }
      const now = Date.now();
      if (now - this._lastBackAt < 2200) {
        return; // Allow exit on second quick back press
      }
      this._lastBackAt = now;
      const status = document.getElementById('lobbyStatus');
      if (status) status.textContent = 'برای خروج از بازی، دوباره دکمه بازگشت را بزنید.';
      window.history.pushState({ cityWreck: true }, '', window.location.href);
    });
  }

  _initWorld() {
    this.themeManager.applyTheme(this.ui.selectedTheme);
    this.cityMap.build?.(Math.floor(Math.random() * 1e9));
    this.collider?.rebuild?.();
    this.ui.hideBoot();

    const params = new URLSearchParams(window.location.search);
    const inviteRoom = params.get('room');
    if (inviteRoom) {
      this.state = 'waiting';
      this.ui.showWaitingRoom(inviteRoom, window.location.href, [], false);
      this.joinOnlineRoom(inviteRoom);
    } else {
      this.ui.showLobby();
    }

    this.engine.start({
      fixedUpdate: (dt) => this._fixedUpdate(dt),
      renderUpdate: (dt, alpha) => this._renderUpdate(dt, alpha)
    });
  }

  _bindHudButtons() {
    document.getElementById('btnSound')?.addEventListener('click', (e) => {
      const muted = this.audio.toggleMute?.();
      e.currentTarget.textContent = muted ? '🔇' : '🔊';
    });
    document.getElementById('btnCam')?.addEventListener('click', () => {
      this.cameraRig.cycleMode?.();
    });
    document.getElementById('btnPause')?.addEventListener('click', () => {
      if (this.state === 'playing') this.setPaused(true);
    });
    window.addEventListener('keydown', (e) => {
      if (e.target?.matches?.('input, select, textarea')) return;
      if (e.key === 'Escape' && (this.state === 'playing' || this.state === 'paused')) {
        this.setPaused(this.state === 'playing');
      } else if (e.code === 'KeyC' && this.state === 'playing') {
        this.cameraRig.cycleMode?.();
      } else if (e.code === 'KeyM') {
        const muted = this.audio.toggleMute?.();
        const btn = document.getElementById('btnSound');
        if (btn) btn.textContent = muted ? '🔇' : '🔊';
      }
    });
  }

  _bindNetworkEvents() {
    this.network.on('room_joined', (msg) => {
      this.state = 'waiting';
      this.ui.showWaitingRoom(
        this.network.roomCode,
        this.network.generateInviteLink(this.network.roomCode),
        msg.players || [],
        this.network.isHost
      );
    });
    this.network.on('room_update', (msg) => {
      if (this.state === 'waiting') {
        this.ui.showWaitingRoom(
          this.network.roomCode,
          this.network.generateInviteLink(),
          msg.players || [],
          this.network.isHost
        );
      }
    });
    this.network.on('countdown', (msg) => {
      this.ui.showCountdown(msg.seconds ?? msg.sec ?? 0);
    });
    this.network.on('match_start', (msg) => {
      this.ui.showCountdown(null);
      this.isOnline = true;
      // Rebuild city using a deterministic seed derived from roomCode so all online players share the exact same maze
      const code = String(this.network.roomCode || 'CITY');
      let seed = 42;
      for (let i = 0; i < code.length; i++) {
        seed = (Math.imul(seed, 31) + code.charCodeAt(i)) >>> 0;
      }
      this.cityMap.build?.(seed);
      this.collider?.rebuild?.();
      this._beginMatch(msg.mode || this.ui.selectedMode, msg.theme || this.ui.selectedTheme, 0, msg.target, msg);
    });
    this.network.on('damage_event', (msg) => {
      if (msg.targetId === this.localPlayer?.id) {
        this.ui.flashDamage(0.75);
        this.audio.playImpact?.(0.7);
      }
      if (msg.killerName && msg.victimName) {
        this.ui.pushKillFeed(`${msg.killerName} 💥 ${msg.victimName}`);
      }
    });
    this.network.on('account_score', ({ profile, failed }) => {
      if (failed) this.ui.showCombo('Score save failed');
      else if (profile?.name === this.profile.account?.name) {
        Object.assign(this.profile.account, profile);
        if (this.state === 'lobby') this.ui.showLobby();
      }
    });
    this.network.on('match_over', (msg) => {
      if (!this.isOnline || !['playing', 'paused'].includes(this.state)) return;
      this.state = 'results';
      const lb = msg.standings?.map((row, i) => ({
        ...row, rank: i + 1, kills: row.takedowns, isLocal: row.id === this.network.playerId
      })) || msg.leaderboard || this.modes.getLeaderboard(this.entities);
      const mine = lb.find(row => row.isLocal);
      const won = msg.winnerId === this.localPlayer?.id;
      const rewards = this.profile.recordMatch({
        won,
        kills: mine?.kills ?? this.localPlayer?.kills ?? 0,
        score: mine?.score ?? this.localPlayer?.score ?? 0,
        dead: !this.localPlayer?.alive
      });
      this.ui.showResults(lb, rewards, won);
    });
    this.network.on('error', (msg) => {
      if (this.state === 'lobby') {
        this.ui.showLobby(msg.message || 'خطا در ارتباط با سرور');
      }
    });
  }

  async createOnlineRoom(settings) {
    this.audio.unlock();
    const statusEl = document.getElementById('lobbyStatus');
    const setStatus = (txt) => {
      if (statusEl) statusEl.textContent = txt;
      else this.ui.showLobby(txt);
    };
    setStatus('در حال اتصال به سرور آنلاین...');
    const ok = await this.network.connect();
    if (!ok) {
      this.ui.showLobby('اتصال به سرور برقرار نشد (ممکن است سرور Render در حال بیدار شدن باشد). چند ثانیه صبر کنید یا آفلاین بازی کنید.');
      return;
    }
    this.network.createRoom(settings, this.profile.toPlayerInfo());
  }

  async joinOnlineRoom(code) {
    this.audio.unlock();
    const ok = await this.network.connect();
    if (!ok) {
      this.ui.showLobby('اتصال به سرور برقرار نشد.');
      return;
    }
    this.network.joinRoom(code, this.profile.toPlayerInfo());
  }

  _syncGaragePreview(carId, color) {
    if (this.localPlayer) {
      this.localPlayer.carId = carId;
      this.localPlayer.vehicleId = carId;
      this.localPlayer.color = color;
    }
  }

  startOfflineMatch(modeId, themeId, botCount = 9) {
    if (this.isOnline) this.network.disconnect();
    this.isOnline = false;
    this._beginMatch(modeId, themeId, botCount, null);
    if (navigator.onLine) {
      const account = this.profile.account;
      const origin = location.hostname === 'localhost' ? 'http://localhost:3000' : DEFAULT_SERVER_URL.replace('wss:', 'https:');
      const headers = { 'Content-Type': 'application/json' };
      if (account && account.url === origin + '/api/account') headers.Authorization = 'Bearer ' + account.token;
      fetch(origin + '/api/solo', { method: 'POST', headers, redirect: 'error',
        body: JSON.stringify({ name: this.profile.data.name }) }).catch(() => {});
    }
  }

  _createVehicleEntity(id, name, carId, color, spawn, isLocal, isBot, upgrades) {
    const idStr = String(id);
    const car = this.physics.createCarState
      ? this.physics.createCarState(idStr, carId, upgrades, spawn, { name, color, isBot })
      : {
          id: idStr, name, carId, vehicleId: carId, color, isLocal, isBot,
          x: spawn.x, y: spawn.y || 0, z: spawn.z, rotY: spawn.rotY || 0, yaw: spawn.rotY || 0,
          vx: 0, vz: 0, speed: 0, hp: 100, maxHp: 100,
          nitro: 100, maxNitro: 100, nitroActive: false, alive: true, score: 0, kills: 0,
          stats: computeEffectiveStats(carId, upgrades)
        };
    car.id = idStr;
    car.carId = carId;
    car.vehicleId = carId;
    car.name = name;
    car.color = color;
    car.isLocal = isLocal;
    car.isBot = isBot;
    car.alive = car.alive !== false;
    car.score = car.score || 0;
    car.kills = car.kills || 0;
    car.yaw = car.rotY ?? car.yaw ?? 0;
    car.spawnShield = 3.0;
    return car;
  }

  _beginMatch(modeId, themeId, botCount, target, online = {}) {
    this.combo = new DriftCombo();
    this.tracks.reset();
    this.themeManager.applyTheme(themeId);
    this.modes.start(modeId, { target, roundTime: online.roundTime });
    if (modeId === 'checkpoint_chaos' && online.checkpoints?.length) {
      this.modes.checkpoints = online.checkpoints;
      this.modes.target = online.checkpoints[0];
    }
    this.beacons.setTarget?.({ x: this.modes.target.x, z: this.modes.target.z }, this.modes.target.radius || 18);
    if (this.modes.zone?.active) {
      this.beacons.setZone?.({ x: this.modes.zone.x, z: this.modes.zone.z }, this.modes.zone.radius);
    } else {
      this.beacons.setZone?.(null, 0);
    }

    this.entities = [];
    const total = 1 + botCount;
    const pData = this.profile.data;
    const mySpawn = this.cityMap.getSpawnTransform
      ? this.cityMap.getSpawnTransform(0, total)
      : { x: 0, y: 0, z: 180, rotY: 0 };

    this.localPlayer = this._createVehicleEntity(
      this.isOnline ? this.network.playerId : pData.id,
      pData.name,
      pData.carId,
      pData.color,
      mySpawn,
      true,
      false,
      this.profile.getUpgrades(pData.carId)
    );
    this.previousPose = {};
    this.displayCar = Object.create(this.localPlayer);
    this.entities.push(this.localPlayer);

    const botPool = ['speedster', 'bruiser', 'juggernaut'];
    const botColors = ['#ff6b35', '#a855f7', '#ffd76a', '#39ffb0'];
    for (let i = 0; i < botCount; i++) {
      const sp = this.cityMap.getSpawnTransform
        ? this.cityMap.getSpawnTransform(i + 1, total)
        : { x: (i - botCount / 2) * 12, y: 0, z: 180, rotY: 0 };
      const botCar = botPool[i % botPool.length];
      this.entities.push(
        this._createVehicleEntity(
          `bot_${i}`,
          `BOT-${i + 1}`,
          botCar,
          botColors[i % botColors.length],
          sp,
          false,
          true,
          { engine: 1, armor: 1, bumper: 1, nitro: 1, handling: 1 }
        )
      );
    }

    this.initialDist = Math.max(1, this.modes.getDistanceToTarget(this.localPlayer.x, this.localPlayer.z));
    this.audio.unlock?.();
    this.ui.hideOverlay();
    this.ui.setHudVisible(true);
    this.state = 'playing';

    const curInp = this.input.getState();
    if (curInp?.isTouch) {
      this.ui.showCombo('لمس چپ/راست: فرمان');
    }
  }

  set state(next) {
    if (next !== 'playing') this.audio.stopEngine();
    this._state = next;
  }

  get state() {
    return this._state;
  }

  setPaused(paused) {
    if (paused) {
      this.state = 'paused';
      this.ui.showPause();
    } else {
      this.state = 'playing';
      this.ui.hideOverlay();
    }
  }

  returnToLobby() {
    if (this.isOnline) this.network.disconnect();
    this.state = 'lobby';
    this.ui.setHudVisible(false);
    this.ui.showLobby();
  }

  _fixedUpdate(dt) {
    if (this.state !== 'playing') return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    const inp = this.input.getState();
    const p = this.localPlayer;

    if (p) {
      const prev = this.previousPose;
      prev.x = p.x;
      prev.y = p.y;
      prev.z = p.z;
      prev.rotY = p.rotY;
    }
    if (p && p.alive) {
      const stepRes = this.physics.stepCar
        ? this.physics.stepCar(p, inp, clampedDt, this.collider)
        : null;
      p.yaw = p.rotY ?? p.yaw ?? 0;

      if (stepRes?.wallHit > 0) {
        if (stepRes.wallHit > 6) {
          this.audio.playImpact?.(Math.min(1, stepRes.wallHit / 40));
          this.particles.spawnImpactSparks?.(p.x, (p.y || 0) + 1, p.z, 8);
        }
        if (Math.abs(p.speed || 0) < 3) {
          p.vx = -(Math.sin(p.rotY || 0) * 6);
          p.vz = -(Math.cos(p.rotY || 0) * 6);
          p.rotY = (p.rotY || 0) + (inp.steer >= 0 ? 0.14 : -0.14);
        }
      }

      this.tracks.update(p);
      if (p.nitroActive) this.particles.spawnNitroFlame?.(p.x, p.y || 0, p.z, p.rotY || 0);
      if (p.drifting && Math.abs(p.speed || 0) > 8) this.particles.spawnDriftSmoke?.(p.x, p.y || 0, p.z);
      if (p.hp < (p.maxHp || 100) * 0.4) {
        this.particles.spawnEngineSmoke?.(p.x, p.y || 0, p.z, 1 - p.hp / Math.max(1, p.maxHp || 100));
      }

      const maxSpd = Math.max(1, p.stats?.maxSpeed || 55);
      this.audio.updateEngine?.(Math.min(1, Math.abs(p.speed || 0) / maxSpd), !!p.nitroActive, !!p.drifting, p.carId);

      if (inp.ability && this.physics.activateAbility) {
        this.physics.activateAbility(p);
        this.input.consumeAbilityPress?.();
      }
      if (p.shockwavePulse) {
        p.shockwavePulse = false;
        this.ui.showCombo('⚡ شوک‌ویو!');
        this.particles.spawnWreckExplosion?.(p.x, (p.y || 0) + 1, p.z);
        this.audio.playImpact?.(0.95);
        for (const other of this.entities) {
          if (other === p || !other.alive) continue;
          const dx = other.x - p.x;
          const dz = other.z - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.01 && dist < 16) {
            const push = (1 - dist / 16) * 28;
            other.vx = (other.vx || 0) + (dx / dist) * push;
            other.vz = (other.vz || 0) + (dz / dist) * push;
          }
        }
      }
    }

    // Update bots
    for (const e of this.entities) {
      if (e.isBot && e.alive) {
        const botInp = this.botAI.computeInput?.(e, this.modes.target, this.entities, clampedDt) || { throttle: 0.7, steer: 0 };
        if (this.physics.stepCar) this.physics.stepCar(e, botInp, clampedDt, this.collider);
        e.yaw = e.rotY ?? e.yaw ?? 0;
      }
    }

    // Pairwise car vs car collisions
    if (this.physics.resolveCarVsCar) {
      for (let i = 0; i < this.entities.length; i++) {
        const a = this.entities[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < this.entities.length; j++) {
          const b = this.entities[j];
          if (!b.alive) continue;
          const col = this.physics.resolveCarVsCar(a, b);
          if (col?.hit) {
            const mx = (a.x + b.x) * 0.5;
            const mz = (a.z + b.z) * 0.5;
            this.particles.spawnImpactSparks?.(mx, 1, mz, 8);
            if (a.isLocal || b.isLocal) {
              this.audio.playImpact?.(0.7);
              this.ui.flashDamage(0.55);
              if (this.isOnline) {
                const target = a.isLocal ? b : a;
                this.network.sendHitReport(target.id, Math.abs(p?.speed || 0));
              }
            }
            if (!a.alive || !b.alive) {
              const victim = !a.alive ? a : b;
              const killer = !a.alive ? b : a;
              this.particles.spawnWreckExplosion?.(victim.x, (victim.y || 0) + 1, victim.z);
              this.ui.flashExplosion();
              this.ui.pushKillFeed(`${killer.name} 💥 ${victim.name}`);
            }
          }
        }
      }
    }

    // Auto-respawn in non-elimination modes
    if (this.modes.modeId !== 'last_car_standing') {
      for (const e of this.entities) {
        if (e.alive) continue;
        if (typeof e.respawnTimer !== 'number' || e.respawnTimer <= 0) {
          e.respawnTimer = 2.5;
          if (e.isLocal) {
            this.ui.showCombo('💥 منهدم شدی! بازگشت...');
          }
        } else {
          e.respawnTimer -= clampedDt;
          if (e.respawnTimer <= 0) {
            e.respawnTimer = 0;
            e.alive = true;
            e.hp = e.maxHp || 100;
            e.vx = 0;
            e.vz = 0;
            e.speed = 0;
            e.spawnShield = 2.0;
          }
        }
      }
    }

    const before = this.combo.multiplier;
    const bonus = this.combo.step(p?.alive && p.drifting && p.grounded, clampedDt);
    if (p) p.score += bonus;
    if (this.combo.multiplier > before) this.ui.showCombo('DRIFT ×' + this.combo.multiplier);

    // Network sync (send local state + apply interpolated remote players)
    if (this.isOnline && p) {
      this.netSendAcc += clampedDt;
      if (this.netSendAcc >= 0.05) {
        this.netSendAcc = 0;
        this.network.sendInputState(p);
      }

      const nowMs = performance.now();
      const myNetId = this.network.playerId || p.id;
      const seenRemote = new Set();
      for (const remoteId of this.network.interpolator.buffers.keys()) {
        if (remoteId === myNetId || remoteId === p.id) continue;
        const snap = this.network.interpolator.sample(remoteId, nowMs);
        if (!snap) continue;
        seenRemote.add(remoteId);
        let remote = this.entities.find((e) => e.id === remoteId);
        if (!remote) {
          remote = {
            id: remoteId,
            name: snap.name || remoteId,
            carId: snap.vehicleId || snap.carId || 'bruiser',
            vehicleId: snap.vehicleId || snap.carId || 'bruiser',
            color: snap.color || 0xff4d8d,
            isLocal: false,
            isRemote: true,
            isBot: false,
            alive: snap.alive !== false,
            x: snap.x || 0,
            y: snap.y || 0,
            z: snap.z || 0,
            rotY: snap.rotY ?? snap.yaw ?? 0,
            yaw: snap.rotY ?? snap.yaw ?? 0,
            speed: snap.speed || 0,
            hp: snap.hp ?? 100,
            maxHp: snap.maxHp ?? 100,
            score: snap.score || 0,
            kills: snap.kills || snap.takedowns || 0,
            drifting: Boolean((snap.flags || 0) & 2),
            nitroActive: Boolean((snap.flags || 0) & 1),
          };
          this.entities.push(remote);
        } else {
          remote.x = snap.x ?? remote.x;
          remote.y = snap.y ?? remote.y;
          remote.z = snap.z ?? remote.z;
          remote.rotY = snap.rotY ?? snap.yaw ?? remote.rotY;
          remote.yaw = remote.rotY;
          remote.speed = snap.speed ?? remote.speed;
          remote.hp = snap.hp ?? remote.hp;
          remote.maxHp = snap.maxHp ?? remote.maxHp;
          remote.score = snap.score ?? remote.score;
          remote.kills = snap.kills ?? snap.takedowns ?? remote.kills;
          remote.alive = snap.alive !== false && (snap.hp ?? 1) > 0;
          remote.drifting = Boolean((snap.flags || 0) & 2);
          remote.nitroActive = Boolean((snap.flags || 0) & 1);
        }
      }
      // Remove disconnected remote entities
      if (this.entities.length > 1) {
        this.entities = this.entities.filter((e) => e.isLocal || !e.isRemote || seenRemote.has(e.id));
      }
    }

    // Mode update
    const finished = this.modes.finished;
    const modeRes = this.modes.update(clampedDt, this.entities);
    if (this.isOnline && p && p.finishRank && this._sentFinishFor !== p) {
      this._sentFinishFor = p;
      this.network.sendInputState(p);
      this.network.sendReachObjective();
      this.ui.showCombo(`🏁 جایگاه #${p.finishRank}!`);
    }
    if (this.isOnline && !finished && modeRes.reason === 'destination') {
      this.network.sendInputState(p);
      this.network.sendReachObjective();
    }
    if (modeRes.checkpointHit) {
      this.beacons.setTarget?.({ x: this.modes.target.x, z: this.modes.target.z }, this.modes.target.radius || 18);
      this.ui.showCombo('✓ چک‌پوینت +100');
      if (this.isOnline) {
        this.network.sendInputState(p);
        this.network.sendReachObjective((this.modes.checkpointIndex + this.modes.checkpoints.length - 1) % this.modes.checkpoints.length);
      }
    }
    if (this.modes.zone?.active) {
      this.beacons.setZone?.({ x: this.modes.zone.x, z: this.modes.zone.z }, this.modes.zone.radius);
    }

    if (!p?.alive) this.audio.stopEngine();
    if (modeRes.ended && !this.isOnline) {
      this.state = 'results';
      const lb = this.modes.getLeaderboard(this.entities);
      const won = modeRes.winnerId === p?.id;
      const myRow = lb.find((r) => r.isLocal) || { rank: 1 };
      const rewards = this.profile.recordMatch({
        won,
        kills: p?.kills || 0,
        score: p?.score || 0,
        rank: myRow.rank,
        dead: !p?.alive
      });
      this.ui.showResults(lb, rewards, won);
    }
  }

  _renderUpdate(dt, alpha = 1) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.particles.update?.(clampedDt);

    if (this.state !== 'playing') {
      const t = performance.now() * 0.0002;
      this.engine.camera.position.set(Math.sin(t) * 80, 36, Math.cos(t) * 80);
      this.engine.camera.lookAt(0, 4, 0);
      return;
    }

    const p = this.localPlayer;
    const inp = this.input.getState();

    // Sample one pose for the car, light wash, beacon and camera between physics ticks.
    const pose = this.displayCar;
    const prev = this.previousPose;
    if (p && prev.x !== undefined && Math.hypot(p.x - prev.x, p.z - prev.z) < 6) {
      pose.x = prev.x + (p.x - prev.x) * alpha;
      pose.y = prev.y + (p.y - prev.y) * alpha;
      pose.z = prev.z + (p.z - prev.z) * alpha;
      const yaw = p.rotY - prev.rotY;
      pose.rotY = prev.rotY + Math.atan2(Math.sin(yaw), Math.cos(yaw)) * alpha;
    } else if (p) {
      Object.assign(pose, { x: p.x, y: p.y, z: p.z, rotY: p.rotY });
    }
    this.beacons.update?.(clampedDt, pose);
    this.vehicles.syncCars?.(this.entities, p?.id, this.engine.camera.position, clampedDt, pose);
    if (p) this.cameraRig.update?.(clampedDt, pose, inp);

    const lb = this.modes.getLeaderboard(this.entities);
    const myRow = lb.find((r) => r.isLocal) || { rank: 1 };
    const aliveCount = this.entities.filter((e) => e.alive).length;
    const dist = p ? this.modes.getDistanceToTarget(p.x, p.z) : 0;
    const spec = VEHICLE_SPECS[p?.carId] || VEHICLE_SPECS.speedster;

    this.ui.updateHud({
      speed: p?.speed || 0,
      nitro: p ? (p.nitro / Math.max(1, p.maxNitro || 100)) : 1,
      nitroActive: !!p?.nitroActive,
      hpPct: p ? (p.hp / Math.max(1, p.maxHp)) * 100 : 0,
      abilityName: spec?.ability?.nameFa || 'شوک‌ویو',
      abilityReady: p ? 1 - ((p.abilityCooldown || 0) / Math.max(0.1, p.stats?.abilityCooldown || 10)) : 1,
      modeId: this.modes.modeId,
      timeLeft: this.modes.getTimeLeft(),
      aliveCount,
      totalCount: this.entities.length,
      distance: dist,
      rank: myRow.rank,
      kills: p?.kills || 0,
      score: p?.score || 0,
      progress: Math.max(0, Math.min(100, (1 - dist / this.initialDist) * 100))
    });

    this.radar.render(
      p,
      this.entities.filter((e) => !e.isLocal),
      this.modes.target,
      this.modes.zone
    );
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__cityWreck = new GameApp();
});
