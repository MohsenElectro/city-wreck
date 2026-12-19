import * as THREE from 'three';

/**
 * Dynamic chase camera with speed FOV boost, impact shake, and cinematic wreck-cam.
 */
export class CameraRig {
  /**
   * @param {THREE.PerspectiveCamera} camera
   */
  constructor(camera) {
    this.camera = camera;
    this._currentPos = new THREE.Vector3(0, 12, -20);
    this._currentLookAt = new THREE.Vector3(0, 2, 0);
    this._desiredPos = new THREE.Vector3();
    this._desiredLookAt = new THREE.Vector3();

    this._shake = 0;
    this._shakeTime = 0;

    this._baseFov = 64;
    this._currentFov = 64;

    this._modeIndex = 0;
    this._modes = [
      { name: 'normal', dist: 8.4, height: 3.75, lookAhead: 4.5, fovOffset: 0 },
      { name: 'close', dist: 8.2, height: 3.9, lookAhead: 6.5, fovOffset: 6 },
      { name: 'wide', dist: 16.0, height: 7.4, lookAhead: 4.5, fovOffset: -2 },
    ];

    this._wreckActive = false;
    this._wreckTimer = 0;
    this._wreckDuration = 0;
    this._wreckPos = new THREE.Vector3();
    this._wreckAngle = 0;
  }

  /**
   * Cycle through chase camera presets (normal / close / wide).
   * @returns {'normal' | 'close' | 'wide'}
   */
  cycleMode() {
    this._modeIndex = (this._modeIndex + 1) % this._modes.length;
    return this._modes[this._modeIndex].name;
  }

  /**
   * Add directional/rotational camera shake.
   * @param {number} intensity
   */
  addShake(intensity = 0.5) {
    this._shake = Math.min(2.5, this._shake + intensity);
  }

  /**
   * Trigger a cinematic orbiting wreck-cam around a crash site.
   * @param {{ x: number, y?: number, z: number }} worldPos
   * @param {number} [durationSec=2.6]
   */
  triggerWreckCam(worldPos, durationSec = 2.6) {
    this._wreckActive = true;
    this._wreckTimer = 0;
    this._wreckDuration = Math.max(0.5, durationSec);
    this._wreckPos.set(worldPos.x || 0, worldPos.y || 1.2, worldPos.z || 0);
    this._wreckAngle = Math.atan2(
      this.camera.position.x - this._wreckPos.x,
      this.camera.position.z - this._wreckPos.z
    );
    this.addShake(1.2);
  }

  /**
   * Update camera transform and FOV each frame.
   * @param {number} dt
   * @param {{ x: number, y?: number, z: number, rotY?: number, speed?: number, maxSpeed?: number } | null} targetState
   * @param {{ nitro?: boolean } | null} inputState
   */
  update(dt, targetState, inputState = null) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this._shakeTime += safeDt * 42;
    this._shake = Math.max(0, this._shake - safeDt * 2.8);

    if (this._wreckActive) {
      this._wreckTimer += safeDt;
      this._wreckAngle += safeDt * 1.15;
      const t = this._wreckTimer / this._wreckDuration;
      const radius = 14 + Math.sin(t * Math.PI) * 5;
      const height = 5.5 + Math.sin(t * Math.PI) * 3.5;

      this._desiredPos.set(
        this._wreckPos.x + Math.sin(this._wreckAngle) * radius,
        this._wreckPos.y + height,
        this._wreckPos.z + Math.cos(this._wreckAngle) * radius
      );
      this._desiredLookAt.copy(this._wreckPos);

      this._currentPos.lerp(this._desiredPos, 1 - Math.exp(-5 * safeDt));
      this._currentLookAt.lerp(this._desiredLookAt, 1 - Math.exp(-7 * safeDt));

      const targetFov = 58;
      this._currentFov += (targetFov - this._currentFov) * (1 - Math.exp(-4 * safeDt));
      this._applyCamera();

      if (this._wreckTimer >= this._wreckDuration) {
        this._wreckActive = false;
      }
      return;
    }

    if (!targetState) return;

    const rotY = targetState.rotY || 0;
    const speed = Math.abs(targetState.speed || 0);
    const maxSpeed = targetState.maxSpeed || 70;
    const speedRatio = Math.min(1.2, speed / maxSpeed);
    const nitroBoost = inputState && inputState.nitro ? 1 : 0;

    const forwardX = Math.sin(rotY);
    const forwardZ = Math.cos(rotY);

    const preset = this._modes[this._modeIndex] || this._modes[0];
    const chaseDist = preset.dist + speedRatio * 2.2 + nitroBoost * 2.2;
    const chaseHeight = preset.height + speedRatio * 0.9;

    this._desiredPos.set(
      targetState.x - forwardX * chaseDist,
      (targetState.y || 0) + chaseHeight,
      targetState.z - forwardZ * chaseDist
    );

    this._desiredLookAt.set(
      targetState.x + forwardX * (preset.lookAhead + speedRatio * 3),
      (targetState.y || 0) + 1.8,
      targetState.z + forwardZ * (preset.lookAhead + speedRatio * 3)
    );

    if (this._currentPos.distanceToSquared(this._desiredPos) > 60 ** 2) {
      this._currentPos.copy(this._desiredPos);
      this._currentLookAt.copy(this._desiredLookAt);
    }
    const posLerp = 1 - Math.exp(-9.5 * safeDt);
    const lookLerp = 1 - Math.exp(-13 * safeDt);
    this._currentPos.lerp(this._desiredPos, posLerp);
    this._currentLookAt.lerp(this._desiredLookAt, lookLerp);

    const targetFov = this._baseFov + preset.fovOffset + speedRatio * 18 + nitroBoost * 10;
    this._currentFov += (targetFov - this._currentFov) * (1 - Math.exp(-6 * safeDt));

    this._applyCamera();
  }

  /**
   * Apply interpolated position, lookAt, shake offset, and FOV to the camera.
   */
  _applyCamera() {
    const shakeAmp = this._shake * this._shake * 0.45;
    const ox = Math.sin(this._shakeTime * 1.7) * shakeAmp;
    const oy = Math.cos(this._shakeTime * 2.3) * shakeAmp * 0.7;
    const oz = Math.sin(this._shakeTime * 1.3 + 1.1) * shakeAmp * 0.5;

    this.camera.position.set(
      this._currentPos.x + ox,
      this._currentPos.y + oy,
      this._currentPos.z + oz
    );
    this.camera.lookAt(this._currentLookAt);

    if (Math.abs(this.camera.fov - this._currentFov) > 0.05) {
      this.camera.fov = this._currentFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
