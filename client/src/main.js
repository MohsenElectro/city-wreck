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
import { CITY_CONFIG } from './shared/Constants.js';

/**
 * Root application orchestrator connecting core engine, world, physics,
 * rendering, AI bots, networking, modes, profile, radar, and UI.
 */
export class GameApp {
  constructor() {
    this.canvas = document.getElementById('game');
    this.engine = new Engine(this.canvas);
    this.cameraRig = new CameraRig(this.engine.camera);
    this.input = new InputManager(document);
    this.audio = new AudioFX();

    this.themeManager = new ThemeManager(this.engine.scene, this.engine.renderer);
    this.cityMap = new CityMap(this.engine.scene, this.themeManager);
    this.collider = new SpatialCollider(this.cityMap);
    this.beacons = new BeaconSystem(this.engine.scene, this.themeManager);

    this.physics = new CarPhysics();
    this.vehicles = new VehicleRenderer(this.engine.scene, this.themeManager);
    this.botAI = new BotController(this.cityMap);
    this.particles = new ParticlePool(this.engine.scene);

    this.profile = new ProfileManager();
    this.network = new NetworkClient();
    this.modes = new ClientModeManager();
    this.radar = new MinimapRadar(document.getElementById('minimapCanvas'));

    this.ui = new UIManager(this.profile, {
      onThemeChange: (themeId) => this.themeManager.apply(themeId),
      onCarChange: (carId, color) => this._syncGaragePreview(carId, color),
      onQuickPlay: (mode, theme) => this.startOfflineMatch(mode, theme, 9),
      onCreateRoom: (settings) => this.createOnlineRoom(settings),
      onJoinRoom: (code) => this.joinOnlineRoom(code),
      onStartOnline: () => this.network.startMatch(),
      onLeaveRoom: () => {
        this.network.disconnect();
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
    this._initWorld();
  }

  _initWorld() {
    this.themeManager.apply(this.ui.selectedTheme);
    this.cityMap.build?.();
    this.ui.hideBoot();

    // Check URL for direct room invite
    const params = new URLSearchParams(window.location.search);
    const inviteRoom = params.get('room');
    if (inviteRoom) {
      this.ui.showLobby(`در حال اتصال به اتاق ${inviteRoom}...`);
      this.joinOnlineRoom(inviteRoom);
    } else {
      this.ui.showLobby();
    }

    this.engine.start((dt) => this._tick(dt));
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
      if (e.key === 'Escape' && (this.state === 'playing' || this.state === 'paused')) {
        this.setPaused(this.state === 'playing');
      }
    });
  }

  _bindNetworkEvents() {
    this.network.on('room_created', (msg) => {
      this.network.roomCode = msg.code;
      this.network.isHost = true;
      this.state = 'waiting';
      this.ui.showWaitingRoom(msg.code, this.network.generateInviteLink(msg.code), msg.players || [], true);
    });
    this.network.on('room_joined', (msg) => {
      this.network.roomCode = msg.code;
      this.network.isHost = !!msg.isHost;
      this.state = 'waiting';
      this.ui.showWaitingRoom(msg.code, this.network.generateInviteLink(msg.code), msg.players || [], this.network.isHost);
    });
    this.network.on('room_update', (msg) => {
      if (this.state === 'waiting') {
        this.ui.showWaitingRoom(this.network.roomCode, this.network.generateInviteLink(), msg.players || [], this.network.isHost);
      }
    });
    this.network.on('match_start', (msg) => {
      this.isOnline = true;
      this._beginMatch(msg.mode || this.ui.selectedMode, msg.theme || this.ui.selectedTheme, 0, msg.target);
    });
    this.network.on('error', (msg) => {
      if (this.state === 'lobby') {
        this.ui.showLobby(msg.message || 'خطا در ارتباط با سرور');
      }
    });
  }

  async createOnlineRoom(settings) {
    this.ui.showLobby('در حال اتصال به سرور...');
    const ok = await this.network.connect();
    if (!ok) {
      this.ui.showLobby('اتصال به سرور برقرار نشد. می‌توانید آفلاین با بات بازی کنید.');
      return;
    }
    this.network.createRoom(settings, this.profile.toPlayerInfo());
  }

  async joinOnlineRoom(code) {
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
      this.localPlayer.color = color;
    }
  }

  startOfflineMatch(modeId, themeId, botCount = 9) {
    this.isOnline = false;
    this._beginMatch(modeId, themeId, botCount, null);
  }

