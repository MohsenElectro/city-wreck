/**
 * @file ParticlePool.js
 * Zero-GC pre-allocated InstancedMesh particle pool for impact sparks,
 * wreck explosions, drift smoke, engine smoke, and nitro flames.
 */

import * as THREE from 'three';

const MAX_PARTICLES = 600;

export class ParticlePool {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.max = MAX_PARTICLES;
    this.cursor = 0;

    this.geo = new THREE.BoxGeometry(1, 1, 1);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });

    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, this.max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    this.dummy = new THREE.Object3D();
    this.colorTmp = new THREE.Color();

    // Parallel typed arrays for zero-GC updates
    this.active = new Uint8Array(this.max);
    this.px = new Float32Array(this.max);
    this.py = new Float32Array(this.max);
    this.pz = new Float32Array(this.max);
    this.vx = new Float32Array(this.max);
    this.vy = new Float32Array(this.max);
    this.vz = new Float32Array(this.max);
    this.life = new Float32Array(this.max);
    this.maxLife = new Float32Array(this.max);
    this.size = new Float32Array(this.max);
    this.gravity = new Float32Array(this.max);

    this.clear();
    this.scene.add(this.mesh);
  }

  _spawn(x, y, z, vx, vy, vz, life, size, gravity, hexColor) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;

    this.active[i] = 1;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.gravity[i] = gravity;

    this.colorTmp.setHex(hexColor);
    this.mesh.setColorAt(i, this.colorTmp);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /**
   * Spawn metallic collision sparks.
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {number} [count=12]
   * @param {number} [intensity=1.0]
   */
  spawnImpactSparks(x, y, z, count = 12, intensity = 1.0) {
    const speed = 8 + intensity * 12;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.8) * speed;
      const color = Math.random() > 0.35 ? 0xffcc33 : 0xffffff;
      this._spawn(
        x,
        y,
        z,
        Math.cos(ang) * spd,
        3 + Math.random() * 9 * intensity,
        Math.sin(ang) * spd,
        0.22 + Math.random() * 0.28,
        0.16 + Math.random() * 0.14,
        24,
        color
      );
    }
  }

  /**
   * Spawn a fiery wreck explosion burst.
   * @param {number} x
   * @param {number} y
   * @param {number} z
   */
  spawnWreckExplosion(x, y, z) {
    for (let i = 0; i < 36; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 20;
      const r = Math.random();
      const color = r < 0.4 ? 0xff4500 : r < 0.72 ? 0xffaa00 : 0x2a2a2a;
      this._spawn(
        x + (Math.random() - 0.5) * 1.2,
        y + Math.random() * 0.8,
        z + (Math.random() - 0.5) * 1.2,
        Math.cos(ang) * spd,
        6 + Math.random() * 14,
        Math.sin(ang) * spd,
        0.45 + Math.random() * 0.65,
        0.45 + Math.random() * 0.75,
        14,
        color
      );
    }
  }

  /**
   * Spawn tire drift smoke puff.
   * @param {number} x
   * @param {number} y
   * @param {number} z
   */
  spawnDriftSmoke(x, y, z) {
    this._spawn(
      x + (Math.random() - 0.5) * 0.8,
      y + 0.15,
      z + (Math.random() - 0.5) * 0.8,
      (Math.random() - 0.5) * 1.5,
      1.2 + Math.random() * 1.6,
      (Math.random() - 0.5) * 1.5,
      0.45 + Math.random() * 0.35,
      0.55 + Math.random() * 0.35,
      -1.2,
      0xd8dde6
    );
  }

  /**
   * Spawn engine smoke scaled by damage ratio (0 = healthy, 1 = wrecked).
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {number} [damageRatio=0.5]
   */
  spawnEngineSmoke(x, y, z, damageRatio = 0.5) {
    const color = damageRatio > 0.75 ? 0x1e1e1e : 0x666c75;
    this._spawn(
      x + (Math.random() - 0.5) * 0.5,
      y + 0.8,
      z + (Math.random() - 0.5) * 0.5,
      (Math.random() - 0.5) * 1.2,
      2.8 + Math.random() * 2.4,
      (Math.random() - 0.5) * 1.2,
      0.5 + Math.random() * 0.45,
      0.4 + damageRatio * 0.45,
      -1.5,
      color
    );
  }

  /**
   * Spawn nitro exhaust flame particles behind a car.
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {number} rotY
   */
  spawnNitroFlame(x, y, z, rotY) {
    const bx = -Math.sin(rotY);
    const bz = -Math.cos(rotY);
    const color = Math.random() > 0.3 ? 0x00e5ff : 0xff7700;
    this._spawn(
      x + (Math.random() - 0.5) * 0.4,
      y + 0.35,
      z + (Math.random() - 0.5) * 0.4,
      bx * (10 + Math.random() * 6),
      0.4 + Math.random() * 0.8,
      bz * (10 + Math.random() * 6),
      0.14 + Math.random() * 0.1,
      0.26 + Math.random() * 0.18,
      0,
      color
    );
  }

  /**
   * Update all active particles and push instance matrices to the GPU.
   * @param {number} dt
   */
  update(dt) {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const dummy = this.dummy;

    for (let i = 0; i < this.max; i++) {
      if (!this.active[i]) continue;

      this.life[i] -= clampedDt;
      if (this.life[i] <= 0) {
        this.active[i] = 0;
        dummy.position.set(0, -1000, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        this.mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      this.vy[i] -= this.gravity[i] * clampedDt;
      this.px[i] += this.vx[i] * clampedDt;
      this.py[i] += this.vy[i] * clampedDt;
      this.pz[i] += this.vz[i] * clampedDt;

      const t = this.life[i] / this.maxLife[i];
      const s = this.size[i] * t;
      dummy.position.set(this.px[i], this.py[i], this.pz[i]);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Clear and hide all pooled particles.
   */
  clear() {
    this.active.fill(0);
    this.dummy.position.set(0, -1000, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.max; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