  _beginMatch(modeId, themeId, botCount, target) {
    this.themeManager.apply(themeId);
    this.modes.start(modeId, { target });
    this.beacons.setTarget?.(this.modes.target.x, this.modes.target.z);

    this.entities = [];
    const pData = this.profile.data;
    const stats = computeEffectiveStats(pData.carId, this.profile.getUpgrades(pData.carId));
    this.localPlayer = {
      id: pData.id,
      name: pData.name,
      carId: pData.carId,
      color: pData.color,
      isLocal: true,
      isBot: false,
      x: 0,
      y: 0,
      z: 180,
      yaw: 0,
      vx: 0,
      vz: 0,
      speed: 0,
      steer: 0,
      hp: stats.maxHp || 100,
      maxHp: stats.maxHp || 100,
      nitro: 1,
      nitroActive: false,
      abilityCd: 0,
      abilityMaxCd: stats.abilityCooldown || 8,
      alive: true,
      score: 0,
      kills: 0,
      stats
    };
    this.entities.push(this.localPlayer);

    for (let i = 0; i < botCount; i++) {
      const angle = (i / Math.max(1, botCount)) * Math.PI * 2;
      const dist = 16 + (i % 3) * 10;
      const botCar = ['interceptor', 'brawler', 'phantom'][i % 3];
      this.entities.push({
        id: `bot_${i}`,
        name: `BOT-${i + 1}`,
        carId: botCar,
        color: ['#ff6b35', '#a855f7', '#ffd76a', '#39ffb0'][i % 4],
        isLocal: false,
        isBot: true,
        x: Math.cos(angle) * dist,
        y: 0,
        z: 180 + Math.sin(angle) * dist,
        yaw: 0,
        vx: 0,
        vz: 0,
        speed: 0,
        steer: 0,
        hp: 100,
        maxHp: 100,
        nitro: 1,
        alive: true,
        score: 0,
        kills: 0,
        stats: computeEffectiveStats(botCar, { speed: 1, accel: 1, armor: 1, nitro: 1, handling: 1 })
      });
    }

    this.initialDist = Math.max(1, this.modes.getDistanceToTarget(this.localPlayer.x, this.localPlayer.z));
    this.ui.hideOverlay();
    this.ui.setHudVisible(true);
    this.state = 'playing';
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
    this.state = 'lobby';
    this.ui.setHudVisible(false);
    this.ui.showLobby();
  }

  _tick(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.particles.update?.(clampedDt);
    this.beacons.update?.(clampedDt);

    if (this.state !== 'playing') {
      // Orbit camera smoothly behind origin while in lobby
      const t = performance.now() * 0.0002;
      this.engine.camera.position.set(Math.sin(t) * 60, 28, Math.cos(t) * 60);
      this.engine.camera.lookAt(0, 4, 0);
      return;
    }

    const inp = this.input.getState ? this.input.getState() : this.input;
    const p = this.localPlayer;

    if (p && p.alive) {
      this.physics.step?.(p, inp, clampedDt, this.collider);
      p.abilityCd = Math.max(0, (p.abilityCd || 0) - clampedDt);
      if (inp.ability && p.abilityCd <= 0) {
        p.abilityCd = p.abilityMaxCd || 8;
        this.ui.showCombo('⚡ شوک‌ویو فعال!');
        this.audio.playImpact?.(0.8);
      }
    }

    // Update bots
    for (const e of this.entities) {
      if (e.isBot && e.alive) {
        const botInp = this.botAI.computeInput?.(e, this.modes.target, this.entities, clampedDt) || { throttle: 0.7, steer: 0 };
        this.physics.step?.(e, botInp, clampedDt, this.collider);
      }
    }

    // Update vehicles visuals
    this.vehicles.sync?.(this.entities, clampedDt);

    // Camera follow
    if (p) {
      this.cameraRig.update?.(p, clampedDt);
    }

    // Network sync
    if (this.isOnline && p) {
      this.netSendAcc += clampedDt;
      if (this.netSendAcc >= 0.05) {
        this.netSendAcc = 0;
        this.network.sendState({
          x: p.x, y: p.y, z: p.z, yaw: p.yaw, speed: p.speed, hp: p.hp, alive: p.alive
        });
      }
    }

    // Mode update
    const modeRes = this.modes.update(clampedDt, this.entities);
    if (modeRes.checkpointHit) {
      this.beacons.setTarget?.(this.modes.target.x, this.modes.target.z);
      this.ui.showCombo('✓ چک‌پوینت +100');
    }

    const lb = this.modes.getLeaderboard(this.entities);
    const myRow = lb.find((r) => r.isLocal) || { rank: 1 };
    const aliveCount = this.entities.filter((e) => e.alive).length;
    const dist = p ? this.modes.getDistanceToTarget(p.x, p.z) : 0;
    const spec = VEHICLE_SPECS[p?.carId] || VEHICLE_SPECS.interceptor;

    this.ui.updateHud({
      speed: p?.speed || 0,
      nitro: p?.nitro ?? 1,
      nitroActive: !!p?.nitroActive,
      hpPct: p ? (p.hp / Math.max(1, p.maxHp)) * 100 : 0,
      abilityName: spec?.abilityName || 'شوک‌ویو',
      abilityReady: p ? 1 - (p.abilityCd / Math.max(0.1, p.abilityMaxCd || 8)) : 1,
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

    if (modeRes.ended) {
      this.state = 'results';
      const won = modeRes.winnerId === p?.id;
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
}

window.addEventListener('DOMContentLoaded', () => {
  window.__cityWreck = new GameApp();
});
